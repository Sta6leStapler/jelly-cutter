import { describe, expect, it } from 'vitest';
import { createGameState, stepGame } from './engine';
import { parseAsciiLevel } from './parser';
import { GameState, LevelData, TILE_VALLEY, TILE_WALL } from './types';

function renderAscii(state: GameState): string {
  const { width, height, tiles } = state.map;
  const grid: string[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => {
      const t = tiles[y * width + x];
      return t === TILE_WALL ? '#' : t === TILE_VALLEY ? '~' : ' ';
    }),
  );
  for (const j of state.jellies) {
    for (const c of j.cells) {
      grid[c.y][c.x] = '$';
    }
  }
  grid[state.player.y][state.player.x] = '@';
  return grid.map((row) => row.join('')).join('\n');
}

describe('core puzzle engine', () => {
  it('matches sample.txt step-by-step and separates only on state 3 (Q1)', () => {
    const level = parseAsciiLevel(
      `
#########
#       #
#       #
#   #   #
#  $$$  #
#   $$$$#
#    @  #
#########
`,
      { id: 'sample', name: 'Sample' },
    );

    let s = createGameState(level);
    expect(s.jellies.length).toBe(1);

    // Step 1 -> State 2: sheared by 1 cell, still 1 connected jelly!
    const r1 = stepGame(s, 'up');
    expect(r1.changed).toBe(true);
    s = r1.state;
    expect(s.jellies.length).toBe(1);
    expect(r1.events.some((e) => e.type === 'slice')).toBe(false);
    expect(renderAscii(s)).toBe(
      [
        '#########',
        '#       #',
        '#       #',
        '#   #$  #',
        '#  $$$$$#',
        '#   $@  #',
        '#       #',
        '#########',
      ].join('\n'),
    );

    // Step 2 -> State 3: now separated into 2 jellies (diagonal contact does not connect)
    const r2 = stepGame(s, 'up');
    expect(r2.changed).toBe(true);
    s = r2.state;
    expect(s.jellies.length).toBe(2);
    expect(r2.events.some((e) => e.type === 'slice')).toBe(true);
    expect(renderAscii(s)).toBe(
      [
        '#########',
        '#       #',
        '#    $  #',
        '#   #$$$#',
        '#  $$@  #',
        '#   $   #',
        '#       #',
        '#########',
      ].join('\n'),
    );

    // Step 3 -> State 4: top jelly continues up cleanly
    const r3 = stepGame(s, 'up');
    expect(r3.changed).toBe(true);
    s = r3.state;
    expect(s.jellies.length).toBe(2);
    expect(renderAscii(s)).toBe(
      [
        '#########',
        '#    $  #',
        '#    $$$#',
        '#   #@  #',
        '#  $$   #',
        '#   $   #',
        '#       #',
        '#########',
      ].join('\n'),
    );
  });

  it('slices identically when pushing far from the wall (Q2)', () => {
    const level = parseAsciiLevel(
      `
#########
#       #
#       #
#   #   #
#  $$$  #
#   $$$$#
#      @#
#########
`,
      { id: 'q2', name: 'Q2' },
    );
    const s0 = createGameState(level);
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.state.jellies.length).toBe(1);
    expect(renderAscii(r1.state)).toBe(
      [
        '#########',
        '#       #',
        '#       #',
        '#   #$  #',
        '#  $$$$$#',
        '#   $  @#',
        '#       #',
        '#########',
      ].join('\n'),
    );
  });

  it('leaves only wall-pinned cell behind in U-shape/ring wrapping around wall (Q3 Option A)', () => {
    const level = parseAsciiLevel(
      `
#####
#   #
#$$$#
#$#$#
#$$$#
#  @#
#####
`,
      { id: 'q3', name: 'Q3' },
    );
    const s0 = createGameState(level);
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.state.jellies.length).toBe(2);
    expect(renderAscii(r1.state)).toBe(
      [
        '#####',
        '#$$$#',
        '#$ $#',
        '#$#$#',
        '# $@#',
        '#   #',
        '#####',
      ].join('\n'),
    );
  });

  it('does not move when directly pushing a wall-pinned column (Q4)', () => {
    const level = parseAsciiLevel(
      `
#########
#       #
#   #   #
#  $$$  #
#   $$$$#
#   @   #
#########
`,
      { id: 'q4', name: 'Q4' },
    );
    const s0 = createGameState(level);
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(false);
    expect(r1.events[0]).toEqual({ type: 'blocked', dir: 'up' });
  });

  it('Q5 Option C: does not merge when target jelly can escape; merges only when blocked & pushed again', () => {
    const level = parseAsciiLevel(
      `
#####
#   #
# 1 #
#   #
# 2 #
# @ #
#####
`,
      { id: 'q5', name: 'Q5', jellyChars: { '1': 'pink', '2': 'pink' } },
    );
    let s = createGameState(level);
    expect(s.jellies.length).toBe(2);

    // Push 2 up to touch 1 (was 1 cell apart -> touches, does not merge)
    s = stepGame(s, 'up').state;
    expect(s.jellies.length).toBe(2);

    // Push 2 up while 1 has empty space above -> 1 escapes up, still 2 jellies!
    s = stepGame(s, 'up').state;
    expect(s.jellies.length).toBe(2);
    expect(s.player).toEqual({ x: 2, y: 3 });

    // Now 1 is against the top wall! Push 2 up again -> merges into 1 jelly, no movement!
    const rMerge = stepGame(s, 'up');
    expect(rMerge.changed).toBe(true);
    expect(rMerge.state.jellies.length).toBe(1);
    expect(rMerge.state.player).toEqual({ x: 2, y: 3 });
    expect(rMerge.events[0].type).toBe('merge');
  });

  it('Additional Q1-2: allows slicing a further jelly against a wall through another jelly', () => {
    const level = parseAsciiLevel(
      `
######
#    #
# #  #
# BB #
#  A #
#  @ #
######
`,
      { id: 'aq1_2', name: 'AQ1-2' },
    );
    const s0 = createGameState(level);
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    // B splits into 2 cyan jellies; A stays 1 pink jelly -> total 3 jellies
    expect(r1.state.jellies.length).toBe(3);
    expect(r1.state.player).toEqual({ x: 3, y: 4 });
  });

  it('Additional Q1-3 & Final 1-1: jellies cannot cut jellies (different color blocked stops entire jelly)', () => {
    const level = parseAsciiLevel(
      `
######
# #  #
# B  #
# AA #
#  @ #
######
`,
      { id: 'aq1_3', name: 'AQ1-3' },
    );
    const s0 = createGameState(level);
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(false);
    expect(r1.state.jellies.length).toBe(2);
  });

  it('Additional Q2: pushing right of AA when left touches blocked same-color B merges on turn 1, slices on turn 2', () => {
    const level = parseAsciiLevel(
      `
######
# #  #
# 1  #
# 22 #
#  @ #
######
`,
      { id: 'aq2', name: 'AQ2', jellyChars: { '1': 'pink', '2': 'pink' } },
    );
    let s = createGameState(level);
    expect(s.jellies.length).toBe(2);

    // Turn 1: merges 1 and 22 without moving or cutting
    const r1 = stepGame(s, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.events[0].type).toBe('merge');
    expect(r1.state.jellies.length).toBe(1);
    expect(r1.state.player).toEqual({ x: 3, y: 4 });
    s = r1.state;

    // Turn 2: now single jelly hits wall directly -> right cell slices off and moves up!
    const r2 = stepGame(s, 'up');
    expect(r2.changed).toBe(true);
    expect(r2.state.jellies.length).toBe(1); // still 1 cell touching horizontally at (2,2)-(3,2)
    expect(r2.state.player).toEqual({ x: 3, y: 3 });
    s = r2.state;

    // Turn 3: separates into 2 jellies
    const r3 = stepGame(s, 'up');
    expect(r3.changed).toBe(true);
    expect(r3.state.jellies.length).toBe(2);
    expect(r3.events.some((e) => e.type === 'slice')).toBe(true);
  });

  it('Additional Q3 Option 1: merges with all blocked same-color jellies along the pushed face', () => {
    const level = parseAsciiLevel(
      `
#######
# # # #
# 1 2 #
# 333 #
# @   #
#######
`,
      {
        id: 'aq3',
        name: 'AQ3',
        jellyChars: { '1': 'pink', '2': 'pink', '3': 'pink' },
      },
    );
    const s0 = createGameState(level);
    expect(s0.jellies.length).toBe(3);

    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.events[0].type).toBe('merge');
    expect(r1.state.jellies.length).toBe(1);
    expect(r1.state.jellies[0].cells.length).toBe(5);
  });

  it('Final 1-2: indirect merge through another color jelly', () => {
    const level = parseAsciiLevel(
      `
#####
# # #
# 1 #
# 2 #
# A #
# @ #
#####
`,
      {
        id: 'f1_2',
        name: 'F1-2',
        jellyChars: { '1': 'cyan', '2': 'cyan', A: 'pink' },
      },
    );
    const s0 = createGameState(level);
    expect(s0.jellies.length).toBe(3);

    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.events[0].type).toBe('merge');
    // Cyan 1 & 2 merged, Pink A remains separate -> 2 jellies total
    expect(r1.state.jellies.length).toBe(2);
    expect(r1.state.jellies.filter((j) => j.color === 'cyan').length).toBe(1);
    expect(r1.state.jellies.filter((j) => j.color === 'cyan')[0].cells.length).toBe(2);
  });

  it('Q7/Q8/Final 2: area-based automatic warping with multi-cell and color-specific warp zones', () => {
    // 2x1 pink warp zone ('pp'), 1x1 any-color warp zone ('.')
    const level: LevelData = {
      id: 'warp',
      name: 'Warp Test',
      width: 7,
      height: 5,
      walls: [
        ...Array.from({ length: 7 }, (_, x) => ({ x, y: 0 })),
        ...Array.from({ length: 7 }, (_, x) => ({ x, y: 4 })),
        ...Array.from({ length: 5 }, (_, y) => ({ x: 0, y })),
        ...Array.from({ length: 5 }, (_, y) => ({ x: 6, y })),
      ],
      player: { x: 1, y: 2 },
      jellies: [
        { color: 'cyan', cells: [{ x: 2, y: 2 }] },
        {
          color: 'pink',
          cells: [
            { x: 2, y: 3 },
            { x: 3, y: 3 },
          ],
        },
      ],
      warps: [
        {
          color: 'pink',
          cells: [
            { x: 3, y: 2 },
            { x: 4, y: 2 },
          ],
        },
        { color: null, cells: [{ x: 5, y: 2 }] },
      ],
    };

    let s = createGameState(level);

    // Push cyan 1x1 onto pink warp (3,2) -> does NOT warp (wrong color, passes through)
    s = stepGame(s, 'right').state;
    expect(s.jellies.length).toBe(2);
    s = stepGame(s, 'right').state;
    expect(s.jellies.length).toBe(2);

    // Push cyan 1x1 onto any-color warp (5,2) -> warps immediately!
    const rWarpCyan = stepGame(s, 'right');
    expect(rWarpCyan.events.some((e) => e.type === 'warp')).toBe(true);
    expect(rWarpCyan.state.jellies.length).toBe(1);
    expect(rWarpCyan.state.cleared).toBe(false);

    // Move player to (2,3)?? No, push 2x1 pink jelly onto (3,2)-(4,2):
    // First walk to (1,3), push pink right once to (3,3)-(4,3), then walk below... wait row 4 is wall.
    // Let's just test 2x1 pink warp directly in a cleaner position:
    const level2: LevelData = {
      ...level,
      player: { x: 3, y: 3 },
      jellies: [
        {
          color: 'pink',
          cells: [
            { x: 3, y: 2 },
            { x: 4, y: 2 },
          ],
        },
      ],
      warps: [
        {
          color: 'pink',
          cells: [
            { x: 3, y: 1 },
            { x: 4, y: 1 },
          ],
        },
      ],
    };
    const s2 = createGameState(level2);
    const rClear = stepGame(s2, 'up');
    expect(rClear.events.some((e) => e.type === 'warp')).toBe(true);
    expect(rClear.state.jellies.length).toBe(0);
    expect(rClear.state.cleared).toBe(true);
  });

  it('Valley: player cannot walk onto valley, 1x1 jelly falls into valley and fails stage', () => {
    const level = parseAsciiLevel(
      `
#######
#   ~ #
#@ $~.#
#   ~ #
#######
`,
      { id: 'valley-fall', name: 'Valley Fall' },
    );
    let s = createGameState(level);

    // Player walks right to (2,2), pushes $ into (4,2) which is valley '~'
    s = stepGame(s, 'right').state; // (2,2), $ at (3,2)
    const rFall = stepGame(s, 'right'); // pushes $ onto (4,2) = valley
    expect(rFall.changed).toBe(true);
    expect(rFall.events.some((e) => e.type === 'fall')).toBe(true);
    expect(rFall.state.jellies.length).toBe(0);
    expect(rFall.state.failed).toBe(true);
    expect(rFall.state.cleared).toBe(false);

    // Cannot step onto valley directly either
    const levelWalk = parseAsciiLevel(
      `
######
#@~ $#
######
`,
      { id: 'valley-walk', name: 'Valley Walk' },
    );
    const sWalk = createGameState(levelWalk);
    const rBlocked = stepGame(sWalk, 'right');
    expect(rBlocked.changed).toBe(false);
    expect(rBlocked.events[0]).toEqual({ type: 'blocked', dir: 'right' });
  });

  it('Valley: multi-cell jelly crosses valley like a bridge as long as >=1 cell touches floor', () => {
    const level = parseAsciiLevel(
      `
#########
#   ~   #
#@$$~.. #
#   ~   #
#########
`,
      { id: 'valley-bridge', name: 'Valley Bridge' },
    );
    let s = createGameState(level);

    // Step 1: $$ at (2,2)-(3,2) -> moves to (3,2)-(4,2). (3,2) is floor, (4,2) is valley -> does NOT fall!
    const r1 = stepGame(s, 'right');
    expect(r1.changed).toBe(true);
    expect(r1.state.failed).toBe(false);
    expect(r1.state.jellies.length).toBe(1);
    s = r1.state;

    // Step 2: $$ moves to (4,2)-(5,2). (4,2) is valley, (5,2) is floor -> still does NOT fall!
    const r2 = stepGame(s, 'right');
    expect(r2.changed).toBe(true);
    expect(r2.state.failed).toBe(false);
    expect(r2.state.jellies.length).toBe(1);
    s = r2.state;

    // Step 3: player at (3,2) tries to move right into (4,2) which is VALLEY -> blocked!
    const r3 = stepGame(s, 'right');
    expect(r3.changed).toBe(false);
    expect(r3.events[0]).toEqual({ type: 'blocked', dir: 'right' });
  });

  it('Valley: jelly does NOT get cut by valley edges', () => {
    const level = parseAsciiLevel(
      `
#######
#  ~  #
# $$  #
#  @  #
#######
`,
      { id: 'valley-no-cut', name: 'Valley No Cut' },
    );
    const s0 = createGameState(level);
    // Push right $ up: left $ moves onto valley '~', right $ moves onto floor -> stays 1 jelly!
    const r1 = stepGame(s0, 'up');
    expect(r1.changed).toBe(true);
    expect(r1.state.failed).toBe(false);
    expect(r1.state.jellies.length).toBe(1);
    expect(r1.state.jellies[0].cells).toEqual([
      { x: 2, y: 1 },
      { x: 3, y: 1 },
    ]);
  });
});
