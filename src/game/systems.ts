import { LootEditorConfig } from './config';
import {
  ActiveChaosEvent,
  CameraNode,
  ChaosDirectorState,
  ChaosEventId,
  ChargingOutlet,
  Companion,
  DifficultyLevel,
  DrivableCar,
  FloorLevel,
  InventorySlotId,
  Killer,
  LockerNode,
  MapId,
  MatchTwist,
  MissionStatus,
  Player,
  SectorId,
  SuperBossState,
  SupplyDrop,
  Vec2,
  VentNode,
  Wall,
  WallBreach,
  WallBreachChunk,
  WeaponKind,
  WorldMap,
} from './types';
import { clamp, dist, hasLineOfSight, lerpAngle, normalizeAngle, pointInRect, resolveEntityAgainstWorld } from './physics';

// ==================== PERSISTENT TABLET (1 PER RUN) & 5-SURGE VOLTAGE DAMAGE ====================

export const MAX_TABLET_SURGES = 5;
export const TABLET_DRAIN_PER_SEC = 2.4;
export const TABLET_CHARGE_PER_SEC = 7.0;

/**
 * Strict 1-tablet-per-run rule:
 * Once the player has picked up a Tablet CCTV in this run (hasTakenTabletEver),
 * they can NEVER pick up another tablet — even if the first one breaks!
 */
export function tryPickupTablet(player: Player): { pickedUp: boolean; reason?: 'already_had_tablet' } {
  if (player.hasTakenTabletEver || player.hasTablet) {
    return { pickedUp: false, reason: 'already_had_tablet' };
  }
  player.hasTakenTabletEver = true;
  player.hasTablet = true;
  player.tabletBattery = 100;
  player.tabletBroken = false;
  player.tabletSurgeCount = 0;
  return { pickedUp: true };
}

export function plugTabletAtOutlet(player: Player, outlet: ChargingOutlet): boolean {
  if (!player.hasTablet || player.tabletBroken || player.tabletChargingOutletId) return false;
  player.tabletChargingOutletId = outlet.id;
  player.tabletChargingSector = outlet.sector;
  player.tabletChargingPos = { x: outlet.x, y: outlet.y };
  player.tabletChargingFloor = outlet.floor;
  return true;
}

export function unplugTablet(player: Player): boolean {
  if (!player.tabletChargingOutletId) return false;
  player.tabletChargingOutletId = null;
  player.tabletChargingSector = null;
  player.tabletChargingPos = null;
  return true;
}

/**
 * Called whenever a sector loses electricity (sabotaged by enemies or blackout).
 * If the player's Tablet is currently plugged in & charging in that sector, a voltage surge hits it!
 * After 5 surges (MAX_TABLET_SURGES), the Tablet permanently burns out!
 */
export function handleSectorBlackoutForTablet(
  player: Player,
  blackoutSector: SectorId
): { surged: boolean; brokenNow: boolean; surgeCount: number } {
  if (
    !player.hasTablet ||
    player.tabletBroken ||
    !player.tabletChargingOutletId ||
    player.tabletChargingSector !== blackoutSector
  ) {
    return { surged: false, brokenNow: false, surgeCount: player.tabletSurgeCount };
  }

  player.tabletSurgeCount = Math.min(MAX_TABLET_SURGES, player.tabletSurgeCount + 1);
  if (player.tabletSurgeCount >= MAX_TABLET_SURGES) {
    player.tabletBroken = true;
    player.tabletBattery = 0;
    unplugTablet(player);
    return { surged: true, brokenNow: true, surgeCount: player.tabletSurgeCount };
  }
  return { surged: true, brokenNow: false, surgeCount: player.tabletSurgeCount };
}

export function tickTabletBattery(
  player: Player,
  usingTabletCctv: boolean,
  sectorPower: Record<SectorId, boolean>,
  dt: number
): { drainedEmpty: boolean } {
  if (!player.hasTablet || player.tabletBroken) {
    return { drainedEmpty: false };
  }

  // Charging inside a room outlet when sector has electricity
  if (player.tabletChargingOutletId && player.tabletChargingSector) {
    if (sectorPower[player.tabletChargingSector]) {
      player.tabletBattery = Math.min(100, player.tabletBattery + TABLET_CHARGE_PER_SEC * dt);
    }
    return { drainedEmpty: false };
  }

  // Active usage drains battery
  if (usingTabletCctv) {
    player.tabletBattery = Math.max(0, player.tabletBattery - TABLET_DRAIN_PER_SEC * dt);
    if (player.tabletBattery <= 0.1) {
      player.tabletBattery = 0;
      return { drainedEmpty: true };
    }
  }
  return { drainedEmpty: false };
}

// ==================== MAP-SPECIFIC ESCAPE ASSEMBLY (CAR · BOAT · FACTORY GATE) ====================

export function collectEscapePart(
  player: Player,
  partId: string
): { collectedNow: boolean; totalCollected: number; totalRequired: number } {
  if (!partId || player.collectedPartIds.includes(partId)) {
    return {
      collectedNow: false,
      totalCollected: player.collectedPartIds.length,
      totalRequired: player.requiredPartIds.length,
    };
  }
  player.collectedPartIds.push(partId);
  return {
    collectedNow: true,
    totalCollected: player.collectedPartIds.length,
    totalRequired: player.requiredPartIds.length,
  };
}

export function installEscapeParts(
  player: Player
): { installedNow: number; allInstalled: boolean; totalInstalled: number; totalRequired: number } {
  let installedNow = 0;
  for (const id of player.collectedPartIds) {
    if (!player.installedPartIds.includes(id)) {
      player.installedPartIds.push(id);
      installedNow++;
    }
  }
  const totalRequired = player.requiredPartIds.length;
  const totalInstalled = player.installedPartIds.length;
  return {
    installedNow,
    allInstalled: totalRequired > 0 && totalInstalled >= totalRequired,
    totalInstalled,
    totalRequired,
  };
}

export function canTriggerEscape(
  player: Player,
  map: WorldMap,
  factoryTasksDone: boolean
): boolean {
  if (map.escapeKind === 'factory_gate') {
    return factoryTasksDone;
  }
  return player.requiredPartIds.length > 0 && player.installedPartIds.length >= player.requiredPartIds.length;
}

// ==================== REALISTIC WALL-BREACHING ANIMATION (EL GIGANTE) ====================

export function createWallBreach(
  wall: Wall,
  bx: number,
  by: number,
  dirX: number,
  dirY: number,
  now: number
): WallBreach {
  const len = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / len;
  const ny = dirY / len;
  const isWood = wall.kind === 'wood_wall' || wall.kind === 'tree';
  const isMetal = wall.kind === 'metal_wall' || wall.kind === 'car';
  const palette = isWood
    ? ['#6b4226', '#4a2b17', '#8b5a2b', '#362012']
    : isMetal
      ? ['#475569', '#334155', '#64748b', '#1e293b']
      : ['#52525b', '#3f3f46', '#71717a', '#27272a'];

  const chunks: WallBreachChunk[] = [];
  const count = 15;
  for (let i = 0; i < count; i++) {
    const spread = ((i / (count - 1)) - 0.5) * 1.9 + ((i % 3) - 1) * 0.16;
    const baseAng = Math.atan2(ny, nx) + spread;
    const spd = 115 + ((i * 53) % 190);
    chunks.push({
      dx: Math.cos(baseAng) * 8,
      dy: Math.sin(baseAng) * 8,
      vx: Math.cos(baseAng) * spd,
      vy: Math.sin(baseAng) * spd,
      size: 4.5 + ((i * 7) % 8),
      rot: (i * 1.1) % (Math.PI * 2),
      vrot: ((i % 2 === 0 ? 1 : -1) * (4 + (i % 5) * 1.8)),
      color: palette[i % palette.length],
    });
  }

  return {
    id: `br_${wall.id}_${Math.round(bx)}_${Math.round(by)}`,
    wallId: wall.id,
    floor: wall.floor,
    x: bx,
    y: by,
    radius: 38,
    isWood,
    isMetal,
    createdAt: now,
    animProgress: 0,
    chunks,
  };
}

export function updateWallBreaches(breaches: WallBreach[], dt: number): void {
  const drag = Math.exp(-5.4 * dt);
  for (const b of breaches) {
    if (b.animProgress < 1) {
      b.animProgress = Math.min(1, b.animProgress + dt / 0.68);
    }
    for (const c of b.chunks) {
      if (Math.abs(c.vx) > 1.5 || Math.abs(c.vy) > 1.5) {
        c.dx += c.vx * dt;
        c.dy += c.vy * dt;
        c.rot += c.vrot * dt;
        c.vx *= drag;
        c.vy *= drag;
        c.vrot *= drag;
      }
    }
  }
}

// ==================== VENTILATION DUCT NAVIGATION (LA FACTORÍA) ====================

export function findNearestVentNode(
  x: number,
  y: number,
  floor: FloorLevel,
  map: WorldMap,
  maxDist = 74
): VentNode | null {
  if (floor !== 0) return null;
  let best: VentNode | null = null;
  let bestD = maxDist;
  for (const v of map.vents) {
    const d = dist(x, y, v.x, v.y);
    if (d < bestD) {
      bestD = d;
      best = v;
    }
  }
  return best;
}

function projectPointOnSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): {
  x: number;
  y: number;
  distSq: number;
} {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-4) {
    const dx = px - ax;
    const dy = py - ay;
    return { x: ax, y: ay, distSq: dx * dx + dy * dy };
  }
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / lenSq, 0, 1);
  const x = ax + abx * t;
  const y = ay + aby * t;
  const dx = px - x;
  const dy = py - y;
  return { x, y, distSq: dx * dx + dy * dy };
}

/**
 * Crawls player smoothly along connected ventilation duct tunnels across walls & buildings!
 */
export function movePlayerInVent(
  player: Player,
  map: WorldMap,
  moveX: number,
  moveY: number,
  dt: number
): void {
  const ventSpeed = 205;
  const len = Math.hypot(moveX, moveY);
  if (len > 0.01) {
    const nx = moveX / len;
    const ny = moveY / len;
    const step = ventSpeed * dt;

    // Pick the connected tunnel near the player whose axis best aligns with the input direction
    let bestTarget: { x: number; y: number; score: number } | null = null;
    for (const tunnel of map.ventTunnels) {
      const a = map.vents.find((v) => v.id === tunnel.fromId);
      const b = map.vents.find((v) => v.id === tunnel.toId);
      if (!a || !b) continue;

      const curProj = projectPointOnSegment(player.x, player.y, a.x, a.y, b.x, b.y);
      if (curProj.distSq > 72 * 72) continue;

      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const segLen = Math.hypot(abx, aby);
      if (segLen < 1) continue;
      const ux = abx / segLen;
      const uy = aby / segLen;
      const dot = nx * ux + ny * uy;
      if (Math.abs(dot) < 0.1) continue;

      // Advance along this tunnel in the signed direction of the player's input
      const sign = dot >= 0 ? 1 : -1;
      const nextRawX = curProj.x + ux * sign * step;
      const nextRawY = curProj.y + uy * sign * step;
      const nextProj = projectPointOnSegment(nextRawX, nextRawY, a.x, a.y, b.x, b.y);
      const movedAlongSeg = Math.hypot(nextProj.x - curProj.x, nextProj.y - curProj.y);
      if (movedAlongSeg < 0.35) continue;

      const forwardProgress = (nextProj.x - player.x) * nx + (nextProj.y - player.y) * ny;
      if (forwardProgress < 0.35) continue;

      const score =
        Math.abs(dot) * 100 + Math.min(forwardProgress, step) * 4 - Math.sqrt(curProj.distSq) * 0.4;
      if (!bestTarget || score > bestTarget.score) {
        bestTarget = { x: nextProj.x, y: nextProj.y, score };
      }
    }

    if (bestTarget) {
      const prevX = player.x;
      const prevY = player.y;
      player.x = bestTarget.x;
      player.y = bestTarget.y;
      player.vx = (player.x - prevX) / Math.max(dt, 1e-4);
      player.vy = (player.y - prevY) / Math.max(dt, 1e-4);
      if (Math.hypot(player.vx, player.vy) > 5) {
        player.facing = Math.atan2(player.vy, player.vx);
      }
    } else {
      player.vx = 0;
      player.vy = 0;
    }
  } else {
    player.vx = 0;
    player.vy = 0;
  }

  const nearNode = findNearestVentNode(player.x, player.y, player.floor, map, 58);
  player.activeVentId = nearNode ? nearNode.id : null;
}

