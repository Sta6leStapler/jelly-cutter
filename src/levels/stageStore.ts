import { LevelData } from '../core/types';

export interface UpsertResult {
  readonly action: 'added' | 'updated';
  readonly stages: LevelData[];
}

/**
 * Deterministic natural sort comparator for stage IDs.
 * Ensures e.g. "1-2" < "1-9" < "1-10" < "1-23" < "2-1" < "10-1".
 */
export function compareStageIds(a: string, b: string): number {
  const tokensA = a.trim().split(/(\d+)/);
  const tokensB = b.trim().split(/(\d+)/);
  const len = Math.max(tokensA.length, tokensB.length);

  for (let i = 0; i < len; i++) {
    const ta = tokensA[i];
    const tb = tokensB[i];
    if (ta === undefined) return -1;
    if (tb === undefined) return 1;
    if (ta === tb) continue;

    const isNumA = /^\d+$/.test(ta);
    const isNumB = /^\d+$/.test(tb);
    if (isNumA && isNumB) {
      const diff = Number(ta) - Number(tb);
      if (diff !== 0) return diff;
      // Tie-break e.g. "01" vs "1"
      if (ta.length !== tb.length) return ta.length - tb.length;
    } else {
      const cmp = ta.localeCompare(tb, 'en', { sensitivity: 'base' });
      if (cmp !== 0) return cmp;
    }
  }
  return a.localeCompare(b, 'en');
}

export function sortStagesById(stages: readonly LevelData[]): LevelData[] {
  return [...stages].sort((a, b) => compareStageIds(a.id, b.id));
}

export function validateLevelData(level: unknown): level is LevelData {
  if (!level || typeof level !== 'object') return false;
  const obj = level as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim().length === 0) return false;
  if (typeof obj.width !== 'number' || typeof obj.height !== 'number') return false;
  if (!Number.isInteger(obj.width) || !Number.isInteger(obj.height)) return false;
  if (obj.width < 3 || obj.width > 30 || obj.height < 3 || obj.height > 30) return false;
  if (!obj.player || typeof obj.player !== 'object') return false;
  const p = obj.player as Record<string, unknown>;
  if (typeof p.x !== 'number' || typeof p.y !== 'number') return false;
  if (!Array.isArray(obj.walls) || !Array.isArray(obj.jellies) || !Array.isArray(obj.warps)) {
    return false;
  }
  return true;
}

export function upsertStage(
  stages: readonly LevelData[],
  level: LevelData,
  targetId?: string | null,
): UpsertResult {
  const cleaned: LevelData = { ...level, id: level.id.trim() };
  const next = [...stages];

  if (targetId && targetId.trim().length > 0) {
    const targetIdx = next.findIndex((s) => s.id === targetId);
    if (targetIdx !== -1) {
      if (cleaned.id !== targetId && next.some((s) => s.id === cleaned.id)) {
        throw new Error(`ステージ ID "${cleaned.id}" はすでに別のステージで使われています。`);
      }
      next[targetIdx] = cleaned;
      return { action: 'updated', stages: sortStagesById(next) };
    }
  }

  const sameIdIdx = next.findIndex((s) => s.id === cleaned.id);
  if (sameIdIdx !== -1) {
    next[sameIdIdx] = cleaned;
    return { action: 'updated', stages: sortStagesById(next) };
  }

  next.push(cleaned);
  return { action: 'added', stages: sortStagesById(next) };
}

export function deleteStage(stages: readonly LevelData[], id: string): LevelData[] {
  const idx = stages.findIndex((s) => s.id === id);
  if (idx === -1) {
    throw new Error(`ステージ ID "${id}" が見つかりません。`);
  }
  if (stages.length <= 1) {
    throw new Error('最後の1ステージは削除できません。');
  }
  return sortStagesById(stages.filter((s) => s.id !== id));
}
