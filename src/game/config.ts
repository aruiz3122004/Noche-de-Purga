import { Pickup } from './types';

export type BindableAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'sprint'
  | 'interact'
  | 'attack'
  | 'flashlight'
  | 'cycleWeapon'
  | 'reload'
  | 'inventory'
  | 'cctv'
  | 'toggleMap'
  | 'weapon1'
  | 'weapon2'
  | 'weapon3'
  | 'weapon4'
  | 'weapon5'
  | 'weapon6'
  | 'weapon7'
  | 'weapon8';

/**
 * Input binding code:
 * - KeyboardEvent.code (e.g. 'KeyW', 'Space', 'ShiftLeft', 'Digit1', 'KeyM')
 * - Mouse buttons: 'Mouse0' (left), 'Mouse1' (middle), 'Mouse2' (right)
 * - Scroll wheel: 'Wheel'
 */
export type InputBinding = string;

export type KeyBindings = Record<BindableAction, InputBinding>;

export interface LootEditorConfig {
  // Weapons
  bat: boolean;
  axe: boolean;
  pistol: boolean;
  shotgun: boolean;
  machete: boolean;
  rifle: boolean;
  crossbow: boolean;
  flash: boolean;
  // Items & Gear
  medkit: boolean;
  battery: boolean;
  plank: boolean;
  tablet: boolean;
  map_light: boolean;
  ammo_crates: boolean;
}

export type PlayerSkinId =
  | 'survivor'
  | 'tactical'
  | 'medic'
  | 'hunter'
  | 'hazard'
  | 'crimson'
  | 'ghost'
  | 'firefighter'
  | 'cyber'
  | 'desert'
  | 'knight'
  | 'shadow';

export interface PlayerSkinDef {
  id: PlayerSkinId;
  name: string;
  tagline: string;
  boots: string;
  jacket: string;
  jacketStroke: string;
  sleeves: string;
  head: string;
  face: string;
  accent: string;
  style:
    | 'classic'
    | 'visor'
    | 'medic_cross'
    | 'hood'
    | 'hazmat'
    | 'trench'
    | 'stripes'
    | 'cyber'
    | 'scarf'
    | 'armor'
    | 'mask';
}

export interface GlobalGameConfig {
  keybinds: KeyBindings;
  loot: LootEditorConfig;
  skinId: PlayerSkinId;
  showIntroCinematic: boolean;
  sensitivity: number;
}

export const GLOBAL_CONFIG_STORAGE_KEY = 'noche_de_purga_global_config_v1';

export const DEFAULT_KEYBINDS: KeyBindings = {
  moveUp: 'KeyW',
  moveDown: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  interact: 'Space',
  attack: 'Mouse0',
  flashlight: 'Mouse2',
  cycleWeapon: 'Wheel',
  reload: 'KeyR',
  inventory: 'KeyI',
  cctv: 'KeyQ',
  toggleMap: 'KeyM',
  weapon1: 'Digit1',
  weapon2: 'Digit2',
  weapon3: 'Digit3',
  weapon4: 'Digit4',
  weapon5: 'Digit5',
  weapon6: 'Digit6',
  weapon7: 'Digit7',
  weapon8: 'Digit8',
};

export const DEFAULT_LOOT_CONFIG: LootEditorConfig = {
  bat: true,
  axe: true,
  pistol: true,
  shotgun: true,
  machete: true,
  rifle: true,
  crossbow: true,
  flash: true,
  medkit: true,
  battery: true,
  plank: true,
  tablet: true,
  map_light: true,
  ammo_crates: true,
};

