import test from 'node:test';
import assert from 'node:assert/strict';
import {
  carveWallBreach,
  castLightRay,
  dist,
  hasLineOfSight,
  hasUnobstructedMeleePath,
  prebuildSpatialWallIndex,
  resolveActorPropCollision,
  resolveCircleRect,
  resolveEntityAgainstWorld,
  segmentHitsCircle,
  stepPhysicsProps,
} from './physics';
import {
  DEFAULT_KEYBINDS,
  DEFAULT_LOOT_CONFIG,
  LOOT_EDITOR_META,
  PLAYER_SKINS,
  filterPickupsByLootConfig,
  formatBindingLabel,
  getPlayerSkin,
  normalizeGlobalConfig,
  remapActionBinding,
} from './config';
import { createGamepadTracker, pollGamepadSnapshot } from './gamepad';
import { getMapIntroStory } from './lore';
import { CYCLE_DURATION_SECONDS, computeCycleState } from './cycle';
import { WORLD_H, WORLD_W, generateFactoryMap, generateJungleMap, generateNeighborhoodMap } from './mapGen';
import {
  INITIAL_KILLER_COUNT,
  MAX_KILLERS,
  RESPAWN_COOLDOWN_SEC,
  applyDamageToKiller,
  buildNavGrid,
  canKillerHitPlayer,
  canKillerSeeCompanion,
  canKillerSeePlayer,
  createInitialKillers,
  createSpawnerState,
  findNavPath,
  getMaxKillersForMap,
  getSabotageCooldownForDifficulty,
  notifyEnemiesOfPlayerHide,
  scheduleKillerRespawn,
  stepFactoryWorkerClues,
  stepKillerSpawner,
  triggerFinalMissionGlobalAlert,
  unblockNavGridAt,
  updateKillers,
} from './ai';
import {
  adjustFrequencyDial,
  createCircuitsPuzzle,
  createFrequencyPuzzle,
  createKeypadPuzzle,
  createSequencePuzzle,
  createWiresPuzzle,
  evaluateKeypadGuess,
  generateSecurityCode,
  getFrequencyCloseness,
  isCircuitsSolved,
  stepSequenceInput,
  toggleCircuitNode,
  tryConnectWire,
} from './puzzles';
import {
  CAMIONETA_WALL_RAM_HITS,
  CROSSBOW_MAG_SIZE,
  CROSSBOW_MAX_RESERVE,
  DESTELLO_BLIND_SEC,
  GIGANTE_VISION_RANGE,
  MATCH_TWISTS,
  MAX_AXE_USES,
  MAX_BAT_USES,
  MAX_CAM_PAN_X,
  MAX_FLASH_CHARGES,
  MAX_MACHETE_USES,
  MAX_TABLET_SURGES,
  PISTOL_MAG_SIZE,
  PISTOL_MAX_RESERVE,
  RIFLE_MAG_SIZE,
  RIFLE_MAX_RESERVE,
  SHOTGUN_MAG_SIZE,
  SHOTGUN_MAX_RESERVE,
  SUPER_BOSS_INTERVAL_SEC,
  SUPER_BOSS_WARN_SEC,
  applyCarHitToKiller,
  applyCarWallCrash,
  applyGiantHitToPlayer,
  applyShamanCurseToPlayer,
  applyTruckVsCarCollision,
  canGiantSeePlayer,
  canPlayerDamageKiller,
  canPlayerDriveCar,
  canReloadWeapon,
  canTriggerEscape,
  collectEscapePart,
  collectSupplyDrop,
  computeActiveObjectiveHint,
  computeGiantTremor,
  consumeMeleeDurability,
  createChaosDirectorState,
  createCompanions,
  createSuperBossState,
  createWallBreach,
  damageCompanion,
  enterCar,
  exitCar,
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
  triggerCompanionBetrayal,
  tryPickupTablet,
  updateCompanions,
  updateSuperBoss,
  updateWallBreaches,
  useInventoryItem,
} from './systems';
import { Doorway, FloorLevel, MissionStatus, PhysicsProp, Player, SupplyDrop, Wall, WorkerClue } from './types';

