import { describe, expect, it } from 'vitest';
import { LevelData } from '../core/types';
import {
  compareStageIds,
  deleteStage,
  sortStagesById,
  upsertStage,
  validateLevelData,
} from './stageStore';

const makeStage = (id: string): LevelData => ({
  id,
  width: 5,
  height: 5,
  walls: [],
  player: { x: 1, y: 1 },
  jellies: [{ color: 'pink', cells: [{ x: 2, y: 2 }] }],
  warps: [{ cells: [{ x: 3, y: 2 }], color: null }],
});

describe('stageStore', () => {
  it('validates level data structure', () => {
    expect(validateLevelData(makeStage('1-1'))).toBe(true);
    expect(validateLevelData({ id: '' })).toBe(false);
    expect(validateLevelData(null)).toBe(false);
  });

  it('sorts stage IDs in natural numeric order', () => {
    const ids = ['1-23', '1-2', '1-10', '2-1', '1-1', '1-9', '10-1', '1-13'];
    const sorted = [...ids].sort(compareStageIds);
    expect(sorted).toEqual(['1-1', '1-2', '1-9', '1-10', '1-13', '1-23', '2-1', '10-1']);

    const stages = sortStagesById(ids.map(makeStage));
    expect(stages.map((s) => s.id)).toEqual([
      '1-1',
      '1-2',
      '1-9',
      '1-10',
      '1-13',
      '1-23',
      '2-1',
      '10-1',
    ]);
  });

  it('auto-sorts stages when adding, updating, or renaming', () => {
    const list = [makeStage('1-1'), makeStage('1-10')];

    const added = upsertStage(list, makeStage('1-2'));
    expect(added.action).toBe('added');
    expect(added.stages.map((s) => s.id)).toEqual(['1-1', '1-2', '1-10']);

    const updated = upsertStage(added.stages, { ...makeStage('1-2'), width: 7 });
    expect(updated.action).toBe('updated');
    expect(updated.stages.map((s) => s.id)).toEqual(['1-1', '1-2', '1-10']);
    expect(updated.stages[1].width).toBe(7);

    // Rename moves stage into its new sorted position
    const renamed = upsertStage(updated.stages, makeStage('1-20'), '1-2');
    expect(renamed.action).toBe('updated');
    expect(renamed.stages.map((s) => s.id)).toEqual(['1-1', '1-10', '1-20']);

    // Prevent colliding rename
    expect(() => upsertStage(renamed.stages, makeStage('1-1'), '1-20')).toThrow();
  });

  it('deletes stages safely while preventing deletion of last stage', () => {
    const list = [makeStage('1-1'), makeStage('1-2'), makeStage('1-10')];
    const afterDel = deleteStage(list, '1-2');
    expect(afterDel.map((s) => s.id)).toEqual(['1-1', '1-10']);

    const oneLeft = deleteStage(afterDel, '1-10');
    expect(() => deleteStage(oneLeft, '1-1')).toThrow();
  });
});
