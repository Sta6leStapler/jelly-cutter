import { describe, expect, it } from 'vitest';
import { createGameState, stepGame } from './engine';
import { StateHistory } from './history';
import { parseAsciiLevel } from './parser';

describe('StateHistory undo/redo', () => {
  it('supports undo, redo, clearing redo on new move, and reset', () => {
    const level = parseAsciiLevel(
      `
#######
#     #
#@ $ .#
#     #
#######
`,
      { id: 'hist' },
    );
    const s0 = createGameState(level);
    const h = new StateHistory(s0);

    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);

    const s1 = stepGame(s0, 'right').state;
    h.push(s1);
    const s2 = stepGame(s1, 'right').state;
    h.push(s2);

    expect(h.current.moves).toBe(2);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(false);

    // Undo twice
    expect(h.undo()?.moves).toBe(1);
    expect(h.canRedo).toBe(true);
    expect(h.undo()?.moves).toBe(0);
    expect(h.canUndo).toBe(false);
    expect(h.undo()).toBeNull();

    // Redo once
    expect(h.redo()?.moves).toBe(1);
    expect(h.canUndo).toBe(true);
    expect(h.canRedo).toBe(true);

    // Pushing a new move clears redo history
    const sAlt = stepGame(h.current, 'up').state;
    h.push(sAlt);
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();

    // Undo then reset clears both
    h.undo();
    expect(h.canRedo).toBe(true);
    h.reset();
    expect(h.current.moves).toBe(0);
    expect(h.canUndo).toBe(false);
    expect(h.canRedo).toBe(false);
  });
});