function makeTestPlayer(x: number, y: number, floor: FloorLevel = 0): Player {
  return {
    floor,
    x,
    y,
    vx: 0,
    vy: 0,
    radius: 13.5,
    facing: 0,
    hp: 100,
    maxHp: 100,
    stamina: 100,
    maxStamina: 100,
    exhausted: false,
    sprinting: false,
    flashlightOn: true,
    battery: 100,
    planks: 2,
    maxPlanks: 6,
    spareBatteries: 1,
    medkits: 1,
    mapLightCharges: 1,
    hasBat: false,
    batUses: 0,
    maxBatUses: MAX_BAT_USES,
    hasAxe: false,
    axeUses: 0,
    maxAxeUses: MAX_AXE_USES,
    hasMachete: false,
    macheteUses: 0,
    maxMacheteUses: MAX_MACHETE_USES,
    hasPistol: false,
    pistolMag: 0,
    pistolMagSize: PISTOL_MAG_SIZE,
    pistolReserve: 0,
    maxPistolReserve: PISTOL_MAX_RESERVE,
    ammo: 0,
    maxAmmo: PISTOL_MAX_RESERVE,
    hasShotgun: false,
    shotgunMag: 0,
    shotgunMagSize: SHOTGUN_MAG_SIZE,
    shotgunReserve: 0,
    maxShotgunReserve: SHOTGUN_MAX_RESERVE,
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
    requiredPartIds: [],
    stolenResources: 0,
    requiredResources: 0,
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
    visibility: 0.7,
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

test('physics: floor-aware circle-vs-rect collision resolves overlap cleanly and isolates floors', () => {
  const groundWall: Wall = {
    id: 'w1',
    floor: 0,
    x: 100,
    y: 100,
    w: 50,
    h: 100,
    kind: 'building',
    blocksLight: true,
  };
  const res = resolveCircleRect(92, 150, 14, groundWall);
  assert.equal(res.hit, true);
  assert.ok(res.dx < -5, 'circle should be pushed left out of wall');
  assert.equal(res.dy, 0);

  const entityGround = { x: 92, y: 150, vx: 120, vy: 0, radius: 14, floor: 0 as FloorLevel };
  assert.equal(resolveEntityAgainstWorld(entityGround, [groundWall], [], 1000, 1000), true);
  assert.ok(entityGround.x <= 86.01);
  assert.ok(entityGround.vx <= 0);

  const entityUpper = { x: 110, y: 150, vx: 0, vy: 0, radius: 14, floor: 1 as FloorLevel };
  assert.equal(resolveEntityAgainstWorld(entityUpper, [groundWall], [], 1000, 1000), false);
});

test('physics: pushable prop receives momentum impulse and decelerates via friction', () => {
  const prop: PhysicsProp = {
    id: 'p1',
    floor: 0,
    kind: 'crate',
    x: 225,
    y: 200,
    vx: 0,
    vy: 0,
    radius: 17,
    mass: 1.0,
    friction: 4.0,
    angle: 0,
    angularVel: 0,
    lastImpactSound: -10,
  };
  const actor = { x: 200, y: 200, vx: 180, vy: 0, radius: 14, floor: 0 as FloorLevel, mass: 1.55 };
  const impact = resolveActorPropCollision(actor, prop);
  assert.ok(impact > 100);
  assert.ok(prop.vx > 80);

  const initialVx = prop.vx;
  stepPhysicsProps([prop], [], [], 1000, 1000, 0.25, 1.0);
  assert.ok(prop.x > 225);
  assert.ok(prop.vx < initialVx);
});

test('physics: line-of-sight, raycast, and bullet segmentHitsCircle work accurately', () => {
  const wall: Wall = { id: 'w', floor: 0, x: 180, y: 50, w: 20, h: 200, kind: 'building', blocksLight: true };
  const openDoor: Doorway = {
    id: 'd1',
    shelterId: 's1',
    floor: 0,
    x: 180,
    y: 260,
    w: 20,
    h: 70,
    orientation: 'v',
    barricadeHp: 0,
    maxBarricadeHp: 100,
    barricadeLevel: 0,
    hitFlash: 0,
  };

  assert.equal(hasLineOfSight(100, 150, 260, 150, [wall], [openDoor], 0), false);
  assert.equal(hasLineOfSight(100, 150, 260, 150, [wall], [openDoor], 1), true);
  assert.equal(hasLineOfSight(100, 290, 260, 290, [wall], [openDoor], 0), true);

  openDoor.barricadeHp = 100;
  assert.equal(hasLineOfSight(100, 290, 260, 290, [wall], [openDoor], 0), false);
  const rayHit = castLightRay(100, 290, 0, 300, [wall], [openDoor], 0);
  assert.ok(Math.abs(rayHit.x - 180) < 1.5);

  assert.equal(segmentHitsCircle(0, 0, 100, 0, 50, 8, 15), true);
  assert.equal(segmentHitsCircle(0, 0, 100, 0, 50, 30, 15), false);
});

test('puzzles: Circuits, Keypad Mastermind feedback, and Radio Wires solve cleanly', () => {
  let s = 42;
  const rng = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const circ = createCircuitsPuzzle(rng);
  assert.equal(circ.nodes.length, 4);
  assert.equal(isCircuitsSolved(circ.nodes), false);
  const flipped = toggleCircuitNode([false, false, false, true], 1);
  assert.deepEqual(flipped, [true, true, true, true]);
  assert.equal(isCircuitsSolved(flipped), true);

  const code = generateSecurityCode(rng);
  assert.equal(code.length, 3);
  assert.equal(new Set(code.split('')).size, 3);
  const kp = createKeypadPuzzle('472');
  assert.equal(kp.secret, '472');
  const wrongEval = evaluateKeypadGuess('472', '429');
  assert.equal(wrongEval.solved, false);
  assert.deepEqual(wrongEval.feedback, ['exact', 'present', 'miss']);
  const rightEval = evaluateKeypadGuess('472', '472');
  assert.equal(rightEval.solved, true);
  assert.deepEqual(rightEval.feedback, ['exact', 'exact', 'exact']);

  let wState = createWiresPuzzle(rng);
  const leftFirst = wState.leftOrder[0];
  const wrongRight = wState.rightOrder.find((c) => c !== leftFirst)!;
  wState = { ...wState, selectedLeft: leftFirst };
  const bad = tryConnectWire(wState, wrongRight);
  assert.equal(bad.wrong, true);
  assert.equal(bad.solved, false);
  assert.equal(bad.next.mistakes, 1);

  wState = bad.next;
  let solved = false;
  for (const color of wState.leftOrder) {
    wState = { ...wState, selectedLeft: color };
    const step = tryConnectWire(wState, color);
    assert.equal(step.wrong, false);
    wState = step.next;
    solved = step.solved;
  }
  assert.equal(solved, true);
  assert.equal(wState.matched.length, 4);
});

test('mapGen Vecindario: 10000x7500 barrio has 22+ landmarks, Car escape with 5 scattered car parts, 12 cameras, 5 puzzles, and 12 initial masked killers', () => {
  const mapA = generateNeighborhoodMap(10001);
  assert.equal(mapA.mapId, 'vecindario');
  assert.equal(mapA.escapeKind, 'car');
  assert.equal(mapA.riverRect, null);
  assert.equal(mapA.width, WORLD_W);
  assert.equal(mapA.height, WORLD_H);
  assert.equal(mapA.width, 10000);
  assert.equal(mapA.height, 7500);
  assert.ok(mapA.shelters.length >= 22, 'Enlarged Vecindario must have 22+ enterable landmarks/houses');
  assert.equal(mapA.cameraTerminals.length, 2);
  assert.ok(mapA.stairs.length >= 6);
  assert.equal(mapA.breakers.length, 4);
  assert.equal(mapA.cameras.length, 12);
  assert.ok(mapA.chargingOutlets.length >= 10, 'rooms must have charging outlets for persistent tablet');
  assert.equal(mapA.puzzles.length, 5);
  assert.equal(mapA.escapeRoutes.length, 1, 'Strictly 1 Car escape route');
  assert.ok(mapA.escapeRoutes[0].name.toLowerCase().includes('auto'));
  const carParts = mapA.pickups.filter((p) => p.kind === 'escape_part');
  assert.equal(carParts.length, 5, 'Vecindario must scatter 5 car parts across the map');
  assert.equal(mapA.requiredPartIds.length, 5);
  assert.ok(mapA.pickups.some((p) => p.kind === 'axe'), 'Vecindario must include axe pickups');
  assert.ok(mapA.pickups.some((p) => p.kind === 'shotgun'), 'Vecindario must include shotgun pickups');
  assert.ok(mapA.pickups.some((p) => p.kind === 'shotgun_ammo'), 'Vecindario must include shotgun ammo');

  const ids = new Set(mapA.shelters.map((sh) => sh.id));
  assert.ok(ids.has('shelter_hospital'), 'Hospital San Judas must exist');
  assert.ok(ids.has('shelter_comisaria'), 'Comisaría Distrito 9 must exist');
  assert.ok(ids.has('shelter_escuela'), 'Escuela Pública must exist');
  assert.ok(ids.has('shelter_iglesia'), 'Iglesia Santa Clara must exist');

  const probe = { x: mapA.playerSpawn.x, y: mapA.playerSpawn.y, vx: 0, vy: 0, radius: 13.5, floor: 0 as FloorLevel };
  assert.equal(resolveEntityAgainstWorld(probe, mapA.walls, mapA.doorways, mapA.width, mapA.height), false);

  const killers = createInitialKillers(mapA, 'normal');
  assert.equal(killers.length, INITIAL_KILLER_COUNT);
  assert.equal(killers.length, 12);
  assert.ok(killers.every((k) => k.category === 'killer'), 'Vecindario spawns masked killers');
  for (const k of killers) {
    assert.ok(dist(k.x, k.y, mapA.playerSpawn.x, mapA.playerSpawn.y) >= 850, `${k.name} spawned too close`);
  }
});

test('mapGen Selva: 10000x7500 jungle has wooden houses, eastern River with Boat escape + 5 scattered boat parts, 12 cameras, 5 puzzles, and ONLY cultists & wild animals', () => {
  const selva = generateJungleMap(20202);
  assert.equal(selva.mapId, 'selva');
  assert.equal(selva.escapeKind, 'boat');
  assert.ok(selva.riverRect !== null, 'La Selva must connect with an eastern river');
  assert.equal(selva.width, 10000);
  assert.equal(selva.height, 7500);
  assert.ok(selva.shelters.length >= 22, 'Enlarged Selva must include 22+ structures');
  const woodHouses = selva.shelters.filter((s) => s.woodStyle === true);
  assert.ok(woodHouses.length >= 12, 'Selva must have 12+ wooden houses with wood plank floors');
  assert.ok(selva.walls.some((w) => w.kind === 'wood_wall'), 'Selva wooden houses must use timber walls');
  assert.equal(selva.escapeRoutes.length, 1, 'Strictly 1 Boat escape on the river');
  assert.ok(selva.escapeRoutes[0].name.toLowerCase().includes('bote'));
  const boatParts = selva.pickups.filter((p) => p.kind === 'escape_part');
  assert.equal(boatParts.length, 5, 'La Selva must scatter 5 boat parts across the jungle');
  assert.equal(selva.requiredPartIds.length, 5);
  assert.equal(selva.cameras.length, 12);
  assert.equal(selva.cameraTerminals.length, 2);
  assert.ok(selva.chargingOutlets.length >= 10);
  assert.equal(selva.puzzles.length, 5);
  assert.ok(selva.pickups.some((p) => p.kind === 'axe'), 'Selva must include axe pickups');
  assert.ok(selva.pickups.some((p) => p.kind === 'shotgun'), 'Selva must include shotgun pickups');

  const probe = { x: selva.playerSpawn.x, y: selva.playerSpawn.y, vx: 0, vy: 0, radius: 13.5, floor: 0 as FloorLevel };
  assert.equal(resolveEntityAgainstWorld(probe, selva.walls, selva.doorways, selva.width, selva.height), false);

  const enemies = createInitialKillers(selva, 'normal');
  assert.equal(enemies.length, INITIAL_KILLER_COUNT);
  const cityKillers = enemies.filter((e) => e.category === 'killer');
  const cultists = enemies.filter((e) => e.category === 'cultist');
  const animals = enemies.filter((e) => e.category === 'animal');
  assert.equal(cityKillers.length, 0, 'Selva must have ZERO city masked killers');
  assert.ok(cultists.length >= 4, 'Selva must include sectarios (cultists)');
  assert.ok(animals.length >= 3, 'Selva must include wild animals');

  // Verify a cultist fires a spell when chasing player within range
  const cultist = cultists[0];
  const navGrid = buildNavGrid(selva, 120);
  const player = makeTestPlayer(cultist.x + 220, cultist.y, 0);
  cultist.floor = 0;
  cultist.state = 'chase';
  cultist.facing = 0;
  cultist.spellCooldown = 0;
  let spellFired = false;
  updateKillers({
    map: selva,
    navGrid,
    player,
    killers: [cultist],
    noiseRipples: [],
    sectorPower: { NW: true, NE: true, SW: true, SE: true },
    speedMult: 1,
    visionMult: 1,
    difficulty: 'normal',
    dt: 0.05,
    onEmitNoise: () => {},
    onDoorSmash: () => {},
    onBreakerSabotage: () => {},
    onPlayerHit: () => {},
    onKillerAlert: () => {},
    onCastSpell: () => {
      spellFired = true;
    },
  });
  assert.equal(spellFired, true, 'Cultists in Selva must fire spells');
});

test('super-bosses: El Gigante (150s, tremor, 1st hit weakens, 2nd hit kills, hiding escapes) & El Chamán (curse)', () => {
  const barrio = generateNeighborhoodMap(30303);
  const giant = createSuperBossState('vecindario');
  assert.equal(giant.kind, 'gigante');
  assert.equal(giant.invincible, true);
  assert.equal(giant.nextSpawnIn, SUPER_BOSS_INTERVAL_SEC);
  assert.equal(SUPER_BOSS_INTERVAL_SEC, 150);

  const player = makeTestPlayer(barrio.playerSpawn.x, barrio.playerSpawn.y, 0);
  let warned = false;
  let spawned = false;
  let stomped = false;
  const noopCb = {
    onWarning: () => {
      warned = true;
    },
    onSpawn: () => {
      spawned = true;
    },
    onDespawn: () => {},
    onGiantStomp: () => {
      stomped = true;
    },
    onGiantHitPlayer: () => {},
    onShamanCastCurse: () => {},
  };

  // Advance to 10s before spawn -> triggers warning alert
  updateSuperBoss(giant, player, barrio, 'normal', SUPER_BOSS_INTERVAL_SEC - SUPER_BOSS_WARN_SEC + 1, noopCb);
  assert.equal(warned, true);
  assert.equal(giant.warningActive, true);
  assert.equal(giant.active, false);

  // Advance remaining seconds -> Giant spawns!
  updateSuperBoss(giant, player, barrio, 'normal', SUPER_BOSS_WARN_SEC, noopCb);
  assert.equal(spawned, true);
  assert.equal(giant.active, true);

  // Walking produces earth tremor
  assert.ok(computeGiantTremor(player.x + 200, player.y, player.x, player.y) > 0.4);
  giant.x = player.x + 240;
  giant.y = player.y;
  updateSuperBoss(giant, player, barrio, 'normal', 0.6, noopCb);
  assert.equal(stomped, true, 'Giant steps must shake ground');

  // Hiding UNSEEN protects player from Giant hits
  player.hidingSpotId = 'hide_closet';
  giant.sawPlayerHideSpotId = null;
  giant.recentlySawPlayerTimer = 0;
  giant.x = player.x + 10;
  giant.y = player.y;
  giant.attackCooldown = 0;
  let giantHitWhileHidden = false;
  updateSuperBoss(giant, player, barrio, 'normal', 0.1, {
    ...noopCb,
    onGiantHitPlayer: () => {
      giantHitWhileHidden = true;
    },
  });
  assert.equal(giantHitWhileHidden, false, 'Unseen hiding spot must protect from El Gigante');
  player.hidingSpotId = null;

  // 1st hit weakens, 2nd hit kills instantly
  const hit1 = applyGiantHitToPlayer(player);
  assert.equal(hit1.killed, false);
  assert.equal(hit1.hitNumber, 1);
  assert.ok(player.weakenedTimer >= 10);
  assert.ok(player.hp > 0 && player.hp <= 45);

  const hit2 = applyGiantHitToPlayer(player);
  assert.equal(hit2.killed, true);
  assert.equal(hit2.hitNumber, 2);
  assert.equal(player.hp, 0);

  // Selva spawns El Chamán who curses the player
  const chaman = createSuperBossState('selva');
  assert.equal(chaman.kind, 'chaman');
  const selvaPlayer = makeTestPlayer(1200, 1200, 0);
  const curse = applyShamanCurseToPlayer(selvaPlayer, 24);
  assert.equal(curse.killed, false);
  assert.ok(selvaPlayer.cursedTimer >= 14);
  assert.equal(selvaPlayer.hp, 76);
  assert.ok(selvaPlayer.stamina < 100);
});

test('tablet & movable CCTV: persistent tablet charges with power, burns out on 5th blackout surge, and cameras pan', () => {
  const map = generateNeighborhoodMap(40404);
  const player = makeTestPlayer(map.playerSpawn.x, map.playerSpawn.y, 0);
  player.hasTablet = true;
  player.tabletBattery = 30;

  const outlet = map.chargingOutlets[0];
  assert.equal(plugTabletAtOutlet(player, outlet), true);
  assert.equal(player.tabletChargingSector, outlet.sector);

  // Charges when sector has power
  const poweredMap = { NW: true, NE: true, SW: true, SE: true };
  tickTabletBattery(player, false, poweredMap, 2.0);
  assert.ok(player.tabletBattery > 40, 'Tablet should charge when sector electricity is ON');

  // Does NOT charge when sector loses power
  const batBeforeOff = player.tabletBattery;
  const unpoweredMap = { ...poweredMap, [outlet.sector]: false };
  tickTabletBattery(player, false, unpoweredMap, 3.0);
  assert.equal(player.tabletBattery, batBeforeOff, 'Tablet must not charge when sector electricity is OFF');

  // 4 blackouts while charging damage it progressively; 5th blackout permanently burns it out!
  for (let i = 1; i < MAX_TABLET_SURGES; i++) {
    const res = handleSectorBlackoutForTablet(player, outlet.sector);
    assert.equal(res.surged, true);
    assert.equal(res.brokenNow, false);
    assert.equal(res.surgeCount, i);
    assert.equal(player.tabletBroken, false);
  }
  const fifth = handleSectorBlackoutForTablet(player, outlet.sector);
  assert.equal(fifth.surged, true);
  assert.equal(fifth.brokenNow, true);
  assert.equal(fifth.surgeCount, 5);
  assert.equal(player.tabletBroken, true);
  assert.equal(player.tabletBattery, 0);

  // Movable camera panning clamps to bounds and adjusts lens angle
  const cam = map.cameras[0];
  panCameraNode(cam, 150, -100);
  assert.equal(cam.manualPanX, 150);
  assert.equal(cam.manualPanY, -100);
  assert.ok(cam.manualAngleOffset > 0);
  panCameraNode(cam, 9999, 0);
  assert.equal(cam.manualPanX, MAX_CAM_PAN_X);
});

test('companions & GTA V inventory: max 2 companions can die or betray, and inventory items apply effects', () => {
  const comps = createCompanions(5, { x: 1000, y: 1000 });
  assert.equal(comps.length, 2, 'Companions must cap at 2 max');
  assert.equal(comps[0].alive, true);
  assert.equal(comps[0].betrayed, false);

  assert.equal(triggerCompanionBetrayal(comps[0]), true);
  assert.equal(comps[0].betrayed, true);
  assert.equal(comps[0].stateLabel, 'Traidor');

  const death = damageCompanion(comps[1], 120);
  assert.equal(death.died, true);
  assert.equal(comps[1].alive, false);
  assert.equal(comps[1].stateLabel, 'Caído');

  // GTA V Inventory slot actions
  const player = makeTestPlayer(1000, 1000, 0);
  player.battery = 40;
  player.hp = 50;
  const batRes = useInventoryItem(player, 'battery');
  assert.equal(batRes.used, true);
  assert.equal(player.spareBatteries, 0);
  assert.equal(player.battery, 85);

  const medRes = useInventoryItem(player, 'medkit');
  assert.equal(medRes.used, true);
  assert.equal(player.medkits, 0);
  assert.equal(player.hp, 98);

  const lightRes = useInventoryItem(player, 'map_light');
  assert.equal(lightRes.used, true);
  assert.equal(lightRes.activatedMapLight, true);
  assert.equal(player.mapLightTime, 24);
});

test('spawner: dynamically reinforces from 12 up to MAX_KILLERS (16) and enforces 28s prudent cooldown on eliminated killers', () => {
  const map = generateNeighborhoodMap(77777);
  const player = makeTestPlayer(map.playerSpawn.x, map.playerSpawn.y, 0);
  const killers = createInitialKillers(map, 'normal');
  const spawner = createSpawnerState();

  assert.equal(killers.length, 12);
  assert.equal(MAX_KILLERS, 16);

  for (let i = 1; i <= 4; i++) {
    const wave = stepKillerSpawner(killers, spawner, map, player, 'normal', 23);
    assert.equal(wave.length, 1);
    assert.equal(killers.length, 12 + i);
  }
  assert.equal(killers.length, MAX_KILLERS);

  const overCap = stepKillerSpawner(killers, spawner, map, player, 'normal', 60);
  assert.equal(overCap.length, 0);
  assert.equal(killers.length, MAX_KILLERS);

  killers.pop();
  assert.equal(killers.length, 15);
  scheduleKillerRespawn(spawner, RESPAWN_COOLDOWN_SEC);

  const early = stepKillerSpawner(killers, spawner, map, player, 'normal', 20);
  assert.equal(early.length, 0);
  assert.equal(killers.length, 15);

  const ready = stepKillerSpawner(killers, spawner, map, player, 'normal', 10);
  assert.equal(ready.length, 1);
  assert.equal(killers.length, 16);
  assert.ok(dist(ready[0].x, ready[0].y, player.x, player.y) >= 1000, 'respawned killer must appear far from player');
});

test('navGrid: A* pathfinding routes around 8400x6300 buildings cleanly', () => {
  const map = generateNeighborhoodMap(12345);
  const navGrid = buildNavGrid(map, 120);
  const hospital = map.shelters.find((s) => s.id === 'shelter_hospital')!;
  const startX = hospital.bounds.x - 160;
  const goalX = hospital.bounds.x + hospital.bounds.w + 160;
  const midY = hospital.bounds.y + hospital.bounds.h * 0.5;

  const path = findNavPath(navGrid, startX, midY, goalX, midY);
  assert.ok(path.length >= 2, 'A* should produce multi-step detour waypoints around hospital');
  const last = path[path.length - 1];
  assert.ok(dist(last.x, last.y, goalX, midY) < 180, 'final waypoint should approach goal');
});

test('cycle: day/night cycle progresses through dusk, night, pre-dawn, dawn, and night 2 escalation', () => {
  const dusk = computeCycleState(5);
  const night = computeCycleState(CYCLE_DURATION_SECONDS * 0.4);
  const predawn = computeCycleState(CYCLE_DURATION_SECONDS * 0.72);
  const dawn = computeCycleState(CYCLE_DURATION_SECONDS * 0.92);
  const night2 = computeCycleState(CYCLE_DURATION_SECONDS + 40);

  assert.equal(dusk.phase, 'atardecer');
  assert.equal(night.phase, 'noche');
  assert.equal(predawn.phase, 'madrugada');
  assert.equal(dawn.phase, 'amanecer');
  assert.equal(night2.dayNumber, 2);
  assert.ok(night.darknessAlpha > dusk.darknessAlpha);
  assert.ok(night2.killerSpeedMult > night.killerSpeedMult);
});

test('ai, combat, hiding, and enemy power sabotage: weapons stun/eliminate killers, hiding conceals, killers cut power', () => {
  const map = generateNeighborhoodMap(55555);
  const navGrid = buildNavGrid(map, 120);
  const killers = createInitialKillers(map, 'dificil');
  const sonriente = killers[0];

  const player = makeTestPlayer(sonriente.x + 120, sonriente.y, 0);
  sonriente.facing = 0;
  player.visibility = 0.9;
  assert.equal(canKillerSeePlayer(sonriente, player, map, 1.0), true);

  player.floor = 1;
  assert.equal(canKillerSeePlayer(sonriente, player, map, 1.0), false);
  player.floor = 0;

  player.hidingSpotId = 'hide_c14_closet';
  assert.equal(canKillerSeePlayer(sonriente, player, map, 1.0), false);
  assert.equal(canKillerHitPlayer(sonriente, player, map), false);
  sonriente.memory.sawPlayerHideSpotId = 'hide_c14_closet';
  assert.equal(canKillerSeePlayer(sonriente, player, map, 1.0), false);
  assert.equal(canKillerHitPlayer(sonriente, player, map), false);
  player.hidingSpotId = null;

  const hit1 = applyDamageToKiller(sonriente, 38, 200, 0, 2.3);
  assert.equal(hit1.stunned, true);
  assert.equal(hit1.killed, false);
  assert.equal(sonriente.state, 'stunned');

  const hit2 = applyDamageToKiller(sonriente, 240, 150, 0, 0.5);
  assert.equal(hit2.killed, true);
  assert.equal(sonriente.hp, 0);

  const verdugo = killers[4];
  const breaker = map.breakers[0];
  breaker.powered = true;
  verdugo.floor = 0;
  verdugo.x = breaker.x + 20;
  verdugo.y = breaker.y;
  verdugo.state = 'sabotage';
  verdugo.targetBreakerId = breaker.id;
  verdugo.sabotageCooldown = 0;

  let sabotagedSector: string | null = null;
  updateKillers({
    map,
    navGrid,
    player: makeTestPlayer(100, 100, 0),
    killers: [verdugo],
    noiseRipples: [],
    sectorPower: { NW: true, NE: true, SW: true, SE: true },
    speedMult: 1,
    visionMult: 1,
    difficulty: 'dificil',
    dt: 0.05,
    onEmitNoise: () => {},
    onDoorSmash: () => {},
    onBreakerSabotage: (b) => {
      sabotagedSector = b.sector;
    },
    onPlayerHit: () => {},
    onKillerAlert: () => {},
  });

  assert.equal(breaker.powered, false);
  assert.equal(breaker.sabotagedByKiller, true);
  assert.equal(sabotagedSector, breaker.sector);
});

test('new puzzles: Sequence (Fusibles) and Frequency (Sintonizador) handle errors and solve deterministically', () => {
  let s = 12345;
  const rng = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  let seq = createSequencePuzzle(rng);
  assert.equal(seq.target.length, 4);
  const wrongPad = (seq.target[0] + 1) % 4;
  const badSeq = stepSequenceInput(seq, wrongPad);
  assert.equal(badSeq.wrong, true);
  assert.equal(badSeq.solved, false);
  assert.equal(badSeq.next.mistakes, 1);

  seq = badSeq.next;
  let seqSolved = false;
  for (const pad of seq.target) {
    const res = stepSequenceInput(seq, pad);
    assert.equal(res.wrong, false);
    seq = res.next;
    seqSolved = res.solved;
  }
  assert.equal(seqSolved, true);

  let freq = createFrequencyPuzzle(rng);
  assert.equal(freq.targets.length, 3);
  for (let d = 0 as 0 | 1 | 2; d < 3; d = (d + 1) as 0 | 1 | 2) {
    let guard = 0;
    while (freq.values[d] !== freq.targets[d] && guard < 12) {
      const step = adjustFrequencyDial(freq, d, 1);
      freq = step.next;
      guard++;
    }
    assert.equal(getFrequencyCloseness(freq.values[d], freq.targets[d]), 'exact');
  }
  assert.deepEqual(freq.values, freq.targets);
});

test('weapons: expanded arsenal with high durability (Bat 22, Axe 18, Machete 28) and [R] reload for Pistol, Shotgun, Rifle & Crossbow', () => {
  const player = makeTestPlayer(500, 500, 0);
  player.hasBat = true;
  player.batUses = MAX_BAT_USES;
  player.hasAxe = true;
  player.axeUses = MAX_AXE_USES;
  player.hasMachete = true;
  player.macheteUses = MAX_MACHETE_USES;
  player.hasPistol = true;
  player.pistolMag = 1;
  player.pistolReserve = 20;
  player.hasShotgun = true;
  player.shotgunMag = 0;
  player.shotgunReserve = 12;
  player.hasRifle = true;
  player.rifleMag = 2;
  player.rifleReserve = 40;
  player.hasCrossbow = true;
  player.crossbowMag = 1;
  player.crossbowReserve = 10;

  // Verify boosted durabilities & capacities
  assert.ok(MAX_BAT_USES >= 20, 'Bat durability must be substantially boosted');
  assert.ok(MAX_AXE_USES >= 15, 'Axe durability must be substantially boosted');
  assert.ok(MAX_MACHETE_USES >= 25, 'Machete must have high durability');

  // Switching via [1]-[7]
  assert.equal(selectWeaponSlot(player, 'axe').switched, true);
  assert.equal(player.equippedWeapon, 'axe');

  // Exhaust Axe durability -> breaks and auto-switches
  for (let i = 0; i < MAX_AXE_USES - 1; i++) {
    const r = consumeMeleeDurability(player, 'axe');
    assert.equal(r.broke, false);
  }
  const axeBreak = consumeMeleeDurability(player, 'axe');
  assert.equal(axeBreak.broke, true);
  assert.equal(player.hasAxe, false);
  assert.equal(player.axeUses, 0);
  assert.notEqual(player.equippedWeapon, 'axe');

  // Exhaust Bat durability -> breaks
  selectWeaponSlot(player, 'bat');
  for (let i = 0; i < MAX_BAT_USES - 1; i++) {
    assert.equal(consumeMeleeDurability(player, 'bat').broke, false);
  }
  assert.equal(consumeMeleeDurability(player, 'bat').broke, true);
  assert.equal(player.hasBat, false);

  // Exhaust Machete durability -> breaks
  assert.equal(selectWeaponSlot(player, 'machete').switched, true);
  for (let i = 0; i < MAX_MACHETE_USES - 1; i++) {
    assert.equal(consumeMeleeDurability(player, 'machete').broke, false);
  }
  assert.equal(consumeMeleeDurability(player, 'machete').broke, true);
  assert.equal(player.hasMachete, false);

  // Pistol reload via [R]
  selectWeaponSlot(player, 'pistol');
  assert.equal(canReloadWeapon(player), true);
  assert.equal(startWeaponReload(player), true);
  assert.equal(player.reloadingWeapon, 'pistol');
  const loadedPistol = finishWeaponReload(player);
  assert.equal(loadedPistol, PISTOL_MAG_SIZE - 1);
  assert.equal(player.pistolMag, PISTOL_MAG_SIZE);
  assert.equal(player.pistolReserve, 20 - (PISTOL_MAG_SIZE - 1));

  // Shotgun reload via [R]
  selectWeaponSlot(player, 'shotgun');
  assert.equal(startWeaponReload(player), true);
  const loadedShotgun = finishWeaponReload(player);
  assert.equal(loadedShotgun, SHOTGUN_MAG_SIZE);
  assert.equal(player.shotgunMag, SHOTGUN_MAG_SIZE);
  assert.equal(player.shotgunReserve, 12 - SHOTGUN_MAG_SIZE);

  // Rifle reload via [R]
  assert.equal(selectWeaponSlot(player, 'rifle').switched, true);
  assert.equal(canReloadWeapon(player), true);
  assert.equal(startWeaponReload(player), true);
  assert.equal(player.reloadingWeapon, 'rifle');
  const loadedRifle = finishWeaponReload(player);
  assert.equal(loadedRifle, RIFLE_MAG_SIZE - 2);
  assert.equal(player.rifleMag, RIFLE_MAG_SIZE);
  assert.equal(player.rifleReserve, 40 - (RIFLE_MAG_SIZE - 2));

  // Crossbow reload via [R]
  assert.equal(selectWeaponSlot(player, 'crossbow').switched, true);
  assert.equal(canReloadWeapon(player), true);
  assert.equal(startWeaponReload(player), true);
  assert.equal(player.reloadingWeapon, 'crossbow');
  const loadedCrossbow = finishWeaponReload(player);
  assert.equal(loadedCrossbow, CROSSBOW_MAG_SIZE - 1);
  assert.equal(player.crossbowMag, CROSSBOW_MAG_SIZE);
  assert.equal(player.crossbowReserve, 10 - (CROSSBOW_MAG_SIZE - 1));

  // All 3 maps must spawn the new weapons (machete, rifle, crossbow)
  for (const m of [generateNeighborhoodMap(101), generateJungleMap(102), generateFactoryMap(103)]) {
    assert.ok(m.pickups.some((p) => p.kind === 'machete'), `${m.mapId} must spawn machete`);
    assert.ok(m.pickups.some((p) => p.kind === 'rifle'), `${m.mapId} must spawn rifle`);
    assert.ok(m.pickups.some((p) => p.kind === 'crossbow'), `${m.mapId} must spawn crossbow`);
  }
});

test('super-bosses wall pass-through: El Gigante and El Chamán never get stuck behind a wall separating them from the player', () => {
  const map = generateNeighborhoodMap(90909);
  const hospital = map.shelters.find((s) => s.id === 'shelter_hospital')!;
  const wallX = hospital.bounds.x;
  const solidWallY = hospital.bounds.y + 48;

  // Player inside hospital right behind solid west wall; El Gigante outside west wall actively pursuing last-known pos
  const player = makeTestPlayer(wallX + 95, solidWallY, 0);
  const giant = createSuperBossState('vecindario');
  giant.active = true;
  giant.activeTimeLeft = 40;
  giant.x = wallX - 65;
  giant.y = solidWallY;
  giant.alerted = true;
  giant.chaseMemoryTimer = 6;
  giant.lastKnownX = player.x;
  giant.lastKnownY = player.y;

  let breachedWall = false;
  for (let i = 0; i < 30; i++) {
    updateSuperBoss(giant, player, map, 'normal', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {},
      onShamanCastCurse: () => {},
      onWallPass: () => {
        breachedWall = true;
      },
    });
  }
  assert.equal(breachedWall, true, 'El Gigante must detect and smash through walls blocking him');
  assert.ok(giant.x > wallX + 20, 'El Gigante must cross cleanly past the wall toward the player');

  // El Chamán also phases cleanly through Selva timber walls
  const selva = generateJungleMap(80808);
  const cabin = selva.shelters.find((s) => s.woodStyle)!;
  const cabinWallY = cabin.bounds.y + 48;
  const selvaPlayer = makeTestPlayer(cabin.bounds.x + 90, cabinWallY, 0);
  const chaman = createSuperBossState('selva');
  chaman.active = true;
  chaman.activeTimeLeft = 40;
  chaman.x = cabin.bounds.x - 65;
  chaman.y = cabinWallY;
  let phased = false;
  for (let i = 0; i < 30; i++) {
    updateSuperBoss(chaman, selvaPlayer, selva, 'normal', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {},
      onShamanCastCurse: () => {},
      onWallPass: () => {
        phased = true;
      },
    });
  }
  assert.equal(phased, true, 'El Chamán must phase spectrally through timber walls');
  assert.ok(chaman.x > cabin.bounds.x + 15, 'El Chamán must cross past wall without getting stuck');
});

