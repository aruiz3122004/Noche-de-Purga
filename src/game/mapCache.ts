import {
  FloorLevel,
  HidingZone,
  Killer,
  KillerArchetype,
  LandmarkCategory,
  Pickup,
  Staircase,
  SuperBossState,
  VentNode,
  Wall,
  WorldMap,
} from './types';

type SuperBossKind = SuperBossState['kind'];

export interface SurfacePatterns {
  asphaltPattern: CanvasPattern | null;
  grassPattern: CanvasPattern | null;
  jungleGroundPattern: CanvasPattern | null;
  dirtTrailPattern: CanvasPattern | null;
  woodPattern: CanvasPattern | null;
  jungleWoodPattern: CanvasPattern | null;
  tilePattern: CanvasPattern | null;
  factoryYardPattern: CanvasPattern | null;
  factoryFloorPattern: CanvasPattern | null;
}

export interface MapTile {
  key: string;
  floor: FloorLevel;
  col: number;
  row: number;
  worldX: number;
  worldY: number;
  worldW: number;
  worldH: number;
  canvas: HTMLCanvasElement;
  lastUsedFrame: number;
}

export interface StaticMapCache {
  mapId: WorldMap['mapId'];
  seed: number;
  tileSize: number;
  cols: number;
  rows: number;
  maxTiles: number;
  bakeScale: number;
  frameCounter: number;
  tiles: Map<string, MapTile>;
  staticMinimapCanvas: HTMLCanvasElement | null;
}

export const TILE_SIZE = 640;

export interface EntitySpriteCache {
  killerBodies: Map<string, HTMLCanvasElement>;
  bossBodies: Map<SuperBossKind, HTMLCanvasElement>;
  bossLabels: Map<string, HTMLCanvasElement>;
  pickups: Map<string, HTMLCanvasElement>;
  badges: {
    alertRed: HTMLCanvasElement;
    alertPurple: HTMLCanvasElement;
    sabotage: HTMLCanvasElement;
    blinded: HTMLCanvasElement;
    moribundo: HTMLCanvasElement;
  };
}

export const CHUNK_COLS = 5;
export const CHUNK_ROWS = 4;

const KILLER_SPRITE_LOGICAL = 72;
const BOSS_SPRITE_LOGICAL = 140;
const PICKUP_SPRITE_W = 88;
const PICKUP_SPRITE_H = 72;

function createCanvas(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax + aw >= bx && ax <= bx + bw && ay + ah >= by && ay <= by + bh;
}

export function disposeStaticMapCache(cache: StaticMapCache | null): void {
  if (!cache) return;
  for (const tile of cache.tiles.values()) {
    tile.canvas.width = 0;
    tile.canvas.height = 0;
  }
  cache.tiles.clear();
  if (cache.staticMinimapCanvas) {
    cache.staticMinimapCanvas.width = 0;
    cache.staticMinimapCanvas.height = 0;
    cache.staticMinimapCanvas = null;
  }
}

export function createEmptyStaticMapCache(map: WorldMap, isMobile: boolean): StaticMapCache {
  // Full 1.0x crisp resolution on BOTH PC and Mobile, bounded to 10-12 small 640x640 tiles (~16-19 MB VRAM total!)
  const tileSize = TILE_SIZE;
  return {
    mapId: map.mapId,
    seed: map.seed,
    tileSize,
    cols: Math.ceil(map.width / tileSize),
    rows: Math.ceil(map.height / tileSize),
    maxTiles: isMobile ? 10 : 14,
    bakeScale: 1,
    frameCounter: 0,
    tiles: new Map<string, MapTile>(),
    staticMinimapCanvas: null,
  };
}

function getTileKey(floor: FloorLevel, col: number, row: number): string {
  return `${floor}:${col}:${row}`;
}

function acquireTileCanvas(
  cache: StaticMapCache,
  floor: FloorLevel,
  col: number,
  row: number
): MapTile | null {
  const key = getTileKey(floor, col, row);
  const existing = cache.tiles.get(key);
  if (existing) {
    existing.lastUsedFrame = cache.frameCounter;
    return existing;
  }

  const wx = col * cache.tileSize;
  const wy = row * cache.tileSize;
  const ww = cache.tileSize;
  const wh = cache.tileSize;
  const pw = Math.round(ww * cache.bakeScale);
  const ph = Math.round(wh * cache.bakeScale);

  let canvas: HTMLCanvasElement | null = null;
  if (cache.tiles.size >= cache.maxTiles) {
    // Recycle the least-recently-used tile canvas (0 allocations, 0 GC, constant VRAM!)
    let oldestKey: string | null = null;
    let oldestFrame = Infinity;
    for (const [k, t] of cache.tiles) {
      if (t.lastUsedFrame < oldestFrame) {
        oldestFrame = t.lastUsedFrame;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const victim = cache.tiles.get(oldestKey)!;
      cache.tiles.delete(oldestKey);
      canvas = victim.canvas;
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
    }
  }

  if (!canvas) {
    canvas = createCanvas(pw, ph);
    if (!canvas) return null;
  }

  const tile: MapTile = {
    key,
    floor,
    col,
    row,
    worldX: wx,
    worldY: wy,
    worldW: ww,
    worldH: wh,
    canvas,
    lastUsedFrame: cache.frameCounter,
  };
  cache.tiles.set(key, tile);
  return tile;
}

function drawStaticStaircase(ctx: CanvasRenderingContext2D, st: Staircase, activeFloor: FloorLevel): void {
  ctx.save();
  ctx.fillStyle = '#17120f';
  ctx.fillRect(st.x, st.y, st.w, st.h);
  ctx.strokeStyle = '#7c5a3c';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(st.x, st.y, st.w, st.h);

  const horizontal = st.w >= st.h;
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const shade = activeFloor === 0 ? 40 + i * 7 : 86 - i * 7;
    ctx.fillStyle = `rgb(${shade + 18}, ${shade + 7}, ${shade - 4})`;
    if (horizontal) {
      const sw = st.w / steps;
      ctx.fillRect(st.x + i * sw + 1, st.y + 3, sw - 2, st.h - 6);
    } else {
      const sh = st.h / steps;
      ctx.fillRect(st.x + 3, st.y + i * sh + 1, st.w - 6, sh - 2);
    }
  }

  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(activeFloor === 0 ? '▲ P2' : '▼ PB', st.x + st.w * 0.5, st.y + st.h * 0.5 + 4);
  ctx.restore();
}

