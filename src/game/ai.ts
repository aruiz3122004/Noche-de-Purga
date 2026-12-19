import {
  Companion,
  DifficultyLevel,
  Doorway,
  FloorLevel,
  Killer,
  KillerArchetype,
  MapId,
  NoiseRipple,
  Player,
  PowerBreaker,
  Staircase,
  Vec2,
  WorldMap,
} from './types';
import {
  clamp,
  dist,
  hasLineOfSight,
  lerpAngle,
  normalizeAngle,
  pointInRect,
  resolveActorPropCollision,
  resolveEntityAgainstWorld,
} from './physics';
import { findNearestVentNode } from './systems';

// Escalated full-world enemy cap for 10000x7500 maps (Factoría = 18 max, 14 initial!)
export const MAX_KILLERS = 16;
export const INITIAL_KILLER_COUNT = 12;
export const RESPAWN_COOLDOWN_SEC = 24;
export const REINFORCE_INTERVAL_SEC = 16;

export function getMaxKillersForMap(mapId: MapId): number {
  return mapId === 'factoria' ? 18 : MAX_KILLERS;
}

export function getInitialKillerCountForMap(mapId: MapId): number {
  return mapId === 'factoria' ? 14 : INITIAL_KILLER_COUNT;
}

export interface NavGrid {
  cellSize: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

export interface KillerSpawnerState {
  respawnQueue: number[];
  reinforceTimer: number;
  spawnCounter: number;
}

export interface KillerUpdateContext {
  map: WorldMap;
  navGrid: NavGrid;
  player: Player;
  killers: Killer[];
  companions?: Companion[];
  noiseRipples: NoiseRipple[];
  sectorPower: Record<string, boolean>;
  speedMult: number;
  visionMult: number;
  difficulty: DifficultyLevel;
  dt: number;
  onEmitNoise: (x: number, y: number, floor: FloorLevel, maxRadius: number, source: NoiseRipple['source']) => void;
  onDoorSmash: (door: Doorway, killer: Killer, destroyed: boolean) => void;
  onBreakerSabotage: (breaker: PowerBreaker, killer: Killer) => void;
  onPlayerHit: (killer: Killer, damage: number, knockX: number, knockY: number) => void;
  onCompanionHit?: (killer: Killer, comp: Companion, damage: number) => void;
  onKillerAlert: (killer: Killer) => void;
  onCastSpell?: (caster: Killer, angle: number) => void;
}

interface KillerBlueprint {
  name: string;
  archetype: KillerArchetype;
  category: Killer['category'];
  spawn: Vec2;
  patrol: Vec2[];
  baseSpeed: number;
  chaseSpeed: number;
  maxHp: number;
  visionRange: number;
  visionHalfAngle: number;
  hearingMultiplier: number;
}

// 14 Vecindario Masked Killers across the 8400x6300 city district
const CITY_KILLER_ROSTER: KillerBlueprint[] = [
  {
    name: 'El Sonriente',
    archetype: 'sonriente',
    category: 'killer',
    spawn: { x: 4200, y: 2210 },
    patrol: [{ x: 4200, y: 3150 }, { x: 2245, y: 3150 }, { x: 2245, y: 615 }, { x: 4200, y: 615 }],
    baseSpeed: 124, chaseSpeed: 198, maxHp: 110, visionRange: 390, visionHalfAngle: 0.7, hearingMultiplier: 1.3,
  },
  {
    name: 'El Carnicero',
    archetype: 'carnicero',
    category: 'killer',
    spawn: { x: 5020, y: 2210 },
    patrol: [{ x: 6145, y: 2210 }, { x: 6145, y: 4670 }, { x: 4200, y: 4670 }, { x: 4200, y: 2210 }],
    baseSpeed: 110, chaseSpeed: 178, maxHp: 160, visionRange: 345, visionHalfAngle: 0.62, hearingMultiplier: 1.18,
  },
  {
    name: 'La Sombra',
    archetype: 'sombra',
    category: 'killer',
    spawn: { x: 1680, y: 2210 },
    patrol: [{ x: 590, y: 2210 }, { x: 590, y: 615 }, { x: 2245, y: 615 }, { x: 2245, y: 2210 }],
    baseSpeed: 136, chaseSpeed: 212, maxHp: 90, visionRange: 370, visionHalfAngle: 0.76, hearingMultiplier: 1.5,
  },
  {
    name: 'El Vigía',
    archetype: 'vigia',
    category: 'killer',
    spawn: { x: 7790, y: 1360 },
    patrol: [{ x: 7790, y: 615 }, { x: 7790, y: 3150 }, { x: 7790, y: 4670 }, { x: 6145, y: 3150 }],
    baseSpeed: 120, chaseSpeed: 218, maxHp: 115, visionRange: 495, visionHalfAngle: 0.5, hearingMultiplier: 1.12,
  },
  {
    name: 'El Verdugo',
    archetype: 'verdugo',
    category: 'killer',
    spawn: { x: 3240, y: 4670 },
    patrol: [{ x: 2245, y: 4140 }, { x: 4200, y: 4670 }, { x: 5920, y: 4140 }, { x: 5920, y: 1680 }],
    baseSpeed: 126, chaseSpeed: 202, maxHp: 130, visionRange: 375, visionHalfAngle: 0.68, hearingMultiplier: 1.35,
  },
  {
    name: 'El Médico',
    archetype: 'medico',
    category: 'killer',
    spawn: { x: 5000, y: 1740 },
    patrol: [{ x: 4360, y: 1740 }, { x: 5760, y: 1740 }, { x: 5760, y: 615 }, { x: 4360, y: 615 }],
    baseSpeed: 122, chaseSpeed: 198, maxHp: 125, visionRange: 400, visionHalfAngle: 0.68, hearingMultiplier: 1.32,
  },
  {
    name: 'El Payaso',
    archetype: 'payaso',
    category: 'killer',
    spawn: { x: 2880, y: 1660 },
    patrol: [{ x: 2245, y: 1660 }, { x: 4020, y: 1660 }, { x: 4020, y: 615 }, { x: 2245, y: 615 }],
    baseSpeed: 130, chaseSpeed: 206, maxHp: 100, visionRange: 375, visionHalfAngle: 0.72, hearingMultiplier: 1.35,
  },
  {
    name: 'La Muñeca',
    archetype: 'muneca',
    category: 'killer',
    spawn: { x: 5000, y: 4240 },
    patrol: [{ x: 4200, y: 4240 }, { x: 6145, y: 4240 }, { x: 6145, y: 3150 }, { x: 4200, y: 3150 }],
    baseSpeed: 134, chaseSpeed: 212, maxHp: 90, visionRange: 360, visionHalfAngle: 0.78, hearingMultiplier: 1.45,
  },
  {
    name: 'El Cazador',
    archetype: 'cazador',
    category: 'killer',
    spawn: { x: 3480, y: 3150 },
    patrol: [{ x: 2245, y: 3150 }, { x: 4200, y: 3150 }, { x: 4200, y: 4670 }, { x: 2245, y: 4670 }],
    baseSpeed: 132, chaseSpeed: 214, maxHp: 115, visionRange: 440, visionHalfAngle: 0.6, hearingMultiplier: 1.4,
  },
  {
    name: 'El Acechador',
    archetype: 'acechador',
    category: 'killer',
    spawn: { x: 6840, y: 3150 },
    patrol: [{ x: 6145, y: 3150 }, { x: 7790, y: 3150 }, { x: 7790, y: 4670 }, { x: 6145, y: 4670 }],
    baseSpeed: 128, chaseSpeed: 204, maxHp: 110, visionRange: 395, visionHalfAngle: 0.7, hearingMultiplier: 1.4,
  },
  {
    name: 'Cirujano Nocturno',
    archetype: 'medico',
    category: 'killer',
    spawn: { x: 6145, y: 615 },
    patrol: [{ x: 4200, y: 615 }, { x: 6145, y: 615 }, { x: 6145, y: 2210 }, { x: 4200, y: 2210 }],
    baseSpeed: 128, chaseSpeed: 208, maxHp: 120, visionRange: 405, visionHalfAngle: 0.68, hearingMultiplier: 1.38,
  },
  {
    name: 'Sargento Máscara',
    archetype: 'verdugo',
    category: 'killer',
    spawn: { x: 590, y: 615 },
    patrol: [{ x: 590, y: 615 }, { x: 2245, y: 615 }, { x: 2245, y: 3150 }, { x: 590, y: 3150 }],
    baseSpeed: 130, chaseSpeed: 206, maxHp: 135, visionRange: 385, visionHalfAngle: 0.68, hearingMultiplier: 1.38,
  },
  {
    name: 'Risa Hueca',
    archetype: 'payaso',
    category: 'killer',
    spawn: { x: 4200, y: 5680 },
    patrol: [{ x: 2245, y: 5680 }, { x: 6145, y: 5680 }, { x: 6145, y: 4670 }, { x: 2245, y: 4670 }],
    baseSpeed: 132, chaseSpeed: 210, maxHp: 105, visionRange: 385, visionHalfAngle: 0.72, hearingMultiplier: 1.4,
  },
  {
    name: 'Bestia del Este',
    archetype: 'carnicero',
    category: 'killer',
    spawn: { x: 7790, y: 4670 },
    patrol: [{ x: 7790, y: 4670 }, { x: 7790, y: 2210 }, { x: 6145, y: 2210 }, { x: 6145, y: 4670 }],
    baseSpeed: 120, chaseSpeed: 194, maxHp: 165, visionRange: 375, visionHalfAngle: 0.64, hearingMultiplier: 1.28,
  },
  // Expanded 10000x7500 Eastern & Southern District Killers (15..16)
  {
    name: 'El Carpintero',
    archetype: 'verdugo',
    category: 'killer',
    spawn: { x: 8920, y: 2450 },
    patrol: [{ x: 8820, y: 1200 }, { x: 8820, y: 4680 }, { x: 7790, y: 4680 }, { x: 7790, y: 1200 }],
    baseSpeed: 132, chaseSpeed: 214, maxHp: 140, visionRange: 415, visionHalfAngle: 0.7, hearingMultiplier: 1.42,
  },
  {
    name: 'Sombra del Puente',
    archetype: 'acechador',
    category: 'killer',
    spawn: { x: 8400, y: 6250 },
    patrol: [{ x: 4200, y: 6350 }, { x: 8820, y: 6350 }, { x: 8820, y: 3150 }, { x: 6145, y: 5680 }],
    baseSpeed: 136, chaseSpeed: 218, maxHp: 120, visionRange: 420, visionHalfAngle: 0.72, hearingMultiplier: 1.48,
  },
];

// 14 Selva Enemies: ONLY Cultists (spellcasters) & Wild Animals (Jaguars & Wolves) — NO city masked killers!
const JUNGLE_ENEMY_ROSTER: KillerBlueprint[] = [
  {
    name: 'Sectario del Fuego',
    archetype: 'sectario_fuego',
    category: 'cultist',
    spawn: { x: 4200, y: 2240 },
    patrol: [{ x: 4200, y: 3160 }, { x: 2280, y: 3160 }, { x: 2280, y: 660 }, { x: 4200, y: 660 }],
    baseSpeed: 118, chaseSpeed: 186, maxHp: 105, visionRange: 430, visionHalfAngle: 0.72, hearingMultiplier: 1.3,
  },
  {
    name: 'Jaguar Nocturno',
    archetype: 'jaguar',
    category: 'animal',
    spawn: { x: 5020, y: 2240 },
    patrol: [{ x: 6160, y: 2240 }, { x: 6160, y: 4680 }, { x: 4200, y: 4680 }, { x: 4200, y: 2240 }],
    baseSpeed: 146, chaseSpeed: 230, maxHp: 95, visionRange: 380, visionHalfAngle: 0.78, hearingMultiplier: 1.55,
  },
  {
    name: 'Sectario de Sombras',
    archetype: 'sectario_sombra',
    category: 'cultist',
    spawn: { x: 1700, y: 2240 },
    patrol: [{ x: 620, y: 2240 }, { x: 620, y: 660 }, { x: 2280, y: 660 }, { x: 2280, y: 2240 }],
    baseSpeed: 122, chaseSpeed: 192, maxHp: 100, visionRange: 440, visionHalfAngle: 0.74, hearingMultiplier: 1.35,
  },
  {
    name: 'Lobo Salvaje',
    archetype: 'lobo_salvaje',
    category: 'animal',
    spawn: { x: 7800, y: 1400 },
    patrol: [{ x: 7800, y: 660 }, { x: 7800, y: 3160 }, { x: 7800, y: 4680 }, { x: 6160, y: 3160 }],
    baseSpeed: 142, chaseSpeed: 224, maxHp: 85, visionRange: 390, visionHalfAngle: 0.75, hearingMultiplier: 1.6,
  },
  {
    name: 'Acólito del Altar',
    archetype: 'sectario_ritual',
    category: 'cultist',
    spawn: { x: 3260, y: 4680 },
    patrol: [{ x: 2280, y: 4160 }, { x: 4200, y: 4680 }, { x: 5920, y: 4160 }, { x: 5920, y: 1700 }],
    baseSpeed: 120, chaseSpeed: 188, maxHp: 115, visionRange: 420, visionHalfAngle: 0.7, hearingMultiplier: 1.32,
  },
  {
    name: 'Sacerdote del Templo',
    archetype: 'sectario_fuego',
    category: 'cultist',
    spawn: { x: 5000, y: 1760 },
    patrol: [{ x: 4360, y: 1760 }, { x: 5760, y: 1760 }, { x: 5760, y: 660 }, { x: 4360, y: 660 }],
    baseSpeed: 118, chaseSpeed: 188, maxHp: 120, visionRange: 440, visionHalfAngle: 0.7, hearingMultiplier: 1.32,
  },
  {
    name: 'Pantera de la Selva',
    archetype: 'jaguar',
    category: 'animal',
    spawn: { x: 2880, y: 1680 },
    patrol: [{ x: 2280, y: 1680 }, { x: 4020, y: 1680 }, { x: 4020, y: 660 }, { x: 2280, y: 660 }],
    baseSpeed: 148, chaseSpeed: 232, maxHp: 95, visionRange: 390, visionHalfAngle: 0.8, hearingMultiplier: 1.55,
  },
  {
    name: 'Sectario de la Torre',
    archetype: 'sectario_ritual',
    category: 'cultist',
    spawn: { x: 5000, y: 4260 },
    patrol: [{ x: 4200, y: 4260 }, { x: 6160, y: 4260 }, { x: 6160, y: 3160 }, { x: 4200, y: 3160 }],
    baseSpeed: 120, chaseSpeed: 190, maxHp: 110, visionRange: 435, visionHalfAngle: 0.72, hearingMultiplier: 1.35,
  },
  {
    name: 'Lobo Alfa',
    archetype: 'lobo_salvaje',
    category: 'animal',
    spawn: { x: 3480, y: 3160 },
    patrol: [{ x: 2280, y: 3160 }, { x: 4200, y: 3160 }, { x: 4200, y: 4680 }, { x: 2280, y: 4680 }],
    baseSpeed: 144, chaseSpeed: 228, maxHp: 100, visionRange: 400, visionHalfAngle: 0.74, hearingMultiplier: 1.6,
  },
  {
    name: 'Hechicero del Culto',
    archetype: 'sectario_sombra',
    category: 'cultist',
    spawn: { x: 6840, y: 3160 },
    patrol: [{ x: 6160, y: 3160 }, { x: 7800, y: 3160 }, { x: 7800, y: 4680 }, { x: 6160, y: 4680 }],
    baseSpeed: 122, chaseSpeed: 194, maxHp: 110, visionRange: 450, visionHalfAngle: 0.72, hearingMultiplier: 1.38,
  },
  // Reinforcements 11..14
  {
    name: 'Sectario Ceniza',
    archetype: 'sectario_fuego',
    category: 'cultist',
    spawn: { x: 6160, y: 660 },
    patrol: [{ x: 4200, y: 660 }, { x: 6160, y: 660 }, { x: 6160, y: 2240 }, { x: 4200, y: 2240 }],
    baseSpeed: 122, chaseSpeed: 194, maxHp: 115, visionRange: 435, visionHalfAngle: 0.7, hearingMultiplier: 1.35,
  },
  {
    name: 'Jaguar del Pantano',
    archetype: 'jaguar',
    category: 'animal',
    spawn: { x: 620, y: 660 },
    patrol: [{ x: 620, y: 660 }, { x: 2280, y: 660 }, { x: 2280, y: 3160 }, { x: 620, y: 3160 }],
    baseSpeed: 148, chaseSpeed: 232, maxHp: 95, visionRange: 390, visionHalfAngle: 0.78, hearingMultiplier: 1.55,
  },
  {
    name: 'Invocador Oscuro',
    archetype: 'sectario_ritual',
    category: 'cultist',
    spawn: { x: 4200, y: 5700 },
    patrol: [{ x: 2280, y: 5700 }, { x: 6160, y: 5700 }, { x: 6160, y: 4680 }, { x: 2280, y: 4680 }],
    baseSpeed: 122, chaseSpeed: 194, maxHp: 115, visionRange: 440, visionHalfAngle: 0.72, hearingMultiplier: 1.38,
  },
  {
    name: 'Lobo de la Niebla',
    archetype: 'lobo_salvaje',
    category: 'animal',
    spawn: { x: 7800, y: 4680 },
    patrol: [{ x: 7800, y: 4680 }, { x: 7800, y: 2240 }, { x: 6160, y: 2240 }, { x: 6160, y: 4680 }],
    baseSpeed: 146, chaseSpeed: 228, maxHp: 90, visionRange: 400, visionHalfAngle: 0.75, hearingMultiplier: 1.6,
  },
  // Expanded 10000x7500 Eastern & Southern Jungle Enemies (15..16)
  {
    name: 'Brujo del Aserradero',
    archetype: 'sectario_sombra',
    category: 'cultist',
    spawn: { x: 8850, y: 2480 },
    patrol: [{ x: 8850, y: 1200 }, { x: 8850, y: 4680 }, { x: 7800, y: 4680 }, { x: 7800, y: 1200 }],
    baseSpeed: 126, chaseSpeed: 202, maxHp: 120, visionRange: 455, visionHalfAngle: 0.72, hearingMultiplier: 1.42,
  },
  {
    name: 'Jaguar del Abismo',
    archetype: 'jaguar',
    category: 'animal',
    spawn: { x: 8400, y: 6300 },
    patrol: [{ x: 4200, y: 6350 }, { x: 8850, y: 6350 }, { x: 8850, y: 3160 }, { x: 6160, y: 5700 }],
    baseSpeed: 152, chaseSpeed: 238, maxHp: 105, visionRange: 410, visionHalfAngle: 0.8, hearingMultiplier: 1.62,
  },
];

// 18 La Factoría Hostile Workers patrolling in coordinated shifts & gathering intruder clues!
const FACTORY_WORKER_ROSTER: KillerBlueprint[] = [
  {
    name: 'Capataz de Turno',
    archetype: 'capataz',
    category: 'worker',
    spawn: { x: 2560, y: 2020 },
    patrol: [{ x: 2560, y: 2020 }, { x: 5000, y: 2020 }, { x: 5000, y: 3750 }, { x: 2560, y: 3750 }],
    baseSpeed: 134, chaseSpeed: 214, maxHp: 135, visionRange: 450, visionHalfAngle: 0.72, hearingMultiplier: 1.45,
  },
  {
    name: 'Obrero Almacén A',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 3150, y: 1450 },
    patrol: [{ x: 2560, y: 1450 }, { x: 3820, y: 1450 }, { x: 3820, y: 2400 }, { x: 2560, y: 2400 }],
    baseSpeed: 128, chaseSpeed: 206, maxHp: 115, visionRange: 420, visionHalfAngle: 0.7, hearingMultiplier: 1.38,
  },
  {
    name: 'Guardia de Planta',
    archetype: 'guardia_planta',
    category: 'worker',
    spawn: { x: 4960, y: 3550 },
    patrol: [{ x: 4300, y: 3000 }, { x: 5800, y: 3000 }, { x: 5800, y: 4550 }, { x: 4300, y: 4550 }],
    baseSpeed: 136, chaseSpeed: 218, maxHp: 145, visionRange: 470, visionHalfAngle: 0.68, hearingMultiplier: 1.48,
  },
  {
    name: 'Técnico Eléctrico',
    archetype: 'tecnico',
    category: 'worker',
    spawn: { x: 5600, y: 2100 },
    patrol: [{ x: 5000, y: 2020 }, { x: 7440, y: 2020 }, { x: 7440, y: 3750 }, { x: 5000, y: 3750 }],
    baseSpeed: 130, chaseSpeed: 208, maxHp: 110, visionRange: 440, visionHalfAngle: 0.72, hearingMultiplier: 1.42,
  },
  {
    name: 'Obrero Fundición 1',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 6420, y: 1450 },
    patrol: [{ x: 5850, y: 1450 }, { x: 7440, y: 1450 }, { x: 7440, y: 2400 }, { x: 5850, y: 2400 }],
    baseSpeed: 126, chaseSpeed: 204, maxHp: 130, visionRange: 415, visionHalfAngle: 0.68, hearingMultiplier: 1.35,
  },
  {
    name: 'Capataz Fundición',
    archetype: 'capataz',
    category: 'worker',
    spawn: { x: 7440, y: 2020 },
    patrol: [{ x: 7440, y: 740 }, { x: 7440, y: 3750 }, { x: 9120, y: 3750 }, { x: 9120, y: 740 }],
    baseSpeed: 135, chaseSpeed: 216, maxHp: 140, visionRange: 460, visionHalfAngle: 0.7, hearingMultiplier: 1.46,
  },
  {
    name: 'Guardia de Entrada',
    archetype: 'guardia_planta',
    category: 'worker',
    spawn: { x: 1080, y: 3750 },
    patrol: [{ x: 740, y: 2020 }, { x: 740, y: 5480 }, { x: 2560, y: 5480 }, { x: 2560, y: 2020 }],
    baseSpeed: 138, chaseSpeed: 222, maxHp: 145, visionRange: 485, visionHalfAngle: 0.68, hearingMultiplier: 1.5,
  },
  {
    name: 'Obrero Ensamblaje',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 3150, y: 4720 },
    patrol: [{ x: 2560, y: 3750 }, { x: 4300, y: 3750 }, { x: 4300, y: 5480 }, { x: 2560, y: 5480 }],
    baseSpeed: 128, chaseSpeed: 208, maxHp: 120, visionRange: 425, visionHalfAngle: 0.7, hearingMultiplier: 1.4,
  },
  {
    name: 'Técnico Calderas',
    archetype: 'tecnico',
    category: 'worker',
    spawn: { x: 5600, y: 5480 },
    patrol: [{ x: 5000, y: 5480 }, { x: 7440, y: 5480 }, { x: 7440, y: 3750 }, { x: 5000, y: 3750 }],
    baseSpeed: 132, chaseSpeed: 212, maxHp: 115, visionRange: 435, visionHalfAngle: 0.72, hearingMultiplier: 1.44,
  },
  {
    name: 'Obrero Almacén B',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 6420, y: 4720 },
    patrol: [{ x: 5850, y: 3750 }, { x: 7440, y: 3750 }, { x: 7440, y: 5480 }, { x: 5850, y: 5480 }],
    baseSpeed: 130, chaseSpeed: 210, maxHp: 125, visionRange: 425, visionHalfAngle: 0.7, hearingMultiplier: 1.4,
  },
  {
    name: 'Guardia Mantenimiento',
    archetype: 'guardia_planta',
    category: 'worker',
    spawn: { x: 8420, y: 1850 },
    patrol: [{ x: 7440, y: 740 }, { x: 9120, y: 740 }, { x: 9120, y: 3750 }, { x: 7440, y: 3750 }],
    baseSpeed: 136, chaseSpeed: 220, maxHp: 145, visionRange: 475, visionHalfAngle: 0.68, hearingMultiplier: 1.48,
  },
  {
    name: 'Capataz Carpintería',
    archetype: 'capataz',
    category: 'worker',
    spawn: { x: 8420, y: 5300 },
    patrol: [{ x: 7440, y: 3750 }, { x: 9120, y: 3750 }, { x: 9120, y: 6680 }, { x: 7440, y: 6680 }],
    baseSpeed: 135, chaseSpeed: 216, maxHp: 140, visionRange: 460, visionHalfAngle: 0.72, hearingMultiplier: 1.46,
  },
  {
    name: 'Obrero Muelle Sur',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 5000, y: 6680 },
    patrol: [{ x: 2560, y: 6680 }, { x: 7440, y: 6680 }, { x: 7440, y: 5480 }, { x: 2560, y: 5480 }],
    baseSpeed: 130, chaseSpeed: 210, maxHp: 125, visionRange: 430, visionHalfAngle: 0.7, hearingMultiplier: 1.42,
  },
  {
    name: 'Guardia Seguridad CCTV',
    archetype: 'guardia_planta',
    category: 'worker',
    spawn: { x: 2560, y: 740 },
    patrol: [{ x: 740, y: 740 }, { x: 5000, y: 740 }, { x: 5000, y: 2020 }, { x: 740, y: 2020 }],
    baseSpeed: 138, chaseSpeed: 222, maxHp: 145, visionRange: 480, visionHalfAngle: 0.7, hearingMultiplier: 1.5,
  },
  // Reinforcements entering via Entrada Principal (watched by CAM-01!)
  {
    name: 'Refuerzo Soldador',
    archetype: 'obrero',
    category: 'worker',
    spawn: { x: 540, y: 3750 },
    patrol: [{ x: 2560, y: 3750 }, { x: 5000, y: 3750 }, { x: 5000, y: 2020 }, { x: 2560, y: 2020 }],
    baseSpeed: 132, chaseSpeed: 214, maxHp: 125, visionRange: 440, visionHalfAngle: 0.72, hearingMultiplier: 1.44,
  },
  {
    name: 'Jefe de Turno Nocturno',
    archetype: 'capataz',
    category: 'worker',
    spawn: { x: 540, y: 3750 },
    patrol: [{ x: 2560, y: 3750 }, { x: 7440, y: 3750 }, { x: 7440, y: 5480 }, { x: 2560, y: 5480 }],
    baseSpeed: 138, chaseSpeed: 222, maxHp: 150, visionRange: 475, visionHalfAngle: 0.72, hearingMultiplier: 1.5,
  },
  {
    name: 'Inspector de Seguridad',
    archetype: 'guardia_planta',
    category: 'worker',
    spawn: { x: 540, y: 3750 },
    patrol: [{ x: 5000, y: 3750 }, { x: 9120, y: 3750 }, { x: 9120, y: 2020 }, { x: 5000, y: 2020 }],
    baseSpeed: 140, chaseSpeed: 226, maxHp: 150, visionRange: 495, visionHalfAngle: 0.7, hearingMultiplier: 1.55,
  },
  {
    name: 'Técnico de Alarma',
    archetype: 'tecnico',
    category: 'worker',
    spawn: { x: 540, y: 3750 },
    patrol: [{ x: 2560, y: 2020 }, { x: 7440, y: 2020 }, { x: 7440, y: 5480 }, { x: 2560, y: 5480 }],
    baseSpeed: 134, chaseSpeed: 216, maxHp: 120, visionRange: 455, visionHalfAngle: 0.72, hearingMultiplier: 1.46,
  },
];

