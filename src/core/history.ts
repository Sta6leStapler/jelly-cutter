import { GameState } from './types';

export class StateHistory {
  private readonly initial: GameState;
  private stack: GameState[];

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

  push(state: GameState): void {
    this.stack.push(state);
  }

  undo(): GameState | null {
    if (this.stack.length <= 1) return null;
    this.stack.pop();
    return this.current;
  }

  reset(): GameState {
    this.stack = [this.initial];
    return this.initial;
  }
}