function drawStaticHidingZone(ctx: CanvasRenderingContext2D, hz: HidingZone): void {
  ctx.save();
  ctx.translate(hz.x, hz.y);
  if (hz.kind === 'bush') {
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.arc(4, 5, hz.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#122217';
    ctx.beginPath();
    ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1c3624';
    ctx.beginPath();
    ctx.arc(-8, -7, hz.radius * 0.56, 0, Math.PI * 2);
    ctx.arc(9, 5, hz.radius * 0.52, 0, Math.PI * 2);
    ctx.fill();
  } else if (hz.kind === 'shadow') {
    ctx.fillStyle = 'rgba(3,5,10,0.68)';
    ctx.beginPath();
    ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
    ctx.fill();
  } else if (hz.kind === 'closet') {
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(-18, -12, 40, 28);
    ctx.fillStyle = '#412b1d';
    ctx.fillRect(-20, -14, 40, 26);
    ctx.strokeStyle = '#714d35';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-20, -14, 40, 26);
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, 12);
    ctx.stroke();
    ctx.fillStyle = '#d4a353';
    ctx.fillRect(-4, -2, 2, 5);
    ctx.fillRect(2, -2, 2, 5);
  } else if (hz.kind === 'bed') {
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.fillRect(-22, -14, 48, 34);
    ctx.fillStyle = '#3b281c';
    ctx.fillRect(-24, -17, 48, 34);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-21, -14, 42, 28);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(-19, -12, 12, 10);
    ctx.fillRect(-19, 2, 12, 10);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(-4, -14, 25, 28);
  } else if (hz.kind === 'locker') {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(-17, -11, 38, 26);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-19, -13, 38, 24);
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-19, -13, 38, 24);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-13, -9, 10, 3);
    ctx.fillRect(3, -9, 10, 3);
  }

  if (hz.interactive) {
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, hz.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

function drawStaticWall(ctx: CanvasRenderingContext2D, wall: Wall, mapId: WorldMap['mapId']): void {
  // Rich directional cast shadow for 2.5D depth (pre-baked once so free on mobile too!)
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillRect(wall.x + 6, wall.y + 7, wall.w, wall.h);

  if (wall.kind === 'car') {
    ctx.fillStyle = wall.color ?? '#2b3440';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(wall.x + 1, wall.y + 1, wall.w - 2, wall.h - 2);

    const horiz = wall.w > wall.h;
    if (horiz) {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(wall.x + 14, wall.y - 2, 16, 3);
      ctx.fillRect(wall.x + wall.w - 30, wall.y - 2, 16, 3);
      ctx.fillRect(wall.x + 14, wall.y + wall.h - 1, 16, 3);
      ctx.fillRect(wall.x + wall.w - 30, wall.y + wall.h - 1, 16, 3);
      ctx.fillStyle = '#0a101a';
      ctx.fillRect(wall.x + 20, wall.y + 6, 16, wall.h - 12);
      ctx.fillRect(wall.x + wall.w - 36, wall.y + 6, 16, wall.h - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(wall.x + 38, wall.y + 7, wall.w - 76, wall.h - 14);
      ctx.fillStyle = 'rgba(220,38,38,0.55)';
      ctx.fillRect(wall.x + 1, wall.y + 5, 3, 9);
      ctx.fillRect(wall.x + 1, wall.y + wall.h - 14, 3, 9);
    } else {
      ctx.fillStyle = '#0a101a';
      ctx.fillRect(wall.x + 6, wall.y + 20, wall.w - 12, 16);
      ctx.fillRect(wall.x + 6, wall.y + wall.h - 36, wall.w - 12, 16);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(wall.x + 7, wall.y + 38, wall.w - 14, wall.h - 76);
    }
    return;
  }

  if (wall.kind === 'fence') {
    ctx.fillStyle = '#242932';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeStyle = '#566070';
    ctx.lineWidth = 1;
    ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
    return;
  }

  if (wall.kind === 'tree') {
    const cx = wall.x + wall.w * 0.5;
    const cy = wall.y + wall.h * 0.5;
    const r = Math.max(wall.w, wall.h) * 0.58;
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.arc(cx + 7, cy + 8, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0e2918';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#183f25';
    ctx.beginPath();
    ctx.arc(cx - r * 0.25, cy - r * 0.22, r * 0.65, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.28, cy + r * 0.16, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d1f14';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  if (wall.kind === 'ruin') {
    ctx.fillStyle = '#2a3028';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.strokeStyle = '#153a22';
    ctx.lineWidth = 2;
    ctx.strokeRect(wall.x + 1, wall.y + 1, wall.w - 2, wall.h - 2);
    ctx.fillStyle = 'rgba(34,197,94,0.14)';
    ctx.fillRect(wall.x + 3, wall.y + 3, wall.w * 0.4, wall.h * 0.45);
    return;
  }

  if (wall.kind === 'barrier') {
    ctx.fillStyle = '#475569';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(wall.x + 4, wall.y + 3, Math.min(20, wall.w - 8), Math.min(7, wall.h - 6));
    return;
  }

  if (wall.kind === 'wood_wall') {
    ctx.fillStyle = '#5e3b1f';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = '#82552f';
    ctx.fillRect(wall.x, wall.y, wall.w, Math.min(4, wall.h));
    ctx.fillStyle = '#3b2310';
    ctx.fillRect(wall.x, wall.y + wall.h - 3.5, wall.w, 3.5);
    ctx.strokeStyle = 'rgba(28,14,5,0.6)';
    ctx.lineWidth = 1.4;
    if (wall.w >= wall.h) {
      for (let sx = wall.x + 28; sx < wall.x + wall.w - 8; sx += 32) {
        ctx.beginPath();
        ctx.moveTo(sx, wall.y);
        ctx.lineTo(sx, wall.y + wall.h);
        ctx.stroke();
      }
    } else {
      for (let sy = wall.y + 28; sy < wall.y + wall.h - 8; sy += 32) {
        ctx.beginPath();
        ctx.moveTo(wall.x, sy);
        ctx.lineTo(wall.x + wall.w, sy);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = 'rgba(245,190,120,0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(wall.x + 0.5, wall.y + 0.5, wall.w - 1, wall.h - 1);
    return;
  }

  if (wall.kind === 'metal_wall') {
    ctx.fillStyle = '#2d3748';
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
    ctx.fillStyle = '#4a5568';
    ctx.fillRect(wall.x, wall.y, wall.w, Math.min(3.5, wall.h));
    ctx.fillStyle = '#171923';
    ctx.fillRect(wall.x, wall.y + wall.h - 3, wall.w, 3);
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(wall.x + 0.5, wall.y + 0.5, wall.w - 1, wall.h - 1);
    ctx.fillStyle = 'rgba(226,232,240,0.26)';
    if (wall.w >= wall.h) {
      for (let sx = wall.x + 24; sx < wall.x + wall.w - 10; sx += 44) {
        ctx.fillRect(sx, wall.y + 4, 2, 2);
        ctx.fillRect(sx, wall.y + wall.h - 6, 2, 2);
      }
    } else {
      for (let sy = wall.y + 24; sy < wall.y + wall.h - 10; sy += 44) {
        ctx.fillRect(wall.x + 4, sy, 2, 2);
        ctx.fillRect(wall.x + wall.w - 6, sy, 2, 2);
      }
    }
    return;
  }

  ctx.fillStyle = mapId === 'selva' ? '#272c26' : wall.floor === 1 ? '#2e2a33' : '#252933';
  ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
  ctx.fillStyle = 'rgba(255,255,255,0.085)';
  ctx.fillRect(wall.x, wall.y, wall.w, 2.5);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(wall.x, wall.y + wall.h - 2.5, wall.w, 2.5);

  if (wall.w > 110 && wall.h <= 22) {
    ctx.fillStyle = 'rgba(120,165,210,0.18)';
    ctx.fillRect(wall.x + wall.w * 0.35, wall.y + 5, 38, wall.h - 10);
  } else if (wall.h > 110 && wall.w <= 22) {
    ctx.fillStyle = 'rgba(120,165,210,0.18)';
    ctx.fillRect(wall.x + 5, wall.y + wall.h * 0.35, wall.w - 10, 38);
  }
}

export function bakeFloor0Chunk(
  cache: StaticMapCache,
  map: WorldMap,
  patterns: SurfacePatterns,
  col: number,
  row: number
): MapTile | null {
  const chunk = acquireTileCanvas(cache, 0, col, row);
  if (!chunk) return null;
  const wx = chunk.worldX;
  const wy = chunk.worldY;
  const ww = chunk.worldW;
  const wh = chunk.worldH;
  const s = cache.bakeScale;

  const ctx = chunk.canvas.getContext('2d');
  if (!ctx) return null;

  const isSelva = map.mapId === 'selva';
  const isFactoria = map.mapId === 'factoria';
  const pad = 48;
  const rx = wx - pad;
  const ry = wy - pad;
  const rw = ww + pad * 2;
  const rh = wh + pad * 2;

  ctx.save();
  ctx.setTransform(s, 0, 0, s, -wx * s, -wy * s);

  // 1. Base textured ground
  ctx.fillStyle = isFactoria
    ? patterns.factoryYardPattern ?? '#151920'
    : isSelva
      ? patterns.jungleGroundPattern ?? '#08130c'
      : patterns.grassPattern ?? '#0c120e';
  ctx.fillRect(wx, wy, ww, wh);

  // 2. Sidewalks + Roads
  if (!isSelva) {
    ctx.fillStyle = isFactoria ? '#232833' : '#1d222b';
    for (const sw of map.sidewalks) {
      if (!rectsOverlap(sw.x, sw.y, sw.w, sw.h, rx, ry, rw, rh)) continue;
      ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
      ctx.strokeStyle = isFactoria ? 'rgba(250,204,21,0.12)' : 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sw.x + 1, sw.y + 1, sw.w - 2, sw.h - 2);
    }
  }

  ctx.fillStyle = isFactoria
    ? '#1a1f29'
    : isSelva
      ? patterns.dirtTrailPattern ?? '#1d1914'
      : patterns.asphaltPattern ?? '#12151b';
  for (const road of map.roads) {
    if (!rectsOverlap(road.x, road.y, road.w, road.h, rx, ry, rw, rh)) continue;
    ctx.fillRect(road.x, road.y, road.w, road.h);
    ctx.strokeStyle = isFactoria
      ? 'rgba(234,179,8,0.28)'
      : isSelva
        ? 'rgba(14,32,18,0.65)'
        : 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeRect(road.x + 1, road.y + 1, road.w - 2, road.h - 2);

    if (!isSelva) {
      ctx.strokeStyle = isFactoria ? 'rgba(250,204,21,0.3)' : 'rgba(217,154,43,0.24)';
      ctx.lineWidth = 3;
      ctx.setLineDash([28, 22]);
      ctx.beginPath();
      if (road.w > road.h) {
        const my = road.y + road.h * 0.5;
        ctx.moveTo(road.x + 16, my);
        ctx.lineTo(road.x + road.w - 16, my);
      } else {
        const mx = road.x + road.w * 0.5;
        ctx.moveTo(mx, road.y + 16);
        ctx.lineTo(mx, road.y + road.h - 16);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Main intersection crosswalk stripes
  const cxMain = map.width * 0.5;
  const cyMain = map.height * 0.5;
  if (!isSelva && rectsOverlap(cxMain - 160, cyMain - 170, 320, 340, rx, ry, rw, rh)) {
    ctx.fillStyle = isFactoria ? 'rgba(250,204,21,0.16)' : 'rgba(226,232,240,0.09)';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(cxMain - 85 + i * 30, cyMain - 105, 16, 28);
      ctx.fillRect(cxMain - 85 + i * 30, cyMain + 78, 16, 28);
    }
  }

  // Parking lot
  if (map.parkingRect) {
    const pr = map.parkingRect;
    if (rectsOverlap(pr.x, pr.y, pr.w, pr.h, rx, ry, rw, rh)) {
      ctx.fillStyle = '#141922';
      ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
      ctx.strokeStyle = 'rgba(250,204,21,0.34)';
      ctx.lineWidth = 4;
      ctx.strokeRect(pr.x + 2, pr.y + 2, pr.w - 4, pr.h - 4);
      ctx.strokeStyle = 'rgba(226,232,240,0.28)';
      ctx.lineWidth = 2.5;
      for (let sx = pr.x + 140; sx < pr.x + pr.w - 100; sx += 195) {
        ctx.beginPath();
        ctx.moveTo(sx, pr.y + 90);
        ctx.lineTo(sx, pr.y + 270);
        ctx.moveTo(sx, pr.y + pr.h - 270);
        ctx.lineTo(sx, pr.y + pr.h - 90);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(226,232,240,0.14)';
      ctx.font = '700 44px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ESTACIONAMIENTO', pr.x + pr.w * 0.5, pr.y + pr.h * 0.52);
    }
  }

  // Static river bed (animated currents drawn dynamically on top in engine.ts)
  if (map.riverRect) {
    const rv = map.riverRect;
    if (rectsOverlap(rv.x - 40, rv.y, rv.w + 40, rv.h, rx, ry, rw, rh)) {
      ctx.fillStyle = '#1b1711';
      ctx.fillRect(rv.x - 24, rv.y, 28, rv.h);
      const rGrad = ctx.createLinearGradient(rv.x, 0, rv.x + rv.w, 0);
      rGrad.addColorStop(0, '#0a252d');
      rGrad.addColorStop(0.22, '#071b24');
      rGrad.addColorStop(1, '#041018');
      ctx.fillStyle = rGrad;
      ctx.fillRect(rv.x, rv.y, rv.w, rv.h);
    }
  }

  // Street labels
  ctx.fillStyle = isFactoria
    ? 'rgba(250,204,21,0.18)'
    : isSelva
      ? 'rgba(134,239,172,0.14)'
      : 'rgba(220,215,205,0.11)';
  ctx.font = '700 18px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  for (const sl of map.streetLabels) {
    if (!rectsOverlap(sl.x - 180, sl.y - 40, 360, 80, rx, ry, rw, rh)) continue;
    ctx.save();
    ctx.translate(sl.x, sl.y);
    if (sl.vertical) ctx.rotate(-Math.PI * 0.5);
    ctx.fillText(sl.text, 0, 0);
    ctx.restore();
  }

  // 3. Shelters (Floor 0)
  for (const sh of map.shelters) {
    const b = sh.bounds;
    if (!rectsOverlap(b.x, b.y, b.w + 20, b.h + 20, rx, ry, rw, rh)) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.54)';
    ctx.fillRect(b.x + 12, b.y + 14, b.w, b.h);
    ctx.fillStyle = sh.floorColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    const useIndustrial =
      isFactoria &&
      !sh.woodStyle &&
      (sh.category === 'power_plant' ||
        sh.category === 'warehouse' ||
        sh.category === 'foundry' ||
        sh.category === 'entrance' ||
        sh.category === 'office' ||
        sh.category === 'locksmith' ||
        sh.category === 'carpentry' ||
        sh.category === 'cameras');
    const useTile =
      !sh.woodStyle &&
      (sh.category === 'hospital' ||
        sh.category === 'pharmacy' ||
        sh.category === 'police' ||
        sh.category === 'market' ||
        sh.category === 'cameras' ||
        sh.category === 'bank' ||
        sh.category === 'school' ||
        sh.category === 'lab' ||
        sh.category === 'temple' ||
        sh.category === 'altar');
    const pat = useIndustrial
      ? patterns.factoryFloorPattern
      : sh.woodStyle
        ? patterns.jungleWoodPattern
        : useTile
          ? patterns.tilePattern
          : patterns.woodPattern;
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }

    if (sh.woodStyle) {
      ctx.strokeStyle = 'rgba(217,154,78,0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x + 22, b.y + 22, b.w - 44, b.h - 44);
      ctx.fillStyle = 'rgba(138,76,36,0.24)';
      ctx.fillRect(b.x + b.w * 0.25, b.y + b.h * 0.32, b.w * 0.34, b.h * 0.3);
      ctx.strokeStyle = 'rgba(245,190,115,0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x + b.w * 0.25, b.y + b.h * 0.32, b.w * 0.34, b.h * 0.3);
    } else if (sh.category === 'locksmith' || sh.category === 'carpentry') {
      ctx.strokeStyle = sh.category === 'locksmith' ? 'rgba(251,191,36,0.34)' : 'rgba(217,119,6,0.34)';
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x + 24, b.y + 24, b.w - 48, b.h - 48);
    } else if (sh.category === 'entrance') {
      ctx.strokeStyle = 'rgba(239,68,68,0.38)';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.strokeRect(b.x + 22, b.y + 22, b.w - 44, b.h - 44);
      ctx.setLineDash([]);
    } else if (sh.category === 'hospital') {
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.54;
      ctx.fillStyle = 'rgba(220,38,38,0.22)';
      ctx.fillRect(cx - 14, cy - 42, 28, 84);
      ctx.fillRect(cx - 42, cy - 14, 84, 28);
    } else if (sh.category === 'police') {
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.52;
      ctx.strokeStyle = 'rgba(59,130,246,0.25)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.stroke();
    } else if (sh.category === 'temple' || sh.category === 'altar') {
      const cx = b.x + b.w * 0.5;
      const cy = b.y + b.h * 0.52;
      ctx.strokeStyle = 'rgba(168,85,247,0.34)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 52, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.stroke();
    } else if (sh.category === 'church') {
      ctx.fillStyle = 'rgba(127,29,29,0.34)';
      ctx.fillRect(b.x + b.w * 0.44, b.y + 34, b.w * 0.12, b.h - 68);
    } else if (sh.category !== 'power_plant' && !sh.isCameraRoom && b.w >= 340) {
      ctx.fillStyle = 'rgba(65,52,42,0.24)';
      ctx.fillRect(b.x + b.w * 0.28, b.y + b.h * 0.34, b.w * 0.32, b.h * 0.28);
    }

    ctx.strokeStyle = sh.woodStyle ? 'rgba(42,22,8,0.52)' : 'rgba(0,0,0,0.38)';
    ctx.lineWidth = 8;
    ctx.strokeRect(b.x + 18, b.y + 18, b.w - 36, b.h - 36);

    ctx.fillStyle = sh.woodStyle
      ? 'rgba(253,210,145,0.68)'
      : sh.category === 'power_plant'
        ? 'rgba(56,189,248,0.7)'
        : sh.category === 'locksmith' || sh.category === 'carpentry'
          ? 'rgba(251,191,36,0.68)'
          : sh.category === 'entrance'
            ? 'rgba(248,113,113,0.68)'
            : sh.category === 'hospital'
              ? 'rgba(248,113,113,0.48)'
              : sh.category === 'police' || sh.category === 'lab'
                ? 'rgba(96,165,250,0.48)'
                : sh.category === 'temple' || sh.category === 'altar'
                  ? 'rgba(192,132,252,0.55)'
                  : sh.isCameraRoom
                    ? 'rgba(56,189,248,0.55)'
                    : 'rgba(255,255,255,0.26)';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(sh.name.toUpperCase(), b.x + 26, b.y + 34);
  }

  // 4. Staircases (Floor 0)
  for (const st of map.stairs) {
    if (!rectsOverlap(st.x, st.y, st.w, st.h, rx, ry, rw, rh)) continue;
    drawStaticStaircase(ctx, st, 0);
  }

  // 5. Hiding Zones (Floor 0)
  for (const hz of map.hidingZones) {
    if (hz.floor !== 0) continue;
    if (!rectsOverlap(hz.x - hz.radius - 10, hz.y - hz.radius - 10, (hz.radius + 10) * 2, (hz.radius + 10) * 2, rx, ry, rw, rh)) {
      continue;
    }
    drawStaticHidingZone(ctx, hz);
  }

  // 6. Base static vent ducts & grates (default non-inVent appearance)
  if (map.vents.length > 0) {
    const ventById = new Map<string, VentNode>();
    for (const v of map.vents) ventById.set(v.id, v);
    ctx.save();
    for (const vt of map.ventTunnels) {
      const a = ventById.get(vt.fromId);
      const b = ventById.get(vt.toId);
      if (!a || !b) continue;
      const minX = Math.min(a.x, b.x) - 30;
      const minY = Math.min(a.y, b.y) - 30;
      if (!rectsOverlap(minX, minY, Math.abs(b.x - a.x) + 60, Math.abs(b.y - a.y) + 60, rx, ry, rw, rh)) continue;
      ctx.strokeStyle = 'rgba(100,116,139,0.22)';
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (const v of map.vents) {
      if (!rectsOverlap(v.x - 36, v.y - 36, 72, 72, rx, ry, rw, rh)) continue;
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-16, -14, 32, 28);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-16, -14, 32, 28);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      for (let gy = -9; gy <= 9; gy += 4.5) {
        ctx.beginPath();
        ctx.moveTo(-12, gy);
        ctx.lineTo(12, gy);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(148,163,184,0.85)';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DUCTO', 0, -18);
      ctx.restore();
    }
    ctx.restore();
  }

  // 7. Unbarricaded doorway frames (Floor 0)
  for (const d of map.doorways) {
    if (d.floor !== 0) continue;
    if (!rectsOverlap(d.x - 10, d.y - 10, d.w + 20, d.h + 20, rx, ry, rw, rh)) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.strokeStyle = 'rgba(180,150,110,0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(d.x, d.y, d.w, d.h);
  }

  // 8. Static Walls (Floor 0)
  for (const wall of map.walls) {
    if (wall.floor !== 0) continue;
    if (!rectsOverlap(wall.x - 18, wall.y - 18, wall.w + 36, wall.h + 36, rx, ry, rw, rh)) continue;
    drawStaticWall(ctx, wall, map.mapId);
  }

  // 9. Street lamp pole bases (Floor 0)
  ctx.fillStyle = '#0d1016';
  for (const lamp of map.streetLamps) {
    if (!rectsOverlap(lamp.x - 12, lamp.y - 12, 24, 24, rx, ry, rw, rh)) continue;
    ctx.beginPath();
    ctx.arc(lamp.x, lamp.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  return chunk;
}

export function bakeFloor1Chunk(
  cache: StaticMapCache,
  map: WorldMap,
  patterns: SurfacePatterns,
  col: number,
  row: number
): MapTile | null {
  const wx = col * cache.tileSize;
  const wy = row * cache.tileSize;
  const ww = cache.tileSize;
  const wh = cache.tileSize;
  const pad = 48;
  const rx = wx - pad;
  const ry = wy - pad;
  const rw = ww + pad * 2;
  const rh = wh + pad * 2;

  // Sparse allocation: skip Floor 1 tiles that contain no 2nd-floor shelters or floor-1 walls
  let hasContent = false;
  for (const sh of map.shelters) {
    if (sh.hasSecondFloor && rectsOverlap(sh.bounds.x, sh.bounds.y, sh.bounds.w + 20, sh.bounds.h + 20, rx, ry, rw, rh)) {
      hasContent = true;
      break;
    }
  }
  if (!hasContent) {
    for (const w of map.walls) {
      if (w.floor === 1 && rectsOverlap(w.x - 18, w.y - 18, w.w + 36, w.h + 36, rx, ry, rw, rh)) {
        hasContent = true;
        break;
      }
    }
  }
  if (!hasContent) {
    return null;
  }

  const chunk = acquireTileCanvas(cache, 1, col, row);
  if (!chunk) return null;
  const s = cache.bakeScale;

  const ctx = chunk.canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, chunk.canvas.width, chunk.canvas.height);
  ctx.setTransform(s, 0, 0, s, -wx * s, -wy * s);

  for (const sh of map.shelters) {
    if (!sh.hasSecondFloor) continue;
    const b = sh.bounds;
    if (!rectsOverlap(b.x, b.y, b.w + 20, b.h + 20, rx, ry, rw, rh)) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(b.x + 16, b.y + 18, b.w, b.h);
    ctx.fillStyle = sh.upperFloorColor ?? (sh.woodStyle ? '#5e4028' : '#2a221d');
    ctx.fillRect(b.x, b.y, b.w, b.h);
    const pat = sh.woodStyle
      ? patterns.jungleWoodPattern
      : sh.category === 'hospital' || sh.category === 'police' || sh.category === 'school'
        ? patterns.tilePattern
        : patterns.woodPattern;
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    ctx.fillStyle = sh.woodStyle ? 'rgba(253,210,145,0.65)' : 'rgba(245,208,140,0.38)';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${sh.name.toUpperCase()} · P2`, b.x + 26, b.y + 34);
  }

  for (const st of map.stairs) {
    if (!rectsOverlap(st.x, st.y, st.w, st.h, rx, ry, rw, rh)) continue;
    drawStaticStaircase(ctx, st, 1);
  }

  for (const hz of map.hidingZones) {
    if (hz.floor !== 1) continue;
    if (!rectsOverlap(hz.x - hz.radius - 10, hz.y - hz.radius - 10, (hz.radius + 10) * 2, (hz.radius + 10) * 2, rx, ry, rw, rh)) {
      continue;
    }
    drawStaticHidingZone(ctx, hz);
  }

  for (const d of map.doorways) {
    if (d.floor !== 1) continue;
    if (!rectsOverlap(d.x - 10, d.y - 10, d.w + 20, d.h + 20, rx, ry, rw, rh)) continue;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.strokeStyle = 'rgba(180,150,110,0.34)';
    ctx.lineWidth = 1;
    ctx.strokeRect(d.x, d.y, d.w, d.h);
  }

  for (const wall of map.walls) {
    if (wall.floor !== 1) continue;
    if (!rectsOverlap(wall.x - 18, wall.y - 18, wall.w + 36, wall.h + 36, rx, ry, rw, rh)) continue;
    drawStaticWall(ctx, wall, map.mapId);
  }

  ctx.restore();
  return chunk;
}

export function getOrBakeTile(
  cache: StaticMapCache,
  map: WorldMap,
  patterns: SurfacePatterns,
  floor: FloorLevel,
  col: number,
  row: number
): MapTile | null {
  const key = getTileKey(floor, col, row);
  const existing = cache.tiles.get(key);
  if (existing) {
    existing.lastUsedFrame = cache.frameCounter;
    return existing;
  }
  return floor === 0
    ? bakeFloor0Chunk(cache, map, patterns, col, row)
    : bakeFloor1Chunk(cache, map, patterns, col, row);
}

export function getInitialSpawnTiles(
  cache: StaticMapCache,
  spawnX: number,
  spawnY: number
): { col: number; row: number }[] {
  const centerC = Math.max(0, Math.min(cache.cols - 1, Math.floor(spawnX / cache.tileSize)));
  const centerR = Math.max(0, Math.min(cache.rows - 1, Math.floor(spawnY / cache.tileSize)));
  const coords: { col: number; row: number }[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      const c = centerC + dc;
      const r = centerR + dr;
      if (c >= 0 && c < cache.cols && r >= 0 && r < cache.rows) {
        coords.push({ col: c, row: r });
      }
    }
  }
  return coords;
}

export function rebakeDirtyChunks(
  cache: StaticMapCache | null,
  map: WorldMap,
  patterns: SurfacePatterns,
  floor: FloorLevel,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (!cache) return;
  const pad = 28;
  const c0 = Math.max(0, Math.floor((x - pad) / cache.tileSize));
  const c1 = Math.min(cache.cols - 1, Math.floor((x + w + pad) / cache.tileSize));
  const r0 = Math.max(0, Math.floor((y - pad) / cache.tileSize));
  const r1 = Math.min(cache.rows - 1, Math.floor((y + h + pad) / cache.tileSize));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const key = getTileKey(floor, c, r);
      if (!cache.tiles.has(key)) continue;
      if (floor === 0) {
        bakeFloor0Chunk(cache, map, patterns, c, r);
      } else {
        bakeFloor1Chunk(cache, map, patterns, c, r);
      }
    }
  }
}

export function bakeAllStaticChunksSync(
  map: WorldMap,
  patterns: SurfacePatterns,
  isMobile: boolean,
  tacticalImg: HTMLImageElement | null
): StaticMapCache {
  const cache = createEmptyStaticMapCache(map, isMobile);
  const spawnTiles = getInitialSpawnTiles(cache, map.playerSpawn.x, map.playerSpawn.y);
  for (const t of spawnTiles) {
    bakeFloor0Chunk(cache, map, patterns, t.col, t.row);
  }
  cache.staticMinimapCanvas = bakeStaticMinimapCanvas(map, tacticalImg);
  return cache;
}

// ==================== PRE-BAKED STATIC MINIMAP CANVAS ====================

function getMinimapBuildingStyle(category: LandmarkCategory, hasSecondFloor: boolean): {
  fill: string;
  stroke: string;
} {
  switch (category) {
    case 'hospital':
    case 'entrance':
      return { fill: 'rgba(185, 28, 28, 0.28)', stroke: '#f87171' };
    case 'police':
    case 'lab':
    case 'office':
      return { fill: 'rgba(37, 99, 235, 0.26)', stroke: '#60a5fa' };
    case 'school':
    case 'tower':
    case 'locker_room':
      return { fill: 'rgba(217, 119, 6, 0.28)', stroke: '#fbbf24' };
    case 'church':
    case 'altar':
    case 'foundry':
      return { fill: 'rgba(147, 51, 234, 0.26)', stroke: '#c084fc' };
    case 'temple':
    case 'warehouse':
      return { fill: 'rgba(16, 185, 129, 0.26)', stroke: '#34d399' };
    case 'cameras':
    case 'power_plant':
      return { fill: 'rgba(14, 165, 233, 0.34)', stroke: '#38bdf8' };
    case 'cabin':
      return { fill: 'rgba(180, 83, 9, 0.28)', stroke: '#f59e0b' };
    default:
      return hasSecondFloor
        ? { fill: 'rgba(15, 23, 42, 0.36)', stroke: 'rgba(241, 245, 249, 0.45)' }
        : { fill: 'rgba(15, 23, 42, 0.24)', stroke: 'rgba(203, 213, 225, 0.28)' };
  }
}

export function bakeStaticMinimapCanvas(
  map: WorldMap,
  tacticalImg: HTMLImageElement | null
): HTMLCanvasElement | null {
  const cw = 1200;
  const ch = 900;
  const canvas = createCanvas(cw, ch);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  const W = map.width || 10000;
  const H = map.height || 7500;
  const sx = cw / W;
  const sy = ch / H;
  const isSelva = map.mapId === 'selva';
  const isFactoria = map.mapId === 'factoria';

  ctx.fillStyle = '#070a0f';
  ctx.fillRect(0, 0, cw, ch);

  if (tacticalImg && tacticalImg.complete && tacticalImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.drawImage(tacticalImg, 0, 0, cw, ch);
    ctx.restore();
  }

  ctx.fillStyle = 'rgba(6, 9, 14, 0.26)';
  ctx.fillRect(0, 0, cw, ch);

  ctx.save();
  ctx.scale(sx, sy);

  if (map.riverRect) {
    const rv = map.riverRect;
    ctx.fillStyle = 'rgba(14, 116, 144, 0.35)';
    ctx.fillRect(rv.x, rv.y, rv.w, rv.h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(rv.x, 0);
    ctx.lineTo(rv.x, H);
    ctx.stroke();
  }

  if (map.parkingRect) {
    const pr = map.parkingRect;
    ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
    ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 14;
    ctx.setLineDash([40, 25]);
    ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);
    ctx.setLineDash([]);
  }

  // Roads
  ctx.fillStyle = isSelva ? 'rgba(120, 90, 56, 0.25)' : 'rgba(148, 163, 184, 0.16)';
  ctx.strokeStyle = isFactoria ? 'rgba(250, 204, 21, 0.22)' : 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 6;
  for (const r of map.roads) {
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }

  // Shelters & crisp labels
  ctx.textAlign = 'center';
  for (const s of map.shelters) {
    const style = getMinimapBuildingStyle(s.category, s.hasSecondFloor);
    const isMajor =
      s.category === 'hospital' ||
      s.category === 'police' ||
      s.category === 'school' ||
      s.category === 'church' ||
      s.category === 'temple' ||
      s.category === 'lab' ||
      s.category === 'tower' ||
      s.category === 'altar' ||
      s.category === 'power_plant' ||
      s.category === 'entrance' ||
      s.category === 'locker_room' ||
      Boolean(s.isCameraRoom);

    ctx.fillStyle = style.fill;
    ctx.fillRect(s.bounds.x, s.bounds.y, s.bounds.w, s.bounds.h);
    ctx.strokeStyle = style.stroke;
    ctx.lineWidth = isMajor ? 16 : 9;
    ctx.strokeRect(s.bounds.x, s.bounds.y, s.bounds.w, s.bounds.h);

    const fontSize = isMajor ? 92 : 74;
    ctx.font = `700 ${fontSize}px "Barlow Condensed", sans-serif`;
    ctx.lineWidth = 16;
    ctx.strokeStyle = '#04060a';
    const tx = s.bounds.x + s.bounds.w * 0.5;
    const ty = s.bounds.y + s.bounds.h - 24;
    ctx.strokeText(s.shortName, tx, ty);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(s.shortName, tx, ty);
  }

  // Vent tunnels
  if (map.ventTunnels.length > 0) {
    const ventById = new Map<string, VentNode>();
    for (const v of map.vents) ventById.set(v.id, v);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 16;
    ctx.setLineDash([45, 30]);
    for (const vt of map.ventTunnels) {
      const a = ventById.get(vt.fromId);
      const b = ventById.get(vt.toId);
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  ctx.restore();
  return canvas;
}

// ==================== PRE-RENDERED ENTITY & BADGE SPRITE ATLAS ====================

function bakeTextBadge(text: string, font: string, fill: string, w: number, h: number): HTMLCanvasElement {
  const scale = 2;
  const c = createCanvas(w * scale, h * scale)!;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.scale(scale, scale);
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillText(text, w * 0.5 + 1, h * 0.5 + 1);
    ctx.fillStyle = fill;
    ctx.fillText(text, w * 0.5, h * 0.5);
  }
  return c;
}

function getArchetypeCategory(arch: KillerArchetype): Killer['category'] {
  if (arch === 'jaguar' || arch === 'lobo_salvaje') return 'animal';
  if (arch === 'sectario_fuego' || arch === 'sectario_sombra' || arch === 'sectario_ritual') return 'cultist';
  if (arch === 'obrero' || arch === 'capataz' || arch === 'tecnico' || arch === 'guardia_planta') return 'worker';
  return 'killer';
}

function getArchetypeRadius(arch: KillerArchetype): number {
  if (arch === 'carnicero') return 18;
  const cat = getArchetypeCategory(arch);
  if (cat === 'animal') return 14;
  return 15;
}

function bakeKillerBodySprite(archetype: KillerArchetype, hitFlash: boolean): HTMLCanvasElement {
  const scale = 2;
  const size = KILLER_SPRITE_LOGICAL;
  const c = createCanvas(size * scale, size * scale)!;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const category = getArchetypeCategory(archetype);
  const radius = getArchetypeRadius(archetype);

  ctx.scale(scale, scale);
  ctx.translate(size * 0.5, size * 0.5);

  if (category === 'animal') {
    const isJaguar = archetype === 'jaguar';
    ctx.fillStyle = hitFlash ? '#fca5a5' : isJaguar ? '#92400e' : '#475569';
    ctx.beginPath();
    ctx.ellipse(-2, 0, radius * 1.25, radius * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isJaguar ? '#1c1917' : '#1e293b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-radius * 1.2, 0);
    ctx.lineTo(-radius * 1.85, 0);
    ctx.stroke();
    if (isJaguar) {
      ctx.fillStyle = '#1c1917';
      ctx.fillRect(-6, -5, 3, 3);
      ctx.fillRect(0, 2, 3, 3);
      ctx.fillRect(-10, 1, 3, 3);
    }
    ctx.fillStyle = isJaguar ? '#b45309' : '#64748b';
    ctx.beginPath();
    ctx.arc(radius * 0.72, 0, radius * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#facc15';
    ctx.fillRect(radius * 0.85, -4, 3, 2.2);
    ctx.fillRect(radius * 0.85, 1.8, 3, 2.2);
  } else if (category === 'cultist') {
    const robeColor =
      archetype === 'sectario_fuego'
        ? '#431407'
        : archetype === 'sectario_sombra'
          ? '#2e1065'
          : '#052e16';
    const orbColor =
      archetype === 'sectario_fuego'
        ? '#f97316'
        : archetype === 'sectario_sombra'
          ? '#c084fc'
          : '#22c55e';
    ctx.fillStyle = hitFlash ? '#fca5a5' : robeColor;
    ctx.beginPath();
    ctx.ellipse(-1, 0, radius * 0.94, radius * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = orbColor;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#5c3c20';
    ctx.fillRect(6, 7, 20, 3.2);
    ctx.fillStyle = orbColor;
    ctx.beginPath();
    ctx.arc(27, 8.5, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(3, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = orbColor;
    ctx.fillRect(5, -4, 3, 2.4);
    ctx.fillRect(5, 1.6, 3, 2.4);
  } else if (category === 'worker') {
    const isForeman = archetype === 'capataz';
    const isGuard = archetype === 'guardia_planta';
    const suitColor = isGuard ? '#1e293b' : isForeman ? '#374151' : '#1f2937';
    const hatColor = isForeman ? '#f97316' : isGuard ? '#38bdf8' : '#facc15';

    ctx.fillStyle = hitFlash ? '#fca5a5' : suitColor;
    ctx.beginPath();
    ctx.ellipse(-1, 0, radius * 0.92, radius * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isGuard ? '#0284c7' : '#eab308';
    ctx.fillRect(-5, -radius * 0.85, 6, radius * 1.7);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(-3, -radius * 0.82, 2, radius * 1.64);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(7, 7, 21, 4.2);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(25, 5, 5, 8);
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(3, 0, radius * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(radius * 0.56, -2.5, 4, 5);
  } else {
    const coatColors: Partial<Record<KillerArchetype, string>> = {
      sonriente: '#1e1b24',
      carnicero: '#2d1414',
      sombra: '#10141e',
      vigia: '#1f2421',
      verdugo: '#261a14',
      payaso: '#2b162a',
      muneca: '#261f29',
      medico: '#293036',
      cazador: '#1c2419',
      acechador: '#191d24',
    };
    ctx.fillStyle = hitFlash ? '#fca5a5' : coatColors[archetype] ?? '#1e1b24';
    ctx.beginPath();
    ctx.ellipse(-1, 0, radius * 0.92, radius * 1.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (archetype === 'carnicero' || archetype === 'medico') {
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(8, 7, 22, 6);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(20, 7, 10, 6);
    } else if (archetype === 'verdugo' || archetype === 'cazador') {
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(7, 7, 24, 4.5);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(25, 4, 5, 11);
    } else {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(8, 6, 18, 3.2);
    }

    const maskColors: Partial<Record<KillerArchetype, string>> = {
      sonriente: '#f5f0e6',
      carnicero: '#d6c7b2',
      sombra: '#e2e8f0',
      vigia: '#cbd5e1',
      verdugo: '#e7e5e4',
      payaso: '#faf5ff',
      muneca: '#fde2e4',
      medico: '#ecfdf5',
      cazador: '#d4d4d8',
      acechador: '#475569',
    };
    ctx.fillStyle = maskColors[archetype] ?? '#f5f0e6';
    ctx.beginPath();
    ctx.arc(3, 0, radius * 0.56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = archetype === 'vigia' || archetype === 'cazador' ? '#ef4444' : '#09090b';
    ctx.fillRect(5, -4, 3, 2.5);
    ctx.fillRect(5, 1.5, 3, 2.5);

    if (archetype === 'sonriente' || archetype === 'payaso') {
      ctx.strokeStyle = '#b91c1c';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(6, 0, 4.5, -0.8, 0.8);
      ctx.stroke();
    } else if (archetype === 'verdugo' || archetype === 'acechador') {
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(8, -3);
      ctx.lineTo(8, 3);
      ctx.stroke();
    }
  }

  return c;
}

function bakeSuperBossSprite(kind: SuperBossKind): HTMLCanvasElement {
  const scale = 2;
  const size = BOSS_SPRITE_LOGICAL;
  const c = createCanvas(size * scale, size * scale)!;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.scale(scale, scale);
  ctx.translate(size * 0.5, size * 0.5);

  if (kind === 'camioneta') {
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(-52, -28, 108, 60);
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-38, -31, 20, 7);
    ctx.fillRect(18, -31, 20, 7);
    ctx.fillRect(-38, 24, 20, 7);
    ctx.fillRect(18, 24, 20, 7);
    ctx.fillStyle = '#271414';
    ctx.fillRect(-48, -25, 96, 50);
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-48, -25, 96, 50);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(-44, -20, 34, 40);
    ctx.strokeStyle = '#3f3f46';
    ctx.lineWidth = 1.4;
    for (let ry = -14; ry <= 14; ry += 7) {
      ctx.beginPath();
      ctx.moveTo(-42, ry);
      ctx.lineTo(-12, ry);
      ctx.stroke();
    }
    ctx.fillStyle = '#3f1d1d';
    ctx.fillRect(-8, -21, 30, 42);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, -18, 9, 36);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(46, -24, 7, 48);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(52, -20, 5, 6);
    ctx.fillRect(52, -3, 5, 6);
    ctx.fillRect(52, 14, 5, 6);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(43, -21, 5, 9);
    ctx.fillRect(43, 12, 5, 9);
  } else if (kind === 'gigante') {
    const r = 34;
    ctx.fillStyle = '#1f1515';
    ctx.beginPath();
    ctx.ellipse(-2, 0, r * 0.92, r * 1.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = '#52525b';
    ctx.fillRect(10, 14, 34, 8);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(34, 8, 12, 20);
    ctx.fillStyle = '#d6d3d1';
    ctx.beginPath();
    ctx.arc(6, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(10, -7, 5, 4);
    ctx.fillRect(10, 3, 5, 4);
  } else {
    const r = 24;
    ctx.fillStyle = '#2e1065';
    ctx.beginPath();
    ctx.ellipse(-1, 0, r * 0.95, r * 1.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(6, 10, 26, 4);
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(33, 12, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f5f0e6';
    ctx.beginPath();
    ctx.arc(4, 0, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a855f7';
    ctx.fillRect(7, -5, 4, 3);
    ctx.fillRect(7, 2, 4, 3);
  }

  return c;
}

export function getPickupSpriteKey(pk: Pickup): string {
  return pk.kind === 'escape_part' ? `escape_part:${(pk.label ?? 'PIEZA').toUpperCase()}` : pk.kind;
}

function bakePickupSprite(pk: Pickup): HTMLCanvasElement {
  const scale = 2;
  const c = createCanvas(PICKUP_SPRITE_W * scale, PICKUP_SPRITE_H * scale)!;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.scale(scale, scale);
  ctx.translate(PICKUP_SPRITE_W * 0.5, 44);

  if (pk.kind === 'escape_part') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-11, -9, 22, 18);
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-11, -9, 22, 18);
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 10px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    const partLabel = (pk.label ?? 'PIEZA').toUpperCase();
    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillText(partLabel, 1, -23);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(partLabel, 0, -24);
  } else if (pk.kind === 'car_key') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(-5, 0, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(0, -1.6, 10, 3.2);
    ctx.fillRect(5, 1.5, 2, 3);
    ctx.fillRect(8, 1.5, 2, 3);
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LLAVE', 0, -20);
  } else if (pk.kind === 'tablet_cctv') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-10, -8, 20, 16);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-10, -8, 20, 16);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(-7, -5, 14, 10);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TABLET', 0, -21);
  } else if (pk.kind === 'map_light') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BENGALA', 0, -21);
  } else if (pk.kind === 'code_note') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-8, -10, 16, 20);
    ctx.fillStyle = '#7e22ce';
    ctx.fillRect(-5, -5, 10, 2);
    ctx.fillRect(-5, 0, 8, 2);
    ctx.fillRect(-5, 5, 10, 2);
    ctx.fillStyle = '#e9d5ff';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CÓDIGO', 0, -21);
  } else if (pk.kind === 'bat') {
    ctx.strokeStyle = 'rgba(217,119,6,0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.65);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-13, -2, 26, 4.5);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(4, -3, 10, 6.5);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-13, -2, 6, 4.5);
    ctx.restore();
    ctx.fillStyle = '#fde68a';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BATE', 0, -18);
  } else if (pk.kind === 'axe') {
    ctx.strokeStyle = 'rgba(249,115,22,0.7)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.6);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-13, -2, 24, 4);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5, -8, 8, 12);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(11, -8, 2.5, 12);
    ctx.restore();
    ctx.fillStyle = '#fdba74';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('HACHA', 0, -19);
  } else if (pk.kind === 'pistol') {
    ctx.strokeStyle = 'rgba(248,113,113,0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-10, -5, 20, 6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-8, 1, 7, 9);
    ctx.fillStyle = '#fca5a5';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('9MM', 0, -19);
  } else if (pk.kind === 'shotgun') {
    ctx.strokeStyle = 'rgba(251,146,60,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.35);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-14, -2, 10, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(-4, -3, 19, 5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(2, -1, 8, 3);
    ctx.restore();
    ctx.fillStyle = '#fed7aa';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ESCOPETA', 0, -20);
  } else if (pk.kind === 'machete') {
    ctx.strokeStyle = 'rgba(226,232,240,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-13, -2, 7, 4);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-6, -3, 20, 5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(10, -4, 5, 3);
    ctx.restore();
    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('MACHETE', 0, -20);
  } else if (pk.kind === 'rifle') {
    ctx.strokeStyle = 'rgba(250,204,21,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.32);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-15, -2.5, 10, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-5, -3.5, 16, 6);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(11, -1.5, 9, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 2, 4, 6);
    ctx.restore();
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('RIFLE', 0, -21);
  } else if (pk.kind === 'crossbow') {
    ctx.strokeStyle = 'rgba(56,189,248,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.rotate(-0.35);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-12, -2, 22, 4);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(6, -11);
    ctx.quadraticCurveTo(13, 0, 6, 11);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#bae6fd';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BALLESTA', 0, -21);
  } else if (pk.kind === 'flash') {
    ctx.strokeStyle = 'rgba(254,249,195,0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-5, -10, 10, 20);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-5, -10, 10, 5);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-3, -2, 6, 4);
    ctx.fillStyle = '#fef9c3';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('DESTELLO', 0, -21);
  } else if (pk.kind === 'ammo') {
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-9, -6, 18, 12);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-6, -3, 3, 6);
    ctx.fillRect(-1, -3, 3, 6);
    ctx.fillRect(4, -3, 3, 6);
  } else if (pk.kind === 'shotgun_ammo') {
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(-9, -6, 18, 12);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-6, -4, 4, 8);
    ctx.fillRect(1, -4, 4, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-6, 2, 4, 2);
    ctx.fillRect(1, 2, 4, 2);
  } else if (pk.kind === 'rifle_ammo') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-10, -6, 20, 12);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-7, -4, 2.5, 8);
    ctx.fillRect(-2.5, -4, 2.5, 8);
    ctx.fillRect(2, -4, 2.5, 8);
    ctx.fillRect(6, -4, 2.5, 8);
  } else if (pk.kind === 'bolts') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-9, -6, 18, 12);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-6, -2);
    ctx.lineTo(7, -2);
    ctx.moveTo(-6, 2);
    ctx.lineTo(7, 2);
    ctx.stroke();
  } else if (pk.kind === 'planks') {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(-10, -6, 20, 5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(-9, 1, 18, 5);
  } else if (pk.kind === 'battery') {
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(-6, -8, 12, 16);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(-3, -11, 6, 3);
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-9, -8, 18, 16);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-2, -5, 4, 10);
    ctx.fillRect(-5, -2, 10, 4);
  }

  return c;
}

const ALL_ARCHETYPES: KillerArchetype[] = [
  'sonriente',
  'carnicero',
  'sombra',
  'vigia',
  'verdugo',
  'payaso',
  'muneca',
  'medico',
  'cazador',
  'acechador',
  'sectario_fuego',
  'sectario_sombra',
  'sectario_ritual',
  'jaguar',
  'lobo_salvaje',
  'obrero',
  'capataz',
  'tecnico',
  'guardia_planta',
];

export function bakeEntitySpriteCache(map: WorldMap, bossName: string): EntitySpriteCache | null {
  if (typeof document === 'undefined') return null;

  const killerBodies = new Map<string, HTMLCanvasElement>();
  for (const arch of ALL_ARCHETYPES) {
    killerBodies.set(`${arch}:0`, bakeKillerBodySprite(arch, false));
    killerBodies.set(`${arch}:1`, bakeKillerBodySprite(arch, true));
  }

  const bossBodies = new Map<SuperBossKind, HTMLCanvasElement>();
  bossBodies.set('gigante', bakeSuperBossSprite('gigante'));
  bossBodies.set('chaman', bakeSuperBossSprite('chaman'));
  bossBodies.set('camioneta', bakeSuperBossSprite('camioneta'));

  const bossLabels = new Map<string, HTMLCanvasElement>();
  const upperBoss = bossName.toUpperCase();
  bossLabels.set(
    upperBoss,
    bakeTextBadge(upperBoss, '700 12px "Barlow Condensed", sans-serif', '#ffffff', 180, 20)
  );

  const pickups = new Map<string, HTMLCanvasElement>();
  for (const pk of map.pickups) {
    const key = getPickupSpriteKey(pk);
    if (!pickups.has(key)) {
      pickups.set(key, bakePickupSprite(pk));
    }
  }

  return {
    killerBodies,
    bossBodies,
    bossLabels,
    pickups,
    badges: {
      alertRed: bakeTextBadge('!', '700 13px "Oswald", sans-serif', '#ef4444', 20, 20),
      alertPurple: bakeTextBadge('!', '700 13px "Oswald", sans-serif', '#c084fc', 20, 20),
      sabotage: bakeTextBadge('⚡', '700 11px "JetBrains Mono", monospace', '#fbbf24', 20, 20),
      blinded: bakeTextBadge('CEGADO', '700 9px "JetBrains Mono", monospace', '#fef08a', 56, 16),
      moribundo: bakeTextBadge('MORIBUNDO', '700 10px "Barlow Condensed", sans-serif', '#fef08a', 72, 16),
    },
  };
}

export const SPRITE_SIZES = {
  killerLogical: KILLER_SPRITE_LOGICAL,
  bossLogical: BOSS_SPRITE_LOGICAL,
  pickupW: PICKUP_SPRITE_W,
  pickupH: PICKUP_SPRITE_H,
};