const PERIMETER_SPAWNS: Vec2[] = [
  { x: 640, y: 660 },
  { x: 4200, y: 660 },
  { x: 8820, y: 660 },
  { x: 8820, y: 3160 },
  { x: 8820, y: 6350 },
  { x: 5000, y: 6350 },
  { x: 2260, y: 6350 },
  { x: 640, y: 5680 },
];

function getRosterForMap(mapId: MapId): KillerBlueprint[] {
  if (mapId === 'factoria') return FACTORY_WORKER_ROSTER;
  return mapId === 'selva' ? JUNGLE_ENEMY_ROSTER : CITY_KILLER_ROSTER;
}

export function createSpawnerState(mapId: MapId = 'vecindario'): KillerSpawnerState {
  return {
    respawnQueue: [],
    reinforceTimer: REINFORCE_INTERVAL_SEC,
    spawnCounter: getInitialKillerCountForMap(mapId),
  };
}

function getDifficultyMultipliers(difficulty: DifficultyLevel): { speed: number; hp: number; vision: number } {
  if (difficulty === 'pesadilla') return { speed: 1.32, hp: 1.4, vision: 1.35 };
  if (difficulty === 'dificil') return { speed: 1.04, hp: 1.0, vision: 1.0 };
  return { speed: 0.72, hp: 0.85, vision: 0.82 };
}

