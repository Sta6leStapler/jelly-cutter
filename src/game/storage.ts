import { GAME_CONFIG } from '../config';

const PROGRESS_KEY = `${GAME_CONFIG.storageKeyPrefix}progress`;

export interface StageRecord {
  cleared: boolean;
  bestMoves: number | null;
}

export type ProgressMap = Record<string, StageRecord>;

export function loadProgress(): ProgressMap {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as ProgressMap;
    }
  } catch {
    // ignore corrupted or unavailable localStorage
  }
  return {};
}

export function saveStageClear(stageId: string, moves: number): ProgressMap {
  const progress = loadProgress();
  const prev = progress[stageId];
  const bestMoves =
    prev && prev.bestMoves !== null ? Math.min(prev.bestMoves, moves) : moves;
  progress[stageId] = {
    cleared: true,
    bestMoves,
  };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // ignore storage quota errors
  }
  return progress;
}