test('objective hints: guides player clearly with distance, floor, and PIN note location', () => {
  const map = generateNeighborhoodMap(60606);
  const player = makeTestPlayer(map.playerSpawn.x, map.playerSpawn.y, 0);
  const keypadNode = map.puzzles.find((p) => p.kind === 'keypad')!;
  const missions: MissionStatus[] = [
    {
      id: 'keypad',
      shortLabel: 'Teclado Comisaría',
      hint: 'Comisaría (Sector NE, PB): ingresa el código PIN',
      sector: keypadNode.sector,
      floor: keypadNode.floor,
      done: false,
      x: keypadNode.x,
      y: keypadNode.y,
    },
  ];
  const power = { NW: true, NE: true, SW: true, SE: true };
  // Without code note -> guides directly to the PIN Note first!
  const noteHint = computeActiveObjectiveHint(missions, player, power, map);
  assert.ok(noteHint.hint.includes('Nota PIN'), 'Must guide player to PIN note when keypad is next');
  assert.ok(noteHint.distMeters > 0);

  // With code note -> guides directly to the keypad puzzle
  player.hasCodeNote = true;
  const kpHint = computeActiveObjectiveHint(missions, player, power, map);
  assert.ok(kpHint.hint.includes('Comisaría'), 'Must show landmark hint once PIN note is collected');
});

