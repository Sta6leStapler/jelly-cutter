import {
  cellIdx,
  DIR_DELTA,
  Direction,
  GameState,
  Jelly,
  JellyColor,
  Pos,
  StepEvent,
  TILE_FLOOR,
  TILE_VALLEY,
  TILE_WALL,
} from '../core/types';
import { BOARD_COLORS, JELLY_THEMES } from './palette';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface WarpingGhost {
  color: JellyColor;
  cells: readonly Pos[];
  progress: number;
}

export interface FallingGhost {
  color: JellyColor;
  cells: readonly Pos[];
  progress: number;
}

export interface MoveAnim {
  progress: number;
  duration: number;
  dir: Direction;
  playerFrom: Pos;
  playerTo: Pos;
  /** Map cell index (target pos) -> offset from old pos */
  movedToOffset: Map<number, Pos>;
}

export interface BlockedAnim {
  progress: number;
  duration: number;
  dir: Direction;
}

export interface BounceAnim {
  jellyId: number;
  progress: number;
  duration: number;
}

export interface RenderAnimState {
  time: number;
  facing: Direction;
  move: MoveAnim | null;
  blocked: BlockedAnim | null;
  warps: WarpingGhost[];
  falls: FallingGhost[];
  bounces: BounceAnim[];
  particles: Particle[];
}

export function createRenderAnimState(): RenderAnimState {
  return {
    time: 0,
    facing: 'down',
    move: null,
    blocked: null,
    warps: [],
    falls: [],
    bounces: [],
    particles: [],
  };
}

export function triggerStepAnimations(
  anim: RenderAnimState,
  events: readonly StepEvent[],
  mapWidth: number,
): void {
  for (const ev of events) {
    if (ev.type === 'move') {
      anim.facing = ev.dir;
      const movedToOffset = new Map<number, Pos>();
      for (const mc of ev.movedCells) {
        movedToOffset.set(cellIdx(mc.to.x, mc.to.y, mapWidth), {
          x: mc.from.x - mc.to.x,
          y: mc.from.y - mc.to.y,
        });
      }
      anim.move = {
        progress: 0,
        duration: 0.115,
        dir: ev.dir,
        playerFrom: ev.playerFrom,
        playerTo: ev.playerTo,
        movedToOffset,
      };
    } else if (ev.type === 'blocked') {
      anim.facing = ev.dir;
      anim.blocked = {
        progress: 0,
        duration: 0.11,
        dir: ev.dir,
      };
    } else if (ev.type === 'slice') {
      const theme = JELLY_THEMES[ev.color];
      for (const id of ev.newJellyIds) {
        anim.bounces.push({ jellyId: id, progress: 0, duration: 0.28 });
      }
      spawnBurst(anim.particles, ev.center.x + 0.5, ev.center.y + 0.5, theme.light, 12);
      spawnBurst(anim.particles, ev.center.x + 0.5, ev.center.y + 0.5, '#FFFFFF', 8);
    } else if (ev.type === 'merge') {
      anim.facing = ev.dir;
      for (const g of ev.mergedGroups) {
        const theme = JELLY_THEMES[g.color];
        anim.bounces.push({ jellyId: g.resultId, progress: 0, duration: 0.32 });
        spawnBurst(anim.particles, g.center.x + 0.5, g.center.y + 0.5, theme.fill, 14);
        spawnBurst(anim.particles, g.center.x + 0.5, g.center.y + 0.5, '#FFF59D', 6);
      }
    } else if (ev.type === 'warp') {
      const theme = JELLY_THEMES[ev.color];
      anim.warps.push({ color: ev.color, cells: ev.cells, progress: 0 });
      for (const c of ev.cells) {
        spawnBurst(anim.particles, c.x + 0.5, c.y + 0.5, theme.light, 8);
        spawnBurst(anim.particles, c.x + 0.5, c.y + 0.5, '#FFFFFF', 5);
      }
    } else if (ev.type === 'fall') {
      anim.falls.push({ color: ev.color, cells: ev.cells, progress: 0 });
    }
  }
}

function spawnBurst(
  particles: Particle[],
  gx: number,
  gy: number,
  color: string,
  count: number,
): void {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const speed = 1.4 + Math.random() * 2.2;
    particles.push({
      x: gx,
      y: gy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: 0.06 + Math.random() * 0.06,
      color,
      life: 0,
      maxLife: 0.35 + Math.random() * 0.25,
    });
  }
}

