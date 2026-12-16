export type GameModeState = 'title' | 'playing' | 'paused' | 'gameover';
export type DifficultyLevel = 'normal' | 'dificil' | 'pesadilla';
export type MapId = 'vecindario' | 'selva' | 'factoria';
export type SectorId = 'NW' | 'NE' | 'SW' | 'SE';
export type CyclePhase = 'atardecer' | 'noche' | 'madrugada' | 'amanecer';
export type FloorLevel = 0 | 1;
export type WeaponKind = 'none' | 'bat' | 'axe' | 'pistol' | 'shotgun' | 'machete' | 'rifle' | 'crossbow' | 'flash';
export type EscapeKind = 'car' | 'boat' | 'factory_gate';
export type MissionId =
  | 'circuits'
  | 'keypad'
  | 'wires'
  | 'sequence'
  | 'frequency'
  | 'signal'
  | 'escape_parts'
  | 'factory_loot'
  | 'escape'
  | 'secret_escape';
export type PuzzleKind = 'circuits' | 'keypad' | 'wires' | 'sequence' | 'frequency';

export type MatchTwistId =
  | 'niebla_toxica'
  | 'luna_sangre'
  | 'tormenta_electrica'
  | 'silencio_mortal'
  | 'escasez_extrema'
  | 'disturbios';

export interface MatchTwist {
  id: MatchTwistId;
  title: string;
  effectShort: string;
  killerSpeedMult: number;
  killerVisionMult: number;
  playerDamageMult: number;
  staminaRegenMult: number;
  noiseMult: number;
  fogBonus: number;
  lightningFreqMult: number;
}

export type ChaosEventId =
  | 'airdrop'
  | 'decoy_siren'
  | 'radar_jam'
  | 'blood_frenzy'
  | 'light_surge'
  | 'fog_bank';

export interface ActiveChaosEvent {
  id: ChaosEventId;
  title: string;
  timeLeft: number;
  duration: number;
  sector?: SectorId;
  x?: number;
  y?: number;
}

export interface ChaosDirectorState {
  nextEventIn: number;
  activeEvent: ActiveChaosEvent | null;
  lastEventId: ChaosEventId | null;
  eventCount: number;
}

export interface SupplyDrop {
  id: string;
  x: number;
  y: number;
  sector: SectorId;
  collected: boolean;
  spawnedAt: number;
}
export type InventorySlotId =
  | 'bat'
  | 'axe'
  | 'pistol'
  | 'shotgun'
  | 'machete'
  | 'rifle'
  | 'crossbow'
  | 'flash'
  | 'flashlight'
  | 'battery'
  | 'medkit'
  | 'tablet'
  | 'planks'
  | 'map_light';

export type LandmarkCategory =
  | 'hospital'
  | 'police'
  | 'school'
  | 'church'
  | 'market'
  | 'pharmacy'
  | 'bank'
  | 'garage'
  | 'cameras'
  | 'house'
  | 'temple'
  | 'lab'
  | 'cabin'
  | 'altar'
  | 'tower'
  | 'locksmith'
  | 'carpentry'
  | 'power_plant'
  | 'warehouse'
  | 'foundry'
  | 'office'
  | 'entrance'
  | 'parking'
  | 'locker_room';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Wall extends Rect {
  id: string;
  floor: FloorLevel;
  kind: 'building' | 'wood_wall' | 'fence' | 'car' | 'barrier' | 'furniture' | 'railing' | 'tree' | 'ruin' | 'metal_wall';
  blocksLight: boolean;
  color?: string;
}

export interface WallBreachChunk {
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  color: string;
}

export interface WallBreach {
  id: string;
  wallId: string;
  floor: FloorLevel;
  x: number;
  y: number;
  radius: number;
  animProgress: number; // 0 -> 1 over ~0.65s
  isWood: boolean;
  isMetal: boolean;
  createdAt: number;
  chunks: WallBreachChunk[];
}