export const PLAYER_SKINS: PlayerSkinDef[] = [
  {
    id: 'survivor',
    name: 'Superviviente',
    tagline: 'Chaqueta gris pizarra estándar',
    boots: '#111827',
    jacket: '#334155',
    jacketStroke: 'rgba(255,255,255,0.16)',
    sleeves: '#475569',
    head: '#1e293b',
    face: '#d6c5b3',
    accent: '#94a3b8',
    style: 'classic',
  },
  {
    id: 'tactical',
    name: 'Operativo',
    tagline: 'Chaleco Kevlar negro y visor táctico',
    boots: '#09090b',
    jacket: '#18181b',
    jacketStroke: 'rgba(220,38,38,0.45)',
    sleeves: '#365314',
    head: '#0f172a',
    face: '#dc2626',
    accent: '#dc2626',
    style: 'visor',
  },
  {
    id: 'medic',
    name: 'Paramédico',
    tagline: 'Abrigo clínico blanco con cruz carmesí',
    boots: '#1f2937',
    jacket: '#e2e8f0',
    jacketStroke: 'rgba(15,23,42,0.45)',
    sleeves: '#cbd5e1',
    head: '#1e293b',
    face: '#e7d2be',
    accent: '#dc2626',
    style: 'medic_cross',
  },
  {
    id: 'hunter',
    name: 'Cazador',
    tagline: 'Capucha forestal y correa de cuero',
    boots: '#1c1917',
    jacket: '#14532d',
    jacketStroke: 'rgba(163,230,53,0.22)',
    sleeves: '#166534',
    head: '#052e16',
    face: '#c8b29b',
    accent: '#78350f',
    style: 'hood',
  },
  {
    id: 'hazard',
    name: 'Riesgo Bio',
    tagline: 'Traje industrial amarillo y máscara',
    boots: '#0f172a',
    jacket: '#ca8a04',
    jacketStroke: 'rgba(254,240,138,0.45)',
    sleeves: '#a16207',
    head: '#111827',
    face: '#fde047',
    accent: '#18181b',
    style: 'hazmat',
  },
  {
    id: 'crimson',
    name: 'Vigilante',
    tagline: 'Gabardina carmesí oscura y ribete plateado',
    boots: '#09090b',
    jacket: '#7f1d1d',
    jacketStroke: 'rgba(248,250,252,0.3)',
    sleeves: '#450a0a',
    head: '#1c1917',
    face: '#e5e5e5',
    accent: '#f5f5f4',
    style: 'trench',
  },
  {
    id: 'ghost',
    name: 'Espectro',
    tagline: 'Equipo ártico blanco y visor azul hielo',
    boots: '#334155',
    jacket: '#f1f5f9',
    jacketStroke: 'rgba(56,189,248,0.5)',
    sleeves: '#cbd5e1',
    head: '#e2e8f0',
    face: '#38bdf8',
    accent: '#38bdf8',
    style: 'visor',
  },
  {
    id: 'firefighter',
    name: 'Bombero',
    tagline: 'Chaqueta ignífuga con franjas reflectantes',
    boots: '#09090b',
    jacket: '#991b1b',
    jacketStroke: 'rgba(250,204,21,0.55)',
    sleeves: '#7f1d1d',
    head: '#eab308',
    face: '#e7d2be',
    accent: '#facc15',
    style: 'stripes',
  },
  {
    id: 'cyber',
    name: 'Neón',
    tagline: 'Armadura carbono y visor cian luminoso',
    boots: '#020617',
    jacket: '#0f172a',
    jacketStroke: 'rgba(34,211,238,0.65)',
    sleeves: '#1e293b',
    head: '#090d16',
    face: '#22d3ee',
    accent: '#22d3ee',
    style: 'cyber',
  },
  {
    id: 'desert',
    name: 'Nómada',
    tagline: 'Poncho del desierto y bufanda táctica',
    boots: '#292524',
    jacket: '#a88454',
    jacketStroke: 'rgba(254,243,199,0.3)',
    sleeves: '#785a36',
    head: '#451a03',
    face: '#d6b695',
    accent: '#57280d',
    style: 'scarf',
  },
  {
    id: 'knight',
    name: 'Blindado',
    tagline: 'Placas de acero reforzado y yelmo cerrado',
    boots: '#1e293b',
    jacket: '#64748b',
    jacketStroke: 'rgba(241,245,249,0.55)',
    sleeves: '#475569',
    head: '#94a3b8',
    face: '#0f172a',
    accent: '#e2e8f0',
    style: 'armor',
  },
  {
    id: 'shadow',
    name: 'Sombra',
    tagline: 'Capa negra absoluta y máscara de purga',
    boots: '#030305',
    jacket: '#09090b',
    jacketStroke: 'rgba(220,38,38,0.45)',
    sleeves: '#18181b',
    head: '#09090b',
    face: '#f5f5f4',
    accent: '#dc2626',
    style: 'mask',
  },
];

