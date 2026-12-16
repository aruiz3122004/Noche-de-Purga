import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, Sliders, User, X } from 'lucide-react';
import {
  ACTION_META,
  BindableAction,
  DEFAULT_KEYBINDS,
  DEFAULT_LOOT_CONFIG,
  GlobalGameConfig,
  LOOT_EDITOR_META,
  LootEditorConfig,
  PLAYER_SKINS,
  PlayerSkinDef,
  formatBindingLabel,
  getPlayerSkin,
  remapActionBinding,
} from '../game/config';
import { BindingBadge } from './Keycap';

interface GlobalConfigModalProps {
  config: GlobalGameConfig;
  onChange: (next: GlobalGameConfig) => void;
  onClose: () => void;
}

type ConfigTab = 'controls' | 'editor' | 'skin';

const ToggleSlider: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    aria-hidden="true"
    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 ${
      checked
        ? 'bg-[#22c55e] shadow-[0_0_12px_rgba(34,197,94,0.45)]'
        : 'bg-white/16 border border-white/15'
    }`}
  >
    <span
      className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.65)] transition-transform duration-200 ${
        checked ? 'translate-x-[22px]' : 'translate-x-[3px] opacity-70'
      }`}
    />
  </span>
);

const SkinPreviewSvg: React.FC<{ skin: PlayerSkinDef }> = ({ skin }) => (
  <svg
    viewBox="-44 -44 88 88"
    className="w-40 h-40 sm:w-48 sm:h-48 [@media(max-height:560px)]:w-24 [@media(max-height:560px)]:h-24 shrink-0 drop-shadow-[0_12px_28px_rgba(0,0,0,0.95)]"
    role="img"
    aria-label={`Vista previa de skin ${skin.name}`}
  >
    {/* Ground halo */}
    <circle cx="0" cy="0" r="36" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
    {/* Subtle flashlight cone */}
    <path d="M 18 6 L 42 -12 L 42 26 Z" fill="rgba(254,243,199,0.12)" />
    {/* Drop shadow */}
    <ellipse cx="2" cy="6" rx="18" ry="13" fill="rgba(0,0,0,0.58)" />
    {/* Boots */}
    <rect x="-5" y="-12" width="9" height="6" rx="1" fill={skin.boots} />
    <rect x="-1" y="6" width="9" height="6" rx="1" fill={skin.boots} />
    {/* Torso / Jacket */}
    <ellipse
      cx="-1"
      cy="0"
      rx="13.5"
      ry="19"
      fill={skin.jacket}
      stroke={skin.jacketStroke}
      strokeWidth="1.6"
    />
    {/* Skin-specific details */}
    {skin.style === 'medic_cross' && (
      <g fill={skin.accent}>
        <rect x="-11" y="-2.5" width="9" height="5" />
        <rect x="-8.5" y="-5" width="4" height="10" />
      </g>
    )}
    {skin.style === 'hood' && (
      <line x1="-9" y1="-13" x2="6" y2="14" stroke={skin.accent} strokeWidth="3" strokeLinecap="round" />
    )}
    {skin.style === 'hazmat' && (
      <rect x="-14" y="-9" width="6" height="18" rx="1.5" fill={skin.accent} />
    )}
    {skin.style === 'trench' && (
      <path d="M -3 -16 A 16 16 0 0 0 -3 16" fill="none" stroke={skin.accent} strokeWidth="1.8" />
    )}
    {skin.style === 'stripes' && (
      <g fill={skin.accent}>
        <rect x="-11" y="-14" width="3.5" height="28" />
        <rect x="-5" y="-17" width="2.8" height="34" />
      </g>
    )}
    {skin.style === 'cyber' && (
      <g stroke={skin.accent} strokeWidth="2.6" strokeLinecap="round">
        <line x1="-8" y1="-15" x2="3" y2="-15" />
        <line x1="-8" y1="15" x2="3" y2="15" />
      </g>
    )}
    {skin.style === 'scarf' && (
      <rect x="-9" y="-13" width="10" height="26" rx="3" fill={skin.accent} />
    )}
    {skin.style === 'armor' && (
      <g fill={skin.accent}>
        <rect x="-6" y="-19" width="10" height="6.5" rx="1.5" />
        <rect x="-6" y="12.5" width="10" height="6.5" rx="1.5" />
      </g>
    )}
    {skin.style === 'mask' && (
      <path d="M -4 -17 A 17 17 0 0 0 -4 17" fill="none" stroke={skin.accent} strokeWidth="2" />
    )}
    {/* Arms */}
    <rect x="3" y="-15" width="14" height="6" rx="1.5" fill={skin.sleeves} />
    <rect x="3" y="9" width="15" height="6" rx="1.5" fill={skin.sleeves} />
    {/* Tactical rifle in hand */}
    <rect x="6" y="6.5" width="13" height="6" fill="#1f2937" />
    <rect x="17" y="6" width="14" height="6.5" fill="#475569" />
    <rect x="31" y="7.5" width="9" height="3.5" fill="#94a3b8" />
    {/* Head / Helmet / Visor / Mask */}
    <circle cx="2" cy="0" r="10.2" fill={skin.head} />
    {skin.style === 'visor' || skin.style === 'hazmat' || skin.style === 'cyber' ? (
      <rect
        x="6"
        y="-7.5"
        width="6.5"
        height="15"
        rx="1.5"
        fill={skin.face}
        stroke="rgba(0,0,0,0.65)"
        strokeWidth="1"
      />
    ) : skin.style === 'armor' ? (
      <>
        <rect x="7.2" y="-7.5" width="4.2" height="15" rx="1" fill={skin.face} />
        <path d="M 2 -10.2 A 10.2 10.2 0 0 1 2 10.2" fill="none" stroke={skin.accent} strokeWidth="1.6" />
      </>
    ) : skin.style === 'mask' ? (
      <>
        <path d="M 5.5 -8 A 8.2 8.2 0 0 1 5.5 8 Z" fill={skin.face} />
        <rect x="8.8" y="-4.5" width="2.5" height="2.8" fill={skin.accent} />
        <rect x="8.8" y="1.7" width="2.5" height="2.8" fill={skin.accent} />
      </>
    ) : (
      <path d="M 6 -6.5 A 7 7 0 0 1 6 6.5 Z" fill={skin.face} />
    )}
  </svg>
);

