import {
  BurningBarrel,
  CameraNode,
  CameraTerminal,
  ChargingOutlet,
  CraftingStation,
  Doorway,
  DrivableCar,
  EscapeRoute,
  HidingZone,
  LandmarkCategory,
  LockerNode,
  MapId,
  PhysicsProp,
  Pickup,
  PowerBreaker,
  PuzzleNode,
  Rect,
  SectorId,
  Shelter,
  Staircase,
  StreetLamp,
  VentNode,
  VentTunnel,
  Wall,
  WorldMap,
} from './types';
import { generateSecurityCode } from './puzzles';

// Massive 10000 x 7500 world dimensions for Vecindario, Selva & La Factoría!
export const WORLD_W = 10000;
export const WORLD_H = 7500;

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSectorAt(x: number, y: number, w = WORLD_W, h = WORLD_H): SectorId {
  const north = y < h * 0.5;
  const west = x < w * 0.5;
  if (north && west) return 'NW';
  if (north && !west) return 'NE';
  if (!north && west) return 'SW';
  return 'SE';
}

interface BuildingSpec {
  id: string;
  name: string;
  shortName: string;
  category: LandmarkCategory;
  x: number;
  y: number;
  w: number;
  h: number;
  floorColor: string;
  upperFloorColor?: string;
  hasSecondFloor?: boolean;
  isCameraRoom?: boolean;
  woodStyle?: boolean;
  industrialStyle?: boolean;
  doors: { side: 'N' | 'S' | 'E' | 'W'; offset: number; width: number }[];
  interiorWalls?: { rx: number; ry: number; rw: number; rh: number }[];
  upperWalls?: { rx: number; ry: number; rw: number; rh: number }[];
  stairSpec?: { rx: number; ry: number; rw: number; rh: number; direction: Staircase['direction'] };
}

function buildShelterGeometry(
  spec: BuildingSpec,
  walls: Wall[],
  doorways: Doorway[],
  shelters: Shelter[],
  stairs: Staircase[],
  chargingOutlets: ChargingOutlet[]
): void {
  const t = 18;
  const doorIds: string[] = [];
  const wallKind: Wall['kind'] = spec.woodStyle
    ? 'wood_wall'
    : spec.industrialStyle
      ? 'metal_wall'
      : 'building';

  const sides: ('N' | 'S' | 'E' | 'W')[] = ['N', 'S', 'E', 'W'];
  for (const side of sides) {
    const sideDoors = spec.doors
      .filter((d) => d.side === side)
      .sort((a, b) => a.offset - b.offset);

    const horizontal = side === 'N' || side === 'S';
    const totalLen = horizontal ? spec.w : spec.h;
    let cursor = 0;

    for (let idx = 0; idx < sideDoors.length; idx++) {
      const d = sideDoors[idx];
      const segStart = cursor;
      const segEnd = Math.max(cursor, d.offset);
      if (segEnd - segStart > 4) {
        walls.push(
          horizontal
            ? {
                id: `${spec.id}_${side}_w${idx}`,
                floor: 0,
                x: spec.x + segStart,
                y: side === 'N' ? spec.y : spec.y + spec.h - t,
                w: segEnd - segStart,
                h: t,
                kind: wallKind,
                blocksLight: true,
              }
            : {
                id: `${spec.id}_${side}_w${idx}`,
                floor: 0,
                x: side === 'W' ? spec.x : spec.x + spec.w - t,
                y: spec.y + segStart,
                w: t,
                h: segEnd - segStart,
                kind: wallKind,
                blocksLight: true,
              }
        );
      }

      const doorId = `${spec.id}_door_${side}_${idx}`;
      doorIds.push(doorId);
      doorways.push(
        horizontal
          ? {
              id: doorId,
              shelterId: spec.id,
              floor: 0,
              x: spec.x + d.offset,
              y: side === 'N' ? spec.y : spec.y + spec.h - t,
              w: d.width,
              h: t,
              orientation: 'h',
              barricadeHp: 0,
              maxBarricadeHp: 100,
              barricadeLevel: 0,
              hitFlash: 0,
            }
          : {
              id: doorId,
              shelterId: spec.id,
              floor: 0,
              x: side === 'W' ? spec.x : spec.x + spec.w - t,
              y: spec.y + d.offset,
              w: t,
              h: d.width,
              orientation: 'v',
              barricadeHp: 0,
              maxBarricadeHp: 100,
              barricadeLevel: 0,
              hitFlash: 0,
            }
      );

      cursor = d.offset + d.width;
    }

    if (totalLen - cursor > 4) {
      walls.push(
        horizontal
          ? {
              id: `${spec.id}_${side}_wend`,
              floor: 0,
              x: spec.x + cursor,
              y: side === 'N' ? spec.y : spec.y + spec.h - t,
              w: totalLen - cursor,
              h: t,
              kind: wallKind,
              blocksLight: true,
            }
          : {
              id: `${spec.id}_${side}_wend`,
              floor: 0,
              x: side === 'W' ? spec.x : spec.x + spec.w - t,
              y: spec.y + cursor,
              w: t,
              h: totalLen - cursor,
              kind: wallKind,
              blocksLight: true,
            }
      );
    }
  }

  if (spec.interiorWalls) {
    spec.interiorWalls.forEach((iw, i) => {
      walls.push({
        id: `${spec.id}_int_${i}`,
        floor: 0,
        x: spec.x + iw.rx,
        y: spec.y + iw.ry,
        w: iw.rw,
        h: iw.rh,
        kind: spec.woodStyle ? 'wood_wall' : 'furniture',
        blocksLight: true,
      });
    });
  }

  if (spec.hasSecondFloor) {
    walls.push(
      { id: `${spec.id}_f1_N`, floor: 1, x: spec.x, y: spec.y, w: spec.w, h: t, kind: wallKind, blocksLight: true },
      { id: `${spec.id}_f1_S`, floor: 1, x: spec.x, y: spec.y + spec.h - t, w: spec.w, h: t, kind: wallKind, blocksLight: true },
      { id: `${spec.id}_f1_W`, floor: 1, x: spec.x, y: spec.y, w: t, h: spec.h, kind: wallKind, blocksLight: true },
      { id: `${spec.id}_f1_E`, floor: 1, x: spec.x + spec.w - t, y: spec.y, w: t, h: spec.h, kind: wallKind, blocksLight: true }
    );

    if (spec.upperWalls) {
      spec.upperWalls.forEach((uw, i) => {
        walls.push({
          id: `${spec.id}_f1_int_${i}`,
          floor: 1,
          x: spec.x + uw.rx,
          y: spec.y + uw.ry,
          w: uw.rw,
          h: uw.rh,
          kind: spec.woodStyle ? 'wood_wall' : 'furniture',
          blocksLight: true,
        });
      });
    }

    if (spec.stairSpec) {
      const st = spec.stairSpec;
      const sx = spec.x + st.rx;
      const sy = spec.y + st.ry;
      stairs.push({
        id: `${spec.id}_stairs`,
        shelterId: spec.id,
        x: sx,
        y: sy,
        w: st.rw,
        h: st.rh,
        direction: st.direction,
        exitGround: { x: sx + st.rw * 0.5, y: sy + st.rh * 0.5 },
        exitUpper: { x: sx + st.rw * 0.5, y: sy + st.rh * 0.5 },
      });
    }
  }

  const sector = getSectorAt(spec.x + spec.w * 0.5, spec.y + spec.h * 0.5);

  shelters.push({
    id: spec.id,
    name: spec.name,
    shortName: spec.shortName,
    category: spec.category,
    sector,
    bounds: { x: spec.x, y: spec.y, w: spec.w, h: spec.h },
    floorColor: spec.floorColor,
    upperFloorColor: spec.upperFloorColor ?? (spec.woodStyle ? '#5a3d25' : '#231d19'),
    hasSecondFloor: Boolean(spec.hasSecondFloor),
    isCameraRoom: Boolean(spec.isCameraRoom),
    woodStyle: Boolean(spec.woodStyle),
    industrialStyle: Boolean(spec.industrialStyle),
    doorIds,
  });

  // Every enterable building/room has a wall charging outlet for the persistent Tablet!
  chargingOutlets.push({
    id: `outlet_${spec.id}`,
    shelterId: spec.id,
    shelterName: spec.shortName,
    sector,
    floor: 0,
    x: spec.x + spec.w - 48,
    y: spec.y + 48,
  });
}

function makeCam(
  id: string,
  code: string,
  label: string,
  x: number,
  y: number,
  baseAngle: number,
  viewRadius = 520
): CameraNode {
  return {
    id,
    code,
    label,
    sector: getSectorAt(x, y),
    x,
    y,
    baseAngle,
    sweepRange: 1.25,
    sweepSpeed: 0.42,
    viewRadius,
    manualPanX: 0,
    manualPanY: 0,
    manualAngleOffset: 0,
  };
}

export function generateMap(mapId: MapId, seed: number): WorldMap {
  if (mapId === 'selva') return generateJungleMap(seed);
  if (mapId === 'factoria') return generateFactoryMap(seed);
  return generateNeighborhoodMap(seed);
}

// ==================== MAP 1: VECINDARIO (10000 x 7500) ====================