export interface CraftingStation {
  id: string;
  kind: 'power_plant' | 'resource_stash';
  label: string;
  shelterId: string;
  sector: SectorId;
  floor: FloorLevel;
  x: number;
  y: number;
  collected?: boolean; // For resource_stash in La Factoría
}

export interface VentNode {
  id: string;
  label: string;
  shelterId: string;
  sector: SectorId;
  x: number;
  y: number;
  connectedIds: string[];
}

export interface VentTunnel {
  id: string;
  fromId: string;
  toId: string;
  points: Vec2[];
}

export interface WorkerClue {
  id: string;
  x: number;
  y: number;
  floor: FloorLevel;
  sector: SectorId;
  age: number;
  collected: boolean;
}

export interface DrivableCar {
  id: string;
  name: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  fuel: number; // 0..100
  maxFuel: number;
  broken: boolean;
  ownerKillerId: string | null;
  occupantPlayer: boolean;
  hitFlash: number;
}

export interface LockerNode {
  id: string;
  label: string;
  shelterId: string;
  sector: SectorId;
  floor: FloorLevel;
  x: number;
  y: number;
  searched: boolean;
  hasCarKeyId: string | null;
}

export interface Doorway {
  id: string;
  shelterId: string;
  floor: FloorLevel;
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  barricadeHp: number;
  maxBarricadeHp: number;
  barricadeLevel: number; // 0 = open, 1 = basic, 2 = reinforced
  hitFlash: number;
}

export interface Staircase {
  id: string;
  shelterId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  direction: 'up-right' | 'up-left' | 'up-down';
  exitGround: Vec2;
  exitUpper: Vec2;
}

export interface Shelter {
  id: string;
  name: string;
  shortName: string;
  category: LandmarkCategory;
  sector: SectorId;
  bounds: Rect;
  floorColor: string;
  upperFloorColor?: string;
  hasSecondFloor: boolean;
  isCameraRoom?: boolean;
  woodStyle?: boolean;
  industrialStyle?: boolean;
  doorIds: string[];
}

export interface ChargingOutlet {
  id: string;
  shelterId: string;
  shelterName: string;
  sector: SectorId;
  floor: FloorLevel;
  x: number;
  y: number;
}

export interface PuzzleNode {
  id: string;
  kind: PuzzleKind;
  title: string;
  shortLabel: string;
  shelterId: string;
  sector: SectorId;
  floor: FloorLevel;
  x: number;
  y: number;
  solved: boolean;
}

export interface CameraTerminal {
  id: string;
  shelterId: string;
  name: string;
  sector: SectorId;
  floor: FloorLevel;
  x: number;
  y: number;
}

export interface PowerBreaker {
  id: string;
  sector: SectorId;
  label: string;
  x: number;
  y: number;
  powered: boolean;
  cooldown: number;
  outageTimer: number;
  sabotagedByKiller: boolean;
}

export interface StreetLamp {
  id: string;
  sector: SectorId;
  x: number;
  y: number;
  radius: number;
  flickerPhase: number;
  broken: boolean;
}

export interface BurningBarrel {
  id: string;
  x: number;
  y: number;
  radius: number;
  phase: number;
}

export interface CameraNode {
  id: string;
  code: string;
  label: string;
  sector: SectorId;
  x: number;
  y: number;
  baseAngle: number;
  sweepRange: number;
  sweepSpeed: number;
  viewRadius: number;
  manualPanX: number; // Manual camera pan offset X (-280..280)
  manualPanY: number; // Manual camera pan offset Y (-220..220)
  manualAngleOffset: number; // Manual lens rotation (-1.5..1.5)
}

export interface EscapeRoute {
  id: string;
  name: string;
  sector: SectorId;
  x: number;
  y: number;
  radius: number;
  activeThisSession: boolean;
  unlocked: boolean;
  extractProgress: number; // 0..1
}

export interface HidingZone {
  id: string;
  kind: 'bush' | 'shadow' | 'closet' | 'bed' | 'locker';
  label: string;
  floor: FloorLevel;
  x: number;
  y: number;
  radius: number;
  interactive: boolean;
}