// ==================== MOVABLE CCTV CAMERAS (PAN & TILT) ====================

export const MAX_CAM_PAN_X = 320;
export const MAX_CAM_PAN_Y = 240;

export function panCameraNode(cam: CameraNode, dx: number, dy: number): void {
  cam.manualPanX = clamp(cam.manualPanX + dx, -MAX_CAM_PAN_X, MAX_CAM_PAN_X);
  cam.manualPanY = clamp(cam.manualPanY + dy, -MAX_CAM_PAN_Y, MAX_CAM_PAN_Y);
  cam.manualAngleOffset = clamp(cam.manualPanX / 220, -1.45, 1.45);
}

// ==================== WEAPON DURABILITY, SWITCHING & RELOADING ====================

export const MAX_BAT_USES = 22;
export const MAX_AXE_USES = 18;
export const MAX_MACHETE_USES = 28;
export const MAX_FLASH_CHARGES = 5;
export const DESTELLO_BLIND_SEC = 10;
export const PISTOL_MAG_SIZE = 10;
export const PISTOL_MAX_RESERVE = 50;
export const SHOTGUN_MAG_SIZE = 6;
export const SHOTGUN_MAX_RESERVE = 30;
export const RIFLE_MAG_SIZE = 20;
export const RIFLE_MAX_RESERVE = 80;
export const CROSSBOW_MAG_SIZE = 5;
export const CROSSBOW_MAX_RESERVE = 25;
export const PISTOL_RELOAD_SEC = 1.2;
export const SHOTGUN_RELOAD_SEC = 1.45;
export const RIFLE_RELOAD_SEC = 1.55;
export const CROSSBOW_RELOAD_SEC = 1.3;

export function pickNextAvailableWeapon(player: Player): WeaponKind {
  if (player.hasRifle && (player.rifleMag > 0 || player.rifleReserve > 0)) return 'rifle';
  if (player.hasShotgun && (player.shotgunMag > 0 || player.shotgunReserve > 0)) return 'shotgun';
  if (player.hasPistol && (player.pistolMag > 0 || player.pistolReserve > 0)) return 'pistol';
  if (player.hasCrossbow && (player.crossbowMag > 0 || player.crossbowReserve > 0)) return 'crossbow';
  if (player.hasMachete && player.macheteUses > 0) return 'machete';
  if (player.hasAxe && player.axeUses > 0) return 'axe';
  if (player.hasBat && player.batUses > 0) return 'bat';
  if (player.hasFlash && player.flashCharges > 0) return 'flash';
  if (player.hasRifle) return 'rifle';
  if (player.hasPistol) return 'pistol';
  if (player.hasShotgun) return 'shotgun';
  if (player.hasCrossbow) return 'crossbow';
  return 'none';
}

export function selectWeaponSlot(player: Player, weapon: WeaponKind): { switched: boolean; banner: string | null } {
  if (weapon === 'bat') {
    if (!player.hasBat || player.batUses <= 0) return { switched: false, banner: null };
  } else if (weapon === 'axe') {
    if (!player.hasAxe || player.axeUses <= 0) return { switched: false, banner: null };
  } else if (weapon === 'machete') {
    if (!player.hasMachete || player.macheteUses <= 0) return { switched: false, banner: null };
  } else if (weapon === 'pistol') {
    if (!player.hasPistol) return { switched: false, banner: null };
  } else if (weapon === 'shotgun') {
    if (!player.hasShotgun) return { switched: false, banner: null };
  } else if (weapon === 'rifle') {
    if (!player.hasRifle) return { switched: false, banner: null };
  } else if (weapon === 'crossbow') {
    if (!player.hasCrossbow) return { switched: false, banner: null };
  } else if (weapon === 'flash') {
    if (!player.hasFlash || player.flashCharges <= 0) return { switched: false, banner: null };
  }

  if (player.equippedWeapon !== weapon && player.reloadTimer > 0) {
    player.reloadTimer = 0;
    player.reloadDuration = 0;
    player.reloadingWeapon = null;
  }
  player.equippedWeapon = weapon;

  if (weapon === 'bat') return { switched: true, banner: `Bate · ${player.batUses}/${player.maxBatUses}` };
  if (weapon === 'axe') return { switched: true, banner: `Hacha · ${player.axeUses}/${player.maxAxeUses}` };
  if (weapon === 'machete') return { switched: true, banner: `Machete · ${player.macheteUses}/${player.maxMacheteUses}` };
  if (weapon === 'pistol') {
    return {
      switched: true,
      banner: `Pistola · ${player.pistolMag}/${player.pistolReserve}`,
    };
  }
  if (weapon === 'shotgun') {
    return {
      switched: true,
      banner: `Escopeta · ${player.shotgunMag}/${player.shotgunReserve}`,
    };
  }
  if (weapon === 'rifle') {
    return {
      switched: true,
      banner: `Rifle · ${player.rifleMag}/${player.rifleReserve}`,
    };
  }
  if (weapon === 'crossbow') {
    return {
      switched: true,
      banner: `Ballesta · ${player.crossbowMag}/${player.crossbowReserve}`,
    };
  }
  if (weapon === 'flash') {
    return {
      switched: true,
      banner: `Destello · ${player.flashCharges}/${player.maxFlashCharges}`,
    };
  }
  return { switched: true, banner: null };
}

/**
 * Launches a blinding sky-flash ("Destello") that strips vision from EVERY enemy
 * and EVERY super-boss (El Gigante, El Chamán, El Loco de la Camioneta) for 10 seconds!
 */
export function launchDestello(
  player: Player,
  killers: Killer[],
  boss: SuperBossState | null
): { launched: boolean; remaining: number; blindedCount: number } {
  if (!player.hasFlash || player.flashCharges <= 0) {
    return { launched: false, remaining: 0, blindedCount: 0 };
  }
  player.flashCharges = Math.max(0, player.flashCharges - 1);
  if (player.flashCharges <= 0) {
    player.hasFlash = false;
    if (player.equippedWeapon === 'flash') {
      player.equippedWeapon = pickNextAvailableWeapon(player);
    }
  }
  player.enemyBlindTimer = Math.max(player.enemyBlindTimer, DESTELLO_BLIND_SEC);

  let blindedCount = 0;
  for (const k of killers) {
    if (k.state === 'downed') continue;
    blindedCount++;
    k.memory.sawPlayerHideSpotId = null;
    k.memory.lastSeenPos = null;
    k.windupProgress = 0;
    k.hasAttackToken = false;
    if (k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph' || k.state === 'attack') {
      k.state = 'search';
      k.stateTimer = 0;
      k.targetPos = null;
    }
  }
  if (boss && boss.active) {
    blindedCount++;
    boss.alerted = false;
    boss.chaseMemoryTimer = 0;
    boss.recentlySawPlayerTimer = 0;
    boss.sawPlayerHideSpotId = null;
  }

  return { launched: true, remaining: player.flashCharges, blindedCount };
}

export function consumeMeleeDurability(
  player: Player,
  weapon: 'bat' | 'axe' | 'machete'
): { broke: boolean; remaining: number } {
  if (weapon === 'machete') {
    player.macheteUses = Math.max(0, player.macheteUses - 1);
    if (player.macheteUses <= 0) {
      player.hasMachete = false;
      player.equippedWeapon = pickNextAvailableWeapon(player);
      return { broke: true, remaining: 0 };
    }
    return { broke: false, remaining: player.macheteUses };
  }
  if (weapon === 'axe') {
    player.axeUses = Math.max(0, player.axeUses - 1);
    if (player.axeUses <= 0) {
      player.hasAxe = false;
      player.equippedWeapon = pickNextAvailableWeapon(player);
      return { broke: true, remaining: 0 };
    }
    return { broke: false, remaining: player.axeUses };
  }
  player.batUses = Math.max(0, player.batUses - 1);
  if (player.batUses <= 0) {
    player.hasBat = false;
    player.equippedWeapon = pickNextAvailableWeapon(player);
    return { broke: true, remaining: 0 };
  }
  return { broke: false, remaining: player.batUses };
}

export function canReloadWeapon(player: Player): boolean {
  if (player.reloadTimer > 0) return false;
  if (player.equippedWeapon === 'pistol' && player.hasPistol) {
    return player.pistolMag < player.pistolMagSize && player.pistolReserve > 0;
  }
  if (player.equippedWeapon === 'shotgun' && player.hasShotgun) {
    return player.shotgunMag < player.shotgunMagSize && player.shotgunReserve > 0;
  }
  if (player.equippedWeapon === 'rifle' && player.hasRifle) {
    return player.rifleMag < player.rifleMagSize && player.rifleReserve > 0;
  }
  if (player.equippedWeapon === 'crossbow' && player.hasCrossbow) {
    return player.crossbowMag < player.crossbowMagSize && player.crossbowReserve > 0;
  }
  return false;
}

export function startWeaponReload(player: Player): boolean {
  if (!canReloadWeapon(player)) return false;
  if (player.equippedWeapon === 'pistol') {
    player.reloadingWeapon = 'pistol';
    player.reloadDuration = PISTOL_RELOAD_SEC;
    player.reloadTimer = PISTOL_RELOAD_SEC;
    return true;
  }
  if (player.equippedWeapon === 'shotgun') {
    player.reloadingWeapon = 'shotgun';
    player.reloadDuration = SHOTGUN_RELOAD_SEC;
    player.reloadTimer = SHOTGUN_RELOAD_SEC;
    return true;
  }
  if (player.equippedWeapon === 'rifle') {
    player.reloadingWeapon = 'rifle';
    player.reloadDuration = RIFLE_RELOAD_SEC;
    player.reloadTimer = RIFLE_RELOAD_SEC;
    return true;
  }
  if (player.equippedWeapon === 'crossbow') {
    player.reloadingWeapon = 'crossbow';
    player.reloadDuration = CROSSBOW_RELOAD_SEC;
    player.reloadTimer = CROSSBOW_RELOAD_SEC;
    return true;
  }
  return false;
}

