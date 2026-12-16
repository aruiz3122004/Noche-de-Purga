import { Doorway, FloorLevel, PhysicsProp, Rect, Vec2, Wall } from './types';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const diff = normalizeAngle(b - a);
  return a + diff * t;
}

export function pointInRect(x: number, y: number, r: Rect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// ==================== SPATIAL HASH GRID FOR FAST WALL QUERIES ====================

const SPATIAL_CELL_SIZE = 250;
const SPATIAL_MIN_WALLS = 25;

export interface SpatialWallIndex {
  cellSize: number;
  cols: number;
  rows: number;
  floor0: (number[] | undefined)[];
  floor1: (number[] | undefined)[];
  seenStamp: Int32Array;
  stamp: number;
  lastLength: number;
  firstWall: Wall | undefined;
  lastWall: Wall | undefined;
}

const wallIndexCache = new WeakMap<Wall[], SpatialWallIndex>();

export function invalidateSpatialWallIndex(walls: Wall[]): void {
  wallIndexCache.delete(walls);
}

export function prebuildSpatialWallIndex(walls: Wall[]): SpatialWallIndex {
  const cellSize = SPATIAL_CELL_SIZE;
  let maxX = 10000;
  let maxY = 7500;
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const rx = w.x + w.w;
    const ry = w.y + w.h;
    if (rx > maxX) maxX = rx;
    if (ry > maxY) maxY = ry;
  }
  const cols = Math.max(1, Math.ceil(maxX / cellSize));
  const rows = Math.max(1, Math.ceil(maxY / cellSize));
  const totalCells = cols * rows;
  const floor0: number[][] = new Array(totalCells);
  const floor1: number[][] = new Array(totalCells);

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const buckets = w.floor === 1 ? floor1 : floor0;
    const c0 = clamp(Math.floor(w.x / cellSize), 0, cols - 1);
    const c1 = clamp(Math.floor((w.x + w.w) / cellSize), 0, cols - 1);
    const r0 = clamp(Math.floor(w.y / cellSize), 0, rows - 1);
    const r1 = clamp(Math.floor((w.y + w.h) / cellSize), 0, rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        const cellIdx = rowOff + c;
        let bucket = buckets[cellIdx];
        if (!bucket) {
          bucket = [];
          buckets[cellIdx] = bucket;
        }
        bucket.push(i);
      }
    }
  }

  const index: SpatialWallIndex = {
    cellSize,
    cols,
    rows,
    floor0,
    floor1,
    seenStamp: new Int32Array(Math.max(walls.length + 16, 64)),
    stamp: 0,
    lastLength: walls.length,
    firstWall: walls[0],
    lastWall: walls[walls.length - 1],
  };
  wallIndexCache.set(walls, index);
  return index;
}

export function getSpatialWallIndex(walls: Wall[]): SpatialWallIndex {
  const cached = wallIndexCache.get(walls);
  if (
    cached &&
    cached.lastLength === walls.length &&
    cached.firstWall === walls[0] &&
    cached.lastWall === walls[walls.length - 1]
  ) {
    return cached;
  }
  return prebuildSpatialWallIndex(walls);
}

function nextQueryStamp(idx: SpatialWallIndex): number {
  let s = idx.stamp + 1;
  if (s >= 0x7ffffff0) {
    idx.seenStamp.fill(0);
    s = 1;
  }
  idx.stamp = s;
  return s;
}

/**
 * Resolves a circle overlapping an axis-aligned rectangle (wall/car/barricade).
 * Returns smooth push vector { dx, dy, hit, nx, ny }.
 */
