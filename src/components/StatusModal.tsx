import React from 'react';
import { GameModeState, RunStats } from '../game/types';

interface StatusModalProps {
  mode: GameModeState;
  stats: RunStats | null;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  mode,
  stats,
  onResume,
  onRestart,
  onTitle,
}) => {
  if (mode !== 'paused' && mode !== 'gameover') return null;

  if (mode === 'paused') {
    return (
      <div className="fixed inset-0 z-30 bg-[#040508]/86 flex items-center justify-center p-6 select-none">
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
          className="w-full max-w-sm flex flex-col items-center text-center"
        >
          <h2
            id="pause-title"
            className="font-display text-4xl font-bold tracking-[0.22em] uppercase text-white hud-title-shadow"
          >
            PAUSA
          </h2>
          <div className="w-20 h-[1.5px] bg-[#dc2626] mt-3 mb-9" />

          <div className="flex flex-col items-center gap-5 w-full">
            <button
              type="button"
              onClick={onResume}
              className="group font-display text-xl font-bold tracking-[0.2em] uppercase text-white py-1.5 cursor-pointer hud-title-shadow"
            >
              <span>Continuar</span>
              <span className="block h-[2px] w-12 group-hover:w-full mx-auto mt-1.5 bg-[#dc2626] transition-all duration-200" />
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="font-hud text-base font-semibold tracking-[0.2em] uppercase text-white/75 hover:text-white cursor-pointer transition-colors hud-text-shadow"
            >
              Reiniciar
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="font-hud text-sm tracking-[0.2em] uppercase text-white/50 hover:text-white cursor-pointer transition-colors hud-text-shadow"
            >
              Menú Principal
            </button>
          </div>
        </div>
      </div>
    );
  }

  const escaped = stats?.outcome === 'escaped';
  const isSecretEnding = escaped && stats?.endingKind === 'secret';
  const victoryTitle = isSecretEnding
    ? 'ESCAPASTE EN SOMBRAS'
    : stats?.mapId === 'selva'
      ? 'ESCAPASTE POR EL RÍO'
      : stats?.mapId === 'factoria'
        ? 'ESCAPASTE DE LA FACTORÍA'
        : 'ESCAPASTE EN EL AUTO';

  return (
    <div className="fixed inset-0 z-30 bg-[#040508]/90 flex items-center justify-center p-6 select-none">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gameover-title"
        className="w-full max-w-lg flex flex-col items-center text-center"
      >
        <div
          data-testid="gameover-overline"
          className={`font-mono-tabular text-xs uppercase tracking-[0.26em] mb-2 ${
            isSecretEnding ? 'text-amber-200/90' : 'text-white/60'
          }`}
        >
          {isSecretEnding
            ? 'Final Secreto · 2/2'
            : escaped
              ? 'Supervivencia completada'
              : 'Has caído'}
        </div>

        <h2
          id="gameover-title"
          className="font-display text-3xl sm:text-5xl font-bold tracking-[0.14em] uppercase text-white hud-title-shadow"
        >
          {escaped ? victoryTitle : 'ATRAPADO EN LA PURGA'}
        </h2>

        <div
          className={`w-28 h-[2px] mt-4 mb-4 ${
            isSecretEnding ? 'bg-amber-400' : 'bg-[#dc2626]'
          }`}
        />

        <p className="font-hud text-base tracking-[0.06em] text-white/75 mb-8">
          {isSecretEnding
            ? `${stats?.escapeRouteName ?? 'Salida secreta'} · Todos los enigmas descifrados.`
            : escaped
              ? `${stats?.escapeRouteName ?? 'Salida asegurada'}.`
              : `${stats?.causeOfDeath ?? 'Eliminado en la oscuridad'}.`}
        </p>

        {/* Clean Unboxed Tabular Stats Row */}
        <div className="grid grid-cols-3 gap-6 sm:gap-10 w-full pb-7 mb-8 border-b border-white/15">
          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.2em] text-white/50">
              Tiempo
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white mt-1">
              {formatTime(Math.floor(stats?.survivedSeconds ?? 0))}
            </div>
            <div className="font-mono-tabular text-[11px] text-white/45 mt-0.5">
              Récord {formatTime(Math.floor(stats?.bestSeconds ?? 0))}
            </div>
          </div>

          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.2em] text-white/50">
              Eliminados
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white mt-1">
              {stats?.killersEliminated ?? 0}
            </div>
            <div className="font-mono-tabular text-[11px] text-white/45 mt-0.5">
              Noche {stats?.nightsSurvived ?? 1}
            </div>
          </div>

          <div>
            <div className="font-mono-tabular text-[10px] uppercase tracking-[0.2em] text-white/50">
              Puzzles
            </div>
            <div className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white mt-1">
              {stats?.puzzlesSolved ?? 0}/5
            </div>
            <div className="font-mono-tabular text-[11px] text-white/45 mt-0.5">
              Barricadas {stats?.barricadesBuilt ?? 0}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-10">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="group font-display text-lg sm:text-xl font-bold tracking-[0.2em] uppercase text-white py-1.5 cursor-pointer hud-title-shadow"
          >
            <span>{escaped ? 'Nueva Partida' : 'Reintentar'}</span>
            <span className="block h-[2px] w-full mt-1.5 bg-[#dc2626] group-hover:bg-white transition-colors" />
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="font-hud text-sm font-semibold tracking-[0.2em] uppercase text-white/60 hover:text-white cursor-pointer transition-colors"
          >
            Menú
          </button>
        </div>
      </div>
    </div>
  );
};