export function getSabotageCooldownForDifficulty(difficulty: DifficultyLevel): number {
  if (difficulty === 'pesadilla') return 24;
  if (difficulty === 'dificil') return 40;
  return 240; // Normal: power almost never goes out
}

export function getInitialSabotageDelay(difficulty: DifficultyLevel): number {
  if (difficulty === 'pesadilla') return 12 + Math.random() * 10;
  if (difficulty === 'dificil') return 22 + Math.random() * 14;
  return 180 + Math.random() * 60;
}

export function getMaxSabotagingKillers(difficulty: DifficultyLevel): number {
  if (difficulty === 'pesadilla') return 3;
  if (difficulty === 'dificil') return 2;
  return 1;
}

function instantiateKiller(
  bp: KillerBlueprint,
  id: string,
  spawnPos: Vec2,
  difficulty: DifficultyLevel
): Killer {
  const mult = getDifficultyMultipliers(difficulty);
  const maxHp = Math.round(bp.maxHp * mult.hp);

  return {
    id,
    name: bp.name,
    archetype: bp.archetype,
    category: bp.category,
    floor: 0,
    x: spawnPos.x,
    y: spawnPos.y,
    vx: 0,
    vy: 0,
    radius: bp.archetype === 'carnicero' ? 18 : bp.category === 'animal' ? 14 : 15,
    facing: Math.atan2(bp.patrol[0].y - spawnPos.y, bp.patrol[0].x - spawnPos.x),
    hp: maxHp,
    maxHp,
    walkCycle: 0,
    baseSpeed: bp.baseSpeed * mult.speed,
    chaseSpeed: bp.chaseSpeed * mult.speed,
    visionRange: bp.visionRange * mult.vision,
    visionHalfAngle: bp.visionHalfAngle,
    hearingMultiplier: bp.hearingMultiplier,
    state: 'patrol',
    stateTimer: 0,
    stunTimer: 0,
    downedTimer: 0,
    patrolPoints: bp.patrol,
    patrolIndex: 0,
    targetPos: null,
    targetDoorId: null,
    targetBreakerId: null,
    attackCooldown: 0,
    spellCooldown: 1.5,
    sabotageCooldown: getInitialSabotageDelay(difficulty),
    stairCooldown: 0,
    windupProgress: 0,
    hitFlash: 0,
    hasAttackToken: false,
    stuckTimer: 0,
    lastPos: { x: spawnPos.x, y: spawnPos.y },
    alertSirenCooldown: 0,
    pathWaypoints: [],
    pathRecalcTimer: 0,
    inVent: false,
    activeVentId: null,
    ownsCarId: null,
    downedByCar: false,
    downedReviveTimer: 0,
    memory: {
      lastSeenPos: null,
      lastSeenFloor: 0,
      lastSeenAge: 999,
      lastHeardPos: null,
      lastHeardFloor: 0,
      lastHeardAge: 999,
      knownBarricadeIds: [],
      checkedShelters: [],
      aggressionBoost: 0,
      sawPlayerHideSpotId: null,
    },
  };
}

export function createInitialKillers(map: WorldMap, difficulty: DifficultyLevel): Killer[] {
  const roster = getRosterForMap(map.mapId);
  const count = getInitialKillerCountForMap(map.mapId);
  const killers = roster.slice(0, count).map((bp, idx) => {
    const k = instantiateKiller(bp, `k_${bp.archetype}_${idx}`, bp.spawn, difficulty);
    // Stagger initial A* pathfinding across the first ~2 seconds to eliminate frame-1 startup lag on mobile
    k.pathRecalcTimer = 0.15 + idx * 0.14;
    return k;
  });

  // Assign random La Factoría parked car owners to distinct workers so killing them drops their car key!
  if (map.cars && map.cars.length > 0 && killers.length > 0) {
    let s = (map.seed ^ 0x9e3779b9) >>> 0;
    const nextRand = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const indices = killers.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(nextRand() * (i + 1));
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    for (let c = 0; c < map.cars.length && c < indices.length; c++) {
      const killer = killers[indices[c]];
      const car = map.cars[c];
      killer.ownsCarId = car.id;
      car.ownerKillerId = killer.id;
    }
  }

  return killers;
}

export function scheduleKillerRespawn(spawner: KillerSpawnerState, cooldown = RESPAWN_COOLDOWN_SEC): void {
  spawner.respawnQueue.push(cooldown);
}