export function resolveCircleRect(
  cx: number,
  cy: number,
  radius: number,
  rect: Rect
): { dx: number; dy: number; hit: boolean; nx: number; ny: number } {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const diffX = cx - closestX;
  const diffY = cy - closestY;
  const d2 = diffX * diffX + diffY * diffY;

  if (d2 >= radius * radius) {
    return { dx: 0, dy: 0, hit: false, nx: 0, ny: 0 };
  }

  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    const overlap = radius - d;
    const nx = diffX / d;
    const ny = diffY / d;
    return { dx: nx * overlap, dy: ny * overlap, hit: true, nx, ny };
  }

  // Center inside rect: push out along shallowest axis
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const minSide = Math.min(left, right, top, bottom);

  if (minSide === left) return { dx: -(left + radius), dy: 0, hit: true, nx: -1, ny: 0 };
  if (minSide === right) return { dx: right + radius, dy: 0, hit: true, nx: 1, ny: 0 };
  if (minSide === top) return { dx: 0, dy: -(top + radius), hit: true, nx: 0, ny: -1 };
  return { dx: 0, dy: bottom + radius, hit: true, nx: 0, ny: 1 };
}

/**
 * Smooth multi-iteration world collision resolution with corner-slide comfort
 * (projects velocity tangentially along walls so players glide past doorway edges effortlessly).
 * Floor-aware: only collides with walls and barricades on the entity's active floor!
 */
export function resolveEntityAgainstWorld(
  entity: { x: number; y: number; vx: number; vy: number; radius: number; floor?: FloorLevel },
  walls: Wall[],
  doorways: Doorway[],
  worldW: number,
  worldH: number,
  restitution = 0.02
): boolean {
  let collided = false;
  const floor: FloorLevel = entity.floor ?? 0;
  const useGrid = walls.length >= SPATIAL_MIN_WALLS;
  const wallIdx = useGrid ? getSpatialWallIndex(walls) : null;
  const buckets: (number[] | undefined)[] | null = wallIdx
    ? floor === 1
      ? wallIdx.floor1
      : wallIdx.floor0
    : null;

  for (let iter = 0; iter < 3; iter++) {
    if (wallIdx && buckets) {
      const stamp = nextQueryStamp(wallIdx);
      const cs = wallIdx.cellSize;
      const cols = wallIdx.cols;
      const c0 = clamp(Math.floor((entity.x - entity.radius) / cs), 0, cols - 1);
      const c1 = clamp(Math.floor((entity.x + entity.radius) / cs), 0, cols - 1);
      const r0 = clamp(Math.floor((entity.y - entity.radius) / cs), 0, wallIdx.rows - 1);
      const r1 = clamp(Math.floor((entity.y + entity.radius) / cs), 0, wallIdx.rows - 1);
      for (let r = r0; r <= r1; r++) {
        const rowOff: number = r * cols;
        for (let c = c0; c <= c1; c++) {
          const bucket: number[] | undefined = buckets[rowOff + c];
          if (!bucket) continue;
          for (let bi = 0; bi < bucket.length; bi++) {
            const wi = bucket[bi];
            if (wallIdx.seenStamp[wi] === stamp) continue;
            wallIdx.seenStamp[wi] = stamp;
            const w = walls[wi];
            if (
              entity.x + entity.radius < w.x ||
              entity.x - entity.radius > w.x + w.w ||
              entity.y + entity.radius < w.y ||
              entity.y - entity.radius > w.y + w.h
            ) {
              continue;
            }
            const res = resolveCircleRect(entity.x, entity.y, entity.radius, w);
            if (res.hit) {
              entity.x += res.dx;
              entity.y += res.dy;
              const vn = entity.vx * res.nx + entity.vy * res.ny;
              if (vn < 0) {
                entity.vx -= (1 + restitution) * vn * res.nx;
                entity.vy -= (1 + restitution) * vn * res.ny;
              }
              collided = true;
            }
          }
        }
      }
    } else {
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        if (w.floor !== floor) continue;
        if (
          entity.x + entity.radius < w.x ||
          entity.x - entity.radius > w.x + w.w ||
          entity.y + entity.radius < w.y ||
          entity.y - entity.radius > w.y + w.h
        ) {
          continue;
        }
        const res = resolveCircleRect(entity.x, entity.y, entity.radius, w);
        if (res.hit) {
          entity.x += res.dx;
          entity.y += res.dy;
          const vn = entity.vx * res.nx + entity.vy * res.ny;
          if (vn < 0) {
            // Preserve tangential velocity smoothly so scraping along walls & doorways feels silky
            entity.vx -= (1 + restitution) * vn * res.nx;
            entity.vy -= (1 + restitution) * vn * res.ny;
          }
          collided = true;
        }
      }
    }

    for (let i = 0; i < doorways.length; i++) {
      const d = doorways[i];
      if (d.floor !== floor || d.barricadeHp <= 0) continue;
      if (
        entity.x + entity.radius < d.x ||
        entity.x - entity.radius > d.x + d.w ||
        entity.y + entity.radius < d.y ||
        entity.y - entity.radius > d.y + d.h
      ) {
        continue;
      }
      const res = resolveCircleRect(entity.x, entity.y, entity.radius, d);
      if (res.hit) {
        entity.x += res.dx;
        entity.y += res.dy;
        const vn = entity.vx * res.nx + entity.vy * res.ny;
        if (vn < 0) {
          entity.vx -= (1 + restitution) * vn * res.nx;
          entity.vy -= (1 + restitution) * vn * res.ny;
        }
        collided = true;
      }
    }
  }

  // Clamp inside world perimeter
  const pad = entity.radius + 12;
  if (entity.x < pad) {
    entity.x = pad;
    if (entity.vx < 0) entity.vx *= -restitution;
    collided = true;
  } else if (entity.x > worldW - pad) {
    entity.x = worldW - pad;
    if (entity.vx > 0) entity.vx *= -restitution;
    collided = true;
  }
  if (entity.y < pad) {
    entity.y = pad;
    if (entity.vy < 0) entity.vy *= -restitution;
    collided = true;
  } else if (entity.y > worldH - pad) {
    entity.y = worldH - pad;
    if (entity.vy > 0) entity.vy *= -restitution;
    collided = true;
  }

  return collided;
}

