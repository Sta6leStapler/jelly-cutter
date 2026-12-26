import { LevelData } from '../core/types';
import { solveLevel, SolveMode, SolveResult } from './solver';

export interface SolverWorkerRequest {
  readonly id: number;
  readonly level: LevelData;
  readonly mode?: SolveMode;
  readonly maxStates?: number;
  readonly maxPushes?: number;
}

export type SolverWorkerResponse =
  | {
      readonly type: 'progress';
      readonly id: number;
      readonly explored: number;
      readonly depth: number;
      readonly pruned: number;
    }
  | {
      readonly type: 'result';
      readonly id: number;
      readonly result: SolveResult;
    };

self.onmessage = (event: MessageEvent<SolverWorkerRequest>) => {
  const { id, level, mode, maxStates, maxPushes } = event.data;
  const result = solveLevel(level, {
    mode,
    maxStates,
    maxPushes,
    onProgress: (explored, depth, pruned) => {
      const msg: SolverWorkerResponse = { type: 'progress', id, explored, depth, pruned };
      self.postMessage(msg);
    },
  });
  const doneMsg: SolverWorkerResponse = { type: 'result', id, result };
  self.postMessage(doneMsg);
};
