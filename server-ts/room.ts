import type { ServerWebSocket } from 'bun';
import {
  KillerSpawnerState,
  NavGrid,
  applyDamageToKiller,
  buildNavGrid,
  createInitialKillers,
  createSpawnerState,
  scheduleKillerRespawn,
  stepKillerSpawner,
  triggerFinalMissionGlobalAlert,
  unblockNavGridAt,
  updateKillers,
} from '../src/game/ai';
import { computeCycleState } from '../src/game/cycle';
import { createRng, generateMap } from '../src/game/mapGen';
import {
  carveWallBreach,
  dist,
  segmentHitsCircle,
  segmentIntersectsRect,
} from '../src/game/physics';
import {
  CROSSBOW_MAG_SIZE,
  CROSSBOW_MAX_RESERVE,
  MAX_AXE_USES,
  MAX_BAT_USES,
  MAX_FLASH_CHARGES,
  MAX_MACHETE_USES,
  PISTOL_MAG_SIZE,
  PISTOL_MAX_RESERVE,
  RIFLE_MAG_SIZE,
  RIFLE_MAX_RESERVE,
  SHOTGUN_MAG_SIZE,
  SHOTGUN_MAX_RESERVE,
  applyGiantHitToPlayer,
  applyShamanCurseToPlayer,
  createChaosDirectorState,
  createSuperBossState,
  isPlayerSafelyHidden,
  rollMatchTwist,
  stepChaosDirector,
  updateSuperBoss,
} from '../src/game/systems';
import {
  ChaosDirectorState,
  DifficultyLevel,
  Killer,
  MapId,
  MatchTwist,
  NoiseRipple,
  Player,
  SectorId,
  SuperBossState,
  SupplyDrop,
  WorldMap,
} from '../src/game/types';

interface ServerSpell {
  active: boolean;
  floor: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  damage: number;
  appliesCurse: boolean;
  color: string;
  casterName: string;
}

interface ServerProjectile {
  ownerId: string;
  floor: 0 | 1;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  isBolt?: boolean;
}
import { getCoopBalance } from '../src/multiplayer/coopBalance';
import {
  LobbyPlayerInfo,
  PlayerDamagedPayload,
  RemotePlayerSync,
  WorldEventPayload,
  WorldSnapshotPayload,
} from '../src/multiplayer/protocol';

export interface WsData {
  clientId: string;
}

export interface ServerClient {
  id: string;
  name: string;
  skinId: string;
  ready: boolean;
  room: AuthoritativeRoom | null;
  ws: ServerWebSocket<WsData>;
  player: Player | null;
  sync: RemotePlayerSync | null;
  lastActivityAt: number;
  lastActX: number;
  lastActY: number;
  lastActFacing: number;
  inactivityWarned: boolean;
  dead: boolean;
  escaped: boolean;
  paused: boolean;
  swingTimer: number;
  swingDuration: number;
  swingDir: number;
  muzzleFlashTimer: number;
}

function makeServerPlayer(map: WorldMap, mapId: MapId, offsetX: number, offsetY: number): Player {
  return {
    floor: 0,
    x: map.playerSpawn.x + offsetX,
    y: map.playerSpawn.y + offsetY,
    vx: 0,
    vy: 0,
    radius: 13.5,
    facing: -Math.PI * 0.25,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    exhausted: false,
    sprinting: false,
    flashlightOn: mapId !== 'factoria',
    battery: 84,
    planks: 2,
    maxPlanks: 8,
    spareBatteries: 0,
    medkits: 0,
    mapLightCharges: 0,
    hasBat: false,
    batUses: 0,
    maxBatUses: MAX_BAT_USES,
    hasAxe: false,
    axeUses: 0,
    maxAxeUses: MAX_AXE_USES,
    hasPistol: false,
    pistolMag: 0,
    pistolMagSize: PISTOL_MAG_SIZE,
    pistolReserve: 0,
    maxPistolReserve: PISTOL_MAX_RESERVE,
    ammo: 0,
    maxAmmo: PISTOL_MAG_SIZE,
    hasShotgun: false,
    shotgunMag: 0,
    shotgunMagSize: SHOTGUN_MAG_SIZE,
    shotgunReserve: 0,
    maxShotgunReserve: SHOTGUN_MAX_RESERVE,
    hasMachete: false,
    macheteUses: 0,
    maxMacheteUses: MAX_MACHETE_USES,
    hasRifle: false,
    rifleMag: 0,
    rifleMagSize: RIFLE_MAG_SIZE,
    rifleReserve: 0,
    maxRifleReserve: RIFLE_MAX_RESERVE,
    hasCrossbow: false,
    crossbowMag: 0,
    crossbowMagSize: CROSSBOW_MAG_SIZE,
    crossbowReserve: 0,
    maxCrossbowReserve: CROSSBOW_MAX_RESERVE,
    hasFlash: false,
    flashCharges: 0,
    maxFlashCharges: MAX_FLASH_CHARGES,
    enemyBlindTimer: 0,
    equippedWeapon: 'none',
    reloadTimer: 0,
    reloadDuration: 0,
    reloadingWeapon: null,
    attackCooldown: 0,
    meleeSwingTimer: 0,
    meleeSwingDir: 0,
    muzzleFlashTimer: 0,
    hasCodeNote: false,
    discoveredCode: null,
    hasCircuitsSolved: false,
    hasKeypadSolved: false,
    hasWiresSolved: false,
    hasSequenceSolved: false,
    hasFrequencySolved: false,
    hasSignalActivated: false,
    collectedPartIds: [],
    installedPartIds: [],
    requiredPartIds: [...map.requiredPartIds],
    stolenResources: 0,
    requiredResources: mapId === 'factoria' ? 4 : 0,
    inVent: false,
    activeVentId: null,
    drivingCarId: null,
    carKeyIds: [],
    hasTakenTabletEver: false,
    hasTablet: false,
    tabletBattery: 0,
    tabletBroken: false,
    tabletSurgeCount: 0,
    tabletChargingOutletId: null,
    tabletChargingSector: null,
    tabletChargingPos: null,
    tabletChargingFloor: 0,
    mapLightTime: 0,
    weakenedTimer: 0,
    giantHitCount: 0,
    cursedTimer: 0,
    hidingSpotId: null,
    hidingSpotLabel: null,
    visibility: 0.45,
    noiseLevel: 0,
    inHidingZone: false,
    currentShelterName: null,
    invulnTimer: 0,
    hitFlash: 0,
    walkCycle: 0,
    stepAccum: 0,
    squashX: 1,
    squashY: 1,
  };
}

function sanitizeMap(m: string): MapId {
  if (m === 'selva' || m === 'factoria' || m === 'vecindario') return m;
  return 'vecindario';
}

function sanitizeDifficulty(d: string): DifficultyLevel {
  if (d === 'normal' || d === 'dificil' || d === 'pesadilla') return d;
  return 'dificil';
}

function sanitizeName(name: string): string {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed.slice(0, 16) : 'Superviviente';
}

const SPAWN_OFFSETS: [number, number][] = [
  [0, 0],
  [32, 0],
  [-32, 0],
  [0, 32],
];