export function stepKillerSpawner(
  killers: Killer[],
  spawner: KillerSpawnerState,
  map: WorldMap,
  player: Player,
  difficulty: DifficultyLevel,
  dt: number
): Killer[] {
  const spawned: Killer[] = [];
  const roster = getRosterForMap(map.mapId);
  const maxCap = getMaxKillersForMap(map.mapId);

  const pickSafeSpawn = (): Vec2 => {
    // In La Factoría, incoming hostile workers enter through Entrada Principal (monitored by CAM-01!)
    if (map.mapId === 'factoria' && map.entranceSpawnPos) {
      return {
        x: map.entranceSpawnPos.x + ((spawner.spawnCounter % 3) - 1) * 28,
        y: map.entranceSpawnPos.y + (((spawner.spawnCounter + 1) % 3) - 1) * 32,
      };
    }
    const farSpawns = PERIMETER_SPAWNS.filter((pt) => dist(pt.x, pt.y, player.x, player.y) >= 1350);
    const pool = farSpawns.length > 0 ? farSpawns : PERIMETER_SPAWNS;
    return pool[spawner.spawnCounter % pool.length];
  };

  for (let i = spawner.respawnQueue.length - 1; i >= 0; i--) {
    spawner.respawnQueue[i] -= dt;
    if (spawner.respawnQueue[i] <= 0) {
      if (killers.length < maxCap) {
        spawner.respawnQueue.splice(i, 1);
        const bp = roster[spawner.spawnCounter % roster.length];
        const pt = pickSafeSpawn();
        const nk = instantiateKiller(bp, `k_${bp.archetype}_${spawner.spawnCounter++}`, pt, difficulty);
        killers.push(nk);
        spawned.push(nk);
      } else {
        spawner.respawnQueue[i] = 5;
      }
    }
  }

  const projectedTotal = killers.length + spawner.respawnQueue.length;
  if (projectedTotal < maxCap) {
    spawner.reinforceTimer -= dt;
    if (spawner.reinforceTimer <= 0) {
      spawner.reinforceTimer = difficulty === 'pesadilla' ? 12 : REINFORCE_INTERVAL_SEC;
      const bp = roster[spawner.spawnCounter % roster.length];
      const pt = pickSafeSpawn();
      const nk = instantiateKiller(bp, `k_${bp.archetype}_${spawner.spawnCounter++}`, pt, difficulty);
      killers.push(nk);
      spawned.push(nk);
    }
  } else {
    spawner.reinforceTimer = REINFORCE_INTERVAL_SEC;
  }

  return spawned;
}

export function buildNavGrid(map: WorldMap, cellSize = 80): NavGrid {
  const cols = Math.ceil(map.width / cellSize);
  const rows = Math.ceil(map.height / cellSize);
  const blocked = new Uint8Array(cols * rows);

  // Rasterize Floor-0 walls into EVERY overlapping grid cell so thin walls are NEVER missed!
  for (let i = 0; i < map.walls.length; i++) {
    const w = map.walls[i];
    if (w.floor !== 0) continue;
    const pad = w.kind === 'car' ? 14 : 12;
    const c0 = clamp(Math.floor((w.x - pad) / cellSize), 0, cols - 1);
    const c1 = clamp(Math.floor((w.x + w.w + pad) / cellSize), 0, cols - 1);
    const r0 = clamp(Math.floor((w.y - pad) / cellSize), 0, rows - 1);
    const r1 = clamp(Math.floor((w.y + w.h + pad) / cellSize), 0, rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        blocked[rowOff + c] = 1;
      }
    }
  }

  // Clear cells intersecting Floor-0 doorway openings so enemies always route cleanly through doors
  for (let i = 0; i < map.doorways.length; i++) {
    const d = map.doorways[i];
    if (d.floor !== 0) continue;
    const c0 = clamp(Math.floor((d.x - 16) / cellSize), 0, cols - 1);
    const c1 = clamp(Math.floor((d.x + d.w + 16) / cellSize), 0, cols - 1);
    const r0 = clamp(Math.floor((d.y - 16) / cellSize), 0, rows - 1);
    const r1 = clamp(Math.floor((d.y + d.h + 16) / cellSize), 0, rows - 1);
    for (let r = r0; r <= r1; r++) {
      const rowOff = r * cols;
      for (let c = c0; c <= c1; c++) {
        blocked[rowOff + c] = 0;
      }
    }
  }

  return { cellSize, cols, rows, blocked };
}

/**
 * Unblocks navigation grid cells around a freshly breached wall hole so AI
 * immediately pathfinds right through the opening!
 */
export function unblockNavGridAt(grid: NavGrid, x: number, y: number, radius = 92): void {
  const minC = clamp(Math.floor((x - radius) / grid.cellSize), 0, grid.cols - 1);
  const maxC = clamp(Math.floor((x + radius) / grid.cellSize), 0, grid.cols - 1);
  const minR = clamp(Math.floor((y - radius) / grid.cellSize), 0, grid.rows - 1);
  const maxR = clamp(Math.floor((y + radius) / grid.cellSize), 0, grid.rows - 1);
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      grid.blocked[r * grid.cols + c] = 0;
    }
  }
}

// Reusable zero-GC scratch buffers and flat binary min-heap for A* pathfinding
let navScratchCap = 0;
let navGScore = new Float32Array(0);
let navCameFrom = new Int32Array(0);
let navSeenGen = new Int32Array(0);
let navClosedGen = new Int32Array(0);
let navSearchGen = 0;
let navHeapIdx = new Int32Array(512);
let navHeapF = new Float32Array(512);

const NAV_DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, 1.41],
  [-1, 1, 1.41],
  [1, -1, 1.41],
  [-1, -1, 1.41],
];

function ensureNavScratch(total: number): number {
  if (total > navScratchCap) {
    navScratchCap = total;
    navGScore = new Float32Array(total);
    navCameFrom = new Int32Array(total);
    navSeenGen = new Int32Array(total);
    navClosedGen = new Int32Array(total);
    navSearchGen = 0;
  }
  navSearchGen++;
  if (navSearchGen >= 0x7ffffff0) {
    navSeenGen.fill(0);
    navClosedGen.fill(0);
    navSearchGen = 1;
  }
  return navSearchGen;
}

function ensureNavHeap(needed: number): void {
  if (needed <= navHeapIdx.length) return;
  const nextCap = Math.max(needed, navHeapIdx.length * 2);
  const nextIdx = new Int32Array(nextCap);
  const nextF = new Float32Array(nextCap);
  nextIdx.set(navHeapIdx);
  nextF.set(navHeapF);
  navHeapIdx = nextIdx;
  navHeapF = nextF;
}

export function findNavPath(
  grid: NavGrid,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  maxExpansions = 420
): Vec2[] {
  if (grid.cols <= 0 || grid.rows <= 0) return [{ x: gx, y: gy }];

  const sc = clamp(Math.floor(sx / grid.cellSize), 0, grid.cols - 1);
  const sr = clamp(Math.floor(sy / grid.cellSize), 0, grid.rows - 1);
  const gc = clamp(Math.floor(gx / grid.cellSize), 0, grid.cols - 1);
  const gr = clamp(Math.floor(gy / grid.cellSize), 0, grid.rows - 1);

  if (sc === gc && sr === gr) return [{ x: gx, y: gy }];

  const total = grid.cols * grid.rows;
  const gen = ensureNavScratch(total);

  const startIdx = sr * grid.cols + sc;
  const goalIdx = gr * grid.cols + gc;
  navSeenGen[startIdx] = gen;
  navGScore[startIdx] = 0;
  navCameFrom[startIdx] = -1;

  let heapSize = 0;
  const startH = Math.hypot(gc - sc, gr - sr);
  navHeapIdx[0] = startIdx;
  navHeapF[0] = startH;
  heapSize = 1;

  let expansions = 0;
  let bestIdx = startIdx;
  let bestH = startH;

  while (heapSize > 0 && expansions < maxExpansions) {
    // Pop minimum f-score node from binary min-heap
    const curIdx = navHeapIdx[0];
    heapSize--;
    if (heapSize > 0) {
      const lastIdx = navHeapIdx[heapSize];
      const lastF = navHeapF[heapSize];
      let pos = 0;
      const halfHeap = heapSize >> 1;
      while (pos < halfHeap) {
        let child = (pos << 1) + 1;
        const right = child + 1;
        if (right < heapSize && navHeapF[right] < navHeapF[child]) {
          child = right;
        }
        if (lastF <= navHeapF[child]) break;
        navHeapIdx[pos] = navHeapIdx[child];
        navHeapF[pos] = navHeapF[child];
        pos = child;
      }
      navHeapIdx[pos] = lastIdx;
      navHeapF[pos] = lastF;
    }

    if (navClosedGen[curIdx] === gen) continue;
    navClosedGen[curIdx] = gen;
    expansions++;

    if (curIdx === goalIdx) {
      bestIdx = goalIdx;
      break;
    }

    const cr = Math.floor(curIdx / grid.cols);
    const cc = curIdx % grid.cols;
    const ch = Math.hypot(gc - cc, gr - cr);
    if (ch < bestH) {
      bestH = ch;
      bestIdx = curIdx;
    }

    const curG = navGScore[curIdx];
    for (let d = 0; d < NAV_DIRS.length; d++) {
      const dc = NAV_DIRS[d][0];
      const dr = NAV_DIRS[d][1];
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (navClosedGen[nIdx] === gen) continue;
      if (grid.blocked[nIdx] && nIdx !== goalIdx) continue;
      // Prevent diagonal corner-cutting straight through thin building walls
      if (dc !== 0 && dr !== 0) {
        if (grid.blocked[cr * grid.cols + nc] || grid.blocked[nr * grid.cols + cc]) continue;
      }

      const tentativeG = curG + NAV_DIRS[d][2];
      if (navSeenGen[nIdx] !== gen || tentativeG < navGScore[nIdx]) {
        navSeenGen[nIdx] = gen;
        navGScore[nIdx] = tentativeG;
        navCameFrom[nIdx] = curIdx;
        const f = tentativeG + Math.hypot(gc - nc, gr - nr);

        ensureNavHeap(heapSize + 1);
        let pos = heapSize++;
        while (pos > 0) {
          const parent = (pos - 1) >> 1;
          if (f >= navHeapF[parent]) break;
          navHeapIdx[pos] = navHeapIdx[parent];
          navHeapF[pos] = navHeapF[parent];
          pos = parent;
        }
        navHeapIdx[pos] = nIdx;
        navHeapF[pos] = f;
      }
    }
  }

  const rev: Vec2[] = [];
  let node = bestIdx;
  let guard = 0;
  while (node !== -1 && node !== startIdx && guard++ < 160) {
    const r = Math.floor(node / grid.cols);
    const c = node % grid.cols;
    rev.push({ x: c * grid.cellSize + grid.cellSize * 0.5, y: r * grid.cellSize + grid.cellSize * 0.5 });
    node = navCameFrom[node];
  }
  rev.reverse();
  if (bestIdx === goalIdx) rev.push({ x: gx, y: gy });
  return rev;
}