export function updateRenderAnim(anim: RenderAnimState, dt: number): void {
  anim.time += dt;

  if (anim.move) {
    anim.move.progress += dt / anim.move.duration;
    if (anim.move.progress >= 1) {
      anim.move = null;
    }
  }

  if (anim.blocked) {
    anim.blocked.progress += dt / anim.blocked.duration;
    if (anim.blocked.progress >= 1) {
      anim.blocked = null;
    }
  }

  for (let i = anim.warps.length - 1; i >= 0; i--) {
    anim.warps[i].progress += dt / 0.26;
    if (anim.warps[i].progress >= 1) {
      anim.warps.splice(i, 1);
    }
  }

  for (let i = anim.falls.length - 1; i >= 0; i--) {
    anim.falls[i].progress += dt / 0.36;
    if (anim.falls[i].progress >= 1) {
      anim.falls.splice(i, 1);
    }
  }

  for (let i = anim.bounces.length - 1; i >= 0; i--) {
    anim.bounces[i].progress += dt / anim.bounces[i].duration;
    if (anim.bounces[i].progress >= 1) {
      anim.bounces.splice(i, 1);
    }
  }

  for (let i = anim.particles.length - 1; i >= 0; i--) {
    const p = anim.particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) {
      anim.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
  }
}

export interface BoardMetrics {
  cellSize: number;
  offsetX: number;
  offsetY: number;
  boardW: number;
  boardH: number;
}

export function computeBoardMetrics(
  canvasW: number,
  canvasH: number,
  gridW: number,
  gridH: number,
  padding = 12,
): BoardMetrics {
  const availW = Math.max(10, canvasW - padding * 2);
  const availH = Math.max(10, canvasH - padding * 2);
  const cellSize = Math.floor(Math.min(availW / gridW, availH / gridH));
  const boardW = cellSize * gridW;
  const boardH = cellSize * gridH;
  const offsetX = Math.floor((canvasW - boardW) / 2);
  const offsetY = Math.floor((canvasH - boardH) / 2);
  return { cellSize, offsetX, offsetY, boardW, boardH };
}

function easeOutCubic(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  rTL: number,
  rTR: number,
  rBR: number,
  rBL: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + rTL, y);
  ctx.lineTo(x + w - rTR, y);
  if (rTR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rTR);
  ctx.lineTo(x + w, y + h - rBR);
  if (rBR > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - rBR, y + h);
  ctx.lineTo(x + rBL, y + h);
  if (rBL > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - rBL);
  ctx.lineTo(x, y + rTL);
  if (rTL > 0) ctx.quadraticCurveTo(x, y, x + rTL, y);
  ctx.closePath();
}

export interface RenderOptions {
  anim?: RenderAnimState;
  showGrid?: boolean;
  padding?: number;
  highlightCell?: Pos | null;
}

/**
 * Render the full puzzle board onto a 2D canvas context.
 * Works for live animated gameplay, static stage previews, and the level editor.
 */