export class AuthoritativeRoom {
  public readonly code: string;
  public mapId: MapId;
  public difficulty: DifficultyLevel;
  public started = false;
  public seed = 0;
  public hostId = '';
  public order: ServerClient[] = [];

  private onEmpty: (code: string) => void;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private emptyCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  private map: WorldMap | null = null;
  private navGrid: NavGrid | null = null;
  private killers: Killer[] = [];
  private spawner: KillerSpawnerState | null = null;
  private superBoss: SuperBossState | null = null;
  private spells: ServerSpell[] = [];
  private projectiles: ServerProjectile[] = [];
  private noiseRipples: NoiseRipple[] = [];
  private survivedSeconds = 0;
  private factoryPowerOn = true;
  private nightmareFactoryPowerTimer = 0;
  private hasSignalActivated = false;
  private installedPartIds: string[] = [];
  private enemyBlindTimer = 0;
  private destelloFlareTimer = 0;
  private destelloOrigin = { x: 0, y: 0 };
  private mapLightTimer = 0;
  private snapshotTickCount = 0;
  // Delta snapshots: per-client set of killer ids whose static data was already sent
  private knownKillers = new Map<string, Set<string>>();
  private lastSupplyJson = '';
  private lastChaosJson = '';
  private lastHadSpells = false;
  private lastBarricadedDoorIds = new Set<string>();
  private pickupsDirty = true;
  private puzzlesDirty = true;
  private breakersDirty = true;
  private missionsDirty = true;
  private rng: () => number = createRng(1337);
  private matchTwist: MatchTwist | null = null;
  private chaosDirector: ChaosDirectorState | null = null;
  private supplyDrops: SupplyDrop[] = [];
  private lastRoomActivityAt = Date.now();

  constructor(code: string, mapId: string, difficulty: string, onEmpty: (code: string) => void) {
    this.code = code;
    this.mapId = sanitizeMap(mapId);
    this.difficulty = sanitizeDifficulty(difficulty);
    this.onEmpty = onEmpty;
  }

  public join(client: ServerClient, name: string, skinId: string): void {
    if (this.started) {
      this.send(client, 'error', { code: 'room_started', message: 'La partida ya comenzó' });
      return;
    }
    if (this.order.length >= 4) {
      this.send(client, 'error', { code: 'room_full', message: 'La sala está llena (máx. 4 jugadores)' });
      return;
    }
    if (this.emptyCleanupTimer !== null) {
      clearTimeout(this.emptyCleanupTimer);
      this.emptyCleanupTimer = null;
    }
    if (this.order.some((c) => c.id === client.id)) return;

    client.name = sanitizeName(name);
    client.skinId = (skinId || 'survivor').trim() || 'survivor';
    client.ready = this.order.length === 0;
    client.room = this;
    this.order.push(client);
    if (!this.hostId) {
      this.hostId = client.id;
    }
    this.broadcastRoomState();
  }

  public leave(client: ServerClient, reason: 'left' | 'inactivity' = 'left', explicit = true): void {
    const idx = this.order.findIndex((c) => c.id === client.id);
    if (idx === -1) return;

    const leftName = client.name;
    this.order.splice(idx, 1);
    client.room = null;
    client.player = null;
    client.sync = null;

    if (this.order.length === 0) {
      // If a mobile host's socket drops while switching apps in the lobby, keep the room alive for 120s
      if (!this.started && !explicit) {
        this.hostId = '';
        if (this.emptyCleanupTimer !== null) clearTimeout(this.emptyCleanupTimer);
        this.emptyCleanupTimer = setTimeout(() => {
          this.emptyCleanupTimer = null;
          if (this.order.length === 0) {
            this.stopLoop();
            this.onEmpty(this.code);
          }
        }, 120_000);
        return;
      }
      if (this.emptyCleanupTimer !== null) {
        clearTimeout(this.emptyCleanupTimer);
        this.emptyCleanupTimer = null;
      }
      this.stopLoop();
      this.onEmpty(this.code);
      return;
    }

    if (this.hostId === client.id) {
      this.hostId = this.order[0].id;
      this.order[0].ready = true;
    }

    this.broadcastRoomState();
    const leftMsg = JSON.stringify({
      type: 'player_left',
      fromId: client.id,
      payload: { name: leftName, reason },
    });
    for (const c of this.order) {
      this.sendRaw(c, leftMsg);
    }

    if (this.started && this.getAliveClients().length === 0) {
      const wipedMsg = JSON.stringify({
        type: 'team_wiped',
        payload: { cause: 'Equipo desconectado' },
      });
      for (const c of this.order) {
        this.sendRaw(c, wipedMsg);
      }
    }
  }

  public updateSettings(client: ServerClient, mapId?: string, difficulty?: string): void {
    if (client.id !== this.hostId || this.started) return;
    if (mapId) this.mapId = sanitizeMap(mapId);
    if (difficulty) this.difficulty = sanitizeDifficulty(difficulty);
    this.broadcastRoomState();
  }

  public setReady(client: ServerClient, ready: boolean): void {
    if (this.started) return;
    client.ready = Boolean(ready);
    this.broadcastRoomState();
  }

  public startGame(client: ServerClient): void {
    if (client.id !== this.hostId) {
      this.send(client, 'error', { code: 'not_host', message: 'Solo el anfitrión puede iniciar la partida' });
      return;
    }
    if (this.started) return;
    if (this.order.length < 2) {
      this.send(client, 'error', {
        code: 'min_players',
        message: 'Se necesitan mínimo 2 jugadores para empezar la partida',
      });
      return;
    }

    this.started = true;
    this.seed = Math.floor(Math.random() * 899999 + 100000);
    this.survivedSeconds = 0;
    this.factoryPowerOn = this.difficulty !== 'pesadilla';
    this.nightmareFactoryPowerTimer = 0;
    this.hasSignalActivated = false;
    this.installedPartIds = [];
    this.enemyBlindTimer = 0;
    this.destelloFlareTimer = 0;
    this.destelloOrigin = { x: 0, y: 0 };
    this.mapLightTimer = 0;
    this.snapshotTickCount = 0;
    this.lastBarricadedDoorIds.clear();
    this.knownKillers.clear();
    this.lastSupplyJson = '';
    this.lastChaosJson = '';
    this.lastHadSpells = false;
    this.pickupsDirty = true;
    this.puzzlesDirty = true;
    this.breakersDirty = true;
    this.missionsDirty = true;
    this.rng = createRng(this.seed ^ 0x51a7c3);
    this.matchTwist = rollMatchTwist(this.rng);
    this.chaosDirector = createChaosDirectorState(this.rng);
    this.supplyDrops = [];
    this.lastRoomActivityAt = Date.now();
    this.spells = [];
    this.projectiles = [];
    this.noiseRipples = [];

    const map = generateMap(this.mapId, this.seed);
    if (this.difficulty === 'pesadilla') {
      for (const b of map.breakers) {
        b.powered = false;
        b.outageTimer = 99999;
      }
    }
    this.map = map;
    this.navGrid = buildNavGrid(map, 80);
    this.killers = createInitialKillers(map, this.difficulty);
    this.spawner = createSpawnerState(this.mapId);
    this.superBoss = createSuperBossState(this.mapId);

    const coop = getCoopBalance(this.order.length);
    for (const k of this.killers) {
      k.maxHp = Math.round(k.maxHp * coop.killerHpMult);
      k.hp = k.maxHp;
      k.chaseSpeed = Math.round(k.chaseSpeed * coop.killerSpeedBonus);
    }
    this.superBoss.nextSpawnIn = Math.max(45, Math.round(this.superBoss.nextSpawnIn * coop.bossCountdownMult));

    const now = Date.now();
    for (let i = 0; i < this.order.length; i++) {
      const c = this.order[i];
      const [ox, oy] = SPAWN_OFFSETS[i % SPAWN_OFFSETS.length];
      const p = makeServerPlayer(map, this.mapId, ox, oy);
      c.player = p;
      c.lastActivityAt = now;
      c.lastActX = p.x;
      c.lastActY = p.y;
      c.lastActFacing = p.facing;
      c.inactivityWarned = false;
      c.dead = false;
      c.escaped = false;
      c.paused = false;
      c.swingTimer = 0;
      c.swingDuration = 0.22;
      c.swingDir = p.facing;
      c.muzzleFlashTimer = 0;
      c.sync = {
        id: c.id,
        name: c.name,
        skinId: c.skinId,
        x: p.x,
        y: p.y,
        facing: p.facing,
        floor: p.floor,
        hp: p.hp,
        maxHp: p.maxHp,
        flashlightOn: p.flashlightOn,
        sprinting: false,
        inVent: false,
        hiding: false,
        weapon: 'none',
        swinging: false,
        swingDir: p.facing,
        swingDuration: 0.22,
        muzzleFlash: false,
        paused: false,
        alive: true,
        walkCycle: 0,
      };
    }

    const players = this.snapshotLobbyPlayers();
    const payload = {
      code: this.code,
      seed: this.seed,
      mapId: this.mapId,
      difficulty: this.difficulty,
      hostId: this.hostId,
      playerCount: players.length,
      players,
    };
    const msg = JSON.stringify({ type: 'game_started', payload });
    for (const c of this.order) {
      this.sendRaw(c, msg);
    }

    this.startLoop();
  }

