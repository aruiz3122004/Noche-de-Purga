import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FastForward } from 'lucide-react';
import { createGamepadTracker, pollGamepadSnapshot, readBrowserGamepads } from '../game/gamepad';
import { getMapIntroStory } from '../game/lore';
import { MapId } from '../game/types';

interface MapIntroCinematicProps {
  mapId: MapId;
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

export const MapIntroCinematic: React.FC<MapIntroCinematicProps> = ({ mapId, onFinish }) => {
  const story = getMapIntroStory(mapId);
  const [slideIdx, setSlideIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const slideIdxRef = useRef(0);
  const finishedRef = useRef(false);
  const trackerRef = useRef(createGamepadTracker());

  const safeFinish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  }, [onFinish]);

  const goNext = useCallback(() => {
    const next = slideIdxRef.current + 1;
    if (next >= story.slides.length) {
      safeFinish();
      return;
    }
    slideIdxRef.current = next;
    setSlideIdx(next);
    setProgress(0);
  }, [story.slides.length, safeFinish]);

  const goPrev = useCallback(() => {
    const prev = slideIdxRef.current - 1;
    if (prev < 0) return;
    slideIdxRef.current = prev;
    setSlideIdx(prev);
    setProgress(0);
  }, []);

  // Smooth auto-advance timer per slide (throttled ~15Hz so React never re-renders at 60Hz)
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      const pct = Math.min(1, (performance.now() - start) / SLIDE_DURATION_MS);
      setProgress(pct);
      if (pct >= 1) {
        window.clearInterval(timer);
        goNext();
      }
    }, 66);
    return () => window.clearInterval(timer);
  }, [slideIdx, goNext]);

  // Keyboard & Gamepad skip/advance support
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        safeFinish();
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowRight') {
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
      if (gp.pauseJustPressed || gp.cancelJustPressed) {
        safeFinish();
      } else if (gp.interactJustPressed || gp.nextWeaponJustPressed) {
        goNext();
      }
    }, 60);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearInterval(gpTimer);
    };
  }, [goNext, goPrev, safeFinish]);

  const slide = story.slides[slideIdx] ?? story.slides[0];
  const isLast = slideIdx >= story.slides.length - 1;

  return (
    <div
      data-testid="map-intro-cinematic"
      className="fixed inset-0 z-50 h-[100dvh] w-[100dvw] bg-[#040508] text-white select-none flex flex-col justify-between overflow-hidden"
    >
      <SceneBackdrop theme={slide.sceneTheme} accent={slide.accentColor} />

      {/* Cinematic Letterbox Top Bar */}
      <div className="relative z-10 shrink-0 flex items-center justify-between px-5 sm:px-10 py-2.5 sm:py-4 [@media(max-height:520px)]:py-2 border-b border-white/10 bg-black/55">
        <div className="flex flex-col">
          <span className="font-mono-tabular text-[10px] sm:text-xs uppercase tracking-[0.26em] text-white/55">
            {story.subtitle}
          </span>
          <span className="font-display text-sm sm:text-lg [@media(max-height:520px)]:text-sm font-bold tracking-[0.2em] uppercase text-white">
            {story.mapTitle}
          </span>
        </div>

        <button
          type="button"
          data-testid="skip-cinematic-btn"
          onClick={safeFinish}
          className="inline-flex items-center gap-2 font-hud text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-white/80 hover:text-white border-b-2 border-white/35 hover:border-[#dc2626] pb-1 cursor-pointer transition-colors"
        >
          <span>SALTAR</span>
          <FastForward className="w-4 h-4" />
        </button>
      </div>

      {/* Story Slide Center Stage (compact in mobile landscape so footer is NEVER clipped!) */}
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

      {/* Cinematic Letterbox Footer + Progress Bar + Next/Enter */}
      <div className="relative z-10 shrink-0 px-5 sm:px-10 py-2.5 sm:py-4 [@media(max-height:520px)]:py-2 pb-[max(0.65rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-black/75 flex flex-col gap-2">
        {/* Slide progress segments */}
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto w-full">
          {story.slides.map((_, idx) => {
            const fill = idx < slideIdx ? 1 : idx === slideIdx ? progress : 0;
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

        <div className="flex items-center justify-between gap-4">
          <span className="font-mono-tabular text-[11px] sm:text-xs uppercase tracking-[0.14em] text-white/80 truncate">
            {slideIdx + 1}/{story.slides.length} · {story.objectiveSummary}
          </span>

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
              onClick={goNext}
              className="inline-flex items-center gap-1.5 shrink-0 font-display text-xs sm:text-sm font-bold uppercase tracking-[0.2em] text-white border-b-2 border-[#dc2626] hover:border-white pb-0.5 cursor-pointer transition-colors"
            >
              <span>{isLast ? 'ENTRAR AL MAPA' : 'SIGUIENTE'}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