/**
 * Elastic/damped momentum transfer between a dynamic actor and a pushable physics prop.
 * Tuned so pushing crates feels smooth and predictable without abruptly snagging the player.
 */
export function resolveActorPropCollision(
  actor: { x: number; y: number; vx: number; vy: number; radius: number; floor?: FloorLevel; mass?: number },
  prop: PhysicsProp
): number {
  if ((actor.floor ?? 0) !== prop.floor) return 0;

  const dx = prop.x - actor.x;
  const dy = prop.y - actor.y;
  const minDist = actor.radius + prop.radius;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minDist * minDist || d2 < 1e-6) return 0;

  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const overlap = minDist - d;

  const actorMass = actor.mass ?? 1.4;
  const totalMass = actorMass + prop.mass;
  const actorShare = (prop.mass / totalMass) * 0.65; // Slight bias so player pushes props comfortably
  const propShare = 1 - actorShare;

  actor.x -= nx * overlap * actorShare;
  actor.y -= ny * overlap * actorShare;
  prop.x += nx * overlap * propShare;
  prop.y += ny * overlap * propShare;

  const rvx = prop.vx - actor.vx;
  const rvy = prop.vy - actor.vy;
  const relNormal = rvx * nx + rvy * ny;
  if (relNormal > 0) return 0;

  const restitution = 0.22;
  const j = (-(1 + restitution) * relNormal) / (1 / actorMass + 1 / prop.mass);
  const ix = j * nx;
  const iy = j * ny;

  actor.vx -= (ix / actorMass) * 0.35;
  actor.vy -= (iy / actorMass) * 0.35;
  prop.vx += (ix / prop.mass) * 1.25;
  prop.vy += (iy / prop.mass) * 1.25;

  const tx = -ny;
  const ty = nx;
  const tangentVel = rvx * tx + rvy * ty;
  prop.angularVel += (tangentVel / Math.max(12, prop.radius)) * 0.3;

  return Math.abs(relNormal);
}

/**
 * Steps all pushable neighborhood props with friction, prop-vs-prop collisions, and wall bounces.
 */