  public handlePlayerState(sender: ServerClient, state: RemotePlayerSync): void {
    if (!this.started) return;
    const prev = sender.sync;
    const moved = Math.hypot(state.x - sender.lastActX, state.y - sender.lastActY) > 3;
    const turned = Math.abs(state.facing - sender.lastActFacing) > 0.08;
    const changedAction =
      !prev ||
      prev.flashlightOn !== state.flashlightOn ||
      prev.sprinting !== state.sprinting ||
      prev.hiding !== state.hiding ||
      prev.inVent !== state.inVent ||
      prev.swinging !== state.swinging ||
      prev.weapon !== state.weapon;

    const wasPaused = sender.paused;
    const nowPaused = Boolean(state.paused);
    sender.paused = nowPaused;

    if ((!sender.dead && !nowPaused && (moved || turned || changedAction)) || wasPaused !== nowPaused) {
      sender.lastActivityAt = Date.now();
      sender.inactivityWarned = false;
      sender.lastActX = state.x;
      sender.lastActY = state.y;
      sender.lastActFacing = state.facing;
      if (!nowPaused) {
        this.lastRoomActivityAt = Date.now();
      }
    }

    const isAlive = !sender.dead && Boolean(state.alive);
    sender.sync = {
      ...state,
      id: sender.id,
      name: sender.name,
      alive: isAlive,
      paused: nowPaused,
      hp: isAlive ? state.hp : 0,
      swinging: isAlive && Boolean(state.swinging || sender.swingTimer > 0),
      swingDir: sender.swingTimer > 0 ? sender.swingDir : state.swingDir ?? state.facing,
      swingDuration: sender.swingDuration,
      muzzleFlash: isAlive && Boolean(state.muzzleFlash || sender.muzzleFlashTimer > 0),
    };
    if (sender.player) {
      const p = sender.player;
      p.x = state.x;
      p.y = state.y;
      p.facing = state.facing;
      p.floor = state.floor;
      p.flashlightOn = state.flashlightOn;
      p.sprinting = state.sprinting;
      p.inVent = state.inVent;
      p.hidingSpotId = state.hiding ? 'hiding' : null;
      p.equippedWeapon = state.weapon;
      p.noiseLevel = state.sprinting ? 0.85 : 0.25;
      p.visibility = state.hiding ? 0.04 : state.flashlightOn ? 0.9 : 0.45;
      if (sender.dead) {
        p.hp = 0;
      } else if (isAlive && p.hp <= 0) {
        p.hp = Math.max(1, Math.min(p.maxHp, state.hp || p.maxHp));
      }
    }

    const relayMsg = JSON.stringify({
      type: 'player_state',
      fromId: sender.id,
      payload: sender.sync,
    });
    for (const c of this.order) {
      if (c.id !== sender.id) {
        this.sendRaw(c, relayMsg);
      }
    }
  }