export function finishWeaponReload(player: Player): number {
  const kind = player.reloadingWeapon;
  player.reloadTimer = 0;
  player.reloadDuration = 0;
  player.reloadingWeapon = null;
  if (kind === 'pistol') {
    const needed = Math.max(0, player.pistolMagSize - player.pistolMag);
    const loaded = Math.min(needed, player.pistolReserve);
    player.pistolMag += loaded;
    player.pistolReserve -= loaded;
    player.ammo = player.pistolMag;
    return loaded;
  }
  if (kind === 'shotgun') {
    const needed = Math.max(0, player.shotgunMagSize - player.shotgunMag);
    const loaded = Math.min(needed, player.shotgunReserve);
    player.shotgunMag += loaded;
    player.shotgunReserve -= loaded;
    return loaded;
  }
  if (kind === 'rifle') {
    const needed = Math.max(0, player.rifleMagSize - player.rifleMag);
    const loaded = Math.min(needed, player.rifleReserve);
    player.rifleMag += loaded;
    player.rifleReserve -= loaded;
    return loaded;
  }
  if (kind === 'crossbow') {
    const needed = Math.max(0, player.crossbowMagSize - player.crossbowMag);
    const loaded = Math.min(needed, player.crossbowReserve);
    player.crossbowMag += loaded;
    player.crossbowReserve -= loaded;
    return loaded;
  }
  return 0;
}

// ==================== ACTIVE OBJECTIVE CLUE GENERATOR ====================

export interface ActiveObjectiveClue {
  hint: string;
  label: string;
  distMeters: number;
  floor: FloorLevel;
  targetX: number;
  targetY: number;
}

export function computeActiveObjectiveHint(
  missions: MissionStatus[],
  player: Player,
  sectorPower: Record<SectorId, boolean>,
  map: WorldMap
): ActiveObjectiveClue {
  const next = missions.find((m) => !m.done) ?? missions[missions.length - 1];
  if (!next) {
    return {
      hint: 'Busca la salida',
      label: 'Salida',
      distMeters: 0,
      floor: 0,
      targetX: player.x,
      targetY: player.y,
    };
  }

  let targetX = next.x;
  let targetY = next.y;
  let targetFloor: FloorLevel = next.floor;
  let label = next.shortLabel;
  let hint = next.hint;

  if (next.id === 'keypad' && !player.hasCodeNote) {
    const codeNote = map.pickups.find((p) => p.kind === 'code_note' && !p.collected);
    if (codeNote) {
      const dNote = Math.round(dist(player.x, player.y, codeNote.x, codeNote.y) / 10);
      return {
        hint: `Nota PIN · ${map.codeNoteSector} · ${dNote}m`,
        label: `Nota PIN (${map.codeNoteSector})`,
        distMeters: dNote,
        floor: codeNote.floor,
        targetX: codeNote.x,
        targetY: codeNote.y,
      };
    }
  }

  if (next.id === 'escape_parts' || (next.id === 'escape' && map.escapeKind !== 'factory_gate')) {
    const hasPendingInstall = player.collectedPartIds.length > player.installedPartIds.length;
    const activeRoute = map.escapeRoutes.find((r) => r.activeThisSession) ?? map.escapeRoutes[0];
    const uncollectedParts = map.pickups.filter((pk) => pk.kind === 'escape_part' && !pk.collected);

    if (uncollectedParts.length > 0 && !hasPendingInstall) {
      let nearest = uncollectedParts[0];
      let bestD = dist(player.x, player.y, nearest.x, nearest.y);
      for (const pk of uncollectedParts) {
        const d = dist(player.x, player.y, pk.x, pk.y);
        if (d < bestD) {
          bestD = d;
          nearest = pk;
        }
      }
      const dMeters = Math.round(bestD / 10);
      return {
        hint: `${nearest.label ?? 'Pieza'} · ${dMeters}m`,
        label: nearest.label ?? 'Pieza',
        distMeters: dMeters,
        floor: nearest.floor,
        targetX: nearest.x,
        targetY: nearest.y,
      };
    }

    if (activeRoute) {
      const dRoute = Math.round(dist(player.x, player.y, activeRoute.x, activeRoute.y) / 10);
      const ready = player.installedPartIds.length >= player.requiredPartIds.length;
      return {
        hint: ready ? `${activeRoute.name} · ${dRoute}m` : `Instalar en ${activeRoute.name} · ${dRoute}m`,
        label: activeRoute.name,
        distMeters: dRoute,
        floor: 0,
        targetX: activeRoute.x,
        targetY: activeRoute.y,
      };
    }
  }

  const distMeters = Math.round(dist(player.x, player.y, targetX, targetY) / 10);

  if (!sectorPower[next.sector] && (next.id === 'signal' || next.id === 'circuits' || next.id === 'frequency')) {
    const breaker = map.breakers.find((b) => b.sector === next.sector);
    if (breaker) {
      const bDist = Math.round(dist(player.x, player.y, breaker.x, breaker.y) / 10);
      return {
        hint: `Sin luz en ${next.sector} · ${bDist}m`,
        label: `Luz ${next.sector}`,
        distMeters: bDist,
        floor: 0,
        targetX: breaker.x,
        targetY: breaker.y,
      };
    }
  }

  const floorSuffix = targetFloor !== player.floor ? ` · ${targetFloor === 1 ? 'P2' : 'PB'}` : '';
  hint = `${next.shortLabel}${floorSuffix} · ${distMeters}m`;

  return {
    hint,
    label,
    distMeters,
    floor: targetFloor,
    targetX,
    targetY,
  };
}

// ==================== GTA V RADIAL INVENTORY ACTIONS ====================

export interface InventoryActionResult {
  used: boolean;
  banner: string | null;
  openTabletCctv?: boolean;
  toggleFlashlight?: boolean;
  activatedMapLight?: boolean;
}

export function useInventoryItem(
  player: Player,
  slot: InventorySlotId
): InventoryActionResult {
  switch (slot) {
    case 'bat': {
      const res = selectWeaponSlot(player, 'bat');
      return { used: res.switched, banner: res.banner };
    }

    case 'axe': {
      const res = selectWeaponSlot(player, 'axe');
      return { used: res.switched, banner: res.banner };
    }

    case 'pistol': {
      const res = selectWeaponSlot(player, 'pistol');
      return { used: res.switched, banner: res.banner };
    }

    case 'shotgun': {
      const res = selectWeaponSlot(player, 'shotgun');
      return { used: res.switched, banner: res.banner };
    }

    case 'machete': {
      const res = selectWeaponSlot(player, 'machete');
      return { used: res.switched, banner: res.banner };
    }

    case 'rifle': {
      const res = selectWeaponSlot(player, 'rifle');
      return { used: res.switched, banner: res.banner };
    }

    case 'crossbow': {
      const res = selectWeaponSlot(player, 'crossbow');
      return { used: res.switched, banner: res.banner };
    }

    case 'flash': {
      const res = selectWeaponSlot(player, 'flash');
      return { used: res.switched, banner: res.banner };
    }

    case 'flashlight':
      return { used: true, banner: null, toggleFlashlight: true };

    case 'battery':
      if (player.spareBatteries <= 0) return { used: false, banner: 'Sin baterías' };
      if (player.battery >= 98) return { used: false, banner: 'Batería llena' };
      player.spareBatteries--;
      player.battery = Math.min(100, player.battery + 45);
      return { used: true, banner: '+45% batería' };

    case 'medkit':
      if (player.medkits <= 0) return { used: false, banner: 'Sin botiquines' };
      if (player.hp >= player.maxHp && player.weakenedTimer <= 0) {
        return { used: false, banner: 'Salud al máximo' };
      }
      player.medkits--;
      player.hp = Math.min(player.maxHp, player.hp + 48);
      player.weakenedTimer = Math.max(0, player.weakenedTimer - 5);
      return { used: true, banner: '+48 salud' };

    case 'tablet':
      if (!player.hasTablet) return { used: false, banner: 'Sin tablet' };
      if (player.tabletBroken) return { used: false, banner: 'Tablet averiada' };
      if (player.tabletChargingOutletId) {
        return {
          used: false,
          banner: `Cargando · ${player.tabletChargingSector ?? ''} (${Math.round(player.tabletBattery)}%)`,
        };
      }
      if (player.tabletBattery <= 1) return { used: false, banner: 'Tablet sin carga' };
      return { used: true, banner: null, openTabletCctv: true };

    case 'planks':
      return {
        used: false,
        banner: `Tablas · ${player.planks}/${player.maxPlanks}`,
      };

    case 'map_light':
      if (player.mapLightCharges <= 0) return { used: false, banner: 'Sin bengalas' };
      player.mapLightCharges--;
      player.mapLightTime = Math.max(player.mapLightTime, 24);
      return { used: true, banner: 'Bengala · 24s', activatedMapLight: true };
  }
}

// ==================== SUPER-BOSSES (EL GIGANTE · EL CHAMÁN · EL LOCO DE LA CAMIONETA) ====================

export const SUPER_BOSS_INTERVAL_SEC = 150;
export const SUPER_BOSS_WARN_SEC = 12;
export const SUPER_BOSS_DURATION_SEC = 42;
export const CAMIONETA_WALL_RAM_HITS = 3;
export const GIGANTE_VISION_RANGE = 1100;
export const GIGANTE_VISION_HALF_ANGLE = 2.45; // ~140° half-angle (~280° predator peripheral vision)

/**
 * Absolute hiding protection check:
 * Returns true whenever the player is hidden under a bed, inside a closet/locker,
 * or concealed in foliage with the flashlight turned off.
 * While safely hidden, NO enemy, super-boss, spell, or traitor can deal damage!
 */
export function isPlayerSafelyHidden(player: Player): boolean {
  return player.hidingSpotId !== null || (player.inHidingZone && !player.flashlightOn);
}

/**
 * Bidirectional combat isolation helper for player attacks (melee & firearms).
 * In La Factoría: if player is inside a ventilation duct, they CANNOT deal damage
 * to enemies outside the duct (and outside enemies cannot damage them).
 */
export function canPlayerDamageKiller(
  player: Player,
  killer: Killer,
  _map: WorldMap,
  projectileFromVent?: boolean
): boolean {
  if (killer.state === 'downed') return false;
  if (killer.floor !== player.floor) return false;
  const attackerInVent = projectileFromVent !== undefined ? projectileFromVent : player.inVent;
  // Player MUST be outside a ventilation duct to attack or inflict damage on any enemy
  if (attackerInVent) return false;
  if (killer.inVent) return false;
  return true;
}

/**
 * Secret Second Ending ("Easter Egg") unlock check:
 * Returns true ONLY once ALL 5 optional puzzles have been solved!
 */
export function isSecretEscapeReady(player: Player): boolean {
  return (
    player.hasCircuitsSolved &&
    player.hasKeypadSolved &&
    player.hasWiresSolved &&
    player.hasSequenceSolved &&
    player.hasFrequencySolved
  );
}

/**
 * Realistic short-range vision check for El Gigante:
 * - Strictly same floor (PB only) and STRICTLY requires unobstructed Line of Sight (NEVER sees through building walls!).
 * - Short vision range (~300px max outdoors with flashlight, reduced to ~215px when dark/indoors or in fog).
 * - Forward vision cone so you can break line of sight around corners or slip into buildings.
 */
