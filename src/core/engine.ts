import {
  cellIdx,
  DIR_DELTA,
  Direction,
  GameState,
  Jelly,
  JellyColor,
  LevelData,
  MovedCellInfo,
  Pos,
  sortCells,
  StaticMap,
  StepEvent,
  StepResult,
  TILE_VALLEY,
  TILE_WALL,
  WarpZone,
} from './types';

function inBounds(x: number, y: number, w: number, h: number): boolean {
  return x >= 0 && y >= 0 && x < w && y < h;
}

/** Walls (and out-of-bounds) block both player and jellies, and cut jellies. */
function isWall(map: StaticMap, x: number, y: number): boolean {
  if (!inBounds(x, y, map.width, map.height)) return true;
  return map.tiles[y * map.width + x] === TILE_WALL;
}

/** Valleys block the player, while jellies can pass over them unless all cells are on valleys. */
function isValley(map: StaticMap, x: number, y: number): boolean {
  if (!inBounds(x, y, map.width, map.height)) return false;
  return map.tiles[y * map.width + x] === TILE_VALLEY;
}

function isPlayerBlocked(map: StaticMap, x: number, y: number): boolean {
  if (!inBounds(x, y, map.width, map.height)) return true;
  const tile = map.tiles[y * map.width + x];
  return tile === TILE_WALL || tile === TILE_VALLEY;
}

export function createStaticMap(
  width: number,
  height: number,
  walls: readonly Pos[],
  valleys: readonly Pos[] = [],
): StaticMap {
  const tiles = new Uint8Array(width * height);
  for (const v of valleys) {
    if (inBounds(v.x, v.y, width, height)) {
      tiles[v.y * width + v.x] = TILE_VALLEY;
    }
  }
  for (const w of walls) {
    if (inBounds(w.x, w.y, width, height)) {
      tiles[w.y * width + w.x] = TILE_WALL;
    }
  }
  return { width, height, tiles };
}

export function createGameState(level: LevelData): GameState {
  const map = createStaticMap(level.width, level.height, level.walls, level.valleys ?? []);
  let nextId = 1;
  const jellies: Jelly[] = level.jellies
    .filter((j) => j.cells.length > 0)
    .map((j) => ({
      id: nextId++,
      color: j.color,
      cells: sortCells(j.cells),
    }));

  const warps: WarpZone[] = level.warps
    .filter((w) => w.cells.length > 0)
    .map((w, idx) => ({
      id: idx + 1,
      cells: sortCells(w.cells),
      color: w.color ?? null,
      remainingUses: w.maxUses ?? null,
    }));

  return {
    map,
    player: { x: level.player.x, y: level.player.y },
    jellies,
    warps,
    nextJellyId: nextId,
    moves: 0,
    cleared: jellies.length === 0,
    failed: false,
  };
}

/**
 * Compute the set of cell indices belonging to jelly `ji` that are pinned
 * directly by a wall in direction `dir` (or stacked behind such a cell within the same jelly).
 * Note: Valleys do NOT pin or cut jellies.
 */
function computeWallPinned(
  jelly: Jelly,
  ji: number,
  cellToJelly: Int32Array,
  map: StaticMap,
  dx: number,
  dy: number,
): Set<number> {
  const w = map.width;
  const h = map.height;
  const pinned = new Set<number>();

  for (const c of jelly.cells) {
    const nx = c.x + dx;
    const ny = c.y + dy;
    if (isWall(map, nx, ny)) {
      let cx = c.x;
      let cy = c.y;
      while (inBounds(cx, cy, w, h)) {
        const idx = cellIdx(cx, cy, w);
        if (cellToJelly[idx] !== ji || pinned.has(idx)) break;
        pinned.add(idx);
        cx -= dx;
        cy -= dy;
      }
    }
  }
  return pinned;
}

function floodNonPinned(
  seeds: Iterable<number>,
  ji: number,
  excluded: Set<number>,
  cellToJelly: Int32Array,
  w: number,
  h: number,
): Set<number> {
  const result = new Set<number>();
  const queue: number[] = [];

  for (const s of seeds) {
    if (!excluded.has(s) && !result.has(s)) {
      result.add(s);
      queue.push(s);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur - cx) / w;

    const neighbors: [number, number][] = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (!inBounds(nx, ny, w, h)) continue;
      const nIdx = cellIdx(nx, ny, w);
      if (cellToJelly[nIdx] === ji && !excluded.has(nIdx) && !result.has(nIdx)) {
        result.add(nIdx);
        queue.push(nIdx);
      }
    }
  }

  return result;
}