export function stepPhysicsProps(
  props: PhysicsProp[],
  walls: Wall[],
  doorways: Doorway[],
  worldW: number,
  worldH: number,
  dt: number,
  nowSec: number,
  onLoudImpact?: (x: number, y: number, floor: FloorLevel, speed: number) => void
): void {
  let anyMoving = false;
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const speedBefore = Math.hypot(p.vx, p.vy);
    if (speedBefore > 0.5 || Math.abs(p.angularVel) > 0.01) {
      anyMoving = true;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.angularVel * dt;

      const damp = Math.exp(-p.friction * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.angularVel *= Math.exp(-p.friction * 1.5 * dt);

      if (Math.hypot(p.vx, p.vy) < 2) {
        p.vx = 0;
        p.vy = 0;
      }
      if (Math.abs(p.angularVel) < 0.02) {
        p.angularVel = 0;
      }

      const hitWall = resolveEntityAgainstWorld(p, walls, doorways, worldW, worldH, 0.3);
      if (hitWall && speedBefore > 85 && nowSec - p.lastImpactSound > 0.45) {
        p.lastImpactSound = nowSec;
        onLoudImpact?.(p.x, p.y, p.floor, speedBefore);
      }
    }
  }

  if (!anyMoving) return;

  for (let i = 0; i < props.length; i++) {
    const a = props[i];
    const aMoving = a.vx !== 0 || a.vy !== 0;
    for (let j = i + 1; j < props.length; j++) {
      const b = props[j];
      if (!aMoving && b.vx === 0 && b.vy === 0) continue;
      if (a.floor !== b.floor) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minD = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 < 1e-6) continue;

      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const overlap = (minD - d) * 0.5;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const vn = rvx * nx + rvy * ny;
      if (vn < 0) {
        const imp = (-(1 + 0.25) * vn) / (1 / a.mass + 1 / b.mass);
        a.vx -= (imp / a.mass) * nx;
        a.vy -= (imp / a.mass) * ny;
        b.vx += (imp / b.mass) * nx;
        b.vy += (imp / b.mass) * ny;
      }
    }
  }
}

/**
 * Slab method ray-vs-AABB intersection. Returns t in [0, 1] along segment A->B or null.
 */
export function segmentIntersectsRect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  r: Rect
): number | null {
  const dx = bx - ax;
  const dy = by - ay;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (ax < r.x || ax > r.x + r.w) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (r.x - ax) * invD;
    let t2 = (r.x + r.w - ax) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (ay < r.y || ay > r.y + r.h) return null;
  } else {
    const invD = 1 / dy;
    let t1 = (r.y - ay) * invD;
    let t2 = (r.y + r.h - ay) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return tmin;
}

/**
 * Checks unobstructed line of sight between two points on a given floor.
 */
export function hasLineOfSight(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  walls: Wall[],
  doorways: Doorway[],
  floor: FloorLevel = 0
): boolean {
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);

  if (walls.length >= SPATIAL_MIN_WALLS) {
    const wallIdx = getSpatialWallIndex(walls);
    const buckets = floor === 1 ? wallIdx.floor1 : wallIdx.floor0;
    const stamp = nextQueryStamp(wallIdx);
    const cs = wallIdx.cellSize;
    const c0 = clamp(Math.floor(minX / cs), 0, wallIdx.cols - 1);
    const c1 = clamp(Math.floor(maxX / cs), 0, wallIdx.cols - 1);
    const r0 = clamp(Math.floor(minY / cs), 0, wallIdx.rows - 1);
    const r1 = clamp(Math.floor(maxY / cs), 0, wallIdx.rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * wallIdx.cols;
      for (let c = c0; c <= c1; c++) {
        const bucket = buckets[rowOff + c];
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const wi = bucket[bi];
          if (wallIdx.seenStamp[wi] === stamp) continue;
          wallIdx.seenStamp[wi] = stamp;
          const w = walls[wi];
          if (!w.blocksLight) continue;
          if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
          if (segmentIntersectsRect(ax, ay, bx, by, w) !== null) return false;
        }
      }
    }
  } else {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.floor !== floor || !w.blocksLight) continue;
      if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
      if (segmentIntersectsRect(ax, ay, bx, by, w) !== null) return false;
    }
  }

  for (let i = 0; i < doorways.length; i++) {
    const d = doorways[i];
    if (d.floor !== floor || d.barricadeHp <= 0) continue;
    if (d.x > maxX || d.x + d.w < minX || d.y > maxY || d.y + d.h < minY) continue;
    if (segmentIntersectsRect(ax, ay, bx, by, d) !== null) return false;
  }

  return true;
}