  public handleWorldEvent(sender: ServerClient, ev: WorldEventPayload): void {
    if (!this.started || !this.map) return;
    sender.lastActivityAt = Date.now();
    sender.inactivityWarned = false;
    this.lastRoomActivityAt = Date.now();

    if (ev.kind === 'pickup_taken' && ev.targetId) {
      const pk = this.map.pickups.find((p) => p.id === ev.targetId);
      if (!pk || pk.collected) return;
      pk.collected = true;
      // Strict coop rule: once picked up by a teammate, items NEVER reappear out of nowhere
      pk.respawnTimer = 0;
      this.pickupsDirty = true;
    } else if (ev.kind === 'supply_drop_taken' && ev.targetId) {
      const drop = this.supplyDrops.find((d) => d.id === ev.targetId);
      if (!drop || drop.collected) return;
      drop.collected = true;
    } else if (ev.kind === 'door_barricade' && ev.targetId) {
      const d = this.map.doorways.find((dr) => dr.id === ev.targetId);
      if (d) {
        const hp = Math.max(0, Math.round(ev.amount ?? 0));
        d.barricadeHp = hp;
        d.barricadeLevel = hp > 110 ? 2 : hp > 0 ? 1 : 0;
        d.maxBarricadeHp = d.barricadeLevel === 2 ? 175 : 110;
      }
    } else if (ev.kind === 'breaker_toggle' && ev.targetId) {
      const br = this.map.breakers.find((b) => b.id === ev.targetId);
      if (br) {
        br.powered = Boolean(ev.amount);
        br.outageTimer = br.powered
          ? this.difficulty === 'pesadilla'
            ? 14
            : 0
          : this.difficulty === 'pesadilla'
            ? 99999
            : 65;
        br.sabotagedByKiller = false;
        this.breakersDirty = true;
        if (br.powered && this.difficulty === 'pesadilla') {
          triggerFinalMissionGlobalAlert(this.killers, { x: br.x, y: br.y }, 0);
          if (this.noiseRipples.length > 28) this.noiseRipples.shift();
          this.noiseRipples.push({
            floor: 0,
            x: br.x,
            y: br.y,
            radius: 12,
            maxRadius: 2600,
            alpha: 0.95,
            source: 'escape_alarm',
            intensity: 1.5,
          });
        }
      }
    } else if (ev.kind === 'killer_hit' && ev.targetId) {
      const idx = this.killers.findIndex((k) => k.id === ev.targetId);
      if (idx >= 0) {
        const k = this.killers[idx];
        const res = applyDamageToKiller(k, Math.max(1, ev.amount ?? 35), 0, 0, 0.7);
        if (res.killed) {
          this.killers.splice(idx, 1);
          if (this.spawner) scheduleKillerRespawn(this.spawner);
        }
      }
    } else if (ev.kind === 'killer_killed' && ev.targetId) {
      const idx = this.killers.findIndex((k) => k.id === ev.targetId);
      if (idx >= 0) {
        this.killers.splice(idx, 1);
        if (this.spawner) scheduleKillerRespawn(this.spawner);
      }
    } else if (ev.kind === 'puzzle_solved' && ev.targetId) {
      const pz = this.map.puzzles.find((p) => p.id === ev.targetId);
      if (pz) {
        pz.solved = true;
        this.puzzlesDirty = true;
      }
    } else if (ev.kind === 'resource_stash_taken' && ev.targetId) {
      const st = this.map.stations.find((s) => s.id === ev.targetId);
      if (!st || st.collected) return;
      st.collected = true;
      this.missionsDirty = true;
    } else if (ev.kind === 'evac_signal_activated') {
      if (this.hasSignalActivated) return;
      this.hasSignalActivated = true;
      this.missionsDirty = true;
    } else if (ev.kind === 'power_plant_restarted') {
      this.factoryPowerOn = Boolean(ev.amount);
      for (const b of this.map.breakers) {
        b.powered = this.factoryPowerOn;
        b.outageTimer = this.factoryPowerOn ? 0 : 99999;
        b.sabotagedByKiller = false;
      }
      if (this.factoryPowerOn && this.difficulty === 'pesadilla') {
        this.nightmareFactoryPowerTimer = 14;
        const px = sender.player?.x ?? this.map.playerSpawn.x;
        const py = sender.player?.y ?? this.map.playerSpawn.y;
        triggerFinalMissionGlobalAlert(this.killers, { x: px, y: py }, 0);
        if (this.noiseRipples.length > 28) this.noiseRipples.shift();
        this.noiseRipples.push({
          floor: 0,
          x: px,
          y: py,
          radius: 12,
          maxRadius: 2600,
          alpha: 0.95,
          source: 'escape_alarm',
          intensity: 1.5,
        });
      }
      this.breakersDirty = true;
      this.missionsDirty = true;
    } else if (ev.kind === 'escape_part_installed') {
      for (const pk of this.map.pickups) {
        if (pk.kind === 'escape_part' && pk.collected) {
          const pid = pk.partId ?? pk.id;
          if (!this.installedPartIds.includes(pid)) {
            this.installedPartIds.push(pid);
          }
        }
      }
      this.missionsDirty = true;
    } else if (ev.kind === 'locker_searched' && ev.targetId) {
      const lk = this.map.lockers.find((l) => l.id === ev.targetId);
      if (!lk || lk.searched) return;
      lk.searched = true;
      this.missionsDirty = true;
    } else if (ev.kind === 'team_escaped') {
      sender.escaped = true;
      if (sender.sync) sender.sync.alive = false;
    } else if (ev.kind === 'destello_used') {
      this.enemyBlindTimer = 10;
      this.destelloFlareTimer = 1.65;
      this.destelloOrigin = {
        x: ev.x ?? sender.player?.x ?? 0,
        y: ev.y ?? sender.player?.y ?? 0,
      };
      for (const c of this.order) {
        if (c.player) c.player.enemyBlindTimer = 10;
      }
      if (ev.x !== undefined && ev.y !== undefined) {
        if (this.noiseRipples.length > 28) this.noiseRipples.shift();
        this.noiseRipples.push({
          floor: ev.floor ?? 0,
          x: ev.x,
          y: ev.y,
          radius: 12,
          maxRadius: 950,
          alpha: 0.9,
          source: 'gunshot',
          intensity: 1.5,
        });
      }
    } else if (ev.kind === 'melee_swing') {
      const dur = ev.weapon === 'machete' ? 0.18 : 0.22;
      sender.swingTimer = dur;
      sender.swingDuration = dur;
      sender.swingDir = ev.facing ?? sender.player?.facing ?? 0;
      if (sender.sync) {
        sender.sync.swinging = true;
        sender.sync.swingDir = sender.swingDir;
        sender.sync.swingDuration = dur;
        const syncMsg = JSON.stringify({
          type: 'player_state',
          fromId: sender.id,
          payload: sender.sync,
        });
        for (const c of this.order) {
          if (c.id !== sender.id) this.sendRaw(c, syncMsg);
        }
      }
    } else if (ev.kind === 'weapon_fire') {
      sender.muzzleFlashTimer = 0.16;
      if (sender.sync) {
        sender.sync.muzzleFlash = true;
        const syncMsg = JSON.stringify({
          type: 'player_state',
          fromId: sender.id,
          payload: sender.sync,
        });
        for (const c of this.order) {
          if (c.id !== sender.id) this.sendRaw(c, syncMsg);
        }
      }
      const fx = ev.x ?? sender.player?.x ?? 0;
      const fy = ev.y ?? sender.player?.y ?? 0;
      const fl: 0 | 1 = ev.floor ?? sender.player?.floor ?? 0;
      const ang = ev.facing ?? sender.player?.facing ?? 0;
      const wpn = ev.weapon ?? 'pistol';
      if (wpn === 'shotgun') {
        for (const off of [-0.16, -0.08, 0, 0.08, 0.16]) {
          const a = ang + off;
          this.projectiles.push({
            ownerId: sender.id,
            floor: fl,
            x: fx,
            y: fy,
            prevX: fx,
            prevY: fy,
            vx: Math.cos(a) * 1100,
            vy: Math.sin(a) * 1100,
            life: 0.45,
            damage: 34,
          });
        }
      } else if (wpn === 'crossbow') {
        this.projectiles.push({
          ownerId: sender.id,
          floor: fl,
          x: fx,
          y: fy,
          prevX: fx,
          prevY: fy,
          vx: Math.cos(ang) * 1320,
          vy: Math.sin(ang) * 1320,
          life: 0.85,
          damage: 98,
          isBolt: true,
        });
      } else {
        const spd = wpn === 'rifle' ? 1480 : 1240;
        this.projectiles.push({
          ownerId: sender.id,
          floor: fl,
          x: fx,
          y: fy,
          prevX: fx,
          prevY: fy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: wpn === 'rifle' ? 0.78 : 0.68,
          damage: wpn === 'rifle' ? 48 : 64,
        });
      }
      if (wpn !== 'crossbow' && ev.x !== undefined && ev.y !== undefined) {
        if (this.noiseRipples.length > 28) this.noiseRipples.shift();
        this.noiseRipples.push({
          floor: fl,
          x: fx,
          y: fy,
          radius: 12,
          maxRadius: 780,
          alpha: 0.9,
          source: 'gunshot',
          intensity: 1.35,
        });
      }
    } else if (ev.kind === 'item_used' && ev.itemKind === 'map_light') {
      this.mapLightTimer = Math.max(this.mapLightTimer, 25);
    } else if (ev.kind === 'player_died') {
      this.handleClientDied(sender, ev.cause ?? 'Eliminado');
    }

    const relayMsg = JSON.stringify({
      type: 'world_event',
      fromId: sender.id,
      payload: ev,
    });
    for (const c of this.order) {
      if (c.id !== sender.id) {
        this.sendRaw(c, relayMsg);
      }
    }

    if (
      ev.kind === 'door_barricade' ||
      ev.kind === 'breaker_toggle' ||
      ev.kind === 'pickup_taken' ||
      ev.kind === 'supply_drop_taken' ||
      ev.kind === 'destello_used' ||
      ev.kind === 'item_used' ||
      ev.kind === 'weapon_fire' ||
      ev.kind === 'puzzle_solved' ||
      ev.kind === 'resource_stash_taken' ||
      ev.kind === 'evac_signal_activated' ||
      ev.kind === 'power_plant_restarted' ||
      ev.kind === 'escape_part_installed' ||
      ev.kind === 'locker_searched' ||
      ev.kind === 'team_escaped'
    ) {
      this.broadcastSnapshot();
    }
  }

