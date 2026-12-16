import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { createGamepadTracker, pollGamepadSnapshot, readBrowserGamepads } from '../game/gamepad';
import { getMapIntroStory } from '../game/lore';
import { MapId } from '../game/types';

interface MapIntroCinematicProps {
  mapId: MapId;
  loadProgress: number; // 0..1
  loadStage: string;
  isReady: boolean;
  storyMode: boolean;
  onFinish: () => void;
}

const SLIDE_DURATION_MS = 18000;

const SceneBackdrop: React.FC<{ theme: 'city' | 'jungle' | 'factory'; accent: string }> = ({
  theme,
  accent,
}) => (
  <svg
    viewBox="0 0 1200 500"
    preserveAspectRatio="xMidYMax slice"
    className="absolute inset-0 w-full h-full opacity-35 pointer-events-none"
    aria-hidden="true"
  >
    <defs>
      <radialGradient id="cine-glow" cx="50%" cy="32%" r="58%">
        <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
        <stop offset="100%" stopColor="#050608" stopOpacity="0" />
      </radialGradient>
    </defs>
    <rect width="1200" height="500" fill="url(#cine-glow)" />
    {theme === 'city' && (
      <g fill="#0c0f16" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5">
        <path d="M0 500 L0 310 L90 310 L90 250 L185 250 L185 330 L270 330 L270 220 L380 220 L380 340 L485 340 L485 270 L610 270 L610 350 L720 350 L720 205 L840 205 L840 315 L960 315 L960 245 L1085 245 L1085 320 L1200 320 L1200 500 Z" />
        <rect x="295" y="255" width="16" height="22" fill={accent} opacity="0.5" />
        <rect x="752" y="240" width="14" height="18" fill="#fef08a" opacity="0.35" />
        <rect x="995" y="275" width="14" height="18" fill={accent} opacity="0.45" />
      </g>
    )}
    {theme === 'jungle' && (
      <g fill="#08110c" stroke="rgba(255,255,255,0.06)" strokeWidth="1.5">
        <circle cx="920" cy="120" r="46" fill={accent} opacity="0.18" />
        <path d="M0 500 L0 300 Q80 220 160 305 Q240 195 340 295 Q440 220 540 315 Q660 215 760 310 Q880 225 990 300 Q1090 230 1200 295 L1200 500 Z" />
        <path d="M460 365 L520 320 L580 365 L580 430 L460 430 Z" fill="#13100b" stroke="rgba(255,255,255,0.12)" />
        <rect x="510" y="378" width="20" height="24" fill="#f59e0b" opacity="0.45" />
      </g>
    )}
    {theme === 'factory' && (
      <g fill="#0c0e13" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5">
        <path d="M0 500 L0 330 L120 330 L120 170 L162 170 L162 330 L260 330 L260 265 L490 265 L490 325 L620 325 L620 155 L665 155 L665 325 L765 325 L765 245 L1035 245 L1035 335 L1200 335 L1200 500 Z" />
        <line x1="260" y1="295" x2="490" y2="295" stroke={accent} strokeOpacity="0.4" strokeWidth="3" />
        <line x1="765" y1="280" x2="1035" y2="280" stroke={accent} strokeOpacity="0.35" strokeWidth="3" />
      </g>
    )}
  </svg>
);

