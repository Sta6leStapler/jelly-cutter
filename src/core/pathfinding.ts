import {
  ALL_DIRECTIONS,
  cellIdx,
  DIR_DELTA,
  Direction,
  GameState,
  Pos,
  TILE_FLOOR,
} from './types';

/**
 * Find the shortest walkable path from `state.player` to `target` without pushing any jelly
 * and without stepping onto walls or valleys.
 * Returns `null` if `target` is out of bounds, blocked, occupied by a jelly, or unreachable.
 */
export function findEmptyFloorPath(state: GameState, target: Pos): Direction[] | null {
  const { width: w, height: h, tiles } = state.map;
  if (target.x < 0 || target.y < 0 || target.x >= w || target.y >= h) return null;

  const startIdx = cellIdx(state.player.x, state.player.y, w);
  const targetIdx = cellIdx(target.x, target.y, w);
  if (startIdx === targetIdx) return [];

  if (tiles[targetIdx] !== TILE_FLOOR) return null;

  const total = w * h;
  const blocked = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (tiles[i] !== TILE_FLOOR) blocked[i] = 1;
  }
  for (const j of state.jellies) {
    for (const c of j.cells) {
      blocked[c.y * w + c.x] = 1;
    }
  }

  if (blocked[targetIdx] === 1) return null;

  const parent = new Int32Array(total);
  parent.fill(-2);
  const parentDir = new Int8Array(total);
  const queue = new Int32Array(total);

  parent[startIdx] = -1;
  queue[0] = startIdx;
  let head = 0;
  let tail = 1;

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;

    for (let d = 0; d < 4; d++) {
      const delta = DIR_DELTA[ALL_DIRECTIONS[d]];
      const nx = cx + delta.x;
      const ny = cy + delta.y;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (blocked[nIdx] === 0 && parent[nIdx] === -2) {
        parent[nIdx] = cur;
        parentDir[nIdx] = d;
        if (nIdx === targetIdx) {
          const path: Direction[] = [];
          let p = targetIdx;
          while (parent[p] !== -1) {
            path.push(ALL_DIRECTIONS[parentDir[p]]);
            p = parent[p];
          }
          path.reverse();
          return path;
        }
        queue[tail++] = nIdx;
      }
    }
  }

  return null;
}

/**
 * Check if `target` is orthogonally adjacent to `state.player` and occupied by a jelly.
 * Returns the push direction if so, or `null` otherwise.
 */
export function getAdjacentJellyPushDir(state: GameState, target: Pos): Direction | null {
  const dx = target.x - state.player.x;
  const dy = target.y - state.player.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;

  const hasJelly = state.jellies.some((j) =>
    j.cells.some((c) => c.x === target.x && c.y === target.y),
  );
  if (!hasJelly) return null;

  if (dx === 1) return 'right';
  if (dx === -1) return 'left';
  if (dy === 1) return 'down';
  return 'up';
}
