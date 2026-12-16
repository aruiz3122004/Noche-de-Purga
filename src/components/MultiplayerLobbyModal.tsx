import React, { useEffect, useState } from 'react';
import { Check, Copy, Crown, Users, X } from 'lucide-react';
import { DifficultyLevel, MapId } from '../game/types';
import { RoomStatePayload } from '../multiplayer/protocol';

interface MultiplayerLobbyModalProps {
  connected: boolean;
  connecting: boolean;
  error: string | null;
  room: RoomStatePayload | null;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  defaultMapId: MapId;
  defaultDifficulty: DifficultyLevel;
  onCreateRoom: (mapId: MapId, difficulty: DifficultyLevel) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onUpdateSettings: (mapId: MapId, difficulty: DifficultyLevel) => void;
  onToggleReady: (ready: boolean) => void;
  onStartGame: () => void;
  onClose: () => void;
}

const MAPS: { id: MapId; label: string }[] = [
  { id: 'vecindario', label: 'Vecindario' },
  { id: 'selva', label: 'La Selva' },
  { id: 'factoria', label: 'La Factoría' },
];

const DIFFS: { id: DifficultyLevel; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'dificil', label: 'Difícil' },
  { id: 'pesadilla', label: 'Pesadilla' },
];

export const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  connected,
  connecting,
  error,
  room,
  playerName,
  onChangePlayerName,
  defaultMapId,
  defaultDifficulty,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onUpdateSettings,
  onToggleReady,
  onStartGame,
  onClose,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [minPlayersNotice, setMinPlayersNotice] = useState<string | null>(null);

  const isHost = room ? room.hostId === room.youId : false;
  const selfPlayer = room?.players.find((p) => p.id === room.youId) ?? null;

  useEffect(() => {
    if (!room || room.players.length >= 2) {
      setMinPlayersNotice(null);
    }
  }, [room]);

  const handleAttemptStart = () => {
    if (!room || room.players.length < 2) {
      setMinPlayersNotice('Se necesitan mínimo 2 jugadores para empezar la partida');
      return;
    }
    setMinPlayersNotice(null);
    onStartGame();
  };

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sala Multijugador"
      className="fixed inset-0 z-40 bg-[#040508]/92 flex items-center justify-center p-3 sm:p-6 select-none overflow-y-auto"
    >
      <div className="w-full max-w-2xl border border-white/15 bg-[#090b10]/95 p-4 sm:p-6 [@media(max-height:560px)]:px-4 [@media(max-height:560px)]:py-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.9)] flex flex-col gap-4 [@media(max-height:560px)]:gap-2 max-h-[96dvh] overflow-y-auto">
        {/* Header (includes inline Room Code on compact mobile landscape to eliminate vertical scroll) */}
        <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2.5 [@media(max-height:560px)]:pb-1.5">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 [@media(max-height:560px)]:w-4 [@media(max-height:560px)]:h-4 text-[#dc2626]" />
            <h2 className="font-display text-lg sm:text-2xl [@media(max-height:560px)]:text-sm font-bold tracking-[0.18em] uppercase text-white leading-none">
              MULTIJUGADOR COOP
            </h2>
          </div>

          {room && (
            <div className="hidden [@media(max-height:560px)]:flex items-center gap-2 bg-black/55 border border-white/15 px-2.5 py-1">
              <span className="font-mono-tabular text-[9px] uppercase tracking-[0.18em] text-white/50">Sala</span>
              <span className="font-mono-tabular text-sm font-bold tracking-[0.22em] text-white">{room.code}</span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 text-[10px] font-hud uppercase tracking-[0.12em] text-white/75 hover:text-white cursor-pointer"
              >
                {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            aria-label="Cerrar multijugador"
            onClick={onClose}
            className="inline-flex items-center gap-1 bg-transparent border-0 p-1 text-white/70 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5 [@media(max-height:560px)]:w-4 [@media(max-height:560px)]:h-4" />
          </button>
        </div>

        {/* Status / Error banner */}
        {connecting && (
          <div className="font-mono-tabular text-xs text-amber-300/90 uppercase tracking-[0.14em]">
            Conectando al servidor multijugador...
          </div>
        )}
        {error && !/mínimo 2 jugadores/i.test(error) && (
          <div className="border border-[#dc2626]/50 bg-[#dc2626]/12 px-3 py-2 text-xs font-hud text-red-200">
            {error}
          </div>
        )}

        {!room ? (
          /* CREATE OR JOIN VIEW */
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 [@media(max-height:520px)]:grid-cols-2 [@media(max-height:520px)]:gap-4">
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/55">
                  Tu nombre
                </span>
                <input
                  type="text"
                  maxLength={16}
                  value={playerName}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  placeholder="Superviviente"
                  className="bg-black/60 border border-white/20 focus:border-[#dc2626] outline-none px-3 py-2 text-sm font-hud tracking-wider text-white"
                />
              </label>

              <button
                type="button"
                disabled={connecting}
                onClick={() => onCreateRoom(defaultMapId, defaultDifficulty)}
                className="mt-1 py-2.5 px-4 bg-[#991b1b] hover:bg-[#dc2626] disabled:opacity-50 text-white font-display text-sm font-bold tracking-[0.2em] uppercase cursor-pointer transition-colors"
              >
                Crear Sala Nueva
              </button>

              <p className="text-[11px] font-hud text-white/55 leading-snug">
                El anfitrión controla el mapa, la dificultad y sincroniza la partida con los demás jugadores.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:border-l sm:border-white/12 sm:pl-5">
              <label className="flex flex-col gap-1">
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/55">
                  Código de sala
                </span>
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="EJ: A7K9"
                  className="bg-black/60 border border-white/20 focus:border-[#dc2626] outline-none px-3 py-2 text-base font-mono-tabular tracking-[0.28em] uppercase text-white"
                />
              </label>

              <button
                type="button"
                disabled={connecting || joinCode.trim().length < 4}
                onClick={() => onJoinRoom(joinCode)}
                className="mt-1 py-2.5 px-4 bg-[#991b1b] hover:bg-[#dc2626] disabled:opacity-40 text-white font-display text-sm font-bold tracking-[0.2em] uppercase cursor-pointer transition-colors"
              >
                Unirse a Sala
              </button>

              <div className="flex items-center gap-2 text-[11px] font-mono-tabular text-white/45">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    connected ? 'bg-emerald-400' : 'bg-zinc-500'
                  }`}
                />
                <span>{connected ? 'Servidor conectado' : 'Listo para conectar (/ws)'}</span>
              </div>
            </div>
          </div>
        ) : (
          /* ACTIVE ROOM LOBBY VIEW */
          <div className="flex flex-col gap-4 [@media(max-height:560px)]:gap-2">
            {/* Room Code Strip (shown on desktop/tall viewports; merged into top header on compact landscape) */}
            <div className="flex [@media(max-height:560px)]:hidden flex-wrap items-center justify-between gap-3 bg-black/50 border border-white/12 px-3.5 py-2.5">
              <div className="flex items-center gap-3">
                <span className="font-mono-tabular text-[10px] uppercase tracking-[0.22em] text-white/50">
                  Sala
                </span>
                <span className="font-mono-tabular text-xl sm:text-2xl font-bold tracking-[0.28em] text-white">
                  {room.code}
                </span>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 text-[11px] font-hud uppercase tracking-[0.14em] text-white/75 hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>

            {/* Players Grid (1..4) — Creative Survivor Silhouettes (Grey empty -> Red joined / Amber Host) */}
            <div className="grid grid-cols-4 gap-2 sm:gap-3">
              {Array.from({ length: room.maxPlayers }).map((_, idx) => {
                const pl = room.players[idx];
                const isSelf = pl?.id === room.youId;
                const isHostSlot = Boolean(pl?.isHost);
                const figureFill = !pl
                  ? '#3f3f46'
                  : isHostSlot
                    ? '#f59e0b'
                    : pl.ready
                      ? '#ef4444'
                      : '#dc2626';
                const cardRing = !pl
                  ? 'border-dashed border-white/12 bg-black/25'
                  : isHostSlot
                    ? 'border-amber-400/70 bg-amber-500/10 shadow-[0_0_22px_rgba(245,158,11,0.16)]'
                    : isSelf
                      ? 'border-[#dc2626]/80 bg-[#dc2626]/12 shadow-[0_0_22px_rgba(220,38,38,0.18)]'
                      : 'border-[#dc2626]/45 bg-[#dc2626]/8';

                return (
                  <div
                    key={pl ? pl.id : `empty-${idx}`}
                    className={`relative border px-2 py-2.5 sm:py-3 [@media(max-height:560px)]:py-1.5 flex flex-col items-center justify-between gap-1.5 [@media(max-height:560px)]:gap-0.5 transition-all ${cardRing}`}
                  >
                    {isHostSlot && (
                      <Crown
                        aria-label="Anfitrión"
                        className="absolute top-1.5 right-1.5 w-3.5 h-3.5 text-amber-400"
                      />
                    )}

                    {/* Individual Survivor Silhouette Icon */}
                    <div className="relative flex items-center justify-center w-11 h-12 sm:w-12 sm:h-14 [@media(max-height:560px)]:w-8 [@media(max-height:560px)]:h-9">
                      <svg
                        viewBox="0 0 48 56"
                        className={`w-full h-full transition-all duration-300 ${
                          pl
                            ? isHostSlot
                              ? 'drop-shadow-[0_0_10px_rgba(245,158,11,0.55)]'
                              : 'drop-shadow-[0_0_10px_rgba(220,38,38,0.55)]'
                            : 'opacity-45'
                        }`}
                        aria-hidden="true"
                      >
                        <circle cx="24" cy="15" r="9" fill={figureFill} />
                        <path
                          d="M8 50 C8 34 15 27 24 27 C33 27 40 34 40 50 Z"
                          fill={figureFill}
                        />
                        {!pl && (
                          <path
                            d="M17 48 L31 48"
                            stroke="#18181b"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        )}
                      </svg>
                    </div>

                    {/* Survivor Name Below Icon */}
                    <div className="w-full text-center flex flex-col items-center gap-0.5">
                      <span
                        className={`font-hud text-xs sm:text-sm font-bold truncate max-w-full ${
                          !pl
                            ? 'text-zinc-500 uppercase tracking-[0.1em] text-[10px]'
                            : isHostSlot
                              ? 'text-amber-200'
                              : 'text-white'
                        }`}
                      >
                        {pl ? pl.name : `Vacío ${idx + 1}`}
                      </span>
                      {(!pl || !isHostSlot) && (
                        <span
                          className={`font-mono-tabular text-[9px] uppercase tracking-[0.14em] ${
                            !pl
                              ? 'text-zinc-600'
                              : pl.ready
                                ? 'text-emerald-400 font-semibold'
                                : 'text-red-300/80'
                          }`}
                        >
                          {!pl ? 'Esperando' : pl.ready ? 'Listo ✓' : 'En sala'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Map & Difficulty Selector: Strictly Aligned 1x1 Single Column on desktop, compact inline on mobile landscape */}
            <div className="grid grid-cols-2 gap-6 [@media(max-height:560px)]:gap-4 border-t border-white/12 pt-3 [@media(max-height:560px)]:pt-1.5">
              <div className="flex flex-col items-start gap-1.5 [@media(max-height:560px)]:gap-1">
                <span className="font-mono-tabular text-[10px] [@media(max-height:560px)]:text-[9px] uppercase tracking-[0.2em] text-white/50">
                  Mapa {isHost ? '(Anfitrión)' : ''}
                </span>
                <div className="flex flex-col [@media(max-height:560px)]:flex-row [@media(max-height:560px)]:flex-wrap items-start gap-1.5 [@media(max-height:560px)]:gap-x-3 [@media(max-height:560px)]:gap-y-0.5">
                  {MAPS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings(m.id, room.difficulty)}
                      className={`font-display text-xs sm:text-sm [@media(max-height:560px)]:text-[11px] font-bold uppercase tracking-[0.14em] pb-0.5 border-b-2 whitespace-nowrap transition-colors ${
                        room.mapId === m.id
                          ? 'border-[#dc2626] text-white'
                          : 'border-transparent text-white/45'
                      } ${isHost ? 'cursor-pointer hover:text-white' : 'cursor-default'}`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col items-start gap-1.5 [@media(max-height:560px)]:gap-1">
                <span className="font-mono-tabular text-[10px] [@media(max-height:560px)]:text-[9px] uppercase tracking-[0.2em] text-white/50">
                  Dificultad Base
                </span>
                <div className="flex flex-col [@media(max-height:560px)]:flex-row [@media(max-height:560px)]:flex-wrap items-start gap-1.5 [@media(max-height:560px)]:gap-x-3 [@media(max-height:560px)]:gap-y-0.5">
                  {DIFFS.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings(room.mapId, d.id)}
                      className={`font-hud text-xs sm:text-sm [@media(max-height:560px)]:text-[11px] font-semibold uppercase tracking-[0.14em] pb-0.5 border-b-2 whitespace-nowrap transition-colors ${
                        room.difficulty === d.id
                          ? 'border-[#dc2626] text-white'
                          : 'border-transparent text-white/45'
                      } ${isHost ? 'cursor-pointer hover:text-white' : 'cursor-default'}`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {(minPlayersNotice || (error && /mínimo 2 jugadores/i.test(error))) && (
              <p
                data-testid="min-players-notice"
                className="bg-transparent border-0 text-xs sm:text-sm font-hud font-semibold tracking-[0.1em] text-white hud-text-shadow text-center m-0"
              >
                {minPlayersNotice ?? error}
              </p>
            )}

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/12 pt-3 [@media(max-height:560px)]:pt-1.5">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="font-hud text-xs uppercase tracking-[0.18em] text-white/60 hover:text-white cursor-pointer"
              >
                Salir de la Sala
              </button>

              {isHost ? (
                <button
                  type="button"
                  onClick={handleAttemptStart}
                  className="px-5 py-2 [@media(max-height:560px)]:px-4 [@media(max-height:560px)]:py-1.5 bg-[#991b1b] hover:bg-[#dc2626] text-white font-display text-sm [@media(max-height:560px)]:text-xs font-bold uppercase tracking-[0.2em] cursor-pointer transition-colors"
                >
                  Iniciar Partida ({room.players.length}/4)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onToggleReady(!selfPlayer?.ready)}
                  className={`px-5 py-2 [@media(max-height:560px)]:px-4 [@media(max-height:560px)]:py-1.5 border font-display text-sm [@media(max-height:560px)]:text-xs font-bold uppercase tracking-[0.2em] cursor-pointer transition-colors ${
                    selfPlayer?.ready
                      ? 'border-emerald-400 text-emerald-300 bg-emerald-500/15'
                      : 'border-white/35 text-white hover:bg-white/10'
                  }`}
                >
                  {selfPlayer?.ready ? 'Listo ✓' : 'Marcar Listo'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
