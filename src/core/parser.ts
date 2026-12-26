import { splitConnectedComponents } from './engine';
import { JellyColor, LevelData, LevelJellyDef, LevelWarpDef, Pos } from './types';

export interface AsciiParseOptions {
  id: string;
  name?: string;
  description?: string;
  /** Map character -> JellyColor (default: '$'/'A' -> 'pink', 'B' -> 'cyan', 'C' -> 'lime', 'D' -> 'amber', 'E' -> 'violet') */
  jellyChars?: Record<string, JellyColor>;
  /**
   * Map character -> warp color (null = any color).
   * Default: '.' or '*' -> any color, 'p' -> pink, 'c' -> cyan, 'l' -> lime, 'a' -> amber, 'v' -> violet
   */
  warpChars?: Record<string, JellyColor | null>;
}

const DEFAULT_JELLY_CHARS: Record<string, JellyColor> = {
  $: 'pink',
  A: 'pink',
  B: 'cyan',
  C: 'lime',
  D: 'amber',
  E: 'violet',
};

const DEFAULT_WARP_CHARS: Record<string, JellyColor | null> = {
  '.': null,
  '*': null,
  p: 'pink',
  c: 'cyan',
  l: 'lime',
  a: 'amber',
  v: 'violet',
};

/**
 * Convenience helper to create a LevelData from an ASCII grid.
 * Note: Adjacent cells with the SAME character are grouped into one jelly/warp zone.
 * Use digits '1'-'9' or distinct uppercase letters (via jellyChars) to create separate adjacent jellies of the same color.
 */
export function parseAsciiLevel(ascii: string, opts: AsciiParseOptions): LevelData {
  const jellyChars = { ...DEFAULT_JELLY_CHARS, ...opts.jellyChars };
  const warpChars = { ...DEFAULT_WARP_CHARS, ...opts.warpChars };

  const lines = ascii
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line, idx, arr) => {
      // Trim leading/trailing empty lines only
      if (idx === 0 && line.trim() === '') return false;
      if (idx === arr.length - 1 && line.trim() === '') return false;
      return true;
    });

  const height = lines.length;
  const width = Math.max(...lines.map((l) => l.length));

  const walls: Pos[] = [];
  const valleys: Pos[] = [];
  let player: Pos | null = null;
  const jellyCharBuckets = new Map<string, Pos[]>();
  const warpCharBuckets = new Map<string, Pos[]>();

  for (let y = 0; y < height; y++) {
    const line = lines[y];
    for (let x = 0; x < line.length; x++) {
      const ch = line[x];
      if (ch === '#') {
        walls.push({ x, y });
      } else if (ch === '~') {
        valleys.push({ x, y });
      } else if (ch === '@') {
        player = { x, y };
      } else if (ch in jellyChars) {
        let list = jellyCharBuckets.get(ch);
        if (!list) {
          list = [];
          jellyCharBuckets.set(ch, list);
        }
        list.push({ x, y });
      } else if (ch in warpChars) {
        let list = warpCharBuckets.get(ch);
        if (!list) {
          list = [];
          warpCharBuckets.set(ch, list);
        }
        list.push({ x, y });
      }
    }
  }

  if (!player) {
    throw new Error(`Level "${opts.id}" is missing a player '@'`);
  }

  const jellies: LevelJellyDef[] = [];
  for (const [ch, cells] of jellyCharBuckets.entries()) {
    const color = jellyChars[ch];
    const comps = splitConnectedComponents(cells, width, height);
    for (const comp of comps) {
      jellies.push({ color, cells: comp });
    }
  }

  const warps: LevelWarpDef[] = [];
  for (const [ch, cells] of warpCharBuckets.entries()) {
    const color = warpChars[ch];
    const comps = splitConnectedComponents(cells, width, height);
    for (const comp of comps) {
      warps.push({ cells: comp, color });
    }
  }

  return {
    id: opts.id,
    ...(opts.name ? { name: opts.name } : {}),
    ...(opts.description ? { description: opts.description } : {}),
    width,
    height,
    walls,
    ...(valleys.length > 0 ? { valleys } : {}),
    player,
    jellies,
    warps,
  };
}