  private startLoop(): void {
    this.stopLoop();
    this.tickTimer = setInterval(() => this.tick(0.05), 50);
  }

  private stopLoop(): void {
    if (this.tickTimer !== null) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  private getAliveClients(): ServerClient[] {
    return this.order.filter(
      (c) => !c.dead && !c.escaped && c.player && c.player.hp > 0 && (c.sync ? c.sync.alive : true)
    );
  }

  private findClosestClient(x: number, y: number, alive: ServerClient[]): ServerClient | null {
    if (alive.length === 0) return null;
    let best: ServerClient | null = null;
    let bestD = Infinity;
    for (const c of alive) {
      const p = c.player;
      if (!p) continue;
      const hiddenBonus = isPlayerSafelyHidden(p) ? 2000 : 0;
      const d = dist(x, y, p.x, p.y) + hiddenBonus;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private tick(dt: number): void {
    if (!this.started || !this.map || !this.navGrid || !this.spawner || !this.superBoss) return;

    this.survivedSeconds += dt;
    const cycle = computeCycleState(this.survivedSeconds);

    // Tick player timers & synchronized Destello/Bengala FX (no random item respawns in coop)
    if (this.enemyBlindTimer > 0) {
      this.enemyBlindTimer = Math.max(0, this.enemyBlindTimer - dt);
    }
    if (this.destelloFlareTimer > 0) {
      this.destelloFlareTimer = Math.max(0, this.destelloFlareTimer - dt);
    }
    if (this.mapLightTimer > 0) {
      this.mapLightTimer = Math.max(0, this.mapLightTimer - dt);
    }
    for (const c of this.order) {
      if (c.swingTimer > 0) c.swingTimer = Math.max(0, c.swingTimer - dt);
      if (c.muzzleFlashTimer > 0) c.muzzleFlashTimer = Math.max(0, c.muzzleFlashTimer - dt);
      if (c.sync) {
        c.sync.swinging = c.swingTimer > 0;
        c.sync.muzzleFlash = c.muzzleFlashTimer > 0;
      }
    }
    let alive = this.getAliveClients();
    for (const c of alive) {
      const p = c.player!;
      p.enemyBlindTimer = this.enemyBlindTimer;
      if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
      if (p.weakenedTimer > 0) p.weakenedTimer = Math.max(0, p.weakenedTimer - dt);
      if (p.cursedTimer > 0) p.cursedTimer = Math.max(0, p.cursedTimer - dt);
    }

    // Destroy entire room after >30 minutes (1,800,000 ms) of prolonged room-wide inactivity
    if (this.snapshotTickCount % 20 === 0 && Date.now() - this.lastRoomActivityAt >= 1_800_000) {
      const closedMsg = JSON.stringify({
        type: 'kicked',
        payload: {
          reason: 'room_inactivity',
          message: 'La sala fue destruida por inactividad prolongada (más de 30 minutos).',
        },
      });
      for (const c of this.order) {
        this.sendRaw(c, closedMsg);
        try {
          c.ws.close(4002, 'room_inactivity');
        } catch {
          // Ignore
        }
        c.room = null;
        c.player = null;
        c.sync = null;
      }
      this.order = [];
      this.stopLoop();
      this.onEmpty(this.code);
      return;
    }

    // Strict 3-minute AFK / inactivity enforcement ONLY for active non-paused alive players (spectators & paused are exempt!)
    if (this.snapshotTickCount % 20 === 0 && alive.length > 0) {
      const now = Date.now();
      let kickedAny = false;
      for (const c of [...alive]) {
        if (c.dead || c.paused || !c.player || c.player.hp <= 0 || !c.sync?.alive) continue;
        const idleMs = now - c.lastActivityAt;
        if (idleMs >= 180_000) {
          this.send(c, 'kicked', {
            reason: 'inactivity',
            message: 'Fuiste expulsado de la partida por inactividad (3 minutos).',
          });
          this.leave(c, 'inactivity');
          try {
            c.ws.close(4001, 'inactivity');
          } catch {
            // Ignore
          }
          kickedAny = true;
        } else if (idleMs >= 150_000 && !c.inactivityWarned) {
          c.inactivityWarned = true;
          this.send(c, 'inactivity_warning', {
            secondsLeft: 30,
            message: 'Inactividad: serás expulsado en 30s si no te mueves',
          });
        }
      }
      if (kickedAny) {
        alive = this.getAliveClients();
      }
    }

    for (const b of this.map.breakers) {
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      if (this.mapId !== 'factoria') {
        if (this.difficulty === 'pesadilla') {
          if (b.powered) {
            b.outageTimer -= dt;
            if (b.outageTimer <= 0) {
              b.powered = false;
              b.outageTimer = 99999;
              this.breakersDirty = true;
            }
          }
        } else if (!b.powered) {
          b.outageTimer -= dt;
          if (b.outageTimer <= 0) {
            b.powered = true;
            b.sabotagedByKiller = false;
            this.breakersDirty = true;
          }
        }
      }
    }

    if (this.mapId === 'factoria' && this.difficulty === 'pesadilla' && this.factoryPowerOn) {
      this.nightmareFactoryPowerTimer -= dt;
      if (this.nightmareFactoryPowerTimer <= 0) {
        this.factoryPowerOn = false;
        for (const b of this.map.breakers) {
          b.powered = false;
          b.outageTimer = 99999;
        }
        this.breakersDirty = true;
        this.missionsDirty = true;
      }
    }

    const sectorPower: Record<SectorId, boolean> = { NW: true, NE: true, SW: true, SE: true };
    if (this.mapId === 'factoria') {
      sectorPower.NW = this.factoryPowerOn;
      sectorPower.NE = this.factoryPowerOn;
      sectorPower.SW = this.factoryPowerOn;
      sectorPower.SE = this.factoryPowerOn;
    } else {
      for (const b of this.map.breakers) {
        sectorPower[b.sector] = b.powered;
      }
    }

    // Step noise ripples decay
    for (let i = this.noiseRipples.length - 1; i >= 0; i--) {
      const r = this.noiseRipples[i];
      r.radius += 260 * dt;
      r.alpha -= dt * 1.1;
      if (r.alpha <= 0 || r.radius >= r.maxRadius) {
        this.noiseRipples.splice(i, 1);
      }
    }

    // Group killers by their closest alive player so EVERY player is hunted equally!
    if (alive.length > 0) {
      if (this.chaosDirector) {
        stepChaosDirector(
          this.chaosDirector,
          this.map,
          alive[0].player!,
          this.killers,
          this.supplyDrops,
          this.rng,
          dt,
          this.survivedSeconds,
          {
            onEventStart: () => {
              this.broadcastSnapshot();
            },
            onEventEnd: () => {
              this.broadcastSnapshot();
            },
            onSupplyDropSpawned: (drop) => {
              if (this.noiseRipples.length > 28) this.noiseRipples.shift();
              this.noiseRipples.push({
                floor: 0,
                x: drop.x,
                y: drop.y,
                radius: 12,
                maxRadius: 1400,
                alpha: 0.9,
                source: 'escape_alarm',
                intensity: 1.4,
              });
            },
            onDecoySiren: (sx, sy) => {
              if (this.noiseRipples.length > 28) this.noiseRipples.shift();
              this.noiseRipples.push({
                floor: 0,
                x: sx,
                y: sy,
                radius: 12,
                maxRadius: 2000,
                alpha: 0.95,
                source: 'siren',
                intensity: 1.5,
              });
            },
          }
        );
      }

      const activeChaosId = this.chaosDirector?.activeEvent?.id ?? null;
      const dynamicVisionMult =
        cycle.killerVisionMult *
        (this.matchTwist?.killerVisionMult ?? 1) *
        (activeChaosId === 'fog_bank' ? 0.65 : activeChaosId === 'light_surge' ? 1.08 : 1);
      const dynamicSpeedMult =
        cycle.killerSpeedMult *
        (this.matchTwist?.killerSpeedMult ?? 1) *
        (activeChaosId === 'blood_frenzy' ? 1.16 : 1);

      const groups = new Map<string, { target: ServerClient; killers: Killer[] }>();
      for (const k of this.killers) {
        const target = this.findClosestClient(k.x, k.y, alive) ?? alive[0];
        let g = groups.get(target.id);
        if (!g) {
          g = { target, killers: [] };
          groups.set(target.id, g);
        }
        g.killers.push(k);
      }

      for (const { target, killers } of groups.values()) {
        const p = target.player!;
        updateKillers({
          map: this.map,
          navGrid: this.navGrid,
          player: p,
          killers,
          noiseRipples: this.noiseRipples,
          sectorPower,
          speedMult: dynamicSpeedMult,
          visionMult: dynamicVisionMult,
          difficulty: this.difficulty,
          dt,
          onEmitNoise: (x, y, floor, maxRadius, source) => {
            if (this.noiseRipples.length > 28) this.noiseRipples.shift();
            this.noiseRipples.push({
              floor,
              x,
              y,
              radius: 12,
              maxRadius,
              alpha: 0.9,
              source,
              intensity: Math.min(1.5, maxRadius / 500),
            });
          },
          onDoorSmash: () => {},
          onBreakerSabotage: (br) => {
            this.breakersDirty = true;
            if (this.mapId === 'factoria') {
              this.factoryPowerOn = false;
              this.missionsDirty = true;
              for (const b of this.map!.breakers) {
                b.powered = false;
                b.outageTimer = 9999;
              }
            } else {
              br.powered = false;
              br.outageTimer = 65;
            }
          },
          onKillerAlert: () => {},
          onCastSpell: (caster, angle) => {
            const isRitual = caster.archetype === 'sectario_ritual';
            const color =
              caster.archetype === 'sectario_fuego'
                ? '#f97316'
                : caster.archetype === 'sectario_sombra'
                  ? '#c084fc'
                  : '#22c55e';
            this.spells.push({
              active: true,
              floor: caster.floor,
              x: caster.x + Math.cos(angle) * (caster.radius + 8),
              y: caster.y + Math.sin(angle) * (caster.radius + 8),
              vx: Math.cos(angle) * 375,
              vy: Math.sin(angle) * 375,
              radius: 7.5,
              life: 2.0,
              damage: isRitual ? 20 : 16,
              appliesCurse: isRitual,
              color,
              casterName: caster.name,
            });
          },
          onPlayerHit: (killer, damage, knockX, knockY) => {
            if (p.invulnTimer > 0 || isPlayerSafelyHidden(p)) return;
            const dmgMult = this.difficulty === 'pesadilla' ? 1.28 : this.difficulty === 'dificil' ? 1.12 : 1.0;
            const scaled = Math.round(damage * dmgMult);
            p.hp = Math.max(0, p.hp - scaled);
            p.invulnTimer = 0.85;
            if (target.sync) target.sync.hp = p.hp;
            this.sendDamage(target, {
              damage: scaled,
              cause: killer.name,
              kind: 'killer',
              killed: p.hp <= 0,
              knockX,
              knockY,
            });
            if (p.hp <= 0) {
              this.handleClientDied(target, killer.name);
            }
          },
        });
      }

      // Super-boss targets the closest alive player dynamically (El Chamán / El Gigante / La Camioneta)!
      const bossTarget = this.findClosestClient(this.superBoss.x, this.superBoss.y, alive) ?? alive[0];
      const bp = bossTarget.player!;
      updateSuperBoss(
        this.superBoss,
        bp,
        this.map,
        this.difficulty,
        dt,
        {
          onWarning: () => {},
          onSpawn: () => {},
          onDespawn: () => {},
          onGiantStomp: (tremor, boss) => {
            const stompMsg = JSON.stringify({
              type: 'world_event',
              fromId: 'server',
              payload: {
                kind: 'boss_stomp',
                x: Math.round(boss.x),
                y: Math.round(boss.y),
                amount: Math.round(tremor * 100) / 100,
              },
            });
            for (const c of this.order) {
              this.sendRaw(c, stompMsg);
            }
          },
          onGiantHitPlayer: (boss, killed, hitNumber) => {
            if (isPlayerSafelyHidden(bp)) return;
            bp.invulnTimer = 1.1;
            const ang = Math.atan2(bp.y - boss.y, bp.x - boss.x);
            if (bossTarget.sync) bossTarget.sync.hp = bp.hp;
            this.sendDamage(bossTarget, {
              damage: killed ? 100 : 58,
              cause: boss.name,
              kind: 'boss',
              killed,
              knockX: Math.cos(ang) * 420,
              knockY: Math.sin(ang) * 420,
              weakened: !killed,
              hitNumber,
            });
            if (killed || bp.hp <= 0) {
              this.handleClientDied(bossTarget, boss.name);
            }
          },
          onShamanCastCurse: (boss, angle) => {
            this.spells.push({
              active: true,
              floor: boss.floor,
              x: boss.x + Math.cos(angle) * (boss.radius + 10),
              y: boss.y + Math.sin(angle) * (boss.radius + 10),
              vx: Math.cos(angle) * 430,
              vy: Math.sin(angle) * 430,
              radius: 10,
              life: 2.3,
              damage: 24,
              appliesCurse: true,
              color: '#a855f7',
              casterName: boss.name,
            });
          },
          onWallBreach: (boss, wall, bx, by) => {
            if (carveWallBreach(this.map!.walls, wall.id, bx, by, 80) && this.navGrid) {
              unblockNavGridAt(this.navGrid, bx, by, 92);
            }
            const breachMsg = JSON.stringify({
              type: 'world_event',
              fromId: 'server',
              payload: {
                kind: 'wall_breach',
                targetId: wall.id,
                x: Math.round(bx),
                y: Math.round(by),
                floor: boss.floor,
              },
            });
            for (const c of this.order) {
              this.sendRaw(c, breachMsg);
            }
          },
        },
        dynamicVisionMult
      );

      stepKillerSpawner(this.killers, this.spawner, this.map, alive[0].player!, this.difficulty, dt);
    }

    // Authoritative Shaman & Cultist spells checked against ALL alive players
    for (let i = this.spells.length - 1; i >= 0; i--) {
      const sp = this.spells[i];
      const prevX = sp.x;
      const prevY = sp.y;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;

      if (sp.life <= 0 || sp.x < 0 || sp.x > this.map.width || sp.y < 0 || sp.y > this.map.height) {
        this.spells.splice(i, 1);
        continue;
      }

      let blocked = false;
      for (const w of this.map.walls) {
        if (w.floor !== sp.floor) continue;
        if (segmentIntersectsRect(prevX, prevY, sp.x, sp.y, w) !== null) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const d of this.map.doorways) {
          if (d.floor !== sp.floor || d.barricadeHp <= 0) continue;
          if (segmentIntersectsRect(prevX, prevY, sp.x, sp.y, d) !== null) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        this.spells.splice(i, 1);
        continue;
      }

      for (const c of alive) {
        const p = c.player!;
        if (
          sp.floor === p.floor &&
          !isPlayerSafelyHidden(p) &&
          !(this.mapId === 'factoria' && p.inVent) &&
          p.invulnTimer <= 0 &&
          segmentHitsCircle(prevX, prevY, sp.x, sp.y, p.x, p.y, p.radius + sp.radius)
        ) {
          p.invulnTimer = 0.7;
          const res = sp.appliesCurse
            ? applyShamanCurseToPlayer(p, sp.damage)
            : { killed: (p.hp = Math.max(0, p.hp - sp.damage)) <= 0 };
          if (c.sync) c.sync.hp = p.hp;
          this.sendDamage(c, {
            damage: sp.damage,
            cause: sp.casterName,
            kind: 'curse',
            killed: res.killed,
            cursed: sp.appliesCurse,
          });
          if (res.killed || p.hp <= 0) {
            this.handleClientDied(c, sp.casterName);
          }
          this.spells.splice(i, 1);
          break;
        }
      }
    }

    // Authoritative player projectiles simulated on server (bullets / crossbow bolts)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || b.x < 0 || b.x > this.map.width || b.y < 0 || b.y > this.map.height) {
        this.projectiles.splice(i, 1);
        continue;
      }

      let blocked = false;
      for (const w of this.map.walls) {
        if (w.floor !== b.floor) continue;
        if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, w) !== null) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const d of this.map.doorways) {
          if (d.floor !== b.floor || d.barricadeHp <= 0) continue;
          if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, d) !== null) {
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        this.projectiles.splice(i, 1);
        continue;
      }

