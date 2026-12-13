import { PuzzleKind } from './types';

export type WireColor = 'red' | 'cyan' | 'amber' | 'green';

export interface CircuitsPuzzleState {
  kind: 'circuits';
  nodes: [boolean, boolean, boolean, boolean];
  moves: number;
}

export interface KeypadPuzzleState {
  kind: 'keypad';
  secret: string; // 3 digits e.g. "472"
  input: string;
  lastFeedback: ('exact' | 'present' | 'miss')[] | null;
  attempts: number;
}

export interface WiresPuzzleState {
  kind: 'wires';
  leftOrder: WireColor[];
  rightOrder: WireColor[];
  selectedLeft: WireColor | null;
  matched: WireColor[];
  mistakes: number;
}

export interface SequencePuzzleState {
  kind: 'sequence';
  target: number[]; // 4 pad indices in 0..3
  input: number[];
  mistakes: number;
}

export interface FrequencyPuzzleState {
  kind: 'frequency';
  targets: [number, number, number]; // values in 1..9
  values: [number, number, number];
  moves: number;
}

export type ActivePuzzleState =
  | CircuitsPuzzleState
  | KeypadPuzzleState
  | WiresPuzzleState
  | SequencePuzzleState
  | FrequencyPuzzleState;

export function createCircuitsPuzzle(rng: () => number): CircuitsPuzzleState {
  // Start from solved state and apply 2-3 valid reverse toggles so it's ALWAYS solvable!
  let nodes: [boolean, boolean, boolean, boolean] = [true, true, true, true];
  const flips = 2 + Math.floor(rng() * 2);
  let lastIdx = -1;
  for (let i = 0; i < flips; i++) {
    let idx = Math.floor(rng() * 4);
    if (idx === lastIdx) idx = (idx + 1) % 4;
    lastIdx = idx;
    nodes = toggleCircuitNode(nodes, idx);
  }
  // Safety guarantee: never start already solved
  if (isCircuitsSolved(nodes)) {
    nodes = toggleCircuitNode(nodes, 1);
  }
  return { kind: 'circuits', nodes, moves: 0 };
}

export function toggleCircuitNode(
  nodes: [boolean, boolean, boolean, boolean],
  index: number
): [boolean, boolean, boolean, boolean] {
  const next: [boolean, boolean, boolean, boolean] = [...nodes];
  if (index < 0 || index > 3) return next;
  next[index] = !next[index];
  if (index > 0) next[index - 1] = !next[index - 1];
  if (index < 3) next[index + 1] = !next[index + 1];
  return next;
}

export function isCircuitsSolved(nodes: [boolean, boolean, boolean, boolean]): boolean {
  return nodes[0] && nodes[1] && nodes[2] && nodes[3];
}

export function generateSecurityCode(rng: () => number): string {
  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  for (let i = digits.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = digits[i];
    digits[i] = digits[j];
    digits[j] = t;
  }
  return digits.slice(0, 3).join('');
}

export function createKeypadPuzzle(secret: string): KeypadPuzzleState {
  return {
    kind: 'keypad',
    secret,
    input: '',
    lastFeedback: null,
    attempts: 0,
  };
}

export function evaluateKeypadGuess(
  secret: string,
  guess: string
): { solved: boolean; feedback: ('exact' | 'present' | 'miss')[] } {
  const feedback: ('exact' | 'present' | 'miss')[] = [];
  for (let i = 0; i < 3; i++) {
    const ch = guess[i] ?? '';
    if (ch === secret[i]) {
      feedback.push('exact');
    } else if (secret.includes(ch)) {
      feedback.push('present');
    } else {
      feedback.push('miss');
    }
  }
  return {
    solved: guess === secret,
    feedback,
  };
}

export function createWiresPuzzle(rng: () => number): WiresPuzzleState {
  const leftOrder: WireColor[] = ['red', 'cyan', 'amber', 'green'];
  const rightOrder: WireColor[] = ['red', 'cyan', 'amber', 'green'];
  for (let i = rightOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = rightOrder[i];
    rightOrder[i] = rightOrder[j];
    rightOrder[j] = t;
  }
  // Ensure at least two wires cross visually
  if (rightOrder[0] === leftOrder[0] && rightOrder[1] === leftOrder[1]) {
    const t = rightOrder[0];
    rightOrder[0] = rightOrder[2];
    rightOrder[2] = t;
  }
  return {
    kind: 'wires',
    leftOrder,
    rightOrder,
    selectedLeft: null,
    matched: [],
    mistakes: 0,
  };
}

