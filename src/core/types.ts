export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Pos {
  readonly x: number;
  readonly y: number;
}

export const DIR_DELTA: Record<Direction, Pos> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const ALL_DIRECTIONS: readonly Direction[] = ['up', 'down', 'left', 'right'];

export type JellyColor = 'pink' | 'cyan' | 'lime' | 'amber' | 'violet';

export const ALL_JELLY_COLORS: readonly JellyColor[] = [
  'pink',
  'cyan',
  'lime',
  'amber',
  'violet',
];

export const TILE_FLOOR = 0;
export const TILE_WALL = 1;
export const TILE_VALLEY = 2;
export type TileKind = typeof TILE_FLOOR | typeof TILE_WALL | typeof TILE_VALLEY;

export interface Jelly {
  readonly id: number;
  readonly color: JellyColor;
  readonly cells: readonly Pos[];
}

export interface WarpZone {
  readonly id: number;
  readonly cells: readonly Pos[];
  /** null or undefined means any color can warp */
  readonly color: JellyColor | null;
  /** null or undefined means unlimited uses */
  readonly remainingUses: number | null;
}

export interface LevelJellyDef {
  readonly color: JellyColor;
  readonly cells: readonly Pos[];
}

export interface LevelWarpDef {
  readonly cells: readonly Pos[];
  readonly color?: JellyColor | null;
  readonly maxUses?: number | null;
}

export interface LevelData {
  readonly id: string;
  readonly name?: string;
  readonly width: number;
  readonly height: number;
  readonly walls: readonly Pos[];
  readonly valleys?: readonly Pos[];
  readonly player: Pos;
  readonly jellies: readonly LevelJellyDef[];
  readonly warps: readonly LevelWarpDef[];
  /** Optional guidance text (used in tutorial) */
  readonly description?: string;
}

export interface StaticMap {
  readonly width: number;
  readonly height: number;
  /** 0 = floor, 1 = wall, 2 = valley, indexed by y * width + x */
  readonly tiles: Uint8Array;
}

export interface GameState {
  readonly map: StaticMap;
  readonly player: Pos;
  readonly jellies: readonly Jelly[];
  readonly warps: readonly WarpZone[];
  readonly nextJellyId: number;
  readonly moves: number;
  readonly cleared: boolean;
  /** True if any jelly fell completely into a valley (unwinnable until Undo/Reset) */
  readonly failed: boolean;
}

export interface MovedCellInfo {
  readonly jellyId: number;
  readonly color: JellyColor;
  readonly from: Pos;
  readonly to: Pos;
}

export type StepEvent =
  | {
      readonly type: 'move';
      readonly dir: Direction;
      readonly playerFrom: Pos;
      readonly playerTo: Pos;
      readonly movedCells: readonly MovedCellInfo[];
    }
  | {
      readonly type: 'slice';
      readonly sourceJellyId: number;
      readonly newJellyIds: readonly number[];
      readonly color: JellyColor;
      readonly center: Pos;
    }
  | {
      readonly type: 'merge';
      readonly dir: Direction;
      readonly mergedGroups: readonly {
        readonly resultId: number;
        readonly mergedIds: readonly number[];
        readonly color: JellyColor;
        readonly center: Pos;
      }[];
    }
  | {
      readonly type: 'warp';
      readonly jellyId: number;
      readonly color: JellyColor;
      readonly cells: readonly Pos[];
      readonly warpId: number;
    }
  | {
      readonly type: 'fall';
      readonly jellyId: number;
      readonly color: JellyColor;
      readonly cells: readonly Pos[];
    }
  | {
      readonly type: 'blocked';
      readonly dir: Direction;
    };

export interface StepResult {
  readonly changed: boolean;
  readonly state: GameState;
  readonly events: readonly StepEvent[];
}

export function cellIdx(x: number, y: number, width: number): number {
  return y * width + x;
}

export function sortCells(cells: readonly Pos[]): Pos[] {
  return [...cells].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}