export function splitConnectedComponents(cells: readonly Pos[], w: number, h: number): Pos[][] {
  if (cells.length <= 1) return cells.length === 1 ? [[cells[0]]] : [];

  const cellMap = new Map<number, Pos>();
  for (const c of cells) {
    cellMap.set(cellIdx(c.x, c.y, w), c);
  }

  const visited = new Set<number>();
  const components: Pos[][] = [];

  for (const c of cells) {
    const startIdx = cellIdx(c.x, c.y, w);
    if (visited.has(startIdx)) continue;

    const comp: Pos[] = [];
    const queue: Pos[] = [c];
    visited.add(startIdx);

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      comp.push(cur);

      const neighbors: [number, number][] = [
        [cur.x + 1, cur.y],
        [cur.x - 1, cur.y],
        [cur.x, cur.y + 1],
        [cur.x, cur.y - 1],
      ];
      for (const [nx, ny] of neighbors) {
        if (!inBounds(nx, ny, w, h)) continue;
        const nIdx = cellIdx(nx, ny, w);
        if (!visited.has(nIdx) && cellMap.has(nIdx)) {
          visited.add(nIdx);
          queue.push(cellMap.get(nIdx)!);
        }
      }
    }

    components.push(sortCells(comp));
  }

  components.sort((a, b) => {
    if (b.length !== a.length) return b.length - a.length;
    if (a[0].y !== b[0].y) return a[0].y - b[0].y;
    return a[0].x - b[0].x;
  });

  return components;
}

function centerOfCells(cells: readonly Pos[]): Pos {
  if (cells.length === 0) return { x: 0, y: 0 };
  let sx = 0;
  let sy = 0;
  for (const c of cells) {
    sx += c.x;
    sy += c.y;
  }
  return { x: sx / cells.length, y: sy / cells.length };
}