export const DEFAULT_GLOBAL_CONFIG: GlobalGameConfig = {
  keybinds: { ...DEFAULT_KEYBINDS },
  loot: { ...DEFAULT_LOOT_CONFIG },
  skinId: 'survivor',
  showIntroCinematic: true,
  sensitivity: 1.0,
};

export function getPlayerSkin(skinId: PlayerSkinId | string | undefined): PlayerSkinDef {
  return PLAYER_SKINS.find((s) => s.id === skinId) ?? PLAYER_SKINS[0];
}

export function isMouseBinding(binding: InputBinding): boolean {
  return binding === 'Mouse0' || binding === 'Mouse1' || binding === 'Mouse2' || binding === 'Wheel';
}

export function getMouseHighlight(binding: InputBinding): 'left' | 'right' | 'wheel' | null {
  if (binding === 'Mouse0') return 'left';
  if (binding === 'Mouse2') return 'right';
  if (binding === 'Wheel' || binding === 'Mouse1') return 'wheel';
  return null;
}

export function formatBindingLabel(binding: InputBinding): string {
  if (!binding) return '—';
  switch (binding) {
    case 'Mouse0':
      return 'CLIC IZQ';
    case 'Mouse1':
      return 'CLIC MED';
    case 'Mouse2':
      return 'CLIC DER';
    case 'Wheel':
      return 'RUEDA';
    case 'Space':
      return 'ESPACIO';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'Tab':
      return 'TAB';
    case 'Enter':
      return 'ENTER';
    case 'Backspace':
      return 'BORRAR';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'BracketLeft':
      return '[';
    case 'BracketRight':
      return ']';
    case 'Minus':
      return '-';
    case 'Equal':
      return '=';
    case 'Comma':
      return ',';
    case 'Period':
      return '.';
    case 'Slash':
      return '/';
    default:
      if (binding.startsWith('Key')) return binding.slice(3).toUpperCase();
      if (binding.startsWith('Digit')) return binding.slice(5);
      if (binding.startsWith('Numpad')) return `N${binding.slice(6)}`;
      return binding.toUpperCase().slice(0, 7);
  }
}

export function matchesKeyboardCode(bound: InputBinding, code: string): boolean {
  if (bound === code) return true;
  if (bound === 'ShiftLeft' && code === 'ShiftRight') return true;
  if (bound === 'ShiftRight' && code === 'ShiftLeft') return true;
  if (bound === 'ControlLeft' && code === 'ControlRight') return true;
  if (bound === 'ControlRight' && code === 'ControlLeft') return true;
  return false;
}

export function matchesMouseButton(bound: InputBinding, button: number): boolean {
  return bound === `Mouse${button}`;
}

/**
 * Remaps an action to a new input binding. If another action already uses that
 * exact binding, cleanly swaps the two bindings so no action is silently lost.
 */
export function remapActionBinding(
  current: KeyBindings,
  action: BindableAction,
  nextBinding: InputBinding
): KeyBindings {
  const prevBinding = current[action];
  if (prevBinding === nextBinding) return { ...current };
  const updated: KeyBindings = { ...current };
  for (const key of Object.keys(updated) as BindableAction[]) {
    if (key !== action && updated[key] === nextBinding) {
      updated[key] = prevBinding;
    }
  }
  updated[action] = nextBinding;
  return updated;
}

/**
 * Checks whether a world pickup is allowed by the user's Editor loot settings.
 * Essential mission/escape items are ALWAYS allowed so every match remains winnable.
 */
