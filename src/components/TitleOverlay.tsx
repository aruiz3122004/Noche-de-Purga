import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { KeyBindings } from '../game/config';
import { DifficultyLevel, MapId } from '../game/types';
import { BindingBadge } from './Keycap';

interface TitleOverlayProps {
  mapId: MapId;
  onSelectMap: (m: MapId) => void;
  companionCount: number;
  onSelectCompanions: (count: number) => void;
  difficulty: DifficultyLevel;
  onSelectDifficulty: (d: DifficultyLevel) => void;
  showIntroCinematic: boolean;
  onToggleIntroCinematic: (enabled: boolean) => void;
  keybinds: KeyBindings;
  onOpenConfig: () => void;
  onOpenWiki: () => void;
  onOpenMultiplayer: () => void;
  canInstallPwa?: boolean;
  onInstallPwa?: () => void;
  onStart: () => void;
}

const MAP_OPTIONS: { id: MapId; name: string; sub: string }[] = [
  { id: 'vecindario', name: 'Vecindario', sub: 'Auto de escape' },
  { id: 'selva', name: 'La Selva', sub: 'Bote del río' },
  { id: 'factoria', name: 'La Factoría', sub: 'Puerta de entrada' },
];

const DIFFICULTY_OPTIONS: { id: DifficultyLevel; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'dificil', name: 'Difícil' },
  { id: 'pesadilla', name: 'Pesadilla' },
];

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  mapId,
  onSelectMap,
  companionCount,
  onSelectCompanions,
  difficulty,
  onSelectDifficulty,
  showIntroCinematic,
  onToggleIntroCinematic,
  keybinds,
  onOpenConfig,
  onOpenWiki,
  onOpenMultiplayer,
  canInstallPwa = false,
  onInstallPwa,
  onStart,
}) => {
  const [step, setStep] = useState<'landing' | 'setup'>('landing');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && step === 'setup') {
        e.preventDefault();
        setStep('landing');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between select-none overflow-y-auto">
      {/* Subtle atmospheric vignette leaving the live world visible */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            step === 'landing'
              ? 'radial-gradient(ellipse at 50% 48%, rgba(5,6,9,0.52) 0%, rgba(4,5,8,0.82) 72%, rgba(3,4,6,0.94) 100%)'
              : 'linear-gradient(100deg, rgba(4,5,8,0.92) 0%, rgba(5,6,10,0.78) 46%, rgba(5,6,10,0.34) 82%, rgba(4,5,8,0.62) 100%)',
        }}
      />

      {step === 'landing' ? (
        /* STEP 1: Pure minimal horror title + NUEVA PARTIDA + CONFIGURACIÓN + INSTRUCTIVO / WIKI */
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 py-4 text-center min-h-full">
          {canInstallPwa && (
            <button
              type="button"
              data-testid="download-pwa-btn"
              onClick={onInstallPwa}
              className="fixed top-3 left-3 sm:top-4 sm:left-4 z-30 pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 bg-zinc-700/80 hover:bg-zinc-600/90 border border-white/20 text-xs sm:text-sm font-hud font-semibold tracking-[0.1em] text-white cursor-pointer transition-colors shadow-[0_4px_14px_rgba(0,0,0,0.6)]"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar juego</span>
            </button>
          )}
          <div className="pointer-events-auto flex flex-col items-center">
            {/* Cracked porcelain mask crest */}
            <svg
              viewBox="0 0 72 108"
              className="w-12 h-16 sm:w-14 sm:h-20 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-12 mb-3 sm:mb-4 [@media(max-height:520px)]:mb-1.5 drop-shadow-[0_10px_24px_rgba(0,0,0,0.95)]"
              role="img"
              aria-label="Noche de Purga"
            >
              <path
                d="M36 4 C56 4 68 20 68 46 C68 74 53 98 36 104 C19 98 4 74 4 46 C4 20 16 4 36 4 Z"
                fill="#f1eee8"
                stroke="#07080a"
                strokeWidth="3"
              />
              <path
                d="M44 7 L38 28 L46 42 L35 61"
                fill="none"
                stroke="#991b1b"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path d="M17 42 Q24 35 31 43 Q24 48 17 42 Z" fill="#07080a" />
              <path d="M41 43 Q48 35 55 42 Q48 48 41 42 Z" fill="#07080a" />
              <path
                d="M18 67 Q36 86 54 67"
                fill="none"
                stroke="#991b1b"
                strokeWidth="3.4"
                strokeLinecap="round"
              />
              <path
                d="M23 70 L23 76 M31 74 L31 80 M41 74 L41 80 M49 70 L49 76"
                stroke="#07080a"
                strokeWidth="1.8"
              />
            </svg>

            <h1 className="font-display text-4xl sm:text-6xl [@media(max-height:520px)]:text-3xl font-bold tracking-[0.22em] uppercase text-white hud-title-shadow leading-none">
              NOCHE DE PURGA
            </h1>

            <div className="w-28 h-[1.5px] bg-[#dc2626] mt-3 mb-7 sm:mt-4 sm:mb-9 [@media(max-height:520px)]:mt-2 [@media(max-height:520px)]:mb-3.5 shadow-[0_0_16px_rgba(220,38,38,0.8)]" />

            <button
              type="button"
              data-new-game="true"
              onClick={() => setStep('setup')}
              className="group relative font-display text-xl sm:text-2xl [@media(max-height:520px)]:text-lg font-semibold tracking-[0.26em] uppercase text-white/95 hover:text-white py-2.5 sm:py-3 [@media(max-height:520px)]:py-1.5 px-8 cursor-pointer transition-all hud-title-shadow active:scale-[0.98] focus-visible:outline-1 focus-visible:outline-white/70"
            >
              <span>NUEVA PARTIDA</span>
              <span className="block h-[2px] w-16 group-hover:w-full mx-auto mt-2 [@media(max-height:520px)]:mt-1 bg-[#dc2626] transition-all duration-300 shadow-[0_0_14px_rgba(220,38,38,0.9)]" />
            </button>

            <button
              type="button"
              data-open-multiplayer="true"
              onClick={onOpenMultiplayer}
              className="group relative mt-2 sm:mt-3 [@media(max-height:520px)]:mt-1 font-display text-base sm:text-lg [@media(max-height:520px)]:text-sm font-semibold tracking-[0.24em] uppercase text-amber-200/90 hover:text-white py-1.5 sm:py-2 [@media(max-height:520px)]:py-1 px-6 cursor-pointer transition-all hud-text-shadow active:scale-[0.98] focus-visible:outline-1 focus-visible:outline-white/70"
            >
              <span>MULTIJUGADOR (4P)</span>
              <span className="block h-[1.5px] w-12 group-hover:w-full mx-auto mt-1.5 [@media(max-height:520px)]:mt-1 bg-amber-400/70 group-hover:bg-[#dc2626] transition-all duration-300" />
            </button>

            <button
              type="button"
              data-global-config="true"
              onClick={onOpenConfig}
              className="group relative mt-3 sm:mt-4 [@media(max-height:520px)]:mt-1.5 font-hud text-sm sm:text-base [@media(max-height:520px)]:text-xs font-semibold tracking-[0.24em] uppercase text-white/75 hover:text-white py-1.5 sm:py-2 [@media(max-height:520px)]:py-1 px-6 cursor-pointer transition-all hud-text-shadow active:scale-[0.98] focus-visible:outline-1 focus-visible:outline-white/70"
            >
              <span>CONFIGURACIÓN</span>
              <span className="block h-[1.5px] w-10 group-hover:w-full mx-auto mt-1.5 [@media(max-height:520px)]:mt-1 bg-white/45 group-hover:bg-[#dc2626] transition-all duration-300" />
            </button>

            <button
              type="button"
              data-open-wiki="true"
              onClick={onOpenWiki}
              className="group relative mt-2 sm:mt-2.5 [@media(max-height:520px)]:mt-1 font-hud text-sm sm:text-base [@media(max-height:520px)]:text-xs font-semibold tracking-[0.24em] uppercase text-white/65 hover:text-white py-1.5 sm:py-2 [@media(max-height:520px)]:py-1 px-6 cursor-pointer transition-all hud-text-shadow active:scale-[0.98] focus-visible:outline-1 focus-visible:outline-white/70"
            >
              <span>INSTRUCTIVO / WIKI</span>
              <span className="block h-[1.5px] w-10 group-hover:w-full mx-auto mt-1.5 [@media(max-height:520px)]:mt-1 bg-white/35 group-hover:bg-[#dc2626] transition-all duration-300" />
            </button>
          </div>
        </div>
      ) : (
        /* STEP 2: Unboxed white-typography match setup (fully responsive in mobile landscape!) */
        <>
          {/* Top-right corner actions (far right edge of screen on desktop & mobile) */}
          <div className="fixed top-4 sm:top-6 right-5 sm:right-12 md:right-16 z-30 pointer-events-auto flex items-center gap-5 sm:gap-7">
            <button
              type="button"
              onClick={onOpenConfig}
              className="font-hud text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase text-white/80 hover:text-white border-b border-white/30 hover:border-[#dc2626] pb-0.5 cursor-pointer transition-colors hud-text-shadow"
            >
              Configuración
            </button>

            <button
              type="button"
              data-back-btn="true"
              onClick={() => setStep('landing')}
              className="font-hud text-xs sm:text-sm font-semibold tracking-[0.2em] uppercase text-white/75 hover:text-white border-b border-white/25 hover:border-white pb-0.5 cursor-pointer transition-colors hud-text-shadow"
            >
              Volver
            </button>
          </div>

          <div className="relative z-10 flex-1 flex items-center px-5 sm:px-12 md:px-20 py-4 [@media(max-height:520px)]:py-2.5">
            <div className="pointer-events-auto max-w-[680px] [@media(max-height:520px)]:max-w-full w-full flex flex-col items-start gap-6 [@media(max-height:520px)]:gap-3">
              <div className="flex items-center justify-between gap-4 w-full">
                <div>
                  <h2 className="font-display text-2xl sm:text-4xl [@media(max-height:520px)]:text-xl font-bold tracking-[0.18em] uppercase text-white hud-title-shadow leading-none">
                    NOCHE DE PURGA
                  </h2>
                  <div className="w-20 h-[1.5px] bg-[#dc2626] mt-2 [@media(max-height:520px)]:mt-1.5" />
                </div>
              </div>

              <div className="w-full grid grid-cols-1 [@media(max-height:520px)]:grid-cols-2 gap-6 [@media(max-height:520px)]:gap-x-8 [@media(max-height:520px)]:gap-y-3">
                {/* LEFT COLUMN (or top on desktop): MAPA (1x1 stacked column) + DIFICULTAD */}
                <div className="flex flex-col gap-5 [@media(max-height:520px)]:gap-2.5">
                  {/* MAPA */}
                  <div className="flex flex-col gap-2 [@media(max-height:520px)]:gap-1">
                    <span className="font-mono-tabular text-[11px] [@media(max-height:520px)]:text-[10px] uppercase tracking-[0.24em] text-white/50 hud-text-shadow">
                      MAPA
                    </span>
                    <div className="flex flex-col items-start gap-2.5 [@media(max-height:520px)]:gap-1.5">
                      {MAP_OPTIONS.map((opt) => {
                        const active = mapId === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-map-btn={opt.id}
                            onClick={() => onSelectMap(opt.id)}
                            className={`text-left pb-1 border-b-2 transition-all cursor-pointer hud-text-shadow ${
                              active
                                ? 'border-[#dc2626] text-white'
                                : 'border-transparent text-white/45 hover:text-white/85'
                            }`}
                          >
                            <div className="font-display text-base sm:text-xl [@media(max-height:520px)]:text-sm font-bold tracking-[0.1em] uppercase leading-tight">
                              {opt.name}
                            </div>
                            <div className="font-hud text-[11px] sm:text-xs [@media(max-height:520px)]:text-[10px] tracking-[0.12em] uppercase text-white/60 mt-0.5 leading-tight">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* DIFICULTAD */}
                  <div className="flex flex-col gap-1.5 [@media(max-height:520px)]:gap-1">
                    <span className="font-mono-tabular text-[11px] [@media(max-height:520px)]:text-[10px] uppercase tracking-[0.24em] text-white/50 hud-text-shadow">
                      DIFICULTAD
                    </span>
                    <div className="flex flex-wrap items-center gap-6 sm:gap-8 [@media(max-height:520px)]:gap-5">
                      {DIFFICULTY_OPTIONS.map((opt) => {
                        const active = difficulty === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-difficulty-btn={opt.id}
                            onClick={() => onSelectDifficulty(opt.id)}
                            className={`font-hud text-base sm:text-lg [@media(max-height:520px)]:text-sm font-semibold tracking-[0.16em] uppercase pb-1 border-b-2 transition-all cursor-pointer hud-text-shadow ${
                              active
                                ? 'border-[#dc2626] text-white'
                                : 'border-transparent text-white/45 hover:text-white/85'
                            }`}
                          >
                            {opt.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN (or bottom on desktop): COMPAÑEROS + CINEMÁTICA + ACTIONS */}
                <div className="flex flex-col gap-5 [@media(max-height:520px)]:gap-3 justify-between">
                  {/* COMPAÑEROS */}
                  <div className="flex flex-col gap-1.5 [@media(max-height:520px)]:gap-1">
                    <span className="font-mono-tabular text-[11px] [@media(max-height:520px)]:text-[10px] uppercase tracking-[0.24em] text-white/50 hud-text-shadow">
                      COMPAÑEROS
                    </span>
                    <div className="flex flex-wrap items-center gap-5 sm:gap-7 [@media(max-height:520px)]:gap-4">
                      {[0, 1, 2].map((count) => {
                        const active = companionCount === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            data-comp-btn={String(count)}
                            onClick={() => onSelectCompanions(count)}
                            className={`font-hud text-base sm:text-lg [@media(max-height:520px)]:text-sm font-semibold tracking-[0.14em] uppercase pb-1 border-b-2 transition-all cursor-pointer hud-text-shadow ${
                              active
                                ? 'border-[#dc2626] text-white'
                                : 'border-transparent text-white/45 hover:text-white/85'
                            }`}
                          >
                            {count === 0 ? 'Solo' : count === 1 ? '1 Compañero' : '2 Compañeros'}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* CINEMÁTICA DE HISTORIA TOGGLE */}
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showIntroCinematic}
                      data-testid="toggle-cinematic-setup"
                      onClick={() => onToggleIntroCinematic(!showIntroCinematic)}
                      className="inline-flex items-center gap-3 cursor-pointer group outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className={`relative inline-flex h-5 w-10 shrink-0 items-center rounded-full transition-colors duration-200 ${
                          showIntroCinematic
                            ? 'bg-[#22c55e] shadow-[0_0_10px_rgba(34,197,94,0.45)]'
                            : 'bg-white/18 border border-white/15'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${
                            showIntroCinematic ? 'translate-x-[21px]' : 'translate-x-[3px] opacity-70'
                          }`}
                        />
                      </span>
                      <span className="font-hud text-xs sm:text-sm uppercase tracking-[0.16em] text-white/85 group-hover:text-white hud-text-shadow">
                        Historia introductoria
                      </span>
                    </button>
                  </div>

                  {/* ACTIONS */}
                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    <button
                      type="button"
                      data-start="true"
                      onClick={onStart}
                      className="group font-display text-xl sm:text-2xl [@media(max-height:520px)]:text-lg font-bold tracking-[0.22em] uppercase text-white py-1.5 cursor-pointer transition-all hud-title-shadow active:scale-[0.98]"
                    >
                      <span>COMENZAR</span>
                      <span className="block h-[2px] w-full mt-1 bg-[#dc2626] group-hover:bg-white transition-colors shadow-[0_0_14px_rgba(220,38,38,0.85)]" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Physical Keycap & Mouse Controls Legend (hidden on short mobile landscape so play setup breathes) */}
          <div className="relative z-10 px-6 sm:px-14 md:px-20 pb-5 pt-2 [@media(max-height:520px)]:hidden">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] font-hud tracking-[0.08em] uppercase text-white/80 hud-text-shadow">
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.moveUp} size="xs" />
                <BindingBadge binding={keybinds.moveLeft} size="xs" />
                <BindingBadge binding={keybinds.moveDown} size="xs" />
                <BindingBadge binding={keybinds.moveRight} size="xs" />
                <span className="ml-0.5">Mover</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BindingBadge binding={keybinds.sprint} size="xs" />
                <span>Correr</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BindingBadge binding={keybinds.interact} size="xs" />
                <span>Acción</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.attack} size="xs" />
                <span>Atacar</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.flashlight} size="xs" />
                <span>Linterna</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.cycleWeapon} size="xs" />
                <span>Cambiar Arma</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.reload} size="xs" />
                <span>Recargar</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.inventory} size="xs" />
                <span>Inventario</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.cctv} size="xs" />
                <span>Cámaras</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <BindingBadge binding={keybinds.toggleMap} size="xs" />
                <span>Mapa</span>
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