export function applyDamageToKiller(
  killer: Killer,
  damage: number,
  knockX: number,
  knockY: number,
  stunDuration: number
): { killed: boolean; stunned: boolean } {
  // Allow finishing off a car-downed (moribundo) enemy with melee or bullets!
  if (killer.state === 'downed' && !killer.downedByCar) return { killed: false, stunned: false };

  killer.hp = Math.max(0, killer.hp - damage);
  killer.hitFlash = 0.24;
  killer.vx += knockX;
  killer.vy += knockY;
  killer.hasAttackToken = false;
  killer.windupProgress = 0;

  if (killer.hp <= 0 || killer.downedByCar) {
    killer.hp = 0;
    killer.state = 'downed';
    killer.downedByCar = false;
    killer.downedReviveTimer = 0;
    killer.inVent = false;
    killer.activeVentId = null;
    killer.stateTimer = 0;
    killer.downedTimer = 0;
    return { killed: true, stunned: false };
  }

  if (stunDuration > 0) {
    killer.state = 'stunned';
    killer.stateTimer = 0;
    killer.stunTimer = Math.max(killer.stunTimer, stunDuration);
    return { killed: false, stunned: true };
  }

  return { killed: false, stunned: false };
}

/**
 * Combat isolation & absolute hiding protection:
 * - Killer and player must be on the same floor.
 * - If the player is hidden (under a bed, closet, locker, or foliage with flashlight off),
 *   NO enemy can hit or damage them — hiding is ALWAYS safe!
 * - In La Factoría: enemies outside/above a ventilation duct CANNOT hit a player inside the duct.
 */
export function canKillerHitPlayer(killer: Killer, player: Player, map: WorldMap): boolean {
  if (killer.state === 'downed') return false;
  if (killer.floor !== player.floor) return false;
  if (player.hidingSpotId !== null || (player.inHidingZone && !player.flashlightOn)) {
    return false;
  }
  if (map.mapId === 'factoria' && killer.inVent !== player.inVent) {
    return false;
  }
  return true;
}

/**
 * Called right when the player enters a hiding spot or ventilation duct.
 * - Hiding spots (bed, closet, locker, bush): 100% SAFE — enemies immediately lose sight and CANNOT
 *   hit the player while hidden (returns empty witnesses and clears sawPlayerHideSpotId).
 * - La Factoría ventilation ducts: only nearby workers with direct sight witness vent entry so they
 *   can crawl into the duct to chase; bosses & outside enemies still cannot hit through the duct.
 */
export function notifyEnemiesOfPlayerHide(
  killers: Killer[],
  boss: {
    kind?: 'gigante' | 'chaman' | 'camioneta';
    active: boolean;
    floor: FloorLevel;
    x: number;
    y: number;
    facing?: number;
    recentlySawPlayerTimer: number;
    sawPlayerHideSpotId: string | null;
  } | null,
  player: Player,
  map: WorldMap,
  visionMult: number
): { witnesses: string[] } {
  const witnesses: string[] = [];

  // Absolute protection for all hiding spots (under beds, closets, lockers, bushes):
  // Clear witness memory on every killer & boss so hiding ALWAYS protects the player!
  if (player.hidingSpotId !== null || (player.inHidingZone && !player.flashlightOn)) {
    for (const k of killers) {
      k.memory.sawPlayerHideSpotId = null;
      if (k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph') {
        k.state = 'search';
        k.stateTimer = 0;
        k.windupProgress = 0;
      }
    }
    if (boss) {
      boss.sawPlayerHideSpotId = null;
      boss.recentlySawPlayerTimer = 0;
    }
    return { witnesses };
  }

  // Only La Factoría vent ducts allow a close witnessing worker to crawl inside the duct
  if (map.mapId === 'factoria' && player.inVent) {
    for (const k of killers) {
      if (k.state === 'downed' || k.floor !== player.floor) continue;
      const d = dist(k.x, k.y, player.x, player.y);
      const los = hasLineOfSight(k.x, k.y, player.x, player.y, map.walls, map.doorways, k.floor);
      const inVisionRange = los && d <= k.visionRange * visionMult * 1.1;
      if (inVisionRange) {
        k.memory.sawPlayerHideSpotId = 'vent';
        k.memory.lastSeenPos = { x: player.x, y: player.y };
        k.memory.lastSeenFloor = player.floor;
        k.memory.lastSeenAge = 0;
        witnesses.push(k.name);
      }
    }
  }

  return { witnesses };
}

/**
 * Emitted when the player finishes the LAST pre-bridge mission!
 * Sends EVERY active enemy converging on the player's building/position.
 * Visual detection still overrides this immediately to 'chase' if any enemy spots the player!
 */
export function triggerFinalMissionGlobalAlert(
  killers: Killer[],
  targetPos: Vec2,
  targetFloor: FloorLevel
): number {
  let alerted = 0;
  for (const k of killers) {
    if (k.state === 'downed') continue;
    k.memory.lastHeardPos = { x: targetPos.x, y: targetPos.y };
    k.memory.lastHeardFloor = targetFloor;
    k.memory.lastHeardAge = 0;
    k.memory.aggressionBoost = Math.max(k.memory.aggressionBoost, 0.42);
    if (k.state !== 'chase' && k.state !== 'flank' && k.state !== 'telegraph' && k.state !== 'attack') {
      k.state = 'investigate';
      k.stateTimer = 0;
      k.targetPos = { x: targetPos.x, y: targetPos.y };
      k.pathRecalcTimer = 0;
    }
    alerted++;
  }
  return alerted;
}

/**
 * La Factoría worker clue-gathering mechanic:
 * Groups of workers inspect intruder clues left behind; at 100% they triangulate
 * the intruder's position and dispatch the 6 closest workers to flush them out!
 */
export function stepFactoryWorkerClues(
  killers: Killer[],
  clues: { x: number; y: number; floor: FloorLevel; collected: boolean }[],
  player: Player,
  currentClueLevel: number,
  dt: number
): { collectedNow: number; triangulated: boolean; clueLevel: number } {
  let collectedNow = 0;
  let clueLevel = Math.max(0, currentClueLevel - 0.55 * dt);

  for (const k of killers) {
    if (k.state === 'downed' || k.category !== 'worker') continue;
    for (const c of clues) {
      if (c.collected || c.floor !== k.floor) continue;
      if (dist(k.x, k.y, c.x, c.y) <= 175) {
        c.collected = true;
        collectedNow++;
        clueLevel = Math.min(100, clueLevel + 20);
        // Nearby worker alerts fellow group members
        k.memory.lastHeardPos = { x: c.x, y: c.y };
        k.memory.lastHeardFloor = c.floor;
        k.memory.lastHeardAge = 0;
      }
    }
  }

  let triangulated = false;
  if (clueLevel >= 100) {
    triangulated = true;
    clueLevel = 24;
    const sorted = killers
      .filter((k) => k.state !== 'downed')
      .sort((a, b) => dist(a.x, a.y, player.x, player.y) - dist(b.x, b.y, player.x, player.y))
      .slice(0, 6);
    for (const w of sorted) {
      w.memory.lastHeardPos = { x: player.x, y: player.y };
      w.memory.lastHeardFloor = player.floor;
      w.memory.lastHeardAge = 0;
      if (w.state !== 'chase' && w.state !== 'telegraph' && w.state !== 'attack') {
        w.state = 'investigate';
        w.stateTimer = 0;
        w.targetPos = { x: player.x, y: player.y };
        w.pathRecalcTimer = 0;
      }
    }
  }

  return { collectedNow, triangulated, clueLevel };
}

export function canKillerSeePlayer(
  killer: Killer,
  player: Player,
  map: WorldMap,
  visionMult: number
): boolean {
  if (player.enemyBlindTimer > 0) return false;
  if (killer.floor !== player.floor) return false;

  // Absolute hiding safety: hidden under bed, closet, locker, or foliage (with light off) -> NEVER spotted!
  if (player.hidingSpotId !== null || (player.inHidingZone && !player.flashlightOn)) {
    return false;
  }

  const d = dist(killer.x, killer.y, player.x, player.y);

  if (player.inVent) {
    if (map.mapId === 'factoria' && killer.memory.sawPlayerHideSpotId === 'vent') {
      const seenRange = Math.max(killer.visionRange * visionMult * 1.15, 380);
      if (d <= 240) return true;
      return d <= seenRange && hasLineOfSight(killer.x, killer.y, player.x, player.y, map.walls, map.doorways, killer.floor);
    }
    return false;
  }

  if (d < killer.radius + player.radius + 18) {
    return hasLineOfSight(killer.x, killer.y, player.x, player.y, map.walls, map.doorways, killer.floor);
  }

  const visFactor = clamp(0.38 + player.visibility * 0.85, 0.34, 1.32);
  const effectiveRange = killer.visionRange * visionMult * visFactor;
  if (d > effectiveRange) return false;

  const angleToPlayer = Math.atan2(player.y - killer.y, player.x - killer.x);
  const angleDiff = Math.abs(normalizeAngle(angleToPlayer - killer.facing));

  const coneAllowance = d < 125 ? Math.max(killer.visionHalfAngle, 1.3) : killer.visionHalfAngle;
  if (angleDiff > coneAllowance) return false;

  return hasLineOfSight(killer.x, killer.y, player.x, player.y, map.walls, map.doorways, killer.floor);
}

/**
 * Enemy vision check against a companion (e.g. Mateo / Elena):
 * - Secret traitors (willBetray === true or betrayed === true) are NEVER targeted or attacked by enemies!
 * - True survivors (willBetray === false) ARE spotted, pursued, and damaged by enemies just like the player.
 */
export function canKillerSeeCompanion(
  killer: Killer,
  comp: Companion,
  map: WorldMap,
  visionMult: number,
  enemiesBlinded = false
): boolean {
  if (enemiesBlinded) return false;
  if (!comp.alive || comp.willBetray || comp.betrayed) return false;
  if (killer.state === 'downed' || killer.floor !== comp.floor) return false;

  const d = dist(killer.x, killer.y, comp.x, comp.y);
  const effectiveRange = killer.visionRange * visionMult * 0.96;
  if (d > effectiveRange) return false;
  if (d <= 125) {
    return hasLineOfSight(killer.x, killer.y, comp.x, comp.y, map.walls, map.doorways, killer.floor);
  }
  const angleToComp = Math.atan2(comp.y - killer.y, comp.x - killer.x);
  const angleDiff = Math.abs(normalizeAngle(angleToComp - killer.facing));
  if (angleDiff > Math.max(killer.visionHalfAngle, 0.95)) return false;
  return hasLineOfSight(killer.x, killer.y, comp.x, comp.y, map.walls, map.doorways, killer.floor);
}

function findBlockingBarricadeAlongRay(
  killer: Killer,
  tx: number,
  ty: number,
  doorways: Doorway[]
): Doorway | null {
  let closest: Doorway | null = null;
  let bestD = 96;
  for (const d of doorways) {
    if (d.floor !== killer.floor || d.barricadeHp <= 0) continue;
    const cx = d.x + d.w * 0.5;
    const cy = d.y + d.h * 0.5;
    const dk = dist(killer.x, killer.y, cx, cy);
    if (dk < bestD) {
      const toTarget = Math.atan2(ty - killer.y, tx - killer.x);
      const toDoor = Math.atan2(cy - killer.y, cx - killer.x);
      if (Math.abs(normalizeAngle(toTarget - toDoor)) < 1.25) {
        bestD = dk;
        closest = d;
      }
    }
  }
  return closest;
}