export function isPickupAllowedByLootConfig(
  kind: Pickup['kind'],
  loot: LootEditorConfig
): boolean {
  switch (kind) {
    case 'escape_part':
    case 'code_note':
    case 'car_key':
      return true;
    case 'bat':
      return loot.bat;
    case 'axe':
      return loot.axe;
    case 'machete':
      return loot.machete;
    case 'pistol':
      return loot.pistol;
    case 'shotgun':
      return loot.shotgun;
    case 'rifle':
      return loot.rifle;
    case 'crossbow':
      return loot.crossbow;
    case 'flash':
      return loot.flash;
    case 'ammo':
      return loot.pistol && loot.ammo_crates;
    case 'shotgun_ammo':
      return loot.shotgun && loot.ammo_crates;
    case 'rifle_ammo':
      return loot.rifle && loot.ammo_crates;
    case 'bolts':
      return loot.crossbow && loot.ammo_crates;
    case 'medkit':
      return loot.medkit;
    case 'battery':
      return loot.battery;
    case 'planks':
      return loot.plank;
    case 'tablet_cctv':
      return loot.tablet;
    case 'map_light':
      return loot.map_light;
    default:
      return true;
  }
}

export function filterPickupsByLootConfig(
  pickups: Pickup[],
  loot: LootEditorConfig
): Pickup[] {
  return pickups.filter((pk) => isPickupAllowedByLootConfig(pk.kind, loot));
}

export function normalizeGlobalConfig(raw: unknown): GlobalGameConfig {
  const baseKeybinds: KeyBindings = { ...DEFAULT_KEYBINDS };
  const baseLoot: LootEditorConfig = { ...DEFAULT_LOOT_CONFIG };
  let skinId: PlayerSkinId = DEFAULT_GLOBAL_CONFIG.skinId;
  let showIntroCinematic = DEFAULT_GLOBAL_CONFIG.showIntroCinematic;
  let sensitivity = DEFAULT_GLOBAL_CONFIG.sensitivity;

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.keybinds && typeof obj.keybinds === 'object') {
      const kb = obj.keybinds as Record<string, unknown>;
      for (const action of Object.keys(baseKeybinds) as BindableAction[]) {
        const val = kb[action];
        if (typeof val === 'string' && val.trim().length > 0) {
          baseKeybinds[action] = val.trim();
        }
      }
    }
    if (obj.loot && typeof obj.loot === 'object') {
      const lt = obj.loot as Record<string, unknown>;
      for (const key of Object.keys(baseLoot) as (keyof LootEditorConfig)[]) {
        if (typeof lt[key] === 'boolean') {
          baseLoot[key] = lt[key] as boolean;
        }
      }
    }
    if (typeof obj.skinId === 'string' && PLAYER_SKINS.some((s) => s.id === obj.skinId)) {
      skinId = obj.skinId as PlayerSkinId;
    }
    if (typeof obj.showIntroCinematic === 'boolean') {
      showIntroCinematic = obj.showIntroCinematic;
    }
    if (typeof obj.sensitivity === 'number' && Number.isFinite(obj.sensitivity)) {
      sensitivity = Math.max(0.4, Math.min(2.2, obj.sensitivity));
    }
  }

  return {
    keybinds: baseKeybinds,
    loot: baseLoot,
    skinId,
    showIntroCinematic,
    sensitivity,
  };
}

export function loadGlobalConfig(): GlobalGameConfig {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      keybinds: { ...DEFAULT_KEYBINDS },
      loot: { ...DEFAULT_LOOT_CONFIG },
      skinId: DEFAULT_GLOBAL_CONFIG.skinId,
      showIntroCinematic: DEFAULT_GLOBAL_CONFIG.showIntroCinematic,
      sensitivity: DEFAULT_GLOBAL_CONFIG.sensitivity,
    };
  }
  try {
    const raw = window.localStorage.getItem(GLOBAL_CONFIG_STORAGE_KEY);
    if (!raw) return normalizeGlobalConfig(null);
    return normalizeGlobalConfig(JSON.parse(raw));
  } catch {
    return normalizeGlobalConfig(null);
  }
}