export function canGiantSeePlayer(
  boss: SuperBossState,
  player: Player,
  map: WorldMap,
  visionMult = 1
): boolean {
  if (!boss.active || boss.floor !== player.floor) return false;
  if (player.enemyBlindTimer > 0) return false;
  if (isPlayerSafelyHidden(player)) return false;
  if (map.mapId === 'factoria' && player.inVent) return false;

  const d = dist(boss.x, boss.y, player.x, player.y);
  const darkFactor = player.flashlightOn ? 1.0 : 0.80;
  const maxRange = GIGANTE_VISION_RANGE * clamp(visionMult, 0.78, 1.2) * darkFactor;
  if (d > maxRange) return false;

  // Must ALWAYS have clear unobstructed line of sight — never sees through exterior walls!
  if (!hasLineOfSight(boss.x, boss.y, player.x, player.y, map.walls, map.doorways, boss.floor)) {
    return false;
  }

  // Within close range (<= 340px unobstructed), he senses movement around him; otherwise wide forward cone
  if (d <= 340) return true;
  const ang = Math.atan2(player.y - boss.y, player.x - boss.x);
  return Math.abs(normalizeAngle(ang - boss.facing)) <= GIGANTE_VISION_HALF_ANGLE;
}

export function createSuperBossState(mapId: MapId): SuperBossState {
  const isSelva = mapId === 'selva';
  const isFactoria = mapId === 'factoria';
  return {
    kind: isSelva ? 'chaman' : isFactoria ? 'camioneta' : 'gigante',
    name: isSelva
      ? 'El Chamán'
      : isFactoria
        ? 'El Loco de la Camioneta'
        : 'El Gigante',
    active: false,
    warningActive: false,
    nextSpawnIn: SUPER_BOSS_INTERVAL_SEC,
    activeTimeLeft: 0,
    floor: 0,
    x: isFactoria ? 4975 : 5000,
    y: isFactoria ? 3755 : 420,
    vx: 0,
    vy: 0,
    radius: isSelva ? 22 : isFactoria ? 36 : 34,
    facing: 0,
    speed: isSelva ? 174 : isFactoria ? 365 : 228,
    walkCycle: 0,
    stepAccum: 0,
    attackCooldown: 0,
    spellCooldown: 2.5,
    invincible: true,
    hitPlayerCount: 0,
    sawPlayerHideSpotId: null,
    recentlySawPlayerTimer: 0,
    alerted: false,
    chaseMemoryTimer: 0,
    lastKnownX: isFactoria ? 4975 : 5000,
    lastKnownY: isFactoria ? 3755 : 420,
    patrolAngle: 0,
    patrolTimer: 0,
    wallRamHits: 0,
    wallRamTargetId: null,
    wallRamCooldown: 0,
    roadDirX: 1,
    roadDirY: 0,
    roadCruiseTimer: 0,
  };
}

/**
 * Giant footsteps / Truck engine rumble shake the ground inversely proportional to distance!
 */
export function computeGiantTremor(bossX: number, bossY: number, playerX: number, playerY: number): number {
  const d = dist(bossX, bossY, playerX, playerY);
  if (d > 1550) return 0;
  return clamp((1 - d / 1550) * 0.72, 0.08, 0.72);
}

/**
 * Giant / Camioneta 2-hit rule:
 * - 1st hit: weakens the player (hp dropped to <= 45, weakenedTimer = 10s, giantHitCount = 1).
 * - 2nd hit: kills the player instantly (hp = 0)!
 */
export function applyGiantHitToPlayer(player: Player): { killed: boolean; hitNumber: number } {
  player.giantHitCount++;
  if (player.giantHitCount >= 2) {
    player.hp = 0;
    return { killed: true, hitNumber: player.giantHitCount };
  }
  player.hp = Math.min(45, Math.max(18, player.hp - 58));
  player.weakenedTimer = 10;
  return { killed: false, hitNumber: 1 };
}

/**
 * Shaman curse rule (Selva map):
 * Applies a terrifying 14s dark curse that drains stamina, dims vision in violet haze, and deals curse damage.
 */
export function applyShamanCurseToPlayer(player: Player, damage = 24): { killed: boolean } {
  player.cursedTimer = Math.max(player.cursedTimer, 14);
  player.stamina = Math.max(0, player.stamina - 35);
  player.hp = Math.max(0, player.hp - damage);
  return { killed: player.hp <= 0 };
}

export interface SuperBossUpdateCallbacks {
  onWarning: (boss: SuperBossState) => void;
  onSpawn: (boss: SuperBossState) => void;
  onDespawn: (boss: SuperBossState) => void;
  onGiantStomp: (tremor: number, boss: SuperBossState) => void;
  onGiantHitPlayer: (boss: SuperBossState, killed: boolean, hitNumber: number) => void;
  onShamanCastCurse: (boss: SuperBossState, angle: number) => void;
  onWallPass?: (boss: SuperBossState) => void;
  onWallBreach?: (boss: SuperBossState, wall: Wall, bx: number, by: number) => void;
  onWallRamImpact?: (boss: SuperBossState, wall: Wall, bx: number, by: number, hits: number, required: number) => void;
  onTruckDestroyCar?: (boss: SuperBossState, car: DrivableCar, playerEjected: boolean, playerKilled: boolean) => void;
}

function findNearestRoadPoint(x: number, y: number, map: WorldMap): Vec2 {
  let bestX = clamp(x, 420, map.width - 420);
  let bestY = clamp(y, 420, map.height - 420);
  let bestD = Infinity;
  for (const r of map.roads) {
    const cx = clamp(x, r.x + 36, r.x + r.w - 36);
    const cy = clamp(y, r.y + 36, r.y + r.h - 36);
    const d = dist(x, y, cx, cy);
    if (d < bestD) {
      bestD = d;
      bestX = cx;
      bestY = cy;
    }
  }
  return { x: bestX, y: bestY };
}

export function isPointOnRoad(x: number, y: number, map: WorldMap): boolean {
  for (const r of map.roads) {
    if (pointInRect(x, y, r)) return true;
  }
  return false;
}

