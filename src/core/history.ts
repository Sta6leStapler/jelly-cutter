import { GameState } from './types';

export class StateHistory {
  private readonly initial: GameState;
  private stack: GameState[];
  private redoStack: GameState[] = [];

  constructor(initial: GameState) {
    this.initial = initial;
    this.stack = [initial];
  }

  get current(): GameState {
    return this.stack[this.stack.length - 1];
  }

  get canUndo(): boolean {
    return this.stack.length > 1;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  push(state: GameState): void {
    this.stack.push(state);
    this.redoStack.length = 0;
  }

  undo(): GameState | null {
    if (this.stack.length <= 1) return null;
    const popped = this.stack.pop()!;
    this.redoStack.push(popped);
    return this.current;
  }

  redo(): GameState | null {
    if (this.redoStack.length === 0) return null;
    const next = this.redoStack.pop()!;
    this.stack.push(next);
    return this.current;
  }

  reset(): GameState {
    this.stack = [this.initial];
    this.redoStack = [];
    return this.initial;
  }
}
