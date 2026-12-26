import { describe, expect, it } from 'vitest';
import { createGameState, stepGame } from '../core/engine';
import { parseAsciiLevel } from '../core/parser';
import { TUTORIAL_STAGES } from '../levels/tutorials';
import { solveLevel } from './solver';

describe('upgraded solver', () => {
  it('reconstructs valid move sequences that actually clear the stage in both fast and optimal modes', () => {
    const sampleStage = parseAsciiLevel(
      `
########
# #1  .#
#  22 .#
#  @   #
#   #  #
#      #
########
`,
      {
        id: 'test-rescue-slice',
        jellyChars: { '1': 'cyan', '2': 'cyan' },
      },
    );

    for (const stage of [TUTORIAL_STAGES[1], TUTORIAL_STAGES[2], TUTORIAL_STAGES[4], TUTORIAL_STAGES[5], sampleStage]) {
      for (const mode of ['fast', 'optimal'] as const) {
        const res = solveLevel(stage, { mode, maxStates: 100_000 });
        expect(res.status).toBe('solved');

        // Replay every single move returned by the solver through reference stepGame
        let s = createGameState(stage);
        for (const dir of res.moves) {
          const step = stepGame(s, dir);
          expect(step.changed).toBe(true);
          s = step.state;
        }
        expect(s.cleared).toBe(true);
        expect(s.failed).toBe(false);
      }
    }
  });

  it('detects immediate deadlock when lone 1x1 jelly is trapped in wall corner or dead wall line', () => {
    const cornerDead = parseAsciiLevel(
      `
######
#$   #
# @ .#
#    #
######
`,
      { id: 'dead-corner' },
    );
    const res1 = solveLevel(cornerDead, { mode: 'fast' });
    expect(res1.status).toBe('unsolvable');
    expect(res1.exploredStates).toBe(1);

    const wallLineDead = parseAsciiLevel(
      `
######
# $$ #
# @  #
#   .#
######
`,
      { id: 'dead-line' },
    );
    const res2 = solveLevel(wallLineDead, { mode: 'fast' });
    expect(res2.status).toBe('unsolvable');
    expect(res2.exploredStates).toBe(1);
  });

  it('detects frozen multi-cell solo jelly pinned in a corner', () => {
    const frozenSolo = parseAsciiLevel(
      `
#######
###   #
#$$   #
#  @ .#
#     #
#######
`,
      { id: 'frozen-solo' },
    );
    const res = solveLevel(frozenSolo, { mode: 'fast' });
    expect(res.status).toBe('unsolvable');
    expect(res.exploredStates).toBe(1);
  });

  it('detects axis-uncuttable vertical bond invariant deadlock rapidly (1-31 pattern)', () => {
    const uncuttable = parseAsciiLevel(
      `
#########
###    ##
#   6   #
#444 555#
#...@...#
#111 222#
#   3   #
##   #  #
#########
`,
      {
        id: 'dead-axis-bond',
        jellyChars: {
          '1': 'amber',
          '2': 'amber',
          '3': 'amber',
          '4': 'cyan',
          '5': 'cyan',
          '6': 'cyan',
        },
      },
    );
    const res = solveLevel(uncuttable, { mode: 'fast', maxStates: 10_000 });
    expect(res.status).toBe('unsolvable');
    expect(res.exploredStates).toBeLessThan(100);
  });

  it('does NOT falsely prune a corner-trapped jelly when another same-color jelly can rescue it via merge', () => {
    // TUT-3 has pink jelly 1 trapped in corner (3,1), rescued by merging with pink jelly 22
    const resFast = solveLevel(TUTORIAL_STAGES[2], { mode: 'fast' });
    const resOpt = solveLevel(TUTORIAL_STAGES[2], { mode: 'optimal' });
    expect(resFast.status).toBe('solved');
    expect(resOpt.status).toBe('solved');
  });

  it('prunes limited-use warp capacity deadlocks immediately', () => {
    const level = {
      id: 'dead-cap',
      width: 6,
      height: 5,
      walls: [
        ...Array.from({ length: 6 }, (_, x) => ({ x, y: 0 })),
        ...Array.from({ length: 6 }, (_, x) => ({ x, y: 4 })),
        ...Array.from({ length: 5 }, (_, y) => ({ x: 0, y })),
        ...Array.from({ length: 5 }, (_, y) => ({ x: 5, y })),
      ],
      player: { x: 1, y: 2 },
      jellies: [
        {
          color: 'pink' as const,
          cells: [
            { x: 2, y: 2 },
            { x: 3, y: 2 },
          ],
        },
      ],
      warps: [{ cells: [{ x: 4, y: 2 }], color: null, maxUses: 1 }],
    };
    const res = solveLevel(level, { mode: 'fast' });
    expect(res.status).toBe('unsolvable');
    expect(res.exploredStates).toBe(1);
  });
});