export function updateSuperBoss(
  boss: SuperBossState,
  player: Player,
  map: WorldMap,
  difficulty: DifficultyLevel,
  dt: number,
  cb: SuperBossUpdateCallbacks,
  visionMult = 1
): void {
  const speedMult = difficulty === 'pesadilla' ? 1.32 : difficulty === 'dificil' ? 1.03 : 0.70;
  const isNightmare = difficulty === 'pesadilla';

  if (!boss.active) {
    const prev = boss.nextSpawnIn;
    boss.nextSpawnIn = Math.max(0, boss.nextSpawnIn - dt);

    if (!boss.warningActive && boss.nextSpawnIn <= SUPER_BOSS_WARN_SEC && prev > SUPER_BOSS_WARN_SEC) {
      boss.warningActive = true;
      cb.onWarning(boss);
    }

    if (boss.nextSpawnIn <= 0) {
      const spawnAng = (player.facing + Math.PI) % (Math.PI * 2);
      const rawX = clamp(player.x + Math.cos(spawnAng) * 820, 260, map.width - 260);
      const rawY = clamp(player.y + Math.sin(spawnAng) * 820, 260, map.height - 260);
      if (boss.kind === 'camioneta') {
        const roadPt = findNearestRoadPoint(rawX, rawY, map);
        boss.x = roadPt.x;
        boss.y = roadPt.y;
        boss.floor = 0; // Truck is strictly ground floor!
      } else if (boss.kind === 'gigante') {
        boss.x = rawX;
        boss.y = rawY;
        boss.floor = 0; // El Gigante NEVER spawns on 2nd floor!
      } else {
        boss.x = rawX;
        boss.y = rawY;
        boss.floor = player.floor; // Only El Chamán can manifest on P2!
      }
      boss.active = true;
      boss.warningActive = false;
      boss.activeTimeLeft = SUPER_BOSS_DURATION_SEC;
      boss.attackCooldown = 1.0;
      boss.spellCooldown = 2.2;
      boss.stepAccum = 0;
      boss.sawPlayerHideSpotId = null;
      boss.recentlySawPlayerTimer = 0;
      boss.alerted = false;
      boss.chaseMemoryTimer = 0;
      boss.lastKnownX = boss.x;
      boss.lastKnownY = boss.y;
      boss.patrolAngle = Math.atan2(player.y - boss.y, player.x - boss.x);
      boss.patrolTimer = 3.5;
      boss.wallRamHits = 0;
      boss.wallRamTargetId = null;
      boss.wallRamCooldown = 0;
      boss.roadCruiseTimer = 0;
      cb.onSpawn(boss);
    }
    return;
  }

  // Active boss lifecycle
  boss.activeTimeLeft -= dt;
  if (boss.attackCooldown > 0) boss.attackCooldown = Math.max(0, boss.attackCooldown - dt);
  if (boss.spellCooldown > 0) boss.spellCooldown = Math.max(0, boss.spellCooldown - dt);
  if (boss.recentlySawPlayerTimer > 0) boss.recentlySawPlayerTimer = Math.max(0, boss.recentlySawPlayerTimer - dt);
  if (boss.chaseMemoryTimer > 0) boss.chaseMemoryTimer = Math.max(0, boss.chaseMemoryTimer - dt);
  if (boss.wallRamCooldown > 0) boss.wallRamCooldown = Math.max(0, boss.wallRamCooldown - dt);

  if (boss.activeTimeLeft <= 0) {
    boss.active = false;
    boss.warningActive = false;
    boss.sawPlayerHideSpotId = null;
    boss.recentlySawPlayerTimer = 0;
    boss.alerted = false;
    boss.chaseMemoryTimer = 0;
    boss.wallRamHits = 0;
    boss.wallRamTargetId = null;
    boss.nextSpawnIn = SUPER_BOSS_INTERVAL_SEC;
    cb.onDespawn(boss);
    return;
  }

  // STRICT FLOOR RULE:
  // - El Gigante & El Loco de la Camioneta stay strictly on PB (floor 0) — NEVER climb to P2!
  // - Only El Chamán can shift floors spectrally to match player.floor!
  if (boss.kind !== 'chaman') {
    boss.floor = 0;
  }
  // PESADILLA: Super-boss always tracks the player's location relentlessly!
  if (isNightmare && player.enemyBlindTimer <= 0) {
    boss.alerted = true;
    boss.lastKnownX = player.x;
    boss.lastKnownY = player.y;
    boss.chaseMemoryTimer = 999;
    boss.recentlySawPlayerTimer = Math.max(boss.recentlySawPlayerTimer, 2);
  }

  const sameFloor = boss.floor === player.floor;
  const dToPlayer = dist(boss.x, boss.y, player.x, player.y);
  const safelyHidden = isPlayerSafelyHidden(player);

  // Strict hiding immunity + Destello 10s sky-flash blindness + La Factoría vent isolation:
  // If Destello is active, or the player is hidden under a bed/closet/locker/foliage OR inside a Factoría duct,
  // NO super-boss (El Gigante, El Chamán, or El Loco de la Camioneta) can see, curse, or damage them!
  const bossBlinded = player.enemyBlindTimer > 0;
  const unreachableInVent = map.mapId === 'factoria' && player.inVent;
  const playerHidden =
    bossBlinded ||
    safelyHidden ||
    unreachableInVent ||
    player.inVent ||
    (boss.kind !== 'chaman' && player.floor === 1);

  // Realistic short-range sight for El Gigante (NO wallhack vision from outside buildings!)
  const giantSeesNow =
    boss.kind === 'gigante' && !playerHidden && canGiantSeePlayer(boss, player, map, visionMult);
  const giantHearsCloseLoud =
    boss.kind === 'gigante' &&
    sameFloor &&
    !playerHidden &&
    ((player.muzzleFlashTimer > 0 && dToPlayer <= 780) ||
      (player.noiseLevel >= 0.48 && dToPlayer <= 520));

  const bossInVisionRange =
    boss.kind === 'gigante'
      ? giantSeesNow
      : !playerHidden &&
        sameFloor &&
        (dToPlayer <= 240 ||
          (dToPlayer <= 620 * clamp(visionMult, 0.55, 1.15) &&
            hasLineOfSight(boss.x, boss.y, player.x, player.y, map.walls, map.doorways, boss.floor)));

  if (!playerHidden) {
    if (bossInVisionRange) {
      boss.recentlySawPlayerTimer = 1.6;
      boss.alerted = true;
      boss.chaseMemoryTimer = boss.kind === 'gigante' ? 13.0 : 6.0;
      boss.lastKnownX = player.x;
      boss.lastKnownY = player.y;
    } else if (giantHearsCloseLoud) {
      boss.alerted = true;
      boss.chaseMemoryTimer = Math.max(boss.chaseMemoryTimer, 4.5);
      boss.lastKnownX = player.x;
      boss.lastKnownY = player.y;
    }
    boss.sawPlayerHideSpotId = null;
  } else {
    // Player is safely hidden — boss loses lock & CANNOT yank them out!
    boss.sawPlayerHideSpotId = null;
    boss.recentlySawPlayerTimer = 0;
    if (boss.kind === 'gigante') {
      boss.alerted = false;
      boss.chaseMemoryTimer = 0;
    }
  }

  // Only El Chamán shifts floor when tracking an exposed player on P2
  if (boss.kind === 'chaman' && !playerHidden) {
    boss.floor = player.floor;
  }

  // === SPECIAL MOVEMENT & RAMMING: EL LOCO DE LA CAMIONETA ===
  if (boss.kind === 'camioneta') {
    const playerOnRoad = sameFloor && !playerHidden && isPointOnRoad(player.x, player.y, map);
    let tx = player.x;
    let ty = player.y;

    if (playerHidden) {
      // High-speed road sweep! Cruise down Factoría avenues hunting anyone caught in the street
      boss.roadCruiseTimer -= dt;
      if (boss.roadCruiseTimer <= 0 || !isPointOnRoad(boss.x + boss.roadDirX * 140, boss.y + boss.roadDirY * 140, map)) {
        // Pick an open road direction (prefer horizontal/vertical main avenues)
        const candidates: [number, number][] = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        let bestDir = candidates[0];
        let bestScore = -Infinity;
        for (const [dx, dy] of candidates) {
          const probeX = clamp(boss.x + dx * 320, 120, map.width - 120);
          const probeY = clamp(boss.y + dy * 320, 120, map.height - 120);
          if (!isPointOnRoad(probeX, probeY, map)) continue;
          // Prefer continuing forward or angling roughly toward player's road zone
          const contDot = dx * boss.roadDirX + dy * boss.roadDirY;
          const toPlayerX = player.x - boss.x;
          const toPlayerY = player.y - boss.y;
          const toLen = Math.hypot(toPlayerX, toPlayerY) || 1;
          const playerDot = (dx * toPlayerX + dy * toPlayerY) / toLen;
          const score = contDot * 0.65 + playerDot * 0.9;
          if (score > bestScore) {
            bestScore = score;
            bestDir = [dx, dy];
          }
        }
        boss.roadDirX = bestDir[0];
        boss.roadDirY = bestDir[1];
        boss.roadCruiseTimer = 2.6;
      }
      tx = clamp(boss.x + boss.roadDirX * 520, 120, map.width - 120);
      ty = clamp(boss.y + boss.roadDirY * 520, 120, map.height - 120);
    } else if (!playerOnRoad && dToPlayer > 520) {
      // Approach along the closest road toward the player first before veering off-road to ram!
      const roadAim = findNearestRoadPoint(player.x, player.y, map);
      tx = roadAim.x;
      ty = roadAim.y;
    }

    const ang = Math.atan2(ty - boss.y, tx - boss.x);
    boss.facing = lerpAngle(boss.facing, ang, Math.min(1, 4.4 * dt));

    const onRoadNow = isPointOnRoad(boss.x, boss.y, map);
    const truckSpeed =
      (onRoadNow ? boss.speed : boss.speed * 0.66) *
      (playerHidden ? 0.92 : 1.04) *
      speedMult;

    // Brief recoil pause while backing up between wall rams
    if (boss.wallRamCooldown > 0.25) {
      boss.vx = -Math.cos(boss.facing) * 110;
      boss.vy = -Math.sin(boss.facing) * 110;
    } else {
      boss.vx = Math.cos(boss.facing) * truckSpeed;
      boss.vy = Math.sin(boss.facing) * truckSpeed;
    }

    const nextX = clamp(boss.x + boss.vx * dt, 90, map.width - 90);
    const nextY = clamp(boss.y + boss.vy * dt, 90, map.height - 90);

    // Check wall collisions: Camioneta CAN break walls, but takes 3 heavy rams (harder than Gigante!)
    let hitWall: Wall | null = null;
    let hitCx = nextX;
    let hitCy = nextY;
    for (const w of map.walls) {
      if (w.floor !== 0) continue;
      const cx = clamp(nextX, w.x, w.x + w.w);
      const cy = clamp(nextY, w.y, w.y + w.h);
      const dx = nextX - cx;
      const dy = nextY - cy;
      if (dx * dx + dy * dy < boss.radius * boss.radius) {
        hitWall = w;
        hitCx = cx;
        hitCy = cy;
        break;
      }
    }

    if (hitWall) {
      if (boss.wallRamCooldown <= 0) {
        if (boss.wallRamTargetId === hitWall.id) {
          boss.wallRamHits++;
        } else {
          boss.wallRamTargetId = hitWall.id;
          boss.wallRamHits = 1;
        }
        boss.wallRamCooldown = 0.62;
        if (boss.wallRamHits >= CAMIONETA_WALL_RAM_HITS) {
          boss.wallRamHits = 0;
          boss.wallRamTargetId = null;
          cb.onWallBreach?.(boss, hitWall, hitCx, hitCy);
          boss.x = nextX;
          boss.y = nextY;
        } else {
          cb.onWallRamImpact?.(boss, hitWall, hitCx, hitCy, boss.wallRamHits, CAMIONETA_WALL_RAM_HITS);
        }
      }
    } else {
      boss.x = nextX;
      boss.y = nextY;
    }

    // Crush wooden barricades on contact
    for (const d of map.doorways) {
      if (d.floor !== 0 || d.barricadeHp <= 0) continue;
      if (dist(boss.x, boss.y, d.x + d.w / 2, d.y + d.h / 2) < boss.radius + 26) {
        d.barricadeHp = 0;
        d.barricadeLevel = 0;
        d.hitFlash = 0.5;
      }
    }

    // Engine rumble tremor periodically
    const stepDist = Math.hypot(boss.vx, boss.vy) * dt;
    boss.walkCycle += stepDist * 0.08;
    boss.stepAccum += stepDist;
    if (boss.stepAccum >= 110) {
      boss.stepAccum = 0;
      const tremor = computeGiantTremor(boss.x, boss.y, player.x, player.y) * 0.7;
      if (tremor > 0.05) {
        cb.onGiantStomp(tremor, boss);
      }
    }

    // Destroy player's stolen cars on impact!
    for (const car of map.cars) {
      if (car.broken) continue;
      if (dist(boss.x, boss.y, car.x, car.y) <= boss.radius + car.radius + 10) {
        const res = applyTruckVsCarCollision(boss, car, player, map);
        cb.onTruckDestroyCar?.(boss, car, res.playerEjected, res.playerKilled);
        boss.attackCooldown = 2.4;
      }
    }

    // Hit exposed ground-floor player on foot!
    if (!playerHidden && boss.floor === player.floor && !player.drivingCarId) {
      if (dist(boss.x, boss.y, player.x, player.y) <= boss.radius + player.radius + 22 && boss.attackCooldown <= 0) {
        boss.attackCooldown = 2.6;
        if (player.hidingSpotId !== null) {
          player.hidingSpotId = null;
          player.hidingSpotLabel = null;
        }
        const res = applyGiantHitToPlayer(player);
        boss.hitPlayerCount = res.hitNumber;
        cb.onGiantHitPlayer(boss, res.killed, res.hitNumber);
      }
    }
    return;
  }

  // === EL GIGANTE (PB ONLY, SHORT-RANGE SIGHT + LAST-KNOWN PURSUIT) & EL CHAMÁN (PB + P2) ===
  let tx = player.x;
  let ty = player.y;
  let activelyChasing = !playerHidden;

  if (boss.kind === 'gigante') {
    if (!playerHidden && bossInVisionRange) {
      // Actively sees exposed player -> predictive lead pursuit to intercept sprinting runners!
      tx = clamp(player.x + player.vx * 0.35, 90, map.width - 90);
      ty = clamp(player.y + player.vy * 0.35, 90, map.height - 90);
      activelyChasing = true;
    } else if (!playerHidden && boss.chaseMemoryTimer > 0) {
      // Lost LoS recently -> storm toward last known position; if reached without re-spotting, lose aggro!
      tx = boss.lastKnownX;
      ty = boss.lastKnownY;
      activelyChasing = true;
      if (dist(boss.x, boss.y, boss.lastKnownX, boss.lastKnownY) < 42) {
        boss.chaseMemoryTimer = 0;
        boss.alerted = false;
        activelyChasing = false;
      }
    } else {
      // Unalerted or player escaped LoS -> patrol streets, gently sweeping toward player's general sector when far
      boss.alerted = false;
      activelyChasing = false;
      boss.patrolTimer -= dt;
      if (boss.patrolTimer <= 0) {
        boss.patrolTimer = 2.0;
        if (!playerHidden && dToPlayer > 520) {
          const toSector = Math.atan2(player.y - boss.y, player.x - boss.x);
          boss.patrolAngle = lerpAngle(boss.patrolAngle, toSector, 0.65);
        } else {
          boss.patrolAngle = boss.patrolAngle + 0.95;
        }
      }
      tx = clamp(boss.x + Math.cos(boss.patrolAngle) * 340, 220, map.width - 220);
      ty = clamp(boss.y + Math.sin(boss.patrolAngle) * 340, 220, map.height - 220);
    }
  } else if (playerHidden) {
    const roamAng = boss.walkCycle * 0.25 + 1.1;
    tx = clamp(boss.x + Math.cos(roamAng) * 340, 220, map.width - 220);
    ty = clamp(boss.y + Math.sin(roamAng) * 340, 220, map.height - 220);
  }

  const ang = Math.atan2(ty - boss.y, tx - boss.x);
  const turnRate = boss.kind === 'gigante' && activelyChasing ? 9.0 : 5.5;
  boss.facing = lerpAngle(boss.facing, ang, Math.min(1, turnRate * dt));

  const giantChaseBoost = boss.kind === 'gigante' && activelyChasing && bossInVisionRange ? 1.20 : 1.0;
  const moveSpd = (activelyChasing ? boss.speed * giantChaseBoost : boss.speed * 0.78) * speedMult;
  boss.vx = Math.cos(boss.facing) * moveSpd;
  boss.vy = Math.sin(boss.facing) * moveSpd;
  boss.x = clamp(boss.x + boss.vx * dt, 90, map.width - 90);
  boss.y = clamp(boss.y + boss.vy * dt, 90, map.height - 90);

  // El Gigante SMASHES ground-floor walls when actively chasing (carving a passable hole!); unalerted Gigante steers around buildings!
  // El Chamán phases spectrally through walls!
  let overlappingWall = false;
  if (boss.kind === 'gigante' && !activelyChasing) {
    const hitWhilePatrolling = resolveEntityAgainstWorld(boss, map.walls, map.doorways, map.width, map.height, 0.04);
    if (hitWhilePatrolling) {
      boss.patrolAngle += 1.35;
      boss.patrolTimer = 2.4;
    }
  } else {
    for (const w of map.walls) {
      if (w.floor !== boss.floor) continue;
      const cx = clamp(boss.x, w.x, w.x + w.w);
      const cy = clamp(boss.y, w.y, w.y + w.h);
      const dx = boss.x - cx;
      const dy = boss.y - cy;
      if (dx * dx + dy * dy < boss.radius * boss.radius) {
        overlappingWall = true;
        if (boss.kind === 'gigante') {
          cb.onWallBreach?.(boss, w, cx, cy);
        }
        break;
      }
    }
    if (boss.kind === 'gigante') {
      for (const d of map.doorways) {
        if (d.floor !== boss.floor || d.barricadeHp <= 0) continue;
        if (dist(boss.x, boss.y, d.x + d.w / 2, d.y + d.h / 2) < boss.radius + 26) {
          d.barricadeHp = 0;
          d.barricadeLevel = 0;
          d.hitFlash = 0.5;
          overlappingWall = true;
        }
      }
    }
  }

  const stepDist = Math.hypot(boss.vx, boss.vy) * dt;
  boss.walkCycle += stepDist * 0.09;
  boss.stepAccum += stepDist;

  if (overlappingWall && boss.stepAccum >= 20) {
    cb.onWallPass?.(boss);
  }

  // Giant earth-shaking footsteps every ~72px walked (felt even on P2!)
  if (boss.kind === 'gigante' && boss.stepAccum >= 72) {
    boss.stepAccum = 0;
    const tremor = computeGiantTremor(boss.x, boss.y, player.x, player.y) * (player.floor === 1 ? 0.55 : 1);
    if (tremor > 0) {
      cb.onGiantStomp(tremor, boss);
    }
  } else if (boss.kind === 'chaman' && boss.stepAccum >= 52) {
    boss.stepAccum = 0;
  }

  if (!playerHidden && boss.floor === player.floor) {
    if (boss.kind === 'gigante') {
      const canStrike =
        activelyChasing &&
        dToPlayer <= boss.radius + player.radius + 22 &&
        boss.attackCooldown <= 0 &&
        hasLineOfSight(boss.x, boss.y, player.x, player.y, map.walls, map.doorways, boss.floor);
      if (canStrike) {
        boss.attackCooldown = 2.6;
        if (player.hidingSpotId !== null || player.inVent) {
          player.hidingSpotId = null;
          player.hidingSpotLabel = null;
          player.inVent = false;
          player.activeVentId = null;
        }
        const res = applyGiantHitToPlayer(player);
        boss.hitPlayerCount = res.hitNumber;
        cb.onGiantHitPlayer(boss, res.killed, res.hitNumber);
      }
    } else {
      // EL CHAMÁN: fires dark curse spells at medium range AND melee curses up close (works on PB & P2!)
      if (dToPlayer <= 560 && boss.spellCooldown <= 0) {
        boss.spellCooldown = 2.9;
        const aimAngle = Math.atan2(player.y - boss.y, player.x - boss.x);
        cb.onShamanCastCurse(boss, aimAngle);
      }
      if (dToPlayer <= boss.radius + player.radius + 18 && boss.attackCooldown <= 0) {
        boss.attackCooldown = 2.4;
        if (player.hidingSpotId !== null || player.inVent) {
          player.hidingSpotId = null;
          player.hidingSpotLabel = null;
          player.inVent = false;
          player.activeVentId = null;
        }
        const aimAngle = Math.atan2(player.y - boss.y, player.x - boss.x);
        cb.onShamanCastCurse(boss, aimAngle);
      }
    }
  }
}

