import { LevelData } from '../core/types';
import stagesJson from './stages.json';
import { sortStagesById } from './stageStore';

export const MAIN_STAGES: readonly LevelData[] = sortStagesById(
  stagesJson as unknown as LevelData[],
);
