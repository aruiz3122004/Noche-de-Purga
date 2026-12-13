import { CyclePhase } from './types';
import { clamp, lerp } from './physics';

/**
 * Full day/night cycle duration in real seconds (180s = 3 minutes per full Purge cycle).
 * Starts at 19:00 (Dusk / Siren), deepens into Midnight Purge, Crimson Pre-Dawn,
 * and pale Dawn before escalating into Night 2+.
 */
export const CYCLE_DURATION_SECONDS = 180;

export interface CycleState {
  dayNumber: number;
  cycleProgress: number; // 0..1 within current cycle
  hourFloat: number; // 0..24
  clockText: string; // HH:MM
  phase: CyclePhase;
  phaseLabel: string;
  darknessAlpha: number; // 0.38 (dawn) .. 0.92 (deep night)
  ambientTint: [number, number, number]; // RGB overlay tint
  killerSpeedMult: number;
  killerVisionMult: number;
  fogDensity: number;
  escapeWindowOpen: boolean;
}

export function computeCycleState(survivedSeconds: number): CycleState {
  const safeSec = Math.max(0, survivedSeconds);
  const dayNumber = Math.floor(safeSec / CYCLE_DURATION_SECONDS) + 1;
  const cycleProgress = (safeSec % CYCLE_DURATION_SECONDS) / CYCLE_DURATION_SECONDS;

  // Map cycleProgress 0..1 -> 19:00 to 07:00 (12 in-game Purge hours)
  const purgeHoursElapsed = cycleProgress * 12;
  const hourFloat = (19 + purgeHoursElapsed) % 24;

  const hh = Math.floor(hourFloat);
  const mm = Math.floor((hourFloat - hh) * 60);
  const clockText = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

  // Escalation across multiple survived nights
  const nightEscalation = Math.min(0.45, (dayNumber - 1) * 0.14);

  let phase: CyclePhase;
  let phaseLabel: string;
  let darknessAlpha: number;
  let ambientTint: [number, number, number];
  let killerSpeedMult: number;
  let killerVisionMult: number;
  let fogDensity: number;

  if (cycleProgress < 0.15) {
    // 19:00 - 20:48: Atardecer / Sirena de Purga
    const t = cycleProgress / 0.15;
    phase = 'atardecer';
    phaseLabel = 'Atardecer · Sirena';
    darknessAlpha = lerp(0.56, 0.84, t);
    ambientTint = [
      Math.round(lerp(36, 10, t)),
      Math.round(lerp(14, 10, t)),
      Math.round(lerp(12, 16, t)),
    ];
    killerSpeedMult = lerp(0.86, 1.0, t) + nightEscalation;
    killerVisionMult = lerp(0.95, 1.02, t);
    fogDensity = lerp(0.12, 0.22, t);
  } else if (cycleProgress < 0.65) {
    // 20:48 - 02:48: Noche Profunda de Purga
    const t = (cycleProgress - 0.15) / 0.5;
    phase = 'noche';
    phaseLabel = 'Noche de Purga';
    darknessAlpha = lerp(0.84, 0.93, Math.sin(t * Math.PI));
    ambientTint = [8, 10, 18];
    killerSpeedMult = 1.04 + t * 0.08 + nightEscalation;
    killerVisionMult = 1.05;
    fogDensity = 0.25;
  } else if (cycleProgress < 0.85) {
    // 02:48 - 05:12: Madrugada / Cacería Roja
    const t = (cycleProgress - 0.65) / 0.2;
    phase = 'madrugada';
    phaseLabel = 'Madrugada · Cacería';
    darknessAlpha = lerp(0.88, 0.72, t);
    ambientTint = [
      Math.round(lerp(22, 34, Math.sin(t * Math.PI))),
      9,
      12,
    ];
    killerSpeedMult = 1.15 + nightEscalation;
    killerVisionMult = 1.12;
    fogDensity = 0.38;
  } else {
    // 05:12 - 07:00: Amanecer Frío
    const t = (cycleProgress - 0.85) / 0.15;
    phase = 'amanecer';
    phaseLabel = 'Amanecer';
    darknessAlpha = lerp(0.72, 0.42, t);
    ambientTint = [
      Math.round(lerp(18, 28, t)),
      Math.round(lerp(22, 34, t)),
      Math.round(lerp(32, 46, t)),
    ];
    killerSpeedMult = 0.96 + nightEscalation;
    killerVisionMult = 1.18; // brighter visibility in dawn
    fogDensity = lerp(0.32, 0.14, t);
  }

  // Dynamic escape routes unlock starting at 01:00 (cycleProgress >= 0.50) or on Night 2+
  const escapeWindowOpen = dayNumber >= 2 || cycleProgress >= 0.45;

  return {
    dayNumber,
    cycleProgress,
    hourFloat,
    clockText,
    phase,
    phaseLabel,
    darknessAlpha: clamp(darknessAlpha, 0.35, 0.94),
    ambientTint,
    killerSpeedMult,
    killerVisionMult,
    fogDensity,
    escapeWindowOpen,
  };
}