test('absolute hiding protection: NO killer, El Gigante, El Chamán, Camioneta, or betrayed companion can see or damage a hidden player', () => {
  const map = generateNeighborhoodMap(11223);
  const killers = createInitialKillers(map, 'dificil');
  const killer = killers[0];
  const player = makeTestPlayer(killer.x + 140, killer.y, 0);
  killer.facing = 0;
  killer.state = 'chase';
  player.hidingSpotId = 'hide_closet_1';

  assert.equal(isPlayerSafelyHidden(player), true);

  // Even when hiding right in front of killers and El Gigante, hiding guarantees 100% safety
  const giant = createSuperBossState('vecindario');
  giant.active = true;
  giant.activeTimeLeft = 30;
  giant.x = player.x + 160;
  giant.y = player.y;
  giant.facing = Math.PI;
  const hideRes = notifyEnemiesOfPlayerHide(killers, giant, player, map, 1.0);

  assert.equal(hideRes.witnesses.length, 0, 'Hiding spot must never expose player as witnessed');
  assert.equal(killer.memory.sawPlayerHideSpotId, null, 'Killer must lose hiding spot lock');
  assert.equal(killer.state, 'search', 'Chasing killer must disengage to search');
  assert.equal(canKillerSeePlayer(killer, player, map, 1.0), false, 'Killer cannot see hidden player');
  assert.equal(canKillerHitPlayer(killer, player, map), false, 'Killer cannot hit hidden player');
  assert.equal(giant.sawPlayerHideSpotId, null, 'El Gigante must not lock onto hidden player');
  assert.equal(canGiantSeePlayer(giant, player, map), false, 'El Gigante cannot see hidden player');

  // El Gigante stands right next to the bed/closet -> MUST NOT hit hidden player
  giant.x = player.x + 18;
  giant.y = player.y;
  giant.attackCooldown = 0;
  let giantHitHider = false;
  updateSuperBoss(giant, player, map, 'dificil', 0.1, {
    onWarning: () => {},
    onSpawn: () => {},
    onDespawn: () => {},
    onGiantStomp: () => {},
    onGiantHitPlayer: () => {
      giantHitHider = true;
    },
    onShamanCastCurse: () => {},
  });
  assert.equal(giantHitHider, false, 'El Gigante must NEVER damage a hidden player');

  // El Chamán stands right next to hidden player -> MUST NOT curse hidden player
  const selva = generateJungleMap(11224);
  const chaman = createSuperBossState('selva');
  chaman.active = true;
  chaman.activeTimeLeft = 30;
  chaman.x = player.x + 120;
  chaman.y = player.y;
  chaman.spellCooldown = 0;
  let chamanCursedHider = false;
  updateSuperBoss(chaman, player, selva, 'dificil', 0.1, {
    onWarning: () => {},
    onSpawn: () => {},
    onDespawn: () => {},
    onGiantStomp: () => {},
    onGiantHitPlayer: () => {},
    onShamanCastCurse: () => {
      chamanCursedHider = true;
    },
  });
  assert.equal(chamanCursedHider, false, 'El Chamán must NEVER curse a hidden player');

  // Betrayed companion right next to hidden player -> MUST NOT hit hidden player
  const companions = createCompanions(1, { x: player.x + 12, y: player.y });
  const traitor = companions[0];
  traitor.floor = 0;
  triggerCompanionBetrayal(traitor);
  traitor.attackCooldown = 0;
  let traitorHitHider = false;
  updateCompanions({
    companions,
    player,
    killers,
    map,
    rng: () => 0.5,
    dt: 0.1,
    onBetrayal: () => {},
    onCompanionDied: () => {},
    onCompanionHitPlayer: () => {
      traitorHitHider = true;
    },
    onCompanionHelpHitKiller: () => {},
    onEmitNoise: () => {},
  });
  assert.equal(traitorHitHider, false, 'Betrayed companion must NEVER damage a hidden player');

  // Foliage hiding with flashlight OFF also grants 100% protection
  player.hidingSpotId = null;
  player.inHidingZone = true;
  player.flashlightOn = false;
  assert.equal(isPlayerSafelyHidden(player), true);
  assert.equal(canKillerSeePlayer(killer, player, map, 1.0), false);
  assert.equal(canKillerHitPlayer(killer, player, map), false);
});

test('realistic wall-breaking animation: El Gigante spawns animated WallBreach with flying rubble chunks', () => {
  const sampleWall = {
    id: 'w_test_1',
    x: 1190,
    y: 1350,
    w: 20,
    h: 100,
    kind: 'building' as const,
    floor: 0 as const,
    blocksLight: true,
  };
  const breach = createWallBreach(sampleWall, 1200, 1400, 1, 0, 0);
  assert.equal(breach.animProgress, 0);
  assert.ok(breach.chunks.length >= 10, 'Wall breach must spawn flying rubble debris chunks');
  const startDx = breach.chunks[0].dx;
  updateWallBreaches([breach], 0.25);
  assert.ok(breach.animProgress > 0.25, 'Breach animation progress must advance');
  assert.notEqual(breach.chunks[0].dx, startDx, 'Debris chunks must fly outward');
  updateWallBreaches([breach], 2.0);
  assert.equal(breach.animProgress, 1, 'Breach animation settles permanently at 1');
});

test('strict 1-tablet-per-run rule: player cannot pick up a 2nd tablet even after the 1st burns out', () => {
  const player = makeTestPlayer(500, 500, 0);
  assert.equal(tryPickupTablet(player).pickedUp, true);
  assert.equal(player.hasTablet, true);
  assert.equal(player.hasTakenTabletEver, true);

  // Attempting to pick up a second tablet fails while holding it
  assert.equal(tryPickupTablet(player).pickedUp, false);

  // Even after burning out from 5 surges, player STILL cannot pick up another tablet in the same run
  player.tabletBroken = true;
  player.tabletBattery = 0;
  assert.equal(tryPickupTablet(player).pickedUp, false, 'Strictly 1 tablet per run even if broken');
});