/**
 * Checks whether a physical melee swing from (ax, ay) to (bx, by) is completely
 * unobstructed by ANY solid wall or barricaded doorway on `floor`.
 * Unlike vision LoS, this blocks through ALL physical walls (even transparent/low ones).
 */
export function hasUnobstructedMeleePath(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  walls: Wall[],
  doorways: Doorway[],
  floor: FloorLevel = 0
): boolean {
  const minX = Math.min(ax, bx);
  const maxX = Math.max(ax, bx);
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);

  if (walls.length >= SPATIAL_MIN_WALLS) {
    const wallIdx = getSpatialWallIndex(walls);
    const buckets = floor === 1 ? wallIdx.floor1 : wallIdx.floor0;
    const stamp = nextQueryStamp(wallIdx);
    const cs = wallIdx.cellSize;
    const c0 = clamp(Math.floor(minX / cs), 0, wallIdx.cols - 1);
    const c1 = clamp(Math.floor(maxX / cs), 0, wallIdx.cols - 1);
    const r0 = clamp(Math.floor(minY / cs), 0, wallIdx.rows - 1);
    const r1 = clamp(Math.floor(maxY / cs), 0, wallIdx.rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * wallIdx.cols;
      for (let c = c0; c <= c1; c++) {
        const bucket = buckets[rowOff + c];
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const wi = bucket[bi];
          if (wallIdx.seenStamp[wi] === stamp) continue;
          wallIdx.seenStamp[wi] = stamp;
          const w = walls[wi];
          if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
          if (segmentIntersectsRect(ax, ay, bx, by, w) !== null) return false;
        }
      }
    }
  } else {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.floor !== floor) continue;
      if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
      if (segmentIntersectsRect(ax, ay, bx, by, w) !== null) return false;
    }
  }

  for (let i = 0; i < doorways.length; i++) {
    const d = doorways[i];
    if (d.floor !== floor || d.barricadeHp <= 0) continue;
    if (d.x > maxX || d.x + d.w < minX || d.y > maxY || d.y + d.h < minY) continue;
    if (segmentIntersectsRect(ax, ay, bx, by, d) !== null) return false;
  }

  return true;
}

/**
 * Casts a light or bullet ray from (ox, oy) at angle up to maxDist against walls/barricades on `floor`.
 */
