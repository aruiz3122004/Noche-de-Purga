import React, { useEffect, useRef, useState } from 'react';
import {
  Backpack,
  Camera,
  Crosshair,
  Flashlight,
  Footprints,
  Gamepad2,
  Hand,
  RefreshCw,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import { KeyBindings } from '../game/config';
import { HudSnapshot, WeaponKind } from '../game/types';
import { InteractiveMinimap } from './InteractiveMinimap';
import { BindingBadge } from './Keycap';

interface GameHudProps {
  hud: HudSnapshot;
  keybinds: KeyBindings;
  mapExpanded: boolean;
  onSetMapExpanded: (expanded: boolean) => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleFlashlight: () => void;
  onToggleCctv: () => void;
  onSelectCamera: (index: number) => void;
  onPanCamera: (dx: number, dy: number) => void;
  onOpenInventory: () => void;
  onInteract: () => void;
  onAttack: () => void;
  onCycleWeapon: () => void;
  onSelectWeapon: (weapon: WeaponKind) => void;
  onReload: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchSprint: (held: boolean) => void;
  onCycleSpectate?: (dir: 1 | -1) => void;
  onLeaveSpectate?: () => void;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function useViewportLayout() {
  const read = () => {
    if (typeof window === 'undefined') {
      return { isTouchLayout: false, isCompactLandscape: false };
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const coarse =
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    const isCompactLandscape = h <= 520 && w >= 520;
    const isTouchLayout = coarse || w < 768 || isCompactLandscape;
    return { isTouchLayout, isCompactLandscape };
  };

  const [layout, setLayout] = useState(read);

  useEffect(() => {
    const onResize = () => setLayout(read());
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return layout;
}

export const GameHud: React.FC<GameHudProps> = React.memo(({
  hud,
  keybinds,
  mapExpanded,
  onSetMapExpanded,
  onToggleMute,
  onTogglePause,
  onToggleFlashlight,
  onToggleCctv,
  onSelectCamera,
  onPanCamera,
  onOpenInventory,
  onInteract,
  onAttack,
  onCycleWeapon,
  onSelectWeapon,
  onReload,
  onTouchMove,
  onTouchSprint,
  onCycleSpectate,
  onLeaveSpectate,
}) => {
  const { isTouchLayout, isCompactLandscape } = useViewportLayout();
  const [sprintActive, setSprintActive] = useState(false);
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickKnobRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const sprintPointerId = useRef<number | null>(null);
  const lastTouchActionTs = useRef<Record<string, number>>({});

  const onTouchMoveRef = useRef(onTouchMove);
  const onTouchSprintRef = useRef(onTouchSprint);
  onTouchMoveRef.current = onTouchMove;
  onTouchSprintRef.current = onTouchSprint;

  const setKnobVisual = (x: number, y: number) => {
    if (stickKnobRef.current) {
      stickKnobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  };

  // Prevent stuck touch joystick/sprint movement ONLY when map, CCTV, or death state actually toggles
  // (using refs so HUD re-renders NEVER cancel an active touch drag!)
  const isPlayerDead = hud.hp <= 0;
  useEffect(() => {
    activePointerId.current = null;
    sprintPointerId.current = null;
    setSprintActive(false);
    setKnobVisual(0, 0);
    onTouchMoveRef.current(0, 0);
    onTouchSprintRef.current(false);
  }, [mapExpanded, hud.cctvOpen, isPlayerDead]);

  /**
   * True multi-touch handler for mobile buttons: triggers immediately on `pointerdown`
   * so players can move with the joystick (finger 1), sprint (finger 2), and attack /
   * toggle flashlight / interact (finger 3) simultaneously without mobile browsers
   * suppressing synthetic `click` events.
   */
  const bindMultiTouch = (id: string, action: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.blur();
      lastTouchActionTs.current[id] = performance.now();
      action();
    },
    onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.blur();
      const last = lastTouchActionTs.current[id] ?? 0;
      if (performance.now() - last < 450) return;
      action();
    },
  });

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (activePointerId.current !== null) return;
    activePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    updateStickFromEvent(e);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateStickFromEvent(e);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    activePointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setKnobVisual(0, 0);
    onTouchMove(0, 0);
  };

  const handleSprintDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (sprintPointerId.current !== null) return;
    sprintPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setSprintActive(true);
    onTouchSprint(true);
  };

  const handleSprintUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (sprintPointerId.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    sprintPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    setSprintActive(false);
    onTouchSprint(false);
  };

  const updateStickFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.38;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const mag = Math.hypot(dx, dy);
    const clampedMag = Math.min(mag, maxR);
    const nx = mag > 1 ? (dx / mag) * (clampedMag / maxR) : 0;
    const ny = mag > 1 ? (dy / mag) * (clampedMag / maxR) : 0;
    setKnobVisual(nx * maxR, ny * maxR);
    onTouchMove(nx, ny);
  };

  const sockets = [0, 1, 2, 3, 4];
  const canReload =
    !hud.reloading &&
    ((hud.equippedWeapon === 'pistol' && hud.hasPistol && hud.pistolMag < hud.pistolMagSize && hud.pistolReserve > 0) ||
      (hud.equippedWeapon === 'shotgun' && hud.hasShotgun && hud.shotgunMag < hud.shotgunMagSize && hud.shotgunReserve > 0) ||
      (hud.equippedWeapon === 'rifle' && hud.hasRifle && hud.rifleMag < hud.rifleMagSize && hud.rifleReserve > 0) ||
      (hud.equippedWeapon === 'crossbow' && hud.hasCrossbow && hud.crossbowMag < hud.crossbowMagSize && hud.crossbowReserve > 0));
  const needsReloadAlert =
    !hud.reloading &&
    ((hud.equippedWeapon === 'pistol' && hud.hasPistol && hud.pistolMag === 0 && hud.pistolReserve > 0) ||
      (hud.equippedWeapon === 'shotgun' && hud.hasShotgun && hud.shotgunMag === 0 && hud.shotgunReserve > 0) ||
      (hud.equippedWeapon === 'rifle' && hud.hasRifle && hud.rifleMag === 0 && hud.rifleReserve > 0) ||
      (hud.equippedWeapon === 'crossbow' && hud.hasCrossbow && hud.crossbowMag === 0 && hud.crossbowReserve > 0));

  const weaponSlots: {
    binding: string;
    kind: WeaponKind;
    name: string;
    owned: boolean;
    counter: string;
  }[] = [
    {
      binding: keybinds.weapon1,
      kind: 'bat',
      name: 'Bate',
      owned: hud.hasBat && hud.batUses > 0,
      counter: hud.hasBat ? `${hud.batUses}` : '—',
    },
    {
      binding: keybinds.weapon2,
      kind: 'axe',
      name: 'Hacha',
      owned: hud.hasAxe && hud.axeUses > 0,
      counter: hud.hasAxe ? `${hud.axeUses}` : '—',
    },
    {
      binding: keybinds.weapon3,
      kind: 'pistol',
      name: '9mm',
      owned: hud.hasPistol,
      counter: hud.hasPistol ? `${hud.pistolMag}/${hud.pistolReserve}` : '—',
    },
    {
      binding: keybinds.weapon4,
      kind: 'shotgun',
      name: 'Escopeta',
      owned: hud.hasShotgun,
      counter: hud.hasShotgun ? `${hud.shotgunMag}/${hud.shotgunReserve}` : '—',
    },
    {
      binding: keybinds.weapon5,
      kind: 'machete',
      name: 'Machete',
      owned: hud.hasMachete && hud.macheteUses > 0,
      counter: hud.hasMachete ? `${hud.macheteUses}` : '—',
    },
    {
      binding: keybinds.weapon6,
      kind: 'rifle',
      name: 'Rifle',
      owned: hud.hasRifle,
      counter: hud.hasRifle ? `${hud.rifleMag}/${hud.rifleReserve}` : '—',
    },
    {
      binding: keybinds.weapon7,
      kind: 'crossbow',
      name: 'Ballesta',
      owned: hud.hasCrossbow,
      counter: hud.hasCrossbow ? `${hud.crossbowMag}/${hud.crossbowReserve}` : '—',
    },
    {
      binding: keybinds.weapon8,
      kind: 'flash',
      name: 'Destello',
      owned: hud.hasFlash && hud.flashCharges > 0,
      counter: hud.hasFlash ? `${hud.flashCharges}` : '—',
    },
  ];

  const activeWeaponSlot = weaponSlots.find((s) => s.kind === hud.equippedWeapon && s.owned) ?? null;

  const closestAlert = hud.proximityAlerts[0] ?? null;
  const closestMeters = closestAlert ? Math.max(1, Math.round(closestAlert.dist / 18)) : 0;
  const isSelva = hud.mapId === 'selva';
  const isFactoria = hud.mapId === 'factoria';
  const bossLabel =
    hud.superBossKind === 'chaman'
      ? 'Chamán'
      : hud.superBossKind === 'camioneta'
        ? 'Camioneta'
        : 'Gigante';

  const escapeHeadline = isFactoria
    ? `Puerta de Entrada · Botín ${hud.stolenResources}/${hud.requiredResources}`
    : isSelva
      ? `Bote del Río · ${hud.escapePartsCollected}/${hud.escapePartsTotal} piezas`
      : `Auto de Escape · ${hud.escapePartsCollected}/${hud.escapePartsTotal} piezas`;

  // Circular translucent grey mobile action button base (mobile-game ergonomic thumb pad, no backdrop-blur for 60fps mobile)
  const circleBtnBase =
    'rounded-full bg-zinc-800/80 hover:bg-zinc-700/85 active:scale-95 border border-white/25 text-zinc-100 shadow-[0_4px_12px_rgba(0,0,0,0.65)] flex items-center justify-center touch-none cursor-pointer transition-transform outline-none';

  return (
    <div
      className={`fixed inset-0 z-10 pointer-events-none select-none flex flex-col justify-between ${
        isCompactLandscape
          ? 'py-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))]'
          : 'p-3 sm:p-5'
      }`}
    >
      {/* DIRECTIONAL ENEMY PROXIMITY CHEVRONS */}
      {!mapExpanded && !hud.cctvOpen && hud.proximityAlerts.length > 0 && (
        <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
          {hud.proximityAlerts.map((alert) => {
            const intensity = Math.max(0.35, Math.min(1, 1 - alert.dist / 460));
            const cos = Math.cos(alert.angle);
            const sin = Math.sin(alert.angle);
            const leftPct = 50 + cos * 38;
            const topPct = 50 + sin * 36;
            const deg = (alert.angle * 180) / Math.PI;
            return (
              <div
                key={alert.killerId}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                  opacity: intensity,
                  transform: `translate(-50%, -50%) rotate(${deg}deg)`,
                }}
                className="absolute"
              >
                <svg viewBox="0 0 36 36" className="w-7 h-7 sm:w-8 sm:h-8 drop-shadow-[0_0_10px_rgba(220,38,38,0.9)]">
                  <path
                    d="M12 6 L28 18 L12 30 L17 18 Z"
                    fill={alert.chasing ? '#dc2626' : '#f5f3ee'}
                    stroke="#07080a"
                    strokeWidth="2"
                  />
                </svg>
              </div>
            );
          })}
        </div>
      )}

      {/* TOP REGION: Background-Free White Video-Game Typography */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* TOP-LEFT: Vitals, Weapons (Desktop 8-slot / Mobile compact equipped), Escape & Status */}
        <div
          className={`flex flex-col min-w-0 ${
            isCompactLandscape ? 'gap-1 max-w-[260px]' : 'gap-2 sm:gap-2.5 max-w-[58%] sm:max-w-[340px]'
          }`}
        >
          {/* Hearts + Floor + Sector */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-0.5 sm:gap-1" aria-label={`Salud ${hud.hp}`}>
              {sockets.map((idx) => {
                const segHp = hud.hp - idx * 20;
                const state = segHp >= 20 ? 'full' : segHp > 0 ? 'damaged' : 'empty';
                return (
                  <svg
                    key={idx}
                    viewBox="0 0 20 20"
                    className={`${isCompactLandscape ? 'w-3.5 h-3.5' : 'w-4 h-4'} drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]`}
                  >
                    <path
                      d="M10 17.5 L3.2 10.6 C1.4 8.7 1.5 5.6 3.5 3.9 C5.3 2.3 8 2.7 9.5 4.4 L10 5 L10.5 4.4 C12 2.7 14.7 2.3 16.5 3.9 C18.5 5.6 18.6 8.7 16.8 10.6 Z"
                      fill={
                        state === 'full'
                          ? '#dc2626'
                          : state === 'damaged'
                            ? '#ffffff'
                            : 'rgba(255,255,255,0.16)'
                      }
                      stroke="#050608"
                      strokeWidth="1.6"
                    />
                  </svg>
                );
              })}
            </div>
            <span className="font-mono-tabular text-[11px] sm:text-xs font-semibold tracking-[0.14em] uppercase text-white/85 hud-text-shadow">
              {hud.floor === 1 ? 'P2' : 'PB'} · {hud.playerSector}
            </span>
            {hud.gamepadConnected && (
              <span
                data-testid="gamepad-indicator"
                title="Mando conectado"
                className="inline-flex items-center gap-1 font-mono-tabular text-[10px] uppercase tracking-wider text-white/75 hud-text-shadow"
              >
                <Gamepad2 className="w-3.5 h-3.5 text-white/90" />
              </span>
            )}
          </div>

          {/* Sleek Hairline Vigor & Flashlight Meters */}
          <div className={`grid grid-cols-2 gap-2.5 ${isCompactLandscape ? 'w-[175px]' : 'w-[210px]'}`}>
            <div className="flex flex-col gap-0.5">
              <div className="h-[3px] bg-white/18 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                <div
                  className="h-full origin-left bg-white"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.stamina / 100))})` }}
                />
              </div>
              <span className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-white/55 hud-text-shadow">
                Vigor
              </span>
            </div>
            <div className="flex flex-col gap-0.5">
              <div className="h-[3px] bg-white/18 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                <div
                  className={`h-full origin-left ${hud.battery < 22 ? 'bg-[#dc2626]' : 'bg-white/90'}`}
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.battery / 100))})` }}
                />
              </div>
              <span className="font-mono-tabular text-[9px] uppercase tracking-[0.14em] text-white/55 hud-text-shadow">
                Linterna {hud.battery}%
              </span>
            </div>
          </div>

          {/* DESKTOP: 8-Slot Unboxed Weapon Grid (2 rows × 4 cols) with Physical Keycaps */}
          {!hud.spectating && (!isTouchLayout ? (
            <>
              <div
                data-testid="weapon-hotbar"
                className="grid grid-cols-4 gap-x-3 gap-y-1.5 pointer-events-auto"
              >
                {weaponSlots.map((slot) => {
                  const active = hud.equippedWeapon === slot.kind && slot.owned;
                  return (
                    <button
                      key={slot.kind}
                      type="button"
                      tabIndex={-1}
                      data-weapon-slot={slot.kind}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        if (slot.owned) onSelectWeapon(slot.kind);
                        else onCycleWeapon();
                      }}
                      className={`flex flex-col items-start pb-1 border-b-2 transition-opacity cursor-pointer ${
                        active
                          ? 'border-[#dc2626] opacity-100'
                          : slot.owned
                            ? 'border-transparent opacity-80 hover:opacity-100'
                            : 'border-transparent opacity-30'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <BindingBadge binding={slot.binding} size="xs" active={active} />
                        <span className="font-hud text-xs font-semibold uppercase tracking-[0.06em] text-white hud-text-shadow">
                          {slot.name}
                        </span>
                      </div>
                      <span className="font-mono-tabular text-[11px] font-bold text-white/90 hud-text-shadow pl-0.5 mt-0.5">
                        {slot.counter}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Desktop Keycap Actions Row (Reload / Inventory / Tablet / Planks) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-hud uppercase tracking-[0.1em] text-white hud-text-shadow pointer-events-auto">
                {hud.reloading ? (
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tracking-[0.12em]">Recargando</span>
                    <div className="w-16 h-[3px] bg-white/20 overflow-hidden">
                      <div
                        className="h-full bg-white origin-left"
                        style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.reloadProgress))})` }}
                      />
                    </div>
                  </div>
                ) : canReload ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    data-testid="reload-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onReload();
                    }}
                    className={`inline-flex items-center gap-1.5 cursor-pointer hover:opacity-100 ${
                      needsReloadAlert ? 'animate-pulse text-white' : 'text-white/90'
                    }`}
                  >
                    <BindingBadge binding={keybinds.reload} size="xs" active={needsReloadAlert} />
                    <span className="font-semibold">Recargar</span>
                  </button>
                ) : null}

                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="open-inventory-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onOpenInventory();
                  }}
                  className="inline-flex items-center gap-1.5 text-white/85 hover:text-white cursor-pointer"
                >
                  <BindingBadge binding={keybinds.inventory} size="xs" />
                  <span>Inventario</span>
                </button>

                <span className="font-mono-tabular text-white/75">
                  Tablas {hud.planks}
                </span>

                {isFactoria && hud.carKeysCount > 0 && (
                  <span data-testid="car-keys-badge" className="font-mono-tabular text-white font-semibold">
                    Llaves {hud.carKeysCount}
                  </span>
                )}

                {hud.hasTablet ? (
                  hud.tabletBroken ? (
                    <span className="text-white/45 line-through">Tablet averiada</span>
                  ) : hud.tabletCharging ? (
                    <span className="font-mono-tabular text-white/85">
                      Cargando ({hud.tabletChargingSector}) {hud.tabletBattery}% · {hud.tabletSurgeCount}/5
                    </span>
                  ) : (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onToggleCctv();
                      }}
                      className="inline-flex items-center gap-1.5 text-white hover:opacity-100 cursor-pointer"
                    >
                      <BindingBadge binding={keybinds.cctv} size="xs" />
                      <span className="font-mono-tabular">Tablet {hud.tabletBattery}%</span>
                    </button>
                  )
                ) : hud.nearCameraTerminal ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleCctv();
                    }}
                    className="inline-flex items-center gap-1.5 text-white cursor-pointer"
                  >
                    <BindingBadge binding={keybinds.cctv} size="xs" active />
                    <span>Cámaras</span>
                  </button>
                ) : null}
              </div>
            </>
          ) : (
            /* MOBILE / COMPACT LANDSCAPE: Sleek single-line active weapon + planks readout (zero clipping!) */
            <div
              data-testid="mobile-weapon-readout"
              className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-hud uppercase tracking-[0.1em] text-white hud-text-shadow"
            >
              <span className="font-bold border-b border-[#dc2626] pb-0.5">
                {activeWeaponSlot ? `${activeWeaponSlot.name} ${activeWeaponSlot.counter}` : 'Sin arma'}
              </span>
              <span className="font-mono-tabular text-white/75">Tablas {hud.planks}</span>
              {hud.hasTablet && !hud.tabletBroken && (
                <span className="font-mono-tabular text-white/75">
                  Tablet {hud.tabletBattery}%
                </span>
              )}
              {hud.reloading && (
                <span className="font-mono-tabular text-amber-300 animate-pulse">Recargando...</span>
              )}
            </div>
          ))}

          {/* Unboxed Escape Tracker & Minimalist Objective List */}
          <div className="flex flex-col gap-0.5 pt-0.5">
            <div
              data-testid="escape-tracker"
              className={`font-display font-bold tracking-[0.12em] uppercase text-white hud-text-shadow ${
                isCompactLandscape ? 'text-[11px]' : 'text-xs sm:text-[13px]'
              }`}
            >
              {escapeHeadline}
            </div>

            {hud.activeHint && (
              <div
                data-testid="active-hint"
                className={`flex items-baseline gap-1.5 font-hud tracking-[0.06em] text-white/95 hud-text-shadow ${
                  isCompactLandscape ? 'text-[11px]' : 'text-xs'
                }`}
              >
                <span className="text-[#dc2626] font-bold">▸</span>
                <span className="font-semibold truncate">{hud.activeHint}</span>
              </div>
            )}

            {/* Hide full secondary mission checklist on short mobile landscape so center screen stays unobstructed */}
            {!isCompactLandscape && (
              <div className="flex flex-col gap-0.5 mt-0.5 text-[11.5px] font-hud tracking-[0.06em] hud-text-shadow">
                {hud.missions.map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-center justify-between gap-3 leading-tight ${
                      m.done ? 'text-white/35 line-through' : 'text-white/80'
                    }`}
                  >
                    <span className="truncate">{m.shortLabel}</span>
                    <span className="font-mono-tabular text-[10px] text-white/50 shrink-0">
                      {m.sector}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Unboxed Floating Status Lines (NO pills, NO colored backgrounds) */}
          <div className="flex flex-col gap-0.5 text-[11px] sm:text-xs font-hud uppercase tracking-[0.12em] text-white hud-text-shadow">
            {hud.enemyBlindTimer > 0 && (
              <span data-testid="destello-blind-badge" className="font-display font-bold tracking-[0.16em] text-amber-200 animate-pulse">
                Destello · Cegados {hud.enemyBlindTimer}s
              </span>
            )}
            {isFactoria && !hud.factoryPowerOn && (
              <span data-testid="factory-power-badge" className="font-bold text-white animate-pulse">
                Planta apagada
              </span>
            )}
            {isFactoria && hud.factoryClueLevel > 0 && !isCompactLandscape && (
              <span data-testid="factory-clues-badge" className="font-mono-tabular text-white/75">
                Rastro {hud.factoryClueLevel}%
              </span>
            )}
            {hud.inVent && (
              <span data-testid="vent-badge" className="inline-flex items-center gap-1.5 font-semibold">
                <span>En ducto</span>
                {!isTouchLayout && <BindingBadge binding={keybinds.interact} size="xs" />}
                <span className="text-white/70">Salir</span>
              </span>
            )}
            {hud.weakenedTimer > 0 && (
              <span data-testid="weakened-badge" className="font-display font-bold tracking-[0.16em] text-white animate-pulse">
                Herido · {hud.weakenedTimer}s
              </span>
            )}
            {hud.cursedTimer > 0 && (
              <span data-testid="cursed-badge" className="font-display font-bold tracking-[0.16em] text-white animate-pulse">
                Maldito · {hud.cursedTimer}s
              </span>
            )}
            {hud.discoveredCode && !hud.hasKeypadSolved && (
              <span className="font-mono-tabular font-bold tracking-[0.18em]">
                PIN {hud.discoveredCode}
              </span>
            )}
            {hud.mapLightTime > 0 && (
              <span className="font-mono-tabular text-white/85">
                Bengala · {Math.ceil(hud.mapLightTime)}s
              </span>
            )}
            {hud.hidingSpotLabel && !hud.inVent && (
              <span className="text-white/80">
                Oculto · {hud.hidingSpotLabel}
              </span>
            )}

            {hud.companions.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-0.5" data-testid="companions-hud">
                {hud.companions.map((c) => (
                  <span
                    key={c.id}
                    className={`font-mono-tabular text-[10.5px] sm:text-[11px] ${
                      !c.alive
                        ? 'text-white/35 line-through'
                        : c.betrayed
                          ? 'text-white font-bold'
                          : 'text-white/75'
                    }`}
                  >
                    {c.name} · {!c.alive ? 'Caído' : c.betrayed ? 'Traidor' : `${c.hp}`}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* TOP-CENTER: Dramatic Floating Horror Alerts */}
        <div className="flex flex-col items-center gap-1.5 pt-0.5 max-w-xs sm:max-w-md text-center">
          {hud.finalAlertActive && (
            <div data-testid="final-alert-banner" className="flex flex-col items-center animate-pulse">
              <span className="font-display text-xs sm:text-base font-bold tracking-[0.24em] uppercase text-white hud-title-shadow">
                ALERTA GENERAL
              </span>
              <span className="w-24 sm:w-28 h-[1.5px] bg-[#dc2626] mt-0.5 shadow-[0_0_12px_rgba(220,38,38,0.95)]" />
            </div>
          )}

          {hud.superBossAlert && (
            <div data-testid="superboss-alert" className="flex flex-col items-center animate-pulse">
              <span className="font-display text-sm sm:text-xl font-bold tracking-[0.22em] uppercase text-white hud-title-shadow">
                {hud.superBossAlert}
              </span>
              <span className="w-28 sm:w-36 h-[2px] bg-[#dc2626] mt-0.5 shadow-[0_0_14px_rgba(220,38,38,0.95)]" />
            </div>
          )}

          {hud.activeChaosEvent && (
            <div data-testid="chaos-event-banner" className="flex flex-col items-center">
              <span className="font-display text-[11px] sm:text-sm font-bold tracking-[0.2em] uppercase text-white hud-title-shadow">
                {hud.activeChaosEvent.title} · {hud.activeChaosEvent.timeLeft}S
              </span>
              <span className="w-20 sm:w-24 h-[1.5px] bg-[#f59e0b] mt-0.5 shadow-[0_0_10px_rgba(245,158,11,0.9)]" />
            </div>
          )}

          {closestAlert && !hud.cctvOpen && (
            <div
              data-testid="proximity-alert"
              className="flex items-center gap-1.5 font-hud text-xs sm:text-base font-bold tracking-[0.16em] uppercase text-white hud-title-shadow"
            >
              <span
                className={`inline-block w-2 h-2 rotate-45 ${
                  closestAlert.chasing ? 'bg-[#dc2626] animate-ping' : 'bg-white'
                }`}
              />
              <span>
                {closestAlert.chasing ? `PERSECUCIÓN · ${closestMeters}M` : `CERCA · ${closestMeters}M`}
              </span>
            </div>
          )}

          {hud.statusBanner && (
            <div className="font-hud text-xs sm:text-[15px] font-semibold tracking-[0.14em] uppercase text-white/95 hud-title-shadow">
              {hud.statusBanner}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Floating White Clock, Power, Threat Telemetry & Clean Borderless Controls */}
        <div className="flex flex-col-reverse sm:flex-row items-end sm:items-start gap-1.5 sm:gap-4 shrink-0">
          <div className="text-right hud-text-shadow">
            <div className="flex items-baseline justify-end gap-1.5 sm:gap-2">
              <span
                className={`font-display font-bold leading-none text-white tracking-[0.06em] ${
                  isCompactLandscape ? 'text-xl' : 'text-xl sm:text-3xl'
                }`}
              >
                {hud.clockText}
              </span>
              <span className="font-mono-tabular text-[11px] sm:text-xs font-bold text-[#dc2626]">
                N{hud.dayNumber}
              </span>
            </div>
            <div className="flex items-center justify-end gap-2.5 mt-0.5 text-[11px] sm:text-xs font-mono-tabular text-white/80">
              <span>
                {isFactoria
                  ? hud.factoryPowerOn
                    ? 'Planta ON'
                    : 'Planta OFF'
                  : `Luz ${hud.poweredSectors}/${hud.totalSectors}`}
              </span>
              <span>
                {hud.activeKillers}/{hud.maxKillers}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] sm:text-[11px] font-mono-tabular uppercase tracking-[0.12em]">
              {hud.superBossActive ? (
                <span className="text-white font-bold animate-pulse">{bossLabel}</span>
              ) : (
                <span className="text-white/55">
                  {bossLabel} {formatCountdown(hud.superBossCountdown)}
                </span>
              )}
            </div>
            {!isCompactLandscape && (
              <div
                data-testid="match-twist-label"
                className="mt-1 text-[10.5px] font-hud uppercase tracking-[0.12em] text-white/75"
                title={hud.matchTwist.effectShort}
              >
                {hud.matchTwist.title}
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2 pt-0.5">
            {isTouchLayout && (
              <button
                type="button"
                tabIndex={-1}
                aria-label="Abrir mapa táctico"
                data-mobile-btn="map"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetMapExpanded(!mapExpanded);
                }}
                className="w-11 h-11 rounded-full bg-zinc-700/80 border border-white/25 text-zinc-100 flex items-center justify-center cursor-pointer shadow-[0_4px_12px_rgba(0,0,0,0.65)]"
              >
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                  <line x1="9" y1="3" x2="9" y2="18" />
                  <line x1="15" y1="6" x2="15" y2="21" />
                </svg>
              </button>
            )}

            <button
              type="button"
              tabIndex={-1}
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className={
                isTouchLayout
                  ? 'w-11 h-11 rounded-full bg-zinc-700/80 border border-white/25 text-zinc-100 flex items-center justify-center cursor-pointer shadow-[0_4px_12px_rgba(0,0,0,0.65)]'
                  : 'p-1.5 text-white/75 hover:text-white cursor-pointer drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]'
              }
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.9">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {hud.muted ? (
                  <path d="M23 9l-6 6M17 9l6 6" stroke="#dc2626" />
                ) : (
                  <path d="M15.5 8.5a5 5 0 010 7" />
                )}
              </svg>
            </button>

            <button
              type="button"
              tabIndex={-1}
              aria-label="Pausa"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              className={
                isTouchLayout
                  ? 'w-11 h-11 rounded-full bg-zinc-700/80 border border-white/25 text-zinc-100 flex items-center justify-center cursor-pointer shadow-[0_4px_12px_rgba(0,0,0,0.65)]'
                  : 'p-1.5 text-white/75 hover:text-white cursor-pointer drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]'
              }
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
                <rect x="6" y="5" width="3.5" height="14" rx="0.8" />
                <rect x="14.5" y="5" width="3.5" height="14" rx="0.8" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* PROMINENT TOP-CENTER CCTV EXIT BUTTON (highly visible, separated from pan arrows) */}
      {hud.cctvOpen && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            data-testid="cctv-exit-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCctv();
            }}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#991b1b]/90 hover:bg-[#dc2626] border border-white/30 text-white font-hud text-xs sm:text-sm font-bold uppercase tracking-[0.18em] shadow-[0_6px_20px_rgba(0,0,0,0.75)] cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
            <span>Salir de Cámaras</span>
            {!isTouchLayout && <BindingBadge binding={keybinds.cctv} size="xs" active />}
          </button>
        </div>
      )}

      {/* BOTTOM REGION: Driving Telemetry, CCTV Viewfinder, Minimap, or Circular Mobile Controls */}
      <div className="flex flex-col gap-2">
        {hud.drivingCar && !hud.cctvOpen && !mapExpanded && (
          <div
            data-testid="driving-hud"
            className="self-center flex items-center gap-4 sm:gap-5 hud-title-shadow"
          >
            <div className="flex flex-col">
              <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.14em] text-white">
                {hud.drivingCar.name}
              </span>
              <span className="font-mono-tabular text-[11px] sm:text-xs text-white/80">
                {hud.drivingCar.speedKmh} km/h
              </span>
            </div>
            <div className="flex flex-col gap-0.5 w-20 sm:w-24">
              <div className="h-[3px] bg-white/20 overflow-hidden">
                <div
                  className={`h-full origin-left ${hud.drivingCar.fuel < 20 ? 'bg-[#dc2626]' : 'bg-white'}`}
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.drivingCar.fuel / 100))})` }}
                />
              </div>
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-white/70">
                Gas {hud.drivingCar.fuel}%
              </span>
            </div>
            <div className="flex flex-col gap-0.5 w-20 sm:w-24">
              <div className="h-[3px] bg-white/20 overflow-hidden">
                <div
                  className={`h-full origin-left ${hud.drivingCar.hp < 35 ? 'bg-[#dc2626]' : 'bg-white/90'}`}
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.drivingCar.hp / Math.max(1, hud.drivingCar.maxHp)))})` }}
                />
              </div>
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.14em] text-white/70">
                Motor {Math.round((hud.drivingCar.hp / Math.max(1, hud.drivingCar.maxHp)) * 100)}%
              </span>
            </div>
          </div>
        )}

        {/* 12-CAMERA CCTV MONITOR OR SPECTATOR BAR (+ MAP!) OR MOBILE/MINIMAP */}
        {hud.spectating ? (
          <div className="flex items-end justify-between gap-2 w-full">
            <div
              data-testid="spectator-bar"
              className="pointer-events-auto mx-auto w-full max-w-xl flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-black/70 border border-white/20 hud-text-shadow"
            >
              <div className="flex flex-col">
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-[#dc2626] font-bold">
                  Modo Espectador
                </span>
                <span className="font-display text-sm sm:text-base font-bold uppercase tracking-[0.14em] text-white">
                  Siguiendo a {hud.spectateTargetName ?? 'Superviviente'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="spectate-map-btn"
                  onClick={() => onSetMapExpanded(!mapExpanded)}
                  className="px-2.5 py-1 border border-white/30 hover:border-white text-xs font-hud uppercase tracking-wider text-white cursor-pointer"
                >
                  {mapExpanded ? 'Cerrar Mapa' : 'Mapa'}
                </button>
                {(hud.aliveTeammatesCount ?? 0) > 1 && (
                  <>
                    <button
                      type="button"
                      data-testid="spectate-prev-btn"
                      onClick={() => onCycleSpectate?.(-1)}
                      className="px-2.5 py-1 border border-white/30 hover:border-white text-xs font-hud uppercase tracking-wider text-white cursor-pointer"
                    >
                      ◀ Anterior
                    </button>
                    <button
                      type="button"
                      data-testid="spectate-next-btn"
                      onClick={() => onCycleSpectate?.(1)}
                      className="px-2.5 py-1 border border-white/30 hover:border-white text-xs font-hud uppercase tracking-wider text-white cursor-pointer"
                    >
                      Siguiente ▶
                    </button>
                  </>
                )}
                <button
                  type="button"
                  data-testid="spectate-leave-btn"
                  onClick={() => onLeaveSpectate?.()}
                  className="px-3 py-1 bg-[#991b1b] hover:bg-[#dc2626] text-xs font-hud font-bold uppercase tracking-wider text-white cursor-pointer"
                >
                  Salir
                </button>
              </div>
            </div>

            {(mapExpanded || !isTouchLayout) && (
              <InteractiveMinimap
                minimap={hud.minimap}
                missions={hud.missions}
                expanded={mapExpanded}
                onSetExpanded={onSetMapExpanded}
                activeKillers={hud.activeKillers}
                maxKillers={hud.maxKillers}
                mapLightActive={hud.mapLightTime > 0}
                mapToggleBinding={keybinds.toggleMap}
              />
            )}
          </div>
        ) : hud.cctvOpen ? (
          <div
            data-testid="cctv-bar"
            className="pointer-events-auto self-center w-full max-w-2xl flex flex-col gap-2 px-2 pb-1 hud-text-shadow"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 font-mono-tabular text-xs text-white">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <span className="w-2 h-2 rounded-full bg-[#dc2626] animate-pulse" />
                  REC
                </span>
                <span className="font-bold tracking-wider">
                  {hud.cctvCameraCode} · {hud.cctvCameraLabel}
                </span>
                <span className="text-white/70">
                  {isSelva ? `SEÑAL ${hud.cctvSignalQuality}%` : `${hud.cctvSignalQuality}%`}
                </span>
                {hud.hasTablet && !hud.tabletCharging && !hud.tabletBroken && (
                  <span className="text-white/75">
                    Tablet {hud.tabletBattery}% · {hud.tabletSurgeCount}/5
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 text-xs font-hud uppercase tracking-wider text-white/85">
                  {!isTouchLayout && (
                    <span className="hidden sm:inline-flex items-center gap-0.5 mr-1">
                      <BindingBadge binding={keybinds.moveUp} size="xs" />
                      <BindingBadge binding={keybinds.moveLeft} size="xs" />
                      <BindingBadge binding={keybinds.moveDown} size="xs" />
                      <BindingBadge binding={keybinds.moveRight} size="xs" />
                    </span>
                  )}
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Mover cámara izquierda"
                    onClick={() => onPanCamera(-95, 0)}
                    className="w-8 h-8 rounded-full bg-zinc-700/70 border border-white/20 text-white hover:bg-zinc-600/80 cursor-pointer flex items-center justify-center"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Mover cámara arriba"
                    onClick={() => onPanCamera(0, -85)}
                    className="w-8 h-8 rounded-full bg-zinc-700/70 border border-white/20 text-white hover:bg-zinc-600/80 cursor-pointer flex items-center justify-center"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Mover cámara abajo"
                    onClick={() => onPanCamera(0, 85)}
                    className="w-8 h-8 rounded-full bg-zinc-700/70 border border-white/20 text-white hover:bg-zinc-600/80 cursor-pointer flex items-center justify-center"
                  >
                    ▼
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Mover cámara derecha"
                    onClick={() => onPanCamera(95, 0)}
                    className="w-8 h-8 rounded-full bg-zinc-700/70 border border-white/20 text-white hover:bg-zinc-600/80 cursor-pointer flex items-center justify-center"
                  >
                    ▶
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 border-t border-white/20 pt-1.5">
              {Array.from({ length: hud.cctvCount }).map((_, idx) => {
                const active = hud.cctvIndex === idx;
                const code = `C${String(idx + 1).padStart(2, '0')}`;
                return (
                  <button
                    key={idx}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectCamera(idx);
                    }}
                    className={`py-1 text-xs font-mono-tabular font-bold border-b-2 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#dc2626] text-white'
                        : 'border-transparent text-white/45 hover:text-white/90'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex items-end justify-between gap-2">
            {/* MOBILE / LANDSCAPE TOUCH: Left Virtual Thumbstick */}
            {isTouchLayout ? (
              <div className="flex items-end pl-1 pb-0.5">
                <div
                  ref={stickBaseRef}
                  data-testid="mobile-joystick"
                  onPointerDown={handleStickDown}
                  onPointerMove={handleStickMove}
                  onPointerUp={handleStickUp}
                  onPointerCancel={handleStickUp}
                  onLostPointerCapture={handleStickUp}
                  aria-label="Joystick táctil"
                  className={`pointer-events-auto relative rounded-full border border-white/30 bg-zinc-900/65 flex items-center justify-center touch-none shadow-[0_4px_14px_rgba(0,0,0,0.6)] ${
                    isCompactLandscape ? 'w-[114px] h-[114px]' : 'w-[120px] h-[120px]'
                  }`}
                >
                  <div className="w-11 h-11 rounded-full border border-white/15" />
                  <div
                    ref={stickKnobRef}
                    className="absolute w-12 h-12 rounded-full bg-zinc-200/85 border-2 border-zinc-900 shadow-lg pointer-events-none will-change-transform"
                    style={{
                      transform: 'translate3d(0px, 0px, 0)',
                    }}
                  />
                </div>
              </div>
            ) : (
              <div />
            )}

            {/* MOBILE / LANDSCAPE TOUCH: Circular Translucent Grey Icon Buttons (Right-Thumb Ergonomic Cluster) */}
            {isTouchLayout && (
              <div
                data-testid="mobile-action-pad"
                className="pointer-events-auto flex flex-col items-end gap-2 pr-1 pb-0.5"
              >
                {/* Upper Utility Row: Cameras (when available), Inventory, Reload (contextual), Flashlight, Cycle Weapon */}
                <div className="flex items-center gap-2.5">
                  {hud.canUseCctv && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Cámaras"
                      data-mobile-btn="cctv"
                      {...bindMultiTouch('cctv', onToggleCctv)}
                      className={`${circleBtnBase} w-[50px] h-[50px]`}
                    >
                      <Camera className="w-6 h-6" />
                    </button>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Inventario"
                    data-mobile-btn="inventory"
                    {...bindMultiTouch('inventory', onOpenInventory)}
                    className={`${circleBtnBase} w-[50px] h-[50px]`}
                  >
                    <Backpack className="w-6 h-6" />
                  </button>

                  {(canReload || hud.reloading) && (
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Recargar"
                      data-mobile-btn="reload"
                      {...bindMultiTouch('reload', onReload)}
                      className={`${circleBtnBase} w-[50px] h-[50px] ${
                        needsReloadAlert ? 'ring-2 ring-amber-300 animate-pulse' : ''
                      }`}
                    >
                      <RotateCw className={`w-6 h-6 ${hud.reloading ? 'animate-spin' : ''}`} />
                    </button>
                  )}

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Linterna"
                    data-mobile-btn="flashlight"
                    {...bindMultiTouch('flashlight', onToggleFlashlight)}
                    className={`${circleBtnBase} w-[50px] h-[50px] ${
                      hud.flashlightOn ? 'ring-2 ring-white/80 text-white' : 'text-zinc-300/80'
                    }`}
                  >
                    <Flashlight className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Cambiar arma"
                    data-mobile-btn="cycle-weapon"
                    {...bindMultiTouch('cycle-weapon', onCycleWeapon)}
                    className={`${circleBtnBase} w-[54px] h-[54px] relative`}
                  >
                    <RefreshCw className="w-6 h-6" />
                    {activeWeaponSlot && (
                      <span className="absolute -bottom-1 px-1.5 rounded-full bg-zinc-900/90 border border-white/25 font-mono-tabular text-[10px] font-bold text-white leading-tight">
                        {activeWeaponSlot.counter}
                      </span>
                    )}
                  </button>
                </div>

                {/* Primary Thumb Arc Row: Sprint (hold), Action/Interact, and Large Primary Attack */}
                <div className="flex items-end gap-3">
                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Correr"
                    data-mobile-btn="sprint"
                    onPointerDown={handleSprintDown}
                    onPointerUp={handleSprintUp}
                    onPointerCancel={handleSprintUp}
                    onLostPointerCapture={handleSprintUp}
                    className={`${circleBtnBase} w-14 h-14 ${
                      sprintActive ? 'bg-zinc-500/90 ring-2 ring-[#dc2626]' : ''
                    }`}
                  >
                    <Footprints className="w-6 h-6" />
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Acción"
                    data-mobile-btn="interact"
                    {...bindMultiTouch('interact', onInteract)}
                    className={`${circleBtnBase} w-16 h-16 ${
                      hud.prompt ? 'ring-2 ring-white bg-zinc-600/85' : ''
                    }`}
                  >
                    <Hand className="w-7 h-7" />
                  </button>

                  <button
                    type="button"
                    tabIndex={-1}
                    aria-label="Atacar"
                    data-mobile-btn="attack"
                    {...bindMultiTouch('attack', onAttack)}
                    className={`${circleBtnBase} w-[74px] h-[74px] ring-2 ring-[#dc2626]/80 bg-zinc-700/85`}
                  >
                    {hud.equippedWeapon === 'flash' ? (
                      <Sparkles className="w-8 h-8 text-amber-200" />
                    ) : (
                      <Crosshair className="w-8 h-8" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* EXPANDABLE INTERACTIVE TACTICAL MINIMAP (skip mounting hidden 1000-node SVG on mobile!) */}
            {(mapExpanded || !isTouchLayout) && (
              <InteractiveMinimap
                minimap={hud.minimap}
                missions={hud.missions}
                expanded={mapExpanded}
                onSetExpanded={onSetMapExpanded}
                activeKillers={hud.activeKillers}
                maxKillers={hud.maxKillers}
                mapLightActive={hud.mapLightTime > 0}
                mapToggleBinding={keybinds.toggleMap}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
});