test('map-specific escape mechanics: Car (Vecindario), Boat+River (Selva), and Entrance Gate tasks (La Factoría)', () => {
  // 1. Vecindario Car Escape
  const barrio = generateNeighborhoodMap(88112);
  const pCar = makeTestPlayer(500, 500, 0);
  pCar.requiredPartIds = [...barrio.requiredPartIds];
  assert.equal(canTriggerEscape(pCar, barrio, false), false);

  for (let i = 0; i < barrio.requiredPartIds.length; i++) {
    const pid = barrio.requiredPartIds[i];
    const col = collectEscapePart(pCar, pid);
    assert.equal(col.collectedNow, true);
    assert.equal(col.totalCollected, i + 1);
  }
  // Duplicate pickup is ignored
  assert.equal(collectEscapePart(pCar, barrio.requiredPartIds[0]).collectedNow, false);
  // Still cannot escape until installed in the car
  assert.equal(canTriggerEscape(pCar, barrio, false), false);
  const inst = installEscapeParts(pCar);
  assert.equal(inst.installedNow, 5);
  assert.equal(inst.allInstalled, true);
  assert.equal(canTriggerEscape(pCar, barrio, false), true);

  // 2. Selva Boat Escape
  const selva = generateJungleMap(88113);
  const pBoat = makeTestPlayer(500, 500, 0);
  pBoat.requiredPartIds = [...selva.requiredPartIds];
  for (const pid of selva.requiredPartIds.slice(0, 4)) {
    collectEscapePart(pBoat, pid);
  }
  const partialBoat = installEscapeParts(pBoat);
  assert.equal(partialBoat.installedNow, 4);
  assert.equal(partialBoat.allInstalled, false);
  assert.equal(canTriggerEscape(pBoat, selva, false), false);
  collectEscapePart(pBoat, selva.requiredPartIds[4]);
  const fullBoat = installEscapeParts(pBoat);
  assert.equal(fullBoat.installedNow, 1);
  assert.equal(fullBoat.allInstalled, true);
  assert.equal(canTriggerEscape(pBoat, selva, false), true);

  // 3. La Factoría Entrance Gate Deactivation
  const fac = generateFactoryMap(88114);
  const pFac = makeTestPlayer(500, 500, 0);
  assert.equal(canTriggerEscape(pFac, fac, false), false);
  assert.equal(canTriggerEscape(pFac, fac, true), true);
});

test('final-mission global alert: routes ALL enemies toward player building while LoS still switches to chase', () => {
  const map = generateNeighborhoodMap(33445);
  const killers = createInitialKillers(map, 'dificil');
  const hospital = map.shelters.find((s) => s.id === 'shelter_hospital')!;
  const player = makeTestPlayer(
    hospital.bounds.x + hospital.bounds.w * 0.5,
    hospital.bounds.y + hospital.bounds.h * 0.5,
    0
  );

  triggerFinalMissionGlobalAlert(killers, { x: player.x, y: player.y }, player.floor);
  for (const k of killers) {
    assert.equal(k.state, 'investigate');
    assert.ok(k.targetPos !== null);
    assert.ok(
      dist(k.targetPos!.x, k.targetPos!.y, player.x, player.y) < 350,
      'All enemies must converge on player building during Final Alert'
    );
  }
});

test('mapGen & systems La Factoría: 10000x7500 industrial compound with 1 camera room, CAM-01 Entrance Gate escape, Power Plant, 4 loot stashes, vent ducts, and clue-gathering workers', () => {
  const fac = generateFactoryMap(55667);
  assert.equal(fac.mapId, 'factoria');
  assert.equal(fac.escapeKind, 'factory_gate');
  assert.equal(fac.width, 10000);
  assert.equal(fac.height, 7500);
  assert.equal(fac.cameraTerminals.length, 1, 'La Factoría has strictly 1 Camera Room');
  assert.equal(fac.escapeRoutes.length, 1, 'La Factoría escapes through Puerta de Entrada');
  assert.ok(fac.escapeRoutes[0].name.toLowerCase().includes('puerta'));
  assert.ok(fac.entranceSpawnPos !== null, 'Must define Entrada Principal spawn');
  assert.ok(
    fac.cameras[0].label.toLowerCase().includes('entrada'),
    'CAM-01 must monitor Entrada Principal'
  );
  assert.ok(fac.stations.some((s) => s.kind === 'power_plant'), 'Must include Planta Eléctrica');
  const stashes = fac.stations.filter((s) => s.kind === 'resource_stash');
  assert.equal(stashes.length, 4, 'La Factoría must have 4 stealable resource stashes');
  assert.ok(fac.vents.length >= 10, 'La Factoría must have ventilation grates');
  assert.ok(fac.ventTunnels.length >= 10, 'La Factoría must have connected vent tunnels');

  // Vent traversal moves player smoothly along connected duct tunnels
  const player = makeTestPlayer(fac.vents[0].x, fac.vents[0].y, 0);
  player.inVent = true;
  player.activeVentId = fac.vents[0].id;
  const linkedTunnel = fac.ventTunnels.find((t) => t.fromId === fac.vents[0].id || t.toId === fac.vents[0].id)!;
  const targetVentId = linkedTunnel.fromId === fac.vents[0].id ? linkedTunnel.toId : linkedTunnel.fromId;
  const targetVent = fac.vents.find((v) => v.id === targetVentId)!;
  const dirX = Math.sign(targetVent.x - player.x) || 1;
  const dirY = Math.sign(targetVent.y - player.y);
  const beforeX = player.x;
  const beforeY = player.y;
  movePlayerInVent(player, fac, dirX, dirY, 0.5);
  assert.ok(dist(player.x, player.y, beforeX, beforeY) > 10, 'Player must crawl smoothly through ventilation ducts');

  // Workers roster & clue-gathering escalation
  assert.equal(getMaxKillersForMap('factoria'), 18);
  const workers = createInitialKillers(fac, 'dificil');
  assert.ok(workers.every((w) => w.category === 'worker'), 'All enemies in La Factoría are workers');
  const clues: WorkerClue[] = [
    { id: 'c1', x: workers[0].x + 20, y: workers[0].y, floor: 0, sector: 'SW', age: 0, collected: false },
  ];
  const clueRes = stepFactoryWorkerClues(workers, clues, player, 85, 0.2);
  assert.equal(clueRes.collectedNow, 1);
  assert.equal(clueRes.triangulated, true, 'Reaching 100% clues triangulates intruder position');
  assert.equal(clues[0].collected, true);
});

test('La Factoría vent combat isolation: outside enemies CANNOT hit player in duct even if they saw them enter; only a pursuer inside the duct can hit', () => {
  const fac = generateFactoryMap(77112);
  const workers = createInitialKillers(fac, 'dificil');
  const outsideWorker = workers[0];
  const ductPursuer = workers[1];
  const vent = fac.vents[0];
  const player = makeTestPlayer(vent.x, vent.y, 0);
  player.inVent = true;
  player.activeVentId = vent.id;

  // Outside worker saw player enter duct, stands directly above player
  outsideWorker.floor = 0;
  outsideWorker.x = player.x + 8;
  outsideWorker.y = player.y;
  outsideWorker.inVent = false;
  outsideWorker.memory.sawPlayerHideSpotId = vent.id;
  assert.equal(
    canKillerHitPlayer(outsideWorker, player, fac),
    false,
    'Outside enemy above duct MUST NOT be able to hit player inside La Factoría vent'
  );

  // Witness who crawled INTO the duct CAN hit the player inside the duct!
  ductPursuer.floor = 0;
  ductPursuer.x = player.x + 8;
  ductPursuer.y = player.y;
  ductPursuer.inVent = true;
  ductPursuer.activeVentId = vent.id;
  assert.equal(
    canKillerHitPlayer(ductPursuer, player, fac),
    true,
    'Pursuer inside the vent duct MUST be able to hit player inside the duct'
  );
});

test('passable wall breaches: carving a wall broken by El Gigante creates a real traversable hole for actors & LoS', () => {
  const walls: Wall[] = [
    { id: 'w_long', floor: 0, x: 500, y: 200, w: 20, h: 300, kind: 'building', blocksLight: true },
  ];
  assert.equal(hasLineOfSight(440, 350, 580, 350, walls, [], 0), false);

  const carved = carveWallBreach(walls, 'w_long', 510, 350, 80);
  assert.equal(carved, true, 'carveWallBreach should split the breached wall');
  assert.equal(walls.length, 2, 'Long wall split in middle should produce 2 remaining wall pieces');

  // Line of sight passes straight through the gap
  assert.equal(hasLineOfSight(440, 350, 580, 350, walls, [], 0), true, 'LoS must pass through broken wall gap');

  // Player circle passes cleanly through the gap without colliding
  const actor = { x: 510, y: 350, vx: 120, vy: 0, radius: 13.5, floor: 0 as FloorLevel };
  assert.equal(resolveEntityAgainstWorld(actor, walls, [], 2000, 2000), false, 'Actor must walk cleanly through broken wall hole');

  // NavGrid unblocks around breach point
  const fac = generateFactoryMap(77113);
  const grid = buildNavGrid(fac, 120);
  unblockNavGridAt(grid, 510, 350, 92);
  const gx = Math.floor(510 / grid.cellSize);
  const gy = Math.floor(350 / grid.cellSize);
  assert.equal(grid.blocked[gy * grid.cols + gx], 0);
});

test('floor-aware super-bosses: El Gigante stays strictly on PB (floor 0) and cannot hit P2; El Chamán climbs to P2 (floor 1)', () => {
  const barrio = generateNeighborhoodMap(77114);
  const p2Player = makeTestPlayer(barrio.playerSpawn.x, barrio.playerSpawn.y, 1);
  const giant = createSuperBossState('vecindario');
  giant.active = true;
  giant.activeTimeLeft = 40;
  giant.floor = 0;
  giant.x = p2Player.x + 12;
  giant.y = p2Player.y;
  giant.attackCooldown = 0;

  let giantHitP2 = false;
  for (let i = 0; i < 10; i++) {
    updateSuperBoss(giant, p2Player, barrio, 'dificil', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {
        giantHitP2 = true;
      },
      onShamanCastCurse: () => {},
    });
  }
  assert.equal(giant.floor, 0, 'El Gigante must NEVER magically climb to P2');
  assert.equal(giantHitP2, false, 'El Gigante on PB must NOT hit a player on P2');

  const selva = generateJungleMap(77115);
  const chaman = createSuperBossState('selva');
  chaman.active = true;
  chaman.activeTimeLeft = 40;
  chaman.floor = 0;
  chaman.x = p2Player.x + 150;
  chaman.y = p2Player.y;
  chaman.spellCooldown = 0;
  let chamanHitP2 = false;
  updateSuperBoss(chaman, p2Player, selva, 'dificil', 0.1, {
    onWarning: () => {},
    onSpawn: () => {},
    onDespawn: () => {},
    onGiantStomp: () => {},
    onGiantHitPlayer: () => {},
    onShamanCastCurse: () => {
      chamanHitP2 = true;
    },
  });
  assert.equal(chaman.floor, 1, 'El Chamán MUST be able to shift to P2');
  assert.equal(chamanHitP2, true, 'El Chamán on P2 can attack P2 players');
});

test('La Factoría super-boss El Loco de la Camioneta: takes 3 rams to break a wall & destroys player cars on impact', () => {
  const fac = generateFactoryMap(77116);
  const truck = createSuperBossState('factoria');
  assert.equal(truck.kind, 'camioneta');
  assert.equal(CAMIONETA_WALL_RAM_HITS, 3);

  // Place a solid test wall directly between the truck and the player
  const testWall: Wall = { id: 'w_ram_test', floor: 0, x: 4200, y: 2000, w: 20, h: 200, kind: 'building', blocksLight: true };
  fac.walls.push(testWall);
  const player = makeTestPlayer(4320, 2100, 0);
  truck.active = true;
  truck.activeTimeLeft = 45;
  truck.floor = 0;
  truck.x = 4145;
  truck.y = 2100;
  truck.facing = 0;

  let ramImpacts = 0;
  let wallBroken = false;
  for (let i = 0; i < 65; i++) {
    updateSuperBoss(truck, player, fac, 'normal', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {},
      onShamanCastCurse: () => {},
      onWallRamImpact: () => {
        ramImpacts++;
      },
      onWallBreach: (_b, wall, bx, by) => {
        carveWallBreach(fac.walls, wall.id, bx, by, 80);
        wallBroken = true;
      },
    });
    if (wallBroken) break;
  }
  assert.equal(ramImpacts, 2, 'Camioneta must require 2 preliminary ram impacts before breaching on 3rd hit');
  assert.equal(wallBroken, true, 'Camioneta must breach wall on 3rd heavy ram');

  // Destroys player stolen car on collision & ejects/weakens player
  const car = fac.cars[0];
  player.carKeyIds.push(car.id);
  enterCar(player, car);
  assert.equal(player.drivingCarId, car.id);
  const crashRes = applyTruckVsCarCollision(truck, car, player, fac);
  assert.equal(car.broken, true);
  assert.equal(player.drivingCarId, null, 'Player must be ejected from destroyed car');
  assert.equal(crashRes.playerEjected, true);
  assert.ok(player.weakenedTimer > 0, 'Player ejected by Camioneta is weakened on 1st hit');
});

