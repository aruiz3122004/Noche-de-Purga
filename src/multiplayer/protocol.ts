import {
  ActiveChaosEvent,
  DifficultyLevel,
  FloorLevel,
  Killer,
  MapId,
  MatchTwistId,
  SupplyDrop,
  WeaponKind,
} from '../game/types';

export const MAX_COOP_PLAYERS = 4;

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  skinId: string;
  isHost: boolean;
  ready: boolean;
}

export interface RoomStatePayload {
  code: string;
  mapId: MapId;
  difficulty: DifficultyLevel;
  started: boolean;
  seed: number;
  hostId: string;
  youId: string;
  maxPlayers: number;
  players: LobbyPlayerInfo[];
}

export interface GameStartedPayload {
  code: string;
  seed: number;
  mapId: MapId;
  difficulty: DifficultyLevel;
  hostId: string;
  playerCount: number;
  players: LobbyPlayerInfo[];
}

export interface ErrorPayload {
  code: string;
  message: string;
}

export interface RemotePlayerSync {
  id: string;
  name: string;
  skinId: string;
  x: number;
  y: number;
  facing: number;
  floor: FloorLevel;
  hp: number;
  maxHp: number;
  flashlightOn: boolean;
  sprinting: boolean;
  inVent: boolean;
  hiding: boolean;
  weapon: WeaponKind;
  swinging: boolean;
  swingDir?: number;
  swingDuration?: number;
  muzzleFlash?: boolean;
  paused?: boolean;
  alive: boolean;
  walkCycle?: number;
}

export interface SyncedKillerState {
  id: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  facing: number;
  floor: FloorLevel;
  hp: number;
  maxHp?: number;
  state: string;
  inVent?: boolean;
  category?: Killer['category'];
  archetype?: Killer['archetype'];
  name?: string;
  radius?: number;
}

export interface SyncedSpellState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  floor: FloorLevel;
  radius: number;
  color: string;
  casterName: string;
  appliesCurse: boolean;
}

export interface SyncedProjectileState {
  ownerId?: string;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  floor: FloorLevel;
  isBolt?: boolean;
}

export interface SyncedWorldFx {
  enemyBlindTimer: number;
  destelloFlareTimer: number;
  destelloX: number;
  destelloY: number;
  mapLightTimer: number;
}

export interface SyncedDoorwayState {
  id: string;
  barricadeHp: number;
  maxBarricadeHp: number;
  barricadeLevel: 0 | 1 | 2;
}

export interface SyncedBreakerState {
  id: string;
  powered: boolean;
}

export interface WorldSnapshotPayload {
  survivedSeconds: number;
  totalKillersCount?: number;
  killers: SyncedKillerState[];
  superBoss: {
    active: boolean;
    warningActive: boolean;
    x: number;
    y: number;
    vx?: number;
    vy?: number;
    facing: number;
    floor: FloorLevel;
    countdown: number;
  };
  spells?: SyncedSpellState[];
  projectiles?: SyncedProjectileState[];
  fx?: SyncedWorldFx;
  matchTwistId?: MatchTwistId;
  activeChaosEvent?: ActiveChaosEvent | null;
  supplyDrops?: SupplyDrop[];
  doorways?: SyncedDoorwayState[];
  breakers?: SyncedBreakerState[];
  collectedPickupIds?: string[];
  solvedPuzzleIds?: string[];
  collectedStationIds?: string[];
  installedPartIds?: string[];
  searchedLockerIds?: string[];
  hasSignalActivated?: boolean;
  factoryPowerOn?: boolean;
}

export interface PlayerDamagedPayload {
  damage: number;
  cause: string;
  kind: 'killer' | 'boss' | 'curse';
  killed: boolean;
  knockX?: number;
  knockY?: number;
  weakened?: boolean;
  cursed?: boolean;
  hitNumber?: number;
}

export interface PlayerDiedPayload {
  id: string;
  name: string;
  cause: string;
  aliveRemaining: number;
}

export interface PlayerLeftPayload {
  name: string;
  reason?: 'left' | 'inactivity';
}

export interface InactivityWarningPayload {
  secondsLeft: number;
  message: string;
}

export interface KickedPayload {
  reason: string;
  message: string;
}

export interface WorldEventPayload {
  kind:
    | 'pickup_taken'
    | 'door_barricade'
    | 'breaker_toggle'
    | 'puzzle_solved'
    | 'escape_part_installed'
    | 'killer_hit'
    | 'killer_killed'
    | 'player_died'
    | 'weapon_fire'
    | 'destello_used'
    | 'item_used'
    | 'melee_swing'
    | 'wall_breach'
    | 'boss_stomp'
    | 'supply_drop_taken'
    | 'resource_stash_taken'
    | 'evac_signal_activated'
    | 'power_plant_restarted'
    | 'locker_searched'
    | 'team_escaped';
  targetId?: string;
  amount?: number;
  x?: number;
  y?: number;
  facing?: number;
  floor?: FloorLevel;
  weapon?: WeaponKind;
  itemKind?: string;
  cause?: string;
  playerName?: string;
}
