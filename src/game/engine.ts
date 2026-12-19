import { getCoopBalance } from '../multiplayer/coopBalance';
import {
  LobbyPlayerInfo,
  PlayerDamagedPayload,
  RemotePlayerSync,
  WorldEventPayload,
  WorldSnapshotPayload,
} from '../multiplayer/protocol';
import {
  NavGrid,
  KillerSpawnerState,
  applyDamageToKiller,
  buildNavGrid,
  createInitialKillers,
  createSpawnerState,
  getMaxKillersForMap,
  notifyEnemiesOfPlayerHide,
  scheduleKillerRespawn,
  stepFactoryWorkerClues,
  stepKillerSpawner,
  triggerFinalMissionGlobalAlert,
  unblockNavGridAt,
  updateKillers,
} from './ai';
import { HorrorAudio } from './audio';
import {
  BindableAction,
  DEFAULT_GLOBAL_CONFIG,
  GlobalGameConfig,
  filterPickupsByLootConfig,
  formatBindingLabel,
  getPlayerSkin,
  loadGlobalConfig,
  matchesKeyboardCode,
  matchesMouseButton,
} from './config';
import { computeCycleState } from './cycle';
import { createRng, generateMap, getSectorAt } from './mapGen';
import {
  carveWallBreach,
  castLightRay,
  clamp,
  dist,
  hasUnobstructedMeleePath,
  lerp,
  lerpAngle,
  normalizeAngle,
  pointInRect,
  prebuildSpatialWallIndex,
  resolveActorPropCollision,
  resolveEntityAgainstWorld,
  segmentHitsCircle,
  segmentIntersectsRect,
  stepPhysicsProps,
} from './physics';
import {
  EntitySpriteCache,
  SPRITE_SIZES,
  StaticMapCache,
  SurfacePatterns,
  bakeAllStaticChunksSync,
  bakeEntitySpriteCache,
  bakeFloor0Chunk,
  bakeStaticMinimapCanvas,
  createEmptyStaticMapCache,
  disposeStaticMapCache,
  getInitialSpawnTiles,
  getOrBakeTile,
  getPickupSpriteKey,
  rebakeDirtyChunks,
} from './mapCache';
import {
  getPreloadedTacticalMapImage,
  preloadTacticalMapImage,
} from './tacticalMapAssets';
import {
  GIGANTE_VISION_HALF_ANGLE,
  MATCH_TWISTS,
  MAX_AXE_USES,
  MAX_BAT_USES,
  MAX_FLASH_CHARGES,
  MAX_TABLET_SURGES,
  PISTOL_MAG_SIZE,
  CROSSBOW_MAG_SIZE,
  CROSSBOW_MAX_RESERVE,
  MAX_MACHETE_USES,
  PISTOL_MAX_RESERVE,
  RIFLE_MAG_SIZE,
  RIFLE_MAX_RESERVE,
  SHOTGUN_MAG_SIZE,
  SHOTGUN_MAX_RESERVE,
  applyCarHitToKiller,
  applyShamanCurseToPlayer,
  canPlayerDamageKiller,
  canPlayerDriveCar,
  canReloadWeapon,
  canTriggerEscape,
  collectEscapePart,
  collectSupplyDrop,
  computeActiveObjectiveHint,
  consumeMeleeDurability,
  createChaosDirectorState,
  createCompanions,
  createSuperBossState,
  createWallBreach,
  damageCompanion,
  enterCar,
  exitCar,
  findNearestVentNode,
  finishWeaponReload,
  handleSectorBlackoutForTablet,
  installEscapeParts,
  isPlayerSafelyHidden,
  isSecretEscapeReady,
  launchDestello,
  movePlayerInVent,
  panCameraNode,
  plugTabletAtOutlet,
  rollMatchTwist,
  searchLocker,
  selectWeaponSlot,
  startWeaponReload,
  stepChaosDirector,
  stepPlayerDriving,
  tickTabletBattery,
  tryPickupTablet,
  unplugTablet,
  updateCompanions,
  updateSuperBoss,
  updateWallBreaches,
  useInventoryItem,
} from './systems';
import {
  createGamepadTracker,
  pollGamepadSnapshot,
  readBrowserGamepads,
} from './gamepad';
import {
  ActivePuzzleView,
  BloodDecal,
  CameraTerminal,
  ChaosDirectorState,
  ChargingOutlet,
  Companion,
  CraftingStation,
  DifficultyLevel,
  Doorway,
  DrivableCar,
  FloorLevel,
  GameModeState,
  HidingZone,
  HudSnapshot,
  InteractPrompt,
  InventorySlotId,
  Killer,
  LockerNode,
  MapId,
  MatchTwist,
  MinimapSnapshot,
  MissionStatus,
  NoiseRipple,
  Player,
  PowerBreaker,
  Projectile,
  ProximityAlert,
  PuzzleNode,
  RunStats,
  SectorId,
  SpellProjectile,
  Staircase,
  SuperBossState,
  SupplyDrop,
  VentNode,
  WallBreach,
  WeaponKind,
  WorkerClue,
  WorldMap,
} from './types';

interface Particle {
  active: boolean;
  floor: FloorLevel;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'blood' | 'wood' | 'spark' | 'ash' | 'rain';
}

export interface EngineCallbacks {
  onStateChange: (state: GameModeState) => void;
  onHudUpdate: (hud: HudSnapshot) => void;
  onRunEnd: (stats: RunStats) => void;
  onMapWheel?: (deltaY: number) => void;
  onToggleMap?: () => void;
  onToggleInventory?: () => void;
  onOpenPuzzle?: (puzzle: ActivePuzzleView | null) => void;
  onCoopWorldEvent?: (event: WorldEventPayload) => void;
}

const BEST_TIME_KEY = 'noche_de_purga_best_sec_v3';

export class PurgeGameEngine {
  private container: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private lightCanvas: HTMLCanvasElement;
  private lightCtx: CanvasRenderingContext2D;
  private maskGlowSprite: HTMLCanvasElement;
  private sodiumGlowSprite: HTMLCanvasElement;
  private fireGlowSprite: HTMLCanvasElement;
  private muzzleGlowSprite: HTMLCanvasElement;
  private mistSprite: HTMLCanvasElement;
  private vignetteCanvas: HTMLCanvasElement;

  // Pre-baked procedural surface patterns for rich realistic materials
  private asphaltPattern: CanvasPattern | null = null;
  private grassPattern: CanvasPattern | null = null;
  private jungleGroundPattern: CanvasPattern | null = null;
  private dirtTrailPattern: CanvasPattern | null = null;
  private woodPattern: CanvasPattern | null = null;
  private jungleWoodPattern: CanvasPattern | null = null;
  private tilePattern: CanvasPattern | null = null;
  private factoryYardPattern: CanvasPattern | null = null;
  private factoryFloorPattern: CanvasPattern | null = null;

  // Pre-baked chunked static map cache, entity sprite atlas & async loading state
  private staticMapCache: StaticMapCache | null = null;
  private entitySprites: EntitySpriteCache | null = null;
  private preparingMatch = false;
  private prepToken = 0;
  private destroyed = false;
  private cachedMinimapShelters: MinimapSnapshot['shelters'] = [];
  private cachedMinimapTerminals: MinimapSnapshot['cameraTerminals'] = [];
  private cachedMinimapVentTunnels: MinimapSnapshot['ventTunnels'] = [];
  private cachedLockerRoomPos: { x: number; y: number } | null = null;

  private callbacks: EngineCallbacks;
  private audio = new HorrorAudio();

  private rafId: number | null = null;
  private timeoutId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private viewW = 1280;
  private viewH = 720;
  private cameraZoom = 1;
  private dpr = 1;
  // Adaptive quality: 0 = best, 1 = reduced, 2 = minimum. Auto-adjusts from measured frame time.
  private qualityLevel = 0;
  private qualityInitialized = false;
  private frameTimeEma = 16.7;
  private slowAccum = 0;
  private fastAccum = 0;
  private qualityCooldown = 0;
  private hudDirty = false;

  private mode: GameModeState = 'title';
  private difficulty: DifficultyLevel = 'normal';
  private mapId: MapId = 'vecindario';
  private companionCount = 1;
  private map!: WorldMap;
  private navGrid!: NavGrid;
  private spawner!: KillerSpawnerState;
  private player!: Player;
  private killers: Killer[] = [];
  private superBoss!: SuperBossState;
  private companions: Companion[] = [];
  private spells: SpellProjectile[] = [];
  private noiseRipples: NoiseRipple[] = [];
  private projectiles: Projectile[] = [];
  private bloodDecals: BloodDecal[] = [];
  private wallBreaches: WallBreach[] = [];
  private workerClues: WorkerClue[] = [];
  private clueDropTimer = 4.5;
  private factoryPowerOn = true;
  private factoryPowerOutageTimer = 85;
  private factoryClueLevel = 0;
  private finalAlertTriggered = false;
  private finalAlertActive = false;
  private finalAlertTimer = 0;
  private secretEscapeUnlocked = false;
  private matchTwist!: MatchTwist;
  private chaosDirector!: ChaosDirectorState;
  private supplyDrops: SupplyDrop[] = [];
  private rng: () => number = createRng(1337);

  // Pooled zero-GC particle ring buffer
  private particles: Particle[] = [];
  private particleCursor = 0;

  // Camera & Juice
  private camX = 1600;
  private camY = 3650;
  private trauma = 0;
  private hitstopTimer = 0;
  private deathDelayTimer = 0;
  private pendingDeathCause: string | null = null;
  private titleTourAngle = 0;
  private realTime = 0;
  private survivedSeconds = 0;
  private lastHudPush = 0;
  private lightningFlash = 0;
  private destelloFlash = 0;
  private destelloSkyFlareTimer = 0;
  private destelloFlareOrigin = { x: 0, y: 0 };
  private nextLightningTimer = 24;
  private hideGraceTimer = 0;
  private activePuzzleId: string | null = null;
  private inventoryOpen = false;
  private puzzlesSolved = 0;
  private escapeAlarmTimer = 0;

  // Mechanics & Run Metrics
  private cctvOpen = false;
  private cctvIndex = 0;
  private activeTerminalId: string | null = null;
  private usingTabletCctv = false;
  private cctvSignalQuality = 98;
  private superBossAlert: string | null = null;
  private superBossAlertTimer = 0;
  private barricadesBuilt = 0;
  private blackoutsTriggered = 0;
  private killersEliminated = 0;
  private lastDayNumber = 1;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;
  private bestSeconds = 0;
  private seenTips = new Set<string>();

  // Global User Configuration (Remappable Controls, Editor Loot Filter, Player Skin)
  private globalConfig: GlobalGameConfig = loadGlobalConfig();

  // Streamlined Input State (Remappable Keyboard + Mouse + Scroll Wheel + Gamepad)
  private keysHeld = new Set<string>();
  private justPressed = new Set<string>();
  private mouseClientX = 640;
  private mouseClientY = 360;
  private pointerActive = false;
  private touchMoveVec = { x: 0, y: 0 };
  private touchSprintHeld = false;
  private gamepadTracker = createGamepadTracker();
  private gamepadConnected = false;
  private lastGamepadProbe = -1;
  private lightFrameSkip = 0;
  private snapKillerById = new Map<string, WorldSnapshotPayload['killers'][number]>();
  private snapExistingIds = new Set<string>();
  private gamepadMoveVec = { x: 0, y: 0 };
  private gamepadAimAngle: number | null = null;
  private gamepadSprintHeld = false;
  private gamepadInteractHeld = false;

  // Cached interactive prompt & mobile/perf caches
  private activePrompt: InteractPrompt | null = null;
  private isMobileDevice = false;
  private cachedCompassClue: ReturnType<typeof computeActiveObjectiveHint> | null = null;
  private lastCompassUpdate = -1;

  // Online Cooperative Multiplayer (up to 4 players via Go WebSocket server)
  private coopActive = false;
  private coopPlayerCount = 1;
  private coopIsHost = true;
  private coopLocalId = '';
  private coopLocalName = 'Superviviente';
  private remotePlayers = new Map<
    string,
    RemotePlayerSync & {
      targetX: number;
      targetY: number;
      targetFacing: number;
      swingTimer?: number;
      swingDuration?: number;
      swingDir?: number;
      history?: { t: number; x: number; y: number; f: number }[];
    }
  >();
  private killerTargets = new Map<string, { x: number; y: number; vx: number; vy: number; facing: number }>();
  private bossTarget: { x: number; y: number; vx: number; vy: number; facing: number } | null = null;
  private killerTargetAge = new Map<string, number>();
  private bossTargetAge = 0;
  private coopTotalKillersCount = 0;
  private spectating = false;
  private spectateTargetId: string | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'block w-full h-full';
    this.canvas.setAttribute('data-testid', 'game-canvas');
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D canvas context');
    this.ctx = ctx;

    this.lightCanvas = document.createElement('canvas');
    const lctx = this.lightCanvas.getContext('2d');
    if (!lctx) throw new Error('Could not initialize lighting canvas');
    this.lightCtx = lctx;

    this.maskGlowSprite = this.createRadialSprite(128, 'rgba(0,0,0,1)', 'rgba(0,0,0,0.62)', 'rgba(0,0,0,0)');
    this.sodiumGlowSprite = this.createRadialSprite(128, 'rgba(217,138,43,0.22)', 'rgba(217,138,43,0.07)', 'rgba(217,138,43,0)');
    this.fireGlowSprite = this.createRadialSprite(128, 'rgba(234,88,12,0.3)', 'rgba(234,88,12,0.1)', 'rgba(234,88,12,0)');
    this.muzzleGlowSprite = this.createRadialSprite(128, 'rgba(255,220,130,0.5)', 'rgba(251,146,60,0.2)', 'rgba(251,146,60,0)');
    this.mistSprite = this.createRadialSprite(128, 'rgba(148,163,184,0.065)', 'rgba(100,116,139,0.03)', 'rgba(100,116,139,0)');
    this.vignetteCanvas = document.createElement('canvas');

    this.initProceduralPatterns();

    for (let i = 0; i < 300; i++) {
      this.particles.push({
        active: false,
        floor: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 2,
        color: '#ffffff',
        kind: 'ash',
      });
    }

    try {
      const saved = window.localStorage.getItem(BEST_TIME_KEY);
      if (saved) this.bestSeconds = Math.max(0, Number(saved) || 0);
    } catch {
      // Ignore storage errors
    }

    this.initWorld(Math.floor(Date.now() % 100000) + 1337);
    this.setupListeners();
    this.handleResize();

    this.setMode('title');
    this.startLoop();
  }

  private initProceduralPatterns(): void {
    // 1. High-detail wet cracked asphalt with specular rain puddles & gravel grain (160x160)
    const asphalt = document.createElement('canvas');
    asphalt.width = 160;
    asphalt.height = 160;
    const actx = asphalt.getContext('2d');
    if (actx) {
      actx.fillStyle = '#12151b';
      actx.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 620; i++) {
        const x = (i * 59) % 160;
        const y = (i * 103 + ((i * 17) % 37)) % 160;
        actx.fillStyle =
          i % 5 === 0
            ? 'rgba(255,255,255,0.045)'
            : i % 3 === 0
            ? 'rgba(18,28,42,0.22)'
            : 'rgba(0,0,0,0.24)';
        actx.fillRect(x, y, (i % 2) + 1, (i % 2) + 1);
      }
      // Glossy rainwater puddles
      actx.fillStyle = 'rgba(24,42,64,0.22)';
      actx.beginPath();
      actx.ellipse(48, 86, 32, 15, 0.25, 0, Math.PI * 2);
      actx.fill();
      actx.fillStyle = 'rgba(120,160,200,0.05)';
      actx.beginPath();
      actx.ellipse(44, 83, 18, 6, 0.25, 0, Math.PI * 2);
      actx.fill();
      actx.fillStyle = 'rgba(20,34,52,0.18)';
      actx.beginPath();
      actx.ellipse(122, 34, 24, 11, -0.3, 0, Math.PI * 2);
      actx.fill();
      // Cracks & tar patches
      actx.strokeStyle = 'rgba(4,6,10,0.55)';
      actx.lineWidth = 1.1;
      actx.beginPath();
      actx.moveTo(10, 22);
      actx.lineTo(36, 38);
      actx.lineTo(54, 34);
      actx.lineTo(78, 56);
      actx.moveTo(96, 108);
      actx.lineTo(124, 124);
      actx.lineTo(148, 116);
      actx.stroke();
      this.asphaltPattern = this.ctx.createPattern(asphalt, 'repeat');
    }

    // 2. Organic muddy dark lawn & fallen leaves (160x160)
    const grass = document.createElement('canvas');
    grass.width = 160;
    grass.height = 160;
    const gctx = grass.getContext('2d');
    if (gctx) {
      gctx.fillStyle = '#0c120e';
      gctx.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 380; i++) {
        const x = (i * 73) % 160;
        const y = (i * 47 + ((i * 23) % 37)) % 160;
        gctx.fillStyle =
          i % 5 === 0
            ? 'rgba(30,52,34,0.32)'
            : i % 5 === 1
            ? 'rgba(16,28,18,0.4)'
            : i % 5 === 2
            ? 'rgba(48,38,24,0.2)'
            : i % 5 === 3
            ? 'rgba(62,48,26,0.14)'
            : 'rgba(4,7,6,0.36)';
        gctx.fillRect(x, y, 2 + (i % 5), 2 + (i % 3));
      }
      this.grassPattern = this.ctx.createPattern(grass, 'repeat');
    }

    // 3. Detailed aged hardwood floorboards with wood grain & nail dots (96x96)
    const wood = document.createElement('canvas');
    wood.width = 96;
    wood.height = 96;
    const wctx = wood.getContext('2d');
    if (wctx) {
      wctx.clearRect(0, 0, 96, 96);
      for (let y = 0; y < 96; y += 16) {
        wctx.fillStyle = y % 32 === 0 ? 'rgba(255,228,196,0.04)' : 'rgba(0,0,0,0.07)';
        wctx.fillRect(0, y, 96, 15);
        wctx.strokeStyle = 'rgba(0,0,0,0.34)';
        wctx.lineWidth = 1;
        wctx.beginPath();
        wctx.moveTo(0, y + 0.5);
        wctx.lineTo(96, y + 0.5);
        const seam = (y * 23 + 18) % 96;
        wctx.moveTo(seam, y);
        wctx.lineTo(seam, y + 16);
        wctx.stroke();
        // Subtle nail dots & wood grain streaks
        wctx.fillStyle = 'rgba(0,0,0,0.25)';
        wctx.fillRect(seam + 3, y + 4, 1.5, 1.5);
        wctx.fillRect(seam + 3, y + 11, 1.5, 1.5);
      }
      this.woodPattern = this.ctx.createPattern(wood, 'repeat');
    }

    // 3b. Warm rich rustic wooden plank flooring specifically for Selva wooden houses/cabins (112x112)
    const jwood = document.createElement('canvas');
    jwood.width = 112;
    jwood.height = 112;
    const jwctx = jwood.getContext('2d');
    if (jwctx) {
      const plankTones = [
        'rgba(128,84,46,0.44)',
        'rgba(104,66,34,0.44)',
        'rgba(142,95,52,0.42)',
        'rgba(92,58,28,0.44)',
      ];
      for (let row = 0; row < 7; row++) {
        const y = row * 16;
        jwctx.fillStyle = plankTones[row % plankTones.length];
        jwctx.fillRect(0, y, 112, 15);
        // Warm wood grain lines
        jwctx.fillStyle = 'rgba(255,214,160,0.08)';
        jwctx.fillRect(0, y + 3, 112, 2);
        jwctx.fillStyle = 'rgba(38,20,8,0.22)';
        jwctx.fillRect(0, y + 10, 112, 1.5);
        // Dark plank seams & staggered vertical joints
        jwctx.strokeStyle = 'rgba(24,12,4,0.68)';
        jwctx.lineWidth = 1.2;
        jwctx.beginPath();
        jwctx.moveTo(0, y + 0.5);
        jwctx.lineTo(112, y + 0.5);
        const seam = ((row * 37 + 24) % 92) + 10;
        jwctx.moveTo(seam, y);
        jwctx.lineTo(seam, y + 16);
        jwctx.stroke();
        // Brass/iron plank nail dots
        jwctx.fillStyle = 'rgba(28,16,8,0.65)';
        jwctx.fillRect(seam + 4, y + 4, 2, 2);
        jwctx.fillRect(seam + 4, y + 11, 2, 2);
        jwctx.fillRect(seam - 6, y + 4, 2, 2);
        jwctx.fillRect(seam - 6, y + 11, 2, 2);
      }
      this.jungleWoodPattern = this.ctx.createPattern(jwood, 'repeat');
    }

    // 4. Weathered linoleum/concrete institutional tiles (64x64)
    const tile = document.createElement('canvas');
    tile.width = 64;
    tile.height = 64;
    const tctx = tile.getContext('2d');
    if (tctx) {
      tctx.strokeStyle = 'rgba(0,0,0,0.3)';
      tctx.lineWidth = 1;
      tctx.strokeRect(0.5, 0.5, 31, 31);
      tctx.strokeRect(32.5, 32.5, 31, 31);
      tctx.fillStyle = 'rgba(255,255,255,0.03)';
      tctx.fillRect(1, 1, 30, 30);
      tctx.fillRect(33, 33, 30, 30);
      tctx.fillStyle = 'rgba(0,0,0,0.08)';
      tctx.fillRect(33, 1, 30, 30);
      tctx.fillRect(1, 33, 30, 30);
      this.tilePattern = this.ctx.createPattern(tile, 'repeat');
    }

    // 5. Dense dark rainforest mossy undergrowth (160x160) for Selva map
    const jungle = document.createElement('canvas');
    jungle.width = 160;
    jungle.height = 160;
    const jctx = jungle.getContext('2d');
    if (jctx) {
      jctx.fillStyle = '#08130c';
      jctx.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 460; i++) {
        const x = (i * 67) % 160;
        const y = (i * 53 + ((i * 19) % 41)) % 160;
        jctx.fillStyle =
          i % 5 === 0
            ? 'rgba(22,64,34,0.38)'
            : i % 5 === 1
            ? 'rgba(13,40,22,0.45)'
            : i % 5 === 2
            ? 'rgba(54,42,24,0.22)'
            : i % 5 === 3
            ? 'rgba(34,85,48,0.2)'
            : 'rgba(3,8,5,0.45)';
        jctx.fillRect(x, y, 2 + (i % 6), 2 + (i % 4));
      }
      this.jungleGroundPattern = this.ctx.createPattern(jungle, 'repeat');
    }

    // 6. Muddy stone jungle trails (160x160) for Selva map
    const dirt = document.createElement('canvas');
    dirt.width = 160;
    dirt.height = 160;
    const dctx = dirt.getContext('2d');
    if (dctx) {
      dctx.fillStyle = '#1d1914';
      dctx.fillRect(0, 0, 160, 160);
      for (let i = 0; i < 380; i++) {
        const x = (i * 83) % 160;
        const y = (i * 41 + ((i * 29) % 31)) % 160;
        dctx.fillStyle =
          i % 4 === 0
            ? 'rgba(72,58,42,0.26)'
            : i % 4 === 1
            ? 'rgba(24,36,22,0.22)'
            : 'rgba(8,6,4,0.32)';
        dctx.fillRect(x, y, 3 + (i % 4), 2 + (i % 3));
      }
      this.dirtTrailPattern = this.ctx.createPattern(dirt, 'repeat');
    }

    // 7. Industrial concrete yard & expansion joints (160x160) for La Factoría
    const fyard = document.createElement('canvas');
    fyard.width = 160;
    fyard.height = 160;
    const fyctx = fyard.getContext('2d');
    if (fyctx) {
      fyctx.fillStyle = '#181c24';
      fyctx.fillRect(0, 0, 160, 160);
      fyctx.strokeStyle = 'rgba(0,0,0,0.45)';
      fyctx.lineWidth = 1.5;
      fyctx.strokeRect(0.5, 0.5, 79, 79);
      fyctx.strokeRect(80.5, 80.5, 79, 79);
      for (let i = 0; i < 320; i++) {
        const x = (i * 71) % 160;
        const y = (i * 59 + ((i * 13) % 29)) % 160;
        fyctx.fillStyle = i % 4 === 0 ? 'rgba(148,163,184,0.06)' : 'rgba(0,0,0,0.22)';
        fyctx.fillRect(x, y, 2, 2);
      }
      this.factoryYardPattern = this.ctx.createPattern(fyard, 'repeat');
    }

    // 8. Brushed industrial factory steel/concrete slab floor (96x96)
    const ffloor = document.createElement('canvas');
    ffloor.width = 96;
    ffloor.height = 96;
    const ffctx = ffloor.getContext('2d');
    if (ffctx) {
      ffctx.strokeStyle = 'rgba(15,23,42,0.48)';
      ffctx.lineWidth = 1;
      ffctx.strokeRect(0.5, 0.5, 47, 47);
      ffctx.strokeRect(48.5, 48.5, 47, 47);
      ffctx.fillStyle = 'rgba(255,255,255,0.025)';
      ffctx.fillRect(2, 2, 44, 44);
      ffctx.fillStyle = 'rgba(245,158,11,0.04)';
      ffctx.fillRect(48, 0, 48, 3);
      this.factoryFloorPattern = this.ctx.createPattern(ffloor, 'repeat');
    }
  }

  private initWorld(seed: number): void {
    this.rng = createRng(seed ^ 0x51a7c3);
    this.map = generateMap(this.mapId, seed);
    this.map.pickups = filterPickupsByLootConfig(this.map.pickups, this.globalConfig.loot);
    this.navGrid = this.coopActive
      ? { cellSize: 120, cols: 0, rows: 0, blocked: new Uint8Array(0) }
      : buildNavGrid(this.map, 80);
    this.spawner = createSpawnerState(this.mapId);
    this.superBoss = createSuperBossState(this.mapId);
    this.companions = createCompanions(this.companionCount, this.map.playerSpawn, this.rng);
    this.matchTwist = rollMatchTwist(this.rng);
    this.chaosDirector = createChaosDirectorState(this.rng);
    this.supplyDrops = [];
    this.secretEscapeUnlocked = false;
    this.player = {
      floor: 0,
      x: this.map.playerSpawn.x,
      y: this.map.playerSpawn.y,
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
      flashlightOn: this.mapId !== 'factoria',
      battery: 84,
      planks: this.globalConfig.loot.plank ? 2 : 0,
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
      requiredPartIds: [...this.map.requiredPartIds],
      stolenResources: 0,
      requiredResources: this.mapId === 'factoria' ? 4 : 0,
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
    this.killers = this.coopActive ? [] : createInitialKillers(this.map, this.difficulty);
    // Apply 2-4 player online cooperative difficulty scaling
    if (this.coopActive && this.coopPlayerCount > 1) {
      const coop = getCoopBalance(this.coopPlayerCount);
      for (const k of this.killers) {
        k.maxHp = Math.round(k.maxHp * coop.killerHpMult);
        k.hp = k.maxHp;
        k.chaseSpeed = Math.round(k.chaseSpeed * coop.killerSpeedBonus);
      }
      this.superBoss.nextSpawnIn = Math.max(45, Math.round(this.superBoss.nextSpawnIn * coop.bossCountdownMult));
    }
    this.spells = [];
    this.noiseRipples = [];
    this.projectiles = [];
    this.bloodDecals = [];
    this.wallBreaches = [];
    this.workerClues = [];
    this.clueDropTimer = 4.5;
    const isNightmare = this.difficulty === 'pesadilla';
    this.factoryPowerOn = !isNightmare;
    if (isNightmare) {
      for (const b of this.map.breakers) {
        b.powered = false;
        b.outageTimer = 99999;
      }
      this.factoryPowerOutageTimer = 0;
    } else {
      const outageBase = this.difficulty === 'dificil' ? 72 : 360;
      const coopOutageMult = this.coopActive && this.coopPlayerCount > 1
        ? getCoopBalance(this.coopPlayerCount).bossCountdownMult
        : 1;
      this.factoryPowerOutageTimer = Math.round((outageBase + Math.floor(this.rng() * 30)) * coopOutageMult);
    }
    this.factoryClueLevel = 0;
    this.finalAlertTriggered = false;
    this.finalAlertActive = false;
    this.finalAlertTimer = 0;
    this.survivedSeconds = 0;
    this.barricadesBuilt = 0;
    this.blackoutsTriggered = 0;
    this.killersEliminated = 0;
    this.puzzlesSolved = 0;
    this.activePuzzleId = null;
    this.inventoryOpen = false;
    this.lastDayNumber = 1;
    this.cctvOpen = false;
    this.cctvIndex = 0;
    this.activeTerminalId = null;
    this.usingTabletCctv = false;
    this.cctvSignalQuality = this.mapId === 'selva' ? 46 : 98;
    this.superBossAlert = null;
    this.superBossAlertTimer = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.deathDelayTimer = 0;
    this.pendingDeathCause = null;
    this.spectating = false;
    this.spectateTargetId = null;
    this.killerTargets.clear();
    this.bossTarget = null;
    this.coopTotalKillersCount = 0;
    this.activePrompt = null;
    this.lightningFlash = 0;
    this.destelloFlash = 0;
    this.destelloSkyFlareTimer = 0;
    this.nextLightningTimer = 24;
    this.hideGraceTimer = 0;
    this.escapeAlarmTimer = 0;
    this.seenTips.clear();
    this.camX = this.player.x;
    this.camY = this.player.y;
    for (const p of this.particles) p.active = false;
    this.rebuildStaticMinimapCacheData();
    this.callbacks.onOpenPuzzle?.(null);
  }

  private getSurfacePatterns(): SurfacePatterns {
    return {
      asphaltPattern: this.asphaltPattern,
      grassPattern: this.grassPattern,
      jungleGroundPattern: this.jungleGroundPattern,
      dirtTrailPattern: this.dirtTrailPattern,
      woodPattern: this.woodPattern,
      jungleWoodPattern: this.jungleWoodPattern,
      tilePattern: this.tilePattern,
      factoryYardPattern: this.factoryYardPattern,
      factoryFloorPattern: this.factoryFloorPattern,
    };
  }

  private rebuildStaticMinimapCacheData(): void {
    this.cachedMinimapShelters = this.map.shelters.map((s) => ({
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      category: s.category,
      sector: s.sector,
      bounds: s.bounds,
      hasSecondFloor: s.hasSecondFloor,
      isCameraRoom: Boolean(s.isCameraRoom),
    }));
    this.cachedMinimapTerminals = this.map.cameraTerminals.map((t) => ({
      id: t.id,
      name: t.name,
      sector: t.sector,
      x: t.x,
      y: t.y,
    }));
    const ventById = new Map<string, VentNode>();
    for (const v of this.map.vents) ventById.set(v.id, v);
    this.cachedMinimapVentTunnels = this.map.ventTunnels
      .map((vt) => {
        if (vt.points && vt.points.length >= 2) return { points: vt.points };
        const a = ventById.get(vt.fromId);
        const b = ventById.get(vt.toId);
        if (!a || !b) return null;
        return { points: [{ x: a.x, y: a.y }, { x: b.x, y: b.y }] };
      })
      .filter((t): t is { points: { x: number; y: number }[] } => t !== null);
    const lr = this.map.shelters.find((s) => s.category === 'locker_room');
    this.cachedLockerRoomPos = lr
      ? { x: lr.bounds.x + lr.bounds.w * 0.5, y: lr.bounds.y + lr.bounds.h * 0.5 }
      : null;
  }

  private nextAnimFrame(): Promise<void> {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => resolve());
      } else {
        window.setTimeout(resolve, 16);
      }
    });
  }

  private async waitForFontsReady(timeoutMs = 1200): Promise<void> {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    if (!fonts?.ready) return;
    await Promise.race([
      fonts.ready.catch(() => undefined),
      new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
    ]);
  }

  /**
   * Frame-sliced async visual cache baker:
   * Pre-decodes tactical map JPG, bakes all 20 Floor-0 chunks + occupied Floor-1 chunks,
   * bakes all enemy/boss/pickup/badge sprites + static minimap canvas, and executes 1 GPU warm-up frame.
   */
  public async bakeVisualCachesAsync(
    onProgress?: (progress: number, stage: string) => void,
    startProgress = 0.08
  ): Promise<boolean> {
    const token = ++this.prepToken;
    this.preparingMatch = true;
    const isStale = () => token !== this.prepToken || this.destroyed;

    const report = (p: number, stage: string) => {
      if (!isStale()) onProgress?.(clamp(p, 0, 1), stage);
    };

    report(startProgress, 'Cargando fuentes y texturas del mapa...');
    await this.nextAnimFrame();
    if (isStale()) return false;

    const [, tacticalImg] = await Promise.all([
      this.waitForFontsReady(1200),
      preloadTacticalMapImage(this.mapId),
    ]);
    if (isStale()) return false;

    report(Math.max(startProgress, 0.24), 'Indexando geometría y colisiones...');
    prebuildSpatialWallIndex(this.map.walls);
    await this.nextAnimFrame();
    if (isStale()) return false;

    // Release previous match's offscreen tile canvases immediately to keep mobile RAM low
    disposeStaticMapCache(this.staticMapCache);
    const cache = createEmptyStaticMapCache(this.map, this.isMobileDevice);
    const patterns = this.getSurfacePatterns();
    const spawnTiles = getInitialSpawnTiles(cache, this.player.x, this.player.y);
    const totalTiles = spawnTiles.length;

    // Pre-bake the crisp 1.0x tile ring around player spawn (~16 MB VRAM total, zero blur on mobile!)
    let doneTiles = 0;
    let sliceStart = performance.now();
    for (let i = 0; i < spawnTiles.length; i++) {
      if (isStale()) {
        disposeStaticMapCache(cache);
        return false;
      }
      const t = spawnTiles[i];
      bakeFloor0Chunk(cache, this.map, patterns, t.col, t.row);
      doneTiles++;
      const frac = 0.26 + (doneTiles / Math.max(1, totalTiles)) * 0.5;
      if (performance.now() - sliceStart >= 7 || doneTiles === totalTiles) {
        report(frac, `Renderizando mapa (${doneTiles}/${totalTiles})...`);
        await this.nextAnimFrame();
        sliceStart = performance.now();
      }
    }
    if (isStale()) {
      disposeStaticMapCache(cache);
      return false;
    }

    report(0.8, 'Pre-dibujando enemigos, jefes y objetos...');
    this.entitySprites = bakeEntitySpriteCache(this.map, this.superBoss.name);
    await this.nextAnimFrame();
    if (isStale()) {
      disposeStaticMapCache(cache);
      return false;
    }

    report(0.9, 'Renderizando mapa táctico...');
    cache.staticMinimapCanvas = bakeStaticMinimapCanvas(this.map, tacticalImg);
    this.staticMapCache = cache;
    await this.nextAnimFrame();
    if (isStale()) return false;

    // GPU Warm-up frame at actual player spawn camera so textures are resident before control is handed over
    report(0.96, 'Sincronizando iluminación y GPU...');
    this.camX = this.player.x;
    this.camY = this.player.y;
    this.render();
    await this.nextAnimFrame();
    if (isStale()) return false;

    report(1, 'Mapa y enemigos listos');
    return true;
  }

  /**
   * Prepares a full single-player match asynchronously during the unskippable loading/cinematic screen.
   */
  public async prepareMatchAsync(
    opts: {
      mapId: MapId;
      difficulty: DifficultyLevel;
      companionCount: number;
      seed?: number;
    },
    onProgress?: (progress: number, stage: string) => void
  ): Promise<boolean> {
    this.preparingMatch = true;
    this.audio.setAmbientActive(false, 0);
    this.mapId = opts.mapId;
    this.difficulty = opts.difficulty;
    this.companionCount = clamp(Math.floor(opts.companionCount), 0, 2);

    onProgress?.(0.05, 'Generando mundo y rutas IA...');
    await this.nextAnimFrame();
    if (this.destroyed) return false;

    const seed = opts.seed ?? Math.floor(Math.random() * 899999 + 100000);
    this.initWorld(seed);
    return this.bakeVisualCachesAsync(onProgress, 0.16);
  }

  /**
   * Activates a match that was already prepared by `prepareMatchAsync` in <1ms with zero frame-1 stall.
   */
  public activatePreparedMatch(fromUserGesture = true): void {
    this.preparingMatch = false;
    if (fromUserGesture) {
      this.audio.unlock();
    }
    this.clearInputs();
    this.setMode('playing');
    if (fromUserGesture) {
      this.audio.setAmbientActive(true, 0.25);
      window.setTimeout(() => {
        if (this.mode === 'playing') {
          this.audio.playPurgeSiren();
        }
      }, 120);
    }
    this.showBanner(
      this.mapId === 'factoria'
        ? 'La Factoría · Desactiva la puerta de entrada'
        : this.mapId === 'selva'
          ? 'La Selva · Reúne las piezas del bote'
          : 'Vecindario · Reúne las piezas del auto',
      3.4
    );
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.canvas.focus();
    this.flushHudSnapshot();
  }

  /**
   * Initializes Cooperative Multiplayer world data immediately on `onGameStarted` so incoming
   * WebSocket snapshots & world events apply cleanly while the unskippable loading screen bakes chunks.
   */
  public initCoopWorldImmediate(
    seed: number,
    mapId: MapId,
    difficulty: DifficultyLevel,
    playerCount: number,
    localId: string,
    localName: string,
    isHost: boolean,
    players: LobbyPlayerInfo[] = []
  ): void {
    this.preparingMatch = true;
    this.coopActive = true;
    this.coopPlayerCount = Math.max(1, Math.min(4, playerCount));
    this.coopIsHost = isHost;
    this.coopLocalId = localId;
    this.coopLocalName = localName || 'Superviviente';
    this.remotePlayers.clear();
    this.killerTargets.clear();
    this.bossTarget = null;
    this.coopTotalKillersCount = 0;
    this.spectating = false;
    this.spectateTargetId = null;
    this.difficulty = difficulty;
    this.mapId = mapId;
    this.companionCount = 0;
    this.initWorld(seed);

    const myIdx = Math.max(0, players.findIndex((pl) => pl.id === localId));
    const offsets: [number, number][] = [
      [0, 0],
      [22, 0],
      [-22, 0],
      [0, 22],
    ];
    const [ox, oy] = offsets[myIdx % offsets.length];
    this.player.x += ox;
    this.player.y += oy;
    resolveEntityAgainstWorld(
      this.player,
      this.map.walls,
      this.map.doorways,
      this.map.width,
      this.map.height,
      0.02
    );
    this.camX = this.player.x;
    this.camY = this.player.y;
    this.clearInputs();

    for (let i = 0; i < players.length; i++) {
      const pl = players[i];
      if (!pl.id || pl.id === localId) continue;
      const [rx, ry] = offsets[i % offsets.length];
      this.upsertRemotePlayer({
        id: pl.id,
        name: pl.name,
        skinId: pl.skinId,
        x: this.player.x - ox + rx,
        y: this.player.y - oy + ry,
        facing: 0,
        floor: this.player.floor,
        hp: this.player.maxHp,
        maxHp: this.player.maxHp,
        flashlightOn: true,
        sprinting: false,
        inVent: false,
        hiding: false,
        weapon: 'none',
        swinging: false,
        alive: true,
        walkCycle: 0,
      });
    }
  }

  public activateCoopMatch(): void {
    this.activatePreparedMatch(true);
    const bal = getCoopBalance(this.coopPlayerCount);
    this.showBanner(`COOP ${this.coopPlayerCount}P · ${bal.label.toUpperCase()}`, 3.2);
    this.flushHudSnapshot();
  }

  private ensureSyncVisualCaches(): void {
    if (
      this.staticMapCache &&
      this.staticMapCache.mapId === this.map.mapId &&
      this.staticMapCache.seed === this.map.seed
    ) {
      return;
    }
    disposeStaticMapCache(this.staticMapCache);
    prebuildSpatialWallIndex(this.map.walls);
    const tacticalImg = getPreloadedTacticalMapImage(this.mapId);
    this.staticMapCache = bakeAllStaticChunksSync(
      this.map,
      this.getSurfacePatterns(),
      this.isMobileDevice,
      tacticalImg
    );
    this.entitySprites = bakeEntitySpriteCache(this.map, this.superBoss.name);
  }

  public setDifficulty(diff: DifficultyLevel): void {
    this.difficulty = diff;
    if (this.mode === 'title') {
      this.killers = createInitialKillers(this.map, diff);
    }
  }

  public setMapId(id: MapId): void {
    if (this.mapId === id) return;
    this.mapId = id;
    if (this.mode === 'title') {
      this.initWorld(Math.floor(Date.now() % 100000) + 1337);
      this.pushHudSnapshot(true);
    }
  }

  public setCompanionCount(count: number): void {
    this.companionCount = clamp(Math.floor(count), 0, 2);
  }

  public setInventoryOpen(open: boolean): void {
    if (this.mode !== 'playing') {
      this.inventoryOpen = false;
      return;
    }
    this.inventoryOpen = open;
    if (open) {
      this.clearInputs();
    } else {
      this.canvas.focus();
    }
  }

  public useInventorySlot(slot: InventorySlotId): void {
    if (this.mode !== 'playing' || this.spectating) return;
    this.audio.unlock();
    const res = useInventoryItem(this.player, slot);
    if (res.toggleFlashlight) {
      this.triggerFlashlightToggle();
    } else if (res.openTabletCctv) {
      this.inventoryOpen = false;
      this.triggerCctvToggle();
    } else if (res.activatedMapLight) {
      this.audio.playPowerToggle(true);
    } else if (res.used) {
      this.audio.playPickup();
    }
    if (this.coopActive && (res.activatedMapLight || res.used)) {
      this.callbacks.onCoopWorldEvent?.({
        kind: 'item_used',
        itemKind: res.activatedMapLight ? 'map_light' : slot,
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        floor: this.player.floor,
        playerName: this.coopLocalName,
      });
    }
    if (res.banner) {
      this.showBanner(res.banner, 2.4);
    }
    this.pushHudSnapshot(true);
  }

  public panActiveCamera(dx: number, dy: number): void {
    if (!this.cctvOpen) return;
    const cam = this.map.cameras[this.cctvIndex];
    if (!cam) return;
    panCameraNode(cam, dx, dy);
  }

  public setGlobalConfig(config: GlobalGameConfig): void {
    this.globalConfig = {
      keybinds: { ...DEFAULT_GLOBAL_CONFIG.keybinds, ...config.keybinds },
      loot: { ...DEFAULT_GLOBAL_CONFIG.loot, ...config.loot },
      skinId: config.skinId,
      showIntroCinematic: config.showIntroCinematic !== false,
      sensitivity: clamp(config.sensitivity ?? 1, 0.4, 2.2),
    };
    if (this.mode === 'title') {
      this.initWorld(this.map.seed);
      this.pushHudSnapshot(true);
    }
  }

  public startCoopGame(
    seed: number,
    mapId: MapId,
    difficulty: DifficultyLevel,
    playerCount: number,
    localId: string,
    localName: string,
    isHost: boolean,
    players: LobbyPlayerInfo[] = []
  ): void {
    this.coopActive = true;
    this.coopPlayerCount = Math.max(1, Math.min(4, playerCount));
    this.coopIsHost = isHost;
    this.coopLocalId = localId;
    this.coopLocalName = localName || 'Superviviente';
    this.remotePlayers.clear();
    this.killerTargets.clear();
    this.bossTarget = null;
    this.coopTotalKillersCount = 0;
    this.spectating = false;
    this.spectateTargetId = null;
    this.difficulty = difficulty;
    // In online coop, disable AI bots so human players form the squad
    this.startNewGame(seed, true, mapId, 0);

    // Offset initial spawn slightly per squad slot and resolve against walls so no teammate can spawn stuck
    const myIdx = Math.max(0, players.findIndex((pl) => pl.id === localId));
    const offsets: [number, number][] = [
      [0, 0],
      [22, 0],
      [-22, 0],
      [0, 22],
    ];
    const [ox, oy] = offsets[myIdx % offsets.length];
    this.player.x += ox;
    this.player.y += oy;
    resolveEntityAgainstWorld(
      this.player,
      this.map.walls,
      this.map.doorways,
      this.map.width,
      this.map.height,
      0.02
    );
    this.camX = this.player.x;
    this.camY = this.player.y;
    this.clearInputs();

    for (let i = 0; i < players.length; i++) {
      const pl = players[i];
      if (!pl.id || pl.id === localId) continue;
      const [rx, ry] = offsets[i % offsets.length];
      this.upsertRemotePlayer({
        id: pl.id,
        name: pl.name,
        skinId: pl.skinId,
        x: this.player.x - ox + rx,
        y: this.player.y - oy + ry,
        facing: 0,
        floor: this.player.floor,
        hp: this.player.maxHp,
        maxHp: this.player.maxHp,
        flashlightOn: true,
        sprinting: false,
        inVent: false,
        hiding: false,
        weapon: 'none',
        swinging: false,
        alive: true,
        walkCycle: 0,
      });
    }

    const bal = getCoopBalance(this.coopPlayerCount);
    this.showBanner(`COOP ${this.coopPlayerCount}P · ${bal.label.toUpperCase()}`, 3.2);
  }

  public clearCoopSession(): void {
    this.coopActive = false;
    this.coopPlayerCount = 1;
    this.coopIsHost = true;
    this.remotePlayers.clear();
    this.killerTargets.clear();
    this.bossTarget = null;
    this.coopTotalKillersCount = 0;
    this.spectating = false;
    this.spectateTargetId = null;
  }

  private getAliveRemotePlayers(): (RemotePlayerSync & {
    targetX: number;
    targetY: number;
    targetFacing: number;
    swingTimer?: number;
  })[] {
    const out: (RemotePlayerSync & {
      targetX: number;
      targetY: number;
      targetFacing: number;
      swingTimer?: number;
    })[] = [];
    for (const rp of this.remotePlayers.values()) {
      if (rp.alive) out.push(rp);
    }
    return out;
  }

  private getSpectatedRemotePlayer() {
    if (!this.spectating) return null;
    const alive = this.getAliveRemotePlayers();
    if (alive.length === 0) return null;
    const found = this.spectateTargetId ? alive.find((r) => r.id === this.spectateTargetId) : null;
    const target = found ?? alive[0];
    this.spectateTargetId = target.id;
    return target;
  }

  public cycleSpectateTarget(dir: 1 | -1 = 1): void {
    if (!this.spectating) return;
    const alive = this.getAliveRemotePlayers();
    if (alive.length <= 1) return;
    const idx = alive.findIndex((r) => r.id === this.spectateTargetId);
    const nextIdx = (idx === -1 ? 0 : idx + dir + alive.length) % alive.length;
    this.spectateTargetId = alive[nextIdx].id;
    this.pushHudSnapshot(true);
  }

  public markRemotePlayerDead(id: string): void {
    const rp = this.remotePlayers.get(id);
    if (rp) {
      rp.alive = false;
      rp.hp = 0;
    }
    if (this.spectating && this.spectateTargetId === id) {
      const next = this.getAliveRemotePlayers()[0];
      if (next) {
        this.spectateTargetId = next.id;
      } else {
        this.spectating = false;
        this.spectateTargetId = null;
        this.finishRun('caught', null, this.pendingDeathCause ?? 'Equipo eliminado');
      }
      this.pushHudSnapshot(true);
    }
  }

  public handleCoopTeamWiped(cause: string): void {
    if (!this.coopActive || this.mode !== 'playing') return;
    this.spectating = false;
    this.spectateTargetId = null;
    this.deathDelayTimer = 0;
    this.finishRun('caught', null, cause || this.pendingDeathCause || 'Equipo eliminado');
  }

  public applyCoopWorldEvent(event: WorldEventPayload, fromId?: string): void {
    if (!this.coopActive) return;
    if (event.kind === 'pickup_taken' && event.targetId) {
      const pk = this.map.pickups.find((p) => p.id === event.targetId);
      if (pk && !pk.collected) {
        pk.collected = true;
        pk.respawnTimer =
          pk.kind === 'code_note' || pk.kind === 'tablet_cctv' || pk.kind === 'escape_part' || pk.kind === 'car_key'
            ? 0
            : 100;
        if (pk.kind === 'escape_part') {
          const res = collectEscapePart(this.player, pk.partId ?? pk.id);
          if (res.collectedNow) {
            this.audio.playEscapeFanfare();
            this.showBanner(`Equipo: ${pk.label ?? 'Pieza'} (${res.totalCollected}/${res.totalRequired})`, 2.4);
            this.checkAndTriggerFinalAlert();
            this.pushHudSnapshot(true);
          }
        } else if (pk.kind === 'code_note') {
          this.player.hasCodeNote = true;
          this.player.discoveredCode = this.map.securityCode;
          this.showBanner(`Equipo encontró Código · ${this.map.securityCode}`, 2.6);
          this.pushHudSnapshot(true);
        } else if (pk.kind === 'car_key' && pk.carId && !this.player.carKeyIds.includes(pk.carId)) {
          this.player.carKeyIds.push(pk.carId);
          this.pushHudSnapshot(true);
        }
      }
    } else if (event.kind === 'killer_killed' && event.targetId) {
      const idx = this.killers.findIndex((k) => k.id === event.targetId);
      if (idx >= 0) {
        const k = this.killers[idx];
        this.killers.splice(idx, 1);
        this.killersEliminated++;
        this.addBloodDecal(k.x, k.y, k.floor, 22);
        this.spawnParticles(k.x, k.y, k.floor, 18, 'blood', '#991b1b', 180);
      }
    } else if (event.kind === 'puzzle_solved' && event.targetId) {
      const node = this.map.puzzles.find((pz) => pz.id === event.targetId);
      if (node && !node.solved) {
        node.solved = true;
        this.puzzlesSolved++;
        if (node.kind === 'circuits') this.player.hasCircuitsSolved = true;
        else if (node.kind === 'keypad') this.player.hasKeypadSolved = true;
        else if (node.kind === 'wires') this.player.hasWiresSolved = true;
        else if (node.kind === 'sequence') this.player.hasSequenceSolved = true;
        else if (node.kind === 'frequency') this.player.hasFrequencySolved = true;
        if (!this.secretEscapeUnlocked && isSecretEscapeReady(this.player)) {
          this.secretEscapeUnlocked = true;
          this.map.secretEscape.activeThisSession = true;
          this.map.secretEscape.unlocked = true;
          this.audio.playPurgeSiren();
          this.trauma = Math.min(1, this.trauma + 0.35);
          this.showBanner(`SALIDA SECRETA REVELADA · ${this.map.secretEscape.name.toUpperCase()}`, 4.8);
        } else {
          this.showBanner(`Equipo completó: ${node.title}`, 2.2);
        }
        this.checkAndTriggerFinalAlert();
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'resource_stash_taken' && event.targetId) {
      const st = this.map.stations.find((s) => s.id === event.targetId);
      if (st && !st.collected) {
        st.collected = true;
        this.player.stolenResources = this.map.stations.filter(
          (s) => s.kind === 'resource_stash' && s.collected
        ).length;
        this.audio.playEscapeFanfare();
        this.spawnParticles(st.x, st.y, st.floor, 16, 'spark', '#facc15', 150);
        this.showBanner(
          `Equipo: ${st.label} (${this.player.stolenResources}/${this.player.requiredResources})`,
          2.4
        );
        this.checkAndTriggerFinalAlert();
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'evac_signal_activated') {
      if (!this.player.hasSignalActivated) {
        this.player.hasSignalActivated = true;
        this.audio.playEscapeFanfare();
        this.showBanner('Equipo desactivó cierre · Cámaras', 2.6);
        this.checkAndTriggerFinalAlert();
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'power_plant_restarted') {
      const nextOn = Boolean(event.amount);
      this.factoryPowerOn = nextOn;
      for (const b of this.map.breakers) {
        b.powered = nextOn;
        b.outageTimer = nextOn ? 0 : 9999;
      }
      this.audio.playPowerToggle(nextOn);
      this.showBanner(nextOn ? 'Equipo activó Planta Eléctrica' : 'Equipo apagó Planta Eléctrica', 2.2);
      this.pushHudSnapshot(true);
    } else if (event.kind === 'escape_part_installed') {
      const inst = installEscapeParts(this.player);
      if (inst.installedNow > 0) {
        this.audio.playBarricadeBuild();
        this.showBanner(
          inst.allInstalled
            ? this.map.escapeKind === 'car'
              ? 'Equipo: Auto listo'
              : 'Equipo: Bote listo'
            : `Equipo instaló piezas (${inst.totalInstalled}/${inst.totalRequired})`,
          2.4
        );
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'locker_searched' && event.targetId) {
      const lk = this.map.lockers.find((l) => l.id === event.targetId);
      if (lk && !lk.searched) {
        lk.searched = true;
        if (lk.hasCarKeyId && !this.player.carKeyIds.includes(lk.hasCarKeyId)) {
          this.player.carKeyIds.push(lk.hasCarKeyId);
          this.audio.playPickup();
          this.showBanner('Equipo encontró llave de auto', 2.4);
          this.pushHudSnapshot(true);
        }
      }
    } else if (event.kind === 'supply_drop_taken' && event.targetId) {
      const drop = this.supplyDrops.find((d) => d.id === event.targetId);
      if (drop && !drop.collected) {
        drop.collected = true;
        this.showBanner('Equipo recogió suministros', 2.0);
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'team_escaped') {
      if (fromId) {
        this.remotePlayers.delete(fromId);
      }
      if (this.mode === 'playing') {
        const who = (event.playerName || 'Un compañero').toUpperCase();
        const route = event.targetId ? ` · ${event.targetId}` : '';
        this.audio.playEscapeFanfare();
        this.showBanner(`¡${who} ESCAPÓ${route}! AHORA TE TOCA A TI`, 4.2);
        this.pushHudSnapshot(true);
      }
    } else if (event.kind === 'door_barricade' && event.targetId) {
      const d = this.map.doorways.find((dr) => dr.id === event.targetId);
      if (d) {
        const hp = Math.max(0, Math.round(event.amount ?? 0));
        d.barricadeHp = hp;
        d.barricadeLevel = hp > 110 ? 2 : hp > 0 ? 1 : 0;
        d.maxBarricadeHp = d.barricadeLevel === 2 ? 175 : 110;
        if (hp > 0) {
          this.spawnParticles(d.x + d.w * 0.5, d.y + d.h * 0.5, d.floor, 8, 'wood', '#b45309', 100);
        }
      }
    } else if (event.kind === 'breaker_toggle' && event.targetId) {
      const br = this.map.breakers.find((b) => b.id === event.targetId);
      if (br) {
        br.powered = Boolean(event.amount);
        this.showBanner(br.powered ? `Luz · ${br.sector}` : `Apagón · ${br.sector}`, 1.8);
      }
    } else if (event.kind === 'player_died' && event.targetId) {
      this.markRemotePlayerDead(event.targetId);
    } else if (event.kind === 'melee_swing') {
      const actor = fromId ? this.remotePlayers.get(fromId) : undefined;
      if (actor) {
        const dur = event.weapon === 'machete' ? 0.18 : 0.22;
        actor.swinging = true;
        actor.swingDuration = dur;
        actor.swingTimer = dur;
        actor.swingDir = event.facing ?? actor.facing;
      }
      if (event.x !== undefined && event.y !== undefined && dist(this.player.x, this.player.y, event.x, event.y) < 700) {
        this.audio.playBatSwing();
      }
    } else if (event.kind === 'weapon_fire') {
      const fx = event.x ?? 0;
      const fy = event.y ?? 0;
      const facing = event.facing ?? 0;
      const fl: FloorLevel = event.floor ?? 0;
      const wpn = event.weapon ?? 'pistol';
      const near = dist(this.player.x, this.player.y, fx, fy) < 1100;
      if (wpn === 'shotgun') {
        if (near) this.audio.playShotgunBlast();
        for (const off of [-0.16, -0.08, 0, 0.08, 0.16]) {
          const ang = facing + off;
          this.projectiles.push({
            active: true,
            floor: fl,
            x: fx,
            y: fy,
            prevX: fx,
            prevY: fy,
            vx: Math.cos(ang) * 1100,
            vy: Math.sin(ang) * 1100,
            life: 0.45,
            damage: 0,
            fromOwner: 'remote',
          });
        }
        this.spawnParticles(fx, fy, fl, 10, 'spark', '#fb923c', 200);
      } else if (wpn === 'crossbow') {
        if (near) this.audio.playBatSwing();
        this.projectiles.push({
          active: true,
          floor: fl,
          x: fx,
          y: fy,
          prevX: fx,
          prevY: fy,
          vx: Math.cos(facing) * 1320,
          vy: Math.sin(facing) * 1320,
          life: 0.85,
          damage: 0,
          fromOwner: 'remote',
          isBolt: true,
        });
        this.spawnParticles(fx, fy, fl, 4, 'spark', '#e2e8f0', 120);
      } else {
        if (near) this.audio.playGunshot();
        const speed = wpn === 'rifle' ? 1480 : 1240;
        this.projectiles.push({
          active: true,
          floor: fl,
          x: fx,
          y: fy,
          prevX: fx,
          prevY: fy,
          vx: Math.cos(facing) * speed,
          vy: Math.sin(facing) * speed,
          life: wpn === 'rifle' ? 0.78 : 0.68,
          damage: 0,
          fromOwner: 'remote',
        });
        this.spawnParticles(fx, fy, fl, 6, 'spark', '#fbbf24', 180);
      }
      this.emitNoise(fx, fy, fl, wpn === 'crossbow' ? 130 : 780, wpn === 'crossbow' ? 'player' : 'gunshot');
    } else if (event.kind === 'destello_used') {
      const dx = event.x ?? this.player.x;
      const dy = event.y ?? this.player.y;
      const fl: FloorLevel = event.floor ?? 0;
      launchDestello(
        { ...this.player, hasFlash: true, flashCharges: 1 },
        this.killers,
        this.superBoss
      );
      this.player.enemyBlindTimer = 10;
      this.destelloFlash = 1.0;
      this.destelloSkyFlareTimer = 1.65;
      this.destelloFlareOrigin = { x: dx, y: dy };
      this.trauma = Math.min(1, this.trauma + 0.25);
      this.audio.playDestello();
      this.spawnParticles(dx, dy, fl, 24, 'spark', '#f8fafc', 230);
      const who = event.playerName ? `${event.playerName.toUpperCase()} LANZÓ ` : '';
      this.showBanner(`${who}DESTELLO · ENEMIGOS CEGADOS 10s`, 3.0);
      this.pushHudSnapshot(true);
    } else if (event.kind === 'item_used') {
      const ix = event.x ?? this.player.x;
      const iy = event.y ?? this.player.y;
      const fl: FloorLevel = event.floor ?? 0;
      if (event.itemKind === 'map_light') {
        this.player.mapLightTime = Math.max(this.player.mapLightTime, 25);
        this.audio.playPowerToggle(true);
        const who = event.playerName ? `${event.playerName.toUpperCase()} ACTIVÓ ` : '';
        this.showBanner(`${who}BENGALA · MAPA ILUMINADO`, 2.6);
        this.pushHudSnapshot(true);
      } else if (event.itemKind === 'medkit') {
        this.spawnParticles(ix, iy, fl, 12, 'spark', '#4ade80', 140);
      }
    } else if (event.kind === 'wall_breach' && event.targetId && event.x !== undefined && event.y !== undefined) {
      const fl: FloorLevel = event.floor ?? 0;
      const wallObj = this.map.walls.find((w) => w.id === event.targetId);
      if (carveWallBreach(this.map.walls, event.targetId, event.x, event.y, 80)) {
        unblockNavGridAt(this.navGrid, event.x, event.y, 92);
        rebakeDirtyChunks(
          this.staticMapCache,
          this.map,
          this.getSurfacePatterns(),
          fl,
          event.x - 90,
          event.y - 90,
          180,
          180
        );
      }
      if (wallObj) {
        this.wallBreaches.push(createWallBreach(wallObj, event.x, event.y, 120, 0, this.realTime));
        if (this.wallBreaches.length > 44) this.wallBreaches.shift();
      }
      this.audio.playWallBreach();
      const dToBreach = dist(this.camX, this.camY, event.x, event.y);
      if (dToBreach < 1500) {
        this.trauma = Math.min(1, this.trauma + clamp((1 - dToBreach / 1500) * 0.8, 0.15, 0.8));
      }
      this.spawnParticles(event.x, event.y, fl, 24, 'wood', '#94a3b8', 220);
    } else if (event.kind === 'boss_stomp' && event.x !== undefined && event.y !== undefined) {
      const d = dist(this.camX, this.camY, event.x, event.y);
      if (d < 1550) {
        const localTremor = clamp((1 - d / 1550) * Math.max(0.25, event.amount ?? 0.65), 0.08, 0.72);
        this.audio.playGiantStomp(localTremor);
        this.trauma = Math.min(1, this.trauma + localTremor * 0.34);
      }
    }
  }

  public upsertRemotePlayer(state: RemotePlayerSync): void {
    if (!state.id || state.id === this.coopLocalId) return;
    const existing = this.remotePlayers.get(state.id);
    if (!existing) {
      this.remotePlayers.set(state.id, {
        ...state,
        targetX: state.x,
        targetY: state.y,
        targetFacing: state.facing,
        history: [{ t: performance.now(), x: state.x, y: state.y, f: state.facing }],
      });
    } else {
      const hist = existing.history ?? (existing.history = []);
      hist.push({ t: performance.now(), x: state.x, y: state.y, f: state.facing });
      if (hist.length > 12) hist.shift();
      existing.name = state.name;
      existing.skinId = state.skinId;
      existing.targetX = state.x;
      existing.targetY = state.y;
      existing.targetFacing = state.facing;
      existing.floor = state.floor;
      existing.hp = state.hp;
      existing.maxHp = state.maxHp;
      existing.flashlightOn = state.flashlightOn;
      existing.sprinting = state.sprinting;
      existing.inVent = state.inVent;
      existing.hiding = state.hiding;
      existing.weapon = state.weapon;
      existing.swingDuration = state.swingDuration ?? (state.weapon === 'machete' ? 0.18 : 0.22);
      if (state.swingDir !== undefined) existing.swingDir = state.swingDir;
      if (state.swinging && !(existing.swingTimer && existing.swingTimer > 0)) {
        existing.swingTimer = existing.swingDuration;
      }
      existing.swinging = Boolean(state.swinging || (existing.swingTimer && existing.swingTimer > 0));
      existing.muzzleFlash = Boolean(state.muzzleFlash);
      existing.paused = Boolean(state.paused);
      existing.alive = state.alive;
      existing.walkCycle = state.walkCycle ?? existing.walkCycle ?? 0;
    }
  }

  public removeRemotePlayer(id: string): void {
    this.remotePlayers.delete(id);
  }

  public getLocalPlayerSyncState(): RemotePlayerSync {
    return {
      id: this.coopLocalId,
      name: this.coopLocalName,
      skinId: this.globalConfig.skinId,
      x: Math.round(this.player.x * 10) / 10,
      y: Math.round(this.player.y * 10) / 10,
      facing: Math.round(this.player.facing * 100) / 100,
      floor: this.player.floor,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      flashlightOn: this.player.flashlightOn,
      sprinting: this.player.sprinting,
      inVent: this.player.inVent,
      hiding: this.player.hidingSpotId !== null,
      weapon: this.player.equippedWeapon,
      swinging: this.player.meleeSwingTimer > 0,
      swingDir: Math.round(this.player.meleeSwingDir * 100) / 100,
      swingDuration: this.player.equippedWeapon === 'machete' ? 0.18 : 0.22,
      muzzleFlash: this.player.muzzleFlashTimer > 0,
      paused: this.mode === 'paused',
      alive:
        (this.mode === 'playing' || this.mode === 'paused' || this.preparingMatch) &&
        !this.spectating &&
        this.deathDelayTimer <= 0 &&
        this.player.hp > 0,
      walkCycle: Math.round(this.player.walkCycle * 100) / 100,
    };
  }

  public getHostWorldSnapshot(): WorldSnapshotPayload {
    return {
      survivedSeconds: Math.round(this.survivedSeconds * 10) / 10,
      killers: this.killers.map((k) => ({
        id: k.id,
        x: Math.round(k.x),
        y: Math.round(k.y),
        facing: Math.round(k.facing * 100) / 100,
        floor: k.floor,
        hp: Math.round(k.hp),
        state: k.state,
        inVent: k.inVent,
      })),
      superBoss: {
        active: this.superBoss.active,
        warningActive: this.superBoss.warningActive,
        x: Math.round(this.superBoss.x),
        y: Math.round(this.superBoss.y),
        facing: Math.round(this.superBoss.facing * 100) / 100,
        floor: this.superBoss.floor,
        countdown: Math.round(this.superBoss.nextSpawnIn),
      },
    };
  }

  public applyServerWorldSnapshot(snap: WorldSnapshotPayload): void {
    if (!this.coopActive) return;
    this.survivedSeconds = snap.survivedSeconds;
    if (snap.totalKillersCount !== undefined) {
      this.coopTotalKillersCount = snap.totalKillersCount;
    } else {
      this.coopTotalKillersCount = snap.killers.length;
    }

    const byId = this.snapKillerById;
    byId.clear();
    for (let i = 0; i < snap.killers.length; i++) {
      byId.set(snap.killers[i].id, snap.killers[i]);
    }
    const existingIds = this.snapExistingIds;
    existingIds.clear();
    for (let i = this.killers.length - 1; i >= 0; i--) {
      const k = this.killers[i];
      const s = byId.get(k.id);
      if (!s) {
        this.killers.splice(i, 1);
        this.killerTargets.delete(k.id);
        this.killerTargetAge.delete(k.id);
        continue;
      }
      existingIds.add(k.id);
      if (Math.hypot(s.x - k.x, s.y - k.y) > 280) {
        k.x = s.x;
        k.y = s.y;
        k.facing = s.facing;
      }
      const existingTarget = this.killerTargets.get(k.id);
      if (existingTarget) {
        existingTarget.x = s.x;
        existingTarget.y = s.y;
        existingTarget.vx = s.vx ?? 0;
        existingTarget.vy = s.vy ?? 0;
        existingTarget.facing = s.facing;
      } else {
        this.killerTargets.set(k.id, {
          x: s.x,
          y: s.y,
          vx: s.vx ?? 0,
          vy: s.vy ?? 0,
          facing: s.facing,
        });
      }
      this.killerTargetAge.set(k.id, 0);
      k.vx = s.vx ?? 0;
      k.vy = s.vy ?? 0;
      k.floor = s.floor;
      k.hp = s.hp;
      if (s.maxHp) k.maxHp = s.maxHp;
      k.state = s.state as typeof k.state;
      k.inVent = Boolean(s.inVent);
    }

    // Add newly spawned or newly-in-AoI killers from the authoritative server snapshot
    for (const s of snap.killers) {
      if (existingIds.has(s.id)) continue;
      const spawned: Killer = {
        id: s.id,
        name: s.name ?? 'Asesino',
        archetype: s.archetype ?? 'acechador',
        category: s.category ?? 'killer',
        floor: s.floor,
        x: s.x,
        y: s.y,
        vx: s.vx ?? 0,
        vy: s.vy ?? 0,
        radius: s.radius ?? 14.5,
        facing: s.facing,
        hp: s.hp,
        maxHp: s.maxHp ?? Math.max(100, s.hp),
        walkCycle: 0,
        baseSpeed: 118,
        chaseSpeed: 196,
        visionRange: 380,
        visionHalfAngle: 0.72,
        hearingMultiplier: 1,
        state: s.state as Killer['state'],
        stateTimer: 0,
        stunTimer: 0,
        downedTimer: 0,
        patrolPoints: [{ x: s.x, y: s.y }],
        patrolIndex: 0,
        targetPos: null,
        targetDoorId: null,
        targetBreakerId: null,
        attackCooldown: 0,
        spellCooldown: 0,
        sabotageCooldown: 0,
        stairCooldown: 0,
        windupProgress: 0,
        hitFlash: 0,
        hasAttackToken: false,
        stuckTimer: 0,
        lastPos: { x: s.x, y: s.y },
        alertSirenCooldown: 0,
        pathWaypoints: [],
        pathRecalcTimer: 0,
        inVent: Boolean(s.inVent),
        activeVentId: null,
        ownsCarId: null,
        downedByCar: false,
        downedReviveTimer: 0,
        memory: {
          lastSeenPos: null,
          lastSeenFloor: 0,
          lastSeenAge: 99,
          lastHeardPos: null,
          lastHeardFloor: 0,
          lastHeardAge: 99,
          knownBarricadeIds: [],
          checkedShelters: [],
          aggressionBoost: 1,
          sawPlayerHideSpotId: null,
        },
      };
      this.killers.push(spawned);
      this.killerTargets.set(s.id, {
        x: s.x,
        y: s.y,
        vx: s.vx ?? 0,
        vy: s.vy ?? 0,
        facing: s.facing,
      });
    }

    const wasBossActive = this.superBoss.active;
    const wasBossWarn = this.superBoss.warningActive;
    this.superBoss.active = snap.superBoss.active;
    this.superBoss.warningActive = snap.superBoss.warningActive;
    if (!wasBossActive || Math.hypot(snap.superBoss.x - this.superBoss.x, snap.superBoss.y - this.superBoss.y) > 280) {
      this.superBoss.x = snap.superBoss.x;
      this.superBoss.y = snap.superBoss.y;
      this.superBoss.facing = snap.superBoss.facing;
    }
    this.bossTargetAge = 0;
    this.bossTarget = snap.superBoss.active
      ? {
          x: snap.superBoss.x,
          y: snap.superBoss.y,
          vx: snap.superBoss.vx ?? 0,
          vy: snap.superBoss.vy ?? 0,
          facing: snap.superBoss.facing,
        }
      : null;
    this.superBoss.floor = snap.superBoss.floor;
    this.superBoss.nextSpawnIn = snap.superBoss.countdown;

    if (!wasBossWarn && snap.superBoss.warningActive) {
      this.superBossAlert =
        this.superBoss.kind === 'gigante'
          ? 'EL GIGANTE SE APROXIMA'
          : this.superBoss.kind === 'camioneta'
            ? 'LA CAMIONETA SE APROXIMA'
            : 'EL CHAMÁN SE APROXIMA';
      this.superBossAlertTimer = 14;
      this.audio.playPurgeSiren();
    } else if (!wasBossActive && snap.superBoss.active) {
      this.superBossAlert = this.superBoss.name.toUpperCase();
      this.superBossAlertTimer = 45;
      if (this.superBoss.kind === 'chaman') this.audio.playShamanCurse();
      else this.audio.playGiantStomp(0.85);
    } else if (wasBossActive && !snap.superBoss.active) {
      this.superBossAlert = null;
      this.superBossAlertTimer = 0;
    }

    if (snap.spells) {
      this.spells = snap.spells.map((s) => ({
        active: true,
        floor: s.floor,
        x: s.x,
        y: s.y,
        vx: s.vx,
        vy: s.vy,
        radius: s.radius,
        life: 1.5,
        damage: 0,
        appliesCurse: s.appliesCurse,
        color: s.color,
        casterName: s.casterName,
      }));
    }

    if (snap.projectiles) {
      let hasRemote = false;
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        if (this.projectiles[i].fromOwner === 'remote') {
          this.projectiles.splice(i, 1);
          hasRemote = true;
        }
      }
      if (snap.projectiles.length > 0 || hasRemote) {
        for (let i = 0; i < snap.projectiles.length; i++) {
          const sp = snap.projectiles[i];
          if (sp.ownerId && sp.ownerId === this.coopLocalId) continue;
          this.projectiles.push({
            active: true,
            floor: sp.floor,
            x: sp.x,
            y: sp.y,
            prevX: sp.prevX,
            prevY: sp.prevY,
            vx: sp.vx,
            vy: sp.vy,
            life: 0.35,
            damage: 0,
            fromOwner: 'remote',
            isBolt: sp.isBolt,
          });
        }
      }
    }

    if (snap.fx) {
      if (snap.fx.enemyBlindTimer > this.player.enemyBlindTimer) {
        this.player.enemyBlindTimer = snap.fx.enemyBlindTimer;
      }
      if (snap.fx.mapLightTimer > this.player.mapLightTime) {
        this.player.mapLightTime = snap.fx.mapLightTimer;
      }
      if (snap.fx.destelloFlareTimer > 0 && this.destelloSkyFlareTimer <= 0.1) {
        this.destelloSkyFlareTimer = snap.fx.destelloFlareTimer;
        this.destelloFlareOrigin = { x: snap.fx.destelloX, y: snap.fx.destelloY };
        this.destelloFlash = Math.max(this.destelloFlash, 0.85);
      }
    }

    if (snap.matchTwistId) {
      this.matchTwist = MATCH_TWISTS.find((m) => m.id === snap.matchTwistId) ?? this.matchTwist;
    }

    if (snap.activeChaosEvent !== undefined && this.chaosDirector) {
      const prevEv = this.chaosDirector.activeEvent;
      const nextEv = snap.activeChaosEvent;
      this.chaosDirector.activeEvent = nextEv;
      if (nextEv && nextEv.id !== prevEv?.id) {
        this.showBanner(nextEv.title.toUpperCase(), 3.4);
        if (nextEv.id === 'blood_frenzy' || nextEv.id === 'decoy_siren') {
          this.audio.playPurgeSiren();
          if (nextEv.id === 'decoy_siren' && nextEv.x !== undefined && nextEv.y !== undefined) {
            this.emitNoise(nextEv.x, nextEv.y, 0, 2000, 'siren');
          }
        } else if (nextEv.id === 'radar_jam') {
          this.audio.playCctvStatic();
        } else if (nextEv.id === 'light_surge') {
          this.audio.playPowerToggle(true);
        } else {
          this.audio.playFactoryAlert();
        }
        this.pushHudSnapshot(true);
      } else if (!nextEv && prevEv) {
        this.pushHudSnapshot(true);
      }
    }

    if (snap.supplyDrops) {
      const prevIds = new Set(this.supplyDrops.map((d) => d.id));
      for (const d of snap.supplyDrops) {
        if (!prevIds.has(d.id)) {
          this.emitNoise(d.x, d.y, 0, 1400, 'escape_alarm');
          this.spawnParticles(d.x, d.y, 0, 24, 'spark', '#f59e0b', 180);
        }
      }
      this.supplyDrops = snap.supplyDrops;
    }

    if (snap.doorways && snap.doorways.length > 0) {
      const doorMap = new Map(snap.doorways.map((d) => [d.id, d]));
      for (const d of this.map.doorways) {
        const sd = doorMap.get(d.id);
        if (!sd) continue;
        d.barricadeHp = sd.barricadeHp;
        d.maxBarricadeHp = sd.maxBarricadeHp;
        d.barricadeLevel = sd.barricadeLevel;
      }
    }

    if (snap.breakers && snap.breakers.length > 0) {
      const brMap = new Map(snap.breakers.map((b) => [b.id, b]));
      for (const b of this.map.breakers) {
        const sb = brMap.get(b.id);
        if (sb) b.powered = sb.powered;
      }
    }

    if (snap.collectedPickupIds) {
      const collectedSet = new Set(snap.collectedPickupIds);
      for (const pk of this.map.pickups) {
        const nowCollected = collectedSet.has(pk.id);
        if (nowCollected && !pk.collected) {
          pk.collected = true;
          pk.respawnTimer = 0;
          if (pk.kind === 'escape_part') {
            collectEscapePart(this.player, pk.partId ?? pk.id);
          } else if (pk.kind === 'code_note') {
            this.player.hasCodeNote = true;
            this.player.discoveredCode = this.map.securityCode;
          } else if (pk.kind === 'car_key' && pk.carId && !this.player.carKeyIds.includes(pk.carId)) {
            this.player.carKeyIds.push(pk.carId);
          }
        }
      }
    }

    if (snap.solvedPuzzleIds) {
      const solvedSet = new Set(snap.solvedPuzzleIds);
      let anyNewPuzzle = false;
      for (const pz of this.map.puzzles) {
        if (solvedSet.has(pz.id) && !pz.solved) {
          pz.solved = true;
          this.puzzlesSolved++;
          anyNewPuzzle = true;
          if (pz.kind === 'circuits') this.player.hasCircuitsSolved = true;
          else if (pz.kind === 'keypad') this.player.hasKeypadSolved = true;
          else if (pz.kind === 'wires') this.player.hasWiresSolved = true;
          else if (pz.kind === 'sequence') this.player.hasSequenceSolved = true;
          else if (pz.kind === 'frequency') this.player.hasFrequencySolved = true;
        }
      }
      if (anyNewPuzzle) {
        if (!this.secretEscapeUnlocked && isSecretEscapeReady(this.player)) {
          this.secretEscapeUnlocked = true;
          this.map.secretEscape.activeThisSession = true;
          this.map.secretEscape.unlocked = true;
          this.audio.playPurgeSiren();
          this.showBanner(`SALIDA SECRETA REVELADA · ${this.map.secretEscape.name.toUpperCase()}`, 4.8);
        }
        this.checkAndTriggerFinalAlert();
        this.pushHudSnapshot(true);
      }
    }

    if (snap.collectedStationIds) {
      const stSet = new Set(snap.collectedStationIds);
      let anyNewSt = false;
      for (const st of this.map.stations) {
        if (stSet.has(st.id) && !st.collected) {
          st.collected = true;
          anyNewSt = true;
        }
      }
      const nextStolen = this.map.stations.filter(
        (s) => s.kind === 'resource_stash' && s.collected
      ).length;
      if (anyNewSt || nextStolen !== this.player.stolenResources) {
        this.player.stolenResources = nextStolen;
        this.checkAndTriggerFinalAlert();
        this.pushHudSnapshot(true);
      }
    }

    if (snap.searchedLockerIds) {
      const lkSet = new Set(snap.searchedLockerIds);
      let anyKey = false;
      for (const lk of this.map.lockers) {
        if (lkSet.has(lk.id) && !lk.searched) {
          lk.searched = true;
          if (lk.hasCarKeyId && !this.player.carKeyIds.includes(lk.hasCarKeyId)) {
            this.player.carKeyIds.push(lk.hasCarKeyId);
            anyKey = true;
          }
        }
      }
      if (anyKey) this.pushHudSnapshot(true);
    }

    if (snap.installedPartIds && snap.installedPartIds.length > 0) {
      let anyInstalled = false;
      for (const pid of snap.installedPartIds) {
        if (!this.player.collectedPartIds.includes(pid)) {
          this.player.collectedPartIds.push(pid);
        }
        if (!this.player.installedPartIds.includes(pid)) {
          this.player.installedPartIds.push(pid);
          anyInstalled = true;
        }
      }
      if (anyInstalled) this.pushHudSnapshot(true);
    }

    if (snap.hasSignalActivated && !this.player.hasSignalActivated) {
      this.player.hasSignalActivated = true;
      this.checkAndTriggerFinalAlert();
      this.pushHudSnapshot(true);
    }

    if (
      this.mapId === 'factoria' &&
      snap.factoryPowerOn !== undefined &&
      snap.factoryPowerOn !== this.factoryPowerOn
    ) {
      this.factoryPowerOn = snap.factoryPowerOn;
      for (const b of this.map.breakers) {
        b.powered = this.factoryPowerOn;
        b.outageTimer = this.factoryPowerOn ? 0 : 9999;
      }
      this.pushHudSnapshot(true);
    }
  }

  public applyServerPlayerDamaged(dmg: PlayerDamagedPayload): void {
    if (!this.coopActive || this.deathDelayTimer > 0 || isPlayerSafelyHidden(this.player)) return;
    if (this.player.inVent && dmg.kind !== 'curse') {
      this.player.inVent = false;
      this.player.activeVentId = null;
    }
    this.player.hp = Math.max(0, this.player.hp - dmg.damage);
    this.player.invulnTimer = dmg.kind === 'boss' ? 1.1 : 0.85;
    this.player.hitFlash = dmg.kind === 'boss' ? 0.6 : 0.45;
    if (dmg.knockX || dmg.knockY) {
      this.player.vx += dmg.knockX ?? 0;
      this.player.vy += dmg.knockY ?? 0;
    }
    if (dmg.weakened) {
      this.player.weakenedTimer = Math.max(this.player.weakenedTimer, 10);
      this.player.hp = Math.min(45, Math.max(18, this.player.hp));
    }
    if (dmg.cursed) {
      this.player.cursedTimer = Math.max(this.player.cursedTimer, 14);
      this.player.stamina = Math.max(0, this.player.stamina - 35);
      this.audio.playShamanCurse();
    }
    this.cctvOpen = false;
    this.inventoryOpen = false;
    this.closePuzzle();
    this.trauma = Math.min(1, this.trauma + (dmg.kind === 'boss' ? 1 : 0.72));
    this.audio.playPlayerHit();
    this.spawnParticles(this.player.x, this.player.y, this.player.floor, 18, 'blood', '#b91c1c', 185);
    this.addBloodDecal(this.player.x, this.player.y, this.player.floor, 16);

    if (dmg.killed || this.player.hp <= 0) {
      this.player.hp = 0;
      this.deathDelayTimer = 0.6;
      this.pendingDeathCause = dmg.cause;
      this.showBanner(`CAÍSTE ANTE ${dmg.cause.toUpperCase()}`, 2.2);
    } else if (dmg.kind === 'boss') {
      this.showBanner(`Herido · ${dmg.hitNumber ?? 1}/2`, 2.2);
    } else {
      this.showBanner(`-${dmg.damage} PV · ${dmg.cause.toUpperCase()}`, 1.8);
    }
    this.pushHudSnapshot(true);
  }

  public startNewGame(
    customSeed?: number,
    fromUserGesture = true,
    forcedMapId?: MapId,
    forcedCompanions?: number
  ): void {
    if (forcedMapId) this.mapId = forcedMapId;
    if (forcedCompanions !== undefined) this.companionCount = clamp(Math.floor(forcedCompanions), 0, 2);
    if (fromUserGesture) {
      this.audio.unlock();
    }
    const seed = customSeed ?? Math.floor(Math.random() * 899999 + 100000);
    this.initWorld(seed);
    this.ensureSyncVisualCaches();
    this.preparingMatch = false;
    this.clearInputs();
    this.setMode('playing');
    if (fromUserGesture) {
      this.audio.setAmbientActive(true, 0.25);
      // Defer siren synthesis slightly so the first gameplay frames & HUD mount stay 60fps on mobile
      window.setTimeout(() => {
        if (this.mode === 'playing') {
          this.audio.playPurgeSiren();
        }
      }, 120);
    }
    this.showBanner(
      this.mapId === 'factoria'
        ? 'La Factoría · Desactiva la puerta de entrada'
        : this.mapId === 'selva'
          ? 'La Selva · Reúne las piezas del bote'
          : 'Vecindario · Reúne las piezas del auto',
      3.4
    );
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.canvas.focus();
    this.pushHudSnapshot(true);
  }

  public togglePause(): void {
    if (this.mode === 'playing') {
      this.clearInputs();
      this.cctvOpen = false;
      this.inventoryOpen = false;
      this.activeTerminalId = null;
      this.usingTabletCctv = false;
      this.closePuzzle();
      this.setMode('paused');
      this.audio.setAmbientActive(false, 0);
      this.audio.suspend();
      this.pushHudSnapshot(true);
    } else if (this.mode === 'paused') {
      this.clearInputs();
      this.setMode('playing');
      this.audio.resume();
      this.audio.setAmbientActive(true, 0.25);
      this.canvas.focus();
      this.pushHudSnapshot(true);
    }
  }

  public returnToTitle(): void {
    this.prepToken++;
    this.preparingMatch = false;
    this.clearInputs();
    this.cctvOpen = false;
    this.activeTerminalId = null;
    this.usingTabletCctv = false;
    this.setMode('title');
    this.audio.setAmbientActive(false, 0);
    this.pushHudSnapshot(true);
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.toggleMute();
    this.pushHudSnapshot(true);
  }

  public setTouchMove(dx: number, dy: number): void {
    this.touchMoveVec.x = clamp(dx, -1, 1);
    this.touchMoveVec.y = clamp(dy, -1, 1);
    if (Math.hypot(dx, dy) > 0.15) {
      this.pointerActive = false;
    }
  }

  public setTouchSprint(held: boolean): void {
    this.touchSprintHeld = held;
  }

  public triggerFlashlightToggle(): void {
    if (this.mode !== 'playing' || this.spectating || this.player.hidingSpotId) return;
    this.audio.unlock();
    if (this.player.battery <= 0.5) {
      this.player.flashlightOn = false;
      this.showBanner('SIN BATERÍA', 1.6);
      return;
    }
    this.player.flashlightOn = !this.player.flashlightOn;
    this.audio.playFlashlightClick();
    this.pushHudSnapshot(true);
  }

  public selectWeapon(w: WeaponKind): void {
    if (this.mode !== 'playing' || this.spectating || this.cctvOpen) return;
    this.audio.unlock();
    const res = selectWeaponSlot(this.player, w);
    if (res.switched) {
      this.audio.playFlashlightClick();
    }
    if (res.banner) {
      this.showBanner(res.banner, 1.9);
    }
    this.pushHudSnapshot(true);
  }

  public triggerReload(): void {
    if (
      this.mode !== 'playing' ||
      this.spectating ||
      this.cctvOpen ||
      this.activePuzzleId !== null ||
      this.inventoryOpen ||
      this.deathDelayTimer > 0
    ) {
      return;
    }
    this.audio.unlock();
    if (this.player.reloadTimer > 0) return;

    if (canReloadWeapon(this.player)) {
      if (startWeaponReload(this.player)) {
        this.audio.playReload();
        this.pushHudSnapshot(true);
      }
      return;
    }

    if (this.player.equippedWeapon === 'pistol' && this.player.pistolMag < this.player.pistolMagSize) {
      this.audio.playEmptyClick();
      this.showBanner('Sin munición', 1.4);
    } else if (this.player.equippedWeapon === 'shotgun' && this.player.shotgunMag < this.player.shotgunMagSize) {
      this.audio.playEmptyClick();
      this.showBanner('Sin cartuchos', 1.4);
    } else if (this.player.equippedWeapon === 'rifle' && this.player.rifleMag < this.player.rifleMagSize) {
      this.audio.playEmptyClick();
      this.showBanner('Sin balas de rifle', 1.4);
    } else if (this.player.equippedWeapon === 'crossbow' && this.player.crossbowMag < this.player.crossbowMagSize) {
      this.audio.playEmptyClick();
      this.showBanner('Sin virotes', 1.4);
    }
  }

  public cycleWeapon(step: 1 | -1 = 1): void {
    if (this.mode !== 'playing' || this.spectating || this.cctvOpen || this.activePuzzleId !== null || this.inventoryOpen) return;
    this.audio.unlock();
    const available: WeaponKind[] = [];
    if (this.player.hasBat && this.player.batUses > 0) available.push('bat');
    if (this.player.hasAxe && this.player.axeUses > 0) available.push('axe');
    if (this.player.hasPistol) available.push('pistol');
    if (this.player.hasShotgun) available.push('shotgun');
    if (this.player.hasMachete && this.player.macheteUses > 0) available.push('machete');
    if (this.player.hasRifle) available.push('rifle');
    if (this.player.hasCrossbow) available.push('crossbow');
    if (this.player.hasFlash && this.player.flashCharges > 0) available.push('flash');
    if (available.length === 0) return;
    const idx = available.indexOf(this.player.equippedWeapon);
    if (idx === -1) {
      this.selectWeapon(available[0]);
      return;
    }
    const nextIdx = (idx + step + available.length) % available.length;
    this.selectWeapon(available[nextIdx]);
  }

  public triggerAttack(): void {
    if (
      this.mode !== 'playing' ||
      this.spectating ||
      this.cctvOpen ||
      this.activePuzzleId !== null ||
      this.inventoryOpen ||
      this.deathDelayTimer > 0
    ) {
      return;
    }
    this.audio.unlock();

    if (this.player.hidingSpotId) {
      return;
    }

    // Realistic vent physics: player CANNOT attack or inflict damage while inside a ventilation duct!
    if (this.player.inVent) {
      this.showTipOnce('vent_no_attack', 'Sal del ducto para atacar', 1.6);
      return;
    }

    if (this.player.reloadTimer > 0) {
      return;
    }

    if (this.player.equippedWeapon === 'none') {
      if (this.player.hasMachete && this.player.macheteUses > 0) this.player.equippedWeapon = 'machete';
      else if (this.player.hasAxe && this.player.axeUses > 0) this.player.equippedWeapon = 'axe';
      else if (this.player.hasBat && this.player.batUses > 0) this.player.equippedWeapon = 'bat';
      else if (this.player.hasRifle) this.player.equippedWeapon = 'rifle';
      else if (this.player.hasShotgun) this.player.equippedWeapon = 'shotgun';
      else if (this.player.hasPistol) this.player.equippedWeapon = 'pistol';
      else if (this.player.hasCrossbow) this.player.equippedWeapon = 'crossbow';
      else {
        this.showTipOnce('no_weapon', 'Sin arma', 1.6);
        return;
      }
    }

    if (this.player.attackCooldown > 0) return;
    const dmgMult = this.matchTwist?.playerDamageMult ?? 1;

    // MELEE WEAPONS: BAT (22 uses), AXE (18 uses), MACHETE (28 uses — rapid wide cleave!)
    if (
      this.player.equippedWeapon === 'bat' ||
      this.player.equippedWeapon === 'axe' ||
      this.player.equippedWeapon === 'machete'
    ) {
      const meleeKind = this.player.equippedWeapon;
      const isAxe = meleeKind === 'axe';
      const isMachete = meleeKind === 'machete';
      const staminaCost = isAxe ? 13 : isMachete ? 8 : 10;
      if (this.player.stamina < staminaCost) return;
      this.player.attackCooldown = isAxe ? 0.56 : isMachete ? 0.34 : 0.46;
      this.player.meleeSwingTimer = isMachete ? 0.18 : 0.22;
      this.player.meleeSwingDir = this.player.facing;
      this.player.stamina = Math.max(0, this.player.stamina - staminaCost);
      this.audio.playBatSwing();
      this.emitNoise(this.player.x, this.player.y, this.player.floor, isAxe ? 225 : isMachete ? 165 : 190, 'player');
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'melee_swing',
          x: Math.round(this.player.x),
          y: Math.round(this.player.y),
          facing: Math.round(this.player.facing * 100) / 100,
          floor: this.player.floor,
          weapon: meleeKind,
        });
      }

      const reach = isMachete ? 104 : isAxe ? 96 : 88;
      const arcHalf = isMachete ? 1.48 : 1.24;
      const dmg = Math.round((isAxe ? 78 : isMachete ? 58 : 46) * dmgMult);
      const knock = isAxe ? 400 : isMachete ? 290 : 340;
      const stun = isAxe ? 2.8 : isMachete ? 1.9 : 2.4;

      let hitAny = false;
      for (let i = this.killers.length - 1; i >= 0; i--) {
        const k = this.killers[i];
        if (!canPlayerDamageKiller(this.player, k, this.map)) continue;
        const d = dist(this.player.x, this.player.y, k.x, k.y);
        if (d <= reach + k.radius) {
          const angToKiller = Math.atan2(k.y - this.player.y, k.x - this.player.x);
          const diff = Math.abs(normalizeAngle(angToKiller - this.player.facing));
          if (
            (diff <= arcHalf || d < 42) &&
            hasUnobstructedMeleePath(
              this.player.x,
              this.player.y,
              k.x,
              k.y,
              this.map.walls,
              this.map.doorways,
              this.player.floor
            )
          ) {
            const knockX = Math.cos(angToKiller) * knock;
            const knockY = Math.sin(angToKiller) * knock;
            const res = applyDamageToKiller(k, dmg, knockX, knockY, stun);
            hitAny = true;
            if (this.coopActive) {
              this.callbacks.onCoopWorldEvent?.({ kind: 'killer_hit', targetId: k.id, amount: dmg });
            }
            this.spawnParticles(k.x, k.y, k.floor, isAxe ? 22 : isMachete ? 18 : 15, 'blood', '#b91c1c', 195);
            this.addBloodDecal(k.x, k.y, k.floor, 15 + Math.random() * 9);
            if (res.killed) {
              this.handleKillerEliminated(i, k);
            }
          }
        }
      }

      // Allow defending against traitorous companions (strictly blocked while inside a vent or through walls!)
      if (!this.player.inVent) {
        for (const c of this.companions) {
          if (!c.alive || !c.betrayed || c.floor !== this.player.floor) continue;
          const d = dist(this.player.x, this.player.y, c.x, c.y);
          if (d <= reach + c.radius) {
            const ang = Math.atan2(c.y - this.player.y, c.x - this.player.x);
            if (
              (Math.abs(normalizeAngle(ang - this.player.facing)) <= arcHalf || d < 42) &&
              hasUnobstructedMeleePath(
                this.player.x,
                this.player.y,
                c.x,
                c.y,
                this.map.walls,
                this.map.doorways,
                this.player.floor
              )
            ) {
              hitAny = true;
              c.vx += Math.cos(ang) * 280;
              c.vy += Math.sin(ang) * 280;
              const res = damageCompanion(c, Math.round((isAxe ? 72 : isMachete ? 58 : 46) * dmgMult));
              this.spawnParticles(c.x, c.y, c.floor, 14, 'blood', '#b91c1c', 170);
              if (res.died) {
                this.showBanner(`TRAIDOR ${c.name.toUpperCase()} NEUTRALIZADO`, 2.4);
              }
            }
          }
        }

        if (this.superBoss.active && this.superBoss.floor === this.player.floor) {
          const db = dist(this.player.x, this.player.y, this.superBoss.x, this.superBoss.y);
          if (
            db <= reach + this.superBoss.radius &&
            hasUnobstructedMeleePath(
              this.player.x,
              this.player.y,
              this.superBoss.x,
              this.superBoss.y,
              this.map.walls,
              this.map.doorways,
              this.player.floor
            )
          ) {
            hitAny = true;
            this.spawnParticles(this.superBoss.x, this.superBoss.y, this.superBoss.floor, 12, 'spark', '#fbbf24', 180);
            this.audio.playBatImpact();
            this.showTipOnce('boss_immune', 'Sin efecto', 1.6);
          }
        }
      }

      if (hitAny) {
        this.audio.playBatImpact();
        this.hitstopTimer = isAxe ? 0.07 : isMachete ? 0.045 : 0.055;
        this.trauma = Math.min(1, this.trauma + (isAxe ? 0.44 : isMachete ? 0.3 : 0.35));
        const dur = consumeMeleeDurability(this.player, meleeKind);
        if (dur.broke) {
          this.audio.playWeaponBreak();
          this.spawnParticles(this.player.x, this.player.y, this.player.floor, 16, 'wood', '#d97706', 160);
          this.showBanner(isAxe ? 'Hacha rota' : isMachete ? 'Machete roto' : 'Bate roto', 2.0);
        }
      }
      this.pushHudSnapshot(true);
      return;
    }

    // PISTOL 9MM (10-Round Magazine + Reloadable Reserve!)
    if (this.player.equippedWeapon === 'pistol') {
      if (this.player.pistolMag <= 0) {
        if (this.player.pistolReserve > 0) {
          this.triggerReload();
        } else {
          this.player.attackCooldown = 0.25;
          this.audio.playEmptyClick();
          this.showBanner('Sin munición', 1.5);
        }
        return;
      }

      this.player.pistolMag--;
      this.player.ammo = this.player.pistolMag;
      this.player.attackCooldown = 0.32;
      this.player.muzzleFlashTimer = 0.09;
      this.trauma = Math.min(1, this.trauma + 0.25);
      this.audio.playGunshot();
      this.emitNoise(this.player.x, this.player.y, this.player.floor, 740, 'gunshot');

      const muzzleX = this.player.x + Math.cos(this.player.facing) * 20;
      const muzzleY = this.player.y + Math.sin(this.player.facing) * 20;
      const speed = 1240;
      this.projectiles.push({
        active: true,
        floor: this.player.floor,
        x: muzzleX,
        y: muzzleY,
        prevX: this.player.x,
        prevY: this.player.y,
        vx: Math.cos(this.player.facing) * speed,
        vy: Math.sin(this.player.facing) * speed,
        life: 0.68,
        damage: Math.round(64 * dmgMult),
        fromOwner: 'player',
        fromVent: this.player.inVent,
      });

      this.spawnParticles(muzzleX, muzzleY, this.player.floor, 6, 'spark', '#fbbf24', 180);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'weapon_fire',
          x: Math.round(muzzleX),
          y: Math.round(muzzleY),
          facing: Math.round(this.player.facing * 100) / 100,
          floor: this.player.floor,
          weapon: 'pistol',
        });
      }
      this.player.vx -= Math.cos(this.player.facing) * 42;
      this.player.vy -= Math.sin(this.player.facing) * 42;
      this.pushHudSnapshot(true);
      return;
    }

    // SHOTGUN (5-Pellet Spread + 6-Shell Tube + Reloadable Reserve!)
    if (this.player.equippedWeapon === 'shotgun') {
      if (this.player.shotgunMag <= 0) {
        if (this.player.shotgunReserve > 0) {
          this.triggerReload();
        } else {
          this.player.attackCooldown = 0.28;
          this.audio.playEmptyClick();
          this.showBanner('Sin cartuchos', 1.5);
        }
        return;
      }

      this.player.shotgunMag--;
      this.player.attackCooldown = 0.66;
      this.player.muzzleFlashTimer = 0.13;
      this.trauma = Math.min(1, this.trauma + 0.42);
      this.audio.playShotgunBlast();
      this.emitNoise(this.player.x, this.player.y, this.player.floor, 880, 'gunshot');

      const muzzleX = this.player.x + Math.cos(this.player.facing) * 22;
      const muzzleY = this.player.y + Math.sin(this.player.facing) * 22;
      const offsets = [-0.16, -0.08, 0, 0.08, 0.16];
      for (const off of offsets) {
        const ang = this.player.facing + off;
        const speed = 1100;
        this.projectiles.push({
          active: true,
          floor: this.player.floor,
          x: muzzleX,
          y: muzzleY,
          prevX: this.player.x,
          prevY: this.player.y,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          life: 0.45,
          damage: Math.round(34 * dmgMult),
          fromOwner: 'player',
          fromVent: this.player.inVent,
        });
      }

      this.spawnParticles(muzzleX, muzzleY, this.player.floor, 12, 'spark', '#fb923c', 220);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'weapon_fire',
          x: Math.round(muzzleX),
          y: Math.round(muzzleY),
          facing: Math.round(this.player.facing * 100) / 100,
          floor: this.player.floor,
          weapon: 'shotgun',
        });
      }
      this.player.vx -= Math.cos(this.player.facing) * 90;
      this.player.vy -= Math.sin(this.player.facing) * 90;
      this.pushHudSnapshot(true);
      return;
    }

    // TACTICAL RIFLE (20-Round Mag, High Velocity, Fast Cadence!)
    if (this.player.equippedWeapon === 'rifle') {
      if (this.player.rifleMag <= 0) {
        if (this.player.rifleReserve > 0) {
          this.triggerReload();
        } else {
          this.player.attackCooldown = 0.24;
          this.audio.playEmptyClick();
          this.showBanner('Sin balas de rifle', 1.5);
        }
        return;
      }

      this.player.rifleMag--;
      this.player.attackCooldown = 0.17;
      this.player.muzzleFlashTimer = 0.08;
      this.trauma = Math.min(1, this.trauma + 0.22);
      this.audio.playGunshot();
      this.emitNoise(this.player.x, this.player.y, this.player.floor, 820, 'gunshot');

      const muzzleX = this.player.x + Math.cos(this.player.facing) * 26;
      const muzzleY = this.player.y + Math.sin(this.player.facing) * 26;
      const spread = (this.rng() - 0.5) * 0.04;
      const ang = this.player.facing + spread;
      const speed = 1480;
      this.projectiles.push({
        active: true,
        floor: this.player.floor,
        x: muzzleX,
        y: muzzleY,
        prevX: this.player.x,
        prevY: this.player.y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        life: 0.78,
        damage: Math.round(48 * dmgMult),
        fromOwner: 'player',
        fromVent: this.player.inVent,
      });

      this.spawnParticles(muzzleX, muzzleY, this.player.floor, 7, 'spark', '#fde047', 210);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'weapon_fire',
          x: Math.round(muzzleX),
          y: Math.round(muzzleY),
          facing: Math.round(ang * 100) / 100,
          floor: this.player.floor,
          weapon: 'rifle',
        });
      }
      this.player.vx -= Math.cos(this.player.facing) * 32;
      this.player.vy -= Math.sin(this.player.facing) * 32;
      this.pushHudSnapshot(true);
      return;
    }

    // SILENT CROSSBOW (5-Bolt Mag, High Precision & Damage, Nearly Silent!)
    if (this.player.equippedWeapon === 'crossbow') {
      if (this.player.crossbowMag <= 0) {
        if (this.player.crossbowReserve > 0) {
          this.triggerReload();
        } else {
          this.player.attackCooldown = 0.26;
          this.audio.playEmptyClick();
          this.showBanner('Sin virotes', 1.5);
        }
        return;
      }

      this.player.crossbowMag--;
      this.player.attackCooldown = 0.52;
      this.trauma = Math.min(1, this.trauma + 0.14);
      this.audio.playBatSwing();
      // Ultra-quiet stealth shot — does NOT alert the whole sector!
      this.emitNoise(this.player.x, this.player.y, this.player.floor, 130, 'player');

      const muzzleX = this.player.x + Math.cos(this.player.facing) * 22;
      const muzzleY = this.player.y + Math.sin(this.player.facing) * 22;
      const speed = 1320;
      this.projectiles.push({
        active: true,
        floor: this.player.floor,
        x: muzzleX,
        y: muzzleY,
        prevX: this.player.x,
        prevY: this.player.y,
        vx: Math.cos(this.player.facing) * speed,
        vy: Math.sin(this.player.facing) * speed,
        life: 0.85,
        damage: Math.round(98 * dmgMult),
        fromOwner: 'player',
        fromVent: this.player.inVent,
        isBolt: true,
      });

      this.spawnParticles(muzzleX, muzzleY, this.player.floor, 4, 'spark', '#e2e8f0', 120);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'weapon_fire',
          x: Math.round(muzzleX),
          y: Math.round(muzzleY),
          facing: Math.round(this.player.facing * 100) / 100,
          floor: this.player.floor,
          weapon: 'crossbow',
        });
      }
      this.pushHudSnapshot(true);
    } else if (this.player.equippedWeapon === 'flash') {
      if (this.player.flashCharges <= 0) {
        this.audio.playEmptyClick();
        this.showBanner('Sin cargas de Destello', 1.4);
        return;
      }
      const res = launchDestello(this.player, this.killers, this.superBoss);
      if (res.launched) {
        this.player.attackCooldown = 0.7;
        this.destelloFlash = 1.0;
        this.destelloSkyFlareTimer = 1.65;
        this.destelloFlareOrigin = { x: this.player.x, y: this.player.y };
        this.trauma = Math.min(1, this.trauma + 0.32);
        this.audio.playDestello();
        this.emitNoise(this.player.x, this.player.y, this.player.floor, 950, 'gunshot');
        this.spawnParticles(this.player.x, this.player.y, this.player.floor, 26, 'spark', '#f8fafc', 230);
        if (this.coopActive) {
          this.callbacks.onCoopWorldEvent?.({
            kind: 'destello_used',
            x: Math.round(this.player.x),
            y: Math.round(this.player.y),
            floor: this.player.floor,
            playerName: this.coopLocalName,
          });
        }
        this.showBanner('DESTELLO AL CIELO · ENEMIGOS CEGADOS 10s', 3.0);
        this.pushHudSnapshot(true);
      }
    }
  }

  private handleKillerEliminated(index: number, k: Killer): void {
    this.killers.splice(index, 1);
    this.killersEliminated++;
    if (this.coopActive) {
      this.callbacks.onCoopWorldEvent?.({
        kind: 'killer_killed',
        targetId: k.id,
        x: Math.round(k.x),
        y: Math.round(k.y),
      });
    }
    this.addBloodDecal(k.x, k.y, k.floor, 22);
    this.spawnParticles(k.x, k.y, k.floor, 22, 'blood', '#991b1b', 200);
    // During Blood Frenzy chaos event, defeated killers drop bonus supplies!
    if (this.chaosDirector?.activeEvent?.id === 'blood_frenzy') {
      this.map.pickups.push({
        id: `frenzy_loot_${Math.round(this.realTime * 10)}_${index}`,
        floor: k.floor,
        kind: this.rng() < 0.5 ? 'ammo' : 'medkit',
        x: k.x + 12,
        y: k.y + 8,
        amount: 6,
        collected: false,
        respawnTimer: 0,
      });
    }
    if (k.ownsCarId && !this.player.carKeyIds.includes(k.ownsCarId)) {
      const alreadyDropped = this.map.pickups.some(
        (pk) => pk.kind === 'car_key' && pk.carId === k.ownsCarId && !pk.collected
      );
      if (!alreadyDropped) {
        const car = this.map.cars.find((c) => c.id === k.ownsCarId);
        const carName = car?.name ?? 'Auto';
        this.map.pickups.push({
          id: `key_${k.ownsCarId}_${Math.round(this.realTime * 10)}`,
          floor: k.floor,
          kind: 'car_key',
          carId: k.ownsCarId,
          x: k.x,
          y: k.y,
          amount: 1,
          collected: false,
          respawnTimer: 0,
          label: `Llave · ${carName}`,
        });
        this.showBanner(`${k.name} soltó llave de ${carName}`, 2.6);
        scheduleKillerRespawn(this.spawner);
        return;
      }
    }
    scheduleKillerRespawn(this.spawner);
    this.showBanner(`${k.name} eliminado`, 1.8);
  }

  private findNearbyCameraTerminal(): CameraTerminal | null {
    for (const term of this.map.cameraTerminals) {
      if (term.floor !== this.player.floor) continue;
      if (dist(this.player.x, this.player.y, term.x, term.y) < 84) {
        return term;
      }
    }
    return null;
  }

  public triggerCctvToggle(): void {
    if (this.mode !== 'playing' || this.spectating) return;
    this.audio.unlock();

    if (this.cctvOpen) {
      this.cctvOpen = false;
      this.activeTerminalId = null;
      this.usingTabletCctv = false;
      this.audio.playCctvStatic();
      this.pushHudSnapshot(true);
      return;
    }

    // 1. Persistent Rechargeable Tablet CCTV (works anywhere if owned, unbroken, unplugged, and charged!)
    if (
      this.player.hasTablet &&
      !this.player.tabletBroken &&
      !this.player.tabletChargingOutletId &&
      this.player.tabletBattery > 1
    ) {
      this.cctvOpen = true;
      this.usingTabletCctv = true;
      this.activeTerminalId = null;
      this.audio.playCctvStatic();
      this.pushHudSnapshot(true);
      return;
    }

    // 2. Otherwise requires one of the 2 Camera Rooms with power ON
    const terminal = this.findNearbyCameraTerminal();
    if (!terminal) {
      if (this.player.hasTablet && this.player.tabletBroken) {
        this.showBanner('Tablet averiada', 2.0);
      } else if (this.player.hasTablet && this.player.tabletChargingOutletId) {
        this.showBanner(`Cargando · ${this.player.tabletChargingSector ?? ''}`, 2.0);
      } else if (this.player.hasTablet && this.player.tabletBattery <= 1) {
        this.showBanner('Tablet sin carga', 2.0);
      } else {
        this.showTipOnce('cctv_tip', 'Sin acceso a cámaras', 1.8);
      }
      return;
    }

    const sectorPower = this.getSectorPowerMap();
    if (!sectorPower[terminal.sector]) {
      this.audio.playCctvStatic();
      this.showBanner(`Sin luz · ${terminal.sector}`, 2.0);
      return;
    }

    this.cctvOpen = true;
    this.usingTabletCctv = false;
    this.activeTerminalId = terminal.id;
    this.audio.playCctvStatic();
    this.pushHudSnapshot(true);
  }

  public cycleCctv(delta: number): void {
    if (!this.cctvOpen || this.map.cameras.length === 0) return;
    this.audio.unlock();
    const n = this.map.cameras.length;
    this.cctvIndex = (this.cctvIndex + delta + n) % n;
    this.audio.playCctvStatic();
    this.pushHudSnapshot(true);
  }

  public selectCctv(idx: number): void {
    if (!this.cctvOpen) return;
    if (idx >= 0 && idx < this.map.cameras.length) {
      this.cctvIndex = idx;
      this.audio.playCctvStatic();
      this.pushHudSnapshot(true);
    }
  }

  public triggerInteract(): void {
    if (this.mode !== 'playing' || this.spectating || this.cctvOpen) return;
    this.audio.unlock();
    this.executeInteract(true);
  }

  public closePuzzle(): void {
    if (!this.activePuzzleId) return;
    this.activePuzzleId = null;
    this.callbacks.onOpenPuzzle?.(null);
    this.canvas.focus();
  }

  private allPuzzlesSolved(): boolean {
    return (
      this.player.hasCircuitsSolved &&
      this.player.hasKeypadSolved &&
      this.player.hasWiresSolved &&
      this.player.hasSequenceSolved &&
      this.player.hasFrequencySolved
    );
  }

  private areFactoryTasksDone(): boolean {
    return (
      this.player.hasSignalActivated &&
      this.player.stolenResources >= this.player.requiredResources
    );
  }

  private isEscapeReady(): boolean {
    return canTriggerEscape(this.player, this.map, this.areFactoryTasksDone());
  }

  private checkAndTriggerFinalAlert(): void {
    if (this.finalAlertTriggered) return;
    const readyForAlert =
      this.map.escapeKind === 'factory_gate'
        ? this.areFactoryTasksDone()
        : this.player.requiredPartIds.length > 0 &&
          this.player.collectedPartIds.length >= this.player.requiredPartIds.length;
    if (!readyForAlert) return;

    this.finalAlertTriggered = true;
    this.finalAlertActive = true;
    this.finalAlertTimer = 42;

    let targetPos = { x: this.player.x, y: this.player.y };
    for (const s of this.map.shelters) {
      if (pointInRect(this.player.x, this.player.y, s.bounds)) {
        targetPos = { x: s.bounds.x + s.bounds.w * 0.5, y: s.bounds.y + s.bounds.h * 0.5 };
        break;
      }
    }

    triggerFinalMissionGlobalAlert(this.killers, targetPos, this.player.floor);
    this.audio.playFactoryAlert();
    this.audio.playPurgeSiren();
    this.trauma = Math.min(1, this.trauma + 0.48);
    this.emitNoise(targetPos.x, targetPos.y, this.player.floor, 2200, 'escape_alarm');
    this.showBanner('ALERTA GENERAL', 4.2);
  }

  public completePuzzle(nodeId: string): void {
    const node = this.map.puzzles.find((pz) => pz.id === nodeId);
    if (!node || node.solved) {
      this.closePuzzle();
      return;
    }
    node.solved = true;
    this.puzzlesSolved++;
    if (this.coopActive) {
      this.callbacks.onCoopWorldEvent?.({ kind: 'puzzle_solved', targetId: nodeId });
    }
    if (node.kind === 'circuits') {
      this.player.hasCircuitsSolved = true;
      this.showBanner('Circuitos restaurados', 2.4);
    } else if (node.kind === 'keypad') {
      this.player.hasKeypadSolved = true;
      this.showBanner('Código verificado', 2.4);
    } else if (node.kind === 'wires') {
      this.player.hasWiresSolved = true;
      this.showBanner('Relé activo', 2.4);
    } else if (node.kind === 'sequence') {
      this.player.hasSequenceSolved = true;
      this.showBanner('Secuencia completa', 2.4);
    } else if (node.kind === 'frequency') {
      this.player.hasFrequencySolved = true;
      this.showBanner('Frecuencia sintonizada', 2.4);
    }
    this.audio.playEscapeFanfare();
    this.spawnParticles(node.x, node.y, node.floor, 18, 'spark', '#4ade80', 140);
    this.emitNoise(node.x, node.y, node.floor, 460, 'breaker');

    // EASTER EGG SECOND ENDING: Solving ALL 5 hidden puzzles reveals the secret escape route!
    if (!this.secretEscapeUnlocked && isSecretEscapeReady(this.player)) {
      this.secretEscapeUnlocked = true;
      this.map.secretEscape.activeThisSession = true;
      this.map.secretEscape.unlocked = true;
      this.audio.playPurgeSiren();
      this.trauma = Math.min(1, this.trauma + 0.35);
      this.showBanner(`SALIDA SECRETA REVELADA · ${this.map.secretEscape.name.toUpperCase()}`, 4.8);
    }

    this.closePuzzle();
    this.checkAndTriggerFinalAlert();
    this.pushHudSnapshot(true);
  }

  public triggerPuzzleMistake(nodeId: string): void {
    const node = this.map.puzzles.find((pz) => pz.id === nodeId);
    if (!node) return;
    this.audio.playPowerToggle(false);
    this.spawnParticles(node.x, node.y, node.floor, 16, 'spark', '#ef4444', 180);
    this.emitNoise(node.x, node.y, node.floor, 880, 'escape_alarm');
    this.showBanner('Cortocircuito', 1.8);
  }

  public getDebugSnapshot() {
    return {
      mode: this.mode,
      mapId: this.mapId,
      difficulty: this.difficulty,
      seed: this.map.seed,
      skinId: this.globalConfig.skinId,
      worldW: this.map.width,
      worldH: this.map.height,
      securityCode: this.map.securityCode,
      sheltersCount: this.map.shelters.length,
      puzzlesCount: this.map.puzzles.length,
      camerasCount: this.map.cameras.length,
      chargingOutletsCount: this.map.chargingOutlets.length,
      activePuzzleId: this.activePuzzleId,
      inventoryOpen: this.inventoryOpen,
      superBossKind: this.superBoss.kind,
      superBossActive: this.superBoss.active,
      superBossNextIn: Math.round(this.superBoss.nextSpawnIn),
      secretEscapeUnlocked: this.secretEscapeUnlocked,
      matchTwist: this.matchTwist?.id ?? 'niebla_toxica',
      activeChaosEvent: this.chaosDirector?.activeEvent?.id ?? null,
      supplyDropsCount: this.supplyDrops.filter((d) => !d.collected).length,
      companionsCount: this.companions.length,
      companions: this.companions.map((c) => ({
        id: c.id,
        name: c.name,
        alive: c.alive,
        betrayed: c.betrayed,
        hp: Math.round(c.hp),
      })),
      cityKillersCount: this.killers.filter((k) => k.category === 'killer').length,
      cultistsCount: this.killers.filter((k) => k.category === 'cultist').length,
      animalsCount: this.killers.filter((k) => k.category === 'animal').length,
      workersCount: this.killers.filter((k) => k.category === 'worker').length,
      wallBreachesCount: this.wallBreaches.length,
      wallsCount: this.map.walls.length,
      carsCount: this.map.cars.length,
      lockersCount: this.map.lockers.length,
      factoryPowerOn: this.factoryPowerOn,
      factoryClueLevel: Math.round(this.factoryClueLevel),
      finalAlertActive: this.finalAlertActive,
      ventsCount: this.map.vents.length,
      escapeRoutesCount: this.map.escapeRoutes.length,
      player: {
        x: Math.round(this.player.x),
        y: Math.round(this.player.y),
        floor: this.player.floor,
        hp: Math.round(this.player.hp),
        stamina: Math.round(this.player.stamina),
        battery: Math.round(this.player.battery),
        planks: this.player.planks,
        escapeKind: this.map.escapeKind,
        escapePartsCollected: this.player.collectedPartIds.length,
        escapePartsInstalled: this.player.installedPartIds.length,
        escapePartsTotal: this.player.requiredPartIds.length,
        stolenResources: this.player.stolenResources,
        requiredResources: this.player.requiredResources,
        inVent: this.player.inVent,
        drivingCarId: this.player.drivingCarId,
        carKeyIds: [...this.player.carKeyIds],
        hasTakenTabletEver: this.player.hasTakenTabletEver,
        spareBatteries: this.player.spareBatteries,
        medkits: this.player.medkits,
        mapLightCharges: this.player.mapLightCharges,
        hasBat: this.player.hasBat,
        batUses: this.player.batUses,
        hasAxe: this.player.hasAxe,
        axeUses: this.player.axeUses,
        hasPistol: this.player.hasPistol,
        pistolMag: this.player.pistolMag,
        pistolReserve: this.player.pistolReserve,
        hasShotgun: this.player.hasShotgun,
        shotgunMag: this.player.shotgunMag,
        shotgunReserve: this.player.shotgunReserve,
        hasMachete: this.player.hasMachete,
        macheteUses: this.player.macheteUses,
        hasRifle: this.player.hasRifle,
        rifleMag: this.player.rifleMag,
        rifleReserve: this.player.rifleReserve,
        hasCrossbow: this.player.hasCrossbow,
        crossbowMag: this.player.crossbowMag,
        crossbowReserve: this.player.crossbowReserve,
        hasFlash: this.player.hasFlash,
        flashCharges: this.player.flashCharges,
        enemyBlindTimer: Math.round(this.player.enemyBlindTimer * 10) / 10,
        reloading: this.player.reloadTimer > 0,
        ammo: this.player.ammo,
        equippedWeapon: this.player.equippedWeapon,
        hasCodeNote: this.player.hasCodeNote,
        hasCircuitsSolved: this.player.hasCircuitsSolved,
        hasKeypadSolved: this.player.hasKeypadSolved,
        hasWiresSolved: this.player.hasWiresSolved,
        hasSequenceSolved: this.player.hasSequenceSolved,
        hasFrequencySolved: this.player.hasFrequencySolved,
        hasSignalActivated: this.player.hasSignalActivated,
        hasTablet: this.player.hasTablet,
        tabletBattery: Math.round(this.player.tabletBattery),
        tabletBroken: this.player.tabletBroken,
        tabletSurgeCount: this.player.tabletSurgeCount,
        tabletChargingOutletId: this.player.tabletChargingOutletId,
        mapLightTime: Math.round(this.player.mapLightTime),
        weakenedTimer: Math.round(this.player.weakenedTimer),
        cursedTimer: Math.round(this.player.cursedTimer),
        hidingSpotId: this.player.hidingSpotId,
        flashlightOn: this.player.flashlightOn,
      },
      gamepadConnected: this.gamepadConnected,
      cctvOpen: this.cctvOpen,
      cctvSignalQuality: Math.round(this.cctvSignalQuality),
      cameraTerminals: this.map.cameraTerminals.length,
      stairsCount: this.map.stairs.length,
      activeKillers: this.coopActive
        ? Math.max(this.killers.length, this.coopTotalKillersCount)
        : this.killers.length,
      maxKillers: getMaxKillersForMap(this.mapId),
      survivedSeconds: Math.round(this.survivedSeconds * 10) / 10,
      killers: this.killers.map((k) => ({
        id: k.id,
        category: k.category,
        archetype: k.archetype,
        floor: k.floor,
        state: k.state,
        hp: k.hp,
        x: Math.round(k.x),
        y: Math.round(k.y),
      })),
      coopActive: this.coopActive,
      coopPlayerCount: this.coopPlayerCount,
      remotePlayerCount: this.remotePlayers.size,
      remotePlayers: Array.from(this.remotePlayers.values()).map((rp) => ({
        id: rp.id,
        name: rp.name,
        skinId: rp.skinId,
        x: Math.round(rp.x),
        y: Math.round(rp.y),
        floor: rp.floor,
        hp: rp.hp,
        weapon: rp.weapon,
        alive: rp.alive,
      })),
      barricadedDoorways: this.map.doorways
        .filter((d) => d.barricadeHp > 0)
        .map((d) => ({ id: d.id, hp: Math.round(d.barricadeHp), level: d.barricadeLevel })),
      doorways: this.map.doorways
        .filter((d) => d.floor === this.player.floor)
        .map((d) => ({
          id: d.id,
          x: Math.round(d.x + d.w * 0.5),
          y: Math.round(d.y + d.h * 0.5),
          hp: Math.round(d.barricadeHp),
        })),
      collectedPickupIds: this.map.pickups.filter((pk) => pk.collected).map((pk) => pk.id),
      pickups: this.map.pickups
        .filter((pk) => !pk.collected)
        .slice(0, 24)
        .map((pk) => ({ id: pk.id, kind: pk.kind, x: Math.round(pk.x), y: Math.round(pk.y), floor: pk.floor })),
    };
  }

  private setMode(next: GameModeState): void {
    this.mode = next;
    this.callbacks.onStateChange(next);
  }

  public clearInputs(): void {
    this.keysHeld.clear();
    this.justPressed.clear();
    this.touchMoveVec.x = 0;
    this.touchMoveVec.y = 0;
    this.touchSprintHeld = false;
  }

  private showBanner(text: string, duration = 2.6): void {
    this.statusBanner = text;
    this.statusBannerTimer = duration;
    this.pushHudSnapshot(true);
  }

  private showTipOnce(tipId: string, text: string, duration = 2.4): void {
    if (this.seenTips.has(tipId)) return;
    this.seenTips.add(tipId);
    this.showBanner(text, duration);
  }

  private addBloodDecal(x: number, y: number, floor: FloorLevel, radius: number): void {
    this.bloodDecals.push({
      floor,
      x,
      y,
      radius,
      angle: Math.random() * Math.PI * 2,
      alpha: 0.72,
    });
    if (this.bloodDecals.length > 56) {
      this.bloodDecals.shift();
    }
  }

  private setupListeners(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  public destroy(): void {
    this.destroyed = true;
    this.prepToken++;
    this.preparingMatch = false;
    disposeStaticMapCache(this.staticMapCache);
    this.staticMapCache = null;
    this.entitySprites = null;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.timeoutId !== null) window.clearTimeout(this.timeoutId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    this.resizeObserver?.disconnect();
    this.audio.suspend();
    if (this.canvas.parentElement === this.container) {
      this.container.removeChild(this.canvas);
    }
  }

  private handleResize(): void {
    const rect = this.container.getBoundingClientRect();
    this.viewW = Math.max(320, Math.floor(rect.width));
    this.viewH = Math.max(240, Math.floor(rect.height));
    // Responsive camera zoom: pulls camera back on small/mobile screens so players see much more of the world!
    this.cameraZoom = clamp(Math.min(this.viewW / 1180, this.viewH / 640), 0.58, 1.0);
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver === true;
    const coarse =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    this.isMobileDevice = coarse && Math.min(window.innerWidth, window.innerHeight) <= 900;
    if (!this.qualityInitialized) {
      this.qualityInitialized = true;
      this.qualityLevel = 0;
    }
    const rawDpr = window.devicePixelRatio || 1;
    this.dpr = isAutomated
      ? 1
      : this.isMobileDevice
        ? Math.min(rawDpr, 1.5)
        : Math.min(rawDpr, 1.5);
    this.dpr = Math.max(1, this.dpr * [1, 0.9, 0.8][this.qualityLevel]);

    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = this.qualityLevel > 1 ? 'low' : 'medium';

    const lightScale = (this.isMobileDevice ? 0.35 : 0.45) * [1, 0.85, 0.72][this.qualityLevel];
    this.lightCanvas.width = Math.max(240, Math.floor(this.viewW * lightScale));
    this.lightCanvas.height = Math.max(160, Math.floor(this.viewH * lightScale));
    this.rebuildVignetteCanvas();
  }

  private createRadialSprite(size: number, inner: string, mid: string, outer: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (g) {
      const r = size * 0.5;
      const grad = g.createRadialGradient(r, r, r * 0.08, r, r, r);
      grad.addColorStop(0, inner);
      grad.addColorStop(0.5, mid);
      grad.addColorStop(1, outer);
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
    }
    return c;
  }

  private rebuildVignetteCanvas(): void {
    this.vignetteCanvas.width = Math.max(200, Math.floor(this.viewW * 0.5));
    this.vignetteCanvas.height = Math.max(150, Math.floor(this.viewH * 0.5));
    const vctx = this.vignetteCanvas.getContext('2d');
    if (!vctx) return;
    const vw = this.vignetteCanvas.width;
    const vh = this.vignetteCanvas.height;
    vctx.clearRect(0, 0, vw, vh);
    const vig = vctx.createRadialGradient(vw * 0.5, vh * 0.5, vw * 0.24, vw * 0.5, vh * 0.5, vw * 0.74);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,3,6,0.68)');
    vctx.fillStyle = vig;
    vctx.fillRect(0, 0, vw, vh);
  }

  private onWindowBlur = (): void => {
    this.clearInputs();
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private isActionHeld(action: BindableAction): boolean {
    const bound = this.globalConfig.keybinds[action];
    for (const code of this.keysHeld) {
      if (matchesKeyboardCode(bound, code)) return true;
    }
    return false;
  }

  private wasActionJustPressed(action: BindableAction): boolean {
    const bound = this.globalConfig.keybinds[action];
    for (const code of this.justPressed) {
      if (matchesKeyboardCode(bound, code)) return true;
    }
    return false;
  }

  private isArrowReservedByCustomBind(arrowCode: string): boolean {
    const kb = this.globalConfig.keybinds;
    return (Object.values(kb) as string[]).includes(arrowCode);
  }

  private onWheel = (e: WheelEvent): void => {
    if (this.mode !== 'playing' || this.activePuzzleId !== null || this.inventoryOpen) return;
    const kb = this.globalConfig.keybinds;
    if (this.cctvOpen) {
      e.preventDefault();
      this.cycleCctv(e.deltaY > 0 ? 1 : -1);
      return;
    }
    if (kb.cycleWeapon === 'Wheel') {
      e.preventDefault();
      this.cycleWeapon(e.deltaY > 0 ? 1 : -1);
      return;
    }
    if (kb.toggleMap === 'Wheel') {
      e.preventDefault();
      this.callbacks.onMapWheel?.(e.deltaY);
      return;
    }
    if (kb.flashlight === 'Wheel') {
      e.preventDefault();
      this.triggerFlashlightToggle();
      return;
    }
    if (kb.attack === 'Wheel') {
      e.preventDefault();
      this.triggerAttack();
      return;
    }
    if (kb.reload === 'Wheel') {
      e.preventDefault();
      this.triggerReload();
      return;
    }
    if (kb.interact === 'Wheel') {
      e.preventDefault();
      this.triggerInteract();
      return;
    }
    if (kb.inventory === 'Wheel') {
      e.preventDefault();
      this.callbacks.onToggleInventory?.();
      return;
    }
    if (kb.cctv === 'Wheel') {
      e.preventDefault();
      this.triggerCctvToggle();
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseClientX = e.clientX - rect.left;
    this.mouseClientY = e.clientY - rect.top;
    this.pointerActive = true;
  };

  private onMouseDown = (e: MouseEvent): void => {
    this.audio.unlock();
    if (this.mode !== 'playing' || this.cctvOpen || this.activePuzzleId !== null || this.inventoryOpen) return;

    const kb = this.globalConfig.keybinds;
    const btn = e.button;

    if (matchesMouseButton(kb.flashlight, btn)) {
      e.preventDefault();
      this.triggerFlashlightToggle();
      return;
    }

    if (matchesMouseButton(kb.attack, btn)) {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      this.mouseClientX = e.clientX - rect.left;
      this.mouseClientY = e.clientY - rect.top;
      this.pointerActive = true;
      const worldMouseX = this.camX + (this.mouseClientX - this.viewW * 0.5) / this.cameraZoom;
      const worldMouseY = this.camY + (this.mouseClientY - this.viewH * 0.5) / this.cameraZoom;
      this.player.facing = Math.atan2(worldMouseY - this.player.y, worldMouseX - this.player.x);
      this.triggerAttack();
      return;
    }

    if (matchesMouseButton(kb.interact, btn)) {
      e.preventDefault();
      this.triggerInteract();
      return;
    }
    if (matchesMouseButton(kb.cycleWeapon, btn)) {
      e.preventDefault();
      this.cycleWeapon(1);
      return;
    }
    if (matchesMouseButton(kb.reload, btn)) {
      e.preventDefault();
      this.triggerReload();
      return;
    }
    if (matchesMouseButton(kb.toggleMap, btn)) {
      e.preventDefault();
      this.callbacks.onToggleMap?.();
      return;
    }
    if (matchesMouseButton(kb.inventory, btn)) {
      e.preventDefault();
      this.callbacks.onToggleInventory?.();
      return;
    }
    if (matchesMouseButton(kb.cctv, btn)) {
      e.preventDefault();
      this.triggerCctvToggle();
      return;
    }
    if (matchesMouseButton(kb.weapon1, btn)) this.selectWeapon('bat');
    else if (matchesMouseButton(kb.weapon2, btn)) this.selectWeapon('axe');
    else if (matchesMouseButton(kb.weapon3, btn)) this.selectWeapon('pistol');
    else if (matchesMouseButton(kb.weapon4, btn)) this.selectWeapon('shotgun');
    else if (matchesMouseButton(kb.weapon5, btn)) this.selectWeapon('machete');
    else if (matchesMouseButton(kb.weapon6, btn)) this.selectWeapon('rifle');
    else if (matchesMouseButton(kb.weapon7, btn)) this.selectWeapon('crossbow');
    else if (matchesMouseButton(kb.weapon8, btn)) this.selectWeapon('flash');
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const kb = this.globalConfig.keybinds;

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Tab' ||
      matchesKeyboardCode(kb.interact, code) ||
      matchesKeyboardCode(kb.toggleMap, code)
    ) {
      if (this.mode === 'playing' || this.mode === 'paused') {
        e.preventDefault();
      }
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.inventoryOpen) {
        return;
      }
      if (this.activePuzzleId !== null) {
        this.closePuzzle();
        return;
      }
      if (this.cctvOpen) {
        this.triggerCctvToggle();
        return;
      }
      if (this.mode === 'playing' || this.mode === 'paused') {
        this.togglePause();
        return;
      }
    }

    if (this.mode !== 'playing' || this.activePuzzleId !== null || this.inventoryOpen) return;

    if (!this.keysHeld.has(code)) {
      this.justPressed.add(code);
    }
    this.keysHeld.add(code);

    if (matchesKeyboardCode(kb.cctv, code)) {
      this.triggerCctvToggle();
      return;
    }
    if (matchesKeyboardCode(kb.toggleMap, code)) {
      this.callbacks.onToggleMap?.();
      return;
    }
    if (matchesKeyboardCode(kb.inventory, code)) {
      this.callbacks.onToggleInventory?.();
      return;
    }

    if (this.cctvOpen) {
      // Movement keys / Arrows smoothly pan active movable camera in update(); [ / ] or 1-9 switch cameras!
      if (code === 'BracketRight' || code === 'KeyE') this.cycleCctv(1);
      if (code === 'BracketLeft') this.cycleCctv(-1);
      if (code.startsWith('Digit')) {
        const num = Number(code.slice(5));
        if (num >= 1 && num <= this.map.cameras.length) {
          this.selectCctv(num - 1);
        }
      }
      return;
    }

    if (matchesKeyboardCode(kb.weapon1, code)) this.selectWeapon('bat');
    else if (matchesKeyboardCode(kb.weapon2, code)) this.selectWeapon('axe');
    else if (matchesKeyboardCode(kb.weapon3, code)) this.selectWeapon('pistol');
    else if (matchesKeyboardCode(kb.weapon4, code)) this.selectWeapon('shotgun');
    else if (matchesKeyboardCode(kb.weapon5, code)) this.selectWeapon('machete');
    else if (matchesKeyboardCode(kb.weapon6, code)) this.selectWeapon('rifle');
    else if (matchesKeyboardCode(kb.weapon7, code)) this.selectWeapon('crossbow');
    else if (matchesKeyboardCode(kb.weapon8, code)) this.selectWeapon('flash');
    else if (matchesKeyboardCode(kb.cycleWeapon, code)) this.cycleWeapon(1);
    else if (matchesKeyboardCode(kb.reload, code)) this.triggerReload();
    else if (matchesKeyboardCode(kb.flashlight, code)) this.triggerFlashlightToggle();
    else if (matchesKeyboardCode(kb.attack, code)) this.triggerAttack();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private startLoop(): void {
    let lastTs = performance.now();
    const isAutomated = typeof navigator !== 'undefined' && navigator.webdriver === true;

    const tick = (now: number) => {
      // Cap to ~60 FPS only on true 120 Hz phones (< 8.2 ms) so 60/90 Hz phones never skip a vsync!
      if (this.isMobileDevice && !isAutomated && now - lastTs < 8.2) {
        this.rafId = requestAnimationFrame(tick);
        return;
      }
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;

      if (!document.hidden && !this.preparingMatch) {
        const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
        this.update(dt);
        this.render();
        this.justPressed.clear();
        const minForcedHudInterval = this.isMobileDevice ? 0.08 : 0.045;
        if (this.hudDirty && this.realTime - this.lastHudPush >= minForcedHudInterval) {
          this.flushHudSnapshot();
        }
        if ((this.mode === 'playing' || this.mode === 'title') && !isAutomated) {
          this.trackFrameTime(rawDt * 1000);
        }
      }

      if (isAutomated) {
        this.timeoutId = window.setTimeout(() => {
          this.timeoutId = null;
          this.rafId = requestAnimationFrame(tick);
        }, 40);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private trackFrameTime(ms: number): void {
    if (ms > 120) return; // tab switch / hitch outliers
    this.frameTimeEma += (ms - this.frameTimeEma) * 0.08;
    const sec = ms / 1000;
    if (this.qualityCooldown > 0) {
      this.qualityCooldown -= sec;
      return;
    }
    if (this.frameTimeEma > 23) {
      this.slowAccum += sec;
      this.fastAccum = 0;
    } else if (this.frameTimeEma < 14.5) {
      this.fastAccum += sec;
      this.slowAccum = 0;
    } else {
      this.slowAccum = 0;
      this.fastAccum = 0;
    }
    if (this.slowAccum > 1.5 && this.qualityLevel < 2) {
      this.setQualityLevel(this.qualityLevel + 1);
    } else if (this.fastAccum > 10 && this.qualityLevel > 0) {
      this.setQualityLevel(this.qualityLevel - 1);
    }
  }

  private setQualityLevel(level: number): void {
    this.qualityLevel = level;
    this.slowAccum = 0;
    this.fastAccum = 0;
    this.qualityCooldown = 4;
    this.frameTimeEma = 16.7;
    this.handleResize();
  }

  private getSectorPowerMap(): Record<SectorId, boolean> {
    if (this.mapId === 'factoria') {
      return {
        NW: this.factoryPowerOn,
        NE: this.factoryPowerOn,
        SW: this.factoryPowerOn,
        SE: this.factoryPowerOn,
      };
    }
    const out: Record<SectorId, boolean> = { NW: true, NE: true, SW: true, SE: true };
    for (const b of this.map.breakers) {
      out[b.sector] = b.powered;
    }
    return out;
  }

  private emitNoise(
    x: number,
    y: number,
    floor: FloorLevel,
    maxRadius: number,
    source: NoiseRipple['source']
  ): void {
    const noiseMult =
      source === 'player' || source === 'gunshot' || source === 'prop'
        ? (this.matchTwist?.noiseMult ?? 1)
        : 1;
    const scaledRadius = maxRadius * noiseMult;
    if (this.noiseRipples.length > 28) this.noiseRipples.shift();
    this.noiseRipples.push({
      floor,
      x,
      y,
      radius: 12,
      maxRadius: scaledRadius,
      alpha: 0.9,
      source,
      intensity: clamp(scaledRadius / 500, 0.2, 1.5),
    });
  }

  private spawnParticles(
    x: number,
    y: number,
    floor: FloorLevel,
    count: number,
    kind: Particle['kind'],
    color: string,
    speed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.active = true;
      p.floor = floor;
      p.x = x + (Math.random() - 0.5) * 6;
      p.y = y + (Math.random() - 0.5) * 6;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd;
      p.life = 0;
      p.maxLife = 0.25 + Math.random() * 0.4;
      p.size = kind === 'wood' ? 3 + Math.random() * 3.5 : 2 + Math.random() * 2.5;
      p.color = color;
      p.kind = kind;
    }
  }

  private update(dt: number): void {
    this.realTime += dt;

    if (this.mode === 'title') {
      this.titleTourAngle += dt * 0.14;
      this.camX = this.map.width * 0.48 + Math.cos(this.titleTourAngle) * 720;
      this.camY = this.map.height * 0.52 + Math.sin(this.titleTourAngle * 0.8) * 520;
      this.updateParticles(dt);
      this.audio.setAmbientActive(true, 0.12);
      this.audio.tickSoundtrack(dt, 0.12);
      return;
    }

    // Poll Gamepad / Controller only when connected or at 2Hz probe rate (avoids 60Hz navigator.getGamepads IPC overhead on mobile!)
    let gp: ReturnType<typeof pollGamepadSnapshot> | null = null;
    if (this.gamepadConnected || this.realTime - this.lastGamepadProbe >= 0.5) {
      this.lastGamepadProbe = this.realTime;
      gp = pollGamepadSnapshot(readBrowserGamepads(), this.gamepadTracker);
      this.gamepadConnected = gp.connected;
      this.gamepadMoveVec.x = gp.moveX;
      this.gamepadMoveVec.y = gp.moveY;
      this.gamepadAimAngle = gp.hasAimInput ? Math.atan2(gp.aimY, gp.aimX) : null;
      this.gamepadSprintHeld = gp.sprintHeld;
      this.gamepadInteractHeld = gp.interactHeld;
    }

    if (this.mode === 'paused') {
      if (gp && (gp.pauseJustPressed || gp.cancelJustPressed)) {
        this.togglePause();
      }
      return;
    }

    if (this.mode !== 'playing') {
      return;
    }

    if (gp && gp.connected) {
      if (gp.pauseJustPressed) {
        if (this.inventoryOpen) {
          this.callbacks.onToggleInventory?.();
        } else if (this.activePuzzleId !== null) {
          this.closePuzzle();
        } else if (this.cctvOpen) {
          this.triggerCctvToggle();
        } else {
          this.togglePause();
          return;
        }
      } else if (this.activePuzzleId === null) {
        if (gp.inventoryJustPressed) {
          this.callbacks.onToggleInventory?.();
        } else if (gp.mapJustPressed && !this.inventoryOpen) {
          this.callbacks.onToggleMap?.();
        } else if (gp.cctvJustPressed && !this.inventoryOpen) {
          this.triggerCctvToggle();
        } else if (this.cctvOpen) {
          if (gp.cancelJustPressed) this.triggerCctvToggle();
          else if (gp.nextWeaponJustPressed) this.cycleCctv(1);
          else if (gp.prevWeaponJustPressed) this.cycleCctv(-1);
        } else if (!this.inventoryOpen) {
          if (gp.interactJustPressed) this.executeInteract(true);
          if (gp.attackJustPressed) this.triggerAttack();
          if (gp.flashlightJustPressed) this.triggerFlashlightToggle();
          if (gp.reloadJustPressed) this.triggerReload();
          if (gp.nextWeaponJustPressed) this.cycleWeapon(1);
          if (gp.prevWeaponJustPressed) this.cycleWeapon(-1);
        }
      }
    }

    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer = Math.max(0, this.statusBannerTimer - dt);
      if (this.statusBannerTimer === 0) this.statusBanner = null;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.deathDelayTimer > 0) {
      this.deathDelayTimer -= dt;
      this.trauma = Math.max(0, this.trauma - dt * 1.4);
      this.updateParticles(dt);
      if (this.deathDelayTimer <= 0) {
        if (this.coopActive) {
          this.callbacks.onCoopWorldEvent?.({
            kind: 'player_died',
            targetId: this.coopLocalId,
            cause: this.pendingDeathCause ?? 'Atrapado',
            playerName: this.coopLocalName,
          });
          const aliveRemotes = this.getAliveRemotePlayers();
          if (aliveRemotes.length > 0) {
            this.spectating = true;
            this.spectateTargetId = aliveRemotes[0].id;
            this.player.hp = 0;
            this.clearInputs();
            this.inventoryOpen = false;
            this.cctvOpen = false;
            this.closePuzzle();
            this.pushHudSnapshot(true);
            return;
          }
        }
        this.finishRun('caught', null, this.pendingDeathCause ?? 'Atrapado');
      }
      return;
    }

    // Smoothly interpolate remote teammates, killers & super-boss at full frame rate
    if (this.coopActive) {
      const interp = Math.min(1, dt * 16);
      // Snapshot interpolation: render teammates ~100ms in the past between two real samples
      const renderT = performance.now() - 100;
      for (const rp of this.remotePlayers.values()) {
        const h = rp.history;
        if (h && h.length > 1) {
          let i = h.length - 1;
          while (i > 0 && h[i - 1].t > renderT) i--;
          if (i === 0 || h[i].t <= renderT) {
            // Before oldest sample or past newest: hold that sample (no wild extrapolation)
            const s = h[i];
            rp.x = lerp(rp.x, s.x, interp);
            rp.y = lerp(rp.y, s.y, interp);
            rp.facing = lerpAngle(rp.facing, s.f, interp);
          } else {
            const a = h[i - 1];
            const b = h[i];
            const k = Math.min(1, Math.max(0, (renderT - a.t) / Math.max(1, b.t - a.t)));
            if (Math.hypot(b.x - a.x, b.y - a.y) > 400) {
              rp.x = b.x;
              rp.y = b.y;
            } else {
              rp.x = a.x + (b.x - a.x) * k;
              rp.y = a.y + (b.y - a.y) * k;
            }
            rp.facing = lerpAngle(a.f, b.f, k);
          }
        } else {
          rp.x = lerp(rp.x, rp.targetX, interp);
          rp.y = lerp(rp.y, rp.targetY, interp);
          rp.facing = lerpAngle(rp.facing, rp.targetFacing, interp);
        }
        if (rp.swingTimer && rp.swingTimer > 0) {
          rp.swingTimer = Math.max(0, rp.swingTimer - dt);
          rp.swinging = rp.swingTimer > 0;
        }
      }
      for (const k of this.killers) {
        const kt = this.killerTargets.get(k.id);
        if (!kt) continue;
        // Dead-reckoning between snapshots, capped (~150ms) so a late packet never causes rubber-banding
        const kAge = (this.killerTargetAge.get(k.id) ?? 0) + dt;
        this.killerTargetAge.set(k.id, kAge);
        if (kAge < 0.15) {
          kt.x += kt.vx * dt;
          kt.y += kt.vy * dt;
        }
        k.x = lerp(k.x, kt.x, interp);
        k.y = lerp(k.y, kt.y, interp);
        k.facing = lerpAngle(k.facing, kt.facing, interp);
        k.walkCycle += Math.hypot(kt.vx, kt.vy) * dt * 0.08;
      }
      if (this.superBoss.active && this.bossTarget) {
        this.bossTargetAge += dt;
        if (this.bossTargetAge < 0.15) {
          this.bossTarget.x += this.bossTarget.vx * dt;
          this.bossTarget.y += this.bossTarget.vy * dt;
        }
        this.superBoss.x = lerp(this.superBoss.x, this.bossTarget.x, interp);
        this.superBoss.y = lerp(this.superBoss.y, this.bossTarget.y, interp);
        this.superBoss.facing = lerpAngle(this.superBoss.facing, this.bossTarget.facing, interp);
        this.superBoss.walkCycle += Math.hypot(this.bossTarget.vx, this.bossTarget.vy) * dt * 0.06;
      }
    }

    // Spectator Mode (when dead in Coop while teammates are still alive)
    if (this.spectating) {
      const spec = this.getSpectatedRemotePlayer();
      if (!spec) {
        this.spectating = false;
        this.spectateTargetId = null;
        this.finishRun('caught', null, this.pendingDeathCause ?? 'Equipo eliminado');
        return;
      }
      this.survivedSeconds += dt;
      if (this.destelloFlash > 0) this.destelloFlash = Math.max(0, this.destelloFlash - dt * 1.4);
      if (this.destelloSkyFlareTimer > 0) this.destelloSkyFlareTimer = Math.max(0, this.destelloSkyFlareTimer - dt);
      if (this.player.mapLightTime > 0) this.player.mapLightTime = Math.max(0, this.player.mapLightTime - dt);
      if (this.player.enemyBlindTimer > 0) this.player.enemyBlindTimer = Math.max(0, this.player.enemyBlindTimer - dt);
      this.updateProjectiles(dt);
      this.updateParticles(dt);
      for (let i = this.noiseRipples.length - 1; i >= 0; i--) {
        const r = this.noiseRipples[i];
        r.radius += (r.maxRadius * 2.1 + 140) * dt;
        r.alpha -= dt * 1.35;
        if (r.alpha <= 0 || r.radius >= r.maxRadius * 1.15) this.noiseRipples.splice(i, 1);
      }
      const targetCamX = clamp(spec.x, this.viewW * 0.3, this.map.width - this.viewW * 0.3);
      const targetCamY = clamp(spec.y, this.viewH * 0.3, this.map.height - this.viewH * 0.3);
      this.camX = lerp(this.camX, targetCamX, Math.min(1, 10 * dt));
      this.camY = lerp(this.camY, targetCamY, Math.min(1, 10 * dt));
      this.trauma = Math.max(0, this.trauma - dt * 1.45);
      this.audio.setAmbientActive(true, 0.2);
      this.audio.tickSoundtrack(dt, 0.2);
      if (this.realTime - this.lastHudPush >= 0.25) {
        this.pushHudSnapshot(false);
      }
      return;
    }

    this.survivedSeconds += dt;
    const cycle = computeCycleState(this.survivedSeconds);

    if (this.superBossAlertTimer > 0 && !this.superBoss.active) {
      this.superBossAlertTimer = Math.max(0, this.superBossAlertTimer - dt);
      if (this.superBossAlertTimer === 0) this.superBossAlert = null;
    }

    // Tick Destello sky-flash blinding effect (10 seconds blinding ALL enemies & super-bosses!)
    if (this.player.enemyBlindTimer > 0) {
      this.player.enemyBlindTimer = Math.max(0, this.player.enemyBlindTimer - dt);
      if (this.player.enemyBlindTimer === 0) {
        this.showBanner('DESTELLO DISIPADO', 1.8);
      }
    }
    if (this.destelloFlash > 0) {
      this.destelloFlash = Math.max(0, this.destelloFlash - dt * 1.4);
    }
    if (this.destelloSkyFlareTimer > 0) {
      this.destelloSkyFlareTimer = Math.max(0, this.destelloSkyFlareTimer - dt);
    }

    // Tick status effects (Weakened from Giant hit 1, Cursed from Shaman in Selva)
    if (this.player.weakenedTimer > 0) {
      this.player.weakenedTimer = Math.max(0, this.player.weakenedTimer - dt);
      if (this.player.weakenedTimer === 0) {
        this.player.giantHitCount = 0;
      }
    }
    if (this.player.cursedTimer > 0) {
      this.player.cursedTimer = Math.max(0, this.player.cursedTimer - dt);
      this.player.stamina = Math.max(0, this.player.stamina - 9 * dt);
      if (this.player.hp > 14) {
        this.player.hp = Math.max(14, this.player.hp - 2.2 * dt);
      }
    }

    // Tick Power-Up timers
    if (this.player.mapLightTime > 0) {
      this.player.mapLightTime = Math.max(0, this.player.mapLightTime - dt);
      if (this.player.mapLightTime === 0) {
        this.showBanner('BENGALA TERMINADA', 1.8);
      }
    }

    // Distant nocturnal storm lightning (amplified by Tormenta Eléctrica twist!)
    if (cycle.phase === 'noche' || cycle.phase === 'madrugada' || this.matchTwist?.id === 'tormenta_electrica') {
      this.nextLightningTimer -= dt * (this.matchTwist?.lightningFreqMult ?? 1);
      if (this.nextLightningTimer <= 0) {
        this.lightningFlash = this.matchTwist?.id === 'tormenta_electrica' ? 0.72 : 0.55;
        this.nextLightningTimer = 24 + Math.random() * 22;
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 2.8);
    }

    // Unpredictable Match Director: mid-run dynamic events (server-authoritative in Online Coop!)
    if (!this.coopActive) {
      stepChaosDirector(
        this.chaosDirector,
        this.map,
        this.player,
        this.killers,
        this.supplyDrops,
        this.rng,
        dt,
        this.realTime,
        {
          onEventStart: (ev) => {
            this.showBanner(ev.title.toUpperCase(), 3.4);
            if (ev.id === 'blood_frenzy' || ev.id === 'decoy_siren') {
              this.audio.playPurgeSiren();
            } else if (ev.id === 'radar_jam') {
              this.audio.playCctvStatic();
            } else if (ev.id === 'light_surge') {
              this.audio.playPowerToggle(true);
            } else {
              this.audio.playFactoryAlert();
            }
            this.pushHudSnapshot(true);
          },
          onEventEnd: () => {
            this.pushHudSnapshot(true);
          },
          onSupplyDropSpawned: (drop) => {
            this.emitNoise(drop.x, drop.y, 0, 1400, 'escape_alarm');
            this.spawnParticles(drop.x, drop.y, 0, 24, 'spark', '#f59e0b', 180);
          },
          onDecoySiren: (sx, sy) => {
            this.emitNoise(sx, sy, 0, 2000, 'siren');
          },
        }
      );
    }

    const activeChaosId = this.chaosDirector.activeEvent?.id ?? null;
    const dynamicVisionMult =
      cycle.killerVisionMult *
      (this.matchTwist?.killerVisionMult ?? 1) *
      (activeChaosId === 'fog_bank' ? 0.65 : activeChaosId === 'light_surge' ? 1.08 : 1);
    const dynamicSpeedMult =
      cycle.killerSpeedMult *
      (this.matchTwist?.killerSpeedMult ?? 1) *
      (activeChaosId === 'blood_frenzy' ? 1.16 : 1);

    if (cycle.dayNumber > this.lastDayNumber) {
      this.lastDayNumber = cycle.dayNumber;
      this.audio.playPurgeSiren();
      this.showBanner(`NOCHE ${cycle.dayNumber}`, 3.2);
    }

    // Power breakers (in La Factoría, governed by Planta Eléctrica Central!)
    for (const b of this.map.breakers) {
      if (b.cooldown > 0) b.cooldown = Math.max(0, b.cooldown - dt);
      if (this.mapId !== 'factoria') {
        if (this.difficulty === 'pesadilla') {
          // In Nightmare mode, power never auto-restores and any restored breaker trips off quickly
          if (b.powered && !this.coopActive) {
            b.outageTimer -= dt;
            if (b.outageTimer <= 0) {
              b.powered = false;
              b.outageTimer = 99999;
              this.audio.playPowerToggle(false);
              this.showBanner(`SOBRECARGA · SIN LUZ (${b.sector})`, 2.2);
            }
          }
        } else if (!b.powered) {
          b.outageTimer -= dt;
          if (b.outageTimer <= 0) {
            b.powered = true;
            b.sabotagedByKiller = false;
            this.audio.playPowerToggle(true);
            this.showBanner(`LUZ RESTAURADA (${b.sector})`, 2.0);
          }
        }
      }
    }

    // La Factoría: Central Power Plant artificial light cycle (solo only; in coop server is authoritative)
    if (!this.coopActive && this.mapId === 'factoria' && this.factoryPowerOn) {
      this.factoryPowerOutageTimer -= dt;
      if (this.factoryPowerOutageTimer <= 0) {
        this.factoryPowerOn = false;
        this.factoryPowerOutageTimer = 0;
        for (const b of this.map.breakers) {
          b.powered = false;
          b.outageTimer = 9999;
        }
        this.audio.playPowerToggle(false);
        this.audio.playFactoryAlert();
        this.trauma = Math.min(1, this.trauma + 0.34);
        if (this.player.tabletChargingSector) {
          const surgeRes = handleSectorBlackoutForTablet(this.player, this.player.tabletChargingSector);
          if (surgeRes.surged) {
            this.audio.playVoltageSurge();
          }
        }
        this.showBanner('Planta eléctrica apagada', 3.2);
      }
    }

    if (this.finalAlertTimer > 0) {
      this.finalAlertTimer = Math.max(0, this.finalAlertTimer - dt);
      if (this.finalAlertTimer === 0) {
        this.finalAlertActive = false;
      }
    }

    // Animate El Gigante wall-shattering debris chunks
    updateWallBreaches(this.wallBreaches, dt);

    const sectorPower = this.getSectorPowerMap();
    if (this.mapId === 'factoria') {
      sectorPower.NW = this.factoryPowerOn;
      sectorPower.NE = this.factoryPowerOn;
      sectorPower.SW = this.factoryPowerOn;
      sectorPower.SE = this.factoryPowerOn;
    }

    // Persistent Tablet charging (when plugged into room outlet with electricity) & active drain!
    const tabTick = tickTabletBattery(this.player, this.cctvOpen && this.usingTabletCctv, sectorPower, dt);
    if (tabTick.drainedEmpty && this.cctvOpen && this.usingTabletCctv) {
      this.cctvOpen = false;
      this.usingTabletCctv = false;
      this.audio.playCctvStatic();
      this.showBanner('Tablet sin carga', 2.0);
    }

    // Signal quality: solid in Vecindario/Factoría, weak & noisy in Selva!
    if (this.mapId === 'selva') {
      this.cctvSignalQuality = clamp(
        44 + Math.sin(this.realTime * 1.9) * 15 + Math.sin(this.realTime * 6.3) * 10,
        22,
        66
      );
    } else {
      this.cctvSignalQuality = clamp(96 + Math.sin(this.realTime * 1.5) * 3, 92, 100);
    }

    // Movable CCTV Camera Pan via configured movement keys / Arrow keys when monitor is open!
    if (this.cctvOpen) {
      const panSpd = 240 * dt;
      let pdx = 0;
      let pdy = 0;
      if (this.isActionHeld('moveLeft') || (!this.isArrowReservedByCustomBind('ArrowLeft') && this.keysHeld.has('ArrowLeft'))) pdx -= panSpd;
      if (this.isActionHeld('moveRight') || (!this.isArrowReservedByCustomBind('ArrowRight') && this.keysHeld.has('ArrowRight'))) pdx += panSpd;
      if (this.isActionHeld('moveUp') || (!this.isArrowReservedByCustomBind('ArrowUp') && this.keysHeld.has('ArrowUp'))) pdy -= panSpd;
      if (this.isActionHeld('moveDown') || (!this.isArrowReservedByCustomBind('ArrowDown') && this.keysHeld.has('ArrowDown'))) pdy += panSpd;
      if (Math.hypot(this.gamepadMoveVec.x, this.gamepadMoveVec.y) > 0.1) {
        pdx += this.gamepadMoveVec.x * panSpd;
        pdy += this.gamepadMoveVec.y * panSpd;
      }
      if (pdx !== 0 || pdy !== 0) {
        this.panActiveCamera(pdx, pdy);
      }
    }

    // Auto-close Room CCTV if terminal's sector loses electricity (tablet stays open!)
    if (this.cctvOpen && !this.usingTabletCctv && this.activeTerminalId) {
      const term = this.map.cameraTerminals.find((t) => t.id === this.activeTerminalId);
      if (!term || !sectorPower[term.sector] || dist(this.player.x, this.player.y, term.x, term.y) > 95) {
        this.cctvOpen = false;
        this.activeTerminalId = null;
        this.audio.playCctvStatic();
        this.showBanner('Sin señal', 2.0);
      }
    }

    for (const d of this.map.doorways) {
      if (d.hitFlash > 0) d.hitFlash = Math.max(0, d.hitFlash - dt);
    }

    this.updatePlayer(dt, sectorPower);
    this.updateProjectiles(dt);
    if (!this.coopActive) {
      this.updateSpells(dt);
    }

    stepPhysicsProps(
      this.map.props,
      this.map.walls,
      this.map.doorways,
      this.map.width,
      this.map.height,
      dt,
      this.realTime,
      (x, y, floor, speed) => {
        this.emitNoise(x, y, floor, clamp(speed * 1.9, 150, 320), 'prop');
        if (floor === this.player.floor && dist(x, y, this.player.x, this.player.y) < 520) {
          this.audio.playPropClatter();
        }
      }
    );

    this.updatePickups(dt);

    // Map-specific escape readiness (Car parts installed / Boat parts installed / Factory gate deactivated)
    const escapeReady = this.isEscapeReady();
    for (const er of this.map.escapeRoutes) {
      er.unlocked = er.activeThisSession && escapeReady;
    }

    // Configurable Action / Interact key (disabled while inside an interactive puzzle modal or inventory wheel)
    this.activePrompt = this.activePuzzleId || this.inventoryOpen ? null : this.findBestInteractTarget(sectorPower);
    if (!this.activePuzzleId && !this.inventoryOpen) {
      if (this.wasActionJustPressed('interact') && !this.cctvOpen) {
        this.executeInteract(true);
      } else if (
        (this.isActionHeld('interact') || this.gamepadInteractHeld) &&
        !this.cctvOpen &&
        ((this.activePrompt?.kind === 'escape' && escapeReady) ||
          (this.activePrompt?.kind === 'secret_escape' && this.secretEscapeUnlocked))
      ) {
        this.executeInteract(false, dt);
      } else {
        for (const er of this.map.escapeRoutes) {
          if (er.extractProgress > 0) er.extractProgress = Math.max(0, er.extractProgress - dt * 0.35);
        }
        if (this.map.secretEscape.extractProgress > 0) {
          this.map.secretEscape.extractProgress = Math.max(0, this.map.secretEscape.extractProgress - dt * 0.35);
        }
      }
    }

    // In Online Coop, the Bun server is the single source of truth for Super-Bosses,
    // Killers, Spawner, and Spells (thin client frees CPU on mobile!).
    if (!this.coopActive) {
    // Super-Boss Loop (El Gigante in Vecindario, El Chamán in Selva, El Loco de la Camioneta in Factoría!)
    updateSuperBoss(
      this.superBoss,
      this.player,
      this.map,
      this.difficulty,
      dt,
      {
      onWarning: (boss) => {
        this.superBossAlert =
          boss.kind === 'gigante'
            ? 'EL GIGANTE SE APROXIMA'
            : boss.kind === 'camioneta'
              ? 'LA CAMIONETA SE APROXIMA'
              : 'EL CHAMÁN SE APROXIMA';
        this.superBossAlertTimer = 14;
        this.audio.playPurgeSiren();
        this.trauma = Math.min(1, this.trauma + 0.32);
      },
      onSpawn: (boss) => {
        this.superBossAlert =
          boss.kind === 'gigante'
            ? 'EL GIGANTE'
            : boss.kind === 'camioneta'
              ? 'EL LOCO DE LA CAMIONETA'
              : 'EL CHAMÁN';
        this.superBossAlertTimer = 45;
        if (boss.kind === 'gigante' || boss.kind === 'camioneta') {
          this.audio.playGiantStomp(0.85);
        } else {
          this.audio.playShamanCurse();
        }
      },
      onDespawn: (boss) => {
        this.superBossAlert = null;
        this.superBossAlertTimer = 0;
        this.showBanner(
          boss.kind === 'gigante'
            ? 'El Gigante se retira'
            : boss.kind === 'camioneta'
              ? 'La camioneta se aleja'
              : 'El Chamán se desvanece',
          2.4
        );
      },
      onGiantStomp: (tremor, boss) => {
        this.trauma = Math.min(1, this.trauma + tremor * 0.82);
        this.emitNoise(boss.x, boss.y, boss.floor, 640, 'tremor');
        this.audio.playGiantStomp(tremor);
      },
      onGiantHitPlayer: (boss, killed, hitNumber) => {
        if (this.deathDelayTimer > 0 || isPlayerSafelyHidden(this.player)) return;
        this.player.invulnTimer = 1.1;
        this.player.hitFlash = 0.6;
        const ang = Math.atan2(this.player.y - boss.y, this.player.x - boss.x);
        this.player.vx += Math.cos(ang) * 420;
        this.player.vy += Math.sin(ang) * 420;
        this.cctvOpen = false;
        this.inventoryOpen = false;
        this.closePuzzle();
        this.trauma = 1;
        this.hitstopTimer = 0.08;
        this.audio.playPlayerHit();
        this.audio.playGiantStomp(1);
        this.spawnParticles(this.player.x, this.player.y, this.player.floor, 26, 'blood', '#b91c1c', 220);
        this.addBloodDecal(this.player.x, this.player.y, this.player.floor, 24);
        if (killed) {
          this.deathDelayTimer = 0.65;
          this.pendingDeathCause = boss.name;
          this.showBanner(boss.name, 2.0);
        } else {
          this.showBanner(`Herido · ${hitNumber}/2`, 2.2);
        }
        this.pushHudSnapshot(true);
      },
      onShamanCastCurse: (boss, angle) => {
        this.audio.playShamanCurse();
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
        this.emitNoise(boss.x, boss.y, boss.floor, 520, 'spell');
      },
      onWallRamImpact: (boss, _wall, bx, by, hits, needed) => {
        this.audio.playDoorSmash(false);
        this.trauma = Math.min(1, this.trauma + 0.24);
        this.emitNoise(bx, by, boss.floor, 650, 'tremor');
        this.spawnParticles(bx, by, boss.floor, 14, 'spark', '#fbbf24', 190);
        this.spawnParticles(bx, by, boss.floor, 10, 'ash', '#94a3b8', 150);
        if (dist(bx, by, this.player.x, this.player.y) < 760) {
          this.showBanner(`Impacto contra pared (${hits}/${needed})`, 1.4);
        }
      },
      onWallBreach: (boss, wall, bx, by) => {
        const carved = carveWallBreach(this.map.walls, wall.id, bx, by, 80);
        if (carved) {
          unblockNavGridAt(this.navGrid, bx, by, 92);
          rebakeDirtyChunks(
            this.staticMapCache,
            this.map,
            this.getSurfacePatterns(),
            wall.floor,
            bx - 90,
            by - 90,
            180,
            180
          );
          const breach = createWallBreach(wall, bx, by, boss.vx, boss.vy, this.realTime);
          this.wallBreaches.push(breach);
          if (this.wallBreaches.length > 44) this.wallBreaches.shift();
          this.audio.playWallBreach();
          this.trauma = Math.min(1, this.trauma + 0.32);
          this.emitNoise(bx, by, boss.floor, 780, 'tremor');
          this.spawnParticles(
            bx,
            by,
            boss.floor,
            22,
            wall.kind === 'wood_wall' ? 'wood' : 'ash',
            wall.kind === 'wood_wall' ? '#a16207' : '#71717a',
            240
          );
        }
      },
      onTruckDestroyCar: (boss, car, playerEjected, playerKilled) => {
        this.audio.playWallBreach();
        this.audio.playDoorSmash(true);
        this.trauma = 1;
        this.hitstopTimer = 0.08;
        this.emitNoise(car.x, car.y, 0, 920, 'escape_alarm');
        this.spawnParticles(car.x, car.y, 0, 28, 'spark', '#f97316', 260);
        this.spawnParticles(car.x, car.y, 0, 18, 'ash', '#475569', 180);
        if (playerEjected) {
          this.cctvOpen = false;
          this.inventoryOpen = false;
          this.closePuzzle();
          this.audio.playPlayerHit();
          if (playerKilled && this.deathDelayTimer <= 0) {
            this.deathDelayTimer = 0.65;
            this.pendingDeathCause = boss.name;
            this.showBanner(boss.name, 2.2);
          } else {
            this.showBanner('Auto destruido · Herido', 2.6);
          }
          this.pushHudSnapshot(true);
        } else if (dist(car.x, car.y, this.player.x, this.player.y) < 880) {
          this.showBanner(`${car.name} destrozado`, 2.0);
        }
      },
      onWallPass: (boss) => {
        if (boss.kind === 'chaman') {
          this.spawnParticles(boss.x, boss.y, boss.floor, 10, 'spark', '#c084fc', 135);
        }
      },
    },
    dynamicVisionMult);

    // Companions AI (0-2 survivors trying to survive or betraying player!)
    updateCompanions({
      companions: this.companions,
      player: this.player,
      killers: this.killers,
      superBoss: this.superBoss,
      map: this.map,
      rng: this.rng,
      dt,
      onBetrayal: (comp) => {
        this.audio.playBetrayalSting();
        this.trauma = Math.min(1, this.trauma + 0.35);
        this.showBanner(`¡TRAICIÓN! ${comp.name.toUpperCase()} SE VOLVIÓ CONTRA TI`, 3.6);
      },
      onCompanionDied: (comp, killerName) => {
        this.spawnParticles(comp.x, comp.y, comp.floor, 20, 'blood', '#b91c1c', 180);
        this.addBloodDecal(comp.x, comp.y, comp.floor, 18);
        this.showBanner(`${comp.name.toUpperCase()} MURIÓ (${killerName.toUpperCase()})`, 3.2);
      },
      onCompanionHitPlayer: (comp, damage) => {
        if (this.player.invulnTimer > 0 || this.deathDelayTimer > 0 || isPlayerSafelyHidden(this.player)) return;
        this.player.hp = Math.max(0, this.player.hp - damage);
        this.player.invulnTimer = 0.75;
        this.player.hitFlash = 0.4;
        const ang = Math.atan2(this.player.y - comp.y, this.player.x - comp.x);
        this.player.vx += Math.cos(ang) * 240;
        this.player.vy += Math.sin(ang) * 240;
        this.audio.playPlayerHit();
        this.trauma = Math.min(1, this.trauma + 0.48);
        this.spawnParticles(this.player.x, this.player.y, this.player.floor, 14, 'blood', '#dc2626', 160);
        if (this.player.hp <= 0) {
          this.deathDelayTimer = 0.6;
          this.pendingDeathCause = `Traición de ${comp.name}`;
          this.showBanner(`TRAICIONADO POR ${comp.name.toUpperCase()}`, 2.2);
        } else {
          this.showBanner(`¡${comp.name.toUpperCase()} TE ATACA (-${damage} PV)!`, 2.0);
        }
        this.pushHudSnapshot(true);
      },
      onCompanionHelpHitKiller: (_comp, killer) => {
        const res = applyDamageToKiller(killer, 26, 0, 0, 0.8);
        this.spawnParticles(killer.x, killer.y, killer.floor, 10, 'blood', '#b91c1c', 140);
        if (res.killed) {
          const idx = this.killers.indexOf(killer);
          if (idx >= 0) this.handleKillerEliminated(idx, killer);
        }
      },
      onEmitNoise: (x, y, floor, radius) => this.emitNoise(x, y, floor, radius, 'player'),
    });

    // Dynamic Enemy Reinforcement & Respawn Spawner
    const newKillers = stepKillerSpawner(this.killers, this.spawner, this.map, this.player, this.difficulty, dt);
    if (newKillers.length > 0 && this.mapId === 'factoria') {
      this.showBanner('Entrada detectada · CAM-01', 2.4);
    }

    // La Factoría: Player leaves subtle intruder clues outside vents; workers gather clues to triangulate!
    if (this.mapId === 'factoria') {
      if (!this.player.inVent && !this.player.hidingSpotId && Math.hypot(this.player.vx, this.player.vy) > 45) {
        this.clueDropTimer -= dt;
        if (this.clueDropTimer <= 0) {
          this.clueDropTimer = this.player.sprinting ? 3.4 : 6.0;
          this.workerClues.push({
            id: `clue_${Math.round(this.realTime * 10)}_${this.workerClues.length}`,
            floor: this.player.floor,
            sector: getSectorAt(this.player.x, this.player.y),
            x: this.player.x,
            y: this.player.y,
            age: 0,
            collected: false,
          });
          if (this.workerClues.length > 26) this.workerClues.shift();
        }
      }
      const clueRes = stepFactoryWorkerClues(
        this.killers,
        this.workerClues,
        this.player,
        this.factoryClueLevel,
        dt
      );
      this.factoryClueLevel = clueRes.clueLevel;
      if (clueRes.triangulated) {
        this.audio.playFactoryAlert();
        this.emitNoise(this.player.x, this.player.y, this.player.floor, 950, 'siren');
        this.showBanner('Rastro descubierto', 2.8);
      }
    }

    // Smarter A* Nav-Grid Pack AI (City Killers in Vecindario; Cultist Spellcasters + Wild Animals in Selva!)
    updateKillers({
      map: this.map,
      navGrid: this.navGrid,
      player: this.player,
      killers: this.killers,
      companions: this.companions,
      noiseRipples: this.noiseRipples,
      sectorPower,
      speedMult: dynamicSpeedMult,
      visionMult: dynamicVisionMult,
      difficulty: this.difficulty,
      dt,
      onCompanionHit: (killer, comp, damage) => {
        const res = damageCompanion(comp, damage);
        this.spawnParticles(comp.x, comp.y, comp.floor, 14, 'blood', '#b91c1c', 165);
        this.addBloodDecal(comp.x, comp.y, comp.floor, 12);
        if (res.died) {
          this.showBanner(`${comp.name.toUpperCase()} MURIÓ (${killer.name.toUpperCase()})`, 3.2);
          this.pushHudSnapshot(true);
        } else if (dist(comp.x, comp.y, this.player.x, this.player.y) < 760) {
          this.showBanner(`¡${killer.name.toUpperCase()} ATACA A ${comp.name.toUpperCase()}!`, 2.0);
        }
      },
      onEmitNoise: (x, y, floor, maxR, source) => this.emitNoise(x, y, floor, maxR, source),
      onCastSpell: (caster, angle) => {
        this.audio.playSpellCast();
        const isRitual = caster.archetype === 'sectario_ritual';
        const spellColor =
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
          color: spellColor,
          casterName: caster.name,
        });
        this.emitNoise(caster.x, caster.y, caster.floor, 420, 'spell');
      },
      onDoorSmash: (door, killer, destroyed) => {
        const dcx = door.x + door.w * 0.5;
        const dcy = door.y + door.h * 0.5;
        this.spawnParticles(dcx, dcy, door.floor, destroyed ? 20 : 10, 'wood', '#a16207', 165);
        this.emitNoise(dcx, dcy, door.floor, 380, 'killer');
        if (dist(dcx, dcy, this.player.x, this.player.y) < 680) {
          this.audio.playDoorSmash(destroyed);
          this.trauma = Math.min(1, this.trauma + (destroyed ? 0.42 : 0.16));
        }
        if (destroyed) {
          this.showBanner(`Barricada destruida · ${killer.name}`, 2.0);
        }
      },
      onBreakerSabotage: (breaker) => {
        this.spawnParticles(breaker.x, breaker.y, 0, 20, 'spark', '#f59e0b', 190);
        this.emitNoise(breaker.x, breaker.y, 0, 460, 'breaker');
        this.audio.playPowerToggle(false);
        this.trauma = Math.min(1, this.trauma + 0.22);

        if (this.mapId === 'factoria') {
          this.factoryPowerOn = false;
          for (const br of this.map.breakers) {
            br.powered = false;
            br.outageTimer = 9999;
          }
          this.audio.playFactoryAlert();
        }

        // Voltage surge damage if player's Tablet is plugged in & charging in this sector!
        const surgeRes = handleSectorBlackoutForTablet(this.player, breaker.sector);
        if (surgeRes.surged) {
          this.audio.playVoltageSurge();
          this.showBanner(
            surgeRes.brokenNow
              ? 'Tablet averiada'
              : `Sobrecarga · ${surgeRes.surgeCount}/${MAX_TABLET_SURGES}`,
            3.0
          );
        } else {
          this.showBanner(
            this.mapId === 'factoria'
              ? 'Planta eléctrica apagada'
              : `Apagón · ${breaker.sector}`,
            2.4
          );
        }
      },
      onPlayerHit: (killer, damage, knockX, knockY) => {
        if (this.player.invulnTimer > 0 || this.deathDelayTimer > 0 || isPlayerSafelyHidden(this.player)) return;
        if (this.player.inVent) {
          this.player.inVent = false;
          this.player.activeVentId = null;
        }
        const dmgMult = this.difficulty === 'pesadilla' ? 1.45 : this.difficulty === 'dificil' ? 1.0 : 0.75;
        const scaledDmg = Math.round(damage * dmgMult);
        this.player.hp = Math.max(0, this.player.hp - scaledDmg);
        this.player.invulnTimer = 0.85;
        this.player.hitFlash = 0.45;
        this.player.vx += knockX;
        this.player.vy += knockY;
        this.player.squashX = 1.24;
        this.player.squashY = 0.78;
        this.cctvOpen = false;
        this.inventoryOpen = false;
        this.activeTerminalId = null;
        this.usingTabletCctv = false;
        this.closePuzzle();
        this.trauma = Math.min(1, this.trauma + 0.72);
        this.hitstopTimer = 0.065;
        this.audio.playPlayerHit();
        this.spawnParticles(this.player.x, this.player.y, this.player.floor, 18, 'blood', '#b91c1c', 180);
        this.addBloodDecal(this.player.x, this.player.y, this.player.floor, 16);

        if (this.player.hp <= 0) {
          this.deathDelayTimer = 0.6;
          this.pendingDeathCause = killer.name;
          this.showBanner(`CAÍSTE ANTE ${killer.name.toUpperCase()}`, 2.0);
        } else {
          this.showBanner(`-${scaledDmg} PV · ${killer.name.toUpperCase()}`, 1.8);
        }
        this.pushHudSnapshot(true);
      },
      onKillerAlert: (killer) => {
        if (killer.floor === this.player.floor && dist(killer.x, killer.y, this.player.x, this.player.y) < 560) {
          this.audio.playKillerAlert();
        }
      },
    });
    } // end if (!this.coopActive)

    // Update Noise Ripples
    for (let i = this.noiseRipples.length - 1; i >= 0; i--) {
      const r = this.noiseRipples[i];
      r.radius += (r.maxRadius * 2.1 + 140) * dt;
      r.alpha -= dt * 1.35;
      if (r.alpha <= 0 || r.radius >= r.maxRadius * 1.15) {
        this.noiseRipples.splice(i, 1);
      }
    }

    this.updateParticles(dt);

    // Camera Smooth Follow (including manual movable CCTV pan offset!)
    if (this.cctvOpen) {
      const cam = this.map.cameras[this.cctvIndex];
      if (cam) {
        const targetX = clamp(cam.x + cam.manualPanX, this.viewW * 0.3, this.map.width - this.viewW * 0.3);
        const targetY = clamp(cam.y + cam.manualPanY, this.viewH * 0.3, this.map.height - this.viewH * 0.3);
        this.camX = lerp(this.camX, targetX, Math.min(1, 14 * dt));
        this.camY = lerp(this.camY, targetY, Math.min(1, 14 * dt));
      }
    } else {
      const lookAheadX = Math.cos(this.player.facing) * (this.player.hidingSpotId ? 10 : 50);
      const lookAheadY = Math.sin(this.player.facing) * (this.player.hidingSpotId ? 10 : 50);
      const targetCamX = clamp(this.player.x + lookAheadX, this.viewW * 0.3, this.map.width - this.viewW * 0.3);
      const targetCamY = clamp(this.player.y + lookAheadY, this.viewH * 0.3, this.map.height - this.viewH * 0.3);
      this.camX = lerp(this.camX, targetCamX, Math.min(1, 8.5 * dt));
      this.camY = lerp(this.camY, targetCamY, Math.min(1, 8.5 * dt));
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.45);

    // Heartbeat proximity tension (includes Super-Boss!)
    let nearest = Infinity;
    for (const k of this.killers) {
      if (k.state === 'downed') continue;
      const floorPenalty = k.floor === this.player.floor ? 1 : 1.75;
      const d = dist(this.player.x, this.player.y, k.x, k.y) * floorPenalty;
      if (d < nearest) nearest = d;
    }
    if (this.superBoss.active) {
      const db = dist(this.player.x, this.player.y, this.superBoss.x, this.superBoss.y) * 0.7;
      if (db < nearest) nearest = db;
    }
    const proximity01 = clamp(1 - (nearest - 90) / 420, 0, 1);
    this.audio.tickHeartbeat(dt, proximity01);
    const soundtrackTension = proximity01 * 0.85 + 0.15;
    this.audio.setAmbientActive(true, soundtrackTension);
    this.audio.tickSoundtrack(dt, soundtrackTension);

    if (this.realTime - this.lastHudPush >= 0.2) {
      this.pushHudSnapshot(false);
    }
  }

  private updatePlayer(dt: number, sectorPower: Record<SectorId, boolean>): void {
    const p = this.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.meleeSwingTimer > 0) p.meleeSwingTimer = Math.max(0, p.meleeSwingTimer - dt);
    if (p.muzzleFlashTimer > 0) p.muzzleFlashTimer = Math.max(0, p.muzzleFlashTimer - dt);
    if (this.hideGraceTimer > 0) this.hideGraceTimer = Math.max(0, this.hideGraceTimer - dt);

    // Tick active firearm reload timer
    if (p.reloadTimer > 0) {
      p.reloadTimer = Math.max(0, p.reloadTimer - dt);
      if (p.reloadTimer === 0) {
        const kind = p.reloadingWeapon;
        const loaded = finishWeaponReload(p);
        if (loaded > 0) {
          this.audio.playReload();
          this.showBanner(
            kind === 'shotgun'
              ? `ESCOPETA RECARGADA (${p.shotgunMag}/${p.shotgunReserve})`
              : `PISTOLA RECARGADA (${p.pistolMag}/${p.pistolReserve})`,
            1.6
          );
        }
        this.pushHudSnapshot(true);
      }
    }

    p.squashX = lerp(p.squashX, 1, Math.min(1, 14 * dt));
    p.squashY = lerp(p.squashY, 1, Math.min(1, 14 * dt));

    let ix = 0;
    let iy = 0;
    if (!this.cctvOpen && this.activePuzzleId === null && !this.inventoryOpen) {
      if (this.isActionHeld('moveUp') || (!this.isArrowReservedByCustomBind('ArrowUp') && this.keysHeld.has('ArrowUp'))) iy -= 1;
      if (this.isActionHeld('moveDown') || (!this.isArrowReservedByCustomBind('ArrowDown') && this.keysHeld.has('ArrowDown'))) iy += 1;
      if (this.isActionHeld('moveLeft') || (!this.isArrowReservedByCustomBind('ArrowLeft') && this.keysHeld.has('ArrowLeft'))) ix -= 1;
      if (this.isActionHeld('moveRight') || (!this.isArrowReservedByCustomBind('ArrowRight') && this.keysHeld.has('ArrowRight'))) ix += 1;
      if (Math.hypot(this.touchMoveVec.x, this.touchMoveVec.y) > 0.08) {
        const sens = this.globalConfig.sensitivity ?? 1;
        ix = clamp(this.touchMoveVec.x * sens, -1, 1);
        iy = clamp(this.touchMoveVec.y * sens, -1, 1);
      } else if (Math.hypot(this.gamepadMoveVec.x, this.gamepadMoveVec.y) > 0.08) {
        const sens = this.globalConfig.sensitivity ?? 1;
        ix = clamp(this.gamepadMoveVec.x * sens, -1, 1);
        iy = clamp(this.gamepadMoveVec.y * sens, -1, 1);
      }
    }

    const inputLen = Math.hypot(ix, iy);

    if (p.hidingSpotId !== null) {
      p.vx = 0;
      p.vy = 0;
      p.sprinting = false;
      p.flashlightOn = false;
      p.noiseLevel = 0;
      p.visibility = 0.04;
      p.inHidingZone = true;
      p.stamina = Math.min(p.maxStamina, p.stamina + 30 * dt);
      if (p.stamina >= 20) p.exhausted = false;
      if (inputLen > 0.4 && this.hideGraceTimer <= 0) {
        this.exitHidingSpot();
      }
      return;
    }

    // Decay hitFlash on parked cars
    for (const c of this.map.cars) {
      if (c.hitFlash > 0 && c.id !== p.drivingCarId) {
        c.hitFlash = Math.max(0, c.hitFlash - dt);
      }
    }

    // Driving a Stolen Car in La Factoría!
    if (p.drivingCarId) {
      const car = this.map.cars.find((c) => c.id === p.drivingCarId);
      if (!car || car.broken) {
        p.drivingCarId = null;
      } else {
        p.sprinting = false;
        p.flashlightOn = false;
        p.inHidingZone = false;
        p.stamina = Math.min(p.maxStamina, p.stamina + 26 * dt);
        if (p.stamina >= 20) p.exhausted = false;

        const driveRes = stepPlayerDriving(p, car, this.map, ix, iy, dt);
        p.visibility = 0.95;
        p.noiseLevel = driveRes.speed > 40 ? 0.95 : 0.25;

        if (driveRes.crashedWall) {
          this.audio.playDoorSmash(driveRes.brokeNow);
          this.trauma = Math.min(1, this.trauma + (driveRes.brokeNow ? 0.65 : 0.28));
          this.spawnParticles(car.x, car.y, 0, driveRes.brokeNow ? 22 : 12, 'spark', '#fbbf24', 200);
          this.emitNoise(car.x, car.y, 0, 620, 'breaker');
          if (driveRes.brokeNow) {
            this.showBanner(`${car.name} destrozado`, 2.4);
            this.pushHudSnapshot(true);
          }
        }
        if (driveRes.outOfFuelNow) {
          this.showBanner('Sin gasolina', 2.2);
          this.pushHudSnapshot(true);
        }
        if (driveRes.speed > 110 && Math.random() < dt * 2.2) {
          this.emitNoise(car.x, car.y, 0, 520, 'player');
        }

        // Run-over collision against enemies: 1st hit = moribundo, 2nd hit = permanent kill!
        if (driveRes.speed >= 95 && !car.broken) {
          for (let ki = this.killers.length - 1; ki >= 0; ki--) {
            const k = this.killers[ki];
            if (k.floor !== 0 || k.inVent) continue;
            if (dist(car.x, car.y, k.x, k.y) < car.radius + k.radius + 8) {
              const hitRes = applyCarHitToKiller(car, k, driveRes.speed);
              if (hitRes.state === 'moribundo') {
                this.audio.playPlayerHit();
                this.trauma = Math.min(1, this.trauma + 0.34);
                this.spawnParticles(k.x, k.y, 0, 18, 'blood', '#b91c1c', 180);
                this.addBloodDecal(k.x, k.y, 0, 18);
                this.emitNoise(k.x, k.y, 0, 560, 'killer');
                this.showBanner(`${k.name} moribundo · Remátalo`, 2.0);
              } else if (hitRes.state === 'killed') {
                this.audio.playPlayerHit();
                this.trauma = Math.min(1, this.trauma + 0.45);
                this.handleKillerEliminated(ki, k);
              }
            }
          }
        }
        return;
      }
    }

    // La Factoría Ventilation Duct Crawling (move freely between buildings through connected vents!)
    if (p.inVent) {
      p.sprinting = false;
      p.flashlightOn = false;
      p.visibility = 0.07;
      p.inHidingZone = true;
      p.stamina = Math.min(p.maxStamina, p.stamina + 24 * dt);
      if (p.stamina >= 20) p.exhausted = false;
      movePlayerInVent(p, this.map, ix, iy, dt);
      const vSpd = Math.hypot(p.vx, p.vy);
      p.walkCycle += vSpd * dt * 0.1;
      p.noiseLevel = vSpd > 15 ? 0.16 : 0.02;
      return;
    }

    if (inputLen > 1) {
      ix /= inputLen;
      iy /= inputLen;
    }

    const wantsSprint =
      !this.cctvOpen &&
      !this.inventoryOpen &&
      (this.isActionHeld('sprint') || this.touchSprintHeld || this.gamepadSprintHeld);

    if (wantsSprint && inputLen > 0.15 && !p.exhausted && p.stamina > 2) {
      p.sprinting = true;
      p.stamina = Math.max(0, p.stamina - 21 * dt);
      if (p.stamina <= 0.5) p.exhausted = true;
    } else {
      p.sprinting = false;
      const regen = inputLen > 0.15 ? 21 : 32;
      p.stamina = Math.min(p.maxStamina, p.stamina + regen * (this.matchTwist?.staminaRegenMult ?? 1) * dt);
      if (p.exhausted && p.stamina >= 20) p.exhausted = false;
    }

    const weakenMult = p.weakenedTimer > 0 ? 0.72 : 1.0;
    const curseMult = p.cursedTimer > 0 ? 0.85 : 1.0;
    const maxSpeed = (p.sprinting ? 252 : 182) * weakenMult * curseMult;
    const accel = 1600;
    const friction = 9.6;

    if (inputLen > 0.05) {
      p.vx += ix * accel * dt;
      p.vy += iy * accel * dt;
      const curSpd = Math.hypot(p.vx, p.vy);
      if (curSpd > maxSpeed) {
        const blend = lerp(curSpd, maxSpeed, Math.min(1, 15 * dt));
        p.vx = (p.vx / curSpd) * blend;
        p.vy = (p.vy / curSpd) * blend;
      }
    } else {
      const damp = Math.exp(-friction * dt);
      p.vx *= damp;
      p.vy *= damp;
      if (Math.hypot(p.vx, p.vy) < 4) {
        p.vx = 0;
        p.vy = 0;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (!this.cctvOpen) {
      const turnSens = this.globalConfig.sensitivity ?? 1;
      if (this.gamepadAimAngle !== null) {
        this.pointerActive = false;
        p.facing = lerpAngle(p.facing, this.gamepadAimAngle, Math.min(1, 22 * turnSens * dt));
      } else if (this.pointerActive) {
        const worldMouseX = this.camX + (this.mouseClientX - this.viewW * 0.5) / this.cameraZoom;
        const worldMouseY = this.camY + (this.mouseClientY - this.viewH * 0.5) / this.cameraZoom;
        const targetAngle = Math.atan2(worldMouseY - p.y, worldMouseX - p.x);
        p.facing = lerpAngle(p.facing, targetAngle, Math.min(1, 22 * turnSens * dt));
      } else if (inputLen > 0.12) {
        const targetAngle = Math.atan2(iy, ix);
        p.facing = lerpAngle(p.facing, targetAngle, Math.min(1, 16 * turnSens * dt));
      }
    }

    for (const prop of this.map.props) {
      const impact = resolveActorPropCollision(
        { x: p.x, y: p.y, vx: p.vx, vy: p.vy, radius: p.radius, floor: p.floor, mass: 1.55 },
        prop
      );
      if (impact > 52) {
        this.emitNoise(prop.x, prop.y, prop.floor, clamp(impact * 2.1, 150, 290), 'prop');
        if (this.realTime - prop.lastImpactSound > 0.35) {
          prop.lastImpactSound = this.realTime;
          this.audio.playPropClatter();
        }
      }
    }

    resolveEntityAgainstWorld(p, this.map.walls, this.map.doorways, this.map.width, this.map.height, 0.02);

    const speed = Math.hypot(p.vx, p.vy);
    p.walkCycle += speed * dt * 0.13;
    p.stepAccum += speed * dt;
    const stepSpacing = p.sprinting ? 46 : 54;
    if (p.stepAccum >= stepSpacing && speed > 18) {
      p.stepAccum = 0;
      this.audio.playFootstep(p.sprinting, false);
      if (p.sprinting) {
        this.emitNoise(p.x, p.y, p.floor, 395, 'player');
      } else {
        this.emitNoise(p.x, p.y, p.floor, 155, 'player');
      }
    }

    if (p.flashlightOn) {
      p.battery = Math.max(0, p.battery - 0.95 * dt);
      if (p.battery <= 0.1) {
        p.flashlightOn = false;
        this.audio.playFlashlightClick();
        this.showBanner('LINTERNA SIN BATERÍA', 2.0);
      }
    } else {
      p.battery = Math.min(100, p.battery + 0.55 * dt);
    }

    let inBushOrShadow = false;
    for (const hz of this.map.hidingZones) {
      if (hz.floor === p.floor && !hz.interactive && dist(p.x, p.y, hz.x, hz.y) <= hz.radius) {
        inBushOrShadow = true;
        break;
      }
    }
    p.inHidingZone = inBushOrShadow;

    let shelterName: string | null = null;
    for (const s of this.map.shelters) {
      if (pointInRect(p.x, p.y, s.bounds)) {
        shelterName = s.name;
        break;
      }
    }
    p.currentShelterName = shelterName;

    let lightExposure = p.mapLightTime > 0 ? 0.55 : 0.16;
    const pSector = getSectorAt(p.x, p.y);
    if (p.floor === 0 && sectorPower[pSector]) {
      for (const lamp of this.map.streetLamps) {
        if (lamp.broken) continue;
        const d = dist(p.x, p.y, lamp.x, lamp.y);
        if (d < lamp.radius) {
          lightExposure = Math.max(lightExposure, 0.78 * (1 - d / lamp.radius) + 0.2);
        }
      }
    }
    if (p.floor === 0) {
      for (const barrel of this.map.burningBarrels) {
        const d = dist(p.x, p.y, barrel.x, barrel.y);
        if (d < barrel.radius) {
          lightExposure = Math.max(lightExposure, 0.85 * (1 - d / barrel.radius) + 0.18);
        }
      }
    }
    if (p.flashlightOn) lightExposure = Math.max(lightExposure, 0.82);
    if (p.muzzleFlashTimer > 0) lightExposure = 1.0;
    if (inBushOrShadow && !p.flashlightOn) lightExposure *= 0.45;
    p.visibility = clamp(lightExposure, 0.1, 1);

    const targetNoise =
      p.muzzleFlashTimer > 0 ? 1.0 : speed < 15 ? 0.03 : p.sprinting ? 0.94 : 0.42;
    p.noiseLevel = lerp(p.noiseLevel, targetNoise, Math.min(1, 8 * dt));
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      if (!b.active) {
        this.projectiles.splice(i, 1);
        continue;
      }

      b.prevX = b.x;
      b.prevY = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0 || b.x < 0 || b.x > this.map.width || b.y < 0 || b.y > this.map.height) {
        b.active = false;
        this.projectiles.splice(i, 1);
        continue;
      }

      let hitWall = false;
      for (const w of this.map.walls) {
        if (w.floor !== b.floor) continue;
        const t = segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, w);
        if (t !== null) {
          this.spawnParticles(b.prevX + (b.x - b.prevX) * t, b.prevY + (b.y - b.prevY) * t, b.floor, 7, 'spark', '#fbbf24', 150);
          hitWall = true;
          break;
        }
      }
      if (!hitWall) {
        for (const d of this.map.doorways) {
          if (d.floor !== b.floor || d.barricadeHp <= 0) continue;
          const t = segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, d);
          if (t !== null) {
            this.spawnParticles(b.prevX + (b.x - b.prevX) * t, b.prevY + (b.y - b.prevY) * t, b.floor, 6, 'wood', '#a16207', 120);
            hitWall = true;
            break;
          }
        }
      }

      if (hitWall) {
        b.active = false;
        this.projectiles.splice(i, 1);
        continue;
      }

      let consumed = false;
      const projFromVent = Boolean(b.fromVent);
      if (
        b.fromOwner !== 'remote' &&
        !(this.mapId === 'factoria' && projFromVent) &&
        this.superBoss.active &&
        this.superBoss.floor === b.floor &&
        segmentHitsCircle(b.prevX, b.prevY, b.x, b.y, this.superBoss.x, this.superBoss.y, this.superBoss.radius + 4)
      ) {
        this.spawnParticles(b.x, b.y, b.floor, 10, 'spark', '#fbbf24', 180);
        this.showTipOnce('boss_immune', 'Sin efecto', 1.6);
        consumed = true;
      }

      if (!consumed && b.fromOwner !== 'remote' && !(this.mapId === 'factoria' && projFromVent)) {
        for (const c of this.companions) {
          if (!c.alive || !c.betrayed || c.floor !== b.floor) continue;
          if (segmentHitsCircle(b.prevX, b.prevY, b.x, b.y, c.x, c.y, c.radius + 4)) {
            const res = damageCompanion(c, b.damage);
            this.spawnParticles(c.x, c.y, c.floor, 14, 'blood', '#dc2626', 175);
            if (res.died) this.showBanner(`TRAIDOR ${c.name.toUpperCase()} ELIMINADO`, 2.2);
            consumed = true;
            break;
          }
        }
      }

      if (!consumed && b.fromOwner !== 'remote') {
        for (let ki = this.killers.length - 1; ki >= 0; ki--) {
          const k = this.killers[ki];
          if (!canPlayerDamageKiller(this.player, k, this.map, projFromVent)) continue;
          if (k.floor !== b.floor) continue;
          if (segmentHitsCircle(b.prevX, b.prevY, b.x, b.y, k.x, k.y, k.radius + 5)) {
            this.spawnParticles(k.x, k.y, k.floor, 16, 'blood', '#dc2626', 195);
            this.addBloodDecal(k.x, k.y, k.floor, 15 + Math.random() * 6);
            if (!this.coopActive) {
              const ang = Math.atan2(b.vy, b.vx);
              const res = applyDamageToKiller(k, b.damage, Math.cos(ang) * 240, Math.sin(ang) * 240, 0.5);
              if (res.killed) {
                this.handleKillerEliminated(ki, k);
              }
            }
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        b.active = false;
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateSpells(dt: number): void {
    for (let i = this.spells.length - 1; i >= 0; i--) {
      const sp = this.spells[i];
      if (!sp.active) {
        this.spells.splice(i, 1);
        continue;
      }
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
          this.spawnParticles(sp.x, sp.y, sp.floor, 8, 'spark', sp.color, 130);
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        for (const d of this.map.doorways) {
          if (d.floor !== sp.floor || d.barricadeHp <= 0) continue;
          if (segmentIntersectsRect(prevX, prevY, sp.x, sp.y, d) !== null) {
            this.spawnParticles(sp.x, sp.y, sp.floor, 8, 'spark', sp.color, 130);
            blocked = true;
            break;
          }
        }
      }
      if (blocked) {
        this.spells.splice(i, 1);
        continue;
      }

      // Check player hit (hidden player or player inside a Factoría vent cannot be hit by outside spells)
      if (
        sp.floor === this.player.floor &&
        !isPlayerSafelyHidden(this.player) &&
        !(this.mapId === 'factoria' && this.player.inVent) &&
        this.player.invulnTimer <= 0 &&
        this.deathDelayTimer <= 0 &&
        segmentHitsCircle(prevX, prevY, sp.x, sp.y, this.player.x, this.player.y, this.player.radius + sp.radius)
      ) {
        this.player.invulnTimer = 0.7;
        this.player.hitFlash = 0.45;
        this.trauma = Math.min(1, this.trauma + 0.5);
        this.spawnParticles(this.player.x, this.player.y, this.player.floor, 18, 'spark', sp.color, 170);
        if (sp.appliesCurse) {
          const res = applyShamanCurseToPlayer(this.player, sp.damage);
          this.audio.playShamanCurse();
          if (res.killed) {
            this.deathDelayTimer = 0.6;
            this.pendingDeathCause = `Maldición de ${sp.casterName}`;
            this.showBanner(`MALDECIDO HASTA LA MUERTE (${sp.casterName.toUpperCase()})`, 2.4);
          } else {
            this.showBanner(`¡MALDECIDO POR ${sp.casterName.toUpperCase()}! (-${sp.damage} PV)`, 2.8);
          }
        } else {
          this.player.hp = Math.max(0, this.player.hp - sp.damage);
          this.audio.playPlayerHit();
          if (this.player.hp <= 0) {
            this.deathDelayTimer = 0.6;
            this.pendingDeathCause = `Hechizo de ${sp.casterName}`;
            this.showBanner(`CAÍSTE POR HECHIZO DE ${sp.casterName.toUpperCase()}`, 2.2);
          } else {
            this.showBanner(`HECHIZO RECIBIDO (-${sp.damage} PV)`, 1.9);
          }
        }
        this.spells.splice(i, 1);
        this.pushHudSnapshot(true);
      }
    }
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    if (p.inVent || p.hidingSpotId !== null || p.drivingCarId !== null) return;
    for (const pk of this.map.pickups) {
      if (pk.collected) {
        if (
          this.coopActive ||
          pk.kind === 'code_note' ||
          pk.kind === 'tablet_cctv' ||
          pk.kind === 'escape_part' ||
          pk.kind === 'car_key'
        ) {
          continue;
        }
        pk.respawnTimer -= dt;
        if (pk.respawnTimer <= 0) pk.collected = false;
        continue;
      }

      if (pk.floor !== p.floor) continue;

      if (dist(p.x, p.y, pk.x, pk.y) < p.radius + 24) {
        const wasCollected = pk.collected;
        if (pk.kind === 'escape_part') {
          const res = collectEscapePart(p, pk.partId ?? pk.id);
          if (res.collectedNow) {
            pk.collected = true;
            this.audio.playEscapeFanfare();
            this.spawnParticles(pk.x, pk.y, pk.floor, 14, 'spark', '#f8fafc', 150);
            this.showBanner(`${pk.label ?? 'Pieza'} (${res.totalCollected}/${res.totalRequired})`, 2.6);
            this.checkAndTriggerFinalAlert();
            this.pushHudSnapshot(true);
          }
        } else if (pk.kind === 'planks' && p.planks < p.maxPlanks) {
          const added = Math.min(pk.amount, p.maxPlanks - p.planks);
          p.planks += added;
          pk.collected = true;
          pk.respawnTimer = 95;
          this.audio.playPickup();
          this.showBanner(`+${added} tablas`, 1.6);
        } else if (pk.kind === 'battery' && p.spareBatteries < 6) {
          p.spareBatteries++;
          pk.collected = true;
          pk.respawnTimer = 65;
          this.audio.playPickup();
          this.showBanner('+1 batería', 1.6);
        } else if (pk.kind === 'medkit' && p.medkits < 5) {
          p.medkits++;
          pk.collected = true;
          pk.respawnTimer = 85;
          this.audio.playPickup();
          this.showBanner('+1 botiquín', 1.6);
        } else if (pk.kind === 'bat' && (!p.hasBat || p.batUses < p.maxBatUses)) {
          p.hasBat = true;
          p.batUses = p.maxBatUses;
          if (p.equippedWeapon === 'none') p.equippedWeapon = 'bat';
          pk.collected = true;
          pk.respawnTimer = 120;
          this.audio.playPickup();
          this.showBanner('Bate', 1.8);
        } else if (pk.kind === 'axe' && (!p.hasAxe || p.axeUses < p.maxAxeUses)) {
          p.hasAxe = true;
          p.axeUses = p.maxAxeUses;
          if (p.equippedWeapon === 'none' || p.equippedWeapon === 'bat') p.equippedWeapon = 'axe';
          pk.collected = true;
          pk.respawnTimer = 130;
          this.audio.playPickup();
          this.showBanner('Hacha', 1.8);
        } else if (pk.kind === 'pistol') {
          const alreadyHad = p.hasPistol;
          p.hasPistol = true;
          if (!alreadyHad) {
            const toMag = Math.min(p.pistolMagSize, pk.amount);
            p.pistolMag = toMag;
            p.pistolReserve = Math.min(p.maxPistolReserve, p.pistolReserve + Math.max(0, pk.amount - toMag));
            p.equippedWeapon = 'pistol';
          } else {
            p.pistolReserve = Math.min(p.maxPistolReserve, p.pistolReserve + pk.amount);
          }
          p.ammo = p.pistolMag;
          pk.collected = true;
          pk.respawnTimer = 150;
          this.audio.playPickup();
          this.showBanner('Pistola 9mm', 1.8);
        } else if (pk.kind === 'ammo' && p.pistolReserve < p.maxPistolReserve) {
          p.pistolReserve = Math.min(p.maxPistolReserve, p.pistolReserve + pk.amount);
          pk.collected = true;
          pk.respawnTimer = 85;
          this.audio.playPickup();
          this.showBanner(`+${pk.amount} munición 9mm`, 1.6);
        } else if (pk.kind === 'shotgun') {
          const alreadyHad = p.hasShotgun;
          p.hasShotgun = true;
          if (!alreadyHad) {
            const toMag = Math.min(p.shotgunMagSize, pk.amount);
            p.shotgunMag = toMag;
            p.shotgunReserve = Math.min(p.maxShotgunReserve, p.shotgunReserve + Math.max(0, pk.amount - toMag));
            p.equippedWeapon = 'shotgun';
          } else {
            p.shotgunReserve = Math.min(p.maxShotgunReserve, p.shotgunReserve + pk.amount);
          }
          pk.collected = true;
          pk.respawnTimer = 160;
          this.audio.playPickup();
          this.showBanner('Escopeta', 1.8);
        } else if (pk.kind === 'machete' && (!p.hasMachete || p.macheteUses < p.maxMacheteUses)) {
          p.hasMachete = true;
          p.macheteUses = p.maxMacheteUses;
          if (p.equippedWeapon === 'none' || p.equippedWeapon === 'bat') p.equippedWeapon = 'machete';
          pk.collected = true;
          pk.respawnTimer = 115;
          this.audio.playPickup();
          this.showBanner('Machete', 1.8);
        } else if (pk.kind === 'rifle') {
          const alreadyHad = p.hasRifle;
          p.hasRifle = true;
          if (!alreadyHad) {
            const toMag = Math.min(p.rifleMagSize, pk.amount);
            p.rifleMag = toMag;
            p.rifleReserve = Math.min(p.maxRifleReserve, p.rifleReserve + Math.max(0, pk.amount - toMag));
            p.equippedWeapon = 'rifle';
          } else {
            p.rifleReserve = Math.min(p.maxRifleReserve, p.rifleReserve + pk.amount);
          }
          pk.collected = true;
          pk.respawnTimer = 155;
          this.audio.playPickup();
          this.showBanner('Rifle táctico', 1.8);
        } else if (pk.kind === 'rifle_ammo' && p.rifleReserve < p.maxRifleReserve) {
          p.rifleReserve = Math.min(p.maxRifleReserve, p.rifleReserve + pk.amount);
          pk.collected = true;
          pk.respawnTimer = 85;
          this.audio.playPickup();
          this.showBanner(`+${pk.amount} balas rifle`, 1.6);
        } else if (pk.kind === 'crossbow') {
          const alreadyHad = p.hasCrossbow;
          p.hasCrossbow = true;
          if (!alreadyHad) {
            const toMag = Math.min(p.crossbowMagSize, pk.amount);
            p.crossbowMag = toMag;
            p.crossbowReserve = Math.min(p.maxCrossbowReserve, p.crossbowReserve + Math.max(0, pk.amount - toMag));
            p.equippedWeapon = 'crossbow';
          } else {
            p.crossbowReserve = Math.min(p.maxCrossbowReserve, p.crossbowReserve + pk.amount);
          }
          pk.collected = true;
          pk.respawnTimer = 150;
          this.audio.playPickup();
          this.showBanner('Ballesta silenciosa', 1.8);
        } else if (pk.kind === 'bolts' && p.crossbowReserve < p.maxCrossbowReserve) {
          p.crossbowReserve = Math.min(p.maxCrossbowReserve, p.crossbowReserve + pk.amount);
          pk.collected = true;
          pk.respawnTimer = 85;
          this.audio.playPickup();
          this.showBanner(`+${pk.amount} virotes`, 1.6);
        } else if (pk.kind === 'flash' && (!p.hasFlash || p.flashCharges < p.maxFlashCharges)) {
          p.hasFlash = true;
          const added = Math.min(pk.amount, p.maxFlashCharges - p.flashCharges);
          p.flashCharges += Math.max(1, added);
          if (p.equippedWeapon === 'none') p.equippedWeapon = 'flash';
          pk.collected = true;
          pk.respawnTimer = 140;
          this.audio.playPickup();
          this.showBanner(`Destello (+${Math.max(1, added)})`, 1.9);
        } else if (pk.kind === 'shotgun_ammo' && p.shotgunReserve < p.maxShotgunReserve) {
          p.shotgunReserve = Math.min(p.maxShotgunReserve, p.shotgunReserve + pk.amount);
          pk.collected = true;
          pk.respawnTimer = 90;
          this.audio.playPickup();
          this.showBanner(`+${pk.amount} cartuchos`, 1.6);
        } else if (pk.kind === 'tablet_cctv') {
          const tabRes = tryPickupTablet(p);
          if (tabRes.pickedUp) {
            pk.collected = true;
            this.audio.playPickup();
            this.showBanner('Tablet CCTV', 2.2);
          } else {
            this.showTipOnce('one_tablet', 'Solo una tablet por partida', 2.0);
          }
        } else if (pk.kind === 'map_light' && p.mapLightCharges < 4) {
          p.mapLightCharges++;
          pk.collected = true;
          pk.respawnTimer = 110;
          this.audio.playPickup();
          this.showBanner('+1 bengala', 1.6);
        } else if (pk.kind === 'code_note') {
          p.hasCodeNote = true;
          p.discoveredCode = this.map.securityCode;
          pk.collected = true;
          this.audio.playPickup();
          this.showBanner(`Código · ${this.map.securityCode}`, 3.0);
        } else if (pk.kind === 'car_key' && pk.carId) {
          if (!p.carKeyIds.includes(pk.carId)) {
            p.carKeyIds.push(pk.carId);
          }
          pk.collected = true;
          this.audio.playPickup();
          this.spawnParticles(pk.x, pk.y, pk.floor, 12, 'spark', '#facc15', 140);
          this.showBanner(pk.label ?? 'Llave de auto', 2.4);
          this.pushHudSnapshot(true);
        }
        if (this.coopActive && !wasCollected && pk.collected) {
          this.callbacks.onCoopWorldEvent?.({
            kind: 'pickup_taken',
            targetId: pk.id,
          });
        }
      }
    }
  }

  private enterHidingSpot(hz: HidingZone): void {
    this.player.hidingSpotId = hz.id;
    this.player.hidingSpotLabel = hz.label;
    this.player.x = hz.x;
    this.player.y = hz.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.flashlightOn = false;
    this.hideGraceTimer = 0.28;
    this.audio.playHideDoor();

    const cycle = computeCycleState(this.survivedSeconds);
    notifyEnemiesOfPlayerHide(
      this.killers,
      this.superBoss,
      this.player,
      this.map,
      cycle.killerVisionMult
    );
    this.pushHudSnapshot(true);
  }

  private exitHidingSpot(): void {
    this.player.hidingSpotId = null;
    this.player.hidingSpotLabel = null;
    this.audio.playHideDoor();
    this.pushHudSnapshot(true);
  }

  private enterVent(vent: VentNode): void {
    this.player.inVent = true;
    this.player.activeVentId = vent.id;
    this.player.x = vent.x;
    this.player.y = vent.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.flashlightOn = false;
    this.audio.playVentGrate();

    const cycle = computeCycleState(this.survivedSeconds);
    const seen = notifyEnemiesOfPlayerHide(
      this.killers,
      this.superBoss,
      this.player,
      this.map,
      cycle.killerVisionMult
    );
    if (seen.witnesses.length > 0) {
      this.showBanner('Te vieron entrar', 2.2);
    } else {
      this.showTipOnce('vent_move', 'Ducto de ventilación', 2.0);
    }
    this.pushHudSnapshot(true);
  }

  private exitVent(): void {
    const node = this.map.vents.find((v) => v.id === this.player.activeVentId);
    if (!node) return;
    this.player.inVent = false;
    this.player.activeVentId = null;
    this.player.x = node.x;
    this.player.y = node.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.audio.playVentGrate();
    this.pushHudSnapshot(true);
  }

  private findBestInteractTarget(sectorPower: Record<SectorId, boolean>): InteractPrompt | null {
    const p = this.player;

    if (p.drivingCarId) {
      const car = this.map.cars.find((c) => c.id === p.drivingCarId);
      if (car) {
        return {
          kind: 'car',
          label: 'Salir del auto',
          sublabel: `${car.name} · Gas ${Math.round(car.fuel)}%`,
          targetId: car.id,
          worldX: car.x,
          worldY: car.y - 38,
        };
      }
    }

    if (p.hidingSpotId) {
      return {
        kind: 'hide',
        label: 'Salir',
        sublabel: p.hidingSpotLabel ?? '',
        targetId: p.hidingSpotId,
        worldX: p.x,
        worldY: p.y - 24,
      };
    }

    if (p.inVent) {
      const vent = p.activeVentId ? this.map.vents.find((v) => v.id === p.activeVentId) : null;
      if (vent) {
        return {
          kind: 'vent',
          label: 'Salir del ducto',
          sublabel: vent.label,
          targetId: vent.id,
          worldX: vent.x,
          worldY: vent.y - 24,
        };
      }
      return null;
    }

    // 0a. La Factoría Stealable Cars (Estacionamiento & Streets) & Vestidores Lockers
    if (p.floor === 0) {
      for (const car of this.map.cars) {
        if (dist(p.x, p.y, car.x, car.y) < car.radius + 44) {
          const check = canPlayerDriveCar(p, car);
          return {
            kind: 'car',
            label: car.broken
              ? 'Auto destruido'
              : check.ok
                ? 'Conducir'
                : check.reason === 'no_key'
                  ? 'Sin llave'
                  : 'Sin gasolina',
            sublabel: `${car.name} · Gas ${Math.round(car.fuel)}%`,
            targetId: car.id,
            worldX: car.x,
            worldY: car.y - 34,
          };
        }
      }

      for (const lk of this.map.lockers) {
        if (lk.searched || lk.floor !== p.floor) continue;
        if (dist(p.x, p.y, lk.x, lk.y) < 58) {
          return {
            kind: 'locker',
            label: 'Revisar casillero',
            sublabel: lk.label,
            targetId: lk.id,
            worldX: lk.x,
            worldY: lk.y - 24,
          };
        }
      }
    }

    // 0. Factory Stations (Power Plant & Resource Stashes)
    for (const st of this.map.stations) {
      if (st.floor !== p.floor) continue;
      if (dist(p.x, p.y, st.x, st.y) < 76) {
        if (st.kind === 'power_plant') {
          return {
            kind: 'power_plant',
            label: this.factoryPowerOn ? 'Apagar planta' : 'Arrancar planta',
            sublabel: st.label,
            targetId: st.id,
            worldX: st.x,
            worldY: st.y - 28,
          };
        }
        if (st.kind === 'resource_stash' && !st.collected) {
          return {
            kind: 'resource_stash',
            label: `Robar (${p.stolenResources + 1}/${p.requiredResources})`,
            sublabel: st.label,
            targetId: st.id,
            worldX: st.x,
            worldY: st.y - 28,
          };
        }
      }
    }

    // 0b. Interactive Puzzle Terminals
    for (const pz of this.map.puzzles) {
      if (pz.solved || pz.floor !== p.floor) continue;
      if (dist(p.x, p.y, pz.x, pz.y) < 62) {
        return {
          kind: 'puzzle',
          label: pz.shortLabel,
          sublabel: pz.title,
          targetId: pz.id,
          worldX: pz.x,
          worldY: pz.y - 26,
        };
      }
    }

    // 1. Camera Room Terminal
    const term = this.findNearbyCameraTerminal();
    if (term) {
      const hasPower = sectorPower[term.sector];
      if (!p.hasSignalActivated && this.map.escapeKind === 'factory_gate') {
        return {
          kind: 'evac_signal',
          label: hasPower ? 'Desactivar cierre' : 'Sin electricidad',
          sublabel: term.name,
          targetId: term.id,
          worldX: term.x,
          worldY: term.y - 26,
        };
      }
      return {
        kind: 'camera_terminal',
        label: hasPower ? 'Cámaras CCTV' : 'Sin electricidad',
        sublabel: term.name,
        targetId: term.id,
        worldX: term.x,
        worldY: term.y - 26,
      };
    }

    // 2. Secret Easter Egg Escape (ONLY revealed & interactable once ALL 5 puzzles are solved!)
    if (p.floor === 0 && this.secretEscapeUnlocked && this.map.secretEscape.unlocked) {
      const se = this.map.secretEscape;
      if (dist(p.x, p.y, se.x, se.y) < se.radius + 36) {
        return {
          kind: 'secret_escape',
          label: `Escapar · ${se.name}`,
          sublabel: 'Final Secreto · Mantener',
          targetId: se.id,
          worldX: se.x,
          worldY: se.y - 34,
          progress: se.extractProgress,
        };
      }
    }

    // 2a. Unpredictable Supply Drop Crates (high-risk high-reward airdrops!)
    if (p.floor === 0) {
      for (const drop of this.supplyDrops) {
        if (drop.collected) continue;
        if (dist(p.x, p.y, drop.x, drop.y) < 76) {
          return {
            kind: 'supply_drop',
            label: 'Abrir suministro',
            sublabel: `Caja aérea · ${drop.sector}`,
            targetId: drop.id,
            worldX: drop.x,
            worldY: drop.y - 26,
          };
        }
      }
    }

    // 2b. Map-Specific Escape Route (Auto in Vecindario · Bote del Río in Selva · Puerta de Entrada in Factoría)
    if (p.floor === 0) {
      for (const er of this.map.escapeRoutes) {
        if (!er.activeThisSession) continue;
        if (dist(p.x, p.y, er.x, er.y) < er.radius + 38) {
          if (this.map.escapeKind === 'factory_gate') {
            const ready = this.areFactoryTasksDone();
            if (!ready) {
              return {
                kind: 'escape',
                label: 'Puerta bloqueada',
                sublabel: 'Desactiva los sistemas',
                targetId: er.id,
                worldX: er.x,
                worldY: er.y - 34,
              };
            }
            return {
              kind: 'escape',
              label: 'Abrir puerta de entrada',
              sublabel: 'Mantener',
              targetId: er.id,
              worldX: er.x,
              worldY: er.y - 34,
              progress: er.extractProgress,
            };
          }

          // Car (Vecindario) or Boat (Selva)
          const total = p.requiredPartIds.length;
          const installed = p.installedPartIds.length;
          const pending = p.collectedPartIds.length - installed;
          if (installed < total) {
            return {
              kind: 'escape',
              label: pending > 0 ? `Instalar piezas (+${pending})` : `Faltan ${total - installed} piezas`,
              sublabel: `${er.name} · ${installed}/${total}`,
              targetId: er.id,
              worldX: er.x,
              worldY: er.y - 34,
              progress: total > 0 ? installed / total : 0,
            };
          }
          return {
            kind: 'escape',
            label: this.map.escapeKind === 'car' ? 'Arrancar auto' : 'Zarpar en bote',
            sublabel: 'Mantener',
            targetId: er.id,
            worldX: er.x,
            worldY: er.y - 34,
            progress: er.extractProgress,
          };
        }
      }
    }

    // 2b. Ventilation Duct Grates (La Factoría!)
    const nearVent = findNearestVentNode(p.x, p.y, p.floor, this.map, 64);
    if (nearVent) {
      return {
        kind: 'vent',
        label: 'Entrar al ducto',
        sublabel: nearVent.label,
        targetId: nearVent.id,
        worldX: nearVent.x,
        worldY: nearVent.y - 24,
      };
    }

    // 3. Staircases
    for (const st of this.map.stairs) {
      const cx = st.x + st.w * 0.5;
      const cy = st.y + st.h * 0.5;
      if (dist(p.x, p.y, cx, cy) < 56) {
        return {
          kind: 'stairs',
          label: p.floor === 0 ? 'Subir P2' : 'Bajar PB',
          sublabel: 'Escaleras',
          targetId: st.id,
          worldX: cx,
          worldY: cy - 24,
        };
      }
    }

    // 4. Interactive Hiding Spots
    for (const hz of this.map.hidingZones) {
      if (!hz.interactive || hz.floor !== p.floor) continue;
      if (dist(p.x, p.y, hz.x, hz.y) < hz.radius + 22) {
        return {
          kind: 'hide',
          label: 'Esconderse',
          sublabel: hz.label,
          targetId: hz.id,
          worldX: hz.x,
          worldY: hz.y - 24,
        };
      }
    }

    // 4b. Room Charging Outlets (Plug in or Pick up persistent Tablet!)
    if (p.hasTablet && !p.tabletBroken) {
      for (const outlet of this.map.chargingOutlets) {
        if (outlet.floor !== p.floor) continue;
        if (dist(p.x, p.y, outlet.x, outlet.y) < 58) {
          const isPluggedHere = p.tabletChargingOutletId === outlet.id;
          if (isPluggedHere) {
            return {
              kind: 'charge_tablet',
              label: `Recoger tablet (${Math.round(p.tabletBattery)}%)`,
              sublabel: `Sobrecargas ${p.tabletSurgeCount}/${MAX_TABLET_SURGES}`,
              targetId: outlet.id,
              worldX: outlet.x,
              worldY: outlet.y - 24,
            };
          }
          if (!p.tabletChargingOutletId) {
            const hasPower = sectorPower[outlet.sector];
            return {
              kind: 'charge_tablet',
              label: hasPower ? 'Cargar tablet' : 'Sin luz',
              sublabel: outlet.shelterName,
              targetId: outlet.id,
              worldX: outlet.x,
              worldY: outlet.y - 24,
            };
          }
        }
      }
    }

    // 5. Power Breakers (non-Factoría; Factoría uses Planta Eléctrica Central)
    if (p.floor === 0 && this.mapId !== 'factoria') {
      for (const b of this.map.breakers) {
        if (dist(p.x, p.y, b.x, b.y) < 62) {
          return {
            kind: 'breaker',
            label: b.powered ? `Cortar luz · ${b.sector}` : `Restaurar luz · ${b.sector}`,
            sublabel: 'Transformador',
            targetId: b.id,
            worldX: b.x,
            worldY: b.y - 26,
          };
        }
      }
    }

    // 6. Barricadeable Doorways
    let closestDoor: Doorway | null = null;
    let bestD = 66;
    for (const d of this.map.doorways) {
      if (d.floor !== p.floor) continue;
      const dd = dist(p.x, p.y, d.x + d.w * 0.5, d.y + d.h * 0.5);
      if (dd < bestD) {
        bestD = dd;
        closestDoor = d;
      }
    }

    if (closestDoor) {
      const needsRepair = closestDoor.barricadeHp < closestDoor.maxBarricadeHp;
      const isClosed = closestDoor.barricadeHp > 0;
      return {
        kind: 'barricade',
        label: !isClosed ? 'Barricar' : needsRepair ? 'Reforzar' : 'Abrir',
        sublabel: !isClosed || needsRepair ? `${p.planks}/${p.maxPlanks} tablas` : '',
        targetId: closestDoor.id,
        worldX: closestDoor.x + closestDoor.w * 0.5,
        worldY: closestDoor.y + closestDoor.h * 0.5 - 24,
      };
    }

    return null;
  }

  private executeInteract(edgeTriggered: boolean, dt = 0): void {
    const prompt = this.activePrompt;
    if (!prompt) return;

    if (prompt.kind === 'hide' && edgeTriggered) {
      if (this.player.hidingSpotId) {
        this.exitHidingSpot();
      } else {
        const hz = this.map.hidingZones.find((h) => h.id === prompt.targetId);
        if (hz) this.enterHidingSpot(hz);
      }
      return;
    }

    if (prompt.kind === 'vent' && edgeTriggered) {
      if (this.player.inVent) {
        this.exitVent();
      } else {
        const vent = this.map.vents.find((v) => v.id === prompt.targetId);
        if (vent) this.enterVent(vent);
      }
      return;
    }

    if (prompt.kind === 'car' && edgeTriggered) {
      const car = this.map.cars.find((c) => c.id === prompt.targetId);
      if (!car) return;
      if (this.player.drivingCarId === car.id) {
        exitCar(this.player, car, this.map);
        this.audio.playHideDoor();
        this.pushHudSnapshot(true);
      } else {
        const check = canPlayerDriveCar(this.player, car);
        if (check.ok) {
          enterCar(this.player, car);
          this.audio.playPowerToggle(true);
          this.emitNoise(car.x, car.y, 0, 540, 'player');
          this.showBanner(`${car.name} · Gas ${Math.round(car.fuel)}%`, 2.0);
          this.pushHudSnapshot(true);
        } else if (check.reason === 'broken') {
          this.showBanner('Auto destruido', 1.8);
        } else if (check.reason === 'no_key') {
          this.showBanner('Falta llave (Vestidores o dueño)', 2.2);
        } else {
          this.showBanner('Sin gasolina', 1.8);
        }
      }
      return;
    }

    if (prompt.kind === 'locker' && edgeTriggered) {
      const lk = this.map.lockers.find((l) => l.id === prompt.targetId);
      if (!lk || lk.searched) return;
      const res = searchLocker(lk, this.player, this.map);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'locker_searched',
          targetId: lk.id,
          playerName: this.coopLocalName,
        });
      }
      this.audio.playHideDoor();
      this.emitNoise(lk.x, lk.y, 0, 220, 'player');
      if (res.foundCarKeyId) {
        this.audio.playPickup();
        this.spawnParticles(lk.x, lk.y, 0, 14, 'spark', '#facc15', 140);
        this.showBanner(`Llave encontrada · ${res.carName ?? 'Auto'}`, 2.6);
      } else {
        this.showBanner('Casillero vacío', 1.5);
      }
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'power_plant' && edgeTriggered) {
      this.factoryPowerOn = !this.factoryPowerOn;
      for (const b of this.map.breakers) {
        b.powered = this.factoryPowerOn;
        b.outageTimer = this.factoryPowerOn ? 0 : 9999;
      }
      if (this.factoryPowerOn) {
        if (this.difficulty === 'pesadilla') {
          this.factoryPowerOutageTimer = 14;
          this.audio.playPurgeSiren();
          this.spawnParticles(this.player.x, this.player.y, 0, 22, 'spark', '#ef4444', 190);
          this.emitNoise(this.player.x, this.player.y, 0, 2600, 'escape_alarm');
          if (!this.coopActive) {
            triggerFinalMissionGlobalAlert(this.killers, { x: this.player.x, y: this.player.y }, 0);
          }
          this.showBanner('¡ALERTA DE PURGA! TODOS TE PERSIGUEN', 3.4);
        } else {
          const outageBase = this.difficulty === 'dificil' ? 72 : 360;
          this.factoryPowerOutageTimer = outageBase + Math.floor(this.rng() * 30);
          this.audio.playPowerToggle(true);
          this.spawnParticles(this.player.x, this.player.y, 0, 18, 'spark', '#38bdf8', 170);
          this.emitNoise(this.player.x, this.player.y, 0, 560, 'breaker');
          this.showBanner('Planta activa', 2.2);
        }
      } else {
        this.blackoutsTriggered++;
        this.audio.playPowerToggle(false);
        this.spawnParticles(this.player.x, this.player.y, 0, 18, 'spark', '#f59e0b', 170);
        this.emitNoise(this.player.x, this.player.y, 0, 520, 'breaker');
        if (this.player.tabletChargingSector) {
          const surgeRes = handleSectorBlackoutForTablet(this.player, this.player.tabletChargingSector);
          if (surgeRes.surged) this.audio.playVoltageSurge();
        }
        this.showBanner('Planta apagada', 2.2);
      }
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'power_plant_restarted',
          amount: this.factoryPowerOn ? 1 : 0,
          playerName: this.coopLocalName,
        });
      }
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'resource_stash' && edgeTriggered) {
      const st = this.map.stations.find((s) => s.id === prompt.targetId);
      if (!st || st.collected) return;
      st.collected = true;
      this.player.stolenResources = this.map.stations.filter(
        (s) => s.kind === 'resource_stash' && s.collected
      ).length;
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'resource_stash_taken',
          targetId: st.id,
          playerName: this.coopLocalName,
        });
      }
      this.audio.playEscapeFanfare();
      this.spawnParticles(st.x, st.y, st.floor, 18, 'spark', '#facc15', 165);
      this.emitNoise(st.x, st.y, st.floor, 540, 'breaker');
      this.showBanner(`${st.label} (${this.player.stolenResources}/${this.player.requiredResources})`, 2.4);
      this.checkAndTriggerFinalAlert();
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'puzzle' && edgeTriggered) {
      const pz = this.map.puzzles.find((n) => n.id === prompt.targetId);
      if (!pz || pz.solved) return;
      this.clearInputs();
      this.activePuzzleId = pz.id;
      this.callbacks.onOpenPuzzle?.({
        nodeId: pz.id,
        kind: pz.kind,
        title: pz.title,
        sector: pz.sector,
        hintCode: pz.kind === 'keypad' && this.player.hasCodeNote ? this.map.securityCode : null,
      });
      return;
    }

    if (prompt.kind === 'evac_signal' && edgeTriggered) {
      const term = this.map.cameraTerminals.find((t) => t.id === prompt.targetId);
      if (!term) return;
      const sectorPower = this.getSectorPowerMap();
      if (this.mapId === 'factoria' ? !this.factoryPowerOn : !sectorPower[term.sector]) {
        this.showBanner('Sin electricidad', 2.0);
        return;
      }
      this.player.hasSignalActivated = true;
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'evac_signal_activated',
          targetId: term.id,
          playerName: this.coopLocalName,
        });
      }
      this.audio.playEscapeFanfare();
      this.emitNoise(term.x, term.y, 0, 620, 'breaker');
      this.showBanner('Cierre desactivado', 2.4);
      this.checkAndTriggerFinalAlert();
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'camera_terminal' && edgeTriggered) {
      this.triggerCctvToggle();
      return;
    }

    if (prompt.kind === 'stairs' && edgeTriggered) {
      const st = this.map.stairs.find((s) => s.id === prompt.targetId);
      if (!st) return;
      const goingUp = this.player.floor === 0;
      this.player.floor = goingUp ? 1 : 0;
      const exit = goingUp ? st.exitUpper : st.exitGround;
      this.player.x = exit.x;
      this.player.y = exit.y;
      this.player.vx = 0;
      this.player.vy = 0;
      this.audio.playStairsStep();
      this.emitNoise(exit.x, exit.y, this.player.floor, 145, 'player');
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'secret_escape') {
      if (!this.secretEscapeUnlocked || !this.map.secretEscape.unlocked) return;
      const se = this.map.secretEscape;
      const step = edgeTriggered ? 0.12 : dt * 0.24;
      se.extractProgress = clamp(se.extractProgress + step, 0, 1);

      this.escapeAlarmTimer -= edgeTriggered ? 0.35 : dt;
      if (this.escapeAlarmTimer <= 0) {
        this.escapeAlarmTimer = 1.15;
        this.audio.playEscapeAlarm();
        this.emitNoise(se.x, se.y, 0, 1400, 'escape_alarm');
      }

      if (se.extractProgress >= 1) {
        if (this.coopActive) {
          this.callbacks.onCoopWorldEvent?.({
            kind: 'team_escaped',
            targetId: se.name,
            itemKind: 'secret',
            playerName: this.coopLocalName,
          });
        }
        this.audio.playEscapeFanfare();
        this.finishRun('escaped', se.name, null, 'secret');
      }
      return;
    }

    if (prompt.kind === 'supply_drop') {
      if (!edgeTriggered) return;
      const drop = this.supplyDrops.find((d) => d.id === prompt.targetId && !d.collected);
      if (!drop) return;
      const res = collectSupplyDrop(drop, this.player, this.globalConfig.loot);
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'supply_drop_taken',
          targetId: drop.id,
        });
      }
      this.audio.playPickup();
      this.spawnParticles(drop.x, drop.y, 0, 20, 'spark', '#f59e0b', 160);
      this.showBanner(res.summary, 3.0);
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'escape') {
      const er = this.map.escapeRoutes.find((r) => r.id === prompt.targetId);
      if (!er) return;

      if (this.map.escapeKind === 'factory_gate') {
        if (!this.areFactoryTasksDone()) {
          if (edgeTriggered) this.showBanner('Puerta bloqueada', 2.0);
          return;
        }
      } else {
        if (this.player.installedPartIds.length < this.player.requiredPartIds.length) {
          if (edgeTriggered) {
            const inst = installEscapeParts(this.player);
            if (inst.installedNow > 0) {
              if (this.coopActive) {
                this.callbacks.onCoopWorldEvent?.({
                  kind: 'escape_part_installed',
                  targetId: er.id,
                  amount: inst.totalInstalled,
                  playerName: this.coopLocalName,
                });
              }
              this.audio.playBarricadeBuild();
              this.spawnParticles(er.x, er.y, 0, 16, 'spark', '#f8fafc', 160);
              this.emitNoise(er.x, er.y, 0, 560, 'player');
              this.showBanner(
                inst.allInstalled
                  ? this.map.escapeKind === 'car'
                    ? 'Auto listo'
                    : 'Bote listo'
                  : `${inst.totalInstalled}/${inst.totalRequired} piezas instaladas`,
                2.4
              );
            } else {
              const rem = this.player.requiredPartIds.length - this.player.installedPartIds.length;
              this.showBanner(`Faltan ${rem} piezas`, 2.0);
            }
            this.pushHudSnapshot(true);
          }
          return;
        }
      }

      // Ready to escape! Hold Space to start car / sail boat / open entrance gate!
      const step = edgeTriggered ? 0.1 : dt * 0.2;
      er.extractProgress = clamp(er.extractProgress + step, 0, 1);

      this.escapeAlarmTimer -= edgeTriggered ? 0.35 : dt;
      if (this.escapeAlarmTimer <= 0) {
        this.escapeAlarmTimer = 1.15;
        this.audio.playEscapeAlarm();
        this.emitNoise(er.x, er.y, 0, 1550, 'escape_alarm');
      }

      if (er.extractProgress >= 1) {
        if (this.coopActive) {
          this.callbacks.onCoopWorldEvent?.({
            kind: 'team_escaped',
            targetId: er.name,
            itemKind: 'normal',
            playerName: this.coopLocalName,
          });
        }
        this.audio.playEscapeFanfare();
        this.finishRun('escaped', er.name, null, 'normal');
      }
      return;
    }

    if (!edgeTriggered) return;

    if (prompt.kind === 'charge_tablet') {
      const outlet = this.map.chargingOutlets.find((o) => o.id === prompt.targetId);
      if (!outlet) return;
      if (this.player.tabletChargingOutletId === outlet.id) {
        unplugTablet(this.player);
        this.audio.playPickup();
        this.showBanner(`Tablet · ${Math.round(this.player.tabletBattery)}%`, 1.8);
      } else {
        const plugged = plugTabletAtOutlet(this.player, outlet);
        if (plugged) {
          const sectorPower = this.getSectorPowerMap();
          this.audio.playFlashlightClick();
          this.showBanner(
            sectorPower[outlet.sector] ? `Cargando · ${outlet.sector}` : `Sin luz · ${outlet.sector}`,
            2.0
          );
        }
      }
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'breaker') {
      const b = this.map.breakers.find((br) => br.id === prompt.targetId);
      if (!b || b.cooldown > 0) return;
      b.powered = !b.powered;
      b.cooldown = 2.0;
      if (!b.powered) {
        b.outageTimer = 65;
        b.sabotagedByKiller = false;
        this.blackoutsTriggered++;
        this.audio.playPowerToggle(false);
        this.spawnParticles(b.x, b.y, 0, 16, 'spark', '#f59e0b', 165);
        this.emitNoise(b.x, b.y, 0, 420, 'breaker');
        const surgeRes = handleSectorBlackoutForTablet(this.player, b.sector);
        if (surgeRes.surged) {
          this.audio.playVoltageSurge();
          this.showBanner(
            surgeRes.brokenNow
              ? 'Tablet averiada'
              : `Sobrecarga · ${surgeRes.surgeCount}/${MAX_TABLET_SURGES}`,
            2.6
          );
        } else {
          this.showBanner(`Apagón · ${b.sector}`, 1.8);
        }
      } else {
        b.outageTimer = this.difficulty === 'pesadilla' ? 14 : 0;
        b.sabotagedByKiller = false;
        if (this.difficulty === 'pesadilla') {
          this.audio.playPurgeSiren();
          this.spawnParticles(b.x, b.y, 0, 20, 'spark', '#ef4444', 180);
          this.emitNoise(b.x, b.y, 0, 2600, 'escape_alarm');
          if (!this.coopActive) {
            triggerFinalMissionGlobalAlert(this.killers, { x: b.x, y: b.y }, 0);
          }
          this.showBanner('¡ALERTA DE PURGA! TODOS TE PERSIGUEN', 3.4);
        } else {
          this.audio.playPowerToggle(true);
          this.spawnParticles(b.x, b.y, 0, 14, 'spark', '#38bdf8', 140);
          this.emitNoise(b.x, b.y, 0, 320, 'breaker');
          this.showBanner(`Luz · ${b.sector}`, 1.8);
        }
      }
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'breaker_toggle',
          targetId: b.id,
          amount: b.powered ? 1 : 0,
        });
      }
      this.pushHudSnapshot(true);
      return;
    }

    if (prompt.kind === 'barricade') {
      const d = this.map.doorways.find((dr) => dr.id === prompt.targetId);
      if (!d) return;
      const dcx = d.x + d.w * 0.5;
      const dcy = d.y + d.h * 0.5;

      if (d.barricadeHp >= d.maxBarricadeHp) {
        d.barricadeHp = 0;
        d.barricadeLevel = 0;
        this.player.planks = Math.min(this.player.maxPlanks, this.player.planks + 1);
        this.audio.playBarricadeBuild();
      } else if (this.player.planks > 0) {
        this.player.planks--;
        d.barricadeLevel = Math.min(2, d.barricadeLevel + 1);
        d.maxBarricadeHp = d.barricadeLevel === 2 ? 175 : 110;
        d.barricadeHp = d.maxBarricadeHp;
        this.barricadesBuilt++;
        this.audio.playBarricadeBuild();
        this.spawnParticles(dcx, dcy, d.floor, 10, 'wood', '#b45309', 110);
        this.emitNoise(dcx, dcy, d.floor, 275, 'player');
      } else {
        this.showBanner('Sin tablas', 1.5);
      }
      if (this.coopActive) {
        this.callbacks.onCoopWorldEvent?.({
          kind: 'door_barricade',
          targetId: d.id,
          amount: d.barricadeHp,
        });
      }
      this.pushHudSnapshot(true);
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-4.5 * dt);
      p.vy *= Math.exp(-4.5 * dt);
    }
  }

  private finishRun(
    outcome: 'escaped' | 'caught',
    escapeRouteName: string | null,
    causeOfDeath: string | null,
    endingKind: 'normal' | 'secret' = 'normal'
  ): void {
    this.clearInputs();
    this.cctvOpen = false;
    this.activeTerminalId = null;
    this.usingTabletCctv = false;
    this.closePuzzle();
    this.audio.setAmbientActive(false, 0);

    if (this.survivedSeconds > this.bestSeconds) {
      this.bestSeconds = this.survivedSeconds;
      try {
        window.localStorage.setItem(BEST_TIME_KEY, String(Math.floor(this.bestSeconds)));
      } catch {
        // Ignore storage errors
      }
    }

    const cycle = computeCycleState(this.survivedSeconds);
    const stats: RunStats = {
      outcome,
      endingKind: outcome === 'escaped' ? endingKind : undefined,
      mapId: this.mapId,
      survivedSeconds: this.survivedSeconds,
      nightsSurvived: cycle.dayNumber,
      barricadesBuilt: this.barricadesBuilt,
      blackoutsTriggered: this.blackoutsTriggered,
      killersEliminated: this.killersEliminated,
      puzzlesSolved: this.puzzlesSolved,
      escapeRouteName,
      causeOfDeath,
      bestSeconds: this.bestSeconds,
      sessionSeed: this.map.seed,
    };

    this.setMode('gameover');
    this.callbacks.onRunEnd(stats);
    this.pushHudSnapshot(true);
  }

  private buildMissions(): MissionStatus[] {
    const activeRoute = this.map.escapeRoutes.find((r) => r.activeThisSession) ?? this.map.escapeRoutes[0];
    const secretMission: MissionStatus[] = this.secretEscapeUnlocked
      ? [
          {
            id: 'secret_escape',
            shortLabel: `★ ${this.map.secretEscape.name}`,
            hint: `Final Secreto · ${this.map.secretEscape.name}`,
            sector: this.map.secretEscape.sector,
            floor: 0,
            done: false,
            x: this.map.secretEscape.x,
            y: this.map.secretEscape.y,
          },
        ]
      : [];

    // Vecindario (Car Escape) & La Selva (Boat Escape): collect all 5 parts scattered on the map & assemble to escape!
    if (this.map.escapeKind === 'car' || this.map.escapeKind === 'boat') {
      const isCar = this.map.escapeKind === 'car';
      const total = this.player.requiredPartIds.length;
      const collected = this.player.collectedPartIds.length;
      const installed = this.player.installedPartIds.length;
      const uncollected = this.map.pickups.filter((pk) => pk.kind === 'escape_part' && !pk.collected);
      const nearestPart = uncollected[0];

      return [
        {
          id: 'escape_parts',
          shortLabel: isCar ? `Piezas del auto (${collected}/${total})` : `Piezas del bote (${collected}/${total})`,
          hint: nearestPart ? `${nearestPart.label ?? 'Pieza'}` : 'Todas las piezas',
          sector: nearestPart ? getSectorAt(nearestPart.x, nearestPart.y) : activeRoute?.sector ?? 'NE',
          floor: nearestPart?.floor ?? 0,
          done: total > 0 && collected >= total,
          x: nearestPart?.x ?? activeRoute?.x ?? 5000,
          y: nearestPart?.y ?? activeRoute?.y ?? 3750,
        },
        {
          id: 'escape',
          shortLabel: isCar ? `Auto de escape (${installed}/${total})` : `Bote del río (${installed}/${total})`,
          hint: isCar ? 'Auto de Escape' : 'Bote del Río',
          sector: activeRoute?.sector ?? 'NE',
          floor: 0,
          done: false,
          x: activeRoute?.x ?? 9400,
          y: activeRoute?.y ?? 3160,
        },
        ...secretMission,
      ];
    }

    // La Factoría (Entrance Gate Deactivation): steal 4 supplies + disable gate lock in Camera Room!
    // (The 5 optional puzzles remain an unannounced Easter Egg that unlocks the Secret Underground Tunnel ending!)
    const nextLoot =
      this.map.stations.find((s) => s.kind === 'resource_stash' && !s.collected) ??
      this.map.stations.find((s) => s.kind === 'resource_stash');
    const term = this.map.cameraTerminals[0];

    return [
      {
        id: 'factory_loot',
        shortLabel: `Suministros (${this.player.stolenResources}/${this.player.requiredResources})`,
        hint: nextLoot ? nextLoot.label : 'Suministros',
        sector: nextLoot?.sector ?? 'NE',
        floor: nextLoot?.floor ?? 0,
        done: this.player.stolenResources >= this.player.requiredResources,
        x: nextLoot?.x ?? 6500,
        y: nextLoot?.y ?? 3000,
      },
      {
        id: 'signal',
        shortLabel: 'Desactivar cierre · Cámaras',
        hint: 'Cuarto de Cámaras',
        sector: term?.sector ?? 'NW',
        floor: 0,
        done: this.player.hasSignalActivated,
        x: term?.x ?? 3800,
        y: term?.y ?? 1400,
      },
      {
        id: 'escape',
        shortLabel: 'Puerta de Entrada',
        hint: 'Puerta de Entrada',
        sector: activeRoute?.sector ?? 'NW',
        floor: 0,
        done: false,
        x: activeRoute?.x ?? 420,
        y: activeRoute?.y ?? 3750,
      },
      ...secretMission,
    ];
  }

  private buildMinimapSnapshot(sectorPower: Record<SectorId, boolean>): MinimapSnapshot {
    const notePk = !this.player.hasCodeNote
      ? this.map.pickups.find((pk) => pk.kind === 'code_note' && !pk.collected)
      : undefined;

    const escapeReady = this.isEscapeReady();

    const revealedKillers =
      this.player.mapLightTime > 0
        ? this.killers
            .filter((k) => k.state !== 'downed')
            .map((k) => ({
              x: k.x,
              y: k.y,
              floor: k.floor,
              chasing: k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph',
              category: k.category,
            }))
        : [];

    const spec = this.getSpectatedRemotePlayer();
    const viewActorX = spec ? spec.x : this.player.x;
    const viewActorY = spec ? spec.y : this.player.y;
    const viewActorFacing = spec ? spec.facing : this.player.facing;
    const viewActorFloor = spec ? spec.floor : this.player.floor;

    return {
      mapId: this.mapId,
      width: this.map.width,
      height: this.map.height,
      playerX: viewActorX,
      playerY: viewActorY,
      playerFacing: viewActorFacing,
      playerFloor: viewActorFloor,
      playerSector: getSectorAt(viewActorX, viewActorY),
      sectorPower,
      roads: this.map.roads,
      shelters: this.cachedMinimapShelters,
      breakers: this.map.breakers.map((b) => ({
        id: b.id,
        sector: b.sector,
        x: b.x,
        y: b.y,
        powered: b.powered,
      })),
      cameraTerminals: this.cachedMinimapTerminals,
      cameras: this.map.cameras.map((c) => ({
        id: c.id,
        code: c.code,
        sector: c.sector,
        x: c.x,
        y: c.y,
        powered: sectorPower[c.sector],
      })),
      chargingOutlets: this.map.chargingOutlets.map((o) => ({
        id: o.id,
        sector: o.sector,
        x: o.x,
        y: o.y,
        hasTablet: this.player.tabletChargingOutletId === o.id,
      })),
      puzzles: this.map.puzzles.map((pz) => ({
        id: pz.id,
        kind: pz.kind,
        shortLabel: pz.shortLabel,
        sector: pz.sector,
        floor: pz.floor,
        x: pz.x,
        y: pz.y,
        solved: pz.solved,
      })),
      codeNotePos: notePk ? { x: notePk.x, y: notePk.y, sector: this.map.codeNoteSector } : null,
      stations: this.map.stations.map((st) => ({
        id: st.id,
        kind: st.kind,
        label: st.label,
        sector: st.sector,
        x: st.x,
        y: st.y,
        done: st.kind === 'power_plant' ? this.factoryPowerOn : Boolean(st.collected),
      })),
      ventTunnels: this.cachedMinimapVentTunnels,
      escapeRoutes: this.map.escapeRoutes
        .filter((r) => r.activeThisSession)
        .map((r) => ({
          id: r.id,
          name: r.name,
          sector: r.sector,
          x: r.x,
          y: r.y,
          ready: escapeReady,
          kind: this.map.escapeKind,
        })),
      escapeParts: this.map.pickups
        .filter((pk) => pk.kind === 'escape_part')
        .map((pk) => ({
          id: pk.partId ?? pk.id,
          label: pk.label ?? 'Pieza',
          sector: getSectorAt(pk.x, pk.y),
          x: pk.x,
          y: pk.y,
          collected: pk.collected,
        })),
      riverRect: this.map.riverRect,
      parkingRect: this.map.parkingRect,
      lockerRoomPos: this.cachedLockerRoomPos,
      cars: this.map.cars.map((c) => ({
        id: c.id,
        name: c.name,
        x: c.x,
        y: c.y,
        broken: c.broken,
        hasKey: this.player.carKeyIds.includes(c.id),
        occupied: c.occupantPlayer,
      })),
      powerUps: this.map.pickups
        .filter((pk) => !pk.collected && (pk.kind === 'tablet_cctv' || pk.kind === 'map_light'))
        .map((pk) => ({
          kind: pk.kind as 'tablet_cctv' | 'map_light',
          x: pk.x,
          y: pk.y,
          sector: getSectorAt(pk.x, pk.y),
        })),
      companions: this.companions.map((c) => ({
        id: c.id,
        name: c.name,
        x: c.x,
        y: c.y,
        alive: c.alive,
        betrayed: c.betrayed,
      })),
      superBoss:
        this.superBoss.active && this.chaosDirector?.activeEvent?.id !== 'radar_jam'
          ? {
              kind: this.superBoss.kind,
              name: this.superBoss.name,
              x: this.superBoss.x,
              y: this.superBoss.y,
            }
          : null,
      revealedKillers:
        this.chaosDirector?.activeEvent?.id === 'radar_jam' ? [] : revealedKillers,
      secretEscape: this.secretEscapeUnlocked
        ? {
            name: this.map.secretEscape.name,
            sector: this.map.secretEscape.sector,
            x: this.map.secretEscape.x,
            y: this.map.secretEscape.y,
          }
        : null,
      supplyDrops: this.supplyDrops
        .filter((d) => !d.collected)
        .map((d) => ({ id: d.id, x: d.x, y: d.y, sector: d.sector })),
      radarJammed: this.chaosDirector?.activeEvent?.id === 'radar_jam',
      staticCanvas: this.staticMapCache?.staticMinimapCanvas ?? null,
    };
  }

  private pushHudSnapshot(force: boolean): void {
    // Forced pushes are coalesced: at most one React HUD update per frame (see startLoop)
    if (force) {
      this.hudDirty = true;
      return;
    }
    const minInterval = this.isMobileDevice ? 0.4 : 0.2;
    if (this.realTime - this.lastHudPush < minInterval) return;
    this.flushHudSnapshot();
  }

  private flushHudSnapshot(): void {
    this.hudDirty = false;
    this.lastHudPush = this.realTime;

    const cycle = computeCycleState(this.survivedSeconds);
    const sectorPower = this.getSectorPowerMap();
    const poweredSectors = Object.values(sectorPower).filter(Boolean).length;
    const cam = this.map.cameras[this.cctvIndex] ?? this.map.cameras[0];
    const camPowered = cam ? sectorPower[cam.sector] : false;
    const nearTerm = this.findNearbyCameraTerminal();

    let nearestKillerDist = Infinity;
    let alertedKillers = 0;
    const proximityAlerts: ProximityAlert[] = [];

    for (const k of this.killers) {
      if (k.state === 'downed') continue;
      const d = dist(this.player.x, this.player.y, k.x, k.y);
      if (d < nearestKillerDist) nearestKillerDist = d;
      const chasing =
        k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph' || k.state === 'attack';
      if (chasing) alertedKillers++;

      if (d < 480) {
        proximityAlerts.push({
          killerId: k.id,
          name: k.name,
          angle: Math.atan2(k.y - this.player.y, k.x - this.player.x),
          dist: Math.round(d),
          chasing,
          sameFloor: k.floor === this.player.floor,
        });
      }
    }
    if (this.superBoss.active) {
      const db = dist(this.player.x, this.player.y, this.superBoss.x, this.superBoss.y);
      if (db < nearestKillerDist) nearestKillerDist = db;
      alertedKillers++;
      if (db < 900) {
        proximityAlerts.push({
          killerId: this.superBoss.kind,
          name: this.superBoss.name,
          angle: Math.atan2(this.superBoss.y - this.player.y, this.superBoss.x - this.player.x),
          dist: Math.round(db),
          chasing: true,
          sameFloor: this.superBoss.floor === this.player.floor,
        });
      }
    }
    proximityAlerts.sort((a, b) => a.dist - b.dist);

    const tabletReady =
      this.player.hasTablet &&
      !this.player.tabletBroken &&
      !this.player.tabletChargingOutletId &&
      this.player.tabletBattery > 1;

    const missions = this.buildMissions();
    const clue = computeActiveObjectiveHint(missions, this.player, sectorPower, this.map);
    const reloadProgress =
      this.player.reloadTimer > 0 && this.player.reloadDuration > 0
        ? clamp(1 - this.player.reloadTimer / this.player.reloadDuration, 0, 1)
        : 0;

    const collectedPartNames = this.map.pickups
      .filter((pk) => pk.kind === 'escape_part' && pk.partId && this.player.collectedPartIds.includes(pk.partId))
      .map((pk) => pk.label ?? pk.partId ?? 'Pieza');

    this.callbacks.onHudUpdate({
      mapId: this.mapId,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      stamina: Math.round(this.player.stamina),
      battery: Math.round(this.player.battery),
      planks: this.player.planks,
      maxPlanks: this.player.maxPlanks,
      spareBatteries: this.player.spareBatteries,
      medkits: this.player.medkits,
      mapLightCharges: this.player.mapLightCharges,
      floor: this.player.floor,
      playerSector: getSectorAt(this.player.x, this.player.y),
      hasBat: this.player.hasBat,
      batUses: this.player.batUses,
      maxBatUses: this.player.maxBatUses,
      hasAxe: this.player.hasAxe,
      axeUses: this.player.axeUses,
      maxAxeUses: this.player.maxAxeUses,
      hasPistol: this.player.hasPistol,
      pistolMag: this.player.pistolMag,
      pistolMagSize: this.player.pistolMagSize,
      pistolReserve: this.player.pistolReserve,
      ammo: this.player.pistolMag,
      maxAmmo: this.player.pistolMagSize,
      hasShotgun: this.player.hasShotgun,
      shotgunMag: this.player.shotgunMag,
      shotgunMagSize: this.player.shotgunMagSize,
      shotgunReserve: this.player.shotgunReserve,
      hasMachete: this.player.hasMachete,
      macheteUses: this.player.macheteUses,
      maxMacheteUses: this.player.maxMacheteUses,
      hasRifle: this.player.hasRifle,
      rifleMag: this.player.rifleMag,
      rifleMagSize: this.player.rifleMagSize,
      rifleReserve: this.player.rifleReserve,
      hasCrossbow: this.player.hasCrossbow,
      crossbowMag: this.player.crossbowMag,
      crossbowMagSize: this.player.crossbowMagSize,
      crossbowReserve: this.player.crossbowReserve,
      hasFlash: this.player.hasFlash,
      flashCharges: this.player.flashCharges,
      maxFlashCharges: this.player.maxFlashCharges,
      enemyBlindTimer: Math.ceil(this.player.enemyBlindTimer),
      gamepadConnected: this.gamepadConnected,
      equippedWeapon: this.player.equippedWeapon,
      reloading: this.player.reloadTimer > 0,
      reloadProgress,
      hasCodeNote: this.player.hasCodeNote,
      discoveredCode: this.player.discoveredCode,
      hasCircuitsSolved: this.player.hasCircuitsSolved,
      hasKeypadSolved: this.player.hasKeypadSolved,
      hasWiresSolved: this.player.hasWiresSolved,
      hasSequenceSolved: this.player.hasSequenceSolved,
      hasFrequencySolved: this.player.hasFrequencySolved,
      hasSignalActivated: this.player.hasSignalActivated,
      escapeKind: this.map.escapeKind,
      escapePartsCollected: this.player.collectedPartIds.length,
      escapePartsInstalled: this.player.installedPartIds.length,
      escapePartsTotal: this.player.requiredPartIds.length,
      collectedPartNames,
      stolenResources: this.player.stolenResources,
      requiredResources: this.player.requiredResources,
      inVent: this.player.inVent,
      drivingCar: (() => {
        if (!this.player.drivingCarId) return null;
        const c = this.map.cars.find((car) => car.id === this.player.drivingCarId);
        if (!c) return null;
        return {
          id: c.id,
          name: c.name,
          fuel: Math.round(c.fuel),
          maxFuel: c.maxFuel,
          hp: Math.round(c.hp),
          maxHp: c.maxHp,
          speedKmh: Math.round(Math.hypot(c.vx, c.vy) * 0.22),
        };
      })(),
      carKeysCount: this.player.carKeyIds.length,
      factoryPowerOn: this.factoryPowerOn,
      factoryClueLevel: Math.round(this.factoryClueLevel),
      finalAlertActive: this.finalAlertActive,
      activeHint: clue.hint,
      activeObjectiveLabel: clue.label,
      activeObjectiveDist: clue.distMeters,
      activeObjectiveFloor: clue.floor,
      hasTakenTabletEver: this.player.hasTakenTabletEver,
      hasTablet: this.player.hasTablet,
      tabletBattery: Math.round(this.player.tabletBattery),
      tabletBroken: this.player.tabletBroken,
      tabletSurgeCount: this.player.tabletSurgeCount,
      tabletCharging: this.player.tabletChargingOutletId !== null,
      tabletChargingSector: this.player.tabletChargingSector,
      mapLightTime: Math.ceil(this.player.mapLightTime),
      weakenedTimer: Math.ceil(this.player.weakenedTimer),
      cursedTimer: Math.ceil(this.player.cursedTimer),
      superBossAlert: this.superBossAlert,
      superBossActive: this.superBoss.active,
      superBossKind: this.superBoss.kind,
      superBossCountdown: Math.ceil(this.superBoss.nextSpawnIn),
      companions: this.companions.map((c) => ({
        id: c.id,
        name: c.name,
        hp: Math.round(c.hp),
        maxHp: c.maxHp,
        alive: c.alive,
        betrayed: c.betrayed,
        stateLabel: c.stateLabel,
        sector: getSectorAt(c.x, c.y),
      })),
      hidingSpotLabel: this.player.hidingSpotLabel,
      flashlightOn: this.player.flashlightOn,
      currentShelterName: this.player.currentShelterName,
      clockText: cycle.clockText,
      dayNumber: cycle.dayNumber,
      phase: cycle.phase,
      phaseLabel: cycle.phaseLabel,
      survivedSeconds: this.survivedSeconds,
      cctvOpen: this.cctvOpen,
      cctvIndex: this.cctvIndex,
      cctvCameraCode: cam?.code ?? 'CAM-01',
      cctvCameraLabel: cam?.label ?? 'Sector',
      cctvPowered: camPowered,
      cctvCount: this.map.cameras.length,
      cctvSignalQuality: Math.round(this.cctvSignalQuality),
      nearCameraTerminal: nearTerm !== null,
      canUseCctv: nearTerm !== null || tabletReady,
      poweredSectors,
      totalSectors: 4,
      activeKillers: this.coopActive
        ? Math.max(this.killers.length, this.coopTotalKillersCount)
        : this.killers.length,
      maxKillers: getMaxKillersForMap(this.mapId),
      missions,
      proximityAlerts:
        this.chaosDirector?.activeEvent?.id === 'radar_jam' ? [] : proximityAlerts.slice(0, 4),
      nearestKillerDist,
      alertedKillers,
      prompt: this.activePrompt,
      statusBanner: this.statusBanner,
      muted: this.audio.isMuted(),
      secretEscapeUnlocked: this.secretEscapeUnlocked,
      matchTwist: {
        id: this.matchTwist?.id ?? 'niebla_toxica',
        title: this.matchTwist?.title ?? 'Niebla Tóxica',
        effectShort: this.matchTwist?.effectShort ?? '',
      },
      activeChaosEvent: this.chaosDirector?.activeEvent
        ? {
            id: this.chaosDirector.activeEvent.id,
            title: this.chaosDirector.activeEvent.title,
            timeLeft: Math.ceil(this.chaosDirector.activeEvent.timeLeft),
          }
        : null,
      minimap: this.buildMinimapSnapshot(sectorPower),
      sessionSeed: this.map.seed,
      spectating: this.spectating,
      spectateTargetName: this.getSpectatedRemotePlayer()?.name ?? null,
      aliveTeammatesCount: this.getAliveRemotePlayers().length,
    });
  }

  // ==================== ULTRA-REALISTIC 2D RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const cycle = computeCycleState(this.survivedSeconds);
    const sectorPower = this.getSectorPowerMap();
    const activeCam = this.cctvOpen ? this.map.cameras[this.cctvIndex] : null;
    const cctvSignalLost = this.cctvOpen && activeCam !== null && !sectorPower[activeCam.sector];

    if (cctvSignalLost && activeCam) {
      this.renderCctvOfflineStatic(ctx, w, h, activeCam.code, activeCam.sector);
      return;
    }

    const spec = this.getSpectatedRemotePlayer();
    const activeFloor: FloorLevel = this.cctvOpen ? 0 : spec ? spec.floor : this.player.floor;

    const shakeMag = this.trauma * this.trauma * 15;
    const shakeX = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;
    const shakeY = shakeMag > 0.1 ? (Math.random() * 2 - 1) * shakeMag : 0;

    const zoom = this.cameraZoom;
    const worldW = w / zoom;
    const worldH = h / zoom;
    const camLeft = this.camX - worldW * 0.5 + shakeX;
    const camTop = this.camY - worldH * 0.5 + shakeY;

    const isSelva = this.mapId === 'selva';
    const isFactoria = this.mapId === 'factoria';
    const hasBakedMap =
      this.staticMapCache !== null &&
      this.staticMapCache.mapId === this.map.mapId &&
      this.staticMapCache.seed === this.map.seed;

    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-camLeft, -camTop);

    if (hasBakedMap && this.staticMapCache) {
      // ULTRA-FAST CRISP 1.0x LRU TILE POOL BLIT (~16-19 MB VRAM total, zero blur on mobile, zero GPU thrashing!)
      const cache = this.staticMapCache;
      cache.frameCounter++;
      const patterns = this.getSurfacePatterns();
      const c0 = clamp(Math.floor(camLeft / cache.tileSize), 0, cache.cols - 1);
      const c1 = clamp(Math.floor((camLeft + worldW) / cache.tileSize), 0, cache.cols - 1);
      const r0 = clamp(Math.floor(camTop / cache.tileSize), 0, cache.rows - 1);
      const r1 = clamp(Math.floor((camTop + worldH) / cache.tileSize), 0, cache.rows - 1);

      // Fill any tiny out-of-bounds camera margin
      if (camLeft < 0 || camTop < 0 || camLeft + worldW > this.map.width || camTop + worldH > this.map.height) {
        ctx.fillStyle = isFactoria ? '#151920' : isSelva ? '#08130c' : '#0c120e';
        ctx.fillRect(camLeft, camTop, worldW, worldH);
      }

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const tile = getOrBakeTile(cache, this.map, patterns, 0, c, r);
          if (tile) {
            ctx.drawImage(tile.canvas, tile.worldX, tile.worldY, tile.worldW, tile.worldH);
          }
        }
      }

      if (activeFloor === 0) {
        // Dynamic animated river currents (La Selva)
        if (this.map.riverRect) {
          const rv = this.map.riverRect;
          if (this.isVisible(rv.x - 40, rv.y, rv.w + 40, rv.h, camLeft, camTop, w, h)) {
            ctx.strokeStyle = 'rgba(125,211,252,0.12)';
            ctx.lineWidth = 2;
            const startY = Math.floor((camTop - 120) / 140) * 140;
            const endY = camTop + h + 140;
            const flowOffset = (this.realTime * 42) % 140;
            for (let wy = startY; wy < endY; wy += 140) {
              for (let col = 0; col < 5; col++) {
                const wx = rv.x + 48 + col * 104 + Math.sin((wy + col * 60) * 0.01) * 18;
                const y0 = wy + flowOffset + (col % 2) * 55;
                ctx.beginPath();
                ctx.moveTo(wx, y0);
                ctx.quadraticCurveTo(wx + 8, y0 + 28, wx - 4, y0 + 58);
                ctx.stroke();
              }
            }
            ctx.strokeStyle = 'rgba(186,230,253,0.16)';
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(rv.x + 2, Math.max(rv.y, camTop - 20));
            ctx.lineTo(rv.x + 2, Math.min(rv.y + rv.h, camTop + h + 20));
            ctx.stroke();
          }
        }

        // Dynamic power-plant hazard indicator (blue when powered, red when off)
        if (isFactoria) {
          for (const s of this.map.shelters) {
            if (s.category !== 'power_plant') continue;
            const b = s.bounds;
            if (!this.isVisible(b.x, b.y, b.w, b.h, camLeft, camTop, w, h)) continue;
            ctx.strokeStyle = this.factoryPowerOn ? 'rgba(56,189,248,0.38)' : 'rgba(239,68,68,0.42)';
            ctx.lineWidth = 4;
            ctx.strokeRect(b.x + 26, b.y + 26, b.w - 52, b.h - 52);
            ctx.fillStyle = this.factoryPowerOn ? 'rgba(56,189,248,0.12)' : 'rgba(239,68,68,0.12)';
            ctx.fillRect(b.x + b.w * 0.34, b.y + b.h * 0.3, b.w * 0.32, b.h * 0.4);
          }
        }
      } else {
        // Floor 1: dim exterior below and blit sparse Floor-1 tiles
        ctx.fillStyle = 'rgba(3,5,10,0.74)';
        ctx.fillRect(camLeft, camTop, w, h);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const tile = getOrBakeTile(cache, this.map, patterns, 1, c, r);
            if (tile) {
              ctx.drawImage(tile.canvas, tile.worldX, tile.worldY, tile.worldW, tile.worldH);
            }
          }
        }
      }
    } else {
    // 1. Base textured ground (fallback for title tour before match bake)
    ctx.fillStyle = this.isMobileDevice
      ? isFactoria
        ? '#151920'
        : isSelva
          ? '#08130c'
          : '#0c120e'
      : isFactoria
        ? this.factoryYardPattern ?? '#151920'
        : isSelva
          ? this.jungleGroundPattern ?? '#08130c'
          : this.grassPattern ?? '#0c120e';
    ctx.fillRect(camLeft, camTop, w, h);

    // 2. Sidewalks + Roads (Vecindario asphalt vs. Selva muddy trails vs. La Factoría concrete lanes)
    if (!isSelva) {
      ctx.fillStyle = isFactoria ? '#232833' : '#1d222b';
      for (const sw of this.map.sidewalks) {
        if (!this.isVisible(sw.x, sw.y, sw.w, sw.h, camLeft, camTop, w, h)) continue;
        ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
        ctx.strokeStyle = isFactoria ? 'rgba(250,204,21,0.12)' : 'rgba(255,255,255,0.05)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sw.x + 1, sw.y + 1, sw.w - 2, sw.h - 2);
      }
    }

    ctx.fillStyle = this.isMobileDevice
      ? isFactoria
        ? '#1a1f29'
        : isSelva
          ? '#1d1914'
          : '#12151b'
      : isFactoria
        ? '#1a1f29'
        : isSelva
          ? this.dirtTrailPattern ?? '#1d1914'
          : this.asphaltPattern ?? '#12151b';
    for (const road of this.map.roads) {
      if (!this.isVisible(road.x, road.y, road.w, road.h, camLeft, camTop, w, h)) continue;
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

    // Crosswalk stripes at main intersection (5000, 3750)
    const cxMain = this.map.width * 0.5;
    const cyMain = this.map.height * 0.5;
    if (!isSelva && this.isVisible(cxMain - 160, cyMain - 170, 320, 340, camLeft, camTop, w, h)) {
      ctx.fillStyle = isFactoria ? 'rgba(250,204,21,0.16)' : 'rgba(226,232,240,0.09)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(cxMain - 85 + i * 30, cyMain - 105, 16, 28);
        ctx.fillRect(cxMain - 85 + i * 30, cyMain + 78, 16, 28);
      }
    }

    // 2a. Estacionamiento paved lot & parking stalls (La Factoría SW)
    if (this.map.parkingRect && activeFloor === 0) {
      const pr = this.map.parkingRect;
      if (this.isVisible(pr.x, pr.y, pr.w, pr.h, camLeft, camTop, w, h)) {
        ctx.fillStyle = '#141922';
        ctx.fillRect(pr.x, pr.y, pr.w, pr.h);
        ctx.strokeStyle = 'rgba(250,204,21,0.34)';
        ctx.lineWidth = 4;
        ctx.strokeRect(pr.x + 2, pr.y + 2, pr.w - 4, pr.h - 4);

        // White stall markings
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

    // 2b. Eastern Jungle River (La Selva — Boat Escape shoreline & animated dark currents!)
    if (this.map.riverRect) {
      const rv = this.map.riverRect;
      if (this.isVisible(rv.x - 40, rv.y, rv.w + 40, rv.h, camLeft, camTop, w, h)) {
        // Muddy riverbank strip
        ctx.fillStyle = '#1b1711';
        ctx.fillRect(rv.x - 24, rv.y, 28, rv.h);
        // Deep dark jungle river water
        const rGrad = ctx.createLinearGradient(rv.x, 0, rv.x + rv.w, 0);
        rGrad.addColorStop(0, '#0a252d');
        rGrad.addColorStop(0.22, '#071b24');
        rGrad.addColorStop(1, '#041018');
        ctx.fillStyle = rGrad;
        ctx.fillRect(rv.x, rv.y, rv.w, rv.h);

        // Animated southward water current lines
        ctx.strokeStyle = 'rgba(125,211,252,0.12)';
        ctx.lineWidth = 2;
        const startY = Math.floor((camTop - 120) / 140) * 140;
        const endY = camTop + h + 140;
        const flowOffset = (this.realTime * 42) % 140;
        for (let wy = startY; wy < endY; wy += 140) {
          for (let col = 0; col < 5; col++) {
            const wx = rv.x + 48 + col * 104 + Math.sin((wy + col * 60) * 0.01) * 18;
            const y0 = wy + flowOffset + (col % 2) * 55;
            ctx.beginPath();
            ctx.moveTo(wx, y0);
            ctx.quadraticCurveTo(wx + 8, y0 + 28, wx - 4, y0 + 58);
            ctx.stroke();
          }
        }
        // Soft foam shoreline ripples
        ctx.strokeStyle = 'rgba(186,230,253,0.16)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(rv.x + 2, Math.max(rv.y, camTop - 20));
        ctx.lineTo(rv.x + 2, Math.min(rv.y + rv.h, camTop + h + 20));
        ctx.stroke();
      }
    }

    // Faded street / trail / industrial lane lettering
    ctx.fillStyle = isFactoria
      ? 'rgba(250,204,21,0.18)'
      : isSelva
        ? 'rgba(134,239,172,0.14)'
        : 'rgba(220,215,205,0.11)';
    ctx.font = '700 18px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    for (const sl of this.map.streetLabels) {
      if (!this.isVisible(sl.x - 180, sl.y - 40, 360, 80, camLeft, camTop, w, h)) continue;
      ctx.save();
      ctx.translate(sl.x, sl.y);
      if (sl.vertical) ctx.rotate(-Math.PI * 0.5);
      ctx.fillText(sl.text, 0, 0);
      ctx.restore();
    }

    // 3. Barrio / Selva / La Factoría Landmarks & Textured Interior Floors
    for (const s of this.map.shelters) {
      const b = s.bounds;
      if (!this.isVisible(b.x, b.y, b.w, b.h, camLeft, camTop, w, h)) continue;
      ctx.fillStyle = 'rgba(0,0,0,0.54)';
      ctx.fillRect(b.x + 12, b.y + 14, b.w, b.h);

      ctx.fillStyle = activeFloor === 1 && s.hasSecondFloor ? s.upperFloorColor ?? '#2a221d' : s.floorColor;
      ctx.fillRect(b.x, b.y, b.w, b.h);

      const useIndustrial =
        isFactoria &&
        !s.woodStyle &&
        (s.category === 'power_plant' ||
          s.category === 'warehouse' ||
          s.category === 'foundry' ||
          s.category === 'entrance' ||
          s.category === 'office' ||
          s.category === 'locksmith' ||
          s.category === 'carpentry' ||
          s.category === 'cameras');
      const useTile =
        !s.woodStyle &&
        (s.category === 'hospital' ||
          s.category === 'pharmacy' ||
          s.category === 'police' ||
          s.category === 'market' ||
          s.category === 'cameras' ||
          s.category === 'bank' ||
          s.category === 'school' ||
          s.category === 'lab' ||
          s.category === 'temple' ||
          s.category === 'altar');
      const pat = this.isMobileDevice
        ? null
        : useIndustrial
          ? this.factoryFloorPattern
          : s.woodStyle
            ? this.jungleWoodPattern
            : useTile
              ? this.tilePattern
              : this.woodPattern;
      if (pat) {
        ctx.fillStyle = pat;
        ctx.fillRect(b.x, b.y, b.w, b.h);
      }

      // Bespoke Landmark Floor Details
      if (s.woodStyle) {
        ctx.strokeStyle = 'rgba(217,154,78,0.22)';
        ctx.lineWidth = 3;
        ctx.strokeRect(b.x + 22, b.y + 22, b.w - 44, b.h - 44);
        ctx.fillStyle = 'rgba(138,76,36,0.24)';
        ctx.fillRect(b.x + b.w * 0.25, b.y + b.h * 0.32, b.w * 0.34, b.h * 0.3);
        ctx.strokeStyle = 'rgba(245,190,115,0.22)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(b.x + b.w * 0.25, b.y + b.h * 0.32, b.w * 0.34, b.h * 0.3);
      } else if (s.category === 'power_plant') {
        // High-voltage hazard floor stripes inside La Factoría Power Plant
        ctx.strokeStyle = this.factoryPowerOn ? 'rgba(56,189,248,0.38)' : 'rgba(239,68,68,0.42)';
        ctx.lineWidth = 4;
        ctx.strokeRect(b.x + 26, b.y + 26, b.w - 52, b.h - 52);
        ctx.fillStyle = this.factoryPowerOn ? 'rgba(56,189,248,0.12)' : 'rgba(239,68,68,0.12)';
        ctx.fillRect(b.x + b.w * 0.34, b.y + b.h * 0.3, b.w * 0.32, b.h * 0.4);
      } else if (s.category === 'locksmith' || s.category === 'carpentry') {
        ctx.strokeStyle = s.category === 'locksmith' ? 'rgba(251,191,36,0.34)' : 'rgba(217,119,6,0.34)';
        ctx.lineWidth = 3;
        ctx.strokeRect(b.x + 24, b.y + 24, b.w - 48, b.h - 48);
      } else if (s.category === 'entrance') {
        ctx.strokeStyle = 'rgba(239,68,68,0.38)';
        ctx.lineWidth = 3;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(b.x + 22, b.y + 22, b.w - 44, b.h - 44);
        ctx.setLineDash([]);
      } else if (s.category === 'hospital') {
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.54;
        ctx.fillStyle = 'rgba(220,38,38,0.22)';
        ctx.fillRect(cx - 14, cy - 42, 28, 84);
        ctx.fillRect(cx - 42, cy - 14, 84, 28);
      } else if (s.category === 'police') {
        const cx = b.x + b.w * 0.5;
        const cy = b.y + b.h * 0.52;
        ctx.strokeStyle = 'rgba(59,130,246,0.25)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 42, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.category === 'temple' || s.category === 'altar') {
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
      } else if (s.category === 'church') {
        ctx.fillStyle = 'rgba(127,29,29,0.34)';
        ctx.fillRect(b.x + b.w * 0.44, b.y + 34, b.w * 0.12, b.h - 68);
      } else if (!s.isCameraRoom && b.w >= 340) {
        ctx.fillStyle = activeFloor === 1 ? 'rgba(90,34,34,0.22)' : 'rgba(65,52,42,0.24)';
        ctx.fillRect(b.x + b.w * 0.28, b.y + b.h * 0.34, b.w * 0.32, b.h * 0.28);
      }

      ctx.strokeStyle = s.woodStyle ? 'rgba(42,22,8,0.52)' : 'rgba(0,0,0,0.38)';
      ctx.lineWidth = 8;
      ctx.strokeRect(b.x + 18, b.y + 18, b.w - 36, b.h - 36);

      ctx.fillStyle =
        s.woodStyle
          ? 'rgba(253,210,145,0.68)'
          : s.category === 'power_plant'
            ? 'rgba(56,189,248,0.7)'
            : s.category === 'locksmith' || s.category === 'carpentry'
              ? 'rgba(251,191,36,0.68)'
              : s.category === 'entrance'
                ? 'rgba(248,113,113,0.68)'
                : s.category === 'hospital'
                  ? 'rgba(248,113,113,0.48)'
                  : s.category === 'police' || s.category === 'lab'
                    ? 'rgba(96,165,250,0.48)'
                    : s.category === 'temple' || s.category === 'altar'
                      ? 'rgba(192,132,252,0.55)'
                      : s.isCameraRoom
                        ? 'rgba(56,189,248,0.55)'
                        : 'rgba(255,255,255,0.26)';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      const floorTag = activeFloor === 1 && s.hasSecondFloor ? ' · P2' : '';
      ctx.fillText(`${s.name.toUpperCase()}${floorTag}`, b.x + 26, b.y + 34);
    }

    // Dim exterior ground below when player is on Floor 1
    if (activeFloor === 1) {
      ctx.save();
      ctx.fillStyle = 'rgba(3,5,10,0.74)';
      ctx.fillRect(camLeft, camTop, w, h);
      for (const s of this.map.shelters) {
        if (!s.hasSecondFloor) continue;
        const b = s.bounds;
        if (!this.isVisible(b.x, b.y, b.w, b.h, camLeft, camTop, w, h)) continue;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(b.x + 16, b.y + 18, b.w, b.h);
        ctx.fillStyle = s.upperFloorColor ?? (s.woodStyle ? '#5e4028' : '#2a221d');
        ctx.fillRect(b.x, b.y, b.w, b.h);
        const pat = this.isMobileDevice
          ? null
          : s.woodStyle
            ? this.jungleWoodPattern
            : s.category === 'hospital' || s.category === 'police' || s.category === 'school'
              ? this.tilePattern
              : this.woodPattern;
        if (pat) {
          ctx.fillStyle = pat;
          ctx.fillRect(b.x, b.y, b.w, b.h);
        }
        ctx.fillStyle = s.woodStyle ? 'rgba(253,210,145,0.65)' : 'rgba(245,208,140,0.38)';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${s.name.toUpperCase()} · P2`, b.x + 26, b.y + 34);
      }
      ctx.restore();
    }
    } // end else (!hasBakedMap)

    // 4. Persistent Blood Decals
    for (const bd of this.bloodDecals) {
      if (bd.floor !== activeFloor) continue;
      if (!this.isVisible(bd.x - bd.radius, bd.y - bd.radius, bd.radius * 2, bd.radius * 2, camLeft, camTop, w, h)) continue;
      ctx.save();
      ctx.translate(bd.x, bd.y);
      ctx.rotate(bd.angle);
      ctx.fillStyle = `rgba(110,10,16,${bd.alpha})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, bd.radius, bd.radius * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(55,4,8,${bd.alpha * 0.9})`;
      ctx.beginPath();
      ctx.ellipse(bd.radius * 0.25, -bd.radius * 0.15, bd.radius * 0.45, bd.radius * 0.35, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5. Staircases & 6. Hiding Zones (already baked into static chunks when hasBakedMap!)
    if (!hasBakedMap) {
      for (const st of this.map.stairs) {
        if (!this.isVisible(st.x, st.y, st.w, st.h, camLeft, camTop, w, h)) continue;
        this.drawStaircase(ctx, st, activeFloor);
      }

      for (const hz of this.map.hidingZones) {
        if (hz.floor !== activeFloor) continue;
        if (!this.isVisible(hz.x - hz.radius - 10, hz.y - hz.radius - 10, (hz.radius + 10) * 2, (hz.radius + 10) * 2, camLeft, camTop, w, h)) continue;
        this.drawHidingZone(ctx, hz);
      }
    }

    // 6b. Interactive Puzzle Terminals (both Floor 0 & Floor 1!)
    for (const pz of this.map.puzzles) {
      if (pz.floor !== activeFloor) continue;
      if (!this.isVisible(pz.x - 50, pz.y - 50, 100, 100, camLeft, camTop, w, h)) continue;
      this.drawPuzzleNode(ctx, pz);
    }

    // 6c. Room Charging Outlets (for persistent Tablet!)
    for (const outlet of this.map.chargingOutlets) {
      if (outlet.floor !== activeFloor) continue;
      if (!this.isVisible(outlet.x - 35, outlet.y - 35, 70, 70, camLeft, camTop, w, h)) continue;
      this.drawChargingOutlet(ctx, outlet, sectorPower[outlet.sector]);
    }

    // 6d. Crafting Stations (Locksmith, Carpentry, Factory Power Plant, Resource Stashes)
    for (const st of this.map.stations) {
      if (st.floor !== activeFloor) continue;
      if (!this.isVisible(st.x - 65, st.y - 65, 130, 130, camLeft, camTop, w, h)) continue;
      this.drawCraftingStation(ctx, st);
    }

    // 6e. La Factoría Ventilation Duct Network (static base is baked; draw bright cyan overlay only when inside duct!)
    if (activeFloor === 0 && this.map.vents.length > 0 && (!hasBakedMap || this.player.inVent)) {
      this.drawVentNetwork(ctx, camLeft, camTop, w, h);
    }

    // 6f. La Factoría Intruder Clues dropped on floor for Workers to inspect
    if (activeFloor === 0 && this.workerClues.length > 0) {
      this.drawWorkerClues(ctx, camLeft, camTop, w, h);
    }

    // 7. Camera Terminals & Map-Specific Escape Zone (Floor 0)
    if (activeFloor === 0) {
      for (const term of this.map.cameraTerminals) {
        if (!this.isVisible(term.x - 45, term.y - 35, 90, 70, camLeft, camTop, w, h)) continue;
        this.drawCameraTerminal(ctx, term, sectorPower[term.sector]);
      }

      const escapeReady = this.isEscapeReady();
      for (const er of this.map.escapeRoutes) {
        if (!er.activeThisSession) continue;
        if (!this.isVisible(er.x - 180, er.y - 180, 360, 360, camLeft, camTop, w, h)) continue;
        this.drawEscapeZone(ctx, er, escapeReady);
      }

      // 7b. Hidden Secret Escape Pad (ONLY drawn once ALL 5 puzzles have unlocked it!)
      if (this.secretEscapeUnlocked && this.map.secretEscape.unlocked) {
        const se = this.map.secretEscape;
        if (this.isVisible(se.x - 140, se.y - 140, 280, 280, camLeft, camTop, w, h)) {
          this.drawSecretEscapeZone(ctx, se);
        }
      }

      // 7c. Dynamic Supply Drop Crates (Airdrop Chaos Event!)
      for (const drop of this.supplyDrops) {
        if (drop.collected) continue;
        if (!this.isVisible(drop.x - 90, drop.y - 90, 180, 180, camLeft, camTop, w, h)) continue;
        this.drawSupplyDropCrate(ctx, drop);
      }
    }

    // 8. Pickups & Glowing Power-Ups
    for (const pk of this.map.pickups) {
      if (pk.collected || pk.floor !== activeFloor) continue;
      if (!this.isVisible(pk.x - 24, pk.y - 24, 48, 48, camLeft, camTop, w, h)) continue;
      this.drawPickup(ctx, pk);
    }

    // 9. Doorways & Barricades (unbarricaded thresholds already baked into chunks!)
    for (const d of this.map.doorways) {
      if (d.floor !== activeFloor) continue;
      if (hasBakedMap && d.barricadeHp <= 0) continue;
      if (!this.isVisible(d.x - 10, d.y - 10, d.w + 20, d.h + 20, camLeft, camTop, w, h)) continue;
      this.drawDoorway(ctx, d);
    }

    // 10. Walls, Realistic Wrecked Cars & Architecture (already pre-baked into static chunks!)
    if (!hasBakedMap) {
      for (const wall of this.map.walls) {
        if (wall.floor !== activeFloor) continue;
        if (!this.isVisible(wall.x - 14, wall.y - 14, wall.w + 28, wall.h + 28, camLeft, camTop, w, h)) continue;
        this.drawWall(ctx, wall);
      }
    }

    // 10b. El Gigante Wall-Breach Shatter Animations & Permanent Rubble Holes
    for (const br of this.wallBreaches) {
      if (br.floor !== activeFloor) continue;
      if (!this.isVisible(br.x - 140, br.y - 140, 280, 280, camLeft, camTop, w, h)) continue;
      this.drawWallBreach(ctx, br);
    }

    // 11. Breakers, Burning Barrels, Street Lamps & CCTV Poles (Floor 0)
    if (activeFloor === 0) {
      for (const b of this.map.breakers) {
        if (!this.isVisible(b.x - 28, b.y - 28, 56, 56, camLeft, camTop, w, h)) continue;
        this.drawBreaker(ctx, b);
      }
      for (const barrel of this.map.burningBarrels) {
        if (!this.isVisible(barrel.x - 32, barrel.y - 32, 64, 64, camLeft, camTop, w, h)) continue;
        this.drawBurningBarrel(ctx, barrel.x, barrel.y, barrel.phase);
      }
      for (const lamp of this.map.streetLamps) {
        if (!this.isVisible(lamp.x - 18, lamp.y - 18, 36, 36, camLeft, camTop, w, h)) continue;
        const on = !lamp.broken && sectorPower[lamp.sector];
        if (!hasBakedMap) {
          ctx.fillStyle = '#0d1016';
          ctx.beginPath();
          ctx.arc(lamp.x, lamp.y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = on ? '#f6b756' : '#334155';
        ctx.beginPath();
        ctx.arc(lamp.x, lamp.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const cam of this.map.cameras) {
        if (!this.isVisible(cam.x - 30, cam.y - 30, 60, 60, camLeft, camTop, w, h)) continue;
        const on = sectorPower[cam.sector];
        const sweep =
          cam.baseAngle + cam.manualAngleOffset + Math.sin(this.realTime * cam.sweepSpeed) * cam.sweepRange;
        ctx.save();
        ctx.translate(cam.x, cam.y);
        ctx.rotate(sweep);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-5, -4, 12, 8);
        ctx.fillStyle = on ? '#22c55e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(6, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 12. Physics Props
    for (const prop of this.map.props) {
      if (prop.floor !== activeFloor) continue;
      if (!this.isVisible(prop.x - 32, prop.y - 32, 64, 64, camLeft, camTop, w, h)) continue;
      this.drawProp(ctx, prop);
    }

    // 13. Noise Ripples
    for (const r of this.noiseRipples) {
      if (r.floor !== activeFloor) continue;
      if (!this.isVisible(r.x - r.radius, r.y - r.radius, r.radius * 2, r.radius * 2, camLeft, camTop, w, h)) continue;
      ctx.strokeStyle =
        r.source === 'tremor'
          ? `rgba(245,158,11,${r.alpha * 0.78})`
          : r.source === 'spell'
          ? `rgba(192,132,252,${r.alpha * 0.65})`
          : r.source === 'gunshot' || r.source === 'escape_alarm'
          ? `rgba(251,146,60,${r.alpha * 0.72})`
          : r.source === 'killer' || r.source === 'siren'
          ? `rgba(220,38,38,${r.alpha * 0.55})`
          : r.source === 'breaker'
          ? `rgba(245,158,11,${r.alpha * 0.6})`
          : `rgba(216,222,233,${r.alpha * 0.3})`;
      ctx.lineWidth = r.source === 'tremor' ? 4 : r.source === 'gunshot' || r.source === 'escape_alarm' ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 14. Active Pistol Tracers & Cultist/Shaman Spells
    for (const b of this.projectiles) {
      if (!b.active || b.floor !== activeFloor) continue;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(b.prevX, b.prevY);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    for (const sp of this.spells) {
      if (!sp.active || sp.floor !== activeFloor) continue;
      if (!this.isVisible(sp.x - 24, sp.y - 24, 48, 48, camLeft, camTop, w, h)) continue;
      this.drawSpell(ctx, sp);
    }

    // 14b. Vestidores Lockers & Stealable Cars (La Factoría)
    if (activeFloor === 0) {
      for (const lk of this.map.lockers) {
        if (!this.isVisible(lk.x - 32, lk.y - 32, 64, 64, camLeft, camTop, w, h)) continue;
        this.drawLocker(ctx, lk);
      }
      for (const car of this.map.cars) {
        if (!this.isVisible(car.x - 95, car.y - 95, 190, 190, camLeft, camTop, w, h)) continue;
        this.drawDrivableCar(ctx, car);
      }
    }

    // 15. Enemies (including Moribundo downed-by-car & La Factoría Vent pursuers!)
    for (const k of this.killers) {
      if (k.floor !== activeFloor) continue;
      if (k.state === 'downed' && !k.downedByCar) continue;
      if (!this.isVisible(k.x - 75, k.y - 75, 150, 150, camLeft, camTop, w, h)) continue;
      if (k.inVent) {
        if (this.player.inVent) {
          // Red stalking silhouette inside the vent duct!
          ctx.save();
          ctx.translate(k.x, k.y);
          ctx.fillStyle = 'rgba(220,38,38,0.34)';
          ctx.beginPath();
          ctx.arc(0, 0, 16 + Math.sin(this.realTime * 7) * 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(0, 0, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.rotate(k.facing);
          ctx.fillStyle = '#fecaca';
          ctx.beginPath();
          ctx.moveTo(10, 0);
          ctx.lineTo(-4, -5);
          ctx.lineTo(-4, 5);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        continue;
      }
      this.drawKiller(ctx, k);
    }

    // 15b. Super-Boss (El Gigante, El Chamán, or El Loco de la Camioneta!)
    if (this.superBoss.active && this.superBoss.floor === activeFloor) {
      if (
        this.isVisible(
          this.superBoss.x - 140,
          this.superBoss.y - 140,
          280,
          280,
          camLeft,
          camTop,
          w,
          h
        )
      ) {
        this.drawSuperBoss(ctx, this.superBoss);
      }
    }

    // 15c. Survivor Companions (Allies or Traitors!)
    for (const c of this.companions) {
      if (!c.alive || c.floor !== activeFloor) continue;
      if (!this.isVisible(c.x - 45, c.y - 45, 90, 90, camLeft, camTop, w, h)) continue;
      this.drawCompanion(ctx, c);
    }

    // 16. Player (hidden when inside a stolen car or spectating!)
    if (this.mode !== 'title' && !this.spectating && this.player.floor === activeFloor && !this.player.drivingCarId) {
      if (this.player.inVent) {
        ctx.save();
        ctx.translate(this.player.x, this.player.y);
        ctx.fillStyle = 'rgba(14,165,233,0.28)';
        ctx.beginPath();
        ctx.arc(0, 0, 16 + Math.sin(this.realTime * 5) * 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(this.player.facing);
        ctx.fillStyle = '#bae6fd';
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (!this.player.hidingSpotId) {
        this.drawPlayer(ctx);
      } else {
        ctx.save();
        ctx.strokeStyle = 'rgba(56,189,248,0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(this.player.x, this.player.y, 12 + Math.sin(this.realTime * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 16b. Online Cooperative Remote Players
    if (this.coopActive && this.remotePlayers.size > 0) {
      for (const rp of this.remotePlayers.values()) {
        if (!rp.alive || rp.hiding || rp.floor !== activeFloor) continue;
        if (!this.isVisible(rp.x - 40, rp.y - 40, 80, 80, camLeft, camTop, w, h)) continue;
        this.drawRemotePlayer(ctx, rp);
      }
    }

    // 17. Pooled Particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active || p.floor !== activeFloor) continue;
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // 18. Drifting low-lying nocturnal mist wisps on outdoor streets (Floor 0)
    if (activeFloor === 0 && !this.isMobileDevice) {
      for (let i = 0; i < 4; i++) {
        const mx = (i * 1150 + this.realTime * (14 + i * 2)) % this.map.width;
        const my = (i * 840 + 360) % this.map.height;
        const mr = 180;
        if (!this.isVisible(mx - mr, my - mr, mr * 2, mr * 2, camLeft, camTop, w, h)) continue;
        ctx.drawImage(this.mistSprite, mx - mr, my - mr, mr * 2, mr * 2);
      }
    }

    ctx.restore();

    // 19. Dynamic Lighting Layer (with Full-Map Illumination Power-Up support!)
    this.renderLightingLayer(camLeft, camTop, cycle.darknessAlpha, sectorPower, activeFloor);

    // 20. Atmospheric Rain + Puddle Splashes & Lightning
    if (activeFloor === 0 || this.mode === 'title') {
      this.renderRain(ctx, w, h);
    }
    if (this.lightningFlash > 0.01) {
      ctx.fillStyle = `rgba(186,214,255,${this.lightningFlash * 0.24})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 21. CCTV Filter OR Screen Atmosphere + World Objective Compass + Minimalist World Prompt
    if (this.cctvOpen) {
      this.renderCctvOverlay(ctx, w, h);
    } else {
      this.renderScreenAtmosphere(ctx, w, h, cycle.ambientTint);
      if (this.mode === 'playing') {
        this.renderObjectiveCompass(ctx, camLeft, camTop, sectorPower);
        this.renderWorldPrompt(ctx, camLeft, camTop);
      }
    }
  }

  private renderCctvOfflineStatic(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    code: string,
    sector: SectorId
  ): void {
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 65; i++) {
      const y = Math.floor((i * 97 + this.realTime * 290) % h);
      const bw = 30 + ((i * 53) % 240);
      const bx = Math.floor((i * 173 + this.realTime * 420) % w);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(220,230,240,0.09)' : 'rgba(180,30,40,0.07)';
      ctx.fillRect(bx, y, bw, 2);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 2);

    ctx.fillStyle = '#ef4444';
    ctx.font = '700 26px "Oswald", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SIN SEÑAL · ${code}`, w * 0.5, h * 0.47);
    ctx.fillStyle = 'rgba(232,226,214,0.75)';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.fillText(`SECTOR ${sector} SIN ELECTRICIDAD`, w * 0.5, h * 0.53);
  }

  private isVisible(
    x: number,
    y: number,
    rw: number,
    rh: number,
    camLeft: number,
    camTop: number,
    viewW: number,
    viewH: number
  ): boolean {
    return x + rw >= camLeft - 48 && x <= camLeft + viewW + 48 && y + rh >= camTop - 48 && y <= camTop + viewH + 48;
  }

  private drawStaircase(ctx: CanvasRenderingContext2D, st: Staircase, activeFloor: FloorLevel): void {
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

  private drawHidingZone(ctx: CanvasRenderingContext2D, hz: HidingZone): void {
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

  private drawPuzzleNode(ctx: CanvasRenderingContext2D, pz: PuzzleNode): void {
    ctx.save();
    ctx.translate(pz.x, pz.y);
    const pulse = 0.55 + 0.45 * Math.sin(this.realTime * 5);

    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.fillRect(-19, -15, 42, 34);

    ctx.fillStyle = pz.solved ? '#0f291a' : '#1b132b';
    ctx.fillRect(-20, -16, 40, 32);
    ctx.strokeStyle = pz.solved ? '#4ade80' : `rgba(192,132,252,${0.65 + pulse * 0.35})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(-20, -16, 40, 32);

    if (pz.kind === 'circuits') {
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = pz.solved ? '#4ade80' : i % 2 === 0 ? '#a855f7' : '#ef4444';
        ctx.fillRect(-14 + i * 8, -7, 5, 11);
      }
    } else if (pz.kind === 'keypad') {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(-13, -10, 26, 7);
      ctx.fillStyle = pz.solved ? '#4ade80' : '#c084fc';
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillRect(-10 + c * 8, 1 + r * 6, 4, 4);
        }
      }
    } else if (pz.kind === 'wires') {
      const colors = ['#ef4444', '#22d3ee', '#f59e0b', '#4ade80'];
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = pz.solved ? '#4ade80' : colors[i];
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-14, -9 + i * 6);
        ctx.lineTo(14, -9 + i * 6);
        ctx.stroke();
      }
    } else if (pz.kind === 'sequence') {
      const cols = ['#ef4444', '#38bdf8', '#facc15', '#4ade80'];
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = pz.solved ? '#4ade80' : cols[i];
        ctx.fillRect(-13 + (i % 2) * 14, -9 + Math.floor(i / 2) * 10, 11, 8);
      }
    } else {
      // Frequency tuner bars
      const bars = [12, 18, 9];
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = pz.solved ? '#4ade80' : '#38bdf8';
        ctx.fillRect(-12 + i * 10, 10 - bars[i], 6, bars[i]);
      }
    }

    ctx.fillStyle = pz.solved ? '#86efac' : '#e9d5ff';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pz.solved ? `${pz.shortLabel.toUpperCase()} ✓` : pz.shortLabel.toUpperCase(), 0, -21);
    ctx.restore();
  }

  private drawCameraTerminal(ctx: CanvasRenderingContext2D, term: CameraTerminal, powered: boolean): void {
    ctx.save();
    ctx.translate(term.x, term.y);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(-30, -14, 64, 34);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(-32, -16, 64, 30);
    ctx.strokeStyle = powered ? '#38bdf8' : '#64748b';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-32, -16, 64, 30);

    for (let i = -1; i <= 1; i++) {
      ctx.fillStyle = '#090d14';
      ctx.fillRect(i * 19 - 8, -12, 16, 13);
      ctx.fillStyle = powered ? 'rgba(34,197,94,0.68)' : 'rgba(239,68,68,0.28)';
      ctx.fillRect(i * 19 - 6, -10, 12, 9);
    }

    ctx.fillStyle = powered ? '#7dd3fc' : '#f87171';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(powered ? (this.player.hasSignalActivated ? 'CCTV' : 'SEÑAL / CCTV') : 'SIN LUZ', 0, 24);
    ctx.restore();
  }

  private drawWall(ctx: CanvasRenderingContext2D, wall: WorldMap['walls'][number]): void {
    // Rich directional cast shadow for stronger 2.5D depth
    if (!this.isMobileDevice) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(wall.x + 6, wall.y + 7, wall.w, wall.h);
    }

    if (wall.kind === 'car') {
      ctx.fillStyle = wall.color ?? '#2b3440';
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(wall.x + 1, wall.y + 1, wall.w - 2, wall.h - 2);

      const horiz = wall.w > wall.h;
      ctx.fillStyle = '#090d16';
      if (horiz) {
        // Tires protruding slightly
        ctx.fillStyle = '#09090b';
        ctx.fillRect(wall.x + 14, wall.y - 2, 16, 3);
        ctx.fillRect(wall.x + wall.w - 30, wall.y - 2, 16, 3);
        ctx.fillRect(wall.x + 14, wall.y + wall.h - 1, 16, 3);
        ctx.fillRect(wall.x + wall.w - 30, wall.y + wall.h - 1, 16, 3);
        // Windshields & metallic roof gleam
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
      // Rustic timber log/plank house walls for Selva wooden cabins!
      ctx.fillStyle = '#5e3b1f';
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.fillStyle = '#82552f';
      ctx.fillRect(wall.x, wall.y, wall.w, Math.min(4, wall.h));
      ctx.fillStyle = '#3b2310';
      ctx.fillRect(wall.x, wall.y + wall.h - 3.5, wall.w, 3.5);
      // Timber log segments / plank seams
      if (!this.isMobileDevice) {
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
      }
      ctx.strokeStyle = 'rgba(245,190,120,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wall.x + 0.5, wall.y + 0.5, wall.w - 1, wall.h - 1);
      return;
    }

    if (wall.kind === 'metal_wall') {
      // Heavy riveted industrial steel walls for La Factoría
      ctx.fillStyle = '#2d3748';
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.fillStyle = '#4a5568';
      ctx.fillRect(wall.x, wall.y, wall.w, Math.min(3.5, wall.h));
      ctx.fillStyle = '#171923';
      ctx.fillRect(wall.x, wall.y + wall.h - 3, wall.w, 3);
      ctx.strokeStyle = 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wall.x + 0.5, wall.y + 0.5, wall.w - 1, wall.h - 1);
      // Rivets / steel panel joints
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

    // Architectural masonry wall with top highlight & subtle recessed window panes
    ctx.fillStyle = this.mapId === 'selva' ? '#272c26' : wall.floor === 1 ? '#2e2a33' : '#252933';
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

  private drawWallBreach(ctx: CanvasRenderingContext2D, br: WallBreach): void {
    ctx.save();
    ctx.translate(br.x, br.y);

    // Permanent jagged breach hole across the smashed wall
    ctx.fillStyle = '#090b0f';
    ctx.beginPath();
    ctx.arc(0, 0, br.radius * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // Jagged fracture cracks around the breach perimeter
    ctx.strokeStyle =
      br.isWood
        ? '#78350f'
        : br.isMetal
          ? '#64748b'
          : '#52525b';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      ctx.moveTo(Math.cos(a) * br.radius * 0.65, Math.sin(a) * br.radius * 0.65);
      ctx.lineTo(Math.cos(a) * (br.radius + 11), Math.sin(a) * (br.radius + 11));
    }
    ctx.stroke();

    // Expanding dust shockwave while breach animation plays (0..1)
    if (br.animProgress < 1) {
      const dustAlpha = (1 - br.animProgress) * 0.62;
      const dustR = br.radius + br.animProgress * 78;
      ctx.strokeStyle =
        br.isWood
          ? `rgba(217,154,78,${dustAlpha})`
          : `rgba(203,213,225,${dustAlpha})`;
      ctx.lineWidth = 6 * (1 - br.animProgress * 0.6);
      ctx.beginPath();
      ctx.arc(0, 0, dustR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(148,163,184,${dustAlpha * 0.38})`;
      ctx.beginPath();
      ctx.arc(0, 0, dustR * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flying & permanently settled masonry/wood/steel debris chunks
    for (const ch of br.chunks) {
      ctx.save();
      ctx.translate(ch.dx, ch.dy);
      ctx.rotate(ch.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.fillRect(-ch.size * 0.5 + 2, -ch.size * 0.35 + 2, ch.size, ch.size * 0.7);
      ctx.fillStyle = ch.color;
      ctx.fillRect(-ch.size * 0.5, -ch.size * 0.35, ch.size, ch.size * 0.7);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCraftingStation(ctx: CanvasRenderingContext2D, st: CraftingStation): void {
    ctx.save();
    ctx.translate(st.x, st.y);
    const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 5);

    if (st.kind === 'power_plant') {
      const on = this.factoryPowerOn;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-35, -23, 74, 50);
      ctx.fillStyle = on ? '#0f2537' : '#2c1215';
      ctx.fillRect(-36, -24, 72, 48);
      ctx.strokeStyle = on ? '#38bdf8' : `rgba(239,68,68,${0.55 + pulse * 0.45})`;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(-36, -24, 72, 48);
      for (const ox of [-15, 15]) {
        ctx.fillStyle = on ? '#0284c7' : '#7f1d1d';
        ctx.beginPath();
        ctx.arc(ox, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = on ? '#bae6fd' : '#fca5a5';
        ctx.beginPath();
        ctx.arc(ox, 0, 5 + (on ? pulse * 1.6 : 0), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(on ? 'PLANTA ACTIVA' : 'PLANTA APAGADA', 0, -30);
    } else if (st.kind === 'resource_stash') {
      const stolen = Boolean(st.collected);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.fillRect(-21, -15, 46, 34);
      ctx.fillStyle = stolen ? '#18211b' : '#2e240d';
      ctx.fillRect(-22, -16, 44, 32);
      ctx.strokeStyle = stolen ? '#94a3b8' : `rgba(255,255,255,${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 2;
      ctx.strokeRect(-22, -16, 44, 32);
      ctx.fillStyle = stolen ? '#334155' : '#ca8a04';
      ctx.fillRect(-14, -9, 12, 18);
      ctx.fillRect(2, -9, 12, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.label.toUpperCase(), 0, -22);
    }
    ctx.restore();
  }

  private drawVentNetwork(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const ventById = new Map<string, VentNode>();
    for (const v of this.map.vents) ventById.set(v.id, v);

    // Draw duct conduits (subtle metallic trace normally, bright cyan blueprint while crawling inside!)
    ctx.save();
    for (const vt of this.map.ventTunnels) {
      const a = ventById.get(vt.fromId);
      const b = ventById.get(vt.toId);
      if (!a || !b) continue;
      const minX = Math.min(a.x, b.x) - 30;
      const minY = Math.min(a.y, b.y) - 30;
      const rw = Math.abs(b.x - a.x) + 60;
      const rh = Math.abs(b.y - a.y) + 60;
      if (!this.isVisible(minX, minY, rw, rh, camLeft, camTop, w, h)) continue;

      ctx.strokeStyle = this.player.inVent ? 'rgba(56,189,248,0.58)' : 'rgba(100,116,139,0.22)';
      ctx.lineWidth = this.player.inVent ? 18 : 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      if (this.player.inVent) {
        ctx.strokeStyle = 'rgba(186,230,253,0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw floor ventilation grates
    for (const v of this.map.vents) {
      if (!this.isVisible(v.x - 36, v.y - 36, 72, 72, camLeft, camTop, w, h)) continue;
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-16, -14, 32, 28);
      ctx.strokeStyle = this.player.inVent ? '#38bdf8' : '#64748b';
      ctx.lineWidth = this.player.inVent ? 2.2 : 1.6;
      ctx.strokeRect(-16, -14, 32, 28);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.6;
      for (let gy = -9; gy <= 9; gy += 4.5) {
        ctx.beginPath();
        ctx.moveTo(-12, gy);
        ctx.lineTo(12, gy);
        ctx.stroke();
      }
      ctx.fillStyle = this.player.inVent ? '#7dd3fc' : 'rgba(148,163,184,0.85)';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DUCTO', 0, -18);
      ctx.restore();
    }
    ctx.restore();
  }

  private drawWorkerClues(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const c of this.workerClues) {
      if (c.collected) continue;
      if (!this.isVisible(c.x - 16, c.y - 16, 32, 32, camLeft, camTop, w, h)) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.strokeStyle = 'rgba(251,191,36,0.34)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(251,191,36,0.52)';
      ctx.fillRect(-4, -3, 3, 6);
      ctx.fillRect(1, -1, 3, 5);
      ctx.restore();
    }
  }

  private drawEscapeZone(
    ctx: CanvasRenderingContext2D,
    er: WorldMap['escapeRoutes'][number],
    ready: boolean
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 4);
    const installed = this.player.installedPartIds.length;
    const total = this.player.requiredPartIds.length;

    ctx.save();
    ctx.translate(er.x, er.y);

    if (this.map.escapeKind === 'car') {
      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(-52, -24, 110, 56);
      // Tires
      ctx.fillStyle = '#090b0f';
      ctx.fillRect(-38, -28, 22, 8);
      ctx.fillRect(16, -28, 22, 8);
      ctx.fillRect(-38, 20, 22, 8);
      ctx.fillRect(16, 20, 22, 8);
      // Weathered survival sedan chassis
      ctx.fillStyle = '#27303d';
      ctx.fillRect(-50, -24, 100, 48);
      ctx.strokeStyle = ready ? '#ffffff' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-50, -24, 100, 48);
      // Hood (open engine bay until all 5 parts installed)
      ctx.fillStyle = ready ? '#334155' : '#11161f';
      ctx.fillRect(18, -19, 28, 38);
      if (!ready) {
        // Exposed engine block details
        ctx.fillStyle = '#475569';
        ctx.fillRect(24, -10, 14, 20);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(28, -6, 6, 12);
      }
      // Roof & dark tinted windshields
      ctx.fillStyle = '#1e2530';
      ctx.fillRect(-26, -18, 42, 36);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, -16, 11, 32);
      ctx.fillRect(-36, -16, 10, 32);
      // Headlight beams when ready
      if (ready) {
        const beam = ctx.createLinearGradient(50, 0, 170, 0);
        beam.addColorStop(0, 'rgba(254,249,195,0.45)');
        beam.addColorStop(1, 'rgba(254,249,195,0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(50, -18);
        ctx.lineTo(170, -48);
        ctx.lineTo(170, 48);
        ctx.lineTo(50, 18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = ready ? '#fef08a' : '#64748b';
      ctx.fillRect(48, -19, 4, 9);
      ctx.fillRect(48, 10, 4, 9);
    } else if (this.map.escapeKind === 'boat') {
      // Wooden timber dock extending into eastern river
      ctx.fillStyle = '#3f2817';
      ctx.fillRect(-68, -46, 98, 92);
      ctx.strokeStyle = '#1f1208';
      ctx.lineWidth = 2;
      for (let py = -40; py <= 40; py += 12) {
        ctx.beginPath();
        ctx.moveTo(-68, py);
        ctx.lineTo(30, py);
        ctx.stroke();
      }
      // Mooring posts
      ctx.fillStyle = '#5c3a21';
      for (const [px, py] of [[-62, -40], [-62, 40], [22, -40], [22, 40]]) {
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      // River boat moored beside dock (bobbing gently on water)
      const bob = Math.sin(this.realTime * 2.4) * 3;
      ctx.save();
      ctx.translate(64, bob);
      ctx.fillStyle = '#5c3317';
      ctx.beginPath();
      ctx.moveTo(0, -46);
      ctx.quadraticCurveTo(24, -18, 22, 34);
      ctx.lineTo(-22, 34);
      ctx.quadraticCurveTo(-24, -18, 0, -46);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = ready ? '#ffffff' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // Interior benches
      ctx.fillStyle = '#854d27';
      ctx.fillRect(-16, -12, 32, 8);
      ctx.fillRect(-17, 10, 34, 8);
      // Outboard motor visible once >=2 parts installed
      if (installed >= 2) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(-8, 30, 16, 14);
      }
      // Bow lantern when ready
      if (ready) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, -34, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // La Factoría Entrance Blast Gate (monitored by CAM-01)
      ctx.fillStyle = '#1e2430';
      ctx.fillRect(-18, -74, 36, 148);
      ctx.strokeStyle = ready ? '#ffffff' : '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-18, -74, 36, 148);
      // Sliding steel security bars
      const gap = ready ? 36 : 4;
      ctx.fillStyle = '#475569';
      ctx.fillRect(-10, -68, 20, 68 - gap);
      ctx.fillRect(-10, gap, 20, 68 - gap);
      // Warning stripes on outer frame
      ctx.fillStyle = ready ? '#4ade80' : '#dc2626';
      ctx.fillRect(-14, -70, 28, 6);
      ctx.fillRect(-14, 64, 28, 6);
    }

    // Perimeter dashed indicator
    ctx.strokeStyle = ready
      ? `rgba(255,255,255,${0.55 + pulse * 0.4})`
      : 'rgba(255,255,255,0.22)';
    ctx.lineWidth = ready ? 2.5 : 1.5;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, er.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (er.extractProgress > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, er.radius + 7, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * er.extractProgress);
      ctx.stroke();
    }

    // Clean shadowed white label (no background pill, no slow shadowBlur)
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    const sub =
      this.map.escapeKind === 'factory_gate'
        ? ready
          ? 'DESBLOQUEADA'
          : 'BLOQUEADA'
        : `${installed}/${total}`;
    const escapeText = `${er.name.toUpperCase()} · ${sub}`;
    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillText(escapeText, 1, -er.radius - 11);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(escapeText, 0, -er.radius - 12);
    ctx.restore();
  }

  private drawSecretEscapeZone(
    ctx: CanvasRenderingContext2D,
    se: WorldMap['secretEscape']
  ): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 5.2);
    ctx.save();
    ctx.translate(se.x, se.y);

    // Mystical golden-violet subterranean aura
    const aura = ctx.createRadialGradient(0, 0, 12, 0, 0, se.radius * 1.15);
    aura.addColorStop(0, `rgba(250, 204, 21, ${0.42 + pulse * 0.25})`);
    aura.addColorStop(0.55, `rgba(168, 85, 247, ${0.22 + pulse * 0.16})`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, se.radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Heavy secret bunker hatch / ancient stone portal / subterranean manhole
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner glowing stair / sigil rings
    ctx.strokeStyle = `rgba(253, 224, 71, ${0.65 + pulse * 0.35})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(12, 0);
    ctx.lineTo(0, 14);
    ctx.lineTo(-12, 0);
    ctx.closePath();
    ctx.fill();

    // Rotating dashed outer perimeter
    ctx.strokeStyle = `rgba(250, 204, 21, ${0.65 + pulse * 0.35})`;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.arc(0, 0, se.radius, this.realTime * 0.5, this.realTime * 0.5 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (se.extractProgress > 0) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, se.radius + 7, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * se.extractProgress);
      ctx.stroke();
    }

    ctx.font = '700 13px "Cinzel", Georgia, serif';
    ctx.textAlign = 'center';
    const secretText = `★ ${se.name.toUpperCase()}`;
    ctx.fillStyle = 'rgba(0,0,0,0.95)';
    ctx.fillText(secretText, 1, -se.radius - 11);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(secretText, 0, -se.radius - 12);
    ctx.restore();
  }

  private drawSupplyDropCrate(ctx: CanvasRenderingContext2D, drop: SupplyDrop): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 6.5);
    ctx.save();
    ctx.translate(drop.x, drop.y);

    // Pulsing red-amber flare glow on ground
    const flare = ctx.createRadialGradient(0, 0, 6, 0, 0, 68);
    flare.addColorStop(0, `rgba(249, 115, 22, ${0.46 + pulse * 0.28})`);
    flare.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.fill();

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(-20, -16, 44, 36);

    // Heavy military supply crate
    ctx.fillStyle = '#292524';
    ctx.fillRect(-20, -18, 40, 36);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.strokeRect(-20, -18, 40, 36);

    // Cross straps & flare beacon
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-20, -3, 40, 6);
    ctx.fillRect(-3, -18, 6, 36);
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, 4.5 + pulse * 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.92)';
    ctx.fillText('SUMINISTRO', 1, -25);
    ctx.fillStyle = '#fef3c7';
    ctx.fillText('SUMINISTRO', 0, -26);
    ctx.restore();
  }

  private drawDoorway(ctx: CanvasRenderingContext2D, d: Doorway): void {
    if (d.barricadeHp <= 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(d.x, d.y, d.w, d.h);
      ctx.strokeStyle = 'rgba(180,150,110,0.34)';
      ctx.lineWidth = 1;
      ctx.strokeRect(d.x, d.y, d.w, d.h);
      return;
    }

    const hpPct = d.barricadeHp / d.maxBarricadeHp;
    ctx.fillStyle = d.hitFlash > 0 ? '#ef4444' : d.barricadeLevel >= 2 ? '#854d0e' : '#713f12';
    ctx.fillRect(d.x, d.y, d.w, d.h);
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(d.x + 1, d.y + 1, d.w - 2, d.h - 2);

    ctx.strokeStyle = 'rgba(0,0,0,0.58)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(d.x + 2, d.y + 2);
    ctx.lineTo(d.x + d.w - 2, d.y + d.h - 2);
    ctx.moveTo(d.x + d.w - 2, d.y + 2);
    ctx.lineTo(d.x + 2, d.y + d.h - 2);
    ctx.stroke();

    const barW = 38;
    const bx = d.x + d.w * 0.5 - barW * 0.5;
    const by = d.y - 9;
    ctx.fillStyle = 'rgba(0,0,0,0.75)';
    ctx.fillRect(bx, by, barW, 4);
    ctx.fillStyle = hpPct > 0.5 ? '#eab308' : '#ef4444';
    ctx.fillRect(bx, by, barW * hpPct, 4);
  }

  private drawBreaker(ctx: CanvasRenderingContext2D, b: PowerBreaker): void {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.fillRect(-11, -11, 26, 26);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-13, -13, 26, 26);
    ctx.strokeStyle = b.powered ? '#f59e0b' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(-13, -13, 26, 26);
    ctx.fillStyle = b.powered ? '#22c55e' : '#ef4444';
    ctx.beginPath();
    ctx.arc(0, -4, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(b.sector, 0, 9);
    ctx.restore();
  }

  private drawBurningBarrel(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number): void {
    const f = Math.sin(this.realTime * 11 + phase) * 2.5;
    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.arc(x + 3, y + 4, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#27272a';
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ea580c';
    ctx.beginPath();
    ctx.arc(x, y, 9 + f * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(x + f * 0.3, y - 1, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPickup(ctx: CanvasRenderingContext2D, pk: WorldMap['pickups'][number]): void {
    const bob = Math.sin(this.realTime * 4 + pk.x) * 2.5;
    const cachedSprite = this.entitySprites?.pickups.get(getPickupSpriteKey(pk));
    if (cachedSprite) {
      const px = pk.x;
      const py = pk.y + bob;
      // Optional animated pulse ring for high-priority quest/power-up items
      if (pk.kind === 'escape_part') {
        const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 5.5);
        ctx.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 19 + pulse * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pk.kind === 'car_key') {
        const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 7);
        ctx.strokeStyle = `rgba(250,204,21,${0.55 + pulse * 0.45})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 16 + pulse * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pk.kind === 'tablet_cctv') {
        ctx.strokeStyle = 'rgba(56,189,248,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 17 + Math.sin(this.realTime * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pk.kind === 'map_light') {
        ctx.strokeStyle = 'rgba(253,224,71,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 17 + Math.sin(this.realTime * 7) * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pk.kind === 'code_note') {
        ctx.strokeStyle = 'rgba(192,132,252,0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 17 + Math.sin(this.realTime * 6) * 2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.drawImage(
        cachedSprite,
        px - SPRITE_SIZES.pickupW * 0.5,
        py - 44,
        SPRITE_SIZES.pickupW,
        SPRITE_SIZES.pickupH
      );
      return;
    }

    ctx.save();
    ctx.translate(pk.x, pk.y + bob);

    if (pk.kind === 'escape_part') {
      const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 5.5);
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 19 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();

      // Mechanical vehicle / boat part glyph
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'car_key') {
      const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 7);
      ctx.strokeStyle = `rgba(250,204,21,${0.55 + pulse * 0.45})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 16 + pulse * 2.5, 0, Math.PI * 2);
      ctx.stroke();
      // Golden car key ring + blade
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-5, 0, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(0, -1.6, 10, 3.2);
      ctx.fillRect(5, 1.5, 2, 3);
      ctx.fillRect(8, 1.5, 2, 3);
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('LLAVE', 0, -20);
      ctx.restore();
      return;
    }

    if (pk.kind === 'tablet_cctv') {
      // Glowing Cyan Power-Up: Portable CCTV Tablet
      ctx.strokeStyle = 'rgba(56,189,248,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17 + Math.sin(this.realTime * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'map_light') {
      // Glowing Golden-White Power-Up: Full-Map Floodlight Flare
      ctx.strokeStyle = 'rgba(253,224,71,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17 + Math.sin(this.realTime * 7) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'code_note') {
      ctx.strokeStyle = 'rgba(192,132,252,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 17 + Math.sin(this.realTime * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'bat') {
      ctx.strokeStyle = 'rgba(217,119,6,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.65);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(-13, -2, 26, 4.5);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(4, -3, 10, 6.5);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-13, -2, 6, 4.5);
      ctx.rotate(0.65);
      ctx.fillStyle = '#fde68a';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BATE', 0, -18);
      ctx.restore();
      return;
    }

    if (pk.kind === 'axe') {
      ctx.strokeStyle = 'rgba(249,115,22,0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.6);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(-13, -2, 24, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, -8, 8, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(11, -8, 2.5, 12);
      ctx.rotate(0.6);
      ctx.fillStyle = '#fdba74';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HACHA', 0, -19);
      ctx.restore();
      return;
    }

    if (pk.kind === 'pistol') {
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'shotgun') {
      ctx.strokeStyle = 'rgba(251,146,60,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.35);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-14, -2, 10, 5);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-4, -3, 19, 5);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(2, -1, 8, 3);
      ctx.rotate(0.35);
      ctx.fillStyle = '#fed7aa';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('ESCOPETA', 0, -20);
      ctx.restore();
      return;
    }

    if (pk.kind === 'machete') {
      ctx.strokeStyle = 'rgba(226,232,240,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.5);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-13, -2, 7, 4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(-6, -3, 20, 5);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(10, -4, 5, 3);
      ctx.rotate(0.5);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MACHETE', 0, -20);
      ctx.restore();
      return;
    }

    if (pk.kind === 'rifle') {
      ctx.strokeStyle = 'rgba(250,204,21,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.32);
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(-15, -2.5, 10, 5);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-5, -3.5, 16, 6);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(11, -1.5, 9, 3);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 2, 4, 6);
      ctx.rotate(0.32);
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('RIFLE', 0, -21);
      ctx.restore();
      return;
    }

    if (pk.kind === 'crossbow') {
      ctx.strokeStyle = 'rgba(56,189,248,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(-0.35);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-12, -2, 22, 4);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(6, -11);
      ctx.quadraticCurveTo(13, 0, 6, 11);
      ctx.stroke();
      ctx.rotate(0.35);
      ctx.fillStyle = '#bae6fd';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BALLESTA', 0, -21);
      ctx.restore();
      return;
    }

    if (pk.kind === 'flash') {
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
      ctx.restore();
      return;
    }

    if (pk.kind === 'ammo') {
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
    ctx.restore();
  }

  private drawProp(ctx: CanvasRenderingContext2D, prop: WorldMap['props'][number]): void {
    ctx.save();
    ctx.translate(prop.x, prop.y);
    ctx.fillStyle = 'rgba(0,0,0,0.44)';
    ctx.beginPath();
    ctx.arc(3, 4, prop.radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(prop.angle);
    if (prop.kind === 'crate') {
      const s = prop.radius * 1.55;
      ctx.fillStyle = '#5c3c20';
      ctx.fillRect(-s * 0.5, -s * 0.5, s, s);
      ctx.strokeStyle = '#8b5e34';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-s * 0.5, -s * 0.5, s, s);
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, -s * 0.5);
      ctx.lineTo(s * 0.5, s * 0.5);
      ctx.stroke();
    } else if (prop.kind === 'dumpster') {
      const s = prop.radius * 1.65;
      ctx.fillStyle = '#1f3a2e';
      ctx.fillRect(-s * 0.5, -s * 0.42, s, s * 0.84);
      ctx.strokeStyle = '#335c49';
      ctx.lineWidth = 2;
      ctx.strokeRect(-s * 0.5, -s * 0.42, s, s * 0.84);
    } else {
      ctx.fillStyle = '#3f3f46';
      ctx.beginPath();
      ctx.arc(0, 0, prop.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#71717a';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawRemotePlayer(
    ctx: CanvasRenderingContext2D,
    rp: RemotePlayerSync & { swingTimer?: number; swingDuration?: number; swingDir?: number }
  ): void {
    // If this teammate is crawling inside a ventilation duct, ALWAYS render them in the unmistakable
    // cyan circle + directional arrow silhouette so everyone immediately knows they are underground in a duct!
    if (rp.inVent) {
      ctx.save();
      ctx.translate(rp.x, rp.y);
      ctx.fillStyle = 'rgba(14,165,233,0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 16 + Math.sin(this.realTime * 5) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(rp.facing);
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-4, -5);
      ctx.lineTo(-4, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const hpPct = clamp(rp.hp / Math.max(1, rp.maxHp), 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(-18, -26, 36, 4);
      ctx.fillStyle = hpPct > 0.4 ? '#38bdf8' : '#dc2626';
      ctx.fillRect(-18, -26, 36 * hpPct, 4);

      ctx.font = '700 11px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      const label = rp.paused ? `${rp.name} (DUCTO · PAUSA)` : `${rp.name} · DUCTO`;
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillText(label, 1, -30);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(label, 0, -31);
      ctx.restore();
      return;
    }

    const skin = getPlayerSkin(rp.skinId);
    const radius = 15;
    const stride = Math.sin(rp.walkCycle ?? 0) * 3.4;
    const swingDur = rp.swingDuration ?? (rp.weapon === 'machete' ? 0.18 : 0.22);
    const swingProgress =
      rp.swinging && rp.swingTimer && rp.swingTimer > 0
        ? clamp(1 - rp.swingTimer / swingDur, 0, 1)
        : rp.swinging
          ? 0.5
          : 0;

    ctx.save();
    ctx.translate(rp.x, rp.y);

    // Grounded elliptical shadow
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath();
    ctx.ellipse(2, 5, radius * 1.1, radius * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Progressive melee cleave smear arc visible on all screens!
    if (rp.swinging) {
      ctx.save();
      ctx.rotate(rp.swingDir ?? rp.facing);
      ctx.strokeStyle =
        rp.weapon === 'axe'
          ? `rgba(251,146,60,${(1 - swingProgress * 0.65) * 0.88})`
          : rp.weapon === 'machete'
            ? `rgba(248,250,252,${(1 - swingProgress * 0.65) * 0.9})`
            : `rgba(254,243,199,${(1 - swingProgress * 0.65) * 0.85})`;
      ctx.lineWidth = (rp.weapon === 'axe' ? 8 : 6.5) * (1 - swingProgress * 0.4);
      ctx.beginPath();
      ctx.arc(0, 0, rp.weapon === 'machete' ? 58 : 56, -1.05, -1.05 + 2.1 * Math.min(1, swingProgress * 1.4 + 0.2));
      ctx.stroke();
      ctx.restore();
    }

    // Muzzle flash burst on gunshots
    if (rp.muzzleFlash) {
      ctx.save();
      ctx.rotate(rp.facing);
      ctx.fillStyle = 'rgba(254,240,138,0.92)';
      ctx.beginPath();
      ctx.arc(28, 6, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(251,146,60,0.72)';
      ctx.beginPath();
      ctx.moveTo(28, 1);
      ctx.lineTo(44, 6);
      ctx.lineTo(28, 11);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(rp.facing);

    // Boots / feet
    ctx.fillStyle = skin.boots;
    ctx.fillRect(stride - 3, -8, 6, 4);
    ctx.fillRect(-stride - 3, 4, 6, 4);

    // Jacket shoulders & torso
    ctx.fillStyle = skin.jacket;
    ctx.beginPath();
    ctx.ellipse(-1, stride * 0.25, radius * 0.82, radius * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = skin.jacketStroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Skin-specific accent detail
    if (skin.style === 'medic_cross') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-7, -1.5, 6, 3);
      ctx.fillRect(-5.5, -3, 3, 6);
    } else if (skin.style === 'hazmat' || skin.style === 'scarf') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-7, -7, 5, 14);
    } else {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(-1, stride * 0.25, radius * 0.92, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
    }

    // Forearms
    ctx.fillStyle = skin.sleeves;
    ctx.fillRect(2, -10, 9, 4);
    ctx.fillRect(2, 6, 10, 4);

    // Equipped weapon / flashlight (animated pivoting swing for bat, axe & machete!)
    if (rp.weapon === 'bat') {
      const swingOff = rp.swinging ? -1.4 + swingProgress * 2.8 : 0.35;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(0, -2, 24, 4);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(14, -2.8, 10, 5.6);
      ctx.restore();
    } else if (rp.weapon === 'axe') {
      const swingOff = rp.swinging ? -1.55 + swingProgress * 3.1 : 0.32;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, -2, 25, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(17, -7, 9, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(24, -7, 2.5, 12);
      ctx.restore();
    } else if (rp.weapon === 'machete') {
      const swingOff = rp.swinging ? -1.65 + swingProgress * 3.3 : 0.28;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -1.8, 7, 3.6);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(7, -2.5, 22, 4.6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(24, -3.2, 6, 3.5);
      ctx.restore();
    } else if (rp.weapon === 'pistol' || rp.weapon === 'rifle' || rp.weapon === 'shotgun') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(9, 4, rp.weapon === 'pistol' ? 14 : 22, 4);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(8, 6, 11, 3.5);
    }

    // Head with skin face/visor
    ctx.fillStyle = skin.head;
    ctx.beginPath();
    ctx.arc(1, 0, radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = skin.face;
    ctx.beginPath();
    ctx.arc(4, 0, radius * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.fill();

    ctx.restore();

    // Player name tag + compact HP bar
    const hpPct = clamp(rp.hp / Math.max(1, rp.maxHp), 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(-18, -28, 36, 4);
    ctx.fillStyle = hpPct > 0.4 ? '#22c55e' : '#dc2626';
    ctx.fillRect(-18, -28, 36 * hpPct, 4);

    ctx.font = '700 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    const label = rp.paused ? `${rp.name} (PAUSA)` : rp.name;
    ctx.fillStyle = 'rgba(0,0,0,0.9)';
    ctx.fillText(label, 1, -32);
    ctx.fillStyle = rp.paused ? '#fbbf24' : '#e2e8f0';
    ctx.fillText(label, 0, -33);
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Grounded elliptical shadow
    ctx.fillStyle = 'rgba(0,0,0,0.52)';
    ctx.beginPath();
    ctx.ellipse(2, 5, p.radius * 1.1, p.radius * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    // Melee Bat Swing Arc Smear
    if (p.meleeSwingTimer > 0) {
      const t = 1 - p.meleeSwingTimer / 0.22;
      ctx.save();
      ctx.rotate(p.meleeSwingDir);
      ctx.strokeStyle = `rgba(254,243,199,${(1 - t) * 0.85})`;
      ctx.lineWidth = 7 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, 56, -1.05, -1.05 + 2.1 * Math.min(1, t * 1.4));
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(p.facing);
    ctx.scale(p.squashX, p.squashY);

    const stride = Math.sin(p.walkCycle) * 3.4;

    const skin = getPlayerSkin(this.globalConfig.skinId);

    // Boots / feet animated beneath jacket
    ctx.fillStyle = skin.boots;
    ctx.fillRect(stride - 3, -8, 6, 4);
    ctx.fillRect(-stride - 3, 4, 6, 4);

    // Jacket shoulders & torso
    ctx.fillStyle = p.hitFlash > 0 ? '#ef4444' : skin.jacket;
    ctx.beginPath();
    ctx.ellipse(-1, stride * 0.25, p.radius * 0.82, p.radius * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = skin.jacketStroke;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Skin-specific shoulder / back details
    if (skin.style === 'medic_cross') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-7, -1.5, 6, 3);
      ctx.fillRect(-5.5, -3, 3, 6);
    } else if (skin.style === 'hood') {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, -9);
      ctx.lineTo(4, 9);
      ctx.stroke();
    } else if (skin.style === 'hazmat') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-9, -6, 4, 12);
    } else if (skin.style === 'trench') {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(-1, stride * 0.25, p.radius * 0.92, Math.PI * 0.55, Math.PI * 1.45);
      ctx.stroke();
    } else if (skin.style === 'stripes') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-8, -11, 2.5, 22);
      ctx.fillRect(-3.5, -13, 2, 26);
    } else if (skin.style === 'cyber') {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-5, -11);
      ctx.lineTo(2, -11);
      ctx.moveTo(-5, 11);
      ctx.lineTo(2, 11);
      ctx.stroke();
    } else if (skin.style === 'scarf') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-6, -9, 7, 18);
    } else if (skin.style === 'armor') {
      ctx.fillStyle = skin.accent;
      ctx.fillRect(-4, -14, 7, 5);
      ctx.fillRect(-4, 9, 7, 5);
    } else if (skin.style === 'mask') {
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(-2, stride * 0.25, p.radius * 0.95, Math.PI * 0.6, Math.PI * 1.4);
      ctx.stroke();
    }

    // Forearms reaching forward
    ctx.fillStyle = skin.sleeves;
    ctx.fillRect(2, -10, 9, 4);
    ctx.fillRect(2, 6, 10, 4);

    // Weapon / Flashlight in right hand
    if (p.equippedWeapon === 'bat') {
      const swingOff = p.meleeSwingTimer > 0 ? -1.4 + (1 - p.meleeSwingTimer / 0.22) * 2.8 : 0.35;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#92400e';
      ctx.fillRect(0, -2, 24, 4);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(14, -2.8, 10, 5.6);
      ctx.restore();
    } else if (p.equippedWeapon === 'axe') {
      const swingOff = p.meleeSwingTimer > 0 ? -1.55 + (1 - p.meleeSwingTimer / 0.22) * 3.1 : 0.32;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, -2, 25, 4);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(17, -7, 9, 12);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(24, -7, 2.5, 12);
      ctx.restore();
    } else if (p.equippedWeapon === 'machete') {
      const swingOff = p.meleeSwingTimer > 0 ? -1.65 + (1 - p.meleeSwingTimer / 0.18) * 3.3 : 0.28;
      ctx.save();
      ctx.translate(7, 8);
      ctx.rotate(swingOff);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, -1.8, 7, 3.6);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(7, -2.5, 22, 4.6);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(24, -3.2, 6, 3.5);
      ctx.restore();
    } else if (p.equippedWeapon === 'pistol') {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(9, 4, 15, 4);
      if (p.muzzleFlashTimer > 0) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(26, 6, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.equippedWeapon === 'shotgun') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(4, 4, 8, 4.5);
      ctx.fillStyle = '#475569';
      ctx.fillRect(11, 3.5, 19, 5);
      if (p.muzzleFlashTimer > 0) {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(32, 6, 11, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.equippedWeapon === 'rifle') {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(3, 3.5, 9, 4.5);
      ctx.fillStyle = '#334155';
      ctx.fillRect(11, 3, 14, 5);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(25, 4, 9, 3);
      if (p.muzzleFlashTimer > 0) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(36, 5.5, 9.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.equippedWeapon === 'crossbow') {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(5, 3.5, 18, 4);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, -4);
      ctx.quadraticCurveTo(25, 5.5, 18, 15);
      ctx.stroke();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(10, 5.5);
      ctx.lineTo(27, 5.5);
      ctx.stroke();
    } else if (p.equippedWeapon === 'flash') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(8, 3, 14, 5.5);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(19, 2.5, 4.5, 6.5);
    } else {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(8, 6, 11, 3.5);
    }

    // Head with custom survivor skin headgear / visor
    ctx.fillStyle = skin.head;
    ctx.beginPath();
    ctx.arc(1, 0, p.radius * 0.62, 0, Math.PI * 2);
    ctx.fill();
    if (skin.style === 'visor' || skin.style === 'hazmat' || skin.style === 'cyber') {
      ctx.fillStyle = skin.face;
      ctx.fillRect(3.5, -5.2, 4.5, 10.4);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(3.5, -5.2, 4.5, 10.4);
    } else if (skin.style === 'armor') {
      ctx.fillStyle = skin.face;
      ctx.fillRect(4.5, -5, 3, 10);
      ctx.strokeStyle = skin.accent;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(1, 0, p.radius * 0.62, -Math.PI * 0.6, Math.PI * 0.6);
      ctx.stroke();
    } else if (skin.style === 'mask') {
      ctx.fillStyle = skin.face;
      ctx.beginPath();
      ctx.arc(3.8, 0, p.radius * 0.48, -Math.PI * 0.52, Math.PI * 0.52);
      ctx.fill();
      ctx.fillStyle = skin.accent;
      ctx.fillRect(6, -3.2, 1.8, 2);
      ctx.fillRect(6, 1.2, 1.8, 2);
    } else {
      ctx.fillStyle = skin.face;
      ctx.beginPath();
      ctx.arc(4, 0, p.radius * 0.42, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawChargingOutlet(ctx: CanvasRenderingContext2D, outlet: ChargingOutlet, powered: boolean): void {
    const hasTabletHere = this.player.tabletChargingOutletId === outlet.id;
    ctx.save();
    ctx.translate(outlet.x, outlet.y);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(-10, -8, 22, 18);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-11, -9, 22, 18);
    ctx.strokeStyle = hasTabletHere
      ? powered
        ? '#38bdf8'
        : '#ef4444'
      : powered
        ? '#facc15'
        : '#475569';
    ctx.lineWidth = hasTabletHere ? 2 : 1.3;
    ctx.strokeRect(-11, -9, 22, 18);

    // Socket prongs or plugged-in Tablet!
    if (hasTabletHere) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-8, -6, 16, 12);
      ctx.fillStyle = powered ? '#22c55e' : '#ef4444';
      ctx.fillRect(-6, -4, 12 * clamp(this.player.tabletBattery / 100, 0.1, 1), 8);
      ctx.fillStyle = powered ? '#7dd3fc' : '#f87171';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        powered ? `⚡${Math.round(this.player.tabletBattery)}%` : 'SIN LUZ',
        0,
        -13
      );
    } else {
      ctx.fillStyle = powered ? '#fde047' : '#64748b';
      ctx.fillRect(-5, -3, 3, 6);
      ctx.fillRect(2, -3, 3, 6);
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡', 0, -12);
    }
    ctx.restore();
  }

  private drawSpell(ctx: CanvasRenderingContext2D, sp: SpellProjectile): void {
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.fillStyle = sp.color;
    ctx.globalAlpha = 0.35;
    ctx.beginPath();
    ctx.arc(0, 0, sp.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(0, 0, sp.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, sp.radius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawCompanion(ctx: CanvasRenderingContext2D, c: Companion): void {
    ctx.save();
    ctx.translate(c.x, c.y);

    // Status ring (cyan/lime ally vs. pulsing orange traitor!)
    ctx.strokeStyle = c.betrayed
      ? `rgba(249,115,22,${0.55 + 0.45 * Math.sin(this.realTime * 10)})`
      : c.color;
    ctx.lineWidth = c.betrayed ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, c.radius + 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.48)';
    ctx.beginPath();
    ctx.ellipse(2, 5, c.radius * 1.05, c.radius * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(c.facing);
    ctx.fillStyle = c.hitFlash > 0 ? '#ef4444' : c.betrayed ? '#7c2d12' : '#1e3a5f';
    ctx.beginPath();
    ctx.ellipse(0, 0, c.radius * 0.85, c.radius * 1.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e2d1be';
    ctx.beginPath();
    ctx.arc(3, 0, c.radius * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = c.betrayed ? '#fb923c' : c.color;
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(c.betrayed ? `! ${c.name.toUpperCase()} (TRAIDOR)` : c.name.toUpperCase(), c.x, c.y - c.radius - 11);

    if (c.hp < c.maxHp) {
      const bw = 28;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(c.x - bw * 0.5, c.y - c.radius - 7, bw, 3.5);
      ctx.fillStyle = c.betrayed ? '#f97316' : '#22c55e';
      ctx.fillRect(c.x - bw * 0.5, c.y - c.radius - 7, bw * (c.hp / c.maxHp), 3.5);
    }
  }

  private drawLocker(ctx: CanvasRenderingContext2D, lk: LockerNode): void {
    ctx.save();
    ctx.translate(lk.x, lk.y);
    ctx.fillStyle = lk.searched ? '#1e293b' : '#334155';
    ctx.fillRect(-16, -12, 32, 24);
    ctx.strokeStyle = lk.searched ? 'rgba(148,163,184,0.35)' : '#94a3b8';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-16, -12, 32, 24);
    // Locker vent slits
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-10, -7, 20, 2.5);
    ctx.fillRect(-10, -2, 20, 2.5);
    if (!lk.searched) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(10, 2, 3, 5);
    } else {
      // Open locker door flap
      ctx.strokeStyle = '#64748b';
      ctx.beginPath();
      ctx.moveTo(-16, 12);
      ctx.lineTo(-22, 20);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDrivableCar(ctx: CanvasRenderingContext2D, car: DrivableCar): void {
    const hasKey = this.player.carKeyIds.includes(car.id);
    const isDriven = this.player.drivingCarId === car.id;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(-40, -22, 84, 50);

    // Wheels
    ctx.fillStyle = '#09090b';
    ctx.fillRect(-28, -24, 15, 5);
    ctx.fillRect(14, -24, 15, 5);
    ctx.fillRect(-28, 19, 15, 5);
    ctx.fillRect(14, 19, 15, 5);

    // Car body
    ctx.fillStyle = car.broken ? '#27272a' : car.hitFlash > 0 ? '#fca5a5' : car.color;
    ctx.fillRect(-38, -20, 76, 40);
    ctx.strokeStyle = isDriven ? '#ffffff' : hasKey && !car.broken ? '#facc15' : '#0f172a';
    ctx.lineWidth = isDriven || (hasKey && !car.broken) ? 2.2 : 1.5;
    ctx.strokeRect(-38, -20, 76, 40);

    // Cabin roof & dark windshield
    ctx.fillStyle = car.broken ? '#18181b' : 'rgba(15,23,42,0.85)';
    ctx.fillRect(-18, -15, 34, 30);
    ctx.fillStyle = '#38bdf8';
    ctx.globalAlpha = car.broken ? 0.12 : 0.34;
    ctx.fillRect(10, -14, 9, 28);
    ctx.globalAlpha = 1;

    // Headlights & Taillights
    ctx.fillStyle = isDriven ? '#fef08a' : '#cbd5e1';
    ctx.fillRect(35, -16, 4, 7);
    ctx.fillRect(35, 9, 4, 7);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(-39, -16, 3, 7);
    ctx.fillRect(-39, 9, 3, 7);

    // Cracked/smoking hood damage
    if (car.broken || car.hp < car.maxHp * 0.5) {
      ctx.strokeStyle = car.broken ? '#ef4444' : '#f97316';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(22, -10);
      ctx.lineTo(30, 2);
      ctx.lineTo(24, 10);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle key indicator above parked cars player can unlock
    if (hasKey && !car.broken && !isDriven) {
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 10px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`LLAVE · ${car.name.toUpperCase()}`, car.x, car.y - 30);
    }
  }

  private drawSuperBoss(ctx: CanvasRenderingContext2D, boss: SuperBossState): void {
    const bossSprite = this.entitySprites?.bossBodies.get(boss.kind);
    if (bossSprite) {
      const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 6);
      ctx.save();
      ctx.translate(boss.x, boss.y);

      if (boss.kind === 'camioneta') {
        ctx.strokeStyle = `rgba(239,68,68,${0.45 + pulse * 0.45})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, boss.radius + 18 + pulse * 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(boss.facing);
        const half = SPRITE_SIZES.bossLogical * 0.5;
        ctx.drawImage(bossSprite, -half, -half, SPRITE_SIZES.bossLogical, SPRITE_SIZES.bossLogical);
        ctx.fillStyle = pulse > 0.5 ? '#ef4444' : '#f59e0b';
        ctx.beginPath();
        ctx.arc(4, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (boss.kind === 'gigante') {
        ctx.save();
        ctx.rotate(boss.facing);
        ctx.fillStyle = 'rgba(220,38,38,0.12)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 520, -GIGANTE_VISION_HALF_ANGLE, GIGANTE_VISION_HALF_ANGLE);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(239,68,68,0.28)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 520, -GIGANTE_VISION_HALF_ANGLE, GIGANTE_VISION_HALF_ANGLE);
        ctx.stroke();
        ctx.restore();

        ctx.strokeStyle = `rgba(239,68,68,${0.4 + pulse * 0.45})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, boss.radius + 14 + pulse * 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.68)';
        ctx.beginPath();
        ctx.ellipse(4, 9, boss.radius * 1.25, boss.radius * 0.92, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(boss.facing);
        const sway = Math.sin(boss.walkCycle) * 2.2;
        const half = SPRITE_SIZES.bossLogical * 0.5;
        ctx.drawImage(bossSprite, -half, -half + sway, SPRITE_SIZES.bossLogical, SPRITE_SIZES.bossLogical);
      } else {
        ctx.strokeStyle = `rgba(168,85,247,${0.5 + pulse * 0.45})`;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, boss.radius + 14 + pulse * 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(88,28,135,0.34)';
        ctx.beginPath();
        ctx.arc(0, 0, boss.radius + 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.rotate(boss.facing);
        const half = SPRITE_SIZES.bossLogical * 0.5;
        ctx.drawImage(bossSprite, -half, -half, SPRITE_SIZES.bossLogical, SPRITE_SIZES.bossLogical);
      }
      ctx.restore();

      const labelSprite = this.entitySprites?.bossLabels.get(boss.name.toUpperCase());
      if (labelSprite) {
        ctx.drawImage(labelSprite, boss.x - 90, boss.y - boss.radius - 26, 180, 20);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 12px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(boss.name.toUpperCase(), boss.x, boss.y - boss.radius - 16);
      }

      if (this.player.enemyBlindTimer > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(254,249,195,0.88)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(boss.x, boss.y, boss.radius + 10, this.realTime * 4, this.realTime * 4 + Math.PI * 1.6);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        const blindedBadge = this.entitySprites?.badges.blinded;
        if (blindedBadge) {
          ctx.drawImage(blindedBadge, boss.x - 28, boss.y - boss.radius - 40, 56, 16);
        }
      }
      return;
    }

    ctx.save();
    ctx.translate(boss.x, boss.y);
    const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 6);

    if (boss.kind === 'camioneta') {
      // EL LOCO DE LA CAMIONETA: Heavy Armored Pickup Truck!
      ctx.strokeStyle = `rgba(239,68,68,${0.45 + pulse * 0.45})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 18 + pulse * 7, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(boss.facing);
      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.fillRect(-52, -28, 108, 60);

      // Oversized offroad tires
      ctx.fillStyle = '#09090b';
      ctx.fillRect(-38, -31, 20, 7);
      ctx.fillRect(18, -31, 20, 7);
      ctx.fillRect(-38, 24, 20, 7);
      ctx.fillRect(18, 24, 20, 7);

      // Pickup chassis + rear cargo bed
      ctx.fillStyle = '#271414';
      ctx.fillRect(-48, -25, 96, 50);
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(-48, -25, 96, 50);

      // Cargo bed ribbed floor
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

      // Armored Cab & Windshield
      ctx.fillStyle = '#3f1d1d';
      ctx.fillRect(-8, -21, 30, 42);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(14, -18, 9, 36);

      // Heavy spiked steel bullbar bumper
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(46, -24, 7, 48);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(52, -20, 5, 6);
      ctx.fillRect(52, -3, 5, 6);
      ctx.fillRect(52, 14, 5, 6);

      // Blazing twin headlights
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(43, -21, 5, 9);
      ctx.fillRect(43, 12, 5, 9);

      // Roof red/amber warning strobe
      ctx.fillStyle = pulse > 0.5 ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(4, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (boss.kind === 'gigante') {
      // Menacing wide predator vision cone so players clearly perceive El Gigante's sightline
      ctx.save();
      ctx.rotate(boss.facing);
      ctx.fillStyle = 'rgba(220,38,38,0.12)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 520, -GIGANTE_VISION_HALF_ANGLE, GIGANTE_VISION_HALF_ANGLE);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(239,68,68,0.28)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 520, -GIGANTE_VISION_HALF_ANGLE, GIGANTE_VISION_HALF_ANGLE);
      ctx.stroke();
      ctx.restore();

      // Earth-shaking seismic aura ring
      ctx.strokeStyle = `rgba(239,68,68,${0.4 + pulse * 0.45})`;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 14 + pulse * 8, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.beginPath();
      ctx.ellipse(4, 9, boss.radius * 1.25, boss.radius * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(boss.facing);
      const sway = Math.sin(boss.walkCycle) * 4.5;
      // Colossal armored shoulders
      ctx.fillStyle = '#1f1515';
      ctx.beginPath();
      ctx.ellipse(-2, sway * 0.4, boss.radius * 0.92, boss.radius * 1.28, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7f1d1d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      // Massive sledgehammer / iron rebar
      ctx.fillStyle = '#52525b';
      ctx.fillRect(10, 14, 34, 8);
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(34, 8, 12, 20);
      // Iron skull mask
      ctx.fillStyle = '#d6d3d1';
      ctx.beginPath();
      ctx.arc(6, 0, boss.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(10, -7, 5, 4);
      ctx.fillRect(10, 3, 5, 4);
    } else {
      // EL CHAMÁN: floating cursed ritual aura
      ctx.strokeStyle = `rgba(168,85,247,${0.5 + pulse * 0.45})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 14 + pulse * 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(88,28,135,0.34)';
      ctx.beginPath();
      ctx.arc(0, 0, boss.radius + 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(boss.facing);
      ctx.fillStyle = '#2e1065';
      ctx.beginPath();
      ctx.ellipse(-1, 0, boss.radius * 0.95, boss.radius * 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      // Glowing curse staff
      ctx.fillStyle = '#78350f';
      ctx.fillRect(6, 10, 26, 4);
      ctx.fillStyle = '#c084fc';
      ctx.beginPath();
      ctx.arc(33, 12, 6 + pulse * 2, 0, Math.PI * 2);
      ctx.fill();
      // Bone ritual skull mask + antlers
      ctx.fillStyle = '#f5f0e6';
      ctx.beginPath();
      ctx.arc(4, 0, boss.radius * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(7, -5, 4, 3);
      ctx.fillRect(7, 2, 4, 3);
    }
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(boss.name.toUpperCase(), boss.x, boss.y - boss.radius - 16);

    if (this.player.enemyBlindTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(254,249,195,0.88)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 10, this.realTime * 4, this.realTime * 4 + Math.PI * 1.6);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CEGADO', boss.x, boss.y - boss.radius - 30);
      ctx.restore();
    }
  }

  private drawKiller(ctx: CanvasRenderingContext2D, k: Killer): void {
    // Moribundo (run over once by a stolen car — writhing on ground, run over again to finish!)
    if (k.state === 'downed' && k.downedByCar) {
      const pulse = 0.5 + 0.5 * Math.sin(this.realTime * 8);
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.fillStyle = 'rgba(153,27,27,0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, k.radius + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(250,204,21,${0.5 + pulse * 0.45})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, k.radius + 6 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.rotate(k.facing);
      ctx.fillStyle = '#374151';
      ctx.beginPath();
      ctx.ellipse(0, 0, k.radius * 1.15, k.radius * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eab308';
      ctx.fillRect(-4, -k.radius * 0.5, 5, k.radius);
      ctx.restore();

      const moriBadge = this.entitySprites?.badges.moribundo;
      if (moriBadge) {
        ctx.drawImage(moriBadge, k.x - 36, k.y - k.radius - 20, 72, 16);
      } else {
        ctx.fillStyle = '#fef08a';
        ctx.font = '700 10px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('MORIBUNDO', k.x, k.y - k.radius - 10);
      }
      return;
    }

    const bodySprite =
      k.state !== 'telegraph'
        ? this.entitySprites?.killerBodies.get(`${k.archetype}:${k.hitFlash > 0 ? 1 : 0}`)
        : undefined;
    if (bodySprite) {
      ctx.save();
      ctx.translate(k.x, k.y);

      if (k.state === 'attack') {
        ctx.strokeStyle = `rgba(239,68,68,${0.48 + k.windupProgress * 0.52})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, k.radius + 7 + k.windupProgress * 6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (k.state === 'stunned') {
        ctx.strokeStyle = 'rgba(250,204,21,0.85)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, k.radius + 7, 0, Math.PI * 2);
        ctx.stroke();
      } else if (k.state === 'chase' || k.state === 'flank') {
        ctx.strokeStyle = k.category === 'cultist' ? 'rgba(192,132,252,0.45)' : 'rgba(220,38,38,0.36)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, k.radius + 5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(0,0,0,0.56)';
      ctx.beginPath();
      ctx.ellipse(2, 5, k.radius * 1.15, k.radius * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(k.facing);
      const sway = Math.sin(k.walkCycle) * 1.4;
      const half = SPRITE_SIZES.killerLogical * 0.5;
      ctx.drawImage(bodySprite, -half, -half + sway, SPRITE_SIZES.killerLogical, SPRITE_SIZES.killerLogical);
      ctx.restore();

      if (k.hp < k.maxHp) {
        const bw = 32;
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillRect(k.x - bw * 0.5, k.y - k.radius - 12, bw, 4);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(k.x - bw * 0.5, k.y - k.radius - 12, bw * (k.hp / k.maxHp), 4);
      }

      const badges = this.entitySprites?.badges;
      if (this.player.enemyBlindTimer > 0 && k.state !== 'downed') {
        ctx.save();
        ctx.strokeStyle = 'rgba(254,249,195,0.82)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(k.x, k.y, k.radius + 7, this.realTime * 5, this.realTime * 5 + Math.PI * 1.5);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        if (badges) ctx.drawImage(badges.blinded, k.x - 28, k.y - k.radius - 25, 56, 16);
      } else if (k.state === 'chase' || k.state === 'flank') {
        if (badges) {
          ctx.drawImage(
            k.category === 'cultist' ? badges.alertPurple : badges.alertRed,
            k.x - 10,
            k.y - k.radius - 27,
            20,
            20
          );
        }
      } else if (k.state === 'sabotage') {
        if (badges) ctx.drawImage(badges.sabotage, k.x - 10, k.y - k.radius - 26, 20, 20);
      }
      return;
    }

    ctx.save();
    ctx.translate(k.x, k.y);

    if (k.state === 'telegraph' || k.state === 'attack') {
      ctx.strokeStyle = `rgba(239,68,68,${0.48 + k.windupProgress * 0.52})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, k.radius + 7 + k.windupProgress * 6, 0, Math.PI * 2);
      ctx.stroke();
    } else if (k.state === 'stunned') {
      ctx.strokeStyle = 'rgba(250,204,21,0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, k.radius + 7, 0, Math.PI * 2);
      ctx.stroke();
    } else if (k.state === 'chase' || k.state === 'flank') {
      ctx.strokeStyle = k.category === 'cultist' ? 'rgba(192,132,252,0.45)' : 'rgba(220,38,38,0.36)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, k.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0,0,0,0.56)';
    ctx.beginPath();
    ctx.ellipse(2, 5, k.radius * 1.15, k.radius * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(k.facing);
    const sway = Math.sin(k.walkCycle) * 2.8;

    // Wild Animals (Selva: Jaguar & Lobo Salvaje!)
    if (k.category === 'animal') {
      const isJaguar = k.archetype === 'jaguar';
      ctx.fillStyle = k.hitFlash > 0 ? '#fca5a5' : isJaguar ? '#92400e' : '#475569';
      // Quadruped elongated predator body + tail
      ctx.beginPath();
      ctx.ellipse(-2, sway * 0.25, k.radius * 1.25, k.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = isJaguar ? '#1c1917' : '#1e293b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-k.radius * 1.2, 0);
      ctx.lineTo(-k.radius * 1.85, sway * 0.9);
      ctx.stroke();
      if (isJaguar) {
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(-6, -5, 3, 3);
        ctx.fillRect(0, 2, 3, 3);
        ctx.fillRect(-10, 1, 3, 3);
      }
      // Predator snout & gleaming yellow eyes
      ctx.fillStyle = isJaguar ? '#b45309' : '#64748b';
      ctx.beginPath();
      ctx.arc(k.radius * 0.72, 0, k.radius * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#facc15';
      ctx.fillRect(k.radius * 0.85, -4, 3, 2.2);
      ctx.fillRect(k.radius * 0.85, 1.8, 3, 2.2);
      ctx.restore();
    } else if (k.category === 'cultist') {
      // Selva Cultist Spellcaster (hooded robe + glowing arcane staff!)
      const robeColor =
        k.archetype === 'sectario_fuego'
          ? '#431407'
          : k.archetype === 'sectario_sombra'
          ? '#2e1065'
          : '#052e16';
      const orbColor =
        k.archetype === 'sectario_fuego'
          ? '#f97316'
          : k.archetype === 'sectario_sombra'
          ? '#c084fc'
          : '#22c55e';
      ctx.fillStyle = k.hitFlash > 0 ? '#fca5a5' : robeColor;
      ctx.beginPath();
      ctx.ellipse(-1, sway * 0.3, k.radius * 0.94, k.radius * 1.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = orbColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Arcane staff & glowing orb
      ctx.fillStyle = '#5c3c20';
      ctx.fillRect(6, 7, 20, 3.2);
      ctx.fillStyle = orbColor;
      ctx.beginPath();
      ctx.arc(27, 8.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      // Hooded face & glowing eyes
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.arc(3, 0, k.radius * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = orbColor;
      ctx.fillRect(5, -4, 3, 2.4);
      ctx.fillRect(5, 1.6, 3, 2.4);
      ctx.restore();
    } else if (k.category === 'worker') {
      // La Factoría Hostile Industrial Workers (overalls, high-vis safety vest, hard hat, wrench/crowbar)
      const isForeman = k.archetype === 'capataz';
      const isGuard = k.archetype === 'guardia_planta';
      const suitColor = isGuard ? '#1e293b' : isForeman ? '#374151' : '#1f2937';
      const hatColor = isForeman ? '#f97316' : isGuard ? '#38bdf8' : '#facc15';

      ctx.fillStyle = k.hitFlash > 0 ? '#fca5a5' : suitColor;
      ctx.beginPath();
      ctx.ellipse(-1, sway * 0.32, k.radius * 0.92, k.radius * 1.18, 0, 0, Math.PI * 2);
      ctx.fill();
      // High-visibility safety vest stripes
      ctx.fillStyle = isGuard ? '#0284c7' : '#eab308';
      ctx.fillRect(-5, -k.radius * 0.85, 6, k.radius * 1.7);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fillRect(-3, -k.radius * 0.82, 2, k.radius * 1.64);

      // Heavy wrench / steel pipe weapon
      const weaponPull = k.state === 'telegraph' ? -k.windupProgress * 0.92 : 0;
      ctx.save();
      ctx.rotate(weaponPull);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(7, 7, 21, 4.2);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(25, 5, 5, 8);
      ctx.restore();

      // Safety Hard Hat + Headlamp
      ctx.fillStyle = hatColor;
      ctx.beginPath();
      ctx.arc(3, 0, k.radius * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(k.radius * 0.56, -2.5, 4, 5);
      ctx.restore();
    } else {
      // Vecindario Masked Purge Killers
      const coatColors: Partial<Record<Killer['archetype'], string>> = {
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

      ctx.fillStyle = k.hitFlash > 0 ? '#fca5a5' : coatColors[k.archetype] ?? '#1e1b24';
      ctx.beginPath();
      ctx.ellipse(-1, sway * 0.35, k.radius * 0.92, k.radius * 1.18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.stroke();

      const weaponPull = k.state === 'telegraph' ? -k.windupProgress * 0.92 : 0;
      ctx.save();
      ctx.rotate(weaponPull);
      if (k.archetype === 'carnicero' || k.archetype === 'medico') {
        ctx.fillStyle = '#9ca3af';
        ctx.fillRect(8, 7, 22, 6);
        ctx.fillStyle = '#b91c1c';
        ctx.fillRect(20, 7, 10, 6);
      } else if (k.archetype === 'verdugo' || k.archetype === 'cazador') {
        ctx.fillStyle = '#7f1d1d';
        ctx.fillRect(7, 7, 24, 4.5);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(25, 4, 5, 11);
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(8, 6, 18, 3.2);
      }
      ctx.restore();

      const maskColors: Partial<Record<Killer['archetype'], string>> = {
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
      ctx.fillStyle = maskColors[k.archetype] ?? '#f5f0e6';
      ctx.beginPath();
      ctx.arc(3, 0, k.radius * 0.56, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = k.archetype === 'vigia' || k.archetype === 'cazador' ? '#ef4444' : '#09090b';
      ctx.fillRect(5, -4, 3, 2.5);
      ctx.fillRect(5, 1.5, 3, 2.5);

      if (k.archetype === 'sonriente' || k.archetype === 'payaso') {
        ctx.strokeStyle = '#b91c1c';
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(6, 0, 4.5, -0.8, 0.8);
        ctx.stroke();
      } else if (k.archetype === 'verdugo' || k.archetype === 'acechador') {
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(8, -3);
        ctx.lineTo(8, 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (k.hp < k.maxHp) {
      const bw = 32;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(k.x - bw * 0.5, k.y - k.radius - 12, bw, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(k.x - bw * 0.5, k.y - k.radius - 12, bw * (k.hp / k.maxHp), 4);
    }

    if (this.player.enemyBlindTimer > 0 && k.state !== 'downed') {
      ctx.save();
      ctx.strokeStyle = 'rgba(254,249,195,0.82)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(k.x, k.y, k.radius + 7, this.realTime * 5, this.realTime * 5 + Math.PI * 1.5);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#fef08a';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CEGADO', k.x, k.y - k.radius - 15);
      ctx.restore();
    } else if (k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph') {
      ctx.fillStyle = k.category === 'cultist' ? '#c084fc' : '#ef4444';
      ctx.font = '700 13px "Oswald", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', k.x, k.y - k.radius - 15);
    } else if (k.state === 'sabotage') {
      ctx.fillStyle = '#fbbf24';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡', k.x, k.y - k.radius - 15);
    }
  }

  private renderLightingLayer(
    camLeft: number,
    camTop: number,
    baseDarkness: number,
    sectorPower: Record<SectorId, boolean>,
    activeFloor: FloorLevel
  ): void {
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const worldW = this.viewW / this.cameraZoom;
    const worldH = this.viewH / this.cameraZoom;
    const scaleX = lw / worldW;
    const scaleY = lh / worldH;
    const lctx = this.lightCtx;
    const isNightmare = this.difficulty === 'pesadilla';

    // Power-Up: Full-Map Illumination OR Light Surge Chaos Event OR La Factoría's active Artificial Power Plant!
    // PESADILLA: 100% pitch black — no Bengala, no Power Plant, no street lamps, no ambient lift!
    const activeChaosId = this.chaosDirector?.activeEvent?.id ?? null;
    const fullMapLit = !isNightmare && (this.player.mapLightTime > 0 || activeChaosId === 'light_surge');
    const isFactoria = this.mapId === 'factoria';
    const playerSector = getSectorAt(this.player.x, this.player.y);
    const inBlackout = isNightmare ? true : isFactoria ? !this.factoryPowerOn : !sectorPower[playerSector];
    const fogAdd =
      (this.matchTwist?.fogBonus ?? 0) * 0.35 + (activeChaosId === 'fog_bank' ? 0.14 : 0);

    const destelloLightLift = isNightmare
      ? Math.max(this.destelloFlash * 0.5, 0)
      : Math.max(this.destelloFlash * 0.72, this.player.enemyBlindTimer > 0 ? 0.14 : 0);
    const effectiveDarkness = isNightmare
      ? clamp(1.0 - destelloLightLift, 0.5, 1.0)
      : fullMapLit
        ? 0.14
        : isFactoria && this.factoryPowerOn
          ? clamp(0.18 + fogAdd - destelloLightLift, 0.08, 0.45)
          : this.cctvOpen
            ? 0.5
            : clamp(
                (inBlackout ? Math.max(baseDarkness + 0.14, 0.93) : baseDarkness + fogAdd) -
                  this.lightningFlash * 0.35 -
                  destelloLightLift,
                0.12,
                0.96
              );

    // Fast path: when the whole map is brightly lit (Bengala or La Factoría with power ON & flashlight off),
    // skip the offscreen destination-out render-target pass completely!
    const specForFast = this.getSpectatedRemotePlayer();
    const flashOnForFast = specForFast
      ? specForFast.flashlightOn && !specForFast.hiding && !specForFast.inVent
      : this.player.flashlightOn && this.player.battery > 0.2 && !this.player.hidingSpotId && !this.player.inVent;
    if (!isNightmare && !this.cctvOpen && (fullMapLit || (isFactoria && this.factoryPowerOn && !flashOnForFast))) {
      this.ctx.fillStyle = `rgba(20,28,38,${effectiveDarkness * 0.72})`;
      this.ctx.fillRect(0, 0, this.viewW, this.viewH);
      return;
    }

    // On mobile, re-rasterize the offscreen lightCanvas at 30Hz (every 2nd frame) while blitting at 60fps
    this.lightFrameSkip++;
    if (this.isMobileDevice && (this.lightFrameSkip & 1) === 0 && this.player.muzzleFlashTimer <= 0) {
      this.ctx.drawImage(this.lightCanvas, 0, 0, this.viewW, this.viewH);
      return;
    }

    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = isNightmare
      ? `rgba(0,0,0,${effectiveDarkness})`
      : fullMapLit || (isFactoria && this.factoryPowerOn)
        ? `rgba(20,28,38,${effectiveDarkness})`
        : isFactoria && !this.factoryPowerOn
          ? `rgba(18,4,6,${effectiveDarkness})`
          : `rgba(3,4,8,${effectiveDarkness})`;
    lctx.fillRect(0, 0, lw, lh);

    lctx.globalCompositeOperation = 'destination-out';

    const punchGlow = (wx: number, wy: number, radius: number, strength = 1) => {
      const sx = (wx - camLeft) * scaleX;
      const sy = (wy - camTop) * scaleY;
      const sr = radius * scaleX;
      if (sx + sr < 0 || sx - sr > lw || sy + sr < 0 || sy - sr > lh) return;
      lctx.globalAlpha = clamp(strength, 0.1, 1);
      lctx.drawImage(this.maskGlowSprite, sx - sr, sy - sr, sr * 2, sr * 2);
      lctx.globalAlpha = 1;
    };

    if (!this.cctvOpen && this.mode !== 'title') {
      const spec = this.getSpectatedRemotePlayer();
      const viewX = spec ? spec.x : this.player.x;
      const viewY = spec ? spec.y : this.player.y;
      const viewFacing = spec ? spec.facing : this.player.facing;
      const viewHiding = spec ? spec.hiding : Boolean(this.player.hidingSpotId);
      const viewFlashOn = spec
        ? spec.flashlightOn && !spec.hiding
        : this.player.flashlightOn && this.player.battery > 0.2 && !this.player.hidingSpotId;
      const haloRadius = isNightmare
        ? (viewHiding ? 28 : 38)
        : viewHiding
          ? 58
          : inBlackout
            ? 48
            : 92;
      punchGlow(viewX, viewY, haloRadius, isNightmare ? 0.45 : inBlackout ? 0.65 : 0.85);

      if (!spec && this.player.muzzleFlashTimer > 0) {
        punchGlow(this.player.x, this.player.y, 260, 0.98);
      }

      // Remote coop teammates' halos, flashlights & muzzle flashes
      if (this.coopActive && this.remotePlayers.size > 0) {
        for (const rp of this.remotePlayers.values()) {
          if (!rp.alive || rp.hiding || rp.floor !== activeFloor || (spec && rp.id === spec.id)) continue;
          if (rp.inVent) {
            punchGlow(rp.x, rp.y, 52, 0.55);
            continue;
          }
          punchGlow(rp.x, rp.y, 84, 0.78);
          if (rp.muzzleFlash) {
            punchGlow(rp.x, rp.y, 240, 0.95);
          }
          if (rp.flashlightOn) {
            punchGlow(
              rp.x + Math.cos(rp.facing) * 145,
              rp.y + Math.sin(rp.facing) * 145,
              155,
              0.72
            );
          }
        }
      }

      if (viewFlashOn) {
        const rays = this.qualityLevel >= 2 ? 10 : this.isMobileDevice ? 14 : 24;
        const halfCone = 0.44;
        const maxDist = !spec && this.player.battery < 15 ? 260 : 420;
        const px = (viewX - camLeft) * scaleX;
        const py = (viewY - camTop) * scaleY;

        // Uses SpatialWallIndex directly inside castLightRay (zero per-frame array allocations!)
        lctx.beginPath();
        lctx.moveTo(px, py);
        for (let i = 0; i <= rays; i++) {
          const ang = viewFacing - halfCone + (i / rays) * (halfCone * 2);
          const hit = castLightRay(
            viewX,
            viewY,
            ang,
            maxDist,
            this.map.walls,
            this.map.doorways,
            activeFloor
          );
          lctx.lineTo((hit.x - camLeft) * scaleX, (hit.y - camTop) * scaleY);
        }
        lctx.closePath();
        lctx.fillStyle = 'rgba(0,0,0,0.94)';
        lctx.fill();
      }
    }

    if (!isNightmare) {
      if (activeFloor === 0) {
        for (const lamp of this.map.streetLamps) {
          if (lamp.broken || (!sectorPower[lamp.sector] && !fullMapLit)) continue;
          const flick = 0.92 + 0.08 * Math.sin(this.realTime * 7 + lamp.flickerPhase);
          punchGlow(lamp.x, lamp.y, lamp.radius * flick, 0.88);
        }
        for (const barrel of this.map.burningBarrels) {
          const flick = 0.9 + 0.1 * Math.sin(this.realTime * 10 + barrel.phase);
          punchGlow(barrel.x, barrel.y, barrel.radius * flick, 0.95);
        }
        for (const term of this.map.cameraTerminals) {
          if (sectorPower[term.sector]) punchGlow(term.x, term.y, 115, 0.72);
        }
      } else {
        for (const st of this.map.stairs) {
          const sx = st.x + st.w * 0.5;
          const sy = st.y + st.h * 0.5;
          if (sectorPower[getSectorAt(sx, sy)] || fullMapLit) {
            punchGlow(sx, sy, 125, 0.68);
          }
        }
      }

      for (const pz of this.map.puzzles) {
        if (pz.floor === activeFloor) {
          punchGlow(pz.x, pz.y, pz.solved ? 82 : 108, pz.solved ? 0.65 : 0.78);
        }
      }
    }

    // Glow around active spells and Shaman aura
    for (const sp of this.spells) {
      if (sp.active && sp.floor === activeFloor) {
        punchGlow(sp.x, sp.y, 75, 0.72);
      }
    }
    if (this.superBoss.active && this.superBoss.floor === activeFloor && this.superBoss.kind === 'chaman') {
      punchGlow(this.superBoss.x, this.superBoss.y, 130, 0.75);
    }
    if (this.superBoss.active && this.superBoss.floor === activeFloor && this.superBoss.kind === 'gigante') {
      punchGlow(this.superBoss.x, this.superBoss.y, 130, 0.52);
    }
    if (this.superBoss.active && this.superBoss.floor === activeFloor && this.superBoss.kind === 'camioneta') {
      punchGlow(this.superBoss.x, this.superBoss.y, 135, 0.85);
      punchGlow(
        this.superBoss.x + Math.cos(this.superBoss.facing) * 195,
        this.superBoss.y + Math.sin(this.superBoss.facing) * 195,
        245,
        0.92
      );
    }
    if (this.player.drivingCarId && activeFloor === 0) {
      const car = this.map.cars.find((c) => c.id === this.player.drivingCarId);
      if (car && !car.broken) {
        punchGlow(car.x, car.y, 130, 0.88);
        punchGlow(
          car.x + Math.cos(car.angle) * 185,
          car.y + Math.sin(car.angle) * 185,
          230,
          0.92
        );
      }
    }

    if (this.cctvOpen) {
      const cam = this.map.cameras[this.cctvIndex];
      if (cam && sectorPower[cam.sector]) {
        punchGlow(cam.x + cam.manualPanX, cam.y + cam.manualPanY, cam.viewRadius, 0.96);
      }
    }

    this.ctx.drawImage(this.lightCanvas, 0, 0, this.viewW, this.viewH);

    // Warm sodium & fire reflection pools
    if (!isNightmare && !this.cctvOpen && activeFloor === 0 && !this.isMobileDevice) {
      for (const lamp of this.map.streetLamps) {
        if (lamp.broken || (!sectorPower[lamp.sector] && !fullMapLit)) continue;
        const sx = (lamp.x - camLeft) * this.cameraZoom;
        const sy = (lamp.y - camTop) * this.cameraZoom;
        const r = lamp.radius * 0.78 * this.cameraZoom;
        if (sx + r < 0 || sx - r > this.viewW || sy + r < 0 || sy - r > this.viewH) continue;
        this.ctx.drawImage(this.sodiumGlowSprite, sx - r, sy - r, r * 2, r * 2);
      }
      for (const barrel of this.map.burningBarrels) {
        const sx = (barrel.x - camLeft) * this.cameraZoom;
        const sy = (barrel.y - camTop) * this.cameraZoom;
        const r = barrel.radius * 0.74 * this.cameraZoom;
        if (sx + r < 0 || sx - r > this.viewW || sy + r < 0 || sy - r > this.viewH) continue;
        this.ctx.drawImage(this.fireGlowSprite, sx - r, sy - r, r * 2, r * 2);
      }
    }

    if (!this.cctvOpen && this.player.muzzleFlashTimer > 0) {
      const sx = (this.player.x - camLeft) * this.cameraZoom;
      const sy = (this.player.y - camTop) * this.cameraZoom;
      const r = 115 * this.cameraZoom;
      this.ctx.drawImage(this.muzzleGlowSprite, sx - r, sy - r, r * 2, r * 2);
    }
  }

  private renderRain(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.strokeStyle = 'rgba(180,204,232,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const count = this.isMobileDevice ? 12 : 52;
    const t = this.realTime;
    for (let i = 0; i < count; i++) {
      const rx = ((i * 197 + t * 185) % (w + 80)) - 40;
      const ry = ((i * 131 + t * 520) % (h + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 16);
    }
    ctx.stroke();

    if (this.isMobileDevice) return;

    // Subtle puddle splash rings
    ctx.strokeStyle = 'rgba(190,215,240,0.1)';
    for (let i = 0; i < 8; i++) {
      const phase = (t * 2.2 + i * 0.37) % 1;
      const sx = ((i * 293 + Math.floor(t * 2.2 + i * 0.37) * 97) % w);
      const sy = ((i * 181 + Math.floor(t * 2.2 + i * 0.37) * 61) % h);
      ctx.beginPath();
      ctx.arc(sx, sy, 2 + phase * 8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private renderScreenAtmosphere(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    tint: [number, number, number]
  ): void {
    if (!this.isMobileDevice) {
      ctx.fillStyle =
        this.mapId === 'selva'
          ? `rgba(${Math.max(4, tint[0] - 4)},${Math.min(45, tint[1] + 14)},${tint[2]},0.16)`
          : `rgba(${tint[0]},${tint[1]},${tint[2]},0.13)`;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(this.vignetteCanvas, 0, 0, w, h);
    }

    if (this.player.hp < 50 || this.player.hitFlash > 0 || this.player.weakenedTimer > 0) {
      const dmgAlpha = Math.max(
        this.player.hitFlash * 0.55,
        this.player.weakenedTimer > 0 ? 0.34 + 0.14 * Math.sin(this.realTime * 8) : 0,
        clamp((50 - this.player.hp) / 50, 0, 1) * (0.2 + 0.1 * Math.sin(this.realTime * 6))
      );
      ctx.strokeStyle = `rgba(185,28,28,${dmgAlpha})`;
      ctx.lineWidth = Math.max(24, Math.min(w, h) * 0.055);
      ctx.strokeRect(0, 0, w, h);
    }

    // Eerie violet curse overlay when cursed by El Chamán or Sectario Ritual!
    if (this.player.cursedTimer > 0) {
      const curseAlpha = 0.18 + 0.1 * Math.sin(this.realTime * 5.5);
      ctx.fillStyle = `rgba(88,28,135,${curseAlpha})`;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = `rgba(168,85,247,${curseAlpha * 1.9})`;
      ctx.lineWidth = Math.max(22, Math.min(w, h) * 0.045);
      ctx.strokeRect(0, 0, w, h);
    }

    // Destello sky-launched flare visual streak + blinding white sky burst!
    if (this.destelloSkyFlareTimer > 0) {
      const prog = 1 - this.destelloSkyFlareTimer / 1.65;
      const sx = clamp(this.destelloFlareOrigin.x - (this.camX - w * 0.5), w * 0.15, w * 0.85);
      const startY = clamp(this.destelloFlareOrigin.y - (this.camY - h * 0.5), h * 0.2, h * 0.85);
      const flareY = lerp(startY, h * 0.06, Math.min(1, prog * 2.2));
      ctx.save();
      if (prog < 0.55) {
        const grad = ctx.createLinearGradient(sx, startY, sx, flareY);
        grad.addColorStop(0, 'rgba(254,249,195,0)');
        grad.addColorStop(1, 'rgba(255,255,255,0.92)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, startY);
        ctx.lineTo(sx, flareY);
        ctx.stroke();
      }
      const burstAlpha = Math.max(0, 1 - prog);
      const burstRadius = 24 + prog * Math.max(w, h) * 0.45;
      const rg = ctx.createRadialGradient(sx, flareY, 2, sx, flareY, burstRadius);
      rg.addColorStop(0, `rgba(255,255,255,${0.95 * burstAlpha})`);
      rg.addColorStop(0.35, `rgba(254,240,138,${0.55 * burstAlpha})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    if (this.destelloFlash > 0) {
      ctx.fillStyle = `rgba(255,254,240,${this.destelloFlash * 0.58})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private renderCctvOverlay(ctx: CanvasRenderingContext2D, w: number, h: number): void {
    ctx.fillStyle = this.mapId === 'selva' ? 'rgba(18,36,22,0.28)' : 'rgba(16,42,24,0.22)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 2);

    // Selva weak-signal interference static bars!
    if (this.mapId === 'selva') {
      const noiseFactor = clamp((75 - this.cctvSignalQuality) / 55, 0.2, 1);
      const barCount = Math.floor(28 * noiseFactor);
      for (let i = 0; i < barCount; i++) {
        const y = Math.floor((i * 89 + this.realTime * 340) % h);
        const bw = 40 + ((i * 71) % 320);
        const bx = Math.floor((i * 193 + this.realTime * 510) % w);
        ctx.fillStyle =
          i % 3 === 0
            ? `rgba(220,240,225,${0.12 * noiseFactor})`
            : `rgba(120,200,140,${0.09 * noiseFactor})`;
        ctx.fillRect(bx, y, bw, 3);
      }
      if (this.cctvSignalQuality < 34) {
        ctx.fillStyle = 'rgba(8,14,10,0.45)';
        ctx.fillRect(0, 0, w, h);
      }
    }

    ctx.drawImage(this.vignetteCanvas, 0, 0, w, h);
  }

  private renderWorldPrompt(ctx: CanvasRenderingContext2D, camLeft: number, camTop: number): void {
    const pr = this.activePrompt;
    if (!pr) return;
    const sx = clamp((pr.worldX - camLeft) * this.cameraZoom, 120, this.viewW - 120);
    const sy = clamp((pr.worldY - camTop) * this.cameraZoom - 18, 84, this.viewH - 120);

    const keyLabel = formatBindingLabel(this.globalConfig.keybinds.interact);
    ctx.save();
    ctx.font = '700 9px "JetBrains Mono", monospace';
    const keyW = Math.max(28, Math.ceil(ctx.measureText(keyLabel).width) + 14);
    ctx.font = '700 13px "Barlow Condensed", sans-serif';
    const labelW = ctx.measureText(pr.label.toUpperCase()).width;
    const totalW = keyW + 10 + labelW;
    const startX = sx - totalW * 0.5;

    // Drawn beveled physical keycap for configured interact binding (zero outer container box!)
    ctx.fillStyle = 'rgba(0,0,0,0.68)';
    ctx.fillRect(startX, sy - 9, keyW, 21);
    ctx.fillStyle = '#181c24';
    ctx.fillRect(startX, sy - 11, keyW, 19);
    ctx.strokeStyle = 'rgba(255,255,255,0.62)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(startX + 0.5, sy - 10.5, keyW - 1, 18);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(keyLabel, startX + keyW * 0.5, sy + 1.5);

    // Pure white shadowed video-game typography (no pill, no box, no slow shadowBlur!)
    ctx.textAlign = 'left';
    ctx.font = '700 14px "Barlow Condensed", sans-serif';
    const promptText = pr.label.toUpperCase();
    ctx.fillStyle = 'rgba(0,0,0,0.95)';
    ctx.fillText(promptText, startX + keyW + 11, sy + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(promptText, startX + keyW + 10, sy + 3);

    if (pr.sublabel) {
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.fillStyle = 'rgba(0,0,0,0.9)';
      ctx.fillText(pr.sublabel, startX + keyW + 11, sy + 17);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(pr.sublabel, startX + keyW + 10, sy + 16);
    }

    if (pr.progress !== undefined && pr.progress > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(startX, sy + 21, totalW, 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(startX, sy + 21, totalW * pr.progress, 2.5);
    }
    ctx.restore();
  }

  private renderObjectiveCompass(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    sectorPower: Record<SectorId, boolean>
  ): void {
    if (!this.cachedCompassClue || this.realTime - this.lastCompassUpdate >= 0.25) {
      const missions = this.buildMissions();
      this.cachedCompassClue = computeActiveObjectiveHint(missions, this.player, sectorPower, this.map);
      this.lastCompassUpdate = this.realTime;
    }
    const clue = this.cachedCompassClue;
    const dx = clue.targetX - this.player.x;
    const dy = clue.targetY - this.player.y;
    const worldDist = Math.hypot(dx, dy);
    if (worldDist < 95) return;

    const px = (this.player.x - camLeft) * this.cameraZoom;
    const py = (this.player.y - camTop) * this.cameraZoom;
    const ang = Math.atan2(dy, dx);
    const orbit = Math.max(44, 62 * this.cameraZoom);
    const ax = px + Math.cos(ang) * orbit;
    const ay = py + Math.sin(ang) * orbit;
    const pulse = 0.65 + 0.35 * Math.sin(this.realTime * 5);

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(ang);
    ctx.fillStyle = `rgba(255,255,255,${0.78 * pulse})`;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const lx = px + Math.cos(ang) * (orbit + 20);
    const ly = py + Math.sin(ang) * (orbit + 20);
    ctx.save();
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const floorTag = clue.floor !== this.player.floor ? ` ${clue.floor === 1 ? 'P2' : 'PB'}` : '';
    const distMeters = Math.max(1, Math.round(worldDist / 16));
    const compassLabel = `${distMeters}m${floorTag}`;
    ctx.fillStyle = 'rgba(0,0,0,0.95)';
    ctx.fillText(compassLabel, lx + 1, ly + 4);
    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.fillText(compassLabel, lx, ly + 3);
    ctx.restore();
  }
}