export function castLightRay(
  ox: number,
  oy: number,
  angle: number,
  maxDist: number,
  walls: Wall[],
  doorways: Doorway[],
  floor: FloorLevel = 0
): Vec2 {
  const ex = ox + Math.cos(angle) * maxDist;
  const ey = oy + Math.sin(angle) * maxDist;
  let bestT = 1;

  const minX = Math.min(ox, ex);
  const maxX = Math.max(ox, ex);
  const minY = Math.min(oy, ey);
  const maxY = Math.max(oy, ey);

  if (walls.length >= SPATIAL_MIN_WALLS) {
    const wallIdx = getSpatialWallIndex(walls);
    const buckets = floor === 1 ? wallIdx.floor1 : wallIdx.floor0;
    const stamp = nextQueryStamp(wallIdx);
    const cs = wallIdx.cellSize;
    const c0 = clamp(Math.floor(minX / cs), 0, wallIdx.cols - 1);
    const c1 = clamp(Math.floor(maxX / cs), 0, wallIdx.cols - 1);
    const r0 = clamp(Math.floor(minY / cs), 0, wallIdx.rows - 1);
    const r1 = clamp(Math.floor(maxY / cs), 0, wallIdx.rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * wallIdx.cols;
      for (let c = c0; c <= c1; c++) {
        const bucket = buckets[rowOff + c];
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const wi = bucket[bi];
          if (wallIdx.seenStamp[wi] === stamp) continue;
          wallIdx.seenStamp[wi] = stamp;
          const w = walls[wi];
          if (!w.blocksLight) continue;
          if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
          const t = segmentIntersectsRect(ox, oy, ex, ey, w);
          if (t !== null && t < bestT) bestT = t;
        }
      }
    }
  } else {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.floor !== floor || !w.blocksLight) continue;
      if (w.x > maxX || w.x + w.w < minX || w.y > maxY || w.y + w.h < minY) continue;
      const t = segmentIntersectsRect(ox, oy, ex, ey, w);
      if (t !== null && t < bestT) bestT = t;
    }
  }

  for (let i = 0; i < doorways.length; i++) {
    const d = doorways[i];
    if (d.floor !== floor || d.barricadeHp <= 0) continue;
    if (d.x > maxX || d.x + d.w < minX || d.y > maxY || d.y + d.h < minY) continue;
    const t = segmentIntersectsRect(ox, oy, ex, ey, d);
    if (t !== null && t < bestT) bestT = t;
  }

  return {
    x: ox + (ex - ox) * bestT,
    y: oy + (ey - oy) * bestT,
  };
}

/**
 * Circle vs segment distance check for accurate bullet hit detection against killers.
 */
export function segmentHitsCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  radius: number
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-6) {
    t = clamp(((cx - ax) * dx + (cy - ay) * dy) / lenSq, 0, 1);
  }
  const px = ax + t * dx;
  const py = ay + t * dy;
  return distSq(px, py, cx, cy) <= radius * radius;
}

/**
 * Physically carves an open breach hole through a wall segment when El Gigante
 * or El Loco de la Camioneta smashes it, splitting the wall into up to two remaining
 * segments (or removing small obstacles completely) so players, enemies, cars, and
 * light/LoS can pass straight through the breach!
 */
export function carveWallBreach(
  walls: Wall[],
  wallId: string,
  bx: number,
  by: number,
  gapWidth = 78
): boolean {
  const idx = walls.findIndex((w) => w.id === wallId);
  if (idx === -1) return false;
  const w = walls[idx];
  const halfGap = gapWidth * 0.5;
  const minPiece = 18;

  // Small walls, trees, cars, or furniture are shattered completely
  if (Math.max(w.w, w.h) <= gapWidth + minPiece) {
    walls.splice(idx, 1);
    invalidateSpatialWallIndex(walls);
    return true;
  }

  const replacements: Wall[] = [];
  if (w.w >= w.h) {
    // Horizontal wall — split along X
    const cutStart = clamp(bx - halfGap, w.x, w.x + w.w);
    const cutEnd = clamp(bx + halfGap, w.x, w.x + w.w);
    if (cutStart - w.x >= minPiece) {
      replacements.push({
        ...w,
        id: `${w.id}_a`,
        x: w.x,
        w: cutStart - w.x,
      });
    }
    if (w.x + w.w - cutEnd >= minPiece) {
      replacements.push({
        ...w,
        id: `${w.id}_b`,
        x: cutEnd,
        w: w.x + w.w - cutEnd,
      });
    }
  } else {
    // Vertical wall — split along Y
    const cutStart = clamp(by - halfGap, w.y, w.y + w.h);
    const cutEnd = clamp(by + halfGap, w.y, w.y + w.h);
    if (cutStart - w.y >= minPiece) {
      replacements.push({
        ...w,
        id: `${w.id}_a`,
        y: w.y,
        h: cutStart - w.y,
      });
    }
    if (w.y + w.h - cutEnd >= minPiece) {
      replacements.push({
        ...w,
        id: `${w.id}_b`,
        y: cutEnd,
        h: w.y + w.h - cutEnd,
      });
    }
  }

  walls.splice(idx, 1, ...replacements);
  invalidateSpatialWallIndex(walls);
  return true;
}