test('La Factoría Estacionamiento, Vestidores lockers, drivable cars, and 2-hit moribundo run-over combat', () => {
  const fac = generateFactoryMap(77117);
  assert.ok(fac.parkingRect !== null, 'La Factoría must have an Estacionamiento');
  assert.equal(fac.cars.length, 5, 'Estacionamiento must spawn 5 stealable cars');
  for (const c of fac.cars) {
    assert.ok(c.fuel >= 22 && c.fuel <= 100, `Car ${c.id} fuel must be randomized between 22 and 100`);
    assert.equal(c.broken, false);
  }
  assert.equal(fac.lockers.length, 10, 'Vestidores must have 10 searchable lockers');
  const seededKeys = fac.lockers.filter((l) => l.hasCarKeyId !== null);
  assert.equal(seededKeys.length, 4, '4 lockers in Vestidores should contain car keys');

  // Worker owners assigned to cars
  const workers = createInitialKillers(fac, 'normal');
  const owners = workers.filter((w) => w.ownsCarId !== null);
  assert.ok(owners.length >= 4, 'Workers must be assigned as car owners who drop keys on death');

  // Search a locker containing a key -> unlocks driving that car
  const player = makeTestPlayer(fac.lockers[0].x, fac.lockers[0].y, 0);
  const keyLocker = seededKeys[0];
  const car = fac.cars.find((c) => c.id === keyLocker.hasCarKeyId)!;
  assert.equal(canPlayerDriveCar(player, car).ok, false);
  assert.equal(canPlayerDriveCar(player, car).reason, 'no_key');

  const searchRes = searchLocker(keyLocker, player, fac);
  assert.equal(searchRes.foundCarKeyId, car.id);
  assert.equal(keyLocker.searched, true);
  assert.equal(canPlayerDriveCar(player, car).ok, true);

  // Enter & drive car -> consumes fuel
  assert.equal(enterCar(player, car), true);
  const fuelBefore = car.fuel;
  for (let i = 0; i < 15; i++) {
    stepPlayerDriving(player, car, fac, 1, 0, 0.1);
  }
  assert.ok(car.fuel < fuelBefore, 'Driving must consume gasoline');

  // Run-over 2-hit rule: 1st hit -> moribundo (downed), 2nd hit -> permanent kill!
  const targetWorker = workers[0];
  targetWorker.floor = 0;
  targetWorker.state = 'patrol';
  const hit1 = applyCarHitToKiller(car, targetWorker, 240);
  assert.equal(hit1.hit, true);
  assert.equal(hit1.state, 'moribundo');
  assert.equal(targetWorker.state, 'downed');
  assert.equal(targetWorker.downedByCar, true);

  // Wait brief grace cooldown then run over 2nd time -> killed permanently
  targetWorker.hitFlash = 0;
  const hit2 = applyCarHitToKiller(car, targetWorker, 240);
  assert.equal(hit2.hit, true);
  assert.equal(hit2.state, 'killed');
  assert.equal(targetWorker.hp, 0);

  // Crashing car repeatedly breaks it permanently
  for (let i = 0; i < 5; i++) {
    applyCarWallCrash(car, 320);
  }
  assert.equal(car.broken, true, 'Heavy wall crashes must permanently break the car');
  assert.equal(canPlayerDriveCar(player, car).reason, 'broken');
});

test('difficulty-scaled power blackouts & strategic camera placements across all 3 maps', () => {
  const cdNormal = getSabotageCooldownForDifficulty('normal');
  const cdDificil = getSabotageCooldownForDifficulty('dificil');
  const cdPesadilla = getSabotageCooldownForDifficulty('pesadilla');
  assert.ok(cdNormal > cdDificil && cdDificil > cdPesadilla, 'Blackouts must be less frequent on normal than dificil/pesadilla');

  const barrio = generateNeighborhoodMap(77118);
  const selva = generateJungleMap(77119);
  const fac = generateFactoryMap(77120);
  assert.equal(barrio.cameras.length, 12);
  assert.equal(selva.cameras.length, 12);
  assert.equal(fac.cameras.length, 12);
  assert.ok(fac.cameras.some((c) => c.label.toLowerCase().includes('estacionamiento')), 'La Factoría must have a strategic camera watching Estacionamiento');
  assert.ok(fac.cameras.some((c) => c.label.toLowerCase().includes('vestidores')), 'La Factoría must have a strategic camera watching Vestidores');
});

test('El Gigante nerfed short-range vision: cannot see player through building walls or from far away outdoors, and loses aggro when LoS breaks', () => {
  const map = generateNeighborhoodMap(91001);
  const hospital = map.shelters.find((s) => s.id === 'shelter_hospital')!;
  const wallX = hospital.bounds.x;
  const solidWallY = hospital.bounds.y + 48;

  // 1. Quiet player inside hospital behind solid wall -> unalerted El Gigante outside CANNOT see them or smash in
  const indoorPlayer = makeTestPlayer(wallX + 95, solidWallY, 0);
  const giant = createSuperBossState('vecindario');
  giant.active = true;
  giant.activeTimeLeft = 40;
  giant.x = wallX - 80;
  giant.y = solidWallY;
  giant.facing = 0;

  assert.equal(
    canGiantSeePlayer(giant, indoorPlayer, map, 1.0),
    false,
    'El Gigante outside a building MUST NOT see a player through exterior walls'
  );

  let breachedUnalerted = false;
  for (let i = 0; i < 15; i++) {
    updateSuperBoss(giant, indoorPlayer, map, 'normal', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {},
      onShamanCastCurse: () => {},
      onWallBreach: () => {
        breachedUnalerted = true;
      },
    });
  }
  assert.equal(giant.alerted, false, 'Unalerted El Gigante must NOT detect quiet indoor player');
  assert.equal(breachedUnalerted, false, 'Unalerted El Gigante patrolling outside must NOT omnisciently smash into buildings');

  // 2. Outdoors open road: CANNOT see player beyond GIGANTE_VISION_RANGE (e.g. 420px away), DOES see within 210px in front
  const openRoad = map.roads[0];
  const farPlayer = makeTestPlayer(openRoad.x + 80 + GIGANTE_VISION_RANGE + 120, openRoad.y + openRoad.h * 0.5, 0);
  giant.x = openRoad.x + 80;
  giant.y = openRoad.y + openRoad.h * 0.5;
  giant.facing = 0;
  assert.equal(
    canGiantSeePlayer(giant, farPlayer, map, 1.0),
    false,
    'El Gigante must NOT see players from far away outdoors'
  );

  const closePlayer = makeTestPlayer(giant.x + 210, giant.y, 0);
  assert.equal(
    canGiantSeePlayer(giant, closePlayer, map, 1.0),
    true,
    'El Gigante should spot an exposed player directly in front within short vision range'
  );

  const midOutdoorsPlayer = makeTestPlayer(giant.x + 600, giant.y, 0);
  assert.equal(
    canGiantSeePlayer(giant, midOutdoorsPlayer, map, 1.0),
    true,
    'El Gigante should spot an exposed player at 600px outdoors with flashlight on'
  );

  // Flashlight off shrinks El Gigante sight distance further
  closePlayer.flashlightOn = false;
  closePlayer.x = giant.x + Math.round(GIGANTE_VISION_RANGE * 0.9);
  assert.equal(
    canGiantSeePlayer(giant, closePlayer, map, 1.0),
    false,
    'Turning off flashlight must shorten El Gigante detection distance'
  );
});

test('La Factoría bidirectional vent combat isolation: player in duct CANNOT deal OR receive damage from enemies/bosses/companions outside duct', () => {
  const fac = generateFactoryMap(91002);
  const workers = createInitialKillers(fac, 'dificil');
  const outsideWorker = workers[0];
  const ductPursuer = workers[1];
  const vent = fac.vents[0];
  const player = makeTestPlayer(vent.x, vent.y, 0);
  player.inVent = true;
  player.activeVentId = vent.id;

  outsideWorker.floor = 0;
  outsideWorker.x = player.x + 12;
  outsideWorker.y = player.y;
  outsideWorker.inVent = false;
  outsideWorker.state = 'chase';

  // Player in vent CANNOT damage outside worker (neither melee nor projectile fired from vent)
  assert.equal(canPlayerDamageKiller(player, outsideWorker, fac), false);
  assert.equal(canPlayerDamageKiller(player, outsideWorker, fac, true), false);
  // Outside worker CANNOT damage player in vent
  assert.equal(canKillerHitPlayer(outsideWorker, player, fac), false);

  // Player OUTSIDE vent also CANNOT damage a worker currently crawling INSIDE a vent
  player.inVent = false;
  ductPursuer.floor = 0;
  ductPursuer.x = player.x + 12;
  ductPursuer.y = player.y;
  ductPursuer.inVent = true;
  ductPursuer.activeVentId = vent.id;
  assert.equal(canPlayerDamageKiller(player, ductPursuer, fac), false);
  assert.equal(canPlayerDamageKiller(player, ductPursuer, fac, false), false);

  // Player inside duct CANNOT attack or damage any enemy — must exit duct first!
  player.inVent = true;
  assert.equal(canPlayerDamageKiller(player, ductPursuer, fac), false);
  assert.equal(canKillerHitPlayer(ductPursuer, player, fac), true);

  // Super-boss (Camioneta) and betrayed companion outside duct CANNOT damage player inside Factoría vent!
  const truck = createSuperBossState('factoria');
  truck.active = true;
  truck.activeTimeLeft = 40;
  truck.x = player.x + 6;
  truck.y = player.y;
  truck.attackCooldown = 0;
  let truckHitInVent = false;
  updateSuperBoss(truck, player, fac, 'dificil', 0.1, {
    onWarning: () => {},
    onSpawn: () => {},
    onDespawn: () => {},
    onGiantStomp: () => {},
    onGiantHitPlayer: () => {
      truckHitInVent = true;
    },
    onShamanCastCurse: () => {},
  });
  assert.equal(truckHitInVent, false, 'Super-boss outside duct must NOT damage player inside Factoría vent');

  const comps = createCompanions(1, { x: player.x + 8, y: player.y });
  triggerCompanionBetrayal(comps[0]);
  comps[0].attackCooldown = 0;
  let traitorHitInVent = false;
  updateCompanions({
    companions: comps,
    player,
    killers: [],
    map: fac,
    rng: () => 0.5,
    dt: 0.1,
    onBetrayal: () => {},
    onCompanionDied: () => {},
    onCompanionHitPlayer: () => {
      traitorHitInVent = true;
    },
    onCompanionHelpHitKiller: () => {},
    onEmitNoise: () => {},
  });
  assert.equal(traitorHitInVent, false, 'Betrayed companion outside duct must NOT hit player inside Factoría vent');
});

test('Secret Second Ending Easter Egg: hidden until all 5 optional puzzles are solved across all 3 maps', () => {
  const barrio = generateNeighborhoodMap(91003);
  const selva = generateJungleMap(91004);
  const fac = generateFactoryMap(91005);

  for (const map of [barrio, selva, fac]) {
    assert.ok(map.secretEscape, `${map.mapId} must define a hidden secretEscape`);
    assert.equal(map.secretEscape.activeThisSession, false, 'Secret exit starts hidden before all 5 puzzles are solved');
    assert.equal(map.secretEscape.unlocked, false, 'Secret exit starts locked before all 5 puzzles are solved');
  }

  const player = makeTestPlayer(barrio.playerSpawn.x, barrio.playerSpawn.y, 0);
  assert.equal(isSecretEscapeReady(player), false);

  player.hasCircuitsSolved = true;
  player.hasKeypadSolved = true;
  player.hasWiresSolved = true;
  player.hasSequenceSolved = true;
  assert.equal(isSecretEscapeReady(player), false, '4/5 puzzles must NOT unlock secret ending yet');

  player.hasFrequencySolved = true;
  assert.equal(isSecretEscapeReady(player), true, 'Completing all 5/5 puzzles unlocks the hidden Second Ending!');
});