// ==================== LA FACTORÍA DRIVABLE CARS & LOCKER ROOM KEYS ====================

export function searchLocker(
  locker: LockerNode,
  player: Player,
  map: WorldMap
): { alreadySearched: boolean; foundCarKeyId: string | null; carName: string | null } {
  if (locker.searched) {
    return { alreadySearched: true, foundCarKeyId: null, carName: null };
  }
  locker.searched = true;
  if (locker.hasCarKeyId) {
    if (!player.carKeyIds.includes(locker.hasCarKeyId)) {
      player.carKeyIds.push(locker.hasCarKeyId);
    }
    const car = map.cars.find((c) => c.id === locker.hasCarKeyId);
    return {
      alreadySearched: false,
      foundCarKeyId: locker.hasCarKeyId,
      carName: car?.name ?? 'Auto',
    };
  }
  return { alreadySearched: false, foundCarKeyId: null, carName: null };
}

export function canPlayerDriveCar(
  player: Player,
  car: DrivableCar
): { ok: boolean; reason?: 'broken' | 'no_key' | 'no_fuel' } {
  if (car.broken || car.hp <= 0) return { ok: false, reason: 'broken' };
  if (!player.carKeyIds.includes(car.id)) return { ok: false, reason: 'no_key' };
  if (car.fuel <= 0.5) return { ok: false, reason: 'no_fuel' };
  return { ok: true };
}

export function enterCar(player: Player, car: DrivableCar): boolean {
  const check = canPlayerDriveCar(player, car);
  if (!check.ok) return false;
  player.drivingCarId = car.id;
  player.floor = 0;
  player.hidingSpotId = null;
  player.hidingSpotLabel = null;
  player.inVent = false;
  player.activeVentId = null;
  car.occupantPlayer = true;
  player.x = car.x;
  player.y = car.y;
  player.facing = car.angle;
  return true;
}

export function exitCar(player: Player, car: DrivableCar, map: WorldMap): void {
  car.occupantPlayer = false;
  player.drivingCarId = null;
  const sideAng = car.angle - Math.PI * 0.5;
  player.x = clamp(car.x + Math.cos(sideAng) * (car.radius + player.radius + 10), 40, map.width - 40);
  player.y = clamp(car.y + Math.sin(sideAng) * (car.radius + player.radius + 10), 40, map.height - 40);
  player.vx = 0;
  player.vy = 0;
  resolveEntityAgainstWorld(player, map.walls, map.doorways, map.width, map.height, 0.02);
}

/**
 * Crashing a stolen car into a wall damages its hull proportional to impact speed until permanently broken!
 */
export function applyCarWallCrash(
  car: DrivableCar,
  impactSpeed: number
): { damage: number; brokeNow: boolean } {
  if (car.broken || impactSpeed < 110) return { damage: 0, brokeNow: false };
  const damage = Math.round(clamp((impactSpeed - 85) * 0.14, 8, 36));
  car.hp = Math.max(0, car.hp - damage);
  car.hitFlash = 0.35;
  if (car.hp <= 0) {
    car.broken = true;
    car.vx = 0;
    car.vy = 0;
    return { damage, brokeNow: true };
  }
  return { damage, brokeNow: false };
}

/**
 * 2-Hit Car Run-Over Rule:
 * - 1st hit while alive -> knocks enemy into `moribundo` (downed on ground for ~14s, cannot attack).
 * - 2nd hit while `moribundo` (after brief 0.25s post-hit window) -> PERMANENT KILL!
 */
export function applyCarHitToKiller(
  car: DrivableCar,
  killer: Killer,
  carSpeed: number
): { hit: boolean; state: 'none' | 'moribundo' | 'killed' } {
  if (car.broken || carSpeed < 105) return { hit: false, state: 'none' };
  if (killer.floor !== 0 || killer.inVent) return { hit: false, state: 'none' };

  if (killer.state === 'downed') {
    if (!killer.downedByCar) return { hit: false, state: 'none' };
    // Prevent single-frame double-kill on the exact same impact
    if (killer.hitFlash > 0.05) return { hit: false, state: 'none' };
    killer.hp = 0;
    killer.downedByCar = false;
    killer.downedReviveTimer = 0;
    killer.hitFlash = 0.3;
    return { hit: true, state: 'killed' };
  }

  // First run-over -> moribundo!
  killer.state = 'downed';
  killer.downedByCar = true;
  killer.downedReviveTimer = 14;
  killer.hp = Math.max(1, Math.round(killer.maxHp * 0.2));
  killer.hasAttackToken = false;
  killer.hitFlash = 0.55;
  const pushAng = Math.atan2(killer.y - car.y, killer.x - car.x);
  killer.vx = Math.cos(pushAng) * Math.min(260, carSpeed * 0.7);
  killer.vy = Math.sin(pushAng) * Math.min(260, carSpeed * 0.7);
  return { hit: true, state: 'moribundo' };
}

/**
 * El Loco de la Camioneta smashes & totals any stolen player car on collision!
 */
export function applyTruckVsCarCollision(
  _boss: SuperBossState,
  car: DrivableCar,
  player: Player,
  map: WorldMap
): { playerEjected: boolean; playerKilled: boolean } {
  car.hp = 0;
  car.broken = true;
  car.vx = 0;
  car.vy = 0;
  car.hitFlash = 0.6;
  const wasDriving = player.drivingCarId === car.id;
  car.occupantPlayer = false;
  if (wasDriving) {
    exitCar(player, car, map);
    const res = applyGiantHitToPlayer(player);
    return { playerEjected: true, playerKilled: res.killed };
  }
  return { playerEjected: false, playerKilled: false };
}

/**
 * Steps player-driven stolen car physics: responsive directional steering, fuel burn,
 * wall crash damage, and syncing player position to the car.
 */