export function tryConnectWire(
  state: WiresPuzzleState,
  rightColor: WireColor
): { next: WiresPuzzleState; matchedNow: boolean; wrong: boolean; solved: boolean } {
  if (!state.selectedLeft) {
    return { next: state, matchedNow: false, wrong: false, solved: state.matched.length === 4 };
  }
  if (state.selectedLeft === rightColor) {
    const matched = state.matched.includes(rightColor)
      ? state.matched
      : [...state.matched, rightColor];
    const next: WiresPuzzleState = {
      ...state,
      selectedLeft: null,
      matched,
    };
    return { next, matchedNow: true, wrong: false, solved: matched.length === 4 };
  }
  return {
    next: {
      ...state,
      selectedLeft: null,
      mistakes: state.mistakes + 1,
    },
    matchedNow: false,
    wrong: true,
    solved: false,
  };
}

export function createSequencePuzzle(rng: () => number): SequencePuzzleState {
  const target: number[] = [];
  for (let i = 0; i < 4; i++) {
    let idx = Math.floor(rng() * 4);
    if (i > 0 && idx === target[i - 1]) {
      idx = (idx + 1 + Math.floor(rng() * 3)) % 4;
    }
    target.push(idx);
  }
  return {
    kind: 'sequence',
    target,
    input: [],
    mistakes: 0,
  };
}

export function stepSequenceInput(
  state: SequencePuzzleState,
  padIndex: number
): { next: SequencePuzzleState; wrong: boolean; solved: boolean } {
  const step = state.input.length;
  if (padIndex === state.target[step]) {
    const nextInput = [...state.input, padIndex];
    const solved = nextInput.length >= state.target.length;
    return {
      next: { ...state, input: nextInput },
      wrong: false,
      solved,
    };
  }
  return {
    next: {
      ...state,
      input: [],
      mistakes: state.mistakes + 1,
    },
    wrong: true,
    solved: false,
  };
}

export function createFrequencyPuzzle(rng: () => number): FrequencyPuzzleState {
  const targets: [number, number, number] = [
    1 + Math.floor(rng() * 9),
    1 + Math.floor(rng() * 9),
    1 + Math.floor(rng() * 9),
  ];
  const values: [number, number, number] = [
    ((targets[0] + 2) % 9) + 1,
    ((targets[1] + 5) % 9) + 1,
    ((targets[2] + 3) % 9) + 1,
  ];
  return {
    kind: 'frequency',
    targets,
    values,
    moves: 0,
  };
}

export function adjustFrequencyDial(
  state: FrequencyPuzzleState,
  dialIndex: 0 | 1 | 2,
  delta: 1 | -1
): { next: FrequencyPuzzleState; solved: boolean } {
  const values: [number, number, number] = [...state.values];
  let v = values[dialIndex] + delta;
  if (v > 9) v = 1;
  if (v < 1) v = 9;
  values[dialIndex] = v;
  const next: FrequencyPuzzleState = {
    ...state,
    values,
    moves: state.moves + 1,
  };
  return {
    next,
    solved: isFrequencySolved(next),
  };
}

export function isFrequencySolved(state: FrequencyPuzzleState): boolean {
  return (
    state.values[0] === state.targets[0] &&
    state.values[1] === state.targets[1] &&
    state.values[2] === state.targets[2]
  );
}

export function getFrequencyCloseness(current: number, target: number): 'exact' | 'warm' | 'cold' {
  const diff = Math.abs(current - target);
  if (diff === 0) return 'exact';
  if (diff <= 2) return 'warm';
  return 'cold';
}

export function getPuzzleLabel(kind: PuzzleKind): string {
  switch (kind) {
    case 'circuits':
      return 'Panel de Circuitos';
    case 'keypad':
      return 'Teclado de Armería';
    case 'wires':
      return 'Empalme de Radio';
    case 'sequence':
      return 'Secuencia de Fusibles';
    case 'frequency':
      return 'Sintonizador de Frecuencia';
  }
}
