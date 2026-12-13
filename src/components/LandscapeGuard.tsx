import React, { useEffect, useState } from 'react';
import { Maximize2, Smartphone } from 'lucide-react';

export function isMobileTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
  const shortestSide = Math.min(window.innerWidth, window.innerHeight);
  return coarse && shortestSide <= 900;
}

export async function tryEnterMobileLandscape(): Promise<boolean> {
  if (!isMobileTouchDevice()) return false;
  try {
    const docEl = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void>;
    };
    if (!document.fullscreenElement) {
      if (typeof docEl.requestFullscreen === 'function') {
        await docEl.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      } else if (typeof docEl.webkitRequestFullscreen === 'function') {
        await docEl.webkitRequestFullscreen();
      }
    }
  } catch {
    // Fullscreen may be unsupported (e.g. iOS Safari) — continue to orientation lock attempt
  }

  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: 'landscape' | 'landscape-primary' | 'any') => Promise<void>;
    };
    if (orientation && typeof orientation.lock === 'function') {
      await orientation.lock('landscape');
      return true;
    }
  } catch {
    // Orientation lock may be rejected without fullscreen or on iOS
  }
  return false;
}

interface LandscapeGuardProps {
  onPortraitChange?: (isPortraitBlocked: boolean) => void;
}

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ onPortraitChange }) => {
  const [isMobilePortrait, setIsMobilePortrait] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isMobileTouchDevice() && window.innerHeight > window.innerWidth;
  });
  const [lockMessage, setLockMessage] = useState<string | null>(null);

  useEffect(() => {
    const check = () => {
      const blocked = isMobileTouchDevice() && window.innerHeight > window.innerWidth;
      setIsMobilePortrait(blocked);
      if (!blocked) setLockMessage(null);
      onPortraitChange?.(blocked);
    };

    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    screen.orientation?.addEventListener?.('change', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
      screen.orientation?.removeEventListener?.('change', check);
    };
  }, [onPortraitChange]);

  if (!isMobilePortrait) return null;

  const handleRequestLandscape = async () => {
    const locked = await tryEnterMobileLandscape();
    if (!locked) {
      setLockMessage('Activa la rotación automática y gira tu celular de lado.');
    }
  };

  return (
    <div
      data-testid="landscape-guard"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#07080a] px-6 text-center select-none"
    >
      <div className="mb-6 flex items-center justify-center">
        <div className="relative flex h-24 w-24 items-center justify-center rounded-full border border-white/15 bg-zinc-900/80">
          <Smartphone className="h-12 w-12 text-[#dc2626] animate-[spin_2.8s_ease-in-out_infinite]" />
        </div>
      </div>

      <h2 className="font-display text-2xl font-bold uppercase tracking-[0.2em] text-white hud-title-shadow">
        GIRA TU CELULAR
      </h2>

      <div className="my-3 h-[2px] w-20 bg-[#dc2626]" />

      <p className="max-w-xs font-hud text-sm tracking-[0.08em] text-zinc-300">
        Noche de Purga está diseñado para jugarse en{' '}
        <span className="font-bold text-white">modo horizontal</span>. Rota tu teléfono para continuar.
      </p>

      <button
        type="button"
        onClick={handleRequestLandscape}
        className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#dc2626]/70 bg-[#dc2626]/20 px-5 py-3 font-hud text-sm font-bold uppercase tracking-[0.16em] text-white active:scale-95"
      >
        <Maximize2 className="h-4 w-4" />
        <span>Activar Pantalla Horizontal</span>
      </button>

      {lockMessage && (
        <p className="mt-3 max-w-xs font-mono-tabular text-[11px] text-amber-300/90">{lockMessage}</p>
      )}
    </div>
  );
};