export function stepPlayerDriving(
  player: Player,
  car: DrivableCar,
  map: WorldMap,
  moveX: number,
  moveY: number,
  dt: number
): { crashedWall: boolean; crashDamage: number; brokeNow: boolean; outOfFuelNow: boolean; speed: number } {
  if (car.hitFlash > 0) car.hitFlash = Math.max(0, car.hitFlash - dt);

  const inputMag = Math.hypot(moveX, moveY);
  let outOfFuelNow = false;

  if (!car.broken && car.fuel > 0 && inputMag > 0.05) {
    const targetAng = Math.atan2(moveY, moveX);
    car.angle = lerpAngle(car.angle, targetAng, Math.min(1, 7.5 * dt));
    const maxSpeed = 520;
    const accel = 680;
    const desiredVx = Math.cos(car.angle) * maxSpeed * Math.min(1, inputMag);
    const desiredVy = Math.sin(car.angle) * maxSpeed * Math.min(1, inputMag);
    car.vx += (desiredVx - car.vx) * Math.min(1, (accel / maxSpeed) * 2.6 * dt);
    car.vy += (desiredVy - car.vy) * Math.min(1, (accel / maxSpeed) * 2.6 * dt);

    const prevFuel = car.fuel;
    car.fuel = Math.max(0, car.fuel - 2.6 * dt);
    if (prevFuel > 0 && car.fuel <= 0) {
      outOfFuelNow = true;
    }
  } else {
    const drag = Math.exp(-3.8 * dt);
    car.vx *= drag;
    car.vy *= drag;
    if (Math.hypot(car.vx, car.vy) < 4) {
      car.vx = 0;
      car.vy = 0;
    }
  }

  const speedBefore = Math.hypot(car.vx, car.vy);
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  const carEntity = { x: car.x, y: car.y, vx: car.vx, vy: car.vy, radius: car.radius, floor: 0 as FloorLevel };
  const hitWall = resolveEntityAgainstWorld(carEntity, map.walls, map.doorways, map.width, map.height, 0.14);
  car.x = carEntity.x;
  car.y = carEntity.y;
  car.vx = carEntity.vx;
  car.vy = carEntity.vy;

  let crashDamage = 0;
  let brokeNow = false;
  if (hitWall && speedBefore > 110) {
    const crash = applyCarWallCrash(car, speedBefore);
    crashDamage = crash.damage;
    brokeNow = crash.brokeNow;
    car.vx *= 0.35;
    car.vy *= 0.35;
    if (brokeNow) {
      exitCar(player, car, map);
    }
  }

  if (player.drivingCarId === car.id) {
    player.x = car.x;
    player.y = car.y;
    player.vx = car.vx;
    player.vy = car.vy;
    player.facing = car.angle;
  }

  return {
    crashedWall: hitWall && crashDamage > 0,
    crashDamage,
    brokeNow,
    outOfFuelNow,
    speed: Math.hypot(car.vx, car.vy),
  };
}

// ==================== COMPANIONS AI (0-2 SURVIVORS · CAN DIE OR BETRAY!) ====================

const COMPANION_PRESETS = [
  { id: 'comp_mateo', name: 'Mateo', color: '#38bdf8' },
  { id: 'comp_sofia', name: 'Sofía', color: '#a3e635' },
];

export function createCompanions(count: number, spawn: Vec2, rng?: () => number): Companion[] {
  const clamped = clamp(Math.floor(count), 0, 2);
  const out: Companion[] = [];
  for (let i = 0; i < clamped; i++) {
    const preset = COMPANION_PRESETS[i];
    // Secret role rolled at match start:
    // - willBetray = true  -> Enemies NEVER target or hurt them (the player's diegetic clue!). Will betray later.
    // - willBetray = false -> True survivor! Enemies spot, chase & hurt them, and they NEVER betray you.
    const willBetray = rng ? rng() < 0.45 : i === 1;
    out.push({
      id: preset.id,
      name: preset.name,
      color: preset.color,
      floor: 0,
      x: spawn.x + (i === 0 ? -48 : 48),
      y: spawn.y + 42,
      vx: 0,
      vy: 0,
      radius: 13,
      facing: 0,
      hp: 100,
      maxHp: 100,
      alive: true,
      willBetray,
      betrayed: false,
      betrayalTimer: 48 + i * 28,
      betrayalRollInterval: 16,
      attackCooldown: 0,
      panicTimer: 0,
      walkCycle: 0,
      hitFlash: 0,
      wanderTarget: null,
      stateLabel: 'Aliado',
    });
  }
  return out;
}

export function triggerCompanionBetrayal(comp: Companion): boolean {
  if (!comp.alive || comp.betrayed) return false;
  comp.willBetray = true;
  comp.betrayed = true;
  comp.stateLabel = 'Traidor';
  comp.color = '#f97316';
  return true;
}

export function damageCompanion(comp: Companion, damage: number): { died: boolean } {
  if (!comp.alive) return { died: false };
  comp.hp = Math.max(0, comp.hp - damage);
  comp.hitFlash = 0.25;
  if (comp.hp <= 0) {
    comp.alive = false;
    comp.stateLabel = 'Caído';
    return { died: true };
  }
  return { died: false };
}

export interface CompanionUpdateContext {
  companions: Companion[];
  player: Player;
  killers: Killer[];
  superBoss?: SuperBossState | null;
  map: WorldMap;
  rng: () => number;
  dt: number;
  onBetrayal: (comp: Companion) => void;
  onCompanionDied: (comp: Companion, killerName: string) => void;
  onCompanionHitPlayer: (comp: Companion, damage: number) => void;
  onCompanionHelpHitKiller: (comp: Companion, killer: Killer) => void;
  onEmitNoise: (x: number, y: number, floor: 0 | 1, radius: number) => void;
}

export function updateCompanions(ctx: CompanionUpdateContext): void {
  const { companions, player, killers, superBoss, map, rng, dt } = ctx;
  const enemiesBlinded = player.enemyBlindTimer > 0;

  for (const c of companions) {
    if (!c.alive) continue;

    if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt);
    if (c.attackCooldown > 0) c.attackCooldown = Math.max(0, c.attackCooldown - dt);
    if (c.panicTimer > 0) c.panicTimer = Math.max(0, c.panicTimer - dt);

    // Check nearby threats & enemy contact damage:
    // - True Survivor (!c.willBetray && !c.betrayed): enemies SEE, pursue, and inflict real damage on them!
    // - Secret Traitor (c.willBetray): enemies COMPLETELY IGNORE them and NEVER damage them (player's tell!).
    let nearestThreat: Killer | null = null;
    let nearestThreatDist = Infinity;
    for (const k of killers) {
      if (k.state === 'downed' || k.floor !== c.floor) continue;
      const d = dist(c.x, c.y, k.x, k.y);
      if (d < nearestThreatDist) {
        nearestThreatDist = d;
        nearestThreat = k;
      }
      if (!c.willBetray && !c.betrayed && !enemiesBlinded && d < k.radius + c.radius + 14 && k.attackCooldown <= 0.15) {
        const res = damageCompanion(c, 26 * dt * 2.2);
        c.panicTimer = 4.5;
        if (res.died) {
          ctx.onCompanionDied(c, k.name);
          break;
        }
      }
    }
    if (!c.alive) continue;

    // Active Super-Boss can also hurt a loyal survivor companion on contact (never hurts a secret traitor!)
    if (
      !c.willBetray &&
      !c.betrayed &&
      !enemiesBlinded &&
      superBoss &&
      superBoss.active &&
      superBoss.floor === c.floor
    ) {
      const db = dist(c.x, c.y, superBoss.x, superBoss.y);
      if (db < superBoss.radius + c.radius + 18) {
        const res = damageCompanion(c, 34 * dt * 2.0);
        c.panicTimer = 5;
        if (res.died) {
          ctx.onCompanionDied(c, superBoss.name);
          continue;
        }
      }
    }

    // ONLY a secret traitor (c.willBetray === true) can ever betray the player!
    // Loyal survivors (c.willBetray === false) NEVER betray.
    if (c.willBetray && !c.betrayed) {
      c.betrayalTimer -= dt;
      if (c.betrayalTimer <= 0) {
        c.betrayalTimer = c.betrayalRollInterval;
        const betrayalChance = 0.52;
        if (rng() < betrayalChance) {
          triggerCompanionBetrayal(c);
          ctx.onBetrayal(c);
          // Traitor screams to lure killers toward the player!
          ctx.onEmitNoise(player.x, player.y, player.floor, 950);
        }
      }
    }

    // Movement & tactical behavior
    let tx = player.x;
    let ty = player.y;
    let speed = 152;

    if (c.betrayed) {
      // Traitor hunts player aggressively and attacks! (Cannot hit player when hidden or inside a Factoría duct!)
      c.floor = player.floor;
      tx = player.x;
      ty = player.y;
      speed = 178;
      const dPlayer = dist(c.x, c.y, player.x, player.y);
      const safeHidden = isPlayerSafelyHidden(player) || (map.mapId === 'factoria' && player.inVent);
      if (!safeHidden && dPlayer < c.radius + player.radius + 18 && c.attackCooldown <= 0) {
        c.attackCooldown = 1.25;
        ctx.onCompanionHitPlayer(c, 22);
      }
    } else if (!c.willBetray && nearestThreat && nearestThreatDist < 245 && !enemiesBlinded) {
      // Loyal survivor tries to survive! Flees away from enemies and fights back if cornered
      c.stateLabel = 'Asustado';
      if (nearestThreatDist < 54 && c.attackCooldown <= 0) {
        c.attackCooldown = 1.6;
        ctx.onCompanionHelpHitKiller(c, nearestThreat);
      }
      const awayAng = Math.atan2(c.y - nearestThreat.y, c.x - nearestThreat.x);
      tx = clamp(c.x + Math.cos(awayAng) * 260, 120, map.width - 120);
      ty = clamp(c.y + Math.sin(awayAng) * 260, 120, map.height - 120);
      speed = 188;
    } else {
      // Follow player at a cautious distance (secret traitor stays suspiciously calm around killers!)
      c.stateLabel = 'Aliado';
      const dPlayer = dist(c.x, c.y, player.x, player.y);
      if (c.floor !== player.floor && dPlayer < 160) {
        c.floor = player.floor;
      }
      if (dPlayer > 115) {
        tx = player.x;
        ty = player.y;
        speed = dPlayer > 360 ? 196 : 158;
      } else {
        speed = 0;
      }
    }

    if (speed > 0) {
      const ang = Math.atan2(ty - c.y, tx - c.x);
      let chosen = ang;
      if (!hasLineOfSight(c.x, c.y, c.x + Math.cos(ang) * 42, c.y + Math.sin(ang) * 42, map.walls, map.doorways, c.floor)) {
        chosen = ang + 0.7;
      }
      c.facing = lerpAngle(c.facing, chosen, Math.min(1, 9 * dt));
      c.vx = Math.cos(c.facing) * speed;
      c.vy = Math.sin(c.facing) * speed;
    } else {
      c.vx *= Math.exp(-8 * dt);
      c.vy *= Math.exp(-8 * dt);
    }

    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.walkCycle += Math.hypot(c.vx, c.vy) * dt * 0.14;
    resolveEntityAgainstWorld(c, map.walls, map.doorways, map.width, map.height, 0.04);
  }
}

// ==================== UNPREDICTABLE MATCH DIRECTOR (TWISTS + DYNAMIC CHAOS EVENTS) ====================

