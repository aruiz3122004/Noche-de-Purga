import React, { useEffect, useMemo, useState } from 'react';
import { ActivePuzzleView } from '../game/types';
import {
  WireColor,
  adjustFrequencyDial,
  createCircuitsPuzzle,
  createFrequencyPuzzle,
  createKeypadPuzzle,
  createSequencePuzzle,
  createWiresPuzzle,
  evaluateKeypadGuess,
  getFrequencyCloseness,
  isCircuitsSolved,
  stepSequenceInput,
  toggleCircuitNode,
  tryConnectWire,
} from '../game/puzzles';

interface PuzzleModalProps {
  puzzle: ActivePuzzleView | null;
  securityCode: string;
  onSolve: (nodeId: string) => void;
  onMistake: (nodeId: string) => void;
  onClose: () => void;
}

const WIRE_META: Record<WireColor, { label: string; bg: string; border: string; text: string }> = {
  red: { label: 'R', bg: 'bg-[#dc2626]', border: 'border-[#f87171]', text: 'text-[#fecaca]' },
  cyan: { label: 'C', bg: 'bg-[#0891b2]', border: 'border-[#22d3ee]', text: 'text-[#cffafe]' },
  amber: { label: 'A', bg: 'bg-[#d97706]', border: 'border-[#fbbf24]', text: 'text-[#fef3c7]' },
  green: { label: 'V', bg: 'bg-[#16a34a]', border: 'border-[#4ade80]', text: 'text-[#dcfce7]' },
};

const SEQ_PADS = [
  { label: 'ROJO', idle: 'bg-[#450a0a] border-[#dc2626]/65 text-[#fca5a5]', lit: 'bg-[#ef4444] border-white text-white scale-[1.04] shadow-[0_0_24px_rgba(239,68,68,0.85)]' },
  { label: 'AZUL', idle: 'bg-[#082f49] border-[#0284c7]/65 text-[#7dd3fc]', lit: 'bg-[#38bdf8] border-white text-[#04111d] scale-[1.04] shadow-[0_0_24px_rgba(56,189,248,0.85)]' },
  { label: 'ÁMBAR', idle: 'bg-[#451a03] border-[#d97706]/65 text-[#fcd34d]', lit: 'bg-[#fbbf24] border-white text-[#1c1002] scale-[1.04] shadow-[0_0_24px_rgba(251,191,36,0.85)]' },
  { label: 'VERDE', idle: 'bg-[#052e16] border-[#16a34a]/65 text-[#86efac]', lit: 'bg-[#4ade80] border-white text-[#041d0e] scale-[1.04] shadow-[0_0_24px_rgba(74,222,128,0.85)]' },
];

