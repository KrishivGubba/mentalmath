import type { Rat } from './rat';

export type Rng = () => number;

export type TypeId =
  | 'intAddSub'
  | 'intMul'
  | 'intDiv'
  | 'decimal'
  | 'fraction'
  | 'fracConv'
  | 'percent'
  | 'timesTable'
  | 'squares';

export type BinOp = 'add' | 'sub' | 'mul' | 'div';
export type OpId = BinOp | 'toDec' | 'toFrac' | 'pctOf' | 'pctChange' | 'whatPct' | 'square';

/** How the answer is written: plain number, fraction in lowest terms, or a percentage. */
export type Form = 'dec' | 'frac' | 'pct';

export interface Operands {
  a: Rat;
  b: Rat;
  c: Rat; // a op b
  op: BinOp;
  form: 'dec' | 'frac';
}

export interface Problem {
  /** Plain text without thousands separators, e.g. "5203 − 478" or "66 × ? = 138.6". */
  text: string;
  type: TypeId;
  op: OpId;
  /** Narrow skill key used by stats and the weak-spots drill, e.g. "intAddSub|sub|4|3". */
  bucket: string;
  answer: Rat;
  answerText: string;
  form: Form;
  /** Other values accepted as correct (truncated form of a rounded repeating decimal). */
  accept?: Rat[];
  /** True when the answer is a repeating decimal rounded to 3 places. */
  approx?: boolean;
  /** Exact value behind an approximated answer. */
  exact?: Rat;
  missing: null | 'a' | 'b';
  operands?: Operands;
}

export type Range = [number, number];

export type GenSpec =
  | { kind: 'intAddSub'; a: Range; b: Range; add: boolean; sub: boolean; allowNegative: boolean }
  | {
      kind: 'intMul';
      a: Range;
      b: Range;
      base: boolean;
      squares: boolean;
      x11: boolean;
      near100: boolean;
      x5: boolean;
      allowTens: boolean;
    }
  | { kind: 'intDiv'; divisor: Range; quotient: Range; places: 0 | 1 | 2 }
  | { kind: 'decimal'; ops: BinOp[]; places: 1 | 2 | 3; maxWhole: number }
  | { kind: 'fraction'; ops: BinOp[]; denoms: number[] }
  | { kind: 'fracConv'; toDec: boolean; toFrac: boolean; only?: [number, number] }
  | { kind: 'percent'; of: boolean; change: boolean; whatPct: boolean }
  | { kind: 'timesTable'; a: Range; b: Range; allowTens: boolean }
  | { kind: 'squares'; min: number; max: number; allowTens: boolean }
  | {
      kind: 'zeta';
      add: boolean;
      sub: boolean;
      mul: boolean;
      div: boolean;
      addA: Range;
      addB: Range;
      mulA: Range;
      mulB: Range;
    };

export interface MixEntry {
  spec: GenSpec;
  weight: number;
  /** Overrides the drill-level missing-operand rate for this entry. */
  missing?: number;
}

export type Mode = 'zetamac' | 'optiver' | 'custom' | 'learn' | 'weak' | 'mistakes';

export interface DrillConfig {
  mode: Mode;
  presetId: string;
  presetName: string;
  mix: MixEntry[];
  /** Probability 0..1 that an eligible problem is shown with a missing operand. */
  missingRate: number;
  input: 'typed' | 'mcq';
  /** Typed mode: advance the moment the typed value is correct; Enter is ignored. */
  autoSubmit: boolean;
  timeLimit: number | null; // seconds
  questionCount: number | null;
  penalty: 0 | -1 | -2;
  allowSkip: boolean;
  /** Show right/wrong for the previous question while running. */
  feedback: boolean;
  /** Fixed problem list (mistake re-drill). */
  fixed?: Problem[];
}

export interface ProblemRecord {
  p: string; // problem text
  t: TypeId;
  o: OpId;
  b: string; // bucket
  a: string; // correct answer text
  f: Form;
  u: string; // user's answer ('' when skipped)
  c: 0 | 1; // correct
  s?: 1; // skipped
  m?: 1; // missing-operand form
  ms: number; // time taken
}

export interface SessionRecord {
  id: string;
  date: string; // ISO
  mode: Mode;
  presetId: string;
  presetName: string;
  settings: {
    input: 'typed' | 'mcq';
    autoSubmit: boolean;
    timeLimit: number | null;
    questionCount: number | null;
    penalty: number;
    allowSkip: boolean;
    missingRate: number;
    mix: MixEntry[];
  };
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  attempted: number;
  accuracy: number; // 0..1 over attempted
  durationSec: number;
  problems: ProblemRecord[];
}

export interface Preset {
  id: string;
  name: string;
  builtin: boolean;
  config: DrillConfig;
}

export interface Settings {
  theme: 'dark' | 'light';
  separators: boolean;
  requireLowestTerms: boolean;
}