export function saveGlobalConfig(config: GlobalGameConfig): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(GLOBAL_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota / private browsing errors
  }
}

export const ACTION_META: {
  action: BindableAction;
  label: string;
  group: 'core' | 'weapons';
}[] = [
  { action: 'moveUp', label: 'Mover Arriba', group: 'core' },
  { action: 'moveDown', label: 'Mover Abajo', group: 'core' },
  { action: 'moveLeft', label: 'Mover Izquierda', group: 'core' },
  { action: 'moveRight', label: 'Mover Derecha', group: 'core' },
  { action: 'sprint', label: 'Correr', group: 'core' },
  { action: 'interact', label: 'Acción / Interactuar', group: 'core' },
  { action: 'attack', label: 'Atacar / Disparar', group: 'core' },
  { action: 'flashlight', label: 'Linterna', group: 'core' },
  { action: 'cycleWeapon', label: 'Cambiar Arma', group: 'core' },
  { action: 'reload', label: 'Recargar', group: 'core' },
  { action: 'inventory', label: 'Inventario', group: 'core' },
  { action: 'cctv', label: 'Cámaras / Tablet', group: 'core' },
  { action: 'toggleMap', label: 'Ampliar Mapa', group: 'core' },
  { action: 'weapon1', label: 'Ranura 1 · Bate', group: 'weapons' },
  { action: 'weapon2', label: 'Ranura 2 · Hacha', group: 'weapons' },
  { action: 'weapon3', label: 'Ranura 3 · 9mm', group: 'weapons' },
  { action: 'weapon4', label: 'Ranura 4 · Escopeta', group: 'weapons' },
  { action: 'weapon5', label: 'Ranura 5 · Machete', group: 'weapons' },
  { action: 'weapon6', label: 'Ranura 6 · Rifle', group: 'weapons' },
  { action: 'weapon7', label: 'Ranura 7 · Ballesta', group: 'weapons' },
  { action: 'weapon8', label: 'Ranura 8 · Destello', group: 'weapons' },
];

export const LOOT_EDITOR_META: {
  key: keyof LootEditorConfig;
  label: string;
  category: 'weapon' | 'item';
  sub: string;
}[] = [
  { key: 'bat', label: 'Bate', category: 'weapon', sub: '22 usos · Aturde' },
  { key: 'axe', label: 'Hacha', category: 'weapon', sub: '18 usos · Daño pesado' },
  { key: 'pistol', label: 'Pistola 9mm', category: 'weapon', sub: 'Cargador 10 · Versátil' },
  { key: 'shotgun', label: 'Escopeta', category: 'weapon', sub: 'Cargador 6 · Corto alcance' },
  { key: 'machete', label: 'Machete', category: 'weapon', sub: '28 usos · Corte veloz' },
  { key: 'rifle', label: 'Rifle', category: 'weapon', sub: 'Cargador 20 · Ráfaga rápida' },
  { key: 'crossbow', label: 'Ballesta', category: 'weapon', sub: 'Cargador 5 · Silenciosa' },
  { key: 'flash', label: 'Destello', category: 'weapon', sub: 'Ciega 10s a todos los enemigos y jefes' },
  { key: 'medkit', label: 'Botiquines', category: 'item', sub: 'Restaura salud y heridas' },
  { key: 'battery', label: 'Baterías', category: 'item', sub: 'Recarga la linterna' },
  { key: 'plank', label: 'Tablas', category: 'item', sub: 'Barrica puertas' },
  { key: 'tablet', label: 'Tablet CCTV', category: 'item', sub: 'Cámaras remotas' },
  { key: 'map_light', label: 'Bengala', category: 'item', sub: 'Ilumina todo el mapa' },
  { key: 'ammo_crates', label: 'Munición extra', category: 'item', sub: 'Cajas de balas y virotes' },
];