export const PuzzleModal: React.FC<PuzzleModalProps> = ({
  puzzle,
  securityCode,
  onSolve,
  onMistake,
  onClose,
}) => {
  const initialCircuits = useMemo(() => {
    let s = 1337;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    return createCircuitsPuzzle(rng);
  }, [puzzle?.nodeId]);

  const initialWires = useMemo(() => {
    let s = 9187;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    return createWiresPuzzle(rng);
  }, [puzzle?.nodeId]);

  const initialSequence = useMemo(() => {
    let s = 54321;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    return createSequencePuzzle(rng);
  }, [puzzle?.nodeId]);

  const initialFrequency = useMemo(() => {
    let s = 7731;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    return createFrequencyPuzzle(rng);
  }, [puzzle?.nodeId]);

  const [circuits, setCircuits] = useState(initialCircuits);
  const [keypad, setKeypad] = useState(() => createKeypadPuzzle(securityCode));
  const [wires, setWires] = useState(initialWires);
  const [sequence, setSequence] = useState(initialSequence);
  const [frequency, setFrequency] = useState(initialFrequency);

  // Playback animation state for Sequence puzzle
  const [litPad, setLitPad] = useState<number | null>(null);
  const [isPlayingSeq, setIsPlayingSeq] = useState<boolean>(puzzle?.kind === 'sequence');
  const [replayNonce, setReplayNonce] = useState(0);

  useEffect(() => {
    if (puzzle?.kind !== 'sequence') return;
    setIsPlayingSeq(true);
    setLitPad(null);
    const timers: number[] = [];
    sequence.target.forEach((padIdx, step) => {
      const startMs = 260 + step * 520;
      timers.push(window.setTimeout(() => setLitPad(padIdx), startMs));
      timers.push(window.setTimeout(() => setLitPad(null), startMs + 340));
    });
    const endMs = 260 + sequence.target.length * 520 + 120;
    timers.push(window.setTimeout(() => setIsPlayingSeq(false), endMs));
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [puzzle?.kind, puzzle?.nodeId, replayNonce, sequence.target]);

  if (!puzzle) return null;

  const handleCircuitClick = (idx: number) => {
    const nextNodes = toggleCircuitNode(circuits.nodes, idx);
    const next = { ...circuits, nodes: nextNodes, moves: circuits.moves + 1 };
    setCircuits(next);
    if (isCircuitsSolved(nextNodes)) {
      onSolve(puzzle.nodeId);
    }
  };

  const handleDigitClick = (digit: string) => {
    if (keypad.input.length >= 3) return;
    const nextInput = keypad.input + digit;
    if (nextInput.length === 3) {
      const res = evaluateKeypadGuess(securityCode, nextInput);
      if (res.solved) {
        setKeypad({ ...keypad, input: nextInput, lastFeedback: res.feedback });
        onSolve(puzzle.nodeId);
      } else {
        setKeypad({
          ...keypad,
          input: '',
          lastFeedback: res.feedback,
          attempts: keypad.attempts + 1,
        });
        onMistake(puzzle.nodeId);
      }
    } else {
      setKeypad({ ...keypad, input: nextInput });
    }
  };

  const handleWireLeft = (color: WireColor) => {
    if (wires.matched.includes(color)) return;
    setWires({ ...wires, selectedLeft: color });
  };

  const handleWireRight = (color: WireColor) => {
    if (!wires.selectedLeft || wires.matched.includes(color)) return;
    const res = tryConnectWire(wires, color);
    setWires(res.next);
    if (res.wrong) {
      onMistake(puzzle.nodeId);
    } else if (res.solved) {
      onSolve(puzzle.nodeId);
    }
  };

  const handleSequencePad = (padIdx: number) => {
    if (isPlayingSeq) return;
    setLitPad(padIdx);
    window.setTimeout(() => setLitPad((cur) => (cur === padIdx ? null : cur)), 170);
    const res = stepSequenceInput(sequence, padIdx);
    setSequence(res.next);
    if (res.wrong) {
      onMistake(puzzle.nodeId);
      setReplayNonce((n) => n + 1);
    } else if (res.solved) {
      onSolve(puzzle.nodeId);
    }
  };

  const handleFrequencyStep = (dialIndex: 0 | 1 | 2, delta: 1 | -1) => {
    const res = adjustFrequencyDial(frequency, dialIndex, delta);
    setFrequency(res.next);
    if (res.solved) {
      onSolve(puzzle.nodeId);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={puzzle.title}
      data-testid="puzzle-modal"
      className="fixed inset-0 z-30 pointer-events-auto bg-[#040609]/80 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-sm bg-[#090b10] border border-white/18 p-5 shadow-[0_24px_64px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between gap-2 pb-3 mb-4 border-b border-white/15">
          <div>
            <div className="text-[10px] font-mono-tabular uppercase tracking-[0.22em] text-white/55">
              Sector {puzzle.sector}
            </div>
            <h3 className="font-display text-lg font-bold tracking-[0.12em] uppercase text-white">
              {puzzle.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-sm font-mono-tabular text-white/60 hover:text-white cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* PUZZLE 1: CIRCUITS */}
        {puzzle.kind === 'circuits' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-[#a9a399]">Enciende los 4 nodos en verde (cada clic invierte sus vecinos).</p>
            <div className="grid grid-cols-4 gap-2">
              {circuits.nodes.map((on, idx) => (
                <button
                  key={idx}
                  type="button"
                  data-circuit-node={idx}
                  onClick={() => handleCircuitClick(idx)}
                  className={`h-16 rounded border-2 font-mono-tabular text-base font-bold cursor-pointer transition-colors ${
                    on
                      ? 'bg-[#14532d] border-[#4ade80] text-[#dcfce7]'
                      : 'bg-[#1f1315] border-[#ef4444]/55 text-[#fca5a5]'
                  }`}
                >
                  {on ? 'ON' : 'OFF'}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* PUZZLE 2: SECURITY KEYPAD */}
        {puzzle.kind === 'keypad' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between bg-[#06080c] border border-white/15 rounded px-3 py-2 font-mono-tabular">
              <span className="text-xl tracking-[0.35em] font-bold text-[#f8fafc]">
                {keypad.input.padEnd(3, '•')}
              </span>
              {puzzle.hintCode ? (
                <span className="text-xs font-bold text-[#4ade80]">NOTA: {puzzle.hintCode}</span>
              ) : (
                <span className="text-[11px] text-[#94a3b8]">3 dígitos</span>
              )}
            </div>

            {keypad.lastFeedback && (
              <div className="flex items-center justify-center gap-2">
                {keypad.lastFeedback.map((fb, i) => (
                  <span
                    key={i}
                    className={`w-6 h-2 rounded ${
                      fb === 'exact'
                        ? 'bg-[#4ade80]'
                        : fb === 'present'
                          ? 'bg-[#fbbf24]'
                          : 'bg-[#334155]'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  data-keypad-digit={d}
                  onClick={() => handleDigitClick(d)}
                  className="py-2.5 font-mono-tabular text-base font-bold bg-[#151a24] hover:bg-[#222938] text-[#f3efe6] border border-white/12 rounded cursor-pointer"
                >
                  {d}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* PUZZLE 3: RADIO WIRES */}
        {puzzle.kind === 'wires' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs text-[#a9a399]">Conecta cada cable izquierdo con su color correspondiente.</p>
            <div className="grid grid-cols-2 gap-6">
              <div className="flex flex-col gap-2">
                {wires.leftOrder.map((c) => {
                  const meta = WIRE_META[c];
                  const done = wires.matched.includes(c);
                  const sel = wires.selectedLeft === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      data-wire-left={c}
                      onClick={() => handleWireLeft(c)}
                      className={`h-10 rounded border-2 font-mono-tabular text-xs font-bold cursor-pointer ${
                        done
                          ? 'opacity-40 bg-[#14532d] border-[#4ade80] text-[#dcfce7]'
                          : sel
                            ? `${meta.bg} border-white text-white scale-[1.03]`
                            : `${meta.bg}/70 ${meta.border} ${meta.text}`
                      }`}
                    >
                      {done ? '✓' : meta.label}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-col gap-2">
                {wires.rightOrder.map((c) => {
                  const meta = WIRE_META[c];
                  const done = wires.matched.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      data-wire-right={c}
                      onClick={() => handleWireRight(c)}
                      className={`h-10 rounded border-2 font-mono-tabular text-xs font-bold cursor-pointer ${
                        done
                          ? 'opacity-40 bg-[#14532d] border-[#4ade80] text-[#dcfce7]'
                          : `${meta.bg}/70 ${meta.border} ${meta.text} hover:brightness-125`
                      }`}
                    >
                      {done ? '✓' : meta.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* PUZZLE 4: SEQUENCE MEMORY (Fusibles / Totem) */}
        {puzzle.kind === 'sequence' && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[#a9a399]">
                {isPlayingSeq
                  ? 'Observa la secuencia de 4 fusibles...'
                  : `Repite el orden (${sequence.input.length}/${sequence.target.length})`}
              </p>
              <button
                type="button"
                disabled={isPlayingSeq}
                onClick={() => setReplayNonce((n) => n + 1)}
                className="px-2 py-1 text-[10px] font-mono-tabular font-bold bg-[#1a1f2a] hover:bg-[#272e3e] disabled:opacity-45 text-[#e2e8f0] border border-white/15 rounded cursor-pointer"
              >
                Repetir
              </button>
            </div>

            {/* Step progress dots */}
            <div className="flex items-center justify-center gap-2">
              {sequence.target.map((_, idx) => (
                <span
                  key={idx}
                  className={`w-7 h-2 rounded ${
                    idx < sequence.input.length ? 'bg-[#4ade80]' : 'bg-[#1e293b]'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {SEQ_PADS.map((pad, idx) => {
                const active = litPad === idx;
                return (
                  <button
                    key={pad.label}
                    type="button"
                    data-sequence-pad={idx}
                    disabled={isPlayingSeq}
                    onClick={() => handleSequencePad(idx)}
                    className={`h-16 rounded border-2 font-mono-tabular text-sm font-bold tracking-wider transition-all cursor-pointer ${
                      active ? pad.lit : pad.idle
                    }`}
                  >
                    {pad.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* PUZZLE 5: FREQUENCY DIAL TUNER */}
        {puzzle.kind === 'frequency' && (
          <div className="flex flex-col gap-3">
            <p className="text-xs font-hud uppercase tracking-[0.1em] text-white/65">
              Ajusta los 3 diales hasta fijar señal exacta.
            </p>
            <div className="grid grid-cols-3 gap-3">
              {([0, 1, 2] as const).map((idx) => {
                const val = frequency.values[idx];
                const closeness = getFrequencyCloseness(val, frequency.targets[idx]);
                const statusClass =
                  closeness === 'exact'
                    ? 'text-white border-b-2 border-[#4ade80]'
                    : closeness === 'warm'
                      ? 'text-white/85 border-b-2 border-white/50'
                      : 'text-white/40 border-b-2 border-transparent';
                const statusText =
                  closeness === 'exact' ? 'EXACTO' : closeness === 'warm' ? 'CERCA' : 'LEJOS';
                return (
                  <div
                    key={idx}
                    className="flex flex-col items-center gap-1.5 bg-[#0d1016] border border-white/12 p-2.5"
                  >
                    <span className="text-[10px] font-mono-tabular text-white/55">F{idx + 1}</span>
                    <button
                      type="button"
                      data-freq-inc={idx}
                      onClick={() => handleFrequencyStep(idx, 1)}
                      className="w-full py-1 bg-[#161a24] hover:bg-[#222836] text-white border border-white/12 font-mono-tabular font-bold text-sm cursor-pointer"
                    >
                      +
                    </button>
                    <span className="font-mono-tabular text-2xl font-bold text-white leading-none py-1">
                      {val}
                    </span>
                    <button
                      type="button"
                      data-freq-dec={idx}
                      onClick={() => handleFrequencyStep(idx, -1)}
                      className="w-full py-1 bg-[#161a24] hover:bg-[#222836] text-white border border-white/12 font-mono-tabular font-bold text-sm cursor-pointer"
                    >
                      −
                    </button>
                    <span
                      className={`w-full text-center text-[10px] font-mono-tabular font-bold py-0.5 ${statusClass}`}
                    >
                      {statusText}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