export const GlobalConfigModal: React.FC<GlobalConfigModalProps> = ({
  config,
  onChange,
  onClose,
}) => {
  const [tab, setTab] = useState<ConfigTab>('controls');
  const [listeningAction, setListeningAction] = useState<BindableAction | null>(null);

  // Capture keyboard, mouse click, or mouse scroll wheel when remapping a control
  useEffect(() => {
    if (!listeningAction) {
      const onEsc = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          onClose();
        }
      };
      window.addEventListener('keydown', onEsc);
      return () => window.removeEventListener('keydown', onEsc);
    }

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningAction(null);
        return;
      }
      const nextKeybinds = remapActionBinding(config.keybinds, listeningAction, e.code);
      onChange({ ...config, keybinds: nextKeybinds });
      setListeningAction(null);
    };

    const onMouseDown = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const binding = `Mouse${e.button}`;
      if (e.button === 0 || e.button === 1 || e.button === 2) {
        const nextKeybinds = remapActionBinding(config.keybinds, listeningAction, binding);
        onChange({ ...config, keybinds: nextKeybinds });
        setListeningAction(null);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const nextKeybinds = remapActionBinding(config.keybinds, listeningAction, 'Wheel');
      onChange({ ...config, keybinds: nextKeybinds });
      setListeningAction(null);
    };

    const onContext = (e: MouseEvent) => {
      e.preventDefault();
    };

    const timer = window.setTimeout(() => {
      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('mousedown', onMouseDown, true);
      window.addEventListener('wheel', onWheel, { passive: false, capture: true });
      window.addEventListener('contextmenu', onContext, true);
    }, 60);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('contextmenu', onContext, true);
    };
  }, [listeningAction, config, onChange, onClose]);

  const toggleLoot = (key: keyof LootEditorConfig) => {
    onChange({
      ...config,
      loot: {
        ...config.loot,
        [key]: !config.loot[key],
      },
    });
  };

  const applyLootPreset = (preset: 'all' | 'melee' | 'none') => {
    if (preset === 'all') {
      onChange({ ...config, loot: { ...DEFAULT_LOOT_CONFIG } });
    } else if (preset === 'melee') {
      onChange({
        ...config,
        loot: {
          ...DEFAULT_LOOT_CONFIG,
          bat: true,
          axe: true,
          machete: true,
          pistol: false,
          shotgun: false,
          rifle: false,
          crossbow: false,
          flash: false,
          ammo_crates: false,
        },
      });
    } else {
      onChange({
        ...config,
        loot: {
          ...config.loot,
          bat: false,
          axe: false,
          pistol: false,
          shotgun: false,
          machete: false,
          rifle: false,
          crossbow: false,
          flash: false,
          ammo_crates: false,
        },
      });
    }
  };

  const activeSkin = getPlayerSkin(config.skinId);
  const coreActions = ACTION_META.filter((a) => a.group === 'core');
  const weaponActions = ACTION_META.filter((a) => a.group === 'weapons');
  const weaponLoot = LOOT_EDITOR_META.filter((l) => l.category === 'weapon');
  const itemLoot = LOOT_EDITOR_META.filter((l) => l.category === 'item');
  const enabledLootCount = Object.values(config.loot).filter(Boolean).length;

  return (
    <div
      data-testid="global-config-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040508]/92 px-3 py-3 sm:px-4 sm:py-5 [@media(max-height:560px)]:p-2 select-none pointer-events-auto"
      onClick={() => {
        if (!listeningAction) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl max-h-[92dvh] [@media(max-height:560px)]:max-h-[97dvh] flex flex-col border-t border-b border-white/18 bg-[#07090e]/96 px-5 sm:px-9 py-4 sm:py-5 [@media(max-height:560px)]:px-4 [@media(max-height:560px)]:py-2.5 shadow-[0_24px_80px_rgba(0,0,0,0.95)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Tabs (merged into 1 row on compact landscape mobile to prevent vertical scrolling) */}
        <div className="flex flex-col [@media(max-height:560px)]:flex-row [@media(max-height:560px)]:items-center [@media(max-height:560px)]:justify-between gap-2 border-b border-white/12 pb-2 [@media(max-height:560px)]:pb-1.5">
          <div className="flex items-center justify-between gap-4 [@media(max-height:560px)]:gap-2">
            <h2 className="font-display text-xl sm:text-3xl [@media(max-height:560px)]:text-sm font-bold tracking-[0.18em] uppercase text-white hud-title-shadow whitespace-nowrap">
              CONFIGURACIÓN
            </h2>
            <button
              type="button"
              data-testid="close-global-config"
              onClick={onClose}
              className="[@media(max-height:560px)]:hidden inline-flex items-center gap-1.5 font-hud text-xs uppercase tracking-[0.18em] text-white/65 hover:text-white cursor-pointer py-1 outline-none"
            >
              <X className="w-4 h-4" />
              <span>Cerrar</span>
            </button>
          </div>

          <div className="flex items-center gap-6 sm:gap-8 [@media(max-height:560px)]:gap-4 pt-1 [@media(max-height:560px)]:pt-0">
            {(
              [
                { id: 'controls', label: 'Controles', icon: <Keyboard className="w-4 h-4 [@media(max-height:560px)]:w-3.5 [@media(max-height:560px)]:h-3.5" /> },
                { id: 'editor', label: 'Modo Editor', icon: <Sliders className="w-4 h-4 [@media(max-height:560px)]:w-3.5 [@media(max-height:560px)]:h-3.5" /> },
                { id: 'skin', label: 'Skins', icon: <User className="w-4 h-4 [@media(max-height:560px)]:w-3.5 [@media(max-height:560px)]:h-3.5" /> },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-config-tab={t.id}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setListeningAction(null);
                    setTab(t.id);
                  }}
                  className={`inline-flex items-center gap-1.5 pb-1.5 [@media(max-height:560px)]:pb-1 border-b-2 font-display text-sm sm:text-base [@media(max-height:560px)]:text-xs font-bold uppercase tracking-[0.14em] transition-colors cursor-pointer outline-none whitespace-nowrap ${
                    active
                      ? 'border-[#dc2626] text-white'
                      : 'border-transparent text-white/45 hover:text-white/85'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="hidden [@media(max-height:560px)]:inline-flex items-center gap-1 font-hud text-[11px] uppercase tracking-[0.14em] text-white/75 hover:text-white cursor-pointer py-0.5 outline-none shrink-0"
          >
            <X className="w-4 h-4" />
            <span>Cerrar</span>
          </button>
        </div>

        {/* Content Body (dark slim scrollbar when needed on small viewports) */}
        <div className="flex-1 overflow-y-auto py-4 [@media(max-height:560px)]:py-2 pr-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.22)_transparent]">
          {tab === 'controls' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-hud text-xs uppercase tracking-[0.14em] text-white/55">
                  {listeningAction
                    ? 'Pulsa tecla, clic o rueda del mouse (ESC cancela)'
                    : 'Haz clic para remapear · Control / Mando compatible automáticamente'}
                </span>
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={config.showIntroCinematic}
                    data-testid="toggle-cinematic-config"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChange({ ...config, showIntroCinematic: !config.showIntroCinematic });
                    }}
                    className="inline-flex items-center gap-2 font-hud text-xs uppercase tracking-[0.14em] text-white/75 hover:text-white cursor-pointer outline-none"
                  >
                    <span>Cinemática</span>
                    <ToggleSlider checked={config.showIntroCinematic} />
                  </button>
                  <button
                    type="button"
                    data-testid="reset-keybinds-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      setListeningAction(null);
                      onChange({ ...config, keybinds: { ...DEFAULT_KEYBINDS } });
                    }}
                    className="inline-flex items-center gap-1.5 font-hud text-xs uppercase tracking-[0.14em] text-white/65 hover:text-white cursor-pointer outline-none"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restablecer</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-2">
                {/* Core Controls */}
                <div className="flex flex-col">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/45 pb-1.5 border-b border-white/10">
                    Acciones principales
                  </span>
                  {coreActions.map((item) => {
                    const isListening = listeningAction === item.action;
                    const binding = config.keybinds[item.action];
                    return (
                      <button
                        key={item.action}
                        type="button"
                        data-bind-action={item.action}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setListeningAction(isListening ? null : item.action);
                        }}
                        className={`flex items-center justify-between py-1.5 border-b border-white/8 text-left transition-colors cursor-pointer outline-none ${
                          isListening ? 'text-white' : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <span className="font-hud text-sm uppercase tracking-[0.1em]">
                          {item.label}
                        </span>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          {isListening ? (
                            <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.14em] text-[#dc2626] animate-pulse">
                              PULSA...
                            </span>
                          ) : (
                            <>
                              <BindingBadge binding={binding} size="xs" />
                              <span className="font-mono-tabular text-[10px] text-white/50 w-16 text-right">
                                {formatBindingLabel(binding)}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Weapon Quick Slots */}
                <div className="flex flex-col">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/45 pb-1.5 border-b border-white/10">
                    Ranuras rápidas de armas
                  </span>
                  {weaponActions.map((item) => {
                    const isListening = listeningAction === item.action;
                    const binding = config.keybinds[item.action];
                    return (
                      <button
                        key={item.action}
                        type="button"
                        data-bind-action={item.action}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          setListeningAction(isListening ? null : item.action);
                        }}
                        className={`flex items-center justify-between py-1.5 border-b border-white/8 text-left transition-colors cursor-pointer outline-none ${
                          isListening ? 'text-white' : 'text-white/85 hover:text-white'
                        }`}
                      >
                        <span className="font-hud text-sm uppercase tracking-[0.1em]">
                          {item.label}
                        </span>
                        <span className="inline-flex items-center gap-2 shrink-0">
                          {isListening ? (
                            <span className="font-mono-tabular text-[11px] font-bold uppercase tracking-[0.14em] text-[#dc2626] animate-pulse">
                              PULSA...
                            </span>
                          ) : (
                            <>
                              <BindingBadge binding={binding} size="xs" />
                              <span className="font-mono-tabular text-[10px] text-white/50 w-16 text-right">
                                {formatBindingLabel(binding)}
                              </span>
                            </>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'editor' && (
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono-tabular text-xs uppercase tracking-[0.14em] text-white/65">
                  <strong className="text-white">{enabledLootCount}/{LOOT_EDITOR_META.length}</strong> activos
                </span>
                <div className="flex flex-wrap items-center gap-6 font-hud text-xs uppercase tracking-[0.14em]">
                  <button
                    type="button"
                    data-loot-preset="all"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      applyLootPreset('all');
                    }}
                    className="text-white/75 hover:text-white border-b border-transparent hover:border-[#dc2626] pb-0.5 cursor-pointer outline-none"
                  >
                    Todo activo
                  </button>
                  <button
                    type="button"
                    data-loot-preset="melee"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      applyLootPreset('melee');
                    }}
                    className="text-white/75 hover:text-white border-b border-transparent hover:border-[#dc2626] pb-0.5 cursor-pointer outline-none"
                  >
                    Solo cuerpo a cuerpo
                  </button>
                  <button
                    type="button"
                    data-loot-preset="none"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      applyLootPreset('none');
                    }}
                    className="text-white/75 hover:text-white border-b border-transparent hover:border-[#dc2626] pb-0.5 cursor-pointer outline-none"
                  >
                    Sin armas
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-4">
                {/* Weapons column — Clean Name + Checkbox Toggle Slider, zero descriptions */}
                <div className="flex flex-col">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/45 pb-2 border-b border-white/10">
                    Armas
                  </span>
                  {weaponLoot.map((entry) => {
                    const enabled = config.loot[entry.key];
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        data-loot-toggle={entry.key}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          toggleLoot(entry.key);
                        }}
                        className="flex items-center justify-between py-2.5 border-b border-white/8 text-left cursor-pointer outline-none group"
                      >
                        <span
                          className={`font-hud text-sm font-semibold uppercase tracking-[0.12em] transition-colors ${
                            enabled ? 'text-white' : 'text-white/38'
                          }`}
                        >
                          {entry.label}
                        </span>
                        <ToggleSlider checked={enabled} />
                      </button>
                    );
                  })}
                </div>

                {/* Items column — Clean Name + Checkbox Toggle Slider, zero descriptions */}
                <div className="flex flex-col">
                  <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/45 pb-2 border-b border-white/10">
                    Ítems y equipamiento
                  </span>
                  {itemLoot.map((entry) => {
                    const enabled = config.loot[entry.key];
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        data-loot-toggle={entry.key}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          toggleLoot(entry.key);
                        }}
                        className="flex items-center justify-between py-2.5 border-b border-white/8 text-left cursor-pointer outline-none group"
                      >
                        <span
                          className={`font-hud text-sm font-semibold uppercase tracking-[0.12em] transition-colors ${
                            enabled ? 'text-white' : 'text-white/38'
                          }`}
                        >
                          {entry.label}
                        </span>
                        <ToggleSlider checked={enabled} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'skin' && (
            <div className="grid grid-cols-1 md:grid-cols-[196px_1fr] [@media(max-height:560px)]:grid-cols-[132px_1fr] gap-6 [@media(max-height:560px)]:gap-4 items-center">
              {/* Live Top-Down Character Preview */}
              <div className="flex flex-col items-center justify-center py-4 [@media(max-height:560px)]:py-1 border-b md:border-b-0 md:border-r [@media(max-height:560px)]:border-b-0 [@media(max-height:560px)]:border-r border-white/10 pr-2">
                <SkinPreviewSvg skin={activeSkin} />
                <span className="font-display text-lg [@media(max-height:560px)]:text-xs font-bold uppercase tracking-[0.14em] text-white mt-3 [@media(max-height:560px)]:mt-1 text-center">
                  {activeSkin.name}
                </span>
              </div>

              {/* 12 Survivor Skins Grid (clean emblem + crisp full name, zero scroll in landscape mobile) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 [@media(max-height:560px)]:grid-cols-3 gap-x-4 gap-y-4 [@media(max-height:560px)]:gap-x-3 [@media(max-height:560px)]:gap-y-2">
                {PLAYER_SKINS.map((skin) => {
                  const selected = config.skinId === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      data-skin-option={skin.id}
                      aria-pressed={selected}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onChange({ ...config, skinId: skin.id });
                      }}
                      className={`flex items-center gap-2.5 [@media(max-height:560px)]:gap-2 pb-2.5 [@media(max-height:560px)]:pb-1.5 border-b-2 text-left transition-all cursor-pointer outline-none ${
                        selected
                          ? 'border-[#dc2626] text-white'
                          : 'border-white/10 text-white/55 hover:text-white/95 hover:border-white/35'
                      }`}
                    >
                      {/* Clean dual-tone skin swatch */}
                      <span
                        className="w-7 h-7 [@media(max-height:560px)]:w-5 [@media(max-height:560px)]:h-5 rounded-full shrink-0 border border-white/45 flex items-center justify-center relative"
                        style={{ backgroundColor: skin.jacket }}
                      >
                        <span
                          className="w-2.5 h-2.5 [@media(max-height:560px)]:w-2 [@media(max-height:560px)]:h-2 rounded-full border border-black/40"
                          style={{ backgroundColor: skin.face }}
                        />
                        <span
                          className="w-1.5 h-1.5 rounded-full absolute -bottom-0.5 -right-0.5 border border-black/70"
                          style={{ backgroundColor: skin.accent }}
                        />
                      </span>
                      <span className="font-display text-[11px] sm:text-xs [@media(max-height:560px)]:text-[10px] font-bold uppercase tracking-[0.06em] whitespace-nowrap truncate">
                        {skin.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between pt-3.5 [@media(max-height:560px)]:pt-1.5 border-t border-white/12">
          <span className="font-mono-tabular text-[11px] [@media(max-height:560px)]:text-[10px] uppercase tracking-[0.16em] text-white/45">
            Guardado automático
          </span>
          <button
            type="button"
            onClick={onClose}
            className="font-display text-sm [@media(max-height:560px)]:text-xs font-bold uppercase tracking-[0.2em] text-white border-b-2 border-[#dc2626] hover:border-white pb-0.5 cursor-pointer transition-colors outline-none"
          >
            Guardar y volver
          </button>
        </div>
      </div>
    </div>
  );
};