export function renderGameState(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  canvasW: number,
  canvasH: number,
  opts: RenderOptions = {},
): BoardMetrics {
  const { map, player, jellies, warps } = state;
  const anim = opts.anim;
  const time = anim?.time ?? 0;
  const padding = opts.padding ?? 12;
  const metrics = computeBoardMetrics(canvasW, canvasH, map.width, map.height, padding);
  const { cellSize: cs, offsetX: ox, offsetY: oy, boardW, boardH } = metrics;

  ctx.clearRect(0, 0, canvasW, canvasH);

  // Soft board backdrop with rounded shadow
  ctx.save();
  ctx.fillStyle = BOARD_COLORS.bg;
  drawRoundedRectPath(ctx, ox - 6, oy - 6, boardW + 12, boardH + 12, 14, 14, 14, 14);
  ctx.fill();
  ctx.restore();

  // 1. Floor & Valley tiles
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const tile = map.tiles[y * map.width + x];
      if (tile === TILE_WALL) continue;
      const px = ox + x * cs;
      const py = oy + y * cs;

      if (tile === TILE_VALLEY) {
        const hasT = y > 0 && map.tiles[(y - 1) * map.width + x] === TILE_VALLEY;
        const hasB = y < map.height - 1 && map.tiles[(y + 1) * map.width + x] === TILE_VALLEY;
        const hasL = x > 0 && map.tiles[y * map.width + (x - 1)] === TILE_VALLEY;
        const hasR = x < map.width - 1 && map.tiles[y * map.width + (x + 1)] === TILE_VALLEY;

        // Deep valley base
        ctx.fillStyle = BOARD_COLORS.valleyDeep;
        ctx.fillRect(px, py, cs, cs);

        // Inner cliff ledge shadow along exposed top/left/right edges to convey depth
        const rimH = Math.max(4, Math.floor(cs * 0.2));
        const sideW = Math.max(2, Math.floor(cs * 0.08));
        if (!hasT) {
          ctx.fillStyle = BOARD_COLORS.valleyRim;
          ctx.fillRect(px, py, cs, rimH);
          ctx.fillStyle = BOARD_COLORS.valleyAbyss;
          ctx.fillRect(px, py + rimH, cs, Math.max(2, cs * 0.08));
        }
        if (!hasL) {
          ctx.fillStyle = BOARD_COLORS.valleyAbyss;
          ctx.fillRect(px, py, sideW, cs);
        }
        if (!hasR) {
          ctx.fillStyle = BOARD_COLORS.valleyAbyss;
          ctx.fillRect(px + cs - sideW, py, sideW, cs);
        }
        if (!hasB) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
          ctx.fillRect(px, py + cs - 2, cs, 2);
        }

        // Subtle diagonal chasm stripes so valley is unmistakably distinct from walls
        ctx.save();
        ctx.beginPath();
        ctx.rect(px, py + (!hasT ? rimH : 0), cs, cs - (!hasT ? rimH : 0));
        ctx.clip();
        ctx.strokeStyle = BOARD_COLORS.valleyStripe;
        ctx.lineWidth = Math.max(2, cs * 0.07);
        const step = Math.max(8, cs * 0.34);
        for (let d = -cs; d <= cs * 2; d += step) {
          ctx.beginPath();
          ctx.moveTo(px + d, py);
          ctx.lineTo(px + d - cs * 0.65, py + cs);
          ctx.stroke();
        }
        ctx.restore();

        if (opts.showGrid) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, cs - 1, cs - 1);
        }
        continue;
      }

      if (tile === TILE_FLOOR) {
        ctx.fillStyle = (x + y) % 2 === 0 ? BOARD_COLORS.floorA : BOARD_COLORS.floorB;
        ctx.fillRect(px, py, cs, cs);
        if (opts.showGrid) {
          ctx.strokeStyle = 'rgba(84, 88, 115, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 0.5, py + 0.5, cs - 1, cs - 1);
        }
      }
    }
  }

  // 2. Warp zones (rendered seamlessly across multi-cell regions)
  for (const wz of warps) {
    const isDepleted = wz.remainingUses !== null && wz.remainingUses <= 0;
    const cellSet = new Set<number>(wz.cells.map((c) => cellIdx(c.x, c.y, map.width)));
    const theme = wz.color ? JELLY_THEMES[wz.color] : null;
    const isRainbow = !isDepleted && theme === null;

    let fillStyle: string | CanvasGradient;
    let strokeStyle: string | CanvasGradient;
    const badgeFill = isDepleted ? '#94A3B8' : theme ? theme.warpStroke : '#2B2D42';

    if (isRainbow) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const c of wz.cells) {
        if (c.x < minX) minX = c.x;
        if (c.x > maxX) maxX = c.x;
        if (c.y < minY) minY = c.y;
        if (c.y > maxY) maxY = c.y;
      }
      const gx0 = ox + minX * cs;
      const gy0 = oy + minY * cs;
      const gx1 = ox + (maxX + 1) * cs;
      const gy1 = oy + (maxY + 1) * cs;
      // Gentle animated hue shift across the rainbow spectrum
      const hueBase = (time * 38) % 360;

      const fGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      fGrad.addColorStop(0.0, `hsla(${(hueBase + 340) % 360}, 95%, 64%, 0.30)`);
      fGrad.addColorStop(0.25, `hsla(${(hueBase + 42) % 360}, 95%, 56%, 0.30)`);
      fGrad.addColorStop(0.5, `hsla(${(hueBase + 115) % 360}, 78%, 52%, 0.30)`);
      fGrad.addColorStop(0.75, `hsla(${(hueBase + 195) % 360}, 92%, 55%, 0.30)`);
      fGrad.addColorStop(1.0, `hsla(${(hueBase + 310) % 360}, 90%, 64%, 0.30)`);
      fillStyle = fGrad;

      const sGrad = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
      sGrad.addColorStop(0.0, `hsl(${(hueBase + 340) % 360}, 92%, 56%)`);
      sGrad.addColorStop(0.28, `hsl(${(hueBase + 42) % 360}, 95%, 48%)`);
      sGrad.addColorStop(0.56, `hsl(${(hueBase + 120) % 360}, 72%, 44%)`);
      sGrad.addColorStop(0.82, `hsl(${(hueBase + 198) % 360}, 92%, 48%)`);
      sGrad.addColorStop(1.0, `hsl(${(hueBase + 340) % 360}, 92%, 56%)`);
      strokeStyle = sGrad;
    } else {
      fillStyle = isDepleted
        ? 'rgba(148, 163, 184, 0.2)'
        : theme
          ? theme.warpFill
          : BOARD_COLORS.anyWarpFill;
      strokeStyle = isDepleted
        ? '#94A3B8'
        : theme
          ? theme.warpStroke
          : BOARD_COLORS.anyWarpStroke;
    }

    const pad = Math.max(2, cs * 0.08);
    const radius = Math.max(4, cs * 0.22);

    // Fill connected warp region
    ctx.save();
    for (const c of wz.cells) {
      const hasT = cellSet.has(cellIdx(c.x, c.y - 1, map.width));
      const hasB = cellSet.has(cellIdx(c.x, c.y + 1, map.width));
      const hasL = cellSet.has(cellIdx(c.x - 1, c.y, map.width));
      const hasR = cellSet.has(cellIdx(c.x + 1, c.y, map.width));

      const x0 = ox + c.x * cs + (hasL ? 0 : pad);
      const y0 = oy + c.y * cs + (hasT ? 0 : pad);
      const x1 = ox + (c.x + 1) * cs - (hasR ? 0 : pad);
      const y1 = oy + (c.y + 1) * cs - (hasB ? 0 : pad);

      ctx.fillStyle = fillStyle;
      drawRoundedRectPath(
        ctx,
        x0,
        y0,
        x1 - x0,
        y1 - y0,
        !hasT && !hasL ? radius : 0,
        !hasT && !hasR ? radius : 0,
        !hasB && !hasR ? radius : 0,
        !hasB && !hasL ? radius : 0,
      );
      ctx.fill();

      // Animated dashed outer border along exposed warp edges
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = Math.max(2, cs * 0.068);
      ctx.setLineDash([Math.max(3, cs * 0.14), Math.max(2, cs * 0.1)]);
      ctx.lineDashOffset = -time * 18;
      ctx.beginPath();
      if (!hasT) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y0);
      }
      if (!hasB) {
        ctx.moveTo(x0, y1);
        ctx.lineTo(x1, y1);
      }
      if (!hasL) {
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0, y1);
      }
      if (!hasR) {
        ctx.moveTo(x1, y0);
        ctx.lineTo(x1, y1);
      }
      ctx.stroke();

      // Swirling portal emblem inside each warp cell
      ctx.setLineDash([]);
      if (!isDepleted) {
        const cx = ox + (c.x + 0.5) * cs;
        const cy = oy + (c.y + 0.5) * cs;
        const r = cs * 0.22;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(time * 1.4 + (c.x + c.y) * 0.4);
        ctx.lineWidth = Math.max(1.5, cs * 0.048);
        ctx.lineCap = 'round';
        if (isRainbow) {
          // Distinct 3-color rainbow pinwheel swirl
          const swirlColors = ['#FF4F8B', '#F59E0B', '#0EA5E9'];
          ctx.globalAlpha = 0.72;
          for (let s = 0; s < 3; s++) {
            const a0 = (s * Math.PI * 2) / 3;
            ctx.strokeStyle = swirlColors[s];
            ctx.beginPath();
            ctx.arc(0, 0, r, a0, a0 + Math.PI * 0.46);
            ctx.stroke();
          }
          ctx.strokeStyle = '#52B82E';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.48, 0, Math.PI * 1.25);
          ctx.stroke();
        } else {
          ctx.strokeStyle = strokeStyle;
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 1.35);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.5, Math.PI, Math.PI * 2.2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // If warp has remainingUses limit, show small badge on first cell
    if (wz.remainingUses !== null && wz.cells.length > 0) {
      const c = wz.cells[0];
      const bx = ox + (c.x + 0.82) * cs;
      const by = oy + (c.y + 0.2) * cs;
      ctx.fillStyle = badgeFill;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(7, cs * 0.18), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `bold ${Math.max(9, Math.floor(cs * 0.22))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(wz.remainingUses), bx, by + 0.5);
    }
    ctx.restore();
  }

  // 3. Walls (crisp hard blocks so "wall = cutter" feels unmistakable)
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (map.tiles[y * map.width + x] !== TILE_WALL) continue;
      const px = ox + x * cs;
      const py = oy + y * cs;

      const hasT = y > 0 && map.tiles[(y - 1) * map.width + x] === TILE_WALL;
      const hasB = y < map.height - 1 && map.tiles[(y + 1) * map.width + x] === TILE_WALL;
      const hasL = x > 0 && map.tiles[y * map.width + (x - 1)] === TILE_WALL;
      const hasR = x < map.width - 1 && map.tiles[y * map.width + (x + 1)] === TILE_WALL;

      const bevel = Math.max(3, Math.floor(cs * 0.14));
      const r = Math.max(2, Math.floor(cs * 0.14));

      // Dark bottom/side base
      ctx.fillStyle = BOARD_COLORS.wallSide;
      drawRoundedRectPath(
        ctx,
        px,
        py,
        cs,
        cs,
        !hasT && !hasL ? r : 0,
        !hasT && !hasR ? r : 0,
        !hasB && !hasR ? r : 0,
        !hasB && !hasL ? r : 0,
      );
      ctx.fill();

      // Lighter top surface
      ctx.fillStyle = BOARD_COLORS.wallTop;
      const topH = hasB ? cs : cs - bevel;
      drawRoundedRectPath(
        ctx,
        px + (hasL ? 0 : 1),
        py + (hasT ? 0 : 1),
        cs - (hasL ? 0 : 1) - (hasR ? 0 : 1),
        Math.max(2, topH - (hasT ? 0 : 1)),
        !hasT && !hasL ? r : 0,
        !hasT && !hasR ? r : 0,
        !hasB && !hasR ? r * 0.6 : 0,
        !hasB && !hasL ? r * 0.6 : 0,
      );
      ctx.fill();

      // Subtle top edge highlight for crisp hard look
      if (!hasT) {
        ctx.fillStyle = BOARD_COLORS.wallHighlight;
        ctx.fillRect(px + (hasL ? 0 : r), py + 1, cs - (hasL ? 0 : r) - (hasR ? 0 : r), Math.max(2, cs * 0.06));
      }
    }
  }

  // 4. Warping & Falling ghosts
  if (anim) {
    for (const ghost of anim.falls) {
      const t = Math.min(1, ghost.progress);
      const easeIn = t * t;
      const scale = Math.max(0.08, 1 - easeIn * 0.85);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - easeIn);
      let cx = 0;
      let cy = 0;
      for (const c of ghost.cells) {
        cx += c.x + 0.5;
        cy += c.y + 0.5;
      }
      cx = ox + (cx / ghost.cells.length) * cs;
      cy = oy + (cy / ghost.cells.length) * cs;
      ctx.translate(cx, cy + easeIn * cs * 0.45);
      ctx.rotate(Math.sin(t * Math.PI * 2) * 0.18);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      drawJellyBlob(
        ctx,
        { id: -2, color: ghost.color, cells: ghost.cells },
        map.width,
        ox,
        oy,
        cs,
        time,
        null,
        0,
        true,
      );
      ctx.restore();
    }

    for (const ghost of anim.warps) {
      const t = easeOutCubic(ghost.progress);
      const scale = Math.max(0.05, 1 - t);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      let cx = 0;
      let cy = 0;
      for (const c of ghost.cells) {
        cx += c.x + 0.5;
        cy += c.y + 0.5;
      }
      cx = ox + (cx / ghost.cells.length) * cs;
      cy = oy + (cy / ghost.cells.length) * cs;
      ctx.translate(cx, cy);
      ctx.rotate(t * Math.PI * 0.75);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
      drawJellyBlob(
        ctx,
        { id: -1, color: ghost.color, cells: ghost.cells },
        map.width,
        ox,
        oy,
        cs,
        time,
        null,
        0,
        true,
      );
      ctx.restore();
    }
  }

  // 5. Jellies (each jelly ID is rendered as ONE continuous glossy slime with its own cute face!)
  const moveFactor = anim?.move ? 1 - easeOutCubic(anim.move.progress) : 0;
  for (const jelly of jellies) {
    // Bounce animation for slice/merge
    const bounce = anim?.bounces.find((b) => b.jellyId === jelly.id);
    const bounceAmp = bounce ? Math.sin(bounce.progress * Math.PI * 3) * (1 - bounce.progress) * 0.16 : 0;

    drawJellyBlob(
      ctx,
      jelly,
      map.width,
      ox,
      oy,
      cs,
      time,
      anim?.move ? { offsets: anim.move.movedToOffset, factor: moveFactor } : null,
      bounceAmp,
      false,
    );
  }

  // 6. Player character
  let px = player.x;
  let py = player.y;
  if (anim?.move) {
    const t = easeOutCubic(anim.move.progress);
    px = anim.move.playerFrom.x + (anim.move.playerTo.x - anim.move.playerFrom.x) * t;
    py = anim.move.playerFrom.y + (anim.move.playerTo.y - anim.move.playerFrom.y) * t;
  } else if (anim?.blocked) {
    const bump = Math.sin(anim.blocked.progress * Math.PI) * 0.16;
    const d = DIR_DELTA[anim.blocked.dir];
    px += d.x * bump;
    py += d.y * bump;
  }
  drawPlayer(ctx, ox + (px + 0.5) * cs, oy + (py + 0.5) * cs, cs, anim?.facing ?? 'down', time);

  // 7. Particles
  if (anim && anim.particles.length > 0) {
    ctx.save();
    for (const p of anim.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(ox + p.x * cs, oy + p.y * cs, Math.max(1.5, p.radius * cs * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Optional editor hover highlight
  if (opts.highlightCell) {
    const hx = ox + opts.highlightCell.x * cs;
    const hy = oy + opts.highlightCell.y * cs;
    ctx.save();
    ctx.strokeStyle = '#FF4F8B';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(hx + 1.5, hy + 1.5, cs - 3, cs - 3);
    ctx.restore();
  }

  return metrics;
}

function drawJellyBlob(
  ctx: CanvasRenderingContext2D,
  jelly: Jelly,
  gridW: number,
  ox: number,
  oy: number,
  cs: number,
  time: number,
  moveInterp: { offsets: Map<number, Pos>; factor: number } | null,
  bounceAmp: number,
  isGhost: boolean,
): void {
  const theme = JELLY_THEMES[jelly.color];
  // Clear visible inset on external edges so separate adjacent jellies ALWAYS show a clear gap,
  // while concave inner corners use concentric arcs of radius `inset` (body) and `inset - outlineW` (outline).
  const inset = Math.max(3.5, cs * 0.105);
  const cornerR = Math.max(4, cs * 0.27);
  const outlineW = Math.max(1.8, Math.min(inset * 0.52, cs * 0.055));

  const cellSet = new Set<number>(jelly.cells.map((c) => cellIdx(c.x, c.y, gridW)));

  // Gentle alive breathing wobble per jelly ID
  const phase = jelly.id * 1.7;
  const idleY = isGhost ? 0 : Math.sin(time * 3.2 + phase) * cs * 0.015;
  const squashX = 1 + bounceAmp;
  const squashY = 1 - bounceAmp;

  // Compute centroid for bounce scaling & choosing the face anchor cell
  let sumX = 0;
  let sumY = 0;
  for (const c of jelly.cells) {
    sumX += c.x;
    sumY += c.y;
  }
  const avgX = sumX / jelly.cells.length;
  const avgY = sumY / jelly.cells.length;

  // Choose face anchor cell: cell closest to centroid
  let faceCell = jelly.cells[0];
  let bestDist = Infinity;
  for (const c of jelly.cells) {
    const d = (c.x - avgX) * (c.x - avgX) + (c.y - avgY) * (c.y - avgY);
    if (d < bestDist) {
      bestDist = d;
      faceCell = c;
    }
  }

  // Helper to get interpolated pixel top-left of a cell
  const getCellRect = (c: Pos) => {
    let rx = c.x;
    let ry = c.y;
    if (moveInterp) {
      const off = moveInterp.offsets.get(cellIdx(c.x, c.y, gridW));
      if (off) {
        rx += off.x * moveInterp.factor;
        ry += off.y * moveInterp.factor;
      }
    }
    return { px: ox + rx * cs, py: oy + ry * cs + idleY };
  };

  /**
   * Draw one full seamless blob layer (shadow, outline, or body fill) with:
   * - core rounded rect per cell
   * - orthogonal connection arms (seamlessly bridging adjacent cells of the same jelly)
   * - 2x2 inner quad fills (when diagonal cell is also occupied)
   * - smooth concentric concave corner fillets (when two orthogonal neighbors exist but diagonal is empty)
   */
  const drawBlobLayer = (expand: number, shiftY: number) => {
    const ins = Math.max(0.5, inset - expand);
    const rad = Math.max(2, cornerR + expand * 0.55);
    const overlap = 0.6;

    for (const c of jelly.cells) {
      const { px, py: rawPy } = getCellRect(c);
      const py = rawPy + shiftY;

      const hasT = cellSet.has(cellIdx(c.x, c.y - 1, gridW));
      const hasB = cellSet.has(cellIdx(c.x, c.y + 1, gridW));
      const hasL = cellSet.has(cellIdx(c.x - 1, c.y, gridW));
      const hasR = cellSet.has(cellIdx(c.x + 1, c.y, gridW));
      const hasTL = hasT && hasL && cellSet.has(cellIdx(c.x - 1, c.y - 1, gridW));
      const hasTR = hasT && hasR && cellSet.has(cellIdx(c.x + 1, c.y - 1, gridW));
      const hasBL = hasB && hasL && cellSet.has(cellIdx(c.x - 1, c.y + 1, gridW));
      const hasBR = hasB && hasR && cellSet.has(cellIdx(c.x + 1, c.y + 1, gridW));

      // 1. Core cell rect (inset on all 4 sides, rounded only on true outer convex corners)
      const cx0 = px + ins;
      const cy0 = py + ins;
      const cw = cs - ins * 2;
      const ch = cs - ins * 2;
      drawRoundedRectPath(
        ctx,
        cx0,
        cy0,
        cw,
        ch,
        !hasT && !hasL ? rad : 0,
        !hasT && !hasR ? rad : 0,
        !hasB && !hasR ? rad : 0,
        !hasB && !hasL ? rad : 0,
      );
      ctx.fill();

      // 2. Orthogonal connection arms
      if (hasL) {
        ctx.fillRect(px - overlap, cy0, ins + overlap * 2, ch);
      }
      if (hasR) {
        ctx.fillRect(px + cs - ins - overlap, cy0, ins + overlap * 2, ch);
      }
      if (hasT) {
        ctx.fillRect(cx0, py - overlap, cw, ins + overlap * 2);
      }
      if (hasB) {
        ctx.fillRect(cx0, py + cs - ins - overlap, cw, ins + overlap * 2);
      }

      // 3. Solid 2x2 interior corner fills (when diagonal cell belongs to same jelly)
      if (hasTL) {
        ctx.fillRect(px - overlap, py - overlap, ins + overlap * 2, ins + overlap * 2);
      }
      if (hasTR) {
        ctx.fillRect(px + cs - ins - overlap, py - overlap, ins + overlap * 2, ins + overlap * 2);
      }
      if (hasBL) {
        ctx.fillRect(px - overlap, py + cs - ins - overlap, ins + overlap * 2, ins + overlap * 2);
      }
      if (hasBR) {
        ctx.fillRect(
          px + cs - ins - overlap,
          py + cs - ins - overlap,
          ins + overlap * 2,
          ins + overlap * 2,
        );
      }

      // 4. Smooth concave corner fillets (when two orthogonal neighbors exist but diagonal is empty)
      // Arc is centered at the exact cell corner with radius `ins`, giving exact C1 tangent continuity!
      if (hasT && hasR && !hasTR) {
        ctx.beginPath();
        ctx.moveTo(px + cs - ins - overlap, py + ins + overlap);
        ctx.lineTo(px + cs - ins, py);
        ctx.arc(px + cs, py, ins, Math.PI, Math.PI * 0.5, true);
        ctx.lineTo(px + cs, py + ins + overlap);
        ctx.closePath();
        ctx.fill();
      }
      if (hasT && hasL && !hasTL) {
        ctx.beginPath();
        ctx.moveTo(px + ins + overlap, py + ins + overlap);
        ctx.lineTo(px + ins, py);
        ctx.arc(px, py, ins, 0, Math.PI * 0.5, false);
        ctx.lineTo(px, py + ins + overlap);
        ctx.closePath();
        ctx.fill();
      }
      if (hasB && hasR && !hasBR) {
        ctx.beginPath();
        ctx.moveTo(px + cs - ins - overlap, py + cs - ins - overlap);
        ctx.lineTo(px + cs - ins, py + cs);
        ctx.arc(px + cs, py + cs, ins, Math.PI, Math.PI * 1.5, false);
        ctx.lineTo(px + cs, py + cs - ins - overlap);
        ctx.closePath();
        ctx.fill();
      }
      if (hasB && hasL && !hasBL) {
        ctx.beginPath();
        ctx.moveTo(px + ins + overlap, py + cs - ins - overlap);
        ctx.lineTo(px + ins, py + cs);
        ctx.arc(px, py + cs, ins, 0, Math.PI * 1.5, true);
        ctx.lineTo(px, py + cs - ins - overlap);
        ctx.closePath();
        ctx.fill();
      }
    }
  };

  ctx.save();

  if (Math.abs(bounceAmp) > 0.001) {
    const pivotX = ox + (avgX + 0.5) * cs;
    const pivotY = oy + (avgY + 0.5) * cs;
    ctx.translate(pivotX, pivotY);
    ctx.scale(squashX, squashY);
    ctx.translate(-pivotX, -pivotY);
  }

  // Pass 1: Soft drop shadow beneath jelly
  ctx.fillStyle = 'rgba(56, 59, 83, 0.14)';
  drawBlobLayer(0, Math.max(2, cs * 0.06));

  // Pass 2: Outer outline layer (expanded outward by outlineW)
  ctx.fillStyle = theme.dark;
  drawBlobLayer(outlineW, 0);

  // Pass 3: Vibrant jelly body fill
  ctx.fillStyle = theme.fill;
  drawBlobLayer(0, 0);

  // Pass 4: Glossy jelly top sheen on cells with exposed top edge
  ctx.fillStyle = theme.light;
  for (const c of jelly.cells) {
    const { px, py } = getCellRect(c);
    const hasT = cellSet.has(cellIdx(c.x, c.y - 1, gridW));
    if (hasT) continue;
    const hasL = cellSet.has(cellIdx(c.x - 1, c.y, gridW));
    const hasR = cellSet.has(cellIdx(c.x + 1, c.y, gridW));
    const sheenX0 = px + (hasL ? cs * 0.05 : inset + cs * 0.14);
    const sheenX1 = px + cs - (hasR ? cs * 0.05 : inset + cs * 0.14);
    const sheenY = py + inset + cs * 0.07;
    const sheenH = Math.max(2.5, cs * 0.11);
    if (sheenX1 > sheenX0 + 2) {
      drawRoundedRectPath(ctx, sheenX0, sheenY, sheenX1 - sheenX0, sheenH, sheenH / 2, sheenH / 2, sheenH / 2, sheenH / 2);
      ctx.globalAlpha = 0.65;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Pass 5: Cute slime face (1 face per jelly ID so split/merge state is immediately obvious!)
  if (cs >= 16) {
    const { px, py } = getCellRect(faceCell);
    const fcx = px + cs * 0.5;
    const fcy = py + cs * 0.54;
    const eyeOffX = cs * 0.16;
    const eyeY = fcy - cs * 0.04;
    const eyeR = Math.max(1.8, cs * 0.075);

    // Occasional cute blink
    const blinkCycle = (time * 0.9 + jelly.id * 2.3) % 4.5;
    const isBlinking = !isGhost && blinkCycle > 4.35;

    // Rosy cheeks
    ctx.fillStyle = theme.cheek;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(fcx - eyeOffX * 1.35, fcy + cs * 0.08, cs * 0.085, cs * 0.05, 0, 0, Math.PI * 2);
    ctx.ellipse(fcx + eyeOffX * 1.35, fcy + cs * 0.08, cs * 0.085, cs * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Eyes
    ctx.fillStyle = '#2B2D42';
    ctx.strokeStyle = '#2B2D42';
    ctx.lineWidth = Math.max(1.5, cs * 0.045);
    ctx.lineCap = 'round';
    if (isBlinking) {
      ctx.beginPath();
      ctx.moveTo(fcx - eyeOffX - eyeR, eyeY);
      ctx.lineTo(fcx - eyeOffX + eyeR, eyeY);
      ctx.moveTo(fcx + eyeOffX - eyeR, eyeY);
      ctx.lineTo(fcx + eyeOffX + eyeR, eyeY);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(fcx - eyeOffX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.arc(fcx + eyeOffX, eyeY, eyeR, 0, Math.PI * 2);
      ctx.fill();

      // Sparkly catchlights
      ctx.fillStyle = '#FFFFFF';
      const shineR = Math.max(0.8, eyeR * 0.38);
      ctx.beginPath();
      ctx.arc(fcx - eyeOffX - eyeR * 0.28, eyeY - eyeR * 0.28, shineR, 0, Math.PI * 2);
      ctx.arc(fcx + eyeOffX - eyeR * 0.28, eyeY - eyeR * 0.28, shineR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Little happy smile
    ctx.strokeStyle = '#2B2D42';
    ctx.lineWidth = Math.max(1.3, cs * 0.04);
    ctx.beginPath();
    ctx.arc(fcx, fcy + cs * 0.04, cs * 0.075, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cs: number,
  facing: Direction,
  time: number,
): void {
  const bob = Math.sin(time * 5.2) * cs * 0.025;
  const r = cs * 0.34;
  const dirVec = DIR_DELTA[facing];

  ctx.save();

  // Shadow
  ctx.fillStyle = 'rgba(56, 59, 83, 0.18)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.85, r * 0.88, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();

  const py = cy + bob;

  // Little cute ears / hat nubs on top
  ctx.fillStyle = BOARD_COLORS.playerAccent;
  ctx.strokeStyle = BOARD_COLORS.playerOutline;
  ctx.lineWidth = Math.max(2, cs * 0.06);
  ctx.beginPath();
  ctx.arc(cx, py - r * 0.72, r * 0.44, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Main round body
  ctx.fillStyle = BOARD_COLORS.playerBody;
  ctx.beginPath();
  ctx.arc(cx, py, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Red headband stripe
  ctx.fillStyle = BOARD_COLORS.playerAccent;
  ctx.beginPath();
  ctx.arc(cx, py, r * 0.96, Math.PI * 1.12, Math.PI * 1.88);
  ctx.fill();

  // Directional face
  const lookX = dirVec.x * r * 0.24;
  const lookY = dirVec.y * r * 0.18;
  const eyeY = py + r * 0.06 + lookY;
  const eyeSpread = r * 0.32;

  // Cheeks
  ctx.fillStyle = BOARD_COLORS.playerCheek;
  ctx.beginPath();
  ctx.ellipse(cx + lookX - eyeSpread * 1.2, eyeY + r * 0.22, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + lookX + eyeSpread * 1.2, eyeY + r * 0.22, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = BOARD_COLORS.playerOutline;
  const eyeR = Math.max(1.5, r * 0.14);
  ctx.beginPath();
  ctx.arc(cx + lookX - eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
  ctx.arc(cx + lookX + eyeSpread, eyeY, eyeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