export const MATCH_TWISTS: MatchTwist[] = [
  {
    id: 'niebla_toxica',
    title: 'Niebla Tóxica',
    effectShort: 'Visión reducida',
    killerSpeedMult: 0.97,
    killerVisionMult: 0.76,
    playerDamageMult: 1.0,
    staminaRegenMult: 1.0,
    noiseMult: 0.92,
    fogBonus: 0.24,
    lightningFreqMult: 0.8,
  },
  {
    id: 'luna_sangre',
    title: 'Luna de Sangre',
    effectShort: 'Enemigos veloces · +35% daño',
    killerSpeedMult: 1.12,
    killerVisionMult: 1.05,
    playerDamageMult: 1.35,
    staminaRegenMult: 1.08,
    noiseMult: 1.08,
    fogBonus: 0.06,
    lightningFreqMult: 1.1,
  },
  {
    id: 'tormenta_electrica',
    title: 'Tormenta Eléctrica',
    effectShort: 'Relámpagos frecuentes',
    killerSpeedMult: 1.0,
    killerVisionMult: 0.94,
    playerDamageMult: 1.05,
    staminaRegenMult: 1.05,
    noiseMult: 0.88,
    fogBonus: 0.12,
    lightningFreqMult: 2.8,
  },
  {
    id: 'silencio_mortal',
    title: 'Silencio Mortal',
    effectShort: 'El sonido delata más lejos',
    killerSpeedMult: 1.04,
    killerVisionMult: 0.92,
    playerDamageMult: 1.15,
    staminaRegenMult: 1.12,
    noiseMult: 1.45,
    fogBonus: 0.08,
    lightningFreqMult: 0.7,
  },
  {
    id: 'escasez_extrema',
    title: 'Adrenalina Pura',
    effectShort: '+35% vigor · Suministros clave',
    killerSpeedMult: 1.06,
    killerVisionMult: 1.0,
    playerDamageMult: 1.1,
    staminaRegenMult: 1.35,
    noiseMult: 1.0,
    fogBonus: 0.04,
    lightningFreqMult: 1.0,
  },
  {
    id: 'disturbios',
    title: 'Disturbios en el Sector',
    effectShort: 'Sirenas alteran patrullas',
    killerSpeedMult: 1.03,
    killerVisionMult: 0.95,
    playerDamageMult: 1.05,
    staminaRegenMult: 1.1,
    noiseMult: 1.15,
    fogBonus: 0.08,
    lightningFreqMult: 1.35,
  },
];

export function rollMatchTwist(rng: () => number): MatchTwist {
  const idx = Math.floor(rng() * MATCH_TWISTS.length) % MATCH_TWISTS.length;
  return MATCH_TWISTS[idx];
}

export function createChaosDirectorState(rng: () => number): ChaosDirectorState {
  return {
    nextEventIn: 48 + rng() * 24,
    activeEvent: null,
    lastEventId: null,
    eventCount: 0,
  };
}

function sectorForCoord(x: number, y: number, map: WorldMap): SectorId {
  const east = x >= map.width * 0.5;
  const south = y >= map.height * 0.5;
  if (!south && !east) return 'NW';
  if (!south && east) return 'NE';
  if (south && !east) return 'SW';
  return 'SE';
}

export function spawnSupplyDrop(
  map: WorldMap,
  player: Player,
  rng: () => number,
  realTime: number
): SupplyDrop {
  // Choose an accessible outdoor road position 900..2600px from player so it creates a thrilling risk/reward choice!
  let chosenX = clamp(player.x + 1100, 600, map.width - 600);
  let chosenY = clamp(player.y - 600, 600, map.height - 600);

  if (map.roads.length > 0) {
    let bestScore = -Infinity;
    for (let attempt = 0; attempt < 18; attempt++) {
      const road = map.roads[Math.floor(rng() * map.roads.length)];
      const rx = road.x + 48 + rng() * Math.max(20, road.w - 96);
      const ry = road.y + 48 + rng() * Math.max(20, road.h - 96);
      const d = dist(player.x, player.y, rx, ry);
      const score = d >= 750 && d <= 2600 ? 1000 - Math.abs(d - 1450) : -Math.abs(d - 1450);
      if (score > bestScore) {
        bestScore = score;
        chosenX = clamp(rx, 420, map.width - 420);
        chosenY = clamp(ry, 420, map.height - 420);
      }
    }
  }

  return {
    id: `drop_${Math.round(realTime * 10)}_${Math.floor(rng() * 9999)}`,
    x: chosenX,
    y: chosenY,
    sector: sectorForCoord(chosenX, chosenY, map),
    collected: false,
    spawnedAt: realTime,
  };
}

export function collectSupplyDrop(
  drop: SupplyDrop,
  player: Player,
  loot?: LootEditorConfig
): { summary: string } {
  drop.collected = true;
  const gained: string[] = [];
  if (!loot || loot.medkit) {
    player.medkits = Math.min(5, player.medkits + 1);
    gained.push('Botiquín');
  }
  if (!loot || loot.battery) {
    player.spareBatteries = Math.min(5, player.spareBatteries + 1);
  }
  if (!loot || loot.plank) {
    player.planks = Math.min(player.maxPlanks, player.planks + 2);
  }
  if (!loot || loot.map_light) {
    player.mapLightCharges = Math.min(3, player.mapLightCharges + 1);
    gained.push('Bengala');
  }
  if (!loot || loot.flash) {
    player.hasFlash = true;
    player.flashCharges = Math.min(player.maxFlashCharges, player.flashCharges + 1);
    gained.push('Destello');
  }
  const ammoAllowed = !loot || loot.ammo_crates;
  if (ammoAllowed) {
    if (player.hasRifle && (!loot || loot.rifle)) {
      player.rifleReserve = Math.min(player.maxRifleReserve, player.rifleReserve + 20);
      gained.push('Munición');
    }
    if (player.hasCrossbow && (!loot || loot.crossbow)) {
      player.crossbowReserve = Math.min(player.maxCrossbowReserve, player.crossbowReserve + 6);
    }
    if (player.hasShotgun && (!loot || loot.shotgun)) {
      player.shotgunReserve = Math.min(player.maxShotgunReserve, player.shotgunReserve + 6);
    }
    if (player.hasPistol && (!loot || loot.pistol)) {
      player.pistolReserve = Math.min(player.maxPistolReserve, player.pistolReserve + 12);
      if (!gained.includes('Munición')) gained.push('Munición');
    } else if (!loot || loot.pistol) {
      player.hasPistol = true;
      player.pistolMag = Math.max(player.pistolMag, 8);
      player.pistolReserve = Math.min(player.maxPistolReserve, player.pistolReserve + 10);
      player.ammo = player.pistolMag;
      if (!gained.includes('Munición')) gained.push('9mm');
    }
  }
  return {
    summary: gained.length > 0 ? `Suministro: ${gained.join(' · ')}` : 'Suministro recogido',
  };
}

export interface ChaosDirectorCallbacks {
  onEventStart: (ev: ActiveChaosEvent) => void;
  onEventEnd: (ev: ActiveChaosEvent) => void;
  onSupplyDropSpawned: (drop: SupplyDrop) => void;
  onDecoySiren: (x: number, y: number, sector: SectorId) => void;
}

const CHAOS_EVENT_POOL: ChaosEventId[] = [
  'airdrop',
  'decoy_siren',
  'radar_jam',
  'blood_frenzy',
  'light_surge',
  'fog_bank',
];

export function stepChaosDirector(
  director: ChaosDirectorState,
  map: WorldMap,
  player: Player,
  killers: Killer[],
  supplyDrops: SupplyDrop[],
  rng: () => number,
  dt: number,
  realTime: number,
  cb: ChaosDirectorCallbacks
): void {
  if (director.activeEvent) {
    director.activeEvent.timeLeft = Math.max(0, director.activeEvent.timeLeft - dt);
    if (director.activeEvent.timeLeft <= 0) {
      const ended = director.activeEvent;
      director.activeEvent = null;
      cb.onEventEnd(ended);
    }
    return;
  }

  director.nextEventIn -= dt;
  if (director.nextEventIn > 0) return;

  // Roll next unpredictable mid-run event (avoid immediate repeat)
  const candidates = CHAOS_EVENT_POOL.filter((id) => id !== director.lastEventId);
  const picked = candidates[Math.floor(rng() * candidates.length) % candidates.length];
  director.lastEventId = picked;
  director.eventCount++;
  director.nextEventIn = 52 + rng() * 30;

  if (picked === 'airdrop') {
    const drop = spawnSupplyDrop(map, player, rng, realTime);
    supplyDrops.push(drop);
    if (supplyDrops.length > 4) supplyDrops.shift();
    // High-risk/high-reward: flare draws 3 nearby killers toward the crate!
    const nearest = killers
      .filter((k) => k.state !== 'downed' && k.state !== 'chase' && k.state !== 'attack')
      .sort((a, b) => dist(a.x, a.y, drop.x, drop.y) - dist(b.x, b.y, drop.x, drop.y))
      .slice(0, 3);
    for (const k of nearest) {
      k.memory.lastHeardPos = { x: drop.x, y: drop.y };
      k.memory.lastHeardFloor = 0;
      k.memory.lastHeardAge = 0;
      k.state = 'investigate';
      k.targetPos = { x: drop.x, y: drop.y };
      k.pathRecalcTimer = 0;
    }
    const ev: ActiveChaosEvent = {
      id: 'airdrop',
      title: `Suministro aéreo · ${drop.sector}`,
      timeLeft: 26,
      duration: 26,
      sector: drop.sector,
      x: drop.x,
      y: drop.y,
    };
    director.activeEvent = ev;
    cb.onSupplyDropSpawned(drop);
    cb.onEventStart(ev);
    return;
  }

  if (picked === 'decoy_siren') {
    const road = map.roads.length > 0 ? map.roads[Math.floor(rng() * map.roads.length)] : null;
    const sx = road ? road.x + road.w * 0.5 : map.width * (0.25 + rng() * 0.5);
    const sy = road ? road.y + road.h * 0.5 : map.height * (0.25 + rng() * 0.5);
    const sec = sectorForCoord(sx, sy, map);
    for (const k of killers) {
      if (k.state === 'downed' || k.state === 'chase' || k.state === 'attack') continue;
      if (dist(k.x, k.y, sx, sy) < 3400) {
        k.memory.lastHeardPos = { x: sx, y: sy };
        k.memory.lastHeardFloor = 0;
        k.memory.lastHeardAge = 0;
        k.state = 'investigate';
        k.targetPos = { x: sx, y: sy };
        k.pathRecalcTimer = 0;
      }
    }
    const ev: ActiveChaosEvent = {
      id: 'decoy_siren',
      title: `Alarma en Sector ${sec}`,
      timeLeft: 18,
      duration: 18,
      sector: sec,
      x: sx,
      y: sy,
    };
    director.activeEvent = ev;
    cb.onDecoySiren(sx, sy, sec);
    cb.onEventStart(ev);
    return;
  }

  if (picked === 'radar_jam') {
    const ev: ActiveChaosEvent = {
      id: 'radar_jam',
      title: 'Interferencia de radar',
      timeLeft: 18,
      duration: 18,
    };
    director.activeEvent = ev;
    cb.onEventStart(ev);
    return;
  }

  if (picked === 'blood_frenzy') {
    const ev: ActiveChaosEvent = {
      id: 'blood_frenzy',
      title: 'Frenesí de purga',
      timeLeft: 20,
      duration: 20,
    };
    director.activeEvent = ev;
    cb.onEventStart(ev);
    return;
  }

  if (picked === 'light_surge') {
    const ev: ActiveChaosEvent = {
      id: 'light_surge',
      title: 'Sobrecarga lumínica',
      timeLeft: 18,
      duration: 18,
    };
    director.activeEvent = ev;
    cb.onEventStart(ev);
    return;
  }

  const ev: ActiveChaosEvent = {
    id: 'fog_bank',
    title: 'Banco de niebla densa',
    timeLeft: 24,
    duration: 24,
  };
  director.activeEvent = ev;
  cb.onEventStart(ev);
}