export function stepGame(state: GameState, dir: Direction): StepResult {
  if (state.cleared || state.failed) {
    return { changed: false, state, events: [] };
  }

  const { map, player, jellies } = state;
  const w = map.width;
  const h = map.height;
  const { x: dx, y: dy } = DIR_DELTA[dir];

  const tx = player.x + dx;
  const ty = player.y + dy;

  // Out of bounds, wall, or valley directly ahead of player -> player cannot step there
  if (isPlayerBlocked(map, tx, ty)) {
    return { changed: false, state, events: [{ type: 'blocked', dir }] };
  }

  const cellToJelly = new Int32Array(w * h);
  cellToJelly.fill(-1);
  for (let ji = 0; ji < jellies.length; ji++) {
    for (const c of jellies[ji].cells) {
      cellToJelly[cellIdx(c.x, c.y, w)] = ji;
    }
  }

  const targetIdx = cellIdx(tx, ty, w);
  const startJi = cellToJelly[targetIdx];

  // Empty floor: just walk
  if (startJi === -1) {
    const nextState: GameState = {
      ...state,
      player: { x: tx, y: ty },
      moves: state.moves + 1,
    };
    return {
      changed: true,
      state: nextState,
      events: [
        {
          type: 'move',
          dir,
          playerFrom: player,
          playerTo: { x: tx, y: ty },
          movedCells: [],
        },
      ],
    };
  }

  const wallPinnedCache = new Map<number, Set<number>>();
  const getWallPinned = (ji: number): Set<number> => {
    let s = wallPinnedCache.get(ji);
    if (!s) {
      s = computeWallPinned(jellies[ji], ji, cellToJelly, map, dx, dy);
      wallPinnedCache.set(ji, s);
    }
    return s;
  };

  if (getWallPinned(startJi).has(targetIdx)) {
    return { changed: false, state, events: [{ type: 'blocked', dir }] };
  }

  const pushedCells = new Map<number, Set<number>>();
  const movingCells = new Map<number, Set<number>>();
  const pushEdges = new Map<number, Set<number>>();
  const revPushEdges = new Map<number, Set<number>>();
  const directlyWallBlocked = new Set<number>();

  const addPushSeed = (ji: number, cIdx: number): boolean => {
    let seeds = pushedCells.get(ji);
    if (!seeds) {
      seeds = new Set<number>();
      pushedCells.set(ji, seeds);
    }
    if (seeds.has(cIdx)) return false;
    seeds.add(cIdx);
    return true;
  };

  const addPushEdge = (fromJi: number, toJi: number): void => {
    let out = pushEdges.get(fromJi);
    if (!out) {
      out = new Set<number>();
      pushEdges.set(fromJi, out);
    }
    out.add(toJi);

    let rev = revPushEdges.get(toJi);
    if (!rev) {
      rev = new Set<number>();
      revPushEdges.set(toJi, rev);
    }
    rev.add(fromJi);
  };

  addPushSeed(startJi, targetIdx);
  const workQueue: number[] = [startJi];
  const inWorkQueue = new Set<number>([startJi]);

  while (workQueue.length > 0) {
    const ji = workQueue.shift()!;
    inWorkQueue.delete(ji);

    const pinned = getWallPinned(ji);
    const seeds = pushedCells.get(ji)!;

    let hitWallPin = false;
    for (const s of seeds) {
      if (pinned.has(s)) {
        hitWallPin = true;
        break;
      }
    }

    if (hitWallPin) {
      directlyWallBlocked.add(ji);
      continue;
    }

    const prevMoving = movingCells.get(ji) ?? new Set<number>();
    const nextMoving = floodNonPinned(seeds, ji, pinned, cellToJelly, w, h);

    if (nextMoving.size === prevMoving.size) {
      let same = true;
      for (const c of nextMoving) {
        if (!prevMoving.has(c)) {
          same = false;
          break;
        }
      }
      if (same) continue;
    }

    movingCells.set(ji, nextMoving);

    for (const cIdx of nextMoving) {
      const cx = cIdx % w;
      const cy = (cIdx - cx) / w;
      const nx = cx + dx;
      const ny = cy + dy;
      const nIdx = cellIdx(nx, ny, w);
      const otherJi = cellToJelly[nIdx];
      if (otherJi !== -1 && otherJi !== ji) {
        addPushEdge(ji, otherJi);
        if (addPushSeed(otherJi, nIdx) && !inWorkQueue.has(otherJi)) {
          workQueue.push(otherJi);
          inWorkQueue.add(otherJi);
        }
      }
    }
  }

  // Blocked by jelly-to-jelly blockage -> check for same-color merge
  if (directlyWallBlocked.size > 0) {
    const isBlocked = new Set<number>(directlyWallBlocked);
    const bQueue: number[] = [...directlyWallBlocked];
    while (bQueue.length > 0) {
      const cur = bQueue.shift()!;
      const callers = revPushEdges.get(cur);
      if (!callers) continue;
      for (const prev of callers) {
        if (!isBlocked.has(prev)) {
          isBlocked.add(prev);
          bQueue.push(prev);
        }
      }
    }

    const parent = jellies.map((_, idx) => idx);
    const find = (x: number): number => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };
    const unite = (a: number, b: number): void => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) {
        if (ra < rb) parent[rb] = ra;
        else parent[ra] = rb;
      }
    };

    let anyMerge = false;
    for (const [u, targets] of pushEdges.entries()) {
      if (!isBlocked.has(u)) continue;
      for (const v of targets) {
        if (!isBlocked.has(v)) continue;
        if (jellies[u].color === jellies[v].color) {
          unite(u, v);
          anyMerge = true;
        }
      }
    }

    if (!anyMerge) {
      return { changed: false, state, events: [{ type: 'blocked', dir }] };
    }

    const groups = new Map<number, number[]>();
    for (let i = 0; i < jellies.length; i++) {
      const r = find(i);
      let list = groups.get(r);
      if (!list) {
        list = [];
        groups.set(r, list);
      }
      list.push(i);
    }

    const nextJellies: Jelly[] = [];
    const mergedGroups: {
      resultId: number;
      mergedIds: number[];
      color: JellyColor;
      center: Pos;
    }[] = [];

    for (const members of groups.values()) {
      if (members.length === 1) {
        nextJellies.push(jellies[members[0]]);
      } else {
        const base = jellies[members[0]];
        const combinedCells: Pos[] = [];
        const mergedIds: number[] = [];
        for (const mi of members) {
          mergedIds.push(jellies[mi].id);
          for (const c of jellies[mi].cells) {
            combinedCells.push(c);
          }
        }
        const sorted = sortCells(combinedCells);
        nextJellies.push({
          id: base.id,
          color: base.color,
          cells: sorted,
        });
        mergedGroups.push({
          resultId: base.id,
          mergedIds,
          color: base.color,
          center: centerOfCells(sorted),
        });
      }
    }

    const nextState: GameState = {
      ...state,
      jellies: nextJellies,
      moves: state.moves + 1,
    };

    return {
      changed: true,
      state: nextState,
      events: [{ type: 'merge', dir, mergedGroups }],
    };
  }

  // Move all cells in movingCells by 1 step in `dir`
  const movedCellInfos: MovedCellInfo[] = [];
  const events: StepEvent[] = [];
  let nextJellyId = state.nextJellyId;
  const postMoveJellies: Jelly[] = [];

  for (let ji = 0; ji < jellies.length; ji++) {
    const jelly = jellies[ji];
    const moving = movingCells.get(ji);
    if (!moving || moving.size === 0) {
      postMoveJellies.push(jelly);
      continue;
    }

    const updatedCells: Pos[] = [];
    for (const c of jelly.cells) {
      const idx = cellIdx(c.x, c.y, w);
      if (moving.has(idx)) {
        const dest = { x: c.x + dx, y: c.y + dy };
        updatedCells.push(dest);
        movedCellInfos.push({
          jellyId: jelly.id,
          color: jelly.color,
          from: c,
          to: dest,
        });
      } else {
        updatedCells.push(c);
      }
    }

    const components = splitConnectedComponents(updatedCells, w, h);
    if (components.length === 1) {
      postMoveJellies.push({
        id: jelly.id,
        color: jelly.color,
        cells: components[0],
      });
    } else {
      const newIds: number[] = [];
      components.forEach((comp, compIdx) => {
        const assignedId = compIdx === 0 ? jelly.id : nextJellyId++;
        newIds.push(assignedId);
        postMoveJellies.push({
          id: assignedId,
          color: jelly.color,
          cells: comp,
        });
      });
      events.push({
        type: 'slice',
        sourceJellyId: jelly.id,
        newJellyIds: newIds,
        color: jelly.color,
        center: centerOfCells(updatedCells),
      });
    }
  }

  events.unshift({
    type: 'move',
    dir,
    playerFrom: player,
    playerTo: { x: tx, y: ty },
    movedCells: movedCellInfos,
  });

  // Valley fall check: a jelly falls if ALL of its cells are on valley tiles
  let anyFell = false;
  const afterFallJellies: Jelly[] = [];
  for (const jelly of postMoveJellies) {
    let allOnValley = true;
    for (const c of jelly.cells) {
      if (!isValley(map, c.x, c.y)) {
        allOnValley = false;
        break;
      }
    }
    if (allOnValley) {
      anyFell = true;
      events.push({
        type: 'fall',
        jellyId: jelly.id,
        color: jelly.color,
        cells: jelly.cells,
      });
    } else {
      afterFallJellies.push(jelly);
    }
  }

  // Apply automatic immediate warps
  const nextWarps: WarpZone[] = state.warps.map((wz) => ({ ...wz }));
  const warpCellSets = nextWarps.map((wz) => {
    const set = new Set<number>();
    for (const c of wz.cells) {
      set.add(cellIdx(c.x, c.y, w));
    }
    return set;
  });

  const survivingJellies: Jelly[] = [];
  for (const jelly of afterFallJellies) {
    let warpedBy: number | null = null;

    for (let wi = 0; wi < nextWarps.length; wi++) {
      const wz = nextWarps[wi];
      if (wz.remainingUses !== null && wz.remainingUses <= 0) continue;
      if (wz.color !== null && wz.color !== jelly.color) continue;

      const cellSet = warpCellSets[wi];
      let allInside = true;
      for (const c of jelly.cells) {
        if (!cellSet.has(cellIdx(c.x, c.y, w))) {
          allInside = false;
          break;
        }
      }

      if (allInside) {
        warpedBy = wz.id;
        if (wz.remainingUses !== null) {
          nextWarps[wi] = { ...wz, remainingUses: wz.remainingUses - 1 };
        }
        break;
      }
    }

    if (warpedBy !== null) {
      events.push({
        type: 'warp',
        jellyId: jelly.id,
        color: jelly.color,
        cells: jelly.cells,
        warpId: warpedBy,
      });
    } else {
      survivingJellies.push(jelly);
    }
  }

  const nextState: GameState = {
    map,
    player: { x: tx, y: ty },
    jellies: survivingJellies,
    warps: nextWarps,
    nextJellyId,
    moves: state.moves + 1,
    failed: anyFell,
    cleared: !anyFell && survivingJellies.length === 0,
  };

  return {
    changed: true,
    state: nextState,
    events,
  };
}
