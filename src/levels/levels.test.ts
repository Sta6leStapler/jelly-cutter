import { describe, expect, it } from 'vitest';
import { createGameState } from '../core/engine';
import { solveLevel } from '../solver/solver';
import { MAIN_STAGES } from './stages';
import { validateLevelData } from './stageStore';
import { TUTORIAL_STAGES } from './tutorials';

describe('level verification', () => {
  for (const stage of TUTORIAL_STAGES) {
    it(`tutorial ${stage.id} (${stage.name}) is solvable`, () => {
      const res = solveLevel(stage, { mode: 'fast', maxStates: 30_000 });
      expect(res.status).toBe('solved');
      expect(res.moves.length).toBeGreaterThan(0);
    });
  }

  for (const stage of MAIN_STAGES) {
    it(`main stage ${stage.id} has valid structure`, () => {
      expect(validateLevelData(stage)).toBe(true);
      const state = createGameState(stage);
      expect(state.map.width).toBe(stage.width);
      expect(state.map.height).toBe(stage.height);
    });
  }
});