export function generateNeighborhoodMap(seed: number): WorldMap {
  const rng = createRng(seed);
  const walls: Wall[] = [];
  const doorways: Doorway[] = [];
  const shelters: Shelter[] = [];
  const stairs: Staircase[] = [];
  const chargingOutlets: ChargingOutlet[] = [];

  // Massive 10000 x 7500 full-barrio avenue grid
  const roads: Rect[] = [
    { x: 0, y: 540, w: WORLD_W, h: 145 }, // Calle Norte
    { x: 0, y: 2140, w: WORLD_W, h: 145 }, // Av. Hospital
    { x: 0, y: 3060, w: WORLD_W, h: 180 }, // Av. Ceniza (Central E-W -> Puente de Escape)
    { x: 0, y: 4600, w: WORLD_W, h: 145 }, // Calle Sur
    { x: 0, y: 5620, w: WORLD_W, h: 135 }, // Ronda Sur
    { x: 0, y: 6680, w: WORLD_W, h: 135 }, // Bulevar Sur Exterior
    { x: 520, y: 0, w: 145, h: WORLD_H }, // Av. Oeste
    { x: 2180, y: 540, w: 130, h: 6275 }, // Calle Comisaría
    { x: 4110, y: 0, w: 180, h: WORLD_H }, // Av. Central (Central N-S)
    { x: 6080, y: 540, w: 130, h: 6275 }, // Calle Escuela
    { x: 7720, y: 0, w: 145, h: WORLD_H }, // Av. Este
    { x: 9240, y: 540, w: 135, h: 6275 }, // Ronda Este (Acceso Puente)
  ];

  const sidewalks: Rect[] = [
    { x: 0, y: 3032, w: WORLD_W, h: 28 },
    { x: 0, y: 3240, w: WORLD_W, h: 28 },
    { x: 4082, y: 0, w: 28, h: WORLD_H },
    { x: 4290, y: 0, w: 28, h: WORLD_H },
    { x: 4290, y: 2116, w: 1790, h: 24 },
  ];

  const streetLabels = [
    { text: 'AV. CENIZA OESTE', x: 1500, y: 3155 },
    { text: 'PLAZA DEL BARRIO', x: 4200, y: 3155 },
    { text: 'AV. CENIZA ESTE', x: 6850, y: 3155 },
    { text: 'AV. HOSPITAL', x: 5180, y: 2218 },
    { text: 'CALLE NORTE', x: 3100, y: 618 },
    { text: 'CALLE SUR', x: 3100, y: 4678 },
    { text: 'RONDA SUR', x: 5180, y: 5692 },
    { text: 'AV. CENTRAL', x: 4200, y: 1520, vertical: true },
    { text: 'CALLE COMISARÍA', x: 2245, y: 1620, vertical: true },
    { text: 'CALLE ESCUELA', x: 6145, y: 3940, vertical: true },
  ];

  // 16 Enterable Landmarks across the 8400x6300 barrio
  const buildingSpecs: BuildingSpec[] = [
    // NW
    {
      id: 'shelter_super',
      name: 'Supermercado 24H',
      shortName: 'Mercado',
      category: 'market',
      x: 840,
      y: 860,
      w: 680,
      h: 460,
      floorColor: '#181e24',
      doors: [
        { side: 'S', offset: 290, width: 92 },
        { side: 'E', offset: 185, width: 84 },
      ],
      interiorWalls: [
        { rx: 140, ry: 120, rw: 170, rh: 24 },
        { rx: 380, ry: 120, rw: 150, rh: 24 },
        { rx: 180, ry: 270, rw: 190, rh: 24 },
      ],
    },
    {
      id: 'shelter_comisaria',
      name: 'Comisaría Distrito 9 (2P)',
      shortName: 'Comisaría',
      category: 'police',
      x: 2480,
      y: 860,
      w: 760,
      h: 520,
      floorColor: '#171d26',
      upperFloorColor: '#1d2430',
      hasSecondFloor: true,
      doors: [
        { side: 'S', offset: 330, width: 92 },
        { side: 'W', offset: 210, width: 84 },
        { side: 'E', offset: 210, width: 84 },
      ],
      interiorWalls: [
        { rx: 240, ry: 130, rw: 18, rh: 220 },
        { rx: 480, ry: 20, rw: 18, rh: 190 },
        { rx: 480, ry: 290, rw: 18, rh: 210 },
      ],
      upperWalls: [
        { rx: 350, ry: 20, rw: 18, rh: 210 },
        { rx: 350, ry: 310, rw: 18, rh: 190 },
      ],
      stairSpec: { rx: 48, ry: 46, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'shelter_cam_norte',
      name: 'Cuarto de Cámaras Norte',
      shortName: 'Cámaras NW',
      category: 'cameras',
      x: 3420,
      y: 860,
      w: 500,
      h: 390,
      floorColor: '#131d21',
      isCameraRoom: true,
      doors: [
        { side: 'S', offset: 205, width: 86 },
        { side: 'W', offset: 155, width: 80 },
      ],
      interiorWalls: [{ rx: 165, ry: 135, rw: 150, rh: 20 }],
    },
    {
      id: 'shelter_farmacia',
      name: 'Farmacia Cruz Roja',
      shortName: 'Farmacia',
      category: 'pharmacy',
      x: 840,
      y: 1520,
      w: 540,
      h: 400,
      floorColor: '#162224',
      doors: [
        { side: 'N', offset: 220, width: 84 },
        { side: 'S', offset: 220, width: 84 },
      ],
      interiorWalls: [{ rx: 180, ry: 165, rw: 150, rh: 24 }],
    },
    {
      id: 'shelter_residencia_nw',
      name: 'Residencia Thorne (2P)',
      shortName: 'Residencia',
      category: 'house',
      x: 2480,
      y: 2420,
      w: 600,
      h: 460,
      floorColor: '#221b19',
      upperFloorColor: '#2a201e',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 255, width: 84 },
        { side: 'S', offset: 255, width: 84 },
        { side: 'E', offset: 185, width: 82 },
      ],
      interiorWalls: [{ rx: 220, ry: 180, rw: 150, rh: 18 }],
      upperWalls: [
        { rx: 280, ry: 20, rw: 18, rh: 190 },
        { rx: 20, ry: 250, rw: 160, rh: 18 },
      ],
      stairSpec: { rx: 455, ry: 46, rw: 80, rh: 54, direction: 'up-left' },
    },
    {
      id: 'shelter_banco',
      name: 'Banco Central',
      shortName: 'Banco',
      category: 'bank',
      x: 3320,
      y: 2420,
      w: 580,
      h: 440,
      floorColor: '#1c1d21',
      doors: [
        { side: 'N', offset: 240, width: 88 },
        { side: 'W', offset: 175, width: 82 },
      ],
      interiorWalls: [
        { rx: 150, ry: 155, rw: 260, rh: 24 },
        { rx: 400, ry: 250, rw: 18, rh: 170 },
      ],
    },
    // NE (Hospital District)
    {
      id: 'shelter_hospital',
      name: 'Hospital San Judas (2P)',
      shortName: 'Hospital',
      category: 'hospital',
      x: 4480,
      y: 860,
      w: 1080,
      h: 720,
      floorColor: '#192528',
      upperFloorColor: '#1e2c30',
      hasSecondFloor: true,
      doors: [
        { side: 'S', offset: 480, width: 112 },
        { side: 'W', offset: 310, width: 92 },
        { side: 'E', offset: 310, width: 92 },
      ],
      interiorWalls: [
        { rx: 320, ry: 20, rw: 18, rh: 240 },
        { rx: 320, ry: 380, rw: 18, rh: 320 },
        { rx: 720, ry: 20, rw: 18, rh: 250 },
        { rx: 720, ry: 390, rw: 18, rh: 310 },
        { rx: 430, ry: 250, rw: 190, rh: 22 },
      ],
      upperWalls: [
        { rx: 350, ry: 20, rw: 18, rh: 290 },
        { rx: 350, ry: 420, rw: 18, rh: 280 },
        { rx: 710, ry: 20, rw: 18, rh: 300 },
        { rx: 710, ry: 430, rw: 18, rh: 270 },
      ],
      stairSpec: { rx: 495, ry: 54, rw: 90, rh: 62, direction: 'up-right' },
    },
    {
      id: 'shelter_taller',
      name: 'Taller y Gasolinera',
      shortName: 'Taller',
      category: 'garage',
      x: 6420,
      y: 880,
      w: 660,
      h: 440,
      floorColor: '#1a1d20',
      doors: [
        { side: 'S', offset: 280, width: 94 },
        { side: 'W', offset: 175, width: 84 },
      ],
      interiorWalls: [{ rx: 240, ry: 165, rw: 170, rh: 32 }],
    },
    {
      id: 'shelter_motel',
      name: 'Motel Eclipse',
      shortName: 'Motel',
      category: 'house',
      x: 6420,
      y: 1520,
      w: 660,
      h: 460,
      floorColor: '#211a20',
      doors: [
        { side: 'N', offset: 280, width: 86 },
        { side: 'W', offset: 185, width: 84 },
      ],
      interiorWalls: [
        { rx: 225, ry: 20, rw: 18, rh: 185 },
        { rx: 440, ry: 20, rw: 18, rh: 185 },
        { rx: 225, ry: 280, rw: 18, rh: 160 },
      ],
    },
    {
      id: 'shelter_apartamentos_ne',
      name: 'Apartamentos Este (2P)',
      shortName: 'Aptos NE',
      category: 'house',
      x: 4480,
      y: 2420,
      w: 640,
      h: 460,
      floorColor: '#201b22',
      upperFloorColor: '#27202b',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 270, width: 86 },
        { side: 'E', offset: 185, width: 82 },
      ],
      interiorWalls: [{ rx: 230, ry: 185, rw: 170, rh: 18 }],
      upperWalls: [
        { rx: 310, ry: 20, rw: 18, rh: 230 },
        { rx: 310, ry: 330, rw: 18, rh: 110 },
      ],
      stairSpec: { rx: 52, ry: 350, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'shelter_clinica_dental',
      name: 'Clínica Dental',
      shortName: 'Clínica',
      category: 'pharmacy',
      x: 6420,
      y: 2420,
      w: 560,
      h: 420,
      floorColor: '#182325',
      doors: [
        { side: 'N', offset: 230, width: 84 },
        { side: 'W', offset: 165, width: 82 },
      ],
      interiorWalls: [{ rx: 265, ry: 120, rw: 18, rh: 180 }],
    },
    // SW
    {
      id: 'shelter_casa14',
      name: 'Casa 14 (2 Pisos)',
      shortName: 'Casa 14',
      category: 'house',
      x: 860,
      y: 3420,
      w: 560,
      h: 430,
      floorColor: '#211c18',
      upperFloorColor: '#28211b',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 235, width: 86 },
        { side: 'E', offset: 170, width: 86 },
      ],
      interiorWalls: [{ rx: 230, ry: 135, rw: 18, rh: 150 }],
      upperWalls: [
        { rx: 260, ry: 20, rw: 18, rh: 190 },
        { rx: 260, ry: 290, rw: 18, rh: 120 },
      ],
      stairSpec: { rx: 50, ry: 46, rw: 80, rh: 56, direction: 'up-right' },
    },
    {
      id: 'shelter_iglesia',
      name: 'Iglesia Santa Clara',
      shortName: 'Iglesia',
      category: 'church',
      x: 2480,
      y: 3420,
      w: 740,
      h: 540,
      floorColor: '#1d1715',
      doors: [
        { side: 'N', offset: 320, width: 96 },
        { side: 'W', offset: 225, width: 86 },
      ],
      interiorWalls: [
        { rx: 160, ry: 170, rw: 145, rh: 24 },
        { rx: 440, ry: 170, rw: 145, rh: 24 },
        { rx: 160, ry: 300, rw: 145, rh: 24 },
        { rx: 440, ry: 300, rw: 145, rh: 24 },
      ],
    },
    {
      id: 'shelter_bunker',
      name: 'Refugio del Sótano',
      shortName: 'Refugio',
      category: 'house',
      x: 2480,
      y: 4920,
      w: 560,
      h: 420,
      floorColor: '#191b1f',
      doors: [
        { side: 'N', offset: 235, width: 86 },
        { side: 'E', offset: 165, width: 82 },
      ],
      interiorWalls: [{ rx: 190, ry: 210, rw: 170, rh: 18 }],
    },
    // SE
    {
      id: 'shelter_escuela',
      name: 'Escuela Pública (2P)',
      shortName: 'Escuela',
      category: 'school',
      x: 4480,
      y: 3420,
      w: 1000,
      h: 660,
      floorColor: '#1e1f24',
      upperFloorColor: '#25262d',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 440, width: 104 },
        { side: 'W', offset: 280, width: 88 },
        { side: 'E', offset: 280, width: 88 },
      ],
      interiorWalls: [
        { rx: 320, ry: 20, rw: 18, rh: 240 },
        { rx: 320, ry: 370, rw: 18, rh: 270 },
        { rx: 660, ry: 20, rw: 18, rh: 240 },
        { rx: 660, ry: 370, rw: 18, rh: 270 },
      ],
      upperWalls: [
        { rx: 350, ry: 20, rw: 18, rh: 270 },
        { rx: 650, ry: 330, rw: 18, rh: 310 },
      ],
      stairSpec: { rx: 455, ry: 550, rw: 86, rh: 58, direction: 'up-left' },
    },
    {
      id: 'shelter_cam_sur',
      name: 'Cuarto de Cámaras Sur',
      shortName: 'Cámaras SE',
      category: 'cameras',
      x: 6420,
      y: 3440,
      w: 540,
      h: 400,
      floorColor: '#131d21',
      isCameraRoom: true,
      doors: [
        { side: 'N', offset: 225, width: 86 },
        { side: 'W', offset: 155, width: 82 },
      ],
      interiorWalls: [{ rx: 185, ry: 140, rw: 160, rh: 20 }],
    },
    // === NEW EXPANDED 10000x7500 DISTRICT HOUSES + CERRAJERÍA + EBANISTERÍA ===
    {
      id: 'shelter_cerrajeria',
      name: 'Taller Mecánico Este',
      shortName: 'Taller',
      category: 'locksmith',
      x: 8040,
      y: 880,
      w: 580,
      h: 420,
      floorColor: '#1f232b',
      doors: [
        { side: 'W', offset: 165, width: 88 },
        { side: 'S', offset: 245, width: 88 },
      ],
      interiorWalls: [{ rx: 220, ry: 140, rw: 180, rh: 20 }],
    },
    {
      id: 'shelter_ebanisteria',
      name: 'Estación de Servicio',
      shortName: 'Estación',
      category: 'carpentry',
      x: 8060,
      y: 3560,
      w: 660,
      h: 480,
      floorColor: '#3a291b',
      woodStyle: true,
      doors: [
        { side: 'W', offset: 195, width: 92 },
        { side: 'N', offset: 280, width: 92 },
      ],
      interiorWalls: [
        { rx: 240, ry: 20, rw: 18, rh: 170 },
        { rx: 240, ry: 290, rw: 18, rh: 170 },
      ],
    },
    {
      id: 'shelter_casa_este',
      name: 'Residencia Este (2P)',
      shortName: 'Casa Este 2P',
      category: 'house',
      x: 8100,
      y: 1640,
      w: 620,
      h: 420,
      floorColor: '#221c18',
      upperFloorColor: '#2c241f',
      hasSecondFloor: true,
      doors: [
        { side: 'W', offset: 165, width: 86 },
        { side: 'S', offset: 265, width: 86 },
      ],
      interiorWalls: [{ rx: 280, ry: 130, rw: 18, rh: 200 }],
      upperWalls: [{ rx: 280, ry: 110, rw: 18, rh: 210 }],
      stairSpec: { rx: 46, ry: 46, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'shelter_casa_parque',
      name: 'Casa del Parque (2P)',
      shortName: 'Casa Parque 2P',
      category: 'house',
      x: 8100,
      y: 4880,
      w: 640,
      h: 460,
      floorColor: '#211c19',
      upperFloorColor: '#2a221d',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 270, width: 88 },
        { side: 'W', offset: 185, width: 86 },
      ],
      interiorWalls: [{ rx: 300, ry: 140, rw: 18, rh: 210 }],
      upperWalls: [{ rx: 300, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'shelter_casa_sur_w',
      name: 'Casa del Bosque Sur (2P)',
      shortName: 'Casa Sur W 2P',
      category: 'house',
      x: 1100,
      y: 5900,
      w: 660,
      h: 480,
      floorColor: '#201b17',
      upperFloorColor: '#2b221c',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 280, width: 90 },
        { side: 'E', offset: 190, width: 86 },
      ],
      interiorWalls: [{ rx: 310, ry: 130, rw: 18, rh: 220 }],
      upperWalls: [{ rx: 310, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'shelter_casa_sur_e',
      name: 'Residencia Sur Este (2P)',
      shortName: 'Casa Sur E 2P',
      category: 'house',
      x: 4640,
      y: 5900,
      w: 680,
      h: 480,
      floorColor: '#1f1b18',
      upperFloorColor: '#2b241f',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 290, width: 90 },
        { side: 'W', offset: 190, width: 86 },
      ],
      interiorWalls: [{ rx: 330, ry: 130, rw: 18, rh: 220 }],
      upperWalls: [{ rx: 330, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
  ];

  for (const spec of buildingSpecs) {
    buildShelterGeometry(spec, walls, doorways, shelters, stairs, chargingOutlets);
  }

  const stations: CraftingStation[] = [];

  const puzzles: PuzzleNode[] = [
    {
      id: 'puzzle_hospital',
      kind: 'circuits',
      title: 'Panel Eléctrico · Hospital P2',
      shortLabel: 'Circuitos (Hospital P2)',
      shelterId: 'shelter_hospital',
      sector: 'NE',
      floor: 1,
      x: 5380,
      y: 1120,
      solved: false,
    },
    {
      id: 'puzzle_comisaria',
      kind: 'keypad',
      title: 'Armería · Comisaría PB',
      shortLabel: 'Código (Comisaría)',
      shelterId: 'shelter_comisaria',
      sector: 'NW',
      floor: 0,
      x: 3110,
      y: 1020,
      solved: false,
    },
    {
      id: 'puzzle_escuela',
      kind: 'wires',
      title: 'Relé de Radio · Escuela PB',
      shortLabel: 'Cables (Escuela)',
      shelterId: 'shelter_escuela',
      sector: 'SE',
      floor: 0,
      x: 5320,
      y: 3580,
      solved: false,
    },
    {
      id: 'puzzle_iglesia',
      kind: 'sequence',
      title: 'Secuencia de Fusibles · Iglesia PB',
      shortLabel: 'Fusibles (Iglesia)',
      shelterId: 'shelter_iglesia',
      sector: 'SW',
      floor: 0,
      x: 2780,
      y: 3680,
      solved: false,
    },
    {
      id: 'puzzle_banco',
      kind: 'frequency',
      title: 'Sintonizador Bóveda · Banco PB',
      shortLabel: 'Frecuencia (Banco)',
      shelterId: 'shelter_banco',
      sector: 'NW',
      floor: 0,
      x: 3740,
      y: 2660,
      solved: false,
    },
  ];

  const securityCode = generateSecurityCode(rng);
  const noteCandidates: { x: number; y: number; floor: 0 | 1; label: string }[] = [
    { x: 2850, y: 3860, floor: 0, label: 'Nota Código (Iglesia)' },
    { x: 3650, y: 2720, floor: 0, label: 'Nota Código (Banco)' },
    { x: 6760, y: 1820, floor: 0, label: 'Nota Código (Motel)' },
    { x: 1100, y: 1760, floor: 0, label: 'Nota Código (Farmacia)' },
  ];
  const noteChoice = noteCandidates[Math.floor(rng() * noteCandidates.length)];
  const codeNoteSector = getSectorAt(noteChoice.x, noteChoice.y);

  const cameraTerminals: CameraTerminal[] = [
    { id: 'term_norte', shelterId: 'shelter_cam_norte', name: 'Consola CCTV Norte', sector: 'NW', floor: 0, x: 3780, y: 980 },
    { id: 'term_sur', shelterId: 'shelter_cam_sur', name: 'Consola CCTV Sur', sector: 'SE', floor: 0, x: 6820, y: 3660 },
  ];

  const staticObstacles: Omit<Wall, 'id'>[] = [
    { floor: 0, x: 3920, y: 3095, w: 88, h: 42, kind: 'car', blocksLight: true, color: '#332424' },
    { floor: 0, x: 4410, y: 3180, w: 88, h: 42, kind: 'car', blocksLight: true, color: '#1d2936' },
    { floor: 0, x: 1720, y: 3095, w: 86, h: 42, kind: 'car', blocksLight: true, color: '#332b20' },
    { floor: 0, x: 2980, y: 3182, w: 84, h: 40, kind: 'car', blocksLight: true, color: '#2b2427' },
    { floor: 0, x: 5460, y: 3095, w: 86, h: 42, kind: 'car', blocksLight: true, color: '#2b2123' },
    { floor: 0, x: 7020, y: 3182, w: 84, h: 40, kind: 'car', blocksLight: true, color: '#242b33' },
    { floor: 0, x: 4145, y: 1620, w: 42, h: 88, kind: 'car', blocksLight: true, color: '#222930' },
    { floor: 0, x: 4235, y: 3980, w: 42, h: 88, kind: 'car', blocksLight: true, color: '#332222' },
    { floor: 0, x: 4920, y: 2185, w: 90, h: 44, kind: 'car', blocksLight: true, color: '#f1f5f9' }, // Ambulance
    { floor: 0, x: 2820, y: 590, w: 86, h: 42, kind: 'car', blocksLight: true, color: '#1e3a5f' }, // Police cruiser
    { floor: 0, x: 5260, y: 4650, w: 84, h: 42, kind: 'car', blocksLight: true, color: '#2d241d' },
    { floor: 0, x: 575, y: 1900, w: 42, h: 84, kind: 'car', blocksLight: true, color: '#21252b' },
    { floor: 0, x: 7775, y: 3960, w: 42, h: 84, kind: 'car', blocksLight: true, color: '#312622' },
    { floor: 0, x: 2220, y: 2600, w: 42, h: 84, kind: 'car', blocksLight: true, color: '#292222' },
    { floor: 0, x: 6120, y: 1760, w: 42, h: 84, kind: 'car', blocksLight: true, color: '#202b28' },

    // Yard fences
    { floor: 0, x: 860, y: 4040, w: 540, h: 14, kind: 'fence', blocksLight: false },
    { floor: 0, x: 860, y: 4040, w: 14, h: 380, kind: 'fence', blocksLight: false },
    { floor: 0, x: 4480, y: 1820, w: 620, h: 14, kind: 'fence', blocksLight: false },
    { floor: 0, x: 6420, y: 4140, w: 540, h: 14, kind: 'fence', blocksLight: false },
    { floor: 0, x: 860, y: 2480, w: 520, h: 14, kind: 'fence', blocksLight: false },
    { floor: 0, x: 4520, y: 5040, w: 580, h: 14, kind: 'fence', blocksLight: false },

    // Outer framing blocks
    { floor: 0, x: 100, y: 1050, w: 260, h: 360, kind: 'building', blocksLight: true },
    { floor: 0, x: 100, y: 3560, w: 260, h: 420, kind: 'building', blocksLight: true },
    { floor: 0, x: 9600, y: 1050, w: 260, h: 360, kind: 'building', blocksLight: true },
    { floor: 0, x: 9600, y: 4200, w: 260, h: 420, kind: 'building', blocksLight: true },

    // Plaza barricades
    { floor: 0, x: 4130, y: 3048, w: 64, h: 18, kind: 'barrier', blocksLight: false },
    { floor: 0, x: 4215, y: 3236, w: 64, h: 18, kind: 'barrier', blocksLight: false },
  ];
  staticObstacles.forEach((obs, i) => walls.push({ id: `obs_${i}`, ...obs }));

  const breakers: PowerBreaker[] = [
    { id: 'breaker_nw', sector: 'NW', label: 'Transformador NW', x: 2380, y: 1580, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'breaker_ne', sector: 'NE', label: 'Transformador NE', x: 5920, y: 1680, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'breaker_sw', sector: 'SW', label: 'Transformador SW', x: 2380, y: 4140, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'breaker_se', sector: 'SE', label: 'Transformador SE', x: 5920, y: 4140, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
  ];

  const lampCoords: [number, number][] = [
    [760, 3015], [1880, 3015], [3020, 3015], [4020, 3015], [4380, 3015], [5500, 3015], [6620, 3015], [7640, 3015],
    [760, 3290], [1880, 3290], [3020, 3290], [4020, 3290], [4380, 3290], [5500, 3290], [6620, 3290], [7640, 3290],
    [1080, 720], [2540, 720], [4020, 720], [4380, 720], [5740, 720], [7440, 720],
    [1080, 2115], [2660, 2115], [5020, 2115], [6860, 2115],
    [1080, 4575], [2660, 4575], [4020, 4575], [4380, 4575], [5740, 4575], [7440, 4575],
    [4050, 1560], [4350, 1560], [4050, 4020], [4350, 4020],
  ];
  const streetLamps: StreetLamp[] = lampCoords.map(([x, y], i) => ({
    id: `lamp_${i}`,
    sector: getSectorAt(x, y),
    x,
    y,
    radius: 255,
    flickerPhase: rng() * Math.PI * 2,
    broken: rng() < 0.14,
  }));

  const burningBarrels: BurningBarrel[] = [
    { id: 'fire_plaza', x: 4200, y: 3150, radius: 220, phase: 0.2 },
    { id: 'fire_sw', x: 750, y: 3940, radius: 175, phase: 1.4 },
    { id: 'fire_hosp', x: 5000, y: 1780, radius: 185, phase: 2.1 },
    { id: 'fire_ne', x: 6260, y: 2240, radius: 175, phase: 2.8 },
    { id: 'fire_se', x: 6260, y: 4280, radius: 175, phase: 4.1 },
    { id: 'fire_nw', x: 1920, y: 780, radius: 175, phase: 5.2 },
    { id: 'fire_south', x: 3740, y: 4860, radius: 170, phase: 3.1 },
  ];

  // 12 STRATEGICALLY PLACED MOVABLE CAMERAS overseeing key intersections, breakers & the Escape Car!
  const cameras: CameraNode[] = [
    makeCam('cam_1', 'CAM-01', 'Plaza del Barrio', 4185, 3140, 0.78, 560),
    makeCam('cam_2', 'CAM-02', 'Auto de Escape (Este)', 9160, 3150, 0.0, 560),
    makeCam('cam_3', 'CAM-03', 'Hospital · Av. Hospital', 5020, 1740, 1.57, 560),
    makeCam('cam_4', 'CAM-04', 'Comisaría · Cruce NW', 2860, 1460, 1.57, 540),
    makeCam('cam_5', 'CAM-05', 'Escuela · Av. Ceniza', 4980, 3260, 0.25, 550),
    makeCam('cam_6', 'CAM-06', 'Iglesia · Av. Ceniza', 2840, 3240, -0.3, 540),
    makeCam('cam_7', 'CAM-07', 'Transformador NW · Mercado', 2260, 1520, 2.4, 540),
    makeCam('cam_8', 'CAM-08', 'Banco · Av. Central', 4020, 2560, 2.6, 540),
    makeCam('cam_9', 'CAM-09', 'Taller · Gasolinera', 6760, 1420, 1.8, 540),
    makeCam('cam_10', 'CAM-10', 'Transformador NE', 6060, 1860, 2.5, 540),
    makeCam('cam_11', 'CAM-11', 'Transformador SE · Cámaras', 6060, 4120, 0.4, 540),
    makeCam('cam_12', 'CAM-12', 'Ronda Sur · Refugio', 2860, 5040, 0.9, 540),
  ];

  // ESCAPE ROUTE: Assemble & start the Escape Car with 5 scattered parts!
  const requiredPartIds = ['car_engine', 'car_oil', 'car_battery', 'car_sparkplugs', 'car_fuel'];
  const escapeRoutes: EscapeRoute[] = [
    {
      id: 'esc_car_vec',
      name: 'Auto de Escape',
      sector: getSectorAt(9420, 3150),
      x: 9420,
      y: 3150,
      radius: 112,
      activeThisSession: true,
      unlocked: false,
      extractProgress: 0,
    },
  ];
  const secretEscape: EscapeRoute = {
    id: 'sec_bunker_vec',
    name: 'Búnker Clandestino',
    sector: getSectorAt(3860, 3860),
    x: 3860,
    y: 3860,
    radius: 96,
    activeThisSession: false,
    unlocked: false,
    extractProgress: 0,
  };

  // Abundant hiding zones (essential for surviving El Gigante!)
  const hidingZones: HidingZone[] = [
    { id: 'hide_b1', kind: 'bush', label: 'Arbusto', floor: 0, x: 1740, y: 3480, radius: 52, interactive: false },
    { id: 'hide_b2', kind: 'bush', label: 'Arbusto', floor: 0, x: 740, y: 3720, radius: 52, interactive: false },
    { id: 'hide_b3', kind: 'bush', label: 'Arbusto', floor: 0, x: 2040, y: 1780, radius: 52, interactive: false },
    { id: 'hide_b4', kind: 'bush', label: 'Arbusto', floor: 0, x: 5760, y: 1380, radius: 54, interactive: false },
    { id: 'hide_b5', kind: 'bush', label: 'Arbusto', floor: 0, x: 5860, y: 2880, radius: 52, interactive: false },
    { id: 'hide_b6', kind: 'bush', label: 'Arbusto', floor: 0, x: 5760, y: 3820, radius: 54, interactive: false },
    { id: 'hide_b7', kind: 'bush', label: 'Arbusto', floor: 0, x: 3420, y: 5220, radius: 52, interactive: false },
    { id: 'hide_b8', kind: 'bush', label: 'Arbusto', floor: 0, x: 7220, y: 3720, radius: 54, interactive: false },

    // Interactive Indoor Hiding Spots
    { id: 'spot_casa14_f0', kind: 'closet', label: 'Armario (PB)', floor: 0, x: 940, y: 3770, radius: 32, interactive: true },
    { id: 'spot_casa14_f1_bed', kind: 'bed', label: 'Debajo de la cama (P2)', floor: 1, x: 1310, y: 3520, radius: 36, interactive: true },
    { id: 'spot_hosp_f0_bed', kind: 'bed', label: 'Camilla Urgencias (PB)', floor: 0, x: 4590, y: 980, radius: 36, interactive: true },
    { id: 'spot_hosp_f0_lock', kind: 'locker', label: 'Taquilla Médica (PB)', floor: 0, x: 5440, y: 1490, radius: 32, interactive: true },
    { id: 'spot_hosp_f1_bed', kind: 'bed', label: 'Camilla Quirófano (P2)', floor: 1, x: 4610, y: 1460, radius: 36, interactive: true },
    { id: 'spot_hosp_f1_lock', kind: 'locker', label: 'Armario Cirugía (P2)', floor: 1, x: 4930, y: 1490, radius: 32, interactive: true },
    { id: 'spot_comisaria_f0', kind: 'locker', label: 'Taquilla Policial (PB)', floor: 0, x: 2580, y: 1300, radius: 32, interactive: true },
    { id: 'spot_comisaria_f1', kind: 'locker', label: 'Armario Jefatura (P2)', floor: 1, x: 3130, y: 1290, radius: 32, interactive: true },
    { id: 'spot_escuela_f0', kind: 'locker', label: 'Casillero Escolar (PB)', floor: 0, x: 4590, y: 3980, radius: 32, interactive: true },
    { id: 'spot_escuela_f1', kind: 'locker', label: 'Armario Aula (P2)', floor: 1, x: 5360, y: 3560, radius: 32, interactive: true },
    { id: 'spot_iglesia_f0', kind: 'closet', label: 'Confesionario', floor: 0, x: 3130, y: 3860, radius: 32, interactive: true },
    { id: 'spot_thorne_f1', kind: 'bed', label: 'Debajo de la cama (P2)', floor: 1, x: 2600, y: 2540, radius: 36, interactive: true },
    { id: 'spot_aptos_f1', kind: 'closet', label: 'Ropero (P2)', floor: 1, x: 5010, y: 2530, radius: 32, interactive: true },
    { id: 'spot_cam_norte', kind: 'locker', label: 'Armario Seguridad', floor: 0, x: 3500, y: 950, radius: 32, interactive: true },
    { id: 'spot_cam_sur', kind: 'locker', label: 'Armario Seguridad', floor: 0, x: 6510, y: 3760, radius: 32, interactive: true },
    { id: 'spot_super', kind: 'locker', label: 'Bodega Mercado', floor: 0, x: 920, y: 1230, radius: 32, interactive: true },
    { id: 'spot_motel', kind: 'bed', label: 'Cama Motel', floor: 0, x: 6970, y: 1880, radius: 34, interactive: true },
    { id: 'spot_cerrajeria', kind: 'locker', label: 'Armario del Taller', floor: 0, x: 8120, y: 960, radius: 32, interactive: true },
    { id: 'spot_ebanisteria', kind: 'closet', label: 'Almacén Madera', floor: 0, x: 8140, y: 3640, radius: 32, interactive: true },
    { id: 'spot_casa_este', kind: 'bed', label: 'Cama Casa Este (P2)', floor: 1, x: 8540, y: 1840, radius: 36, interactive: true },
    { id: 'spot_casa_parque', kind: 'closet', label: 'Armario Parque (P2)', floor: 1, x: 8560, y: 5060, radius: 32, interactive: true },
    { id: 'spot_casa_sur_w', kind: 'bed', label: 'Cama Sur Oeste (P2)', floor: 1, x: 1560, y: 6120, radius: 36, interactive: true },
    { id: 'spot_casa_sur_e', kind: 'closet', label: 'Ropero Sur Este (P2)', floor: 1, x: 5120, y: 6120, radius: 32, interactive: true },
  ];

  const propSeeds: { floor: 0 | 1; kind: PhysicsProp['kind']; x: number; y: number }[] = [
    { floor: 0, kind: 'crate', x: 1520, y: 3500 },
    { floor: 0, kind: 'crate', x: 1620, y: 3740 },
    { floor: 0, kind: 'dumpster', x: 780, y: 3460 },
    { floor: 0, kind: 'barrel', x: 1890, y: 3340 },
    { floor: 0, kind: 'crate', x: 1680, y: 1080 },
    { floor: 0, kind: 'dumpster', x: 2400, y: 1120 },
    { floor: 0, kind: 'barrel', x: 4020, y: 3110 },
    { floor: 0, kind: 'crate', x: 4360, y: 3220 },
    { floor: 0, kind: 'dumpster', x: 4380, y: 1380 },
    { floor: 0, kind: 'crate', x: 5680, y: 1260 },
    { floor: 0, kind: 'barrel', x: 6320, y: 1150 },
    { floor: 0, kind: 'dumpster', x: 6320, y: 3640 },
    { floor: 0, kind: 'crate', x: 5620, y: 3720 },
    { floor: 0, kind: 'barrel', x: 3360, y: 3660 },
    { floor: 0, kind: 'dumpster', x: 3180, y: 5120 },
    { floor: 1, kind: 'crate', x: 1100, y: 3660 },
    { floor: 1, kind: 'crate', x: 5180, y: 1380 },
    { floor: 1, kind: 'crate', x: 4840, y: 3780 },
  ];
  const props: PhysicsProp[] = propSeeds.map((ps, i) => ({
    id: `prop_${i}`,
    floor: ps.floor,
    kind: ps.kind,
    x: ps.x + (rng() - 0.5) * 14,
    y: ps.y + (rng() - 0.5) * 14,
    vx: 0,
    vy: 0,
    radius: ps.kind === 'dumpster' ? 24 : ps.kind === 'barrel' ? 15 : 17,
    mass: ps.kind === 'dumpster' ? 2.2 : ps.kind === 'barrel' ? 1.25 : 0.9,
    friction: ps.kind === 'dumpster' ? 5.2 : ps.kind === 'barrel' ? 3.2 : 4.2,
    angle: rng() * Math.PI * 2,
    angularVel: 0,
    lastImpactSound: -10,
  }));

  const pickups: Pickup[] = [
    // Starter supplies, Melee weapons & persistent Tablet near Casa 14
    { id: 'pk_1', floor: 0, kind: 'planks', x: 1280, y: 3560, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_bat1', floor: 0, kind: 'bat', x: 1150, y: 3680, amount: 22, collected: false, respawnTimer: 0 },
    { id: 'pk_axe_start', floor: 0, kind: 'axe', x: 1475, y: 3630, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'pk_machete_start', floor: 0, kind: 'machete', x: 1180, y: 3540, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'pu_tablet_start', floor: 0, kind: 'tablet_cctv', x: 1020, y: 3540, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'pk_bat2', floor: 0, kind: 'bat', x: 6700, y: 1120, amount: 22, collected: false, respawnTimer: 0 },
    { id: 'pk_bat3', floor: 0, kind: 'bat', x: 4880, y: 3660, amount: 22, collected: false, respawnTimer: 0 },
    { id: 'pk_axe2', floor: 0, kind: 'axe', x: 4720, y: 1120, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'pk_axe3', floor: 0, kind: 'axe', x: 6560, y: 1180, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'pk_axe4', floor: 1, kind: 'axe', x: 5060, y: 3620, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'pk_machete2', floor: 0, kind: 'machete', x: 2820, y: 5180, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'pk_machete3', floor: 0, kind: 'machete', x: 6720, y: 3640, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },

    // Pistols, Shotguns, Rifles & Silent Crossbows
    { id: 'pk_pistol1', floor: 1, kind: 'pistol', x: 1200, y: 3580, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'pk_pistol2', floor: 0, kind: 'pistol', x: 2880, y: 1120, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'pk_pistol3', floor: 1, kind: 'pistol', x: 4820, y: 1080, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'pk_pistol4', floor: 0, kind: 'pistol', x: 3740, y: 2540, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'pk_shotgun1', floor: 0, kind: 'shotgun', x: 2660, y: 1080, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'pk_shotgun2', floor: 0, kind: 'shotgun', x: 6880, y: 1200, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'pk_shotgun3', floor: 0, kind: 'shotgun', x: 1320, y: 3720, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'pk_rifle1', floor: 0, kind: 'rifle', x: 2940, y: 1240, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'pk_rifle2', floor: 0, kind: 'rifle', x: 5120, y: 1160, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'pk_rifle3', floor: 0, kind: 'rifle', x: 6640, y: 5080, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'pk_crossbow1', floor: 0, kind: 'crossbow', x: 1460, y: 3480, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'pk_crossbow2', floor: 0, kind: 'crossbow', x: 4840, y: 3760, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'pk_crossbow3', floor: 0, kind: 'crossbow', x: 1180, y: 1180, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'pk_flash1', floor: 0, kind: 'flash', x: 1580, y: 3680, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'pk_flash2', floor: 0, kind: 'flash', x: 4760, y: 1320, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'pk_flash3', floor: 0, kind: 'flash', x: 6780, y: 3620, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },

    // Ammo (9mm, Shotgun Shells, Rifle Rounds & Crossbow Bolts)
    { id: 'pk_ammo_start', floor: 0, kind: 'ammo', x: 1350, y: 3640, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_ammo1', floor: 1, kind: 'ammo', x: 2980, y: 1080, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_ammo2', floor: 0, kind: 'ammo', x: 6620, y: 3580, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_ammo3', floor: 1, kind: 'ammo', x: 5200, y: 3860, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_ammo4', floor: 0, kind: 'ammo', x: 1200, y: 1080, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_ammo5', floor: 0, kind: 'ammo', x: 2740, y: 5160, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'pk_shells1', floor: 0, kind: 'shotgun_ammo', x: 2960, y: 1220, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'pk_shells2', floor: 0, kind: 'shotgun_ammo', x: 4860, y: 1420, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'pk_shells3', floor: 0, kind: 'shotgun_ammo', x: 3680, y: 2720, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'pk_rammo1', floor: 0, kind: 'rifle_ammo', x: 3060, y: 1280, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'pk_rammo2', floor: 0, kind: 'rifle_ammo', x: 6780, y: 1260, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'pk_rammo3', floor: 0, kind: 'rifle_ammo', x: 5060, y: 3880, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'pk_bolts1', floor: 0, kind: 'bolts', x: 1380, y: 3500, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'pk_bolts2', floor: 0, kind: 'bolts', x: 4780, y: 3820, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'pk_bolts3', floor: 0, kind: 'bolts', x: 6580, y: 3660, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },

    // Security Code Note
    { id: 'pk_code_note', floor: noteChoice.floor, kind: 'code_note', x: noteChoice.x, y: noteChoice.y, amount: 1, collected: false, respawnTimer: 0, label: noteChoice.label },

    // Backup Tablets & Map-Light Flares (stored in GTA V inventory!)
    { id: 'pu_tablet_1', floor: 0, kind: 'tablet_cctv', x: 1220, y: 1200, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'pu_tablet_2', floor: 0, kind: 'tablet_cctv', x: 4960, y: 1360, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'pu_light_1', floor: 0, kind: 'map_light', x: 1750, y: 3600, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },
    { id: 'pu_light_2', floor: 0, kind: 'map_light', x: 4200, y: 3080, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },
    { id: 'pu_light_3', floor: 0, kind: 'map_light', x: 6700, y: 2620, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },

    // 5 Car Escape Parts scattered across the neighborhood
    { id: 'part_car_engine', floor: 0, kind: 'escape_part', partId: 'car_engine', x: 6820, y: 1220, amount: 1, collected: false, respawnTimer: 0, label: 'Motor' },
    { id: 'part_car_oil', floor: 0, kind: 'escape_part', partId: 'car_oil', x: 1120, y: 1260, amount: 1, collected: false, respawnTimer: 0, label: 'Aceite' },
    { id: 'part_car_battery', floor: 0, kind: 'escape_part', partId: 'car_battery', x: 5040, y: 1240, amount: 1, collected: false, respawnTimer: 0, label: 'Batería del Auto' },
    { id: 'part_car_sparkplugs', floor: 0, kind: 'escape_part', partId: 'car_sparkplugs', x: 5020, y: 3760, amount: 1, collected: false, respawnTimer: 0, label: 'Bujías' },
    { id: 'part_car_fuel', floor: 0, kind: 'escape_part', partId: 'car_fuel', x: 3120, y: 5220, amount: 1, collected: false, respawnTimer: 0, label: 'Gasolina' },

    // Planks for barricading doors
    { id: 'pk_2', floor: 0, kind: 'planks', x: 1020, y: 3640, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_3', floor: 0, kind: 'planks', x: 1000, y: 1120, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_4', floor: 0, kind: 'planks', x: 2720, y: 2680, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_5', floor: 0, kind: 'planks', x: 6800, y: 1180, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_6', floor: 0, kind: 'planks', x: 4720, y: 2680, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'pk_7', floor: 0, kind: 'planks', x: 8340, y: 1840, amount: 2, collected: false, respawnTimer: 0 },

    { id: 'pk_9', floor: 0, kind: 'battery', x: 1380, y: 1000, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_10', floor: 0, kind: 'battery', x: 6940, y: 1020, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_11', floor: 1, kind: 'battery', x: 1060, y: 3740, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_12', floor: 0, kind: 'battery', x: 6580, y: 3720, amount: 1, collected: false, respawnTimer: 0 },

    { id: 'pk_14', floor: 0, kind: 'medkit', x: 4700, y: 1240, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_15', floor: 1, kind: 'medkit', x: 5160, y: 1420, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_16', floor: 0, kind: 'medkit', x: 1100, y: 1840, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'pk_17', floor: 0, kind: 'medkit', x: 8360, y: 5060, amount: 1, collected: false, respawnTimer: 0 },
  ];

  const playerSpawn = { x: 1560, y: 3630 };

  return {
    mapId: 'vecindario',
    seed,
    width: WORLD_W,
    height: WORLD_H,
    playerSpawn,
    entranceSpawnPos: null,
    securityCode,
    codeNoteSector,
    walls,
    doorways,
    stairs,
    shelters,
    chargingOutlets,
    puzzles,
    stations,
    vents: [],
    ventTunnels: [],
    cameraTerminals,
    breakers,
    streetLamps,
    burningBarrels,
    cameras,
    escapeKind: 'car',
    requiredPartIds,
    riverRect: null,
    escapeRoutes,
    secretEscape,
    hidingZones,
    props,
    pickups,
    roads,
    sidewalks,
    streetLabels,
    cars: [],
    lockers: [],
    parkingRect: null,
  };
}

// ==================== MAP 2: SELVA PROHIBIDA (8400 x 6300) ====================

export function generateJungleMap(seed: number): WorldMap {
  const rng = createRng(seed ^ 0x51a7b3);
  const walls: Wall[] = [];
  const doorways: Doorway[] = [];
  const shelters: Shelter[] = [];
  const stairs: Staircase[] = [];
  const chargingOutlets: ChargingOutlet[] = [];

  // Jungle mud & stone ritual trails across expanded 10000x7500 rainforest
  const roads: Rect[] = [
    { x: 0, y: 600, w: WORLD_W, h: 130 }, // Senda Norte
    { x: 0, y: 2180, w: WORLD_W, h: 130 }, // Senda del Templo
    { x: 0, y: 3080, w: WORLD_W, h: 165 }, // Camino del Ritual (Central E-W -> Puente del Abismo)
    { x: 0, y: 4620, w: WORLD_W, h: 130 }, // Senda del Pantano
    { x: 0, y: 5640, w: WORLD_W, h: 120 }, // Ribera Sur
    { x: 0, y: 6700, w: WORLD_W, h: 120 }, // Senda Profunda Sur
    { x: 560, y: 0, w: 130, h: WORLD_H }, // Sendero Oeste
    { x: 2220, y: 600, w: 120, h: 6220 }, // Senda del Laboratorio
    { x: 4120, y: 0, w: 165, h: WORLD_H }, // Senda del Chamán (Central N-S)
    { x: 6100, y: 600, w: 120, h: 6220 }, // Senda de la Torre
    { x: 7740, y: 0, w: 130, h: WORLD_H }, // Sendero Este
    { x: 9240, y: 600, w: 125, h: 6220 }, // Sendero del Abismo
  ];

  const sidewalks: Rect[] = [];

  const streetLabels = [
    { text: 'SENDA DEL ALTAR', x: 1520, y: 3168 },
    { text: 'CLARO DEL RITUAL', x: 4200, y: 3168 },
    { text: 'CAMINO DEL CULTO', x: 6880, y: 3168 },
    { text: 'SENDA DEL TEMPLO', x: 5200, y: 2250 },
    { text: 'SENDA NORTE', x: 3100, y: 670 },
    { text: 'SENDA DEL PANTANO', x: 3100, y: 4690 },
    { text: 'SENDA DEL CHAMÁN', x: 4200, y: 1520, vertical: true },
  ];

  // 14 Enterable Jungle Landmarks: Templo Mayor (2P), Laboratorio (2P), Torre de Radio (2P), Altar del Culto, Cabañas, Ruinas, 2 Puestos de Vigilancia!
  const buildingSpecs: BuildingSpec[] = [
    // NW
    {
      id: 'jungle_lab',
      name: 'Laboratorio Selva (2P)',
      shortName: 'Laboratorio',
      category: 'lab',
      x: 2480,
      y: 880,
      w: 760,
      h: 520,
      floorColor: '#162420',
      upperFloorColor: '#1c2d28',
      hasSecondFloor: true,
      doors: [
        { side: 'S', offset: 330, width: 92 },
        { side: 'W', offset: 210, width: 86 },
        { side: 'E', offset: 210, width: 86 },
      ],
      interiorWalls: [
        { rx: 240, ry: 130, rw: 18, rh: 220 },
        { rx: 480, ry: 20, rw: 18, rh: 190 },
        { rx: 480, ry: 290, rw: 18, rh: 210 },
      ],
      upperWalls: [
        { rx: 350, ry: 20, rw: 18, rh: 210 },
        { rx: 350, ry: 310, rw: 18, rh: 190 },
      ],
      stairSpec: { rx: 48, ry: 48, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'jungle_camp',
      name: 'Casa de Madera Norte',
      shortName: 'Casa Madera NW',
      category: 'cabin',
      x: 860,
      y: 900,
      w: 620,
      h: 440,
      floorColor: '#4e3520',
      woodStyle: true,
      doors: [
        { side: 'S', offset: 265, width: 90 },
        { side: 'E', offset: 175, width: 84 },
      ],
      interiorWalls: [{ rx: 220, ry: 150, rw: 180, rh: 22 }],
    },
    {
      id: 'jungle_cam_norte',
      name: 'Puesto Vigilancia Norte',
      shortName: 'Cámaras NW',
      category: 'cameras',
      x: 3420,
      y: 880,
      w: 500,
      h: 380,
      floorColor: '#13201e',
      isCameraRoom: true,
      doors: [
        { side: 'S', offset: 205, width: 86 },
        { side: 'W', offset: 150, width: 80 },
      ],
      interiorWalls: [{ rx: 165, ry: 135, rw: 150, rh: 20 }],
    },
    {
      id: 'jungle_bodega',
      name: 'Cabaña de Madera NW',
      shortName: 'Cabaña Madera',
      category: 'cabin',
      x: 860,
      y: 1540,
      w: 520,
      h: 390,
      floorColor: '#4b321d',
      woodStyle: true,
      doors: [
        { side: 'N', offset: 210, width: 84 },
        { side: 'S', offset: 210, width: 84 },
      ],
      interiorWalls: [{ rx: 180, ry: 165, rw: 150, rh: 22 }],
    },
    {
      id: 'jungle_casa_oeste',
      name: 'Casa de Madera Oeste',
      shortName: 'Casa Oeste',
      category: 'cabin',
      x: 860,
      y: 2440,
      w: 540,
      h: 400,
      floorColor: '#523822',
      woodStyle: true,
      doors: [
        { side: 'N', offset: 225, width: 88 },
        { side: 'E', offset: 155, width: 86 },
      ],
      interiorWalls: [{ rx: 200, ry: 160, rw: 150, rh: 20 }],
    },
    {
      id: 'jungle_ruinas_nw',
      name: 'Ruinas de Piedra',
      shortName: 'Ruinas NW',
      category: 'altar',
      x: 2540,
      y: 2440,
      w: 580,
      h: 440,
      floorColor: '#1b1e19',
      doors: [
        { side: 'N', offset: 245, width: 88 },
        { side: 'S', offset: 245, width: 88 },
      ],
      interiorWalls: [{ rx: 210, ry: 180, rw: 150, rh: 20 }],
    },
    // NE (Templo Mayor!)
    {
      id: 'jungle_templo',
      name: 'Templo Mayor (2P)',
      shortName: 'Templo',
      category: 'temple',
      x: 4480,
      y: 880,
      w: 1080,
      h: 720,
      floorColor: '#1f2318',
      upperFloorColor: '#272c1e',
      hasSecondFloor: true,
      doors: [
        { side: 'S', offset: 480, width: 112 },
        { side: 'W', offset: 310, width: 92 },
        { side: 'E', offset: 310, width: 92 },
      ],
      interiorWalls: [
        { rx: 320, ry: 20, rw: 18, rh: 240 },
        { rx: 320, ry: 380, rw: 18, rh: 320 },
        { rx: 720, ry: 20, rw: 18, rh: 250 },
        { rx: 720, ry: 390, rw: 18, rh: 310 },
        { rx: 430, ry: 250, rw: 190, rh: 22 },
      ],
      upperWalls: [
        { rx: 350, ry: 20, rw: 18, rh: 290 },
        { rx: 350, ry: 420, rw: 18, rh: 280 },
        { rx: 710, ry: 20, rw: 18, rh: 300 },
        { rx: 710, ry: 430, rw: 18, rh: 270 },
      ],
      stairSpec: { rx: 495, ry: 54, rw: 90, rh: 62, direction: 'up-right' },
    },
    {
      id: 'jungle_aldea',
      name: 'Casa de Madera Aldea',
      shortName: 'Aldea Madera',
      category: 'cabin',
      x: 6420,
      y: 900,
      w: 640,
      h: 440,
      floorColor: '#503620',
      woodStyle: true,
      doors: [
        { side: 'S', offset: 275, width: 92 },
        { side: 'W', offset: 175, width: 84 },
      ],
      interiorWalls: [{ rx: 240, ry: 160, rw: 160, rh: 24 }],
    },
    {
      id: 'jungle_cabana_ne',
      name: 'Casa de Madera del Río (2P)',
      shortName: 'Casa Río NE',
      category: 'cabin',
      x: 4520,
      y: 2440,
      w: 600,
      h: 440,
      floorColor: '#4f3520',
      upperFloorColor: '#5e4028',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'N', offset: 255, width: 86 },
        { side: 'E', offset: 175, width: 82 },
      ],
      interiorWalls: [{ rx: 220, ry: 175, rw: 160, rh: 18 }],
      upperWalls: [{ rx: 295, ry: 20, rw: 18, rh: 220 }],
      stairSpec: { rx: 50, ry: 335, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'jungle_santuario',
      name: 'Santuario Este',
      shortName: 'Santuario',
      category: 'altar',
      x: 6420,
      y: 2440,
      w: 560,
      h: 420,
      floorColor: '#1b1a21',
      doors: [
        { side: 'N', offset: 230, width: 86 },
        { side: 'W', offset: 165, width: 82 },
      ],
      interiorWalls: [{ rx: 260, ry: 120, rw: 18, rh: 180 }],
    },
    // SW (Player starts right inside/beside this wooden house!)
    {
      id: 'jungle_cabana_inicio',
      name: 'Casa de Madera Explorador (2P)',
      shortName: 'Casa Madera SW',
      category: 'cabin',
      x: 860,
      y: 3440,
      w: 560,
      h: 430,
      floorColor: '#543922',
      upperFloorColor: '#63442a',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'N', offset: 235, width: 86 },
        { side: 'E', offset: 170, width: 86 },
      ],
      interiorWalls: [{ rx: 230, ry: 135, rw: 18, rh: 150 }],
      upperWalls: [{ rx: 260, ry: 20, rw: 18, rh: 190 }],
      stairSpec: { rx: 50, ry: 46, rw: 80, rh: 56, direction: 'up-right' },
    },
    {
      id: 'jungle_altar',
      name: 'Altar del Culto',
      shortName: 'Altar',
      category: 'altar',
      x: 2480,
      y: 3440,
      w: 740,
      h: 540,
      floorColor: '#1c1620',
      doors: [
        { side: 'N', offset: 320, width: 96 },
        { side: 'W', offset: 225, width: 86 },
      ],
      interiorWalls: [
        { rx: 160, ry: 170, rw: 140, rh: 24 },
        { rx: 440, ry: 170, rw: 140, rh: 24 },
        { rx: 160, ry: 300, rw: 140, rh: 24 },
        { rx: 440, ry: 300, rw: 140, rh: 24 },
      ],
    },
    {
      id: 'jungle_refugio_sur',
      name: 'Casa de Madera Pantano',
      shortName: 'Casa Pantano',
      category: 'cabin',
      x: 2480,
      y: 4940,
      w: 560,
      h: 420,
      floorColor: '#4c341f',
      woodStyle: true,
      doors: [
        { side: 'N', offset: 235, width: 86 },
        { side: 'E', offset: 165, width: 82 },
      ],
      interiorWalls: [{ rx: 190, ry: 210, rw: 170, rh: 18 }],
    },
    // SE
    {
      id: 'jungle_torre',
      name: 'Torre de Radio (2P)',
      shortName: 'Torre Radio',
      category: 'tower',
      x: 4480,
      y: 3440,
      w: 960,
      h: 640,
      floorColor: '#1b211f',
      upperFloorColor: '#232a28',
      hasSecondFloor: true,
      doors: [
        { side: 'N', offset: 430, width: 100 },
        { side: 'W', offset: 270, width: 88 },
        { side: 'E', offset: 270, width: 88 },
      ],
      interiorWalls: [
        { rx: 310, ry: 20, rw: 18, rh: 230 },
        { rx: 310, ry: 360, rw: 18, rh: 260 },
        { rx: 640, ry: 20, rw: 18, rh: 230 },
        { rx: 640, ry: 360, rw: 18, rh: 260 },
      ],
      upperWalls: [
        { rx: 340, ry: 20, rw: 18, rh: 260 },
        { rx: 630, ry: 320, rw: 18, rh: 300 },
      ],
      stairSpec: { rx: 440, ry: 535, rw: 86, rh: 58, direction: 'up-left' },
    },
    {
      id: 'jungle_cam_sur',
      name: 'Puesto Vigilancia Sur',
      shortName: 'Cámaras SE',
      category: 'cameras',
      x: 6420,
      y: 3460,
      w: 540,
      h: 400,
      floorColor: '#13201e',
      isCameraRoom: true,
      doors: [
        { side: 'N', offset: 225, width: 86 },
        { side: 'W', offset: 155, width: 82 },
      ],
      interiorWalls: [{ rx: 185, ry: 140, rw: 160, rh: 20 }],
    },
    {
      id: 'jungle_cabana_se',
      name: 'Cabaña de Madera SE',
      shortName: 'Cabaña SE',
      category: 'cabin',
      x: 6420,
      y: 4940,
      w: 560,
      h: 410,
      floorColor: '#4f3620',
      woodStyle: true,
      doors: [
        { side: 'N', offset: 235, width: 88 },
        { side: 'W', offset: 160, width: 84 },
      ],
      interiorWalls: [{ rx: 220, ry: 165, rw: 150, rh: 20 }],
    },
    // === NEW EXPANDED 10000x7500 JUNGLE WOODEN HOUSES + CERRAJERÍA + EBANISTERÍA ===
    {
      id: 'jungle_cerrajeria',
      name: 'Cabaña de Botes',
      shortName: 'Cabaña Botes',
      category: 'locksmith',
      x: 8040,
      y: 900,
      w: 580,
      h: 420,
      floorColor: '#4c341f',
      woodStyle: true,
      doors: [
        { side: 'W', offset: 165, width: 88 },
        { side: 'S', offset: 245, width: 88 },
      ],
      interiorWalls: [{ rx: 210, ry: 145, rw: 170, rh: 20 }],
    },
    {
      id: 'jungle_ebanisteria',
      name: 'Cabaña del Muelle',
      shortName: 'Muelle',
      category: 'carpentry',
      x: 8060,
      y: 3560,
      w: 660,
      h: 480,
      floorColor: '#563922',
      woodStyle: true,
      doors: [
        { side: 'W', offset: 195, width: 92 },
        { side: 'N', offset: 280, width: 92 },
      ],
      interiorWalls: [
        { rx: 240, ry: 20, rw: 18, rh: 170 },
        { rx: 240, ry: 290, rw: 18, rh: 170 },
      ],
    },
    {
      id: 'jungle_casa_este',
      name: 'Casa Madera Este (2P)',
      shortName: 'Casa Madera E 2P',
      category: 'cabin',
      x: 8100,
      y: 1640,
      w: 620,
      h: 420,
      floorColor: '#4f3620',
      upperFloorColor: '#5d4128',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'W', offset: 165, width: 86 },
        { side: 'S', offset: 265, width: 86 },
      ],
      interiorWalls: [{ rx: 280, ry: 130, rw: 18, rh: 200 }],
      upperWalls: [{ rx: 280, ry: 110, rw: 18, rh: 210 }],
      stairSpec: { rx: 46, ry: 46, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'jungle_cabana_rio',
      name: 'Cabaña del Río (2P)',
      shortName: 'Cabaña Río 2P',
      category: 'cabin',
      x: 8100,
      y: 4880,
      w: 640,
      h: 460,
      floorColor: '#4d341f',
      upperFloorColor: '#5b3f27',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'N', offset: 270, width: 88 },
        { side: 'W', offset: 185, width: 86 },
      ],
      interiorWalls: [{ rx: 300, ry: 140, rw: 18, rh: 210 }],
      upperWalls: [{ rx: 300, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'jungle_casa_sur_w',
      name: 'Casa Madera Sur (2P)',
      shortName: 'Casa Madera SW',
      category: 'cabin',
      x: 1100,
      y: 5900,
      w: 660,
      h: 480,
      floorColor: '#4e3520',
      upperFloorColor: '#5d4027',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'N', offset: 280, width: 90 },
        { side: 'E', offset: 190, width: 86 },
      ],
      interiorWalls: [{ rx: 310, ry: 130, rw: 18, rh: 220 }],
      upperWalls: [{ rx: 310, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
    {
      id: 'jungle_cabana_claro',
      name: 'Cabaña del Claro (2P)',
      shortName: 'Cabaña Claro 2P',
      category: 'cabin',
      x: 4640,
      y: 5900,
      w: 680,
      h: 480,
      floorColor: '#4c331e',
      upperFloorColor: '#5c3f26',
      hasSecondFloor: true,
      woodStyle: true,
      doors: [
        { side: 'N', offset: 290, width: 90 },
        { side: 'W', offset: 190, width: 86 },
      ],
      interiorWalls: [{ rx: 330, ry: 130, rw: 18, rh: 220 }],
      upperWalls: [{ rx: 330, ry: 120, rw: 18, rh: 220 }],
      stairSpec: { rx: 48, ry: 48, rw: 76, rh: 54, direction: 'up-right' },
    },
  ];

  for (const spec of buildingSpecs) {
    buildShelterGeometry(spec, walls, doorways, shelters, stairs, chargingOutlets);
  }

  const stations: CraftingStation[] = [];

  // 5 Jungle Mission Puzzles!
  const puzzles: PuzzleNode[] = [
    {
      id: 'puzzle_templo',
      kind: 'circuits',
      title: 'Generador Solar · Templo P2',
      shortLabel: 'Circuitos (Templo P2)',
      shelterId: 'jungle_templo',
      sector: 'NE',
      floor: 1,
      x: 5380,
      y: 1140,
      solved: false,
    },
    {
      id: 'puzzle_lab',
      kind: 'keypad',
      title: 'Bóveda · Laboratorio PB',
      shortLabel: 'Código (Laboratorio)',
      shelterId: 'jungle_lab',
      sector: 'NW',
      floor: 0,
      x: 3110,
      y: 1040,
      solved: false,
    },
    {
      id: 'puzzle_torre',
      kind: 'wires',
      title: 'Antena · Torre de Radio PB',
      shortLabel: 'Cables (Torre)',
      shelterId: 'jungle_torre',
      sector: 'SE',
      floor: 0,
      x: 5280,
      y: 3600,
      solved: false,
    },
    {
      id: 'puzzle_altar',
      kind: 'sequence',
      title: 'Sello del Altar · Altar PB',
      shortLabel: 'Sello (Altar)',
      shelterId: 'jungle_altar',
      sector: 'SW',
      floor: 0,
      x: 2800,
      y: 3680,
      solved: false,
    },
    {
      id: 'puzzle_santuario',
      kind: 'frequency',
      title: 'Tótem Frecuencia · Santuario PB',
      shortLabel: 'Frecuencia (Santuario)',
      shelterId: 'jungle_santuario',
      sector: 'NE',
      floor: 0,
      x: 6680,
      y: 2640,
      solved: false,
    },
  ];

  const securityCode = generateSecurityCode(rng);
  const noteCandidates: { x: number; y: number; floor: 0 | 1; label: string }[] = [
    { x: 2850, y: 3880, floor: 0, label: 'Nota Rúnica (Altar)' },
    { x: 6720, y: 2660, floor: 0, label: 'Nota Rúnica (Santuario)' },
    { x: 1120, y: 1740, floor: 0, label: 'Nota Rúnica (Bodega)' },
    { x: 6740, y: 1140, floor: 0, label: 'Nota Rúnica (Aldea)' },
  ];
  const noteChoice = noteCandidates[Math.floor(rng() * noteCandidates.length)];
  const codeNoteSector = getSectorAt(noteChoice.x, noteChoice.y);

  const cameraTerminals: CameraTerminal[] = [
    { id: 'jterm_norte', shelterId: 'jungle_cam_norte', name: 'Vigilancia Selva NW', sector: 'NW', floor: 0, x: 3780, y: 1000 },
    { id: 'jterm_sur', shelterId: 'jungle_cam_sur', name: 'Vigilancia Selva SE', sector: 'SE', floor: 0, x: 6820, y: 3680 },
  ];

  // Giant ancient jungle trees & stone ruins for spell cover!
  const jungleTreesAndRuins: [number, number, number, number, 'tree' | 'ruin'][] = [
    [1760, 2940, 74, 74, 'tree'], [2040, 3440, 68, 68, 'tree'], [3580, 2960, 76, 76, 'ruin'],
    [3920, 3420, 74, 74, 'tree'], [4460, 2980, 78, 78, 'tree'], [5540, 2960, 72, 72, 'ruin'],
    [5780, 3520, 74, 74, 'tree'], [1660, 1460, 76, 76, 'tree'], [2000, 2460, 72, 72, 'tree'],
    [3960, 1680, 78, 78, 'ruin'], [5760, 1740, 74, 74, 'tree'], [7240, 1540, 76, 76, 'tree'],
    [7280, 2720, 74, 74, 'tree'], [7240, 4120, 78, 78, 'tree'], [3540, 4340, 74, 74, 'ruin'],
    [1640, 4340, 76, 76, 'tree'], [5640, 4960, 76, 76, 'tree'], [3640, 5260, 72, 72, 'tree'],
    [1420, 5140, 78, 78, 'tree'], [6960, 5120, 76, 76, 'ruin'], [1840, 2020, 68, 68, 'tree'],
    [4860, 2020, 68, 68, 'ruin'], [6520, 1980, 74, 74, 'tree'], [3280, 1780, 72, 72, 'tree'],
  ];
  jungleTreesAndRuins.forEach(([x, y, w, h, kind], i) => {
    walls.push({ id: `j_obs_${i}`, floor: 0, x, y, w, h, kind, blocksLight: true });
  });

  const breakers: PowerBreaker[] = [
    { id: 'jbreaker_nw', sector: 'NW', label: 'Generador NW', x: 2380, y: 1620, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'jbreaker_ne', sector: 'NE', label: 'Generador NE', x: 5920, y: 1700, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'jbreaker_sw', sector: 'SW', label: 'Generador SW', x: 2380, y: 4160, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'jbreaker_se', sector: 'SE', label: 'Generador SE', x: 5920, y: 4160, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
  ];

  // Camp torches / solar beacons along trails
  const lampCoords: [number, number][] = [
    [1100, 3040], [2340, 3040], [3980, 3040], [4420, 3040], [5880, 3040], [7420, 3040],
    [2340, 1520], [5000, 1760], [6260, 1760], [2340, 4560], [5000, 4560], [6260, 4560],
  ];
  const streetLamps: StreetLamp[] = lampCoords.map(([x, y], i) => ({
    id: `jlamp_${i}`,
    sector: getSectorAt(x, y),
    x,
    y,
    radius: 230,
    flickerPhase: rng() * Math.PI * 2,
    broken: false,
  }));

  // Ritual bonfires (eerie orange flames in the dark jungle!)
  const burningBarrels: BurningBarrel[] = [
    { id: 'jfire_ritual', x: 4200, y: 3160, radius: 240, phase: 0.3 },
    { id: 'jfire_altar', x: 2850, y: 3320, radius: 205, phase: 1.4 },
    { id: 'jfire_templo', x: 5000, y: 1760, radius: 215, phase: 2.2 },
    { id: 'jfire_aldea', x: 6320, y: 1460, radius: 190, phase: 3.1 },
    { id: 'jfire_torre', x: 4960, y: 4220, radius: 195, phase: 4.0 },
    { id: 'jfire_sw', x: 1580, y: 3860, radius: 185, phase: 5.1 },
    { id: 'jfire_nw', x: 1940, y: 820, radius: 185, phase: 2.7 },
  ];

  // 12 STRATEGICALLY PLACED MOVABLE CAMERAS in La Selva (overlooking River Boat, Temple, Generators & main trails)
  const cameras: CameraNode[] = [
    makeCam('jcam_1', 'CAM-01', 'Claro del Ritual', 4185, 3160, 0.78, 540),
    makeCam('jcam_2', 'CAM-02', 'Muelle · Bote del Río', 9120, 3160, 0.0, 560),
    makeCam('jcam_3', 'CAM-03', 'Templo Mayor', 5020, 1740, 1.57, 540),
    makeCam('jcam_4', 'CAM-04', 'Laboratorio Selva', 2880, 1520, 1.57, 530),
    makeCam('jcam_5', 'CAM-05', 'Torre de Radio', 4960, 3320, 0.4, 540),
    makeCam('jcam_6', 'CAM-06', 'Altar · Camino Ritual', 2840, 3260, -0.35, 530),
    makeCam('jcam_7', 'CAM-07', 'Generador NW', 2320, 1640, 2.2, 520),
    makeCam('jcam_8', 'CAM-08', 'Generador NE', 6020, 1740, 2.6, 520),
    makeCam('jcam_9', 'CAM-09', 'Aldea Abandonada', 6760, 1440, 2.0, 530),
    makeCam('jcam_10', 'CAM-10', 'Generador SE', 6020, 4160, 0.6, 520),
    makeCam('jcam_11', 'CAM-11', 'Sendero al Río', 7780, 3160, 0.0, 540),
    makeCam('jcam_12', 'CAM-12', 'Cabaña Explorador', 1540, 3580, 2.4, 530),
  ];

  // RIVER + BOAT ESCAPE: Jungle connects to an eastern river; assemble the boat with 5 scattered parts!
  const riverRect = { x: 9420, y: 0, w: 580, h: WORLD_H };
  const requiredPartIds = ['boat_hull', 'boat_motor', 'boat_oars', 'boat_fuel', 'boat_propeller'];
  const escapeRoutes: EscapeRoute[] = [
    {
      id: 'jesc_boat',
      name: 'Bote del Río',
      sector: getSectorAt(9340, 3160),
      x: 9340,
      y: 3160,
      radius: 115,
      activeThisSession: true,
      unlocked: false,
      extractProgress: 0,
    },
  ];
  const secretEscape: EscapeRoute = {
    id: 'sec_portal_selva',
    name: 'Portal Ancestral',
    sector: getSectorAt(3860, 3860),
    x: 3860,
    y: 3860,
    radius: 96,
    activeThisSession: false,
    unlocked: false,
    extractProgress: 0,
  };

  // Dense jungle bushes & indoor hiding spots
  const hidingZones: HidingZone[] = [
    { id: 'jhide_b1', kind: 'bush', label: 'Maleza densa', floor: 0, x: 1740, y: 3480, radius: 56, interactive: false },
    { id: 'jhide_b2', kind: 'bush', label: 'Maleza densa', floor: 0, x: 740, y: 3740, radius: 56, interactive: false },
    { id: 'jhide_b3', kind: 'bush', label: 'Maleza densa', floor: 0, x: 2040, y: 1780, radius: 56, interactive: false },
    { id: 'jhide_b4', kind: 'bush', label: 'Maleza densa', floor: 0, x: 5760, y: 1380, radius: 56, interactive: false },
    { id: 'jhide_b5', kind: 'bush', label: 'Maleza densa', floor: 0, x: 5860, y: 2880, radius: 56, interactive: false },
    { id: 'jhide_b6', kind: 'bush', label: 'Maleza densa', floor: 0, x: 5760, y: 3840, radius: 56, interactive: false },
    { id: 'jhide_b7', kind: 'bush', label: 'Maleza densa', floor: 0, x: 3420, y: 5220, radius: 56, interactive: false },
    { id: 'jhide_b8', kind: 'bush', label: 'Maleza densa', floor: 0, x: 7220, y: 3720, radius: 56, interactive: false },
    { id: 'jhide_b9', kind: 'bush', label: 'Maleza densa', floor: 0, x: 3680, y: 1920, radius: 58, interactive: false },
    { id: 'jhide_b10', kind: 'bush', label: 'Maleza densa', floor: 0, x: 4680, y: 4460, radius: 58, interactive: false },

    { id: 'jspot_cab_f0', kind: 'closet', label: 'Armario Cabaña (PB)', floor: 0, x: 940, y: 3790, radius: 32, interactive: true },
    { id: 'jspot_cab_f1', kind: 'bed', label: 'Litera (P2)', floor: 1, x: 1310, y: 3540, radius: 36, interactive: true },
    { id: 'jspot_templo_f0', kind: 'closet', label: 'Sarcófago (PB)', floor: 0, x: 4590, y: 1000, radius: 34, interactive: true },
    { id: 'jspot_templo_f1', kind: 'closet', label: 'Nicho Templo (P2)', floor: 1, x: 4610, y: 1480, radius: 34, interactive: true },
    { id: 'jspot_lab_f0', kind: 'locker', label: 'Taquilla Lab (PB)', floor: 0, x: 2580, y: 1320, radius: 32, interactive: true },
    { id: 'jspot_lab_f1', kind: 'locker', label: 'Armario Lab (P2)', floor: 1, x: 3130, y: 1310, radius: 32, interactive: true },
    { id: 'jspot_torre_f0', kind: 'locker', label: 'Casillero Torre (PB)', floor: 0, x: 4590, y: 3980, radius: 32, interactive: true },
    { id: 'jspot_altar_f0', kind: 'closet', label: 'Nicho del Altar', floor: 0, x: 3130, y: 3880, radius: 32, interactive: true },
    { id: 'jspot_cam_nw', kind: 'locker', label: 'Armario Puesto NW', floor: 0, x: 3500, y: 970, radius: 32, interactive: true },
    { id: 'jspot_cam_se', kind: 'locker', label: 'Armario Puesto SE', floor: 0, x: 6510, y: 3780, radius: 32, interactive: true },
  ];

  const propSeeds: { floor: 0 | 1; kind: PhysicsProp['kind']; x: number; y: number }[] = [
    { floor: 0, kind: 'crate', x: 1520, y: 3520 },
    { floor: 0, kind: 'barrel', x: 1620, y: 3740 },
    { floor: 0, kind: 'crate', x: 2400, y: 1140 },
    { floor: 0, kind: 'barrel', x: 4020, y: 3130 },
    { floor: 0, kind: 'crate', x: 4380, y: 1400 },
    { floor: 0, kind: 'barrel', x: 6320, y: 1160 },
    { floor: 0, kind: 'crate', x: 5620, y: 3740 },
    { floor: 0, kind: 'barrel', x: 3360, y: 3680 },
  ];
  const props: PhysicsProp[] = propSeeds.map((ps, i) => ({
    id: `jprop_${i}`,
    floor: ps.floor,
    kind: ps.kind,
    x: ps.x,
    y: ps.y,
    vx: 0,
    vy: 0,
    radius: ps.kind === 'barrel' ? 15 : 17,
    mass: ps.kind === 'barrel' ? 1.25 : 0.9,
    friction: 3.8,
    angle: rng() * Math.PI * 2,
    angularVel: 0,
    lastImpactSound: -10,
  }));

  const pickups: Pickup[] = [
    { id: 'jpk_1', floor: 0, kind: 'planks', x: 1280, y: 3580, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'jpk_bat1', floor: 0, kind: 'bat', x: 1150, y: 3700, amount: 22, collected: false, respawnTimer: 0 },
    { id: 'jpk_axe_start', floor: 0, kind: 'axe', x: 1280, y: 3720, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'jpk_machete_start', floor: 0, kind: 'machete', x: 1160, y: 3560, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'jpu_tablet_start', floor: 0, kind: 'tablet_cctv', x: 1020, y: 3560, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'jpk_axe2', floor: 0, kind: 'axe', x: 1120, y: 2620, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'jpk_axe3', floor: 0, kind: 'axe', x: 6680, y: 1120, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'jpk_machete2', floor: 0, kind: 'machete', x: 4820, y: 3720, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'jpk_pistol1', floor: 1, kind: 'pistol', x: 1200, y: 3600, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'jpk_pistol2', floor: 0, kind: 'pistol', x: 2880, y: 1140, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'jpk_pistol3', floor: 1, kind: 'pistol', x: 4820, y: 1100, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'jpk_shotgun1', floor: 0, kind: 'shotgun', x: 1040, y: 1120, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'jpk_shotgun2', floor: 0, kind: 'shotgun', x: 4720, y: 2640, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'jpk_shotgun3', floor: 0, kind: 'shotgun', x: 6680, y: 5120, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'jpk_rifle1', floor: 0, kind: 'rifle', x: 2940, y: 1240, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'jpk_rifle2', floor: 0, kind: 'rifle', x: 6720, y: 3680, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'jpk_crossbow1', floor: 0, kind: 'crossbow', x: 1420, y: 3560, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'jpk_crossbow2', floor: 0, kind: 'crossbow', x: 4920, y: 1220, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'jpk_flash1', floor: 0, kind: 'flash', x: 1580, y: 3660, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'jpk_flash2', floor: 0, kind: 'flash', x: 4860, y: 2740, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'jpk_ammo_start', floor: 0, kind: 'ammo', x: 1360, y: 3620, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'jpk_ammo1', floor: 1, kind: 'ammo', x: 2980, y: 1100, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'jpk_ammo2', floor: 0, kind: 'ammo', x: 6620, y: 3600, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'jpk_ammo3', floor: 1, kind: 'ammo', x: 5160, y: 3840, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'jpk_shells1', floor: 0, kind: 'shotgun_ammo', x: 2960, y: 1240, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'jpk_shells2', floor: 0, kind: 'shotgun_ammo', x: 4860, y: 1420, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'jpk_rammo1', floor: 0, kind: 'rifle_ammo', x: 3060, y: 1300, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'jpk_rammo2', floor: 0, kind: 'rifle_ammo', x: 6780, y: 1220, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'jpk_bolts1', floor: 0, kind: 'bolts', x: 1380, y: 3500, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'jpk_bolts2', floor: 0, kind: 'bolts', x: 4820, y: 2680, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'jpk_code_note', floor: noteChoice.floor, kind: 'code_note', x: noteChoice.x, y: noteChoice.y, amount: 1, collected: false, respawnTimer: 0, label: noteChoice.label },
    { id: 'jpu_tablet_2', floor: 0, kind: 'tablet_cctv', x: 4960, y: 1380, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'jpu_light_1', floor: 0, kind: 'map_light', x: 1750, y: 3620, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },
    { id: 'jpu_light_2', floor: 0, kind: 'map_light', x: 4200, y: 3090, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },
    // 5 Boat Escape Parts scattered across La Selva
    { id: 'part_boat_hull', floor: 0, kind: 'escape_part', partId: 'boat_hull', x: 6820, y: 1200, amount: 1, collected: false, respawnTimer: 0, label: 'Casco de Madera' },
    { id: 'part_boat_motor', floor: 0, kind: 'escape_part', partId: 'boat_motor', x: 2820, y: 1260, amount: 1, collected: false, respawnTimer: 0, label: 'Motor Fuera de Borda' },
    { id: 'part_boat_oars', floor: 0, kind: 'escape_part', partId: 'boat_oars', x: 3240, y: 5340, amount: 1, collected: false, respawnTimer: 0, label: 'Remos' },
    { id: 'part_boat_fuel', floor: 0, kind: 'escape_part', partId: 'boat_fuel', x: 5020, y: 3780, amount: 1, collected: false, respawnTimer: 0, label: 'Combustible' },
    { id: 'part_boat_propeller', floor: 0, kind: 'escape_part', partId: 'boat_propeller', x: 5040, y: 1260, amount: 1, collected: false, respawnTimer: 0, label: 'Hélice' },
    { id: 'jpk_2', floor: 0, kind: 'planks', x: 1020, y: 1140, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'jpk_3', floor: 0, kind: 'planks', x: 6760, y: 1180, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'jpk_4', floor: 0, kind: 'planks', x: 4920, y: 3900, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'jpk_5', floor: 0, kind: 'planks', x: 8340, y: 1840, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'jpk_bat_s1', floor: 0, kind: 'battery', x: 1360, y: 1060, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'jpk_bat_s2', floor: 0, kind: 'battery', x: 6840, y: 1060, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'jpk_med1', floor: 0, kind: 'medkit', x: 4700, y: 1260, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'jpk_med2', floor: 0, kind: 'medkit', x: 1120, y: 1800, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'jpk_med3', floor: 0, kind: 'medkit', x: 8360, y: 5060, amount: 1, collected: false, respawnTimer: 0 },
  ];

  // Start right beside the doorway of Casa de Madera Explorador so the wooden house & plank floors are visible immediately!
  const playerSpawn = { x: 1475, y: 3650 };

  return {
    mapId: 'selva',
    seed,
    width: WORLD_W,
    height: WORLD_H,
    playerSpawn,
    entranceSpawnPos: null,
    securityCode,
    codeNoteSector,
    walls,
    doorways,
    stairs,
    shelters,
    chargingOutlets,
    puzzles,
    stations,
    vents: [],
    ventTunnels: [],
    cameraTerminals,
    breakers,
    streetLamps,
    burningBarrels,
    cameras,
    escapeKind: 'boat',
    requiredPartIds,
    riverRect,
    escapeRoutes,
    secretEscape,
    hidingZones,
    props,
    pickups,
    roads,
    sidewalks,
    streetLabels,
    cars: [],
    lockers: [],
    parkingRect: null,
  };
}

// ==================== MAP 3: LA FACTORÍA (10000 x 7500 · HARDEST MAP) ====================

export function generateFactoryMap(seed: number): WorldMap {
  const rng = createRng(seed ^ 0xfa0701);
  const walls: Wall[] = [];
  const doorways: Doorway[] = [];
  const shelters: Shelter[] = [];
  const stairs: Staircase[] = [];
  const chargingOutlets: ChargingOutlet[] = [];

  // Massive industrial compound concrete roadways & loading lanes
  const roads: Rect[] = [
    { x: 0, y: 560, w: WORLD_W, h: 155 }, // Vial Norte de Carga
    { x: 0, y: 2200, w: WORLD_W, h: 155 }, // Corredor Turbinas
    { x: 0, y: 3660, w: WORLD_W, h: 190 }, // Arteria Industrial Central (Entrada Principal -> Puente Industrial)
    { x: 0, y: 5160, w: WORLD_W, h: 155 }, // Vial Sur de Almacenes
    { x: 0, y: 6680, w: WORLD_W, h: 145 }, // Perímetro Sur
    { x: 640, y: 0, w: 155, h: WORLD_H }, // Acceso Entrada Principal
    { x: 2420, y: 560, w: 140, h: 6265 }, // Calzada Oeste
    { x: 4880, y: 0, w: 190, h: WORLD_H }, // Avenida Planta Central
    { x: 7360, y: 560, w: 140, h: 6265 }, // Calzada Este
    { x: 9240, y: 560, w: 145, h: 6265 }, // Muelle de Carga Este
  ];

  const sidewalks: Rect[] = [
    { x: 0, y: 3630, w: WORLD_W, h: 30 },
    { x: 0, y: 3850, w: WORLD_W, h: 30 },
    { x: 4850, y: 0, w: 30, h: WORLD_H },
    { x: 5070, y: 0, w: 30, h: WORLD_H },
  ];

  const streetLabels = [
    { text: 'ENTRADA PRINCIPAL · CAM-01', x: 980, y: 3760 },
    { text: 'PATIO PLANTA ELÉCTRICA', x: 4975, y: 3760 },
    { text: 'MUELLE ESTE', x: 8420, y: 3760 },
    { text: 'CORREDOR TURBINAS', x: 6180, y: 2280 },
    { text: 'VIAL NORTE', x: 3640, y: 640 },
    { text: 'ESTACIONAMIENTO · VIAL SUR', x: 1640, y: 5240 },
    { text: 'VIAL ALMACENES', x: 3640, y: 5240 },
    { text: 'AV. CENTRAL FACTORÍA', x: 4975, y: 1560, vertical: true },
  ];

  // 17 Enormous Industrial Buildings & Halls!
  const buildingSpecs: BuildingSpec[] = [
    // ENTRANCE GATEHOUSE (CAM-01 watches here; hostile workers enter through here!)
    {
      id: 'fac_entrada',
      name: 'Entrada Principal',
      shortName: 'Entrada (CAM-01)',
      category: 'entrance',
      x: 110,
      y: 3260,
      w: 440,
      h: 340,
      floorColor: '#1e242c',
      industrialStyle: true,
      doors: [
        { side: 'E', offset: 120, width: 96 },
        { side: 'S', offset: 175, width: 96 },
      ],
    },
    // SINGLE CAMERA ROOM FOR THE ENTIRE COMPOUND!
    {
      id: 'fac_camaras',
      name: 'Cuarto de Cámaras Único',
      shortName: 'Cámaras (Único)',
      category: 'cameras',
      x: 2740,
      y: 920,
      w: 620,
      h: 440,
      floorColor: '#132028',
      industrialStyle: true,
      isCameraRoom: true,
      doors: [
        { side: 'S', offset: 260, width: 90 },
        { side: 'W', offset: 175, width: 86 },
        { side: 'E', offset: 175, width: 86 },
      ],
      interiorWalls: [{ rx: 220, ry: 165, rw: 180, rh: 20 }],
    },
    // CENTRAL ARTIFICIAL POWER PLANT (Keeps entire Factoría illuminated — can shut down & must be restarted!)
    {
      id: 'fac_planta',
      name: 'Planta Eléctrica Central',
      shortName: 'Planta Eléctrica',
      category: 'power_plant',
      x: 5260,
      y: 1240,
      w: 960,
      h: 720,
      floorColor: '#1b222a',
      upperFloorColor: '#232c36',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'W', offset: 310, width: 98 },
        { side: 'S', offset: 430, width: 98 },
        { side: 'E', offset: 310, width: 96 },
      ],
      interiorWalls: [
        { rx: 320, ry: 20, rw: 18, rh: 240 },
        { rx: 320, ry: 440, rw: 18, rh: 260 },
        { rx: 640, ry: 160, rw: 18, rh: 360 },
      ],
      upperWalls: [{ rx: 460, ry: 20, rw: 18, rh: 300 }],
      stairSpec: { rx: 54, ry: 54, rw: 84, rh: 56, direction: 'up-right' },
    },
    // HUGE HALLS (NW)
    {
      id: 'fac_almacen_a',
      name: 'Almacén de Recursos A (2P)',
      shortName: 'Almacén A (2P)',
      category: 'warehouse',
      x: 980,
      y: 900,
      w: 1120,
      h: 760,
      floorColor: '#1d2228',
      upperFloorColor: '#252b33',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'S', offset: 490, width: 100 },
        { side: 'E', offset: 320, width: 96 },
        { side: 'W', offset: 320, width: 96 },
      ],
      interiorWalls: [
        { rx: 360, ry: 140, rw: 22, rh: 420 },
        { rx: 740, ry: 140, rw: 22, rh: 420 },
      ],
      upperWalls: [{ rx: 540, ry: 120, rw: 20, rh: 440 }],
      stairSpec: { rx: 56, ry: 56, rw: 84, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_oficinas',
      name: 'Oficinas de Seguridad (2P)',
      shortName: 'Oficinas (2P)',
      category: 'office',
      x: 2740,
      y: 2540,
      w: 1020,
      h: 720,
      floorColor: '#1b2029',
      upperFloorColor: '#242b38',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 460, width: 96 },
        { side: 'S', offset: 460, width: 96 },
        { side: 'W', offset: 310, width: 90 },
      ],
      interiorWalls: [
        { rx: 340, ry: 20, rw: 18, rh: 240 },
        { rx: 680, ry: 420, rw: 18, rh: 280 },
      ],
      upperWalls: [{ rx: 500, ry: 140, rw: 18, rh: 380 }],
      stairSpec: { rx: 54, ry: 54, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_control',
      name: 'Control de Turno',
      shortName: 'Control Turno',
      category: 'office',
      x: 980,
      y: 2540,
      w: 840,
      h: 580,
      floorColor: '#1c2128',
      industrialStyle: true,
      doors: [
        { side: 'S', offset: 370, width: 94 },
        { side: 'E', offset: 240, width: 90 },
      ],
      interiorWalls: [{ rx: 360, ry: 150, rw: 20, rh: 260 }],
    },
    // NE HALLS
    {
      id: 'fac_fundicion',
      name: 'Fundición Norte (2P)',
      shortName: 'Fundición (2P)',
      category: 'foundry',
      x: 7660,
      y: 880,
      w: 1220,
      h: 820,
      floorColor: '#231d1c',
      upperFloorColor: '#2d2422',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'W', offset: 360, width: 100 },
        { side: 'S', offset: 560, width: 100 },
        { side: 'E', offset: 360, width: 96 },
      ],
      interiorWalls: [
        { rx: 410, ry: 140, rw: 24, rh: 460 },
        { rx: 810, ry: 140, rw: 24, rh: 460 },
      ],
      upperWalls: [{ rx: 600, ry: 140, rw: 20, rh: 460 }],
      stairSpec: { rx: 56, ry: 56, rw: 84, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_cerrajeria',
      name: 'Taller de Mantenimiento',
      shortName: 'Mantenimiento',
      category: 'locksmith',
      x: 7680,
      y: 2540,
      w: 720,
      h: 520,
      floorColor: '#1f252c',
      industrialStyle: true,
      doors: [
        { side: 'W', offset: 215, width: 92 },
        { side: 'S', offset: 315, width: 92 },
      ],
      interiorWalls: [{ rx: 280, ry: 180, rw: 180, rh: 20 }],
    },
    {
      id: 'fac_turbinas',
      name: 'Nave de Turbinas',
      shortName: 'Turbinas',
      category: 'foundry',
      x: 5260,
      y: 2540,
      w: 980,
      h: 640,
      floorColor: '#1e2228',
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 440, width: 96 },
        { side: 'S', offset: 440, width: 96 },
        { side: 'E', offset: 270, width: 92 },
      ],
      interiorWalls: [{ rx: 460, ry: 150, rw: 22, rh: 320 }],
    },
    // SW HALLS
    {
      id: 'fac_ensamblaje',
      name: 'Nave de Ensamblaje (2P)',
      shortName: 'Ensamblaje (2P)',
      category: 'warehouse',
      x: 980,
      y: 4100,
      w: 1180,
      h: 820,
      floorColor: '#1c222a',
      upperFloorColor: '#242b34',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 530, width: 100 },
        { side: 'E', offset: 360, width: 96 },
        { side: 'S', offset: 530, width: 96 },
      ],
      interiorWalls: [
        { rx: 390, ry: 140, rw: 22, rh: 460 },
        { rx: 780, ry: 140, rw: 22, rh: 460 },
      ],
      upperWalls: [{ rx: 580, ry: 140, rw: 20, rh: 460 }],
      stairSpec: { rx: 56, ry: 56, rw: 84, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_laboratorio',
      name: 'Laboratorio Industrial (2P)',
      shortName: 'Lab Industrial',
      category: 'lab',
      x: 2740,
      y: 4100,
      w: 1040,
      h: 760,
      floorColor: '#172326',
      upperFloorColor: '#1e2d31',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 470, width: 96 },
        { side: 'S', offset: 470, width: 96 },
        { side: 'W', offset: 330, width: 92 },
      ],
      interiorWalls: [
        { rx: 340, ry: 150, rw: 20, rh: 400 },
        { rx: 690, ry: 150, rw: 20, rh: 400 },
      ],
      upperWalls: [{ rx: 510, ry: 120, rw: 18, rh: 440 }],
      stairSpec: { rx: 54, ry: 54, rw: 82, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_deposito_sur',
      name: 'Depósito Químico Norte',
      shortName: 'Depósito Químico',
      category: 'warehouse',
      x: 3900,
      y: 920,
      w: 840,
      h: 680,
      floorColor: '#1d2224',
      industrialStyle: true,
      doors: [
        { side: 'S', offset: 370, width: 96 },
        { side: 'W', offset: 290, width: 92 },
      ],
      interiorWalls: [{ rx: 410, ry: 150, rw: 22, rh: 340 }],
    },
    {
      id: 'fac_vestidores',
      name: 'Vestidores y Casilleros',
      shortName: 'Vestidores',
      category: 'locker_room',
      x: 3920,
      y: 5520,
      w: 820,
      h: 660,
      floorColor: '#1b222c',
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 360, width: 96 },
        { side: 'W', offset: 280, width: 92 },
        { side: 'E', offset: 280, width: 92 },
      ],
      interiorWalls: [{ rx: 390, ry: 220, rw: 18, rh: 210 }],
    },
    {
      id: 'fac_barracas',
      name: 'Barracas de Trabajadores',
      shortName: 'Barracas',
      category: 'house',
      x: 2820,
      y: 5560,
      w: 940,
      h: 680,
      floorColor: '#21201f',
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 420, width: 94 },
        { side: 'W', offset: 290, width: 90 },
        { side: 'E', offset: 290, width: 90 },
      ],
      interiorWalls: [{ rx: 450, ry: 140, rw: 18, rh: 360 }],
    },
    // SE HALLS
    {
      id: 'fac_almacen_b',
      name: 'Almacén de Recursos B (2P)',
      shortName: 'Almacén B (2P)',
      category: 'warehouse',
      x: 5260,
      y: 4100,
      w: 1140,
      h: 820,
      floorColor: '#1e2329',
      upperFloorColor: '#262c34',
      hasSecondFloor: true,
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 520, width: 100 },
        { side: 'W', offset: 360, width: 96 },
        { side: 'E', offset: 360, width: 96 },
      ],
      interiorWalls: [
        { rx: 380, ry: 140, rw: 22, rh: 460 },
        { rx: 760, ry: 140, rw: 22, rh: 460 },
      ],
      upperWalls: [{ rx: 560, ry: 140, rw: 20, rh: 460 }],
      stairSpec: { rx: 56, ry: 56, rw: 84, rh: 56, direction: 'up-right' },
    },
    {
      id: 'fac_ebanisteria',
      name: 'Sala de Máquinas',
      shortName: 'Máquinas',
      category: 'carpentry',
      x: 7680,
      y: 4120,
      w: 960,
      h: 720,
      floorColor: '#3a2a1d',
      woodStyle: true,
      doors: [
        { side: 'N', offset: 430, width: 96 },
        { side: 'W', offset: 310, width: 94 },
        { side: 'E', offset: 310, width: 94 },
      ],
      interiorWalls: [
        { rx: 340, ry: 20, rw: 18, rh: 240 },
        { rx: 340, ry: 440, rw: 18, rh: 260 },
      ],
    },
    {
      id: 'fac_empaque',
      name: 'Planta de Empaque',
      shortName: 'Planta Empaque',
      category: 'warehouse',
      x: 5260,
      y: 5560,
      w: 1060,
      h: 720,
      floorColor: '#1c2128',
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 480, width: 96 },
        { side: 'E', offset: 310, width: 92 },
      ],
      interiorWalls: [{ rx: 500, ry: 160, rw: 22, rh: 360 }],
    },
    {
      id: 'fac_silo',
      name: 'Silo Sur de Carga',
      shortName: 'Silo Sur',
      category: 'foundry',
      x: 7680,
      y: 5560,
      w: 960,
      h: 720,
      floorColor: '#222124',
      industrialStyle: true,
      doors: [
        { side: 'N', offset: 430, width: 96 },
        { side: 'W', offset: 310, width: 92 },
      ],
      interiorWalls: [{ rx: 460, ry: 150, rw: 22, rh: 360 }],
    },
  ];

  for (const spec of buildingSpecs) {
    buildShelterGeometry(spec, walls, doorways, shelters, stairs, chargingOutlets);
  }

  // Interactive Stations: Power Plant, Locksmith, Carpentry, and 4 Intruder Resource Stashes!
  const stations: CraftingStation[] = [
    {
      id: 'station_power_plant',
      kind: 'power_plant',
      label: 'Planta Eléctrica',
      shelterId: 'fac_planta',
      sector: getSectorAt(5740, 1600),
      floor: 0,
      x: 5740,
      y: 1600,
    },
    {
      id: 'stash_almacen_a',
      kind: 'resource_stash',
      label: 'Recursos · Almacén A',
      shelterId: 'fac_almacen_a',
      sector: getSectorAt(1540, 1280),
      floor: 0,
      x: 1540,
      y: 1280,
      collected: false,
    },
    {
      id: 'stash_fundicion',
      kind: 'resource_stash',
      label: 'Recursos · Fundición',
      shelterId: 'fac_fundicion',
      sector: getSectorAt(8260, 1280),
      floor: 0,
      x: 8260,
      y: 1280,
      collected: false,
    },
    {
      id: 'stash_ensamblaje',
      kind: 'resource_stash',
      label: 'Recursos · Ensamblaje',
      shelterId: 'fac_ensamblaje',
      sector: getSectorAt(1560, 4520),
      floor: 0,
      x: 1560,
      y: 4520,
      collected: false,
    },
    {
      id: 'stash_almacen_b',
      kind: 'resource_stash',
      label: 'Recursos · Almacén B',
      shelterId: 'fac_almacen_b',
      sector: getSectorAt(5840, 4520),
      floor: 0,
      x: 5840,
      y: 4520,
      collected: false,
    },
  ];

  // Connected Ventilation Duct Network (hide inside AND crawl across buildings!)
  const vents: VentNode[] = [
    { id: 'vent_control', label: 'Ducto Control', shelterId: 'fac_control', sector: 'NW', x: 1420, y: 2840, connectedIds: ['vent_almacen_a', 'vent_oficinas', 'vent_ensamblaje'] },
    { id: 'vent_almacen_a', label: 'Ducto Almacén A', shelterId: 'fac_almacen_a', sector: 'NW', x: 1420, y: 1520, connectedIds: ['vent_control', 'vent_camaras'] },
    { id: 'vent_camaras', label: 'Ducto Cámaras', shelterId: 'fac_camaras', sector: 'NW', x: 3040, y: 1200, connectedIds: ['vent_almacen_a', 'vent_oficinas', 'vent_planta'] },
    { id: 'vent_oficinas', label: 'Ducto Oficinas', shelterId: 'fac_oficinas', sector: 'NW', x: 3220, y: 2840, connectedIds: ['vent_control', 'vent_camaras', 'vent_turbinas', 'vent_lab'] },
    { id: 'vent_planta', label: 'Ducto Planta Eléctrica', shelterId: 'fac_planta', sector: 'NE', x: 5680, y: 1420, connectedIds: ['vent_camaras', 'vent_turbinas', 'vent_fundicion'] },
    { id: 'vent_turbinas', label: 'Ducto Turbinas', shelterId: 'fac_turbinas', sector: 'NE', x: 5680, y: 2840, connectedIds: ['vent_oficinas', 'vent_planta', 'vent_cerrajeria', 'vent_almacen_b'] },
    { id: 'vent_fundicion', label: 'Ducto Fundición', shelterId: 'fac_fundicion', sector: 'NE', x: 8040, y: 1420, connectedIds: ['vent_planta', 'vent_cerrajeria'] },
    { id: 'vent_cerrajeria', label: 'Ducto Mantenimiento', shelterId: 'fac_cerrajeria', sector: 'NE', x: 8040, y: 2660, connectedIds: ['vent_turbinas', 'vent_fundicion', 'vent_ebanisteria'] },
    { id: 'vent_ensamblaje', label: 'Ducto Ensamblaje', shelterId: 'fac_ensamblaje', sector: 'SW', x: 1420, y: 4460, connectedIds: ['vent_control', 'vent_lab'] },
    { id: 'vent_lab', label: 'Ducto Laboratorio', shelterId: 'fac_laboratorio', sector: 'SW', x: 3220, y: 4460, connectedIds: ['vent_ensamblaje', 'vent_oficinas', 'vent_almacen_b'] },
    { id: 'vent_almacen_b', label: 'Ducto Almacén B', shelterId: 'fac_almacen_b', sector: 'SE', x: 5680, y: 4460, connectedIds: ['vent_lab', 'vent_turbinas', 'vent_ebanisteria'] },
    { id: 'vent_ebanisteria', label: 'Ducto Máquinas', shelterId: 'fac_ebanisteria', sector: 'SE', x: 8040, y: 4460, connectedIds: ['vent_cerrajeria', 'vent_almacen_b'] },
  ];

  const ventById = new Map(vents.map((v) => [v.id, v]));
  const ventTunnelPairs: [string, string][] = [
    ['vent_control', 'vent_almacen_a'],
    ['vent_almacen_a', 'vent_camaras'],
    ['vent_control', 'vent_oficinas'],
    ['vent_camaras', 'vent_oficinas'],
    ['vent_camaras', 'vent_planta'],
    ['vent_oficinas', 'vent_turbinas'],
    ['vent_planta', 'vent_turbinas'],
    ['vent_planta', 'vent_fundicion'],
    ['vent_turbinas', 'vent_cerrajeria'],
    ['vent_fundicion', 'vent_cerrajeria'],
    ['vent_control', 'vent_ensamblaje'],
    ['vent_ensamblaje', 'vent_lab'],
    ['vent_oficinas', 'vent_lab'],
    ['vent_lab', 'vent_almacen_b'],
    ['vent_turbinas', 'vent_almacen_b'],
    ['vent_almacen_b', 'vent_ebanisteria'],
    ['vent_cerrajeria', 'vent_ebanisteria'],
  ];
  const ventTunnels: VentTunnel[] = ventTunnelPairs.map(([aId, bId], idx) => {
    const a = ventById.get(aId)!;
    const b = ventById.get(bId)!;
    // Orthogonal L-shaped industrial air duct polyline for crisp navigation!
    const points =
      Math.abs(a.x - b.x) < 12 || Math.abs(a.y - b.y) < 12
        ? [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
        : [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }];
    return { id: `vt_${idx}`, fromId: aId, toId: bId, points };
  });

  // 5 Industrial Puzzles!
  const puzzles: PuzzleNode[] = [
    {
      id: 'fac_puzzle_planta',
      kind: 'circuits',
      title: 'Relé Alta Tensión · Planta P2',
      shortLabel: 'Circuitos (Planta P2)',
      shelterId: 'fac_planta',
      sector: 'NE',
      floor: 1,
      x: 5980,
      y: 1580,
      solved: false,
    },
    {
      id: 'fac_puzzle_oficinas',
      kind: 'keypad',
      title: 'Consola Maestra · Oficinas PB',
      shortLabel: 'Código (Oficinas)',
      shelterId: 'fac_oficinas',
      sector: 'NW',
      floor: 0,
      x: 3440,
      y: 2740,
      solved: false,
    },
    {
      id: 'fac_puzzle_lab',
      kind: 'wires',
      title: 'Panel Químico · Laboratorio PB',
      shortLabel: 'Cables (Lab)',
      shelterId: 'fac_laboratorio',
      sector: 'SW',
      floor: 0,
      x: 3420,
      y: 4320,
      solved: false,
    },
    {
      id: 'fac_puzzle_empaque',
      kind: 'sequence',
      title: 'Cinta Industrial · Empaque PB',
      shortLabel: 'Fusibles (Empaque)',
      shelterId: 'fac_empaque',
      sector: 'SE',
      floor: 0,
      x: 5980,
      y: 5920,
      solved: false,
    },
    {
      id: 'fac_puzzle_fundicion',
      kind: 'frequency',
      title: 'Frecuencia Horno · Fundición P2',
      shortLabel: 'Frecuencia (Fundición)',
      shelterId: 'fac_fundicion',
      sector: 'NE',
      floor: 1,
      x: 8480,
      y: 1280,
      solved: false,
    },
  ];

  const securityCode = generateSecurityCode(rng);
  const noteCandidates: { x: number; y: number; floor: 0 | 1; label: string }[] = [
    { x: 1320, y: 2760, floor: 0, label: 'Nota Código (Control Turno)' },
    { x: 3120, y: 5860, floor: 0, label: 'Nota Código (Barracas)' },
    { x: 5640, y: 2780, floor: 0, label: 'Nota Código (Turbinas)' },
  ];
  const noteChoice = noteCandidates[Math.floor(rng() * noteCandidates.length)];
  const codeNoteSector = getSectorAt(noteChoice.x, noteChoice.y);

  // STRICTLY ONE CAMERA ROOM FOR THE ENTIRE FACTORÍA!
  const cameraTerminals: CameraTerminal[] = [
    {
      id: 'term_fac_unico',
      shelterId: 'fac_camaras',
      name: 'Centro Único de Vigilancia',
      sector: 'NW',
      floor: 0,
      x: 3050,
      y: 1080,
    },
  ];

  // Industrial containers, forklifts & heavy barriers
  const staticObstacles: Omit<Wall, 'id'>[] = [
    { floor: 0, x: 2040, y: 3550, w: 120, h: 48, kind: 'car', blocksLight: true, color: '#854d0e' },
    { floor: 0, x: 4320, y: 3550, w: 120, h: 48, kind: 'car', blocksLight: true, color: '#334155' },
    { floor: 0, x: 6620, y: 3550, w: 120, h: 48, kind: 'car', blocksLight: true, color: '#9a3412' },
    { floor: 0, x: 4720, y: 1840, w: 48, h: 110, kind: 'car', blocksLight: true, color: '#475569' },
    { floor: 0, x: 4720, y: 4540, w: 48, h: 110, kind: 'car', blocksLight: true, color: '#7c2d12' },
    { floor: 0, x: 6960, y: 1920, w: 140, h: 24, kind: 'barrier', blocksLight: false },
    { floor: 0, x: 2560, y: 3920, w: 140, h: 24, kind: 'barrier', blocksLight: false },
    { floor: 0, x: 9600, y: 1050, w: 260, h: 420, kind: 'metal_wall', blocksLight: true },
    { floor: 0, x: 9600, y: 4560, w: 260, h: 420, kind: 'metal_wall', blocksLight: true },
  ];
  staticObstacles.forEach((obs, i) => walls.push({ id: `fobs_${i}`, ...obs }));

  const breakers: PowerBreaker[] = [
    { id: 'fbreaker_nw', sector: 'NW', label: 'Subestación NW', x: 2490, y: 1880, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'fbreaker_ne', sector: 'NE', label: 'Subestación NE', x: 6960, y: 1880, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'fbreaker_sw', sector: 'SW', label: 'Subestación SW', x: 2490, y: 5020, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
    { id: 'fbreaker_se', sector: 'SE', label: 'Subestación SE', x: 6960, y: 5020, powered: true, cooldown: 0, outageTimer: 0, sabotagedByKiller: false },
  ];

  // Bright industrial overhead floodlights across the entire compound
  const lampCoords: [number, number][] = [
    [900, 3600], [2100, 3600], [3500, 3600], [4975, 3600], [6400, 3600], [7800, 3600], [9000, 3600],
    [900, 3900], [2100, 3900], [3500, 3900], [4975, 3900], [6400, 3900], [7800, 3900], [9000, 3900],
    [1500, 2240], [3400, 2240], [5740, 2240], [8200, 2240],
    [1500, 5200], [3400, 5200], [5740, 5200], [8200, 5200],
    [1500, 620], [4975, 620], [8200, 620],
    [1500, 6740], [4975, 6740], [8200, 6740],
  ];
  const streetLamps: StreetLamp[] = lampCoords.map(([x, y], i) => ({
    id: `flamp_${i}`,
    sector: getSectorAt(x, y),
    x,
    y,
    radius: 340,
    flickerPhase: rng() * Math.PI * 2,
    broken: false,
  }));

  const burningBarrels: BurningBarrel[] = [
    { id: 'ffire_1', x: 8260, y: 1760, radius: 190, phase: 0.4 },
    { id: 'ffire_2', x: 4975, y: 3750, radius: 185, phase: 1.8 },
  ];

  // 12 STRATEGICALLY PLACED MOVABLE CAMERAS — CAM-01 Entrance, CAM-02 Parking Lot, CAM-03 Lockers, CAM-05 Central Avenue!
  const cameras: CameraNode[] = [
    makeCam('fcam_1', 'CAM-01', 'Puerta de Entrada', 560, 3750, 0.0, 620),
    makeCam('fcam_2', 'CAM-02', 'Estacionamiento', 1640, 5360, 1.57, 620),
    makeCam('fcam_3', 'CAM-03', 'Vestidores · Barracas', 3860, 5340, 1.3, 580),
    makeCam('fcam_4', 'CAM-04', 'Planta Eléctrica', 5740, 2060, -1.57, 580),
    makeCam('fcam_5', 'CAM-05', 'Patio Central (Av. Principal)', 4975, 3750, 0.78, 620),
    makeCam('fcam_6', 'CAM-06', 'Almacén Recursos A', 1540, 1740, -1.57, 560),
    makeCam('fcam_7', 'CAM-07', 'Oficinas · Arteria Central', 3250, 3380, 1.57, 560),
    makeCam('fcam_8', 'CAM-08', 'Fundición Norte', 8260, 1780, -1.57, 560),
    makeCam('fcam_9', 'CAM-09', 'Nave Ensamblaje', 1560, 4020, 1.57, 560),
    makeCam('fcam_10', 'CAM-10', 'Almacén Recursos B', 5840, 4020, 1.57, 560),
    makeCam('fcam_11', 'CAM-11', 'Laboratorio · Vial Sur', 3260, 4980, -1.57, 560),
    makeCam('fcam_12', 'CAM-12', 'Avenida Este', 8860, 3750, 3.14, 580),
  ];

  // LA FACTORÍA ESCAPE: Disable security tasks to unlock the Main Entrance Gate (CAM-01)!
  const escapeRoutes: EscapeRoute[] = [
    {
      id: 'fesc_gate',
      name: 'Puerta de Entrada',
      sector: getSectorAt(420, 3750),
      x: 420,
      y: 3750,
      radius: 112,
      activeThisSession: true,
      unlocked: false,
      extractProgress: 0,
    },
  ];
  const secretEscape: EscapeRoute = {
    id: 'sec_tunnel_fac',
    name: 'Túnel Subterráneo',
    sector: getSectorAt(4975, 5950),
    x: 4975,
    y: 5950,
    radius: 96,
    activeThisSession: false,
    unlocked: false,
    extractProgress: 0,
  };

  const hidingZones: HidingZone[] = [
    { id: 'fspot_control', kind: 'locker', label: 'Taquilla Control', floor: 0, x: 1080, y: 2660, radius: 34, interactive: true },
    { id: 'fspot_camaras', kind: 'locker', label: 'Armario Vigilancia', floor: 0, x: 2840, y: 1020, radius: 34, interactive: true },
    { id: 'fspot_planta', kind: 'locker', label: 'Cabina Turbinas', floor: 0, x: 5380, y: 1380, radius: 34, interactive: true },
    { id: 'fspot_oficinas', kind: 'closet', label: 'Archivo Seguridad', floor: 0, x: 2860, y: 2680, radius: 34, interactive: true },
    { id: 'fspot_almacen_a', kind: 'locker', label: 'Contenedor A', floor: 0, x: 1080, y: 1060, radius: 34, interactive: true },
    { id: 'fspot_ensamblaje', kind: 'locker', label: 'Taquilla Ensamblaje', floor: 0, x: 1080, y: 4240, radius: 34, interactive: true },
    { id: 'fspot_lab', kind: 'locker', label: 'Armario Químico', floor: 0, x: 2860, y: 4240, radius: 34, interactive: true },
    { id: 'fspot_almacen_b', kind: 'locker', label: 'Contenedor B', floor: 0, x: 5380, y: 4240, radius: 34, interactive: true },
    { id: 'fspot_fundicion', kind: 'locker', label: 'Armario Fundición', floor: 0, x: 7780, y: 1040, radius: 34, interactive: true },
    { id: 'fspot_cerrajeria', kind: 'locker', label: 'Armario Taller', floor: 0, x: 7780, y: 2660, radius: 34, interactive: true },
    { id: 'fspot_ebanisteria', kind: 'closet', label: 'Caseta Sierra', floor: 0, x: 7780, y: 4240, radius: 34, interactive: true },
    { id: 'fspot_barracas', kind: 'bed', label: 'Litera Obreros', floor: 0, x: 2940, y: 5680, radius: 36, interactive: true },
  ];

  const propSeeds: { floor: 0 | 1; kind: PhysicsProp['kind']; x: number; y: number }[] = [
    { floor: 0, kind: 'crate', x: 1680, y: 3180 },
    { floor: 0, kind: 'barrel', x: 2260, y: 3740 },
    { floor: 0, kind: 'dumpster', x: 4680, y: 3560 },
    { floor: 0, kind: 'crate', x: 5180, y: 3920 },
    { floor: 0, kind: 'barrel', x: 7240, y: 3680 },
    { floor: 0, kind: 'crate', x: 7540, y: 4460 },
    { floor: 0, kind: 'dumpster', x: 3860, y: 1460 },
    { floor: 0, kind: 'barrel', x: 6380, y: 1580 },
  ];
  const props: PhysicsProp[] = propSeeds.map((ps, i) => ({
    id: `fprop_${i}`,
    floor: ps.floor,
    kind: ps.kind,
    x: ps.x,
    y: ps.y,
    vx: 0,
    vy: 0,
    radius: ps.kind === 'dumpster' ? 24 : ps.kind === 'barrel' ? 15 : 17,
    mass: ps.kind === 'dumpster' ? 2.2 : ps.kind === 'barrel' ? 1.25 : 0.9,
    friction: 4.0,
    angle: rng() * Math.PI * 2,
    angularVel: 0,
    lastImpactSound: -10,
  }));

  // Floor planks strictly capped at 10 total!
  const pickups: Pickup[] = [
    { id: 'fpk_bat1', floor: 0, kind: 'bat', x: 1260, y: 2960, amount: 22, collected: false, respawnTimer: 0 },
    { id: 'fpk_axe1', floor: 0, kind: 'axe', x: 1580, y: 2940, amount: 18, collected: false, respawnTimer: 0, label: 'Hacha' },
    { id: 'fpk_machete1', floor: 0, kind: 'machete', x: 1420, y: 2820, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'fpk_machete2', floor: 0, kind: 'machete', x: 5520, y: 2980, amount: 28, collected: false, respawnTimer: 0, label: 'Machete' },
    { id: 'fpu_tablet', floor: 0, kind: 'tablet_cctv', x: 2920, y: 1180, amount: 100, collected: false, respawnTimer: 0, label: 'Tablet CCTV' },
    { id: 'fpk_pistol1', floor: 0, kind: 'pistol', x: 3120, y: 2880, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'fpk_pistol2', floor: 1, kind: 'pistol', x: 5640, y: 1520, amount: 14, collected: false, respawnTimer: 0 },
    { id: 'fpk_shotgun1', floor: 0, kind: 'shotgun', x: 1420, y: 4320, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'fpk_shotgun2', floor: 0, kind: 'shotgun', x: 8160, y: 1120, amount: 8, collected: false, respawnTimer: 0, label: 'Escopeta' },
    { id: 'fpk_rifle1', floor: 0, kind: 'rifle', x: 3260, y: 1320, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'fpk_rifle2', floor: 0, kind: 'rifle', x: 7860, y: 4320, amount: 30, collected: false, respawnTimer: 0, label: 'Rifle' },
    { id: 'fpk_crossbow1', floor: 0, kind: 'crossbow', x: 1540, y: 2780, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'fpk_crossbow2', floor: 0, kind: 'crossbow', x: 5720, y: 4440, amount: 10, collected: false, respawnTimer: 0, label: 'Ballesta' },
    { id: 'fpk_flash1', floor: 0, kind: 'flash', x: 1640, y: 2820, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'fpk_flash2', floor: 0, kind: 'flash', x: 5620, y: 2860, amount: 2, collected: false, respawnTimer: 0, label: 'Destello' },
    { id: 'fpk_ammo1', floor: 0, kind: 'ammo', x: 1620, y: 2740, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'fpk_ammo2', floor: 0, kind: 'ammo', x: 5680, y: 2920, amount: 12, collected: false, respawnTimer: 0 },
    { id: 'fpk_shells1', floor: 0, kind: 'shotgun_ammo', x: 3260, y: 4620, amount: 6, collected: false, respawnTimer: 0, label: 'Cartuchos' },
    { id: 'fpk_rammo1', floor: 0, kind: 'rifle_ammo', x: 3340, y: 1380, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'fpk_rammo2', floor: 0, kind: 'rifle_ammo', x: 5840, y: 2880, amount: 24, collected: false, respawnTimer: 0, label: 'Balas Rifle' },
    { id: 'fpk_bolts1', floor: 0, kind: 'bolts', x: 1480, y: 2740, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'fpk_bolts2', floor: 0, kind: 'bolts', x: 5660, y: 4520, amount: 8, collected: false, respawnTimer: 0, label: 'Virotes' },
    { id: 'fpk_code_note', floor: noteChoice.floor, kind: 'code_note', x: noteChoice.x, y: noteChoice.y, amount: 1, collected: false, respawnTimer: 0, label: noteChoice.label },
    { id: 'fpu_light_1', floor: 0, kind: 'map_light', x: 5540, y: 1720, amount: 1, collected: false, respawnTimer: 0, label: 'Bengala' },
    // Strictly 10 total floor planks across the entire Factoría!
    { id: 'fpk_pl1', floor: 0, kind: 'planks', x: 1220, y: 1180, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'fpk_pl2', floor: 0, kind: 'planks', x: 1320, y: 4680, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'fpk_pl3', floor: 0, kind: 'planks', x: 5560, y: 4660, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'fpk_pl4', floor: 0, kind: 'planks', x: 7940, y: 1460, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'fpk_pl5', floor: 0, kind: 'planks', x: 5680, y: 5860, amount: 2, collected: false, respawnTimer: 0 },
    { id: 'fpk_bat_e1', floor: 0, kind: 'battery', x: 3320, y: 1240, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'fpk_bat_e2', floor: 0, kind: 'battery', x: 6040, y: 2740, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'fpk_med1', floor: 0, kind: 'medkit', x: 3240, y: 5840, amount: 1, collected: false, respawnTimer: 0 },
    { id: 'fpk_med2', floor: 0, kind: 'medkit', x: 5980, y: 4280, amount: 1, collected: false, respawnTimer: 0 },
  ];

  // LA FACTORÍA PARKING LOT (SW Apron aligned with tactical map!) + 5 Drivable Cars with random fuel
  const parkingRect: Rect = { x: 920, y: 5420, w: 1420, h: 1120 };
  const carSpecs: { id: string; name: string; color: string; x: number; y: number }[] = [
    { id: 'car_1', name: 'Sedán Gris', color: '#64748b', x: 1150, y: 5690 },
    { id: 'car_2', name: 'Coupé Rojo', color: '#b91c1c', x: 1460, y: 5690 },
    { id: 'car_3', name: 'Hatchback Azul', color: '#1d4ed8', x: 1770, y: 5690 },
    { id: 'car_4', name: 'Sedán Blanco', color: '#cbd5e1', x: 2080, y: 5690 },
    { id: 'car_5', name: 'Compacto Negro', color: '#3f3f46', x: 1615, y: 6180 },
  ];
  const cars: DrivableCar[] = carSpecs.map((cs) => ({
    id: cs.id,
    name: cs.name,
    color: cs.color,
    x: cs.x,
    y: cs.y,
    vx: 0,
    vy: 0,
    angle: -Math.PI * 0.5, // Parked facing North toward Vial Sur
    radius: 26,
    hp: 100,
    maxHp: 100,
    fuel: Math.round(22 + rng() * 78), // Randomized luck-based fuel tank (22%..100%)
    maxFuel: 100,
    broken: false,
    ownerKillerId: null,
    occupantPlayer: false,
    hitFlash: 0,
  }));

  // 10 Searchable Lockers inside Vestidores (3-4 randomly contain car keys so you can steal cars without killing!)
  const lockerPositions: [number, number][] = [
    [4030, 5610], [4170, 5610], [4310, 5610], [4450, 5610], [4590, 5610],
    [4030, 6080], [4170, 6080], [4310, 6080], [4450, 6080], [4590, 6080],
  ];
  const lockers: LockerNode[] = lockerPositions.map(([lx, ly], idx) => ({
    id: `locker_${idx + 1}`,
    label: `Casillero #${idx + 1}`,
    shelterId: 'fac_vestidores',
    sector: getSectorAt(lx, ly),
    floor: 0,
    x: lx,
    y: ly,
    searched: false,
    hasCarKeyId: null,
  }));

  // Seed 4 random distinct lockers with keys to 4 of the 5 parked cars (luck-based search!)
  const shuffledLockerIndices = lockers.map((_, i) => i);
  for (let i = shuffledLockerIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffledLockerIndices[i];
    shuffledLockerIndices[i] = shuffledLockerIndices[j];
    shuffledLockerIndices[j] = tmp;
  }
  const shuffledCarIds = cars.map((c) => c.id);
  for (let i = shuffledCarIds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = shuffledCarIds[i];
    shuffledCarIds[i] = shuffledCarIds[j];
    shuffledCarIds[j] = tmp;
  }
  const lockerKeyCount = 4;
  for (let i = 0; i < lockerKeyCount; i++) {
    lockers[shuffledLockerIndices[i]].hasCarKeyId = shuffledCarIds[i];
  }

  // Intruder infiltrates near Control de Turno (right next to a Ventilation Grate!)
  const playerSpawn = { x: 1480, y: 2940 };

  return {
    mapId: 'factoria',
    seed,
    width: WORLD_W,
    height: WORLD_H,
    playerSpawn,
    entranceSpawnPos: { x: 420, y: 3750 },
    securityCode,
    codeNoteSector,
    walls,
    doorways,
    stairs,
    shelters,
    chargingOutlets,
    puzzles,
    stations,
    vents,
    ventTunnels,
    cameraTerminals,
    breakers,
    streetLamps,
    burningBarrels,
    cameras,
    escapeKind: 'factory_gate',
    requiredPartIds: [],
    riverRect: null,
    escapeRoutes,
    secretEscape,
    hidingZones,
    props,
    pickups,
    roads,
    sidewalks,
    streetLabels,
    cars,
    lockers,
    parkingRect,
  };
}