      let hit = false;
      for (let ki = this.killers.length - 1; ki >= 0; ki--) {
        const k = this.killers[ki];
        if (k.floor !== b.floor || k.inVent || k.state === 'downed') continue;
        if (segmentHitsCircle(b.prevX, b.prevY, b.x, b.y, k.x, k.y, k.radius + 5)) {
          const ang = Math.atan2(b.vy, b.vx);
          const res = applyDamageToKiller(k, b.damage, Math.cos(ang) * 240, Math.sin(ang) * 240, 0.5);
          if (res.killed) {
            this.killers.splice(ki, 1);
            if (this.spawner) scheduleKillerRespawn(this.spawner);
          }
          hit = true;
          break;
        }
      }
      if (hit) {
        this.projectiles.splice(i, 1);
      }
    }

    this.snapshotTickCount++;
    // 20 Hz snapshots (payloads are delta-compressed, so this is cheaper than the old 10 Hz full dumps)
    this.broadcastSnapshot();
  }

  private broadcastSnapshot(): void {
    if (!this.map || !this.superBoss) return;
    const snapIndex = this.snapshotTickCount;
    const sendAllDoors = snapIndex % 40 === 0;
    const fullMetaSync = snapIndex % 80 === 0;
    const nextBarricaded = new Set<string>();
    const doorways: WorldSnapshotPayload['doorways'] = [];
    for (const d of this.map.doorways) {
      if (d.barricadeHp > 0) nextBarricaded.add(d.id);
      if (sendAllDoors || d.barricadeHp > 0 || this.lastBarricadedDoorIds.has(d.id)) {
        doorways.push({
          id: d.id,
          barricadeHp: Math.round(d.barricadeHp),
          maxBarricadeHp: d.maxBarricadeHp,
          barricadeLevel: (d.barricadeLevel === 2 ? 2 : d.barricadeLevel === 1 ? 1 : 0) as 0 | 1 | 2,
        });
      }
    }
    this.lastBarricadedDoorIds = nextBarricaded;

    const allKillers = this.killers.map((k) => ({
      id: k.id,
      x: Math.round(k.x),
      y: Math.round(k.y),
      vx: Math.round(k.vx),
      vy: Math.round(k.vy),
      facing: Math.round(k.facing * 100) / 100,
      floor: k.floor,
      hp: Math.round(k.hp),
      maxHp: k.maxHp,
      state: k.state,
      inVent: k.inVent,
      category: k.category,
      archetype: k.archetype,
      name: k.name,
      radius: k.radius,
    }));

    const superBoss = {
      active: this.superBoss.active,
      warningActive: this.superBoss.warningActive,
      x: Math.round(this.superBoss.x),
      y: Math.round(this.superBoss.y),
      vx: Math.round(this.superBoss.vx),
      vy: Math.round(this.superBoss.vy),
      facing: Math.round(this.superBoss.facing * 100) / 100,
      floor: this.superBoss.floor,
      countdown: Math.round(this.superBoss.nextSpawnIn),
    };

    const spells = this.spells.map((s) => ({
      x: Math.round(s.x),
      y: Math.round(s.y),
      vx: Math.round(s.vx),
      vy: Math.round(s.vy),
      floor: s.floor,
      radius: s.radius,
      color: s.color,
      casterName: s.casterName,
      appliesCurse: s.appliesCurse,
    }));

    const allProjectiles = this.projectiles.map((b) => ({
      ownerId: b.ownerId,
      x: Math.round(b.x),
      y: Math.round(b.y),
      prevX: Math.round(b.prevX),
      prevY: Math.round(b.prevY),
      vx: Math.round(b.vx),
      vy: Math.round(b.vy),
      floor: b.floor,
      isBolt: b.isBolt,
    }));

    const fx = {
      enemyBlindTimer: Math.round(this.enemyBlindTimer * 10) / 10,
      destelloFlareTimer: Math.round(this.destelloFlareTimer * 100) / 100,
      destelloX: Math.round(this.destelloOrigin.x),
      destelloY: Math.round(this.destelloOrigin.y),
      mapLightTimer: Math.round(this.mapLightTimer * 10) / 10,
    };

    const breakers =
      this.breakersDirty || fullMetaSync
        ? this.map.breakers.map((b) => ({ id: b.id, powered: b.powered }))
        : undefined;
    const collectedPickupIds =
      this.pickupsDirty || fullMetaSync
        ? this.map.pickups.filter((pk) => pk.collected).map((pk) => pk.id)
        : undefined;
    const solvedPuzzleIds =
      this.puzzlesDirty || fullMetaSync
        ? this.map.puzzles.filter((pz) => pz.solved).map((pz) => pz.id)
        : undefined;
    const collectedStationIds =
      this.missionsDirty || fullMetaSync
        ? this.map.stations.filter((st) => st.collected).map((st) => st.id)
        : undefined;
    const searchedLockerIds =
      this.missionsDirty || fullMetaSync
        ? this.map.lockers.filter((lk) => lk.searched).map((lk) => lk.id)
        : undefined;
    const installedPartIds =
      this.missionsDirty || fullMetaSync ? [...this.installedPartIds] : undefined;
    const hasSignalActivated =
      this.missionsDirty || fullMetaSync ? this.hasSignalActivated : undefined;
    const factoryPowerOn =
      this.missionsDirty || fullMetaSync ? this.factoryPowerOn : undefined;

    this.breakersDirty = false;
    this.pickupsDirty = false;
    this.puzzlesDirty = false;
    this.missionsDirty = false;

    const hasSpells = spells.length > 0;
    const spellsField = hasSpells || this.lastHadSpells ? spells : undefined;
    this.lastHadSpells = hasSpells;

    const supplyDrops = this.supplyDrops.filter((d) => !d.collected);
    const supplyJson = JSON.stringify(supplyDrops);
    const supplyField = fullMetaSync || supplyJson !== this.lastSupplyJson ? supplyDrops : undefined;
    this.lastSupplyJson = supplyJson;

    const chaosEv = this.chaosDirector?.activeEvent ? { ...this.chaosDirector.activeEvent } : null;
    const chaosJson = JSON.stringify(chaosEv);
    const chaosField = fullMetaSync || chaosJson !== this.lastChaosJson ? chaosEv : undefined;
    this.lastChaosJson = chaosJson;

    const fxActive =
      fx.enemyBlindTimer > 0 || fx.destelloFlareTimer > 0 || fx.mapLightTimer > 0;

    const firstAlive = this.getAliveClients()[0]?.player ?? null;
    const AOI_RADIUS_SQ = 2400 * 2400;

    for (const c of this.order) {
      const focus = !c.dead && c.player ? c.player : firstAlive;
      const focusKillers = focus
        ? allKillers.filter((k) => {
            const dx = k.x - focus.x;
            const dy = k.y - focus.y;
            return dx * dx + dy * dy <= AOI_RADIUS_SQ;
          })
        : allKillers;
      let known = this.knownKillers.get(c.id);
      if (!known) {
        known = new Set<string>();
        this.knownKillers.set(c.id, known);
      }
      const nextKnown = new Set<string>();
      const killers = focusKillers.map((k) => {
        nextKnown.add(k.id);
        if (!fullMetaSync && known!.has(k.id)) {
          // Slim delta: only fast-changing fields
          return {
            id: k.id,
            x: k.x,
            y: k.y,
            vx: k.vx,
            vy: k.vy,
            facing: k.facing,
            floor: k.floor,
            hp: k.hp,
            state: k.state,
            inVent: k.inVent,
          };
        }
        return k;
      });
      this.knownKillers.set(c.id, nextKnown);
      const projectiles = focus
        ? allProjectiles.filter((b) => {
            const dx = b.x - focus.x;
            const dy = b.y - focus.y;
            return dx * dx + dy * dy <= AOI_RADIUS_SQ;
          })
        : allProjectiles;

      const payload: WorldSnapshotPayload = {
        survivedSeconds: Math.round(this.survivedSeconds * 10) / 10,
        totalKillersCount: allKillers.length,
        killers,
        superBoss,
        ...(spellsField ? { spells: spellsField } : {}),
        projectiles,
        ...(fxActive || fullMetaSync ? { fx } : {}),
        ...(fullMetaSync ? { matchTwistId: this.matchTwist?.id } : {}),
        ...(chaosField !== undefined ? { activeChaosEvent: chaosField } : {}),
        ...(supplyField ? { supplyDrops: supplyField } : {}),
        doorways,
        ...(breakers ? { breakers } : {}),
        ...(collectedPickupIds ? { collectedPickupIds } : {}),
        ...(solvedPuzzleIds ? { solvedPuzzleIds } : {}),
        ...(collectedStationIds ? { collectedStationIds } : {}),
        ...(searchedLockerIds ? { searchedLockerIds } : {}),
        ...(installedPartIds ? { installedPartIds } : {}),
        ...(hasSignalActivated !== undefined ? { hasSignalActivated } : {}),
        ...(factoryPowerOn !== undefined ? { factoryPowerOn } : {}),
      };

      this.sendRaw(
        c,
        JSON.stringify({
          type: 'world_snapshot',
          fromId: 'server',
          payload,
        })
      );
    }
  }

  private handleClientDied(victim: ServerClient, cause: string): void {
    if (victim.dead || !victim.player || victim.sync?.alive === false) return;
    victim.dead = true;
    victim.player.hp = 0;
    if (victim.sync) {
      victim.sync.hp = 0;
      victim.sync.alive = false;
    }
    const aliveRemaining = this.getAliveClients().length;
    const diedMsg = JSON.stringify({
      type: 'player_died',
      fromId: victim.id,
      payload: {
        id: victim.id,
        name: victim.name,
        cause,
        aliveRemaining,
      },
    });
    for (const c of this.order) {
      this.sendRaw(c, diedMsg);
    }

    if (aliveRemaining === 0) {
      const wipedMsg = JSON.stringify({
        type: 'team_wiped',
        payload: { cause },
      });
      for (const c of this.order) {
        this.sendRaw(c, wipedMsg);
      }
    }
  }

  private sendDamage(target: ServerClient, payload: PlayerDamagedPayload): void {
    this.send(target, 'player_damaged', payload);
  }

  private snapshotLobbyPlayers(): LobbyPlayerInfo[] {
    return this.order.map((c) => ({
      id: c.id,
      name: c.name,
      skinId: c.skinId,
      isHost: c.id === this.hostId,
      ready: c.ready,
    }));
  }

  private broadcastRoomState(): void {
    const players = this.snapshotLobbyPlayers();
    for (const c of this.order) {
      this.send(c, 'room_state', {
        code: this.code,
        mapId: this.mapId,
        difficulty: this.difficulty,
        started: this.started,
        seed: this.seed,
        hostId: this.hostId,
        youId: c.id,
        maxPlayers: 4,
        players,
      });
    }
  }

  private send(client: ServerClient, type: string, payload: unknown): void {
    this.sendRaw(client, JSON.stringify({ type, payload }));
  }

  private sendRaw(client: ServerClient, raw: string): void {
    try {
      client.ws.send(raw);
    } catch {
      // Socket closed; close handler will clean up
    }
  }
}