function findStaircaseNearTarget(target: Vec2, map: WorldMap): Staircase | null {
  for (const s of map.shelters) {
    if (!s.hasSecondFloor) continue;
    if (pointInRect(target.x, target.y, s.bounds)) {
      return map.stairs.find((st) => st.shelterId === s.id) ?? null;
    }
  }
  return null;
}

function findStaircaseForKillerFloor(killer: Killer, map: WorldMap): Staircase | null {
  let best: Staircase | null = null;
  let bestD = Infinity;
  for (const st of map.stairs) {
    const cx = st.x + st.w * 0.5;
    const cy = st.y + st.h * 0.5;
    const d = dist(killer.x, killer.y, cx, cy);
    if (d < bestD) {
      bestD = d;
      best = st;
    }
  }
  return best;
}

function steerSmart(
  killer: Killer,
  tx: number,
  ty: number,
  speed: number,
  map: WorldMap,
  navGrid: NavGrid,
  dt: number,
  pathBudget?: { remaining: number }
): void {
  let aimX = tx;
  let aimY = ty;

  const targetDist = dist(killer.x, killer.y, tx, ty);
  const directLoS =
    targetDist <= 780 &&
    hasLineOfSight(killer.x, killer.y, tx, ty, map.walls, map.doorways, killer.floor);
  if (killer.floor === 0 && !directLoS && targetDist > 105) {
    killer.pathRecalcTimer -= dt;
    if (killer.pathRecalcTimer <= 0 || killer.pathWaypoints.length === 0) {
      if (!pathBudget || pathBudget.remaining > 0 || killer.pathWaypoints.length === 0) {
        killer.pathWaypoints = findNavPath(navGrid, killer.x, killer.y, tx, ty);
        killer.pathRecalcTimer = 0.6;
        if (pathBudget) pathBudget.remaining--;
      } else {
        killer.pathRecalcTimer = 0.02;
      }
    }
    while (
      killer.pathWaypoints.length > 0 &&
      dist(killer.x, killer.y, killer.pathWaypoints[0].x, killer.pathWaypoints[0].y) < 48
    ) {
      killer.pathWaypoints.shift();
    }
    if (killer.pathWaypoints.length > 0) {
      aimX = killer.pathWaypoints[0].x;
      aimY = killer.pathWaypoints[0].y;
    }
  } else {
    killer.pathWaypoints.length = 0;
  }

  const baseAngle = Math.atan2(aimY - killer.y, aimX - killer.x);
  let chosenAngle = baseAngle;

  const probeDist = 56;
  if (
    !hasLineOfSight(
      killer.x,
      killer.y,
      killer.x + Math.cos(baseAngle) * probeDist,
      killer.y + Math.sin(baseAngle) * probeDist,
      map.walls,
      map.doorways,
      killer.floor
    )
  ) {
    // Prefer sliding in the direction closer to the killer's current heading to avoid wall oscillation
    const turnBias = normalizeAngle(killer.facing - baseAngle) >= 0 ? 1 : -1;
    const mags = [0.45, 0.9, 1.35, 1.85, 2.35];
    for (const m of mags) {
      const firstAngle = baseAngle + m * turnBias;
      if (
        hasLineOfSight(
          killer.x,
          killer.y,
          killer.x + Math.cos(firstAngle) * probeDist,
          killer.y + Math.sin(firstAngle) * probeDist,
          map.walls,
          map.doorways,
          killer.floor
        )
      ) {
        chosenAngle = firstAngle;
        break;
      }
      const secondAngle = baseAngle - m * turnBias;
      if (
        hasLineOfSight(
          killer.x,
          killer.y,
          killer.x + Math.cos(secondAngle) * probeDist,
          killer.y + Math.sin(secondAngle) * probeDist,
          map.walls,
          map.doorways,
          killer.floor
        )
      ) {
        chosenAngle = secondAngle;
        break;
      }
    }
  }

  const desiredVx = Math.cos(chosenAngle) * speed;
  const desiredVy = Math.sin(chosenAngle) * speed;
  const accel = 9.0;
  killer.vx += (desiredVx - killer.vx) * Math.min(1, accel * dt);
  killer.vy += (desiredVy - killer.vy) * Math.min(1, accel * dt);
  killer.facing = lerpAngle(killer.facing, chosenAngle, Math.min(1, 10.5 * dt));
}