test('Unpredictable Match Director: rolls distinct match twists and triggers live chaos events (airdrops, decoy sirens, etc.)', () => {
  assert.ok(MATCH_TWISTS.length >= 6, 'Must have at least 6 unpredictable match twists');
  const seenTwists = new Set<string>();
  for (let i = 0; i < 6; i++) {
    const twist = rollMatchTwist(() => i / 6);
    seenTwists.add(twist.id);
  }
  assert.equal(seenTwists.size, 6, 'rollMatchTwist must cover all match twists across rolls');

  const map = generateNeighborhoodMap(91006);
  const player = makeTestPlayer(map.playerSpawn.x, map.playerSpawn.y, 0);
  const killers = createInitialKillers(map, 'normal');
  const supplyDrops: SupplyDrop[] = [];

  // Deterministic rng returning 0 -> picks 'airdrop' first from CHAOS_EVENT_POOL
  const director = createChaosDirectorState(() => 0.2);
  director.nextEventIn = 0.05;
  let startedEventId: string | null = null;
  let spawnedDrop: SupplyDrop | null = null;

  stepChaosDirector(director, map, player, killers, supplyDrops, () => 0.0, 0.1, 10, {
    onEventStart: (ev) => {
      startedEventId = ev.id;
    },
    onEventEnd: () => {},
    onSupplyDropSpawned: (drop) => {
      spawnedDrop = drop;
    },
    onDecoySiren: () => {},
  });

  assert.equal(startedEventId, 'airdrop');
  assert.ok(spawnedDrop !== null, 'Airdrop event must spawn a collectible SupplyDrop crate');
  assert.equal(supplyDrops.length, 1);
  assert.ok(
    killers.some((k) => k.state === 'investigate'),
    'Airdrop flare must lure nearby killers toward the drop for risk/reward tension'
  );

  // Collecting the supply drop grants gear & marks it collected
  const medkitsBefore = player.medkits;
  collectSupplyDrop(supplyDrops[0], player);
  assert.equal(supplyDrops[0].collected, true);
  assert.ok(player.medkits >= medkitsBefore + 1);
  assert.equal(player.hasPistol, true);

  // Force event expiration and trigger next event (decoy_siren when rng -> 0.0 since 'airdrop' is excluded!)
  let endedEvent = false;
  let sirenFired = false;
  director.activeEvent!.timeLeft = 0.05;
  stepChaosDirector(director, map, player, killers, supplyDrops, () => 0.0, 0.1, 40, {
    onEventStart: () => {},
    onEventEnd: () => {
      endedEvent = true;
    },
    onSupplyDropSpawned: () => {},
    onDecoySiren: () => {},
  });
  assert.equal(endedEvent, true);
  assert.equal(director.activeEvent, null);

  director.nextEventIn = 0.05;
  stepChaosDirector(director, map, player, killers, supplyDrops, () => 0.0, 0.1, 41, {
    onEventStart: (ev) => {
      startedEventId = ev.id;
    },
    onEventEnd: () => {},
    onSupplyDropSpawned: () => {},
    onDecoySiren: () => {
      sirenFired = true;
    },
  });
  assert.equal(startedEventId, 'decoy_siren', 'Director must avoid immediate event repeat');
  assert.equal(sirenFired, true, 'Decoy siren event must fire callback and alter patrol routes');
});

test('Global Config, Keybind Remapping, Loot Editor, and Player Skins: wheel defaults to weapon switch, remapping swaps conflicts, loot editor filters weapons/items while preserving quest items', () => {
  // 1. Standard default: Mouse Wheel switches weapons, M toggles map
  assert.equal(DEFAULT_KEYBINDS.cycleWeapon, 'Wheel');
  assert.equal(DEFAULT_KEYBINDS.toggleMap, 'KeyM');
  assert.equal(formatBindingLabel('Wheel'), 'RUEDA');
  assert.equal(formatBindingLabel('Mouse0'), 'CLIC IZQ');
  assert.equal(formatBindingLabel('Space'), 'ESPACIO');

  // 2. Remapping with automatic conflict swap
  const remapped = remapActionBinding(DEFAULT_KEYBINDS, 'interact', 'KeyE');
  assert.equal(remapped.interact, 'KeyE');
  const swapped = remapActionBinding(remapped, 'toggleMap', 'Wheel');
  assert.equal(swapped.toggleMap, 'Wheel');
  assert.equal(swapped.cycleWeapon, 'KeyM', 'Swapping an already-used binding must preserve both actions cleanly');

  // 3. Loot Editor filtering across all 3 maps
  const noGunsLoot = {
    ...DEFAULT_LOOT_CONFIG,
    pistol: false,
    shotgun: false,
    rifle: false,
    crossbow: false,
    medkit: false,
    tablet: false,
  };
  for (const map of [generateNeighborhoodMap(3131), generateJungleMap(3232), generateFactoryMap(3333)]) {
    const filtered = filterPickupsByLootConfig(map.pickups, noGunsLoot);
    assert.equal(filtered.some((p) => p.kind === 'pistol' || p.kind === 'ammo'), false);
    assert.equal(filtered.some((p) => p.kind === 'shotgun' || p.kind === 'shotgun_ammo'), false);
    assert.equal(filtered.some((p) => p.kind === 'rifle' || p.kind === 'rifle_ammo'), false);
    assert.equal(filtered.some((p) => p.kind === 'crossbow' || p.kind === 'bolts'), false);
    assert.equal(filtered.some((p) => p.kind === 'medkit' || p.kind === 'tablet_cctv'), false);
    // Melee weapons still enabled must remain
    assert.ok(filtered.some((p) => p.kind === 'bat' || p.kind === 'machete'));
    // Essential escape/mission items must NEVER be removed by Loot Editor
    const origEssential = map.pickups.filter(
      (p) => p.kind === 'escape_part' || p.kind === 'code_note' || p.kind === 'car_key'
    );
    const filtEssential = filtered.filter(
      (p) => p.kind === 'escape_part' || p.kind === 'code_note' || p.kind === 'car_key'
    );
    assert.equal(filtEssential.length, origEssential.length, `${map.mapId} essential mission items must always stay`);
  }

  // Supply drop respects Loot Editor settings too
  const drop: SupplyDrop = {
    id: 'drop_test',
    x: 400,
    y: 400,
    sector: 'NW',
    collected: false,
    spawnedAt: 0,
  };
  const player = makeTestPlayer(400, 400, 0);
  player.medkits = 0;
  collectSupplyDrop(drop, player, noGunsLoot);
  assert.equal(player.hasPistol, false, 'Disabled pistol must not be granted by supply drop');
  assert.equal(player.medkits, 0, 'Disabled medkit must not be granted by supply drop');

  // 4. Skins (12 playable skins) & malformed storage normalization
  assert.ok(PLAYER_SKINS.length >= 12, 'Must include at least 12 distinct survivor skins');
  assert.equal(getPlayerSkin('hazard').name, 'Riesgo Bio');
  assert.equal(getPlayerSkin('cyber').name, 'Neón');
  assert.equal(getPlayerSkin('shadow').name, 'Sombra');
  assert.equal(getPlayerSkin('firefighter').name, 'Bombero');
  assert.equal(getPlayerSkin('nonexistent_skin').id, 'survivor');
  const norm = normalizeGlobalConfig({
    keybinds: { interact: 'KeyF', moveUp: 123 },
    loot: { rifle: false, bat: 'bad' },
    skinId: 'crimson',
  });
  assert.equal(norm.keybinds.interact, 'KeyF');
  assert.equal(norm.keybinds.moveUp, 'KeyW');
  assert.equal(norm.loot.rifle, false);
  assert.equal(norm.loot.bat, true);
  assert.equal(norm.skinId, 'crimson');
  assert.equal(norm.showIntroCinematic, true);
});

test('Destello weapon: launches sky-flare, blinds ALL enemies and ALL 3 super-bosses (Gigante, Chamán, Camioneta) for 10 seconds, spawns on all maps & respects Loot Editor', () => {
  const map = generateNeighborhoodMap(5511);
  const navGrid = buildNavGrid(map, 120);
  const player = makeTestPlayer(map.playerSpawn.x, map.playerSpawn.y, 0);
  player.hasFlash = true;
  player.flashCharges = 2;
  assert.equal(selectWeaponSlot(player, 'flash').switched, true);
  assert.equal(player.equippedWeapon, 'flash');

  const killers = createInitialKillers(map, 'normal').slice(0, 2);
  killers[0].x = player.x + 60;
  killers[0].y = player.y;
  killers[0].floor = 0;
  killers[0].state = 'chase';
  killers[0].facing = Math.PI;

  const giant = createSuperBossState('vecindario');
  giant.active = true;
  giant.activeTimeLeft = 40;
  giant.x = player.x + 75;
  giant.y = player.y;
  giant.alerted = true;
  giant.chaseMemoryTimer = 5;

  // Before Destello, enemies and Giant can see the player right in front of them
  assert.equal(canKillerSeePlayer(killers[0], player, map, 1), true);
  assert.equal(canGiantSeePlayer(giant, player, map, 1), true);

  // Fire Destello -> consumes 1 charge, sets 10s blind timer, strips chase/alert immediately
  const res = launchDestello(player, killers, giant);
  assert.equal(res.launched, true);
  assert.equal(res.remaining, 1);
  assert.equal(player.enemyBlindTimer, DESTELLO_BLIND_SEC);
  assert.equal(DESTELLO_BLIND_SEC, 10);
  assert.equal(killers[0].state, 'search', 'Blinded killer must drop active chase into disoriented search');
  assert.equal(giant.alerted, false, 'Blinded Giant must lose alert lock');

  // While blinded, NEITHER killers NOR any of the 3 super-bosses can see or hit the player!
  assert.equal(canKillerSeePlayer(killers[0], player, map, 1), false);
  assert.equal(canGiantSeePlayer(giant, player, map, 1), false);

  let bossHitPlayer = false;
  let shamanCursed = false;
  for (const mapKind of ['vecindario', 'selva', 'factoria'] as const) {
    const m =
      mapKind === 'vecindario'
        ? map
        : mapKind === 'selva'
          ? generateJungleMap(5512)
          : generateFactoryMap(5513);
    const boss = createSuperBossState(mapKind);
    boss.active = true;
    boss.activeTimeLeft = 35;
    boss.x = player.x + 18;
    boss.y = player.y;
    boss.floor = 0;
    boss.attackCooldown = 0;
    updateSuperBoss(boss, player, m, 'dificil', 0.1, {
      onWarning: () => {},
      onSpawn: () => {},
      onDespawn: () => {},
      onGiantStomp: () => {},
      onGiantHitPlayer: () => {
        bossHitPlayer = true;
      },
      onShamanCastCurse: () => {
        shamanCursed = true;
      },
    });
    assert.equal(boss.alerted, false, `${boss.kind} must stay blinded during Destello`);
  }
  assert.equal(bossHitPlayer, false, 'Blinded super-bosses must not strike player');
  assert.equal(shamanCursed, false, 'Blinded Chamán must not cast curses');

  // Regular killers also stay blind during updateKillers
  let playerHit = false;
  updateKillers({
    map,
    navGrid,
    player,
    killers,
    noiseRipples: [],
    sectorPower: { NW: true, NE: true, SW: true, SE: true },
    speedMult: 1,
    visionMult: 1,
    difficulty: 'dificil',
    dt: 0.1,
    onEmitNoise: () => {},
    onDoorSmash: () => {},
    onBreakerSabotage: () => {},
    onPlayerHit: () => {
      playerHit = true;
    },
    onKillerAlert: () => {},
  });
  assert.equal(playerHit, false);

  // All 3 maps spawn Destello pickups & Loot Editor can disable it
  for (const m of [generateNeighborhoodMap(601), generateJungleMap(602), generateFactoryMap(603)]) {
    assert.ok(m.pickups.some((p) => p.kind === 'flash'), `${m.mapId} must spawn Destello`);
    const filtered = filterPickupsByLootConfig(m.pickups, { ...DEFAULT_LOOT_CONFIG, flash: false });
    assert.equal(filtered.some((p) => p.kind === 'flash'), false);
  }
});