export interface PhysicsProp {
  id: string;
  floor: FloorLevel;
  kind: 'crate' | 'dumpster' | 'barrel';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  friction: number;
  angle: number;
  angularVel: number;
  lastImpactSound: number;
}

export interface Pickup {
  id: string;
  floor: FloorLevel;
  kind:
    | 'planks'
    | 'battery'
    | 'medkit'
    | 'bat'
    | 'axe'
    | 'machete'
    | 'pistol'
    | 'ammo'
    | 'shotgun'
    | 'shotgun_ammo'
    | 'rifle'
    | 'rifle_ammo'
    | 'crossbow'
    | 'bolts'
    | 'flash'
    | 'code_note'
    | 'tablet_cctv'
    | 'map_light'
    | 'escape_part'
    | 'car_key';
  x: number;
  y: number;
  amount: number;
  collected: boolean;
  respawnTimer: number;
  label?: string;
  partId?: string;
  carId?: string;
}

export interface Projectile {
  active: boolean;
  floor: FloorLevel;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  fromOwner?: 'player' | 'companion' | 'remote';
  fromVent?: boolean;
  isBolt?: boolean;
}

export interface SpellProjectile {
  active: boolean;
  floor: FloorLevel;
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

export interface BloodDecal {
  floor: FloorLevel;
  x: number;
  y: number;
  radius: number;
  angle: number;
  alpha: number;
}

export interface NoiseRipple {
  floor: FloorLevel;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  source: 'player' | 'killer' | 'breaker' | 'prop' | 'siren' | 'gunshot' | 'escape_alarm' | 'tremor' | 'spell';
  intensity: number;
}

export type KillerArchetype =
  // Vecindario masked killers
  | 'sonriente'
  | 'carnicero'
  | 'sombra'
  | 'vigia'
  | 'verdugo'
  | 'payaso'
  | 'muneca'
  | 'medico'
  | 'cazador'
  | 'acechador'
  // Selva cultists (spellcasters) & wild animals (NO city killers in Selva!)
  | 'sectario_fuego'
  | 'sectario_sombra'
  | 'sectario_ritual'
  | 'jaguar'
  | 'lobo_salvaje'
  // La Factoría hostile workers who hunt the intruder & gather clues
  | 'obrero'
  | 'capataz'
  | 'guardia_planta'
  | 'tecnico';

export type KillerAIState =
  | 'patrol'
  | 'investigate'
  | 'chase'
  | 'breach'
  | 'flank'
  | 'search'
  | 'sabotage'
  | 'telegraph'
  | 'attack'
  | 'recover'
  | 'stunned'
  | 'downed';

export interface KillerMemory {
  lastSeenPos: Vec2 | null;
  lastSeenFloor: FloorLevel;
  lastSeenAge: number;
  lastHeardPos: Vec2 | null;
  lastHeardFloor: FloorLevel;
  lastHeardAge: number;
  knownBarricadeIds: string[];
  checkedShelters: string[];
  aggressionBoost: number;
  sawPlayerHideSpotId: string | null;
}

export interface Killer {
  id: string;
  name: string;
  archetype: KillerArchetype;
  category: 'killer' | 'cultist' | 'animal' | 'worker';
  floor: FloorLevel;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  walkCycle: number;
  baseSpeed: number;
  chaseSpeed: number;
  visionRange: number;
  visionHalfAngle: number;
  hearingMultiplier: number;
  state: KillerAIState;
  stateTimer: number;
  stunTimer: number;
  downedTimer: number;
  patrolPoints: Vec2[];
  patrolIndex: number;
  targetPos: Vec2 | null;
  targetDoorId: string | null;
  targetBreakerId: string | null;
  attackCooldown: number;
  spellCooldown: number;
  sabotageCooldown: number;
  stairCooldown: number;
  windupProgress: number;
  hitFlash: number;
  hasAttackToken: boolean;
  stuckTimer: number;
  lastPos: Vec2;
  alertSirenCooldown: number;
  pathWaypoints: Vec2[];
  pathRecalcTimer: number;
  inVent: boolean;
  activeVentId: string | null;
  ownsCarId: string | null;
  downedByCar: boolean;
  downedReviveTimer: number;
  memory: KillerMemory;
}

export interface SuperBossState {
  kind: 'gigante' | 'chaman' | 'camioneta';
  name: string;
  active: boolean;
  warningActive: boolean;
  nextSpawnIn: number; // Counts down from 150s
  activeTimeLeft: number;
  floor: FloorLevel;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  speed: number;
  walkCycle: number;
  stepAccum: number;
  attackCooldown: number;
  spellCooldown: number;
  invincible: true;
  hitPlayerCount: number; // Giant/Truck: 1st hit weakens, 2nd hit kills!
  sawPlayerHideSpotId: string | null; // If boss saw player hide, hiding is useless!
  recentlySawPlayerTimer: number;
  // Realistic short-range sight & pursuit memory (prevents El Gigante omniscient tracking)
  alerted: boolean;
  chaseMemoryTimer: number;
  lastKnownX: number;
  lastKnownY: number;
  patrolAngle: number;
  patrolTimer: number;
  // El Loco de la Camioneta wall-ramming & road-cruising state
  wallRamHits: number;
  wallRamTargetId: string | null;
  wallRamCooldown: number;
  roadDirX: number;
  roadDirY: number;
  roadCruiseTimer: number;
}

export interface Companion {
  id: string;
  name: string;
  color: string;
  floor: FloorLevel;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  /** Secret role rolled at match start: true = secret traitor ignored by enemies; false = true survivor hunted & damaged by enemies! */
  willBetray: boolean;
  betrayed: boolean;
  betrayalTimer: number;
  betrayalRollInterval: number;
  attackCooldown: number;
  panicTimer: number;
  walkCycle: number;
  hitFlash: number;
  wanderTarget: Vec2 | null;
  stateLabel: 'Aliado' | 'Asustado' | 'Traidor' | 'Caído';
}

export interface Player {
  floor: FloorLevel;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  facing: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  exhausted: boolean;
  sprinting: boolean;
  flashlightOn: boolean;
  battery: number; // 0..100
  planks: number;
  maxPlanks: number;
  // GTA V Inventory supplies
  spareBatteries: number;
  medkits: number;
  mapLightCharges: number;
  // Weapons (melee durability + magazine/reserve firearms)
  hasBat: boolean;
  batUses: number;
  maxBatUses: number;
  hasAxe: boolean;
  axeUses: number;
  maxAxeUses: number;
  hasPistol: boolean;
  pistolMag: number;
  pistolMagSize: number;
  pistolReserve: number;
  maxPistolReserve: number;
  ammo: number;
  maxAmmo: number;
  hasShotgun: boolean;
  shotgunMag: number;
  shotgunMagSize: number;
  shotgunReserve: number;
  maxShotgunReserve: number;
  hasMachete: boolean;
  macheteUses: number;
  maxMacheteUses: number;
  hasRifle: boolean;
  rifleMag: number;
  rifleMagSize: number;
  rifleReserve: number;
  maxRifleReserve: number;
  hasCrossbow: boolean;
  crossbowMag: number;
  crossbowMagSize: number;
  crossbowReserve: number;
  maxCrossbowReserve: number;
  hasFlash: boolean;
  flashCharges: number;
  maxFlashCharges: number;
  equippedWeapon: WeaponKind;
  reloadTimer: number;
  reloadDuration: number;
  reloadingWeapon: 'pistol' | 'shotgun' | 'rifle' | 'crossbow' | null;
  attackCooldown: number;
  meleeSwingTimer: number;
  meleeSwingDir: number;
  muzzleFlashTimer: number;
  // Missions & 5 Puzzles
  hasCodeNote: boolean;
  discoveredCode: string | null;
  hasCircuitsSolved: boolean;
  hasKeypadSolved: boolean;
  hasWiresSolved: boolean;
  hasSequenceSolved: boolean;
  hasFrequencySolved: boolean;
  hasSignalActivated: boolean;
  // Map-specific escape assembly (Car parts in Vecindario, Boat parts in Selva)
  collectedPartIds: string[];
  installedPartIds: string[];
  requiredPartIds: string[];
  // La Factoría Intruder Heist, Vent Ducts & Stolen Cars
  stolenResources: number;
  requiredResources: number;
  inVent: boolean;
  activeVentId: string | null;
  drivingCarId: string | null;
  carKeyIds: string[];
  // Persistent Tablet CCTV (STRICTLY 1 PER RUN!) + Room Charging + 5-Surge Voltage Damage
  hasTakenTabletEver: boolean;
  hasTablet: boolean;
  tabletBattery: number; // 0..100
  tabletBroken: boolean;
  tabletSurgeCount: number; // 0..5 -> breaks at 5 blackouts while charging!
  tabletChargingOutletId: string | null;
  tabletChargingSector: SectorId | null;
  tabletChargingPos: Vec2 | null;
  tabletChargingFloor: FloorLevel;
  // Active status effects
  mapLightTime: number;
  /** Remaining seconds (up to 10s) during which ALL enemies & bosses are completely blinded by Destello! */
  enemyBlindTimer: number;
  weakenedTimer: number; // From 1st Giant hit!
  giantHitCount: number; // 2nd Giant hit = instant kill
  cursedTimer: number; // From Shaman curse in Selva!
  // Hiding & stealth exposure
  hidingSpotId: string | null;
  hidingSpotLabel: string | null;
  visibility: number; // 0..1
  noiseLevel: number; // 0..1
  inHidingZone: boolean;
  currentShelterName: string | null;
  invulnTimer: number;
  hitFlash: number;
  walkCycle: number;
  stepAccum: number;
  squashX: number;
  squashY: number;
}

export interface InteractPrompt {
  kind:
    | 'barricade'
    | 'breaker'
    | 'escape'
    | 'stairs'
    | 'hide'
    | 'camera_terminal'
    | 'evac_signal'
    | 'puzzle'
    | 'charge_tablet'
    | 'power_plant'
    | 'resource_stash'
    | 'vent'
    | 'car'
    | 'locker'
    | 'secret_escape'
    | 'supply_drop';
  label: string;
  sublabel: string;
  targetId: string;
  worldX: number;
  worldY: number;
  progress?: number;
}

export interface MissionStatus {
  id: MissionId;
  shortLabel: string;
  hint: string;
  sector: SectorId;
  floor: FloorLevel;
  done: boolean;
  x: number;
  y: number;
}

export interface ProximityAlert {
  killerId: string;
  name: string;
  angle: number;
  dist: number;
  chasing: boolean;
  sameFloor: boolean;
}

export interface ActivePuzzleView {
  nodeId: string;
  kind: PuzzleKind;
  title: string;
  sector: SectorId;
  hintCode: string | null;
}

export interface CompanionSummary {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  betrayed: boolean;
  stateLabel: Companion['stateLabel'];
  sector: SectorId;
}

export interface MinimapSnapshot {
  mapId: MapId;
  width: number;
  height: number;
  playerX: number;
  playerY: number;
  playerFacing: number;
  playerFloor: FloorLevel;
  playerSector: SectorId;
  sectorPower: Record<SectorId, boolean>;
  roads: Rect[];
  shelters: {
    id: string;
    name: string;
    shortName: string;
    category: LandmarkCategory;
    sector: SectorId;
    bounds: Rect;
    hasSecondFloor: boolean;
    isCameraRoom: boolean;
  }[];
  breakers: { id: string; sector: SectorId; x: number; y: number; powered: boolean }[];
  cameraTerminals: { id: string; name: string; sector: SectorId; x: number; y: number }[];
  cameras: { id: string; code: string; sector: SectorId; x: number; y: number; powered: boolean }[];
  chargingOutlets: { id: string; sector: SectorId; x: number; y: number; hasTablet: boolean }[];
  puzzles: {
    id: string;
    kind: PuzzleKind;
    shortLabel: string;
    sector: SectorId;
    floor: FloorLevel;
    x: number;
    y: number;
    solved: boolean;
  }[];
  codeNotePos: { x: number; y: number; sector: SectorId } | null;
  stations: {
    id: string;
    kind: CraftingStation['kind'];
    label: string;
    sector: SectorId;
    x: number;
    y: number;
    done: boolean;
  }[];
  ventTunnels: { points: Vec2[] }[];
  escapeRoutes: { id: string; name: string; sector: SectorId; x: number; y: number; ready: boolean; kind: EscapeKind }[];
  escapeParts: { id: string; label: string; sector: SectorId; x: number; y: number; collected: boolean }[];
  riverRect: Rect | null;
  powerUps: { kind: 'tablet_cctv' | 'map_light'; x: number; y: number; sector: SectorId }[];
  companions: { id: string; name: string; x: number; y: number; alive: boolean; betrayed: boolean }[];
  superBoss: { kind: 'gigante' | 'chaman' | 'camioneta'; name: string; x: number; y: number } | null;
  revealedKillers: { x: number; y: number; floor: FloorLevel; chasing: boolean; category: Killer['category'] }[];
  cars: { id: string; name: string; x: number; y: number; broken: boolean; hasKey: boolean; occupied: boolean }[];
  parkingRect: Rect | null;
  lockerRoomPos: { x: number; y: number } | null;
  secretEscape: { name: string; sector: SectorId; x: number; y: number } | null;
  supplyDrops: { id: string; x: number; y: number; sector: SectorId }[];
  radarJammed: boolean;
  staticCanvas?: HTMLCanvasElement | null;
}

export interface RunStats {
  outcome: 'escaped' | 'caught';
  endingKind?: 'normal' | 'secret';
  mapId: MapId;
  survivedSeconds: number;
  nightsSurvived: number;
  barricadesBuilt: number;
  blackoutsTriggered: number;
  killersEliminated: number;
  puzzlesSolved: number;
  escapeRouteName: string | null;
  causeOfDeath: string | null;
  bestSeconds: number;
  sessionSeed: number;
}

export interface HudSnapshot {
  mapId: MapId;
  hp: number;
  maxHp: number;
  stamina: number;
  battery: number;
  planks: number;
  maxPlanks: number;
  spareBatteries: number;
  medkits: number;
  mapLightCharges: number;
  floor: FloorLevel;
  playerSector: SectorId;
  hasBat: boolean;
  batUses: number;
  maxBatUses: number;
  hasAxe: boolean;
  axeUses: number;
  maxAxeUses: number;
  hasPistol: boolean;
  pistolMag: number;
  pistolMagSize: number;
  pistolReserve: number;
  ammo: number;
  maxAmmo: number;
  hasShotgun: boolean;
  shotgunMag: number;
  shotgunMagSize: number;
  shotgunReserve: number;
  hasMachete: boolean;
  macheteUses: number;
  maxMacheteUses: number;
  hasRifle: boolean;
  rifleMag: number;
  rifleMagSize: number;
  rifleReserve: number;
  hasCrossbow: boolean;
  crossbowMag: number;
  crossbowMagSize: number;
  crossbowReserve: number;
  hasFlash: boolean;
  flashCharges: number;
  maxFlashCharges: number;
  equippedWeapon: WeaponKind;
  reloading: boolean;
  reloadProgress: number;
  hasCodeNote: boolean;
  discoveredCode: string | null;
  hasCircuitsSolved: boolean;
  hasKeypadSolved: boolean;
  hasWiresSolved: boolean;
  hasSequenceSolved: boolean;
  hasFrequencySolved: boolean;
  hasSignalActivated: boolean;
  escapeKind: EscapeKind;
  escapePartsCollected: number;
  escapePartsInstalled: number;
  escapePartsTotal: number;
  collectedPartNames: string[];
  stolenResources: number;
  requiredResources: number;
  inVent: boolean;
  factoryPowerOn: boolean;
  factoryClueLevel: number; // 0..100
  finalAlertActive: boolean;
  activeHint: string;
  activeObjectiveLabel: string;
  activeObjectiveDist: number;
  activeObjectiveFloor: FloorLevel;
  // Persistent Tablet & Charging State
  hasTakenTabletEver: boolean;
  hasTablet: boolean;
  tabletBattery: number;
  tabletBroken: boolean;
  tabletSurgeCount: number;
  tabletCharging: boolean;
  tabletChargingSector: SectorId | null;
  // Status Effects & Super Boss
  mapLightTime: number;
  enemyBlindTimer: number;
  weakenedTimer: number;
  cursedTimer: number;
  gamepadConnected?: boolean;
  superBossAlert: string | null;
  superBossActive: boolean;
  superBossKind: 'gigante' | 'chaman' | 'camioneta';
  superBossCountdown: number;
  drivingCar: {
    id: string;
    name: string;
    hp: number;
    maxHp: number;
    fuel: number;
    maxFuel: number;
    speedKmh: number;
  } | null;
  carKeysCount: number;
  // Companions
  companions: CompanionSummary[];
  // Hiding & Location
  hidingSpotLabel: string | null;
  flashlightOn: boolean;
  currentShelterName: string | null;
  clockText: string;
  dayNumber: number;
  phase: CyclePhase;
  phaseLabel: string;
  survivedSeconds: number;
  // Movable 12-Cam CCTV + Signal Quality
  cctvOpen: boolean;
  cctvIndex: number;
  cctvCameraCode: string;
  cctvCameraLabel: string;
  cctvPowered: boolean;
  cctvCount: number;
  cctvSignalQuality: number; // 0..100 (low/noisy in Selva!)
  nearCameraTerminal: boolean;
  canUseCctv: boolean;
  poweredSectors: number;
  totalSectors: number;
  activeKillers: number;
  maxKillers: number;
  missions: MissionStatus[];
  proximityAlerts: ProximityAlert[];
  nearestKillerDist: number;
  alertedKillers: number;
  prompt: InteractPrompt | null;
  statusBanner: string | null;
  muted: boolean;
  secretEscapeUnlocked: boolean;
  matchTwist: { id: MatchTwistId; title: string; effectShort: string };
  activeChaosEvent: { id: ChaosEventId; title: string; timeLeft: number } | null;
  spectating?: boolean;
  spectateTargetName?: string | null;
  aliveTeammatesCount?: number;
  minimap: MinimapSnapshot;
  sessionSeed: number;
}

export interface WorldMap {
  mapId: MapId;
  seed: number;
  width: number;
  height: number;
  playerSpawn: Vec2;
  entranceSpawnPos: Vec2 | null; // La Factoría Entrada Principal (CAM-01) where workers enter!
  securityCode: string;
  codeNoteSector: SectorId;
  walls: Wall[];
  doorways: Doorway[];
  stairs: Staircase[];
  shelters: Shelter[];
  chargingOutlets: ChargingOutlet[];
  puzzles: PuzzleNode[];
  stations: CraftingStation[];
  vents: VentNode[];
  ventTunnels: VentTunnel[];
  cameraTerminals: CameraTerminal[];
  breakers: PowerBreaker[];
  streetLamps: StreetLamp[];
  burningBarrels: BurningBarrel[];
  cameras: CameraNode[];
  escapeKind: EscapeKind;
  requiredPartIds: string[];
  riverRect: Rect | null; // Eastern river in La Selva for Boat escape!
  escapeRoutes: EscapeRoute[];
  secretEscape: EscapeRoute; // Hidden Easter Egg escape unlocked ONLY after completing all 5 puzzles!
  hidingZones: HidingZone[];
  props: PhysicsProp[];
  pickups: Pickup[];
  roads: Rect[];
  sidewalks: Rect[];
  streetLabels: { text: string; x: number; y: number; vertical?: boolean }[];
  cars: DrivableCar[];
  lockers: LockerNode[];
  parkingRect: Rect | null;
}