export function updateKillers(ctx: KillerUpdateContext): void {
  const { map, navGrid, player, killers, noiseRipples, speedMult, visionMult, difficulty, dt } = ctx;
  const dmgMult = difficulty === 'pesadilla' ? 1.45 : difficulty === 'dificil' ? 1.0 : 0.75;
  const isNightmare = difficulty === 'pesadilla';

  let activeTokens = 0;
  let activeSaboteurs = 0;
  for (const k of killers) {
    if (k.hasAttackToken) activeTokens++;
    if (k.state === 'sabotage') activeSaboteurs++;
  }
  const maxSaboteurs = getMaxSabotagingKillers(difficulty);
  const sabCooldownAfter = getSabotageCooldownForDifficulty(difficulty);
  const pathBudget = { remaining: 3 };

  for (const k of killers) {
    if (k.state === 'downed') {
      if (k.hitFlash > 0) k.hitFlash = Math.max(0, k.hitFlash - dt);
      if (k.downedByCar) {
        // Moribundo enemy writhing on the ground after 1st car hit — revives after timer unless hit again!
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vx *= Math.exp(-8 * dt);
        k.vy *= Math.exp(-8 * dt);
        resolveEntityAgainstWorld(k, map.walls, map.doorways, map.width, map.height, 0.05);
        k.downedReviveTimer -= dt;
        if (k.downedReviveTimer <= 0) {
          k.downedByCar = false;
          k.hp = Math.max(25, Math.round(k.maxHp * 0.35));
          k.state = 'search';
          k.stateTimer = 0;
        }
      }
      continue;
    }

    k.stateTimer += dt;
    k.memory.lastSeenAge += dt;
    k.memory.lastHeardAge += dt;
    if (k.attackCooldown > 0) k.attackCooldown = Math.max(0, k.attackCooldown - dt);
    if (k.spellCooldown > 0) k.spellCooldown = Math.max(0, k.spellCooldown - dt);
    if (k.sabotageCooldown > 0) k.sabotageCooldown = Math.max(0, k.sabotageCooldown - dt);
    if (k.stairCooldown > 0) k.stairCooldown = Math.max(0, k.stairCooldown - dt);
    if (k.alertSirenCooldown > 0) k.alertSirenCooldown = Math.max(0, k.alertSirenCooldown - dt);
    if (k.hitFlash > 0) k.hitFlash = Math.max(0, k.hitFlash - dt);

    if (k.state === 'stunned') {
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      k.vx *= Math.exp(-7 * dt);
      k.vy *= Math.exp(-7 * dt);
      if (!k.inVent) {
        resolveEntityAgainstWorld(k, map.walls, map.doorways, map.width, map.height, 0.05);
      }
      k.stunTimer -= dt;
      if (k.stunTimer <= 0) {
        k.state = 'chase';
        k.stateTimer = 0;
      }
      continue;
    }

    // DESTELLO BLINDNESS (10s): Every enemy loses ALL vision, aborts chases/attacks, and stumbles disoriented!
    if (player.enemyBlindTimer > 0) {
      k.memory.sawPlayerHideSpotId = null;
      k.windupProgress = 0;
      k.hasAttackToken = false;
      if (k.state === 'chase' || k.state === 'flank' || k.state === 'telegraph' || k.state === 'attack') {
        k.state = 'search';
        k.stateTimer = 0;
      }
      const wanderAng = k.facing + Math.sin(k.stateTimer * 2.8 + k.x * 0.01) * 1.6 * dt;
      k.facing = wanderAng;
      const blindSpd = k.baseSpeed * 0.36;
      k.vx = Math.cos(k.facing) * blindSpd;
      k.vy = Math.sin(k.facing) * blindSpd;
      k.x = clamp(k.x + k.vx * dt, 90, map.width - 90);
      k.y = clamp(k.y + k.vy * dt, 90, map.height - 90);
      k.walkCycle += Math.hypot(k.vx, k.vy) * dt * 0.1;
      if (!k.inVent) {
        resolveEntityAgainstWorld(k, map.walls, map.doorways, map.width, map.height, 0.04);
      }
      continue;
    }

    // LA FACTORÍA VENT DUCT PURSUIT:
    // If this enemy is currently crawling inside the duct, handle duct pursuit & exit cleanly!
    if (map.mapId === 'factoria' && k.inVent) {
      const ventChaseSpd = k.chaseSpeed * speedMult * 0.86;
      if (player.inVent) {
        // Pursue player directly along the duct network!
        const dInVent = dist(k.x, k.y, player.x, player.y);
        const angToPlayer = Math.atan2(player.y - k.y, player.x - k.x);
        k.facing = lerpAngle(k.facing, angToPlayer, Math.min(1, 10 * dt));
        if (dInVent <= 46 && k.attackCooldown <= 0) {
          k.attackCooldown = 1.05;
          const dmg = Math.round(28 * dmgMult);
          ctx.onPlayerHit(k, dmg, Math.cos(k.facing) * 160, Math.sin(k.facing) * 160);
        } else {
          k.vx = Math.cos(k.facing) * ventChaseSpd;
          k.vy = Math.sin(k.facing) * ventChaseSpd;
          k.x = clamp(k.x + k.vx * dt, 90, map.width - 90);
          k.y = clamp(k.y + k.vy * dt, 90, map.height - 90);
          k.walkCycle += Math.hypot(k.vx, k.vy) * dt * 0.14;
        }
        k.state = 'chase';
      } else {
        // Player left the duct — crawl to the nearest vent grate and exit back onto the factory floor!
        const exitNode = findNearestVentNode(k.x, k.y, 0, map, 99999);
        if (!exitNode || dist(k.x, k.y, exitNode.x, exitNode.y) < 42) {
          k.inVent = false;
          k.activeVentId = null;
          k.state = 'search';
          k.stateTimer = 0;
        } else {
          const ang = Math.atan2(exitNode.y - k.y, exitNode.x - k.x);
          k.facing = lerpAngle(k.facing, ang, Math.min(1, 10 * dt));
          k.vx = Math.cos(k.facing) * ventChaseSpd;
          k.vy = Math.sin(k.facing) * ventChaseSpd;
          k.x = clamp(k.x + k.vx * dt, 90, map.width - 90);
          k.y = clamp(k.y + k.vy * dt, 90, map.height - 90);
        }
      }
      continue;
    }

    // 1. Acoustic perception
    for (const r of noiseRipples) {
      if (r.source === 'killer' && k.archetype === 'vigia') continue;
      const crossFloorFactor =
        r.floor === k.floor ? 1.0 : r.source === 'gunshot' || r.source === 'escape_alarm' ? 0.92 : 0.48;
      const d = dist(k.x, k.y, r.x, r.y);
      if (d <= r.maxRadius * k.hearingMultiplier * crossFloorFactor && r.alpha > 0.2) {
        k.memory.lastHeardPos = { x: r.x, y: r.y };
        k.memory.lastHeardFloor = r.floor;
        k.memory.lastHeardAge = 0;
        if (k.state === 'patrol' || k.state === 'search' || k.state === 'sabotage') {
          k.state = 'investigate';
          k.stateTimer = 0;
          k.targetPos = { x: r.x, y: r.y };
          k.pathRecalcTimer = 0;
        }
      }
    }

    // 2. Visual perception + Pack Coordination
    const seesPlayer = canKillerSeePlayer(k, player, map, visionMult);
    // PESADILLA: Enemies ALWAYS know where the player is and relentlessly pursue them non-stop!
    if (isNightmare && player.enemyBlindTimer <= 0) {
      k.memory.lastSeenPos = { x: player.x, y: player.y };
      k.memory.lastSeenFloor = player.floor;
      k.memory.lastSeenAge = 0;
      k.memory.aggressionBoost = Math.max(k.memory.aggressionBoost, 0.28);
      if (k.state === 'patrol' || k.state === 'search' || k.state === 'investigate' || k.state === 'sabotage') {
        k.state = 'chase';
        k.stateTimer = 0;
      }
    }
    if (seesPlayer) {
      const wasCalm = k.state === 'patrol' || k.state === 'search' || k.state === 'sabotage';
      k.memory.lastSeenPos = { x: player.x, y: player.y };
      k.memory.lastSeenFloor = player.floor;
      k.memory.lastSeenAge = 0;
      k.memory.aggressionBoost = Math.min(0.32, k.memory.aggressionBoost + 0.035);

      if (player.inVent) {
        k.memory.sawPlayerHideSpotId = 'vent';
      }

      if (wasCalm) {
        ctx.onKillerAlert(k);

        const packRadius = k.archetype === 'vigia' || k.category === 'cultist' || k.category === 'worker' ? 1250 : 880;
        if (k.alertSirenCooldown <= 0) {
          k.alertSirenCooldown = k.archetype === 'vigia' || k.category === 'worker' ? 10 : 8;
          if (k.archetype === 'vigia' || k.archetype === 'guardia_planta') {
            ctx.onEmitNoise(k.x, k.y, k.floor, 1100, 'siren');
          }
          for (const ally of killers) {
            if (ally.id !== k.id && ally.state !== 'downed' && dist(k.x, k.y, ally.x, ally.y) < packRadius) {
              ally.memory.lastHeardPos = {
                x: clamp(player.x + player.vx * 0.85, 80, map.width - 80),
                y: clamp(player.y + player.vy * 0.85, 80, map.height - 80),
              };
              ally.memory.lastHeardFloor = player.floor;
              ally.memory.lastHeardAge = 0;
              if (ally.state === 'patrol' || ally.state === 'search') {
                ally.state = 'investigate';
                ally.stateTimer = 0;
                ally.targetPos = ally.memory.lastHeardPos;
                ally.pathRecalcTimer = 0;
              }
            }
          }
        }
      }

      if (k.state !== 'telegraph' && k.state !== 'attack' && k.state !== 'recover' && k.state !== 'breach') {
        const isFlanker = k.archetype === 'sombra' || k.archetype === 'muneca' || k.archetype === 'cazador' || k.category === 'animal' || k.archetype === 'guardia_planta';
        k.state = isFlanker && dist(k.x, k.y, player.x, player.y) > 155 ? 'flank' : 'chase';
        k.stateTimer = 0;
      }
    } else if (player.hidingSpotId === null && !player.inVent && !player.inHidingZone) {
      k.memory.sawPlayerHideSpotId = null;
    }

    // 3. Tactical State Machine (includes Cultist Spellcasting in Selva!)
    const distToPlayer = k.floor === player.floor ? dist(k.x, k.y, player.x, player.y) : Infinity;
    const attackRange = k.archetype === 'carnicero' ? 58 : k.archetype === 'vigia' ? 64 : 50;
    // Realistic human foot-speed cap so enemies on foot can NEVER match a driving car (520 px/s)
    const effectiveChaseSpeed = Math.min(
      isNightmare ? 295 : 265,
      k.chaseSpeed * speedMult * (1 + k.memory.aggressionBoost)
    );
    const effectivePatrolSpeed = Math.min(isNightmare ? 200 : 180, k.baseSpeed * speedMult);

    // 2.5 Active Enemy Pursuit & Combat against LOYAL Survivor Companions (e.g. Mateo when !willBetray)
    // Secret traitors (willBetray === true) are NEVER seen, chased, or attacked — giving the player their tell!
    if (ctx.companions && ctx.companions.length > 0) {
      let spottedComp: Companion | null = null;
      let spottedCompDist = Infinity;
      for (const comp of ctx.companions) {
        if (canKillerSeeCompanion(k, comp, map, visionMult, player.enemyBlindTimer > 0)) {
          const dc = dist(k.x, k.y, comp.x, comp.y);
          if (dc < spottedCompDist) {
            spottedCompDist = dc;
            spottedComp = comp;
          }
        }
      }
      if (spottedComp && (!seesPlayer || spottedCompDist < distToPlayer * 0.9)) {
        // Actively pursue and attack this loyal survivor companion!
        if (spottedCompDist <= attackRange + 8 && k.attackCooldown <= 0) {
          k.attackCooldown = k.archetype === 'carnicero' ? 1.35 : 1.15;
          k.facing = Math.atan2(spottedComp.y - k.y, spottedComp.x - k.x);
          const compDmg = Math.round((k.archetype === 'carnicero' ? 28 : 20) * dmgMult);
          spottedComp.hp = Math.max(0, spottedComp.hp - compDmg);
          spottedComp.hitFlash = 0.28;
          spottedComp.panicTimer = 5;
          if (spottedComp.hp <= 0) {
            spottedComp.alive = false;
            spottedComp.stateLabel = 'Caído';
          }
          ctx.onCompanionHit?.(k, spottedComp, compDmg);
        } else {
          steerSmart(k, spottedComp.x, spottedComp.y, effectiveChaseSpeed * 0.96, map, navGrid, dt, pathBudget);
          k.x += k.vx * dt;
          k.y += k.vy * dt;
          k.walkCycle += Math.hypot(k.vx, k.vy) * dt * 0.14;
          resolveEntityAgainstWorld(k, map.walls, map.doorways, map.width, map.height, 0.04);
        }
        continue;
      }
    }

    // Cultists cast ranged arcane spells when they have line of sight!
    if (
      k.category === 'cultist' &&
      seesPlayer &&
      distToPlayer > 125 &&
      distToPlayer < 460 &&
      k.spellCooldown <= 0 &&
      ctx.onCastSpell
    ) {
      k.spellCooldown = difficulty === 'pesadilla' ? 2.1 : 2.8;
      const aimAngle = Math.atan2(player.y - k.y, player.x - k.x);
      k.facing = aimAngle;
      ctx.onCastSpell(k, aimAngle);
    }

    if (k.state === 'telegraph') {
      const windupDur = k.archetype === 'carnicero' ? 0.5 : k.category === 'animal' ? 0.28 : 0.34;
      k.windupProgress = clamp(k.stateTimer / windupDur, 0, 1);
      k.vx *= 0.82;
      k.vy *= 0.82;
      if (k.targetDoorId) {
        const door = map.doorways.find((d) => d.id === k.targetDoorId);
        if (door) {
          k.facing = lerpAngle(k.facing, Math.atan2(door.y + door.h * 0.5 - k.y, door.x + door.w * 0.5 - k.x), 12 * dt);
        }
      } else if (k.floor === player.floor) {
        k.facing = lerpAngle(k.facing, Math.atan2(player.y - k.y, player.x - k.x), 11 * dt);
      }

      if (k.stateTimer >= windupDur) {
        k.state = 'attack';
        k.stateTimer = 0;
        k.windupProgress = 1;
        const lunge = k.category === 'animal' || k.archetype === 'vigia' ? 350 : 225;
        k.vx = Math.cos(k.facing) * lunge;
        k.vy = Math.sin(k.facing) * lunge;

        if (k.targetDoorId) {
          const door = map.doorways.find((d) => d.id === k.targetDoorId);
          if (door && door.barricadeHp > 0) {
            const breachDmg = k.archetype === 'carnicero' ? 64 : 38;
            door.barricadeHp = Math.max(0, door.barricadeHp - breachDmg);
            door.hitFlash = 0.25;
            if (door.barricadeHp <= 0) door.barricadeLevel = 0;
            ctx.onDoorSmash(door, k, door.barricadeHp <= 0);
          }
          k.targetDoorId = null;
        } else if (
          canKillerHitPlayer(k, player, map) &&
          dist(k.x, k.y, player.x, player.y) <= attackRange + 24
        ) {
          const baseDmg = k.archetype === 'carnicero' ? 40 : k.category === 'animal' ? 28 : 32;
          const dmg = Math.round(baseDmg * dmgMult);
          ctx.onPlayerHit(k, dmg, Math.cos(k.facing) * 290, Math.sin(k.facing) * 290);
        }
      }
    } else if (k.state === 'attack') {
      k.vx *= Math.exp(-8 * dt);
      k.vy *= Math.exp(-8 * dt);
      if (k.stateTimer >= 0.18) {
        k.state = 'recover';
        k.stateTimer = 0;
        k.windupProgress = 0;
        k.attackCooldown = k.archetype === 'carnicero' ? 1.15 : 0.82;
        if (k.hasAttackToken) {
          k.hasAttackToken = false;
          activeTokens = Math.max(0, activeTokens - 1);
        }
      }
    } else if (k.state === 'recover') {
      k.vx *= Math.exp(-9 * dt);
      k.vy *= Math.exp(-9 * dt);
      const recDur = k.archetype === 'carnicero' ? 0.44 : 0.3;
      if (k.stateTimer >= recDur) {
        k.state = k.memory.lastSeenAge < 4 ? 'chase' : 'search';
        k.stateTimer = 0;
      }
    } else if (k.state === 'breach') {
      const door = map.doorways.find((d) => d.id === k.targetDoorId);
      if (!door || door.barricadeHp <= 0 || door.floor !== k.floor) {
        k.targetDoorId = null;
        k.state = 'chase';
        k.stateTimer = 0;
      } else {
        const dcx = door.x + door.w * 0.5;
        const dcy = door.y + door.h * 0.5;
        if (dist(k.x, k.y, dcx, dcy) < 54 && k.attackCooldown <= 0) {
          k.state = 'telegraph';
          k.stateTimer = 0;
          k.windupProgress = 0;
        } else {
          steerSmart(k, dcx, dcy, effectivePatrolSpeed * 1.18, map, navGrid, dt, pathBudget);
        }
      }
    } else if (k.state === 'sabotage') {
      const breaker = map.breakers.find((b) => b.id === k.targetBreakerId);
      if (!breaker || !breaker.powered || k.floor !== 0 || k.stateTimer > 13) {
        k.targetBreakerId = null;
        k.state = 'patrol';
        k.stateTimer = 0;
      } else if (dist(k.x, k.y, breaker.x, breaker.y) < 48) {
        breaker.powered = false;
        breaker.sabotagedByKiller = true;
        breaker.outageTimer = difficulty === 'pesadilla' ? 115 : difficulty === 'dificil' ? 90 : 72;
        breaker.cooldown = 2.0;
        k.sabotageCooldown = sabCooldownAfter;
        k.targetBreakerId = null;
        k.state = 'patrol';
        k.stateTimer = 0;
        activeSaboteurs = Math.max(0, activeSaboteurs - 1);
        ctx.onBreakerSabotage(breaker, k);
      } else {
        steerSmart(k, breaker.x, breaker.y, effectivePatrolSpeed * 1.18, map, navGrid, dt, pathBudget);
      }
    } else if (k.state === 'chase' || k.state === 'flank') {
      const targetFloor: FloorLevel = seesPlayer ? player.floor : k.memory.lastSeenFloor;
      const target = seesPlayer
        ? k.state === 'flank'
          ? {
              x: clamp(player.x + player.vx * 0.72, 80, map.width - 80),
              y: clamp(player.y + player.vy * 0.72, 80, map.height - 80),
            }
          : { x: player.x, y: player.y }
        : k.memory.lastSeenPos;

      if (!target || k.memory.lastSeenAge > 12) {
        k.state = 'search';
        k.stateTimer = 0;
      } else if (targetFloor !== k.floor) {
        const st = targetFloor === 1 ? findStaircaseNearTarget(target, map) : findStaircaseForKillerFloor(k, map);
        if (!st) {
          k.state = 'search';
          k.stateTimer = 0;
        } else {
          const sx = st.x + st.w * 0.5;
          const sy = st.y + st.h * 0.5;
          const blockedDoor = findBlockingBarricadeAlongRay(k, sx, sy, map.doorways);
          if (blockedDoor) {
            k.targetDoorId = blockedDoor.id;
            k.state = 'breach';
            k.stateTimer = 0;
          } else if (dist(k.x, k.y, sx, sy) < 38 && k.stairCooldown <= 0) {
            k.floor = targetFloor;
            k.stairCooldown = 1.6;
          } else {
            steerSmart(k, sx, sy, effectiveChaseSpeed, map, navGrid, dt, pathBudget);
          }
        }
      } else {
        // LA FACTORÍA VENT DUCT RULE:
        // If the player is inside a duct and this worker SAW them enter, head to the nearest vent grate
        // and crawl inside the duct to pursue them! Enemies outside NEVER punch through the floor/ceiling!
        if (map.mapId === 'factoria' && player.inVent && !k.inVent) {
          if (k.memory.sawPlayerHideSpotId === 'vent' && k.floor === 0) {
            const entryNode = findNearestVentNode(k.x, k.y, 0, map, 420);
            if (entryNode) {
              if (dist(k.x, k.y, entryNode.x, entryNode.y) < 52) {
                k.inVent = true;
                k.activeVentId = entryNode.id;
                k.x = entryNode.x;
                k.y = entryNode.y;
                k.state = 'chase';
                k.stateTimer = 0;
              } else {
                steerSmart(k, entryNode.x, entryNode.y, effectiveChaseSpeed, map, navGrid, dt, pathBudget);
              }
            } else {
              k.state = 'search';
              k.stateTimer = 0;
            }
          } else {
            k.state = 'search';
            k.stateTimer = 0;
          }
        } else {
          const blockedDoor = findBlockingBarricadeAlongRay(k, target.x, target.y, map.doorways);
          if (blockedDoor) {
            if (!k.memory.knownBarricadeIds.includes(blockedDoor.id)) {
              k.memory.knownBarricadeIds.push(blockedDoor.id);
            }
            k.targetDoorId = blockedDoor.id;
            k.state = 'breach';
            k.stateTimer = 0;
          } else if (
            seesPlayer &&
            canKillerHitPlayer(k, player, map) &&
            distToPlayer <= attackRange &&
            k.attackCooldown <= 0
          ) {
            if (k.hasAttackToken || activeTokens < 2) {
              if (!k.hasAttackToken) {
                k.hasAttackToken = true;
                activeTokens++;
              }
              k.targetDoorId = null;
              k.state = 'telegraph';
              k.stateTimer = 0;
              k.windupProgress = 0;
            } else {
              const orbitAngle = Math.atan2(player.y - k.y, player.x - k.x) + Math.PI * 0.45;
              steerSmart(k, k.x + Math.cos(orbitAngle) * 80, k.y + Math.sin(orbitAngle) * 80, effectivePatrolSpeed, map, navGrid, dt, pathBudget);
            }
          } else {
            // Cultists keep slight casting distance if spell is almost ready
            const spd =
              k.category === 'cultist' && seesPlayer && distToPlayer < 220
                ? effectiveChaseSpeed * 0.55
                : k.archetype === 'vigia' && seesPlayer && distToPlayer < 380
                  ? effectiveChaseSpeed * 1.12
                  : effectiveChaseSpeed;
            steerSmart(k, target.x, target.y, spd, map, navGrid, dt, pathBudget);

            if (!seesPlayer && dist(k.x, k.y, target.x, target.y) < 40) {
              k.state = 'search';
              k.stateTimer = 0;
            }
          }
        }
      }
    } else if (k.state === 'investigate') {
      const target = k.targetPos ?? k.memory.lastHeardPos;
      const targetFloor = k.memory.lastHeardFloor;
      if (!target || k.stateTimer > 15) {
        k.state = 'search';
        k.stateTimer = 0;
      } else if (targetFloor !== k.floor) {
        const st = targetFloor === 1 ? findStaircaseNearTarget(target, map) : findStaircaseForKillerFloor(k, map);
        if (!st) {
          k.state = 'search';
          k.stateTimer = 0;
        } else {
          const sx = st.x + st.w * 0.5;
          const sy = st.y + st.h * 0.5;
          if (dist(k.x, k.y, sx, sy) < 38 && k.stairCooldown <= 0) {
            k.floor = targetFloor;
            k.stairCooldown = 1.6;
          } else {
            steerSmart(k, sx, sy, effectivePatrolSpeed * 1.3, map, navGrid, dt, pathBudget);
          }
        }
      } else {
        const blockedDoor = findBlockingBarricadeAlongRay(k, target.x, target.y, map.doorways);
        if (blockedDoor) {
          k.targetDoorId = blockedDoor.id;
          k.state = 'breach';
          k.stateTimer = 0;
        } else if (dist(k.x, k.y, target.x, target.y) < 44) {
          k.state = 'search';
          k.stateTimer = 0;
        } else {
          steerSmart(k, target.x, target.y, effectivePatrolSpeed * 1.3, map, navGrid, dt, pathBudget);
        }
      }
    } else if (k.state === 'search') {
      k.vx *= Math.exp(-6 * dt);
      k.vy *= Math.exp(-6 * dt);
      k.facing += Math.sin(k.stateTimer * 2.8) * 1.8 * dt;

      if (k.stateTimer > 3.6) {
        if (k.memory.lastSeenPos && k.memory.lastSeenAge < 55) {
          let bestIdx = 0;
          let bestDist = Infinity;
          k.patrolPoints.forEach((pt, idx) => {
            const pd = dist(pt.x, pt.y, k.memory.lastSeenPos!.x, k.memory.lastSeenPos!.y);
            if (pd < bestDist) {
              bestDist = pd;
              bestIdx = idx;
            }
          });
          k.patrolIndex = bestIdx;
        }
        k.state = 'patrol';
        k.stateTimer = 0;
      }
    } else {
      // PATROL
      if (k.floor === 1) {
        const st = findStaircaseForKillerFloor(k, map);
        if (st) {
          const sx = st.x + st.w * 0.5;
          const sy = st.y + st.h * 0.5;
          if (dist(k.x, k.y, sx, sy) < 38 && k.stairCooldown <= 0) {
            k.floor = 0;
            k.stairCooldown = 1.6;
          } else {
            steerSmart(k, sx, sy, effectivePatrolSpeed, map, navGrid, dt, pathBudget);
          }
        }
      } else {
        const wp = k.patrolPoints[k.patrolIndex % k.patrolPoints.length];
        if (dist(k.x, k.y, wp.x, wp.y) < 56) {
          k.patrolIndex = (k.patrolIndex + 1) % k.patrolPoints.length;
        }

        // Killers, Cultists & Technicians sabotage power breakers — scaled cleanly by difficulty so Normal isn't constant blackouts!
        const canSabotage =
          k.category === 'cultist' ||
          k.archetype === 'tecnico' ||
          k.archetype === 'verdugo' ||
          k.archetype === 'sombra' ||
          k.archetype === 'carnicero' ||
          k.archetype === 'acechador' ||
          k.archetype === 'medico';

        if (k.sabotageCooldown <= 0 && canSabotage && activeSaboteurs < maxSaboteurs) {
          const sabRange =
            difficulty === 'pesadilla'
              ? 620
              : difficulty === 'dificil'
                ? 480
                : 160;
          const nearPoweredBreaker = map.breakers.find((b) => b.powered && dist(k.x, k.y, b.x, b.y) < sabRange);
          if (nearPoweredBreaker) {
            k.targetBreakerId = nearPoweredBreaker.id;
            k.state = 'sabotage';
            k.stateTimer = 0;
            k.pathRecalcTimer = 0;
            activeSaboteurs++;
          }
        }

        if (k.state === 'patrol') {
          steerSmart(k, wp.x, wp.y, effectivePatrolSpeed, map, navGrid, dt, pathBudget);
        }
      }
    }

    // 4. Physics Integration
    k.x += k.vx * dt;
    k.y += k.vy * dt;
    k.walkCycle += Math.hypot(k.vx, k.vy) * dt * 0.14;

    for (const prop of map.props) {
      const impact = resolveActorPropCollision(
        { x: k.x, y: k.y, vx: k.vx, vy: k.vy, radius: k.radius, floor: k.floor, mass: k.archetype === 'carnicero' ? 2.6 : 1.6 },
        prop
      );
      if (impact > 75) {
        ctx.onEmitNoise(prop.x, prop.y, prop.floor, 220, 'prop');
      }
    }

    resolveEntityAgainstWorld(k, map.walls, map.doorways, map.width, map.height, 0.04);

    if (
      dist(k.x, k.y, k.lastPos.x, k.lastPos.y) < 8 * dt &&
      (k.state === 'patrol' ||
        k.state === 'investigate' ||
        k.state === 'chase' ||
        k.state === 'flank' ||
        k.state === 'sabotage')
    ) {
      k.stuckTimer += dt;
      if (k.stuckTimer > 0.65 && k.pathWaypoints.length > 0) {
        k.pathWaypoints.length = 0;
        k.pathRecalcTimer = 0;
      }
      if (k.stuckTimer > 1.5 && (k.state === 'patrol' || k.state === 'investigate')) {
        k.patrolIndex = (k.patrolIndex + 1) % k.patrolPoints.length;
        k.pathWaypoints.length = 0;
        k.pathRecalcTimer = 0;
        k.state = 'patrol';
        k.stuckTimer = 0;
      }
    } else {
      k.stuckTimer = 0;
    }
    k.lastPos.x = k.x;
    k.lastPos.y = k.y;
  }

  for (let i = 0; i < killers.length; i++) {
    for (let j = i + 1; j < killers.length; j++) {
      const a = killers[i];
      const b = killers[j];
      if (a.floor !== b.floor || a.state === 'downed' || b.state === 'downed') continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minD = a.radius + b.radius + 6;
      const d2 = dx * dx + dy * dy;
      if (d2 < minD * minD && d2 > 1e-4) {
        const d = Math.sqrt(d2);
        const push = (minD - d) * 0.5;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
      }
    }
  }
}
