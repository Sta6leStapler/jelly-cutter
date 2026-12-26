import { describe, expect, it } from 'vitest';
import { createGameState, stepGame } from './engine';
import { parseAsciiLevel } from './parser';
import { findEmptyFloorPath, getAdjacentJellyPushDir } from './pathfinding';

describe('empty-floor pathfinding and adjacent jelly push', () => {
  it('finds shortest walkable path avoiding walls, valleys, and jellies', () => {
    const level = parseAsciiLevel(
      `
#######
#@ $  #
# ~~  #
#    .#
#######
`,
      { id: 'pf-1' },
    );
    const s0 = createGameState(level);

    // Target (4, 1) must walk around valley '~' and jelly '$' via (1,2)->(1,3)->(4,3)->(4,1)
    const path = findEmptyFloorPath(s0, { x: 4, y: 1 });
    expect(path).not.toBeNull();
    expect(path!.length).toBe(7);

    // Verify executing the path reaches (4,1) without moving the jelly
    let cur = s0;
    for (const dir of path!) {
      const res = stepGame(cur, dir);
      expect(res.changed).toBe(true);
      cur = res.state;
    }
    expect(cur.player).toEqual({ x: 4, y: 1 });
    expect(cur.jellies[0].cells).toEqual([{ x: 3, y: 1 }]);
  });

  it('returns null for unreachable floor, walls, valleys, or jelly cells', () => {
    const level = parseAsciiLevel(
      `
#######
#@#   #
# $~ .#
# #   #
#######
`,
      { id: 'pf-2' },
    );
    const s0 = createGameState(level);

    // Blocked by wall and jelly -> cannot reach (5,2) without pushing jelly
    expect(findEmptyFloorPath(s0, { x: 5, y: 2 })).toBeNull();
    // Wall
    expect(findEmptyFloorPath(s0, { x: 2, y: 1 })).toBeNull();
    // Valley
    expect(findEmptyFloorPath(s0, { x: 3, y: 2 })).toBeNull();
    // Jelly cell
    expect(findEmptyFloorPath(s0, { x: 2, y: 2 })).toBeNull();
  });

  it('detects adjacent jelly push direction only when orthogonally adjacent to a jelly', () => {
    const level = parseAsciiLevel(
      `
#######
#  $  #
# $@$ #
#     #
#######
`,
      { id: 'pf-3' },
    );
    const s0 = createGameState(level);

    expect(getAdjacentJellyPushDir(s0, { x: 3, y: 1 })).toBe('up');
    expect(getAdjacentJellyPushDir(s0, { x: 2, y: 2 })).toBe('left');
    expect(getAdjacentJellyPushDir(s0, { x: 4, y: 2 })).toBe('right');
    // Empty floor below -> not a jelly
    expect(getAdjacentJellyPushDir(s0, { x: 3, y: 3 })).toBeNull();
    // Diagonal -> not orthogonally adjacent
    expect(getAdjacentJellyPushDir(s0, { x: 2, y: 1 })).toBeNull();
  });
});