test('Mateo companion traitor tell: loyal survivor Mateo is spotted and damaged by enemies & never betrays; traitor Mateo is ignored by enemies & betrays', () => {
  const map = generateNeighborhoodMap(7744);
  const navGrid = buildNavGrid(map, 120);
  const player = makeTestPlayer(3200, 3200, 0);

  // Create 2 companions: force Mateo to be loyal survivor (willBetray=false) and Elena to be secret traitor (willBetray=true)
  const comps = createCompanions(2, { x: 1600, y: 3600 });
  const loyalMateo = comps[0];
  loyalMateo.willBetray = false;
  loyalMateo.x = 1600;
  loyalMateo.y = 3600;
  loyalMateo.hp = 100;

  const traitorElena = comps[1];
  traitorElena.willBetray = true;
  traitorElena.betrayalTimer = 0.05;
  traitorElena.x = 1620;
  traitorElena.y = 3600;
  traitorElena.hp = 100;

  const killer = createInitialKillers(map, 'normal')[0];
  killer.x = 1608;
  killer.y = 3600;
  killer.floor = 0;
  killer.facing = 0;
  killer.attackCooldown = 0;

  // 1. Visibility tell: killer sees loyal Mateo, but COMPLETELY ignores secret traitor Elena!
  assert.equal(canKillerSeeCompanion(killer, loyalMateo, map, 1, false), true, 'Enemies must see loyal survivor Mateo');
  assert.equal(canKillerSeeCompanion(killer, traitorElena, map, 1, false), false, 'Enemies must ignore secret traitor companion');

  // 2. Combat tell: updateKillers attacks & damages loyal Mateo, never traitor Elena
  const hitNames: string[] = [];
  updateKillers({
    map,
    navGrid,
    player,
    killers: [killer],
    companions: [loyalMateo, traitorElena],
    noiseRipples: [],
    sectorPower: { NW: true, NE: true, SW: true, SE: true },
    speedMult: 1,
    visionMult: 1,
    difficulty: 'normal',
    dt: 0.05,
    onEmitNoise: () => {},
    onDoorSmash: () => {},
    onBreakerSabotage: () => {},
    onPlayerHit: () => {},
    onKillerAlert: () => {},
    onCompanionHit: (_k, c, dmg) => {
      hitNames.push(c.name);
      damageCompanion(c, dmg);
    },
  });
  assert.ok(hitNames.includes('Mateo'), 'Killer must inflict damage on loyal survivor Mateo');
  assert.equal(hitNames.includes('Elena'), false, 'Killer must never damage secret traitor');
  assert.ok(loyalMateo.hp < 100, 'Loyal Mateo HP must drop when hit');
  assert.equal(traitorElena.hp, 100, 'Secret traitor HP must remain untouched by enemies');

  // 3. Betrayal logic: loyal Mateo NEVER betrays even after betrayalTimer reaches 0; traitor Elena DOES betray
  loyalMateo.betrayalTimer = 0.01;
  const betrayedNames: string[] = [];
  updateCompanions({
    companions: [loyalMateo, traitorElena],
    player,
    killers: [],
    map,
    rng: () => 0.1,
    dt: 0.2,
    onBetrayal: (c) => betrayedNames.push(c.name),
    onCompanionDied: () => {},
    onCompanionHitPlayer: () => {},
    onCompanionHelpHitKiller: () => {},
    onEmitNoise: () => {},
  });
  assert.equal(loyalMateo.betrayed, false, 'Loyal survivor Mateo must NEVER betray player');
  assert.equal(traitorElena.betrayed, true, 'Secret traitor must betray when timer expires');
  assert.deepEqual(betrayedNames, ['Sofía']);
});

test('Gamepad polling: applies deadzones, 360 aim stick, and clean edge-triggered actions', () => {
  const tracker = createGamepadTracker();
  const makeButtons = (pressedIndices: number[]) =>
    Array.from({ length: 16 }, (_, idx) => ({
      pressed: pressedIndices.includes(idx),
      value: pressedIndices.includes(idx) ? 1 : 0,
    }));

  // Frame 1: Left stick inside deadzone, Right stick aiming right, RT(7) + A(0) + RB(5) + Start(9) pressed
  const gp1 = {
    connected: true,
    id: 'Xbox Wireless Controller',
    axes: [0.05, -0.04, 0.9, 0.0],
    buttons: makeButtons([0, 5, 7, 9]),
  };
  const snap1 = pollGamepadSnapshot([gp1], tracker);
  assert.equal(snap1.connected, true);
  assert.equal(snap1.moveX, 0);
  assert.equal(snap1.moveY, 0);
  assert.equal(snap1.hasAimInput, true);
  assert.ok(snap1.aimX > 0.7);
  assert.equal(snap1.interactJustPressed, true);
  assert.equal(snap1.attackJustPressed, true);
  assert.equal(snap1.nextWeaponJustPressed, true);
  assert.equal(snap1.pauseJustPressed, true);

  // Frame 2: Same buttons still held -> edge-triggered flags must NOT refire, Left stick moves up-right
  const gp2 = {
    connected: true,
    id: 'Xbox Wireless Controller',
    axes: [0.85, -0.5, 0, 0],
    buttons: makeButtons([0, 5, 7, 9]),
  };
  const snap2 = pollGamepadSnapshot([gp2], tracker);
  assert.ok(snap2.moveX > 0.5 && snap2.moveY < -0.2);
  assert.equal(snap2.interactHeld, true);
  assert.equal(snap2.interactJustPressed, false);
  assert.equal(snap2.attackJustPressed, false);
  assert.equal(snap2.pauseJustPressed, false);
});

test('Pre-map story cinematics, showIntroCinematic toggle, and Bengala rename', () => {
  for (const mapId of ['vecindario', 'selva', 'factoria'] as const) {
    const story = getMapIntroStory(mapId);
    assert.equal(story.mapId, mapId);
    assert.equal(story.slides.length, 3, `${mapId} story must have 3 cinematic slides`);
    assert.ok(story.objectiveSummary.length > 10);
  }

  const disabledCine = normalizeGlobalConfig({ showIntroCinematic: false });
  assert.equal(disabledCine.showIntroCinematic, false);

  const bengalaMeta = LOOT_EDITOR_META.find((m) => m.key === 'map_light')!;
  assert.equal(bengalaMeta.label, 'Bengala');

  const p = makeTestPlayer(100, 100, 0);
  p.mapLightCharges = 1;
  const invRes = useInventoryItem(p, 'map_light');
  assert.equal(invRes.activatedMapLight, true);
  assert.ok(invRes.banner?.includes('Bengala'), 'Inventory banner must use renamed item Bengala');
});

test('SpatialWallIndex: fast grid collision, LoS, melee path, raycast & carveWallBreach invalidation', () => {
  for (const map of [generateNeighborhoodMap(1337), generateJungleMap(1337), generateFactoryMap(1337)]) {
    const idx = prebuildSpatialWallIndex(map.walls);
    assert.ok(idx.cols >= 40 && idx.rows >= 30, `${map.mapId} spatial index covers full world`);

    // Pick a long Floor-0 horizontal building wall and verify LoS/melee/collision block across it
    const wall = map.walls.find((w) => w.floor === 0 && w.blocksLight && w.w >= 140 && w.h <= 24);
    assert.ok(wall, `${map.mapId} should have a Floor-0 building wall`);

    const midX = wall.x + wall.w * 0.5;
    const northY = wall.y - 40;
    const southY = wall.y + wall.h + 40;

    assert.equal(hasLineOfSight(midX, northY, midX, southY, map.walls, map.doorways, 0), false);
    assert.equal(hasUnobstructedMeleePath(midX, northY, midX, southY, map.walls, map.doorways, 0), false);

    const rayHit = castLightRay(midX, northY, Math.PI * 0.5, 160, map.walls, map.doorways, 0);
    assert.ok(rayHit.y <= wall.y + 1, 'Light ray must stop at wall edge');

    const actor = { x: midX, y: wall.y + wall.h * 0.5, vx: 0, vy: 0, radius: 14, floor: 0 as const };
    const hit = resolveEntityAgainstWorld(actor, map.walls, map.doorways, map.width, map.height);
    assert.equal(hit, true, 'Entity overlapping wall must collide via SpatialWallIndex');

    // Carve breach through the wall and verify SpatialWallIndex invalidates immediately
    const carved = carveWallBreach(map.walls, wall.id, midX, wall.y + wall.h * 0.5, 80);
    assert.equal(carved, true);
    assert.equal(
      hasLineOfSight(midX, northY, midX, southY, map.walls, map.doorways, 0),
      true,
      'LoS must pass straight through carved breach after spatial index invalidation'
    );
    assert.equal(
      hasUnobstructedMeleePath(midX, northY, midX, southY, map.walls, map.doorways, 0),
      true,
      'Melee path must pass through carved breach'
    );
  }
});

test('Rasterized buildNavGrid & zero-GC binary-heap findNavPath are fast and accurate', () => {
  for (const map of [generateNeighborhoodMap(4242), generateJungleMap(4242), generateFactoryMap(4242)]) {
    const t0 = performance.now();
    const grid = buildNavGrid(map, 120);
    const elapsedMs = performance.now() - t0;
    assert.ok(elapsedMs < 25, `${map.mapId} rasterized buildNavGrid should complete quickly (took ${elapsedMs.toFixed(2)}ms)`);
    assert.ok(grid.blocked.some((v) => v === 1), `${map.mapId} navGrid should mark wall cells blocked`);

    const path = findNavPath(grid, map.playerSpawn.x, map.playerSpawn.y, map.width * 0.5, map.height * 0.5, 220);
    assert.ok(path.length > 0, `${map.mapId} zero-GC A* must return a valid waypoint list`);
  }
});

test('movePlayerInVent: La Factoría Ducto Cámaras moves freely left, down, and right without getting stuck', () => {
  const map = generateFactoryMap(7777);
  const camVent = map.vents.find((v) => v.id === 'vent_camaras');
  assert.ok(camVent, 'vent_camaras must exist in La Factoría');

  // Test starting exactly on the junction and at slightly offset positions, pressing LEFT (-1, 0)
  for (const [ox, oy] of [
    [0, 0],
    [5, 0],
    [0, 5],
    [-3, 1],
  ]) {
    const p = makeTestPlayer(camVent.x + ox, camVent.y + oy, 0);
    p.inVent = true;
    for (let i = 0; i < 60; i++) {
      movePlayerInVent(p, map, -1, 0, 1 / 60);
    }
    assert.ok(
      p.x < camVent.x - 150,
      `From offset (${ox},${oy}) pressing LEFT must travel along west duct (ended at x=${p.x.toFixed(1)})`
    );
  }

  // Test pressing RIGHT (1, 0)
  {
    const p = makeTestPlayer(camVent.x, camVent.y, 0);
    p.inVent = true;
    for (let i = 0; i < 60; i++) {
      movePlayerInVent(p, map, 1, 0, 1 / 60);
    }
    assert.ok(p.x > camVent.x + 150, `Pressing RIGHT must travel along east duct (ended at x=${p.x.toFixed(1)})`);
  }

  // Test pressing DOWN (0, 1)
  {
    const p = makeTestPlayer(camVent.x, camVent.y, 0);
    p.inVent = true;
    for (let i = 0; i < 60; i++) {
      movePlayerInVent(p, map, 0, 1, 1 / 60);
    }
    assert.ok(p.y > camVent.y + 150, `Pressing DOWN must travel along south duct (ended at y=${p.y.toFixed(1)})`);
  }
});