export const MapIntroCinematic: React.FC<MapIntroCinematicProps> = ({
  mapId,
  loadProgress,
  loadStage,
  isReady,
  storyMode,
  onFinish,
}) => {
  const story = getMapIntroStory(mapId);
  const [slideIdx, setSlideIdx] = useState(0);
  const [slideProgress, setSlideProgress] = useState(0);
  const slideIdxRef = useRef(0);
  const finishedRef = useRef(false);
  const waitingForReadyRef = useRef(false);
  const isReadyRef = useRef(isReady);
  const trackerRef = useRef(createGamepadTracker());

  isReadyRef.current = isReady;

  const safeFinish = useCallback(() => {
    if (!isReadyRef.current || finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  }, [onFinish]);

  // In loading-only mode (storyMode === false), automatically enter once 100% rendered
  useEffect(() => {
    if (storyMode || !isReady) return;
    const t = window.setTimeout(() => {
      safeFinish();
    }, 180);
    return () => window.clearTimeout(t);
  }, [storyMode, isReady, safeFinish]);

  // In storyMode, if final slide auto-timer already completed while still loading, enter as soon as ready
  useEffect(() => {
    if (storyMode && isReady && waitingForReadyRef.current) {
      safeFinish();
    }
  }, [storyMode, isReady, safeFinish]);

  const goNext = useCallback(() => {
    if (!storyMode) return;
    const next = slideIdxRef.current + 1;
    if (next >= story.slides.length) {
      if (isReadyRef.current) {
        safeFinish();
      }
      return;
    }
    slideIdxRef.current = next;
    setSlideIdx(next);
    setSlideProgress(0);
  }, [storyMode, story.slides.length, safeFinish]);

  const goPrev = useCallback(() => {
    if (!storyMode) return;
    const prev = slideIdxRef.current - 1;
    if (prev < 0) return;
    slideIdxRef.current = prev;
    setSlideIdx(prev);
    setSlideProgress(0);
  }, [storyMode]);

  // Smooth auto-advance timer per slide in storyMode (throttled ~15Hz so React never re-renders at 60Hz)
  useEffect(() => {
    if (!storyMode) return;
    const start = performance.now();
    const timer = window.setInterval(() => {
      const pct = Math.min(1, (performance.now() - start) / SLIDE_DURATION_MS);
      setSlideProgress(pct);
      if (pct >= 1) {
        window.clearInterval(timer);
        if (slideIdxRef.current + 1 >= story.slides.length) {
          if (isReadyRef.current) {
            safeFinish();
          } else {
            waitingForReadyRef.current = true;
          }
        } else {
          goNext();
        }
      }
    }, 66);
    return () => window.clearInterval(timer);
  }, [storyMode, slideIdx, story.slides.length, goNext, safeFinish]);

  // Keyboard & Gamepad navigation (NO skip allowed — Escape and Cancel/Pause are strictly ignored!)
  useEffect(() => {
    if (!storyMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        return;
      }
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    const gpTimer = window.setInterval(() => {
      const gp = pollGamepadSnapshot(readBrowserGamepads(), trackerRef.current);
      if (!gp.connected) return;
      if (gp.interactJustPressed || gp.nextWeaponJustPressed) {
        goNext();
      }
    }, 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearInterval(gpTimer);
    };
  }, [storyMode, goNext, goPrev]);

  const slide = story.slides[slideIdx] ?? story.slides[0];
  const isLast = slideIdx >= story.slides.length - 1;
  const clampedLoad = Math.max(0, Math.min(1, loadProgress));
  const pct = Math.round(clampedLoad * 100);

  return (
    <div
      data-testid="map-intro-cinematic"
      className="fixed inset-0 z-50 h-[100dvh] w-[100dvw] bg-[#040508] text-white select-none flex flex-col justify-between overflow-hidden"
    >
      <SceneBackdrop theme={slide.sceneTheme} accent={slide.accentColor} />

      {/* Cinematic Letterbox Top Bar — Unskippable Live Loading Status */}
      <div className="relative z-10 shrink-0 border-b border-white/10 bg-black/55">
        <div className="flex items-center justify-between gap-4 px-5 sm:px-10 py-2.5 sm:py-4 [@media(max-height:520px)]:py-2">
          <div className="flex flex-col min-w-0">
            <span className="font-mono-tabular text-[10px] sm:text-xs uppercase tracking-[0.26em] text-white/55 truncate">
              {story.subtitle}
            </span>
            <span className="font-display text-sm sm:text-lg [@media(max-height:520px)]:text-sm font-bold tracking-[0.2em] uppercase text-white truncate">
              {story.mapTitle}
            </span>
          </div>

          <div
            data-testid="loading-status-badge"
            className="flex flex-col items-end shrink-0 text-right"
          >
            <div className="inline-flex items-center gap-2 font-mono-tabular text-[11px] sm:text-xs font-bold uppercase tracking-[0.2em]">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  isReady ? 'bg-emerald-400' : 'bg-[#dc2626] animate-pulse'
                }`}
              />
              <span className={isReady ? 'text-emerald-300' : 'text-white/90'}>
                {isReady ? 'MAPA LISTO · 100%' : `CARGANDO · ${pct}%`}
              </span>
            </div>
            <span className="font-mono-tabular text-[9.5px] sm:text-[10.5px] tracking-[0.12em] text-white/55 max-w-[190px] sm:max-w-[280px] truncate">
              {loadStage}
            </span>
          </div>
        </div>

        {/* Full-width real-time loading bar along top bar edge */}
        <div className="h-[2.5px] w-full bg-white/12 overflow-hidden">
          <div
            data-testid="loading-progress-bar"
            className="h-full origin-left transition-transform duration-150 ease-out"
            style={{
              backgroundColor: isReady ? '#34d399' : slide.accentColor,
              transform: `scaleX(${clampedLoad})`,
            }}
          />
        </div>
      </div>

      {/* Center Stage: Story Slide OR Pure Loading Screen */}
      {storyMode ? (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-6 sm:px-16 py-2 max-w-4xl mx-auto text-center overflow-y-auto">
          <span
            className="font-mono-tabular text-[10px] sm:text-xs font-bold uppercase tracking-[0.28em]"
            style={{ color: slide.accentColor }}
          >
            {slide.kicker}
          </span>

          <h1 className="font-display text-xl sm:text-4xl md:text-5xl [@media(max-height:520px)]:text-xl font-bold uppercase tracking-[0.14em] text-white hud-title-shadow mt-1.5 sm:mt-3 [@media(max-height:520px)]:mt-1 leading-tight">
            {slide.headline}
          </h1>

          <div
            className="w-16 sm:w-28 h-[2px] my-2 sm:my-4 [@media(max-height:520px)]:my-1.5 shrink-0"
            style={{ backgroundColor: slide.accentColor }}
          />

          <p
            data-testid="cinematic-body"
            className="font-hud text-sm sm:text-lg md:text-xl [@media(max-height:520px)]:text-[13px] [@media(max-height:520px)]:leading-snug leading-relaxed text-white/88 max-w-2xl hud-text-shadow"
          >
            {slide.body}
          </p>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center px-6 sm:px-16 py-4 max-w-2xl mx-auto text-center">
          <span
            className="font-mono-tabular text-[10px] sm:text-xs font-bold uppercase tracking-[0.3em]"
            style={{ color: slide.accentColor }}
          >
            PREPARANDO PARTIDA
          </span>

          <h1 className="font-display text-2xl sm:text-5xl [@media(max-height:520px)]:text-2xl font-bold uppercase tracking-[0.18em] text-white hud-title-shadow mt-2 leading-tight">
            {story.mapTitle}
          </h1>

          <p className="font-hud text-sm sm:text-base text-white/80 tracking-[0.08em] mt-2 hud-text-shadow">
            {story.objectiveSummary}
          </p>

          <div className="w-full max-w-md mt-6 sm:mt-8 flex flex-col gap-2">
            <div className="h-1.5 w-full bg-white/15 overflow-hidden">
              <div
                className="h-full origin-left transition-transform duration-150 ease-out"
                style={{
                  backgroundColor: isReady ? '#34d399' : slide.accentColor,
                  transform: `scaleX(${clampedLoad})`,
                }}
              />
            </div>
            <div className="flex items-center justify-between font-mono-tabular text-[11px] sm:text-xs uppercase tracking-[0.16em] text-white/75">
              <span className="truncate">{loadStage}</span>
              <span className="font-bold text-white shrink-0 ml-3">{pct}%</span>
            </div>
          </div>
        </div>
      )}

      {/* Cinematic Letterbox Footer */}
      <div className="relative z-10 shrink-0 px-5 sm:px-10 py-2.5 sm:py-4 [@media(max-height:520px)]:py-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-black/75 flex flex-col gap-2">
        {storyMode && (
          <div className="grid grid-cols-3 gap-2 max-w-md mx-auto w-full">
            {story.slides.map((_, idx) => {
              const fill = idx < slideIdx ? 1 : idx === slideIdx ? slideProgress : 0;
              return (
                <div key={idx} className="h-[2.5px] bg-white/18 overflow-hidden">
                  <div
                    className="h-full origin-left transition-none"
                    style={{
                      backgroundColor: slide.accentColor,
                      transform: `scaleX(${fill})`,
                    }}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="flex items-center justify-between gap-4">
          <span className="font-mono-tabular text-[11px] sm:text-xs uppercase tracking-[0.14em] text-white/80 truncate">
            {storyMode
              ? `${slideIdx + 1}/${story.slides.length} · ${story.objectiveSummary}`
              : 'Renderizando mapa, enemigos y texturas antes de iniciar...'}
          </span>

          {storyMode && (
            <div className="flex items-center gap-4 shrink-0">
              {slideIdx > 0 && (
                <button
                  type="button"
                  data-testid="prev-cinematic-btn"
                  onClick={goPrev}
                  className="inline-flex items-center gap-1 shrink-0 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.18em] text-white/75 hover:text-white border-b-2 border-white/25 hover:border-white pb-0.5 cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>« Anterior</span>
                </button>
              )}

              <button
                type="button"
                data-testid="next-cinematic-btn"
                disabled={isLast && !isReady}
                onClick={goNext}
                className={`inline-flex items-center gap-1.5 shrink-0 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.2em] border-b-2 pb-0.5 transition-colors ${
                  isLast && !isReady
                    ? 'text-white/45 border-white/25 cursor-not-allowed'
                    : 'text-white border-[#dc2626] hover:border-white cursor-pointer'
                }`}
              >
                <span>
                  {isLast ? (isReady ? 'ENTRAR AL MAPA' : `CARGANDO ${pct}%`) : 'SIGUIENTE'}
                </span>
                {(!isLast || isReady) && <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
