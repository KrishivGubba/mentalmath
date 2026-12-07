import type { BinOp, DrillConfig, GenSpec, MixEntry, Preset, Range } from './types';

const ALL: BinOp[] = ['add', 'sub', 'mul', 'div'];
const D2_12 = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

// ---------- spec helpers ----------

export const addSub = (a: Range, b: Range, add = true, sub = true): GenSpec => ({
  kind: 'intAddSub',
  a,
  b,
  add,
  sub,
  allowNegative: false,
});
export const intMul = (a: Range, b: Range): GenSpec => ({
  kind: 'intMul',
  a,
  b,
  base: true,
  squares: false,
  x11: false,
  near100: false,
  x5: false,
  allowTens: false,
});
export const intDiv = (divisor: Range, quotient: Range, places: 0 | 1 | 2 = 0): GenSpec => ({
  kind: 'intDiv',
  divisor,
  quotient,
  places,
});
export const decimal = (ops: BinOp[], places: 1 | 2 | 3 = 2, maxWhole = 100): GenSpec => ({
  kind: 'decimal',
  ops,
  places,
  maxWhole,
});
export const fraction = (ops: BinOp[] = ALL, denoms = D2_12): GenSpec => ({ kind: 'fraction', ops, denoms });
export const fracConv = (toDec = true, toFrac = true): GenSpec => ({ kind: 'fracConv', toDec, toFrac });
export const percent = (): GenSpec => ({ kind: 'percent', of: true, change: true, whatPct: true });
export const timesTable = (): GenSpec => ({ kind: 'timesTable', a: [2, 12], b: [2, 12], allowTens: false });
export const squares = (): GenSpec => ({ kind: 'squares', min: 2, max: 30, allowTens: false });

/** Default spec for each kind, used when adding a row in the custom drill editor. */
export const DEFAULT_SPECS: Record<Exclude<GenSpec['kind'], 'zeta'>, () => GenSpec> = {
  intAddSub: () => addSub([3, 4], [2, 3]),
  intMul: () => intMul([2, 2], [1, 1]),
  intDiv: () => intDiv([1, 1], [2, 2]),
  decimal: () => decimal(['add', 'sub']),
  fraction: () => fraction(),
  fracConv: () => fracConv(),
  percent: () => percent(),
  timesTable: () => timesTable(),
  squares: () => squares(),
};

export const KIND_LABEL: Record<GenSpec['kind'], string> = {
  intAddSub: 'Integer add / subtract',
  intMul: 'Integer multiply',
  intDiv: 'Integer divide',
  decimal: 'Decimals',
  fraction: 'Fraction arithmetic',
  fracConv: 'Fraction ↔ decimal',
  percent: 'Percentages',
  timesTable: 'Times tables',
  squares: 'Squares',
  zeta: 'Zetamac',
};

// ---------- Zetamac ----------

export const ZETA_DURATIONS = [30, 60, 120, 180, 300];

type ZetaSpec = Extract<GenSpec, { kind: 'zeta' }>;

const zeta = (over: Partial<ZetaSpec>): ZetaSpec => ({
  kind: 'zeta',
  add: false,
  sub: false,
  mul: false,
  div: false,
  addA: [2, 100],
  addB: [2, 100],
  mulA: [2, 12],
  mulB: [2, 100],
  ...over,
});

export function zetaConfig(id: string, name: string, spec: ZetaSpec, timeLimit = 120): DrillConfig {
  return {
    mode: 'zetamac',
    presetId: id,
    presetName: name,
    mix: [{ spec, weight: 1 }],
    missingRate: 0,
    input: 'typed',
    autoSubmit: true,
    timeLimit,
    questionCount: null,
    penalty: 0,
    allowSkip: false,
    feedback: false,
  };
}

const zp = (id: string, name: string, over: Partial<ZetaSpec>): Preset => ({
  id,
  name,
  builtin: true,
  config: zetaConfig(id, name, zeta(over)),
});

export const ZETA_PRESETS: Preset[] = [
  zp('zeta-default', 'Default', { add: true, sub: true, mul: true, div: true }),
  zp('zeta-stage1', 'Stage 1: add (10-99)', { add: true, addA: [10, 99], addB: [10, 99] }),
  zp('zeta-stage1.5', 'Stage 1.5: subtract (10-99)', { sub: true, addA: [10, 99], addB: [10, 99] }),
  zp('zeta-stage2', 'Stage 2: add + subtract (10-99)', { add: true, sub: true, addA: [10, 99], addB: [10, 99] }),
  zp('zeta-stage3', 'Stage 3: (100-999) ± (10-99)', { add: true, sub: true, addA: [100, 999], addB: [10, 99] }),
  zp('zeta-stage4', 'Stage 4: (100-999) ± (100-999)', { add: true, sub: true, addA: [100, 999], addB: [100, 999] }),
  zp('zeta-m1', 'M1: (2-9) × (10-99)', { mul: true, mulA: [2, 9], mulB: [10, 99] }),
  zp('zeta-m2', 'M2: (2-12) × (10-99)', { mul: true, mulA: [2, 12], mulB: [10, 99] }),
  zp('zeta-m3', 'M3: (10-99) × (10-99)', { mul: true, mulA: [10, 99], mulB: [10, 99] }),
];

// ---------- Optiver / Flow Traders ----------

const TEST_MIX: MixEntry[] = [
  { spec: addSub([2, 4], [2, 4]), weight: 3 },
  { spec: intMul([2, 2], [1, 2]), weight: 2 },
  { spec: intDiv([1, 1], [2, 2]), weight: 2 },
  { spec: decimal(['add', 'sub'], 2, 100), weight: 3 },
  { spec: decimal(['mul', 'div'], 2, 100), weight: 3 },
  { spec: fraction(ALL, [2, 3, 4, 5, 6, 7, 8, 9, 10]), weight: 3 },
];

export interface TestOptions {
  input: 'mcq' | 'typed';
  penalty: 0 | -1 | -2;
  allowSkip: boolean;
}

export const TEST_DEFAULTS: TestOptions = { input: 'mcq', penalty: -1, allowSkip: false };

export const TEST_PRESETS = [
  { id: 'optiver-80', name: 'Optiver 80 in 8', questions: 80, seconds: 480 },
  { id: 'flow-60', name: 'Flow Traders 60 in 6', questions: 60, seconds: 360 },
];

/** Non-default toggles become part of the preset id so history charts never mix variants. */
export function testConfig(base: (typeof TEST_PRESETS)[number], o: TestOptions): DrillConfig {
  const variant: string[] = [];
  if (o.input !== TEST_DEFAULTS.input) variant.push('typed');
  if (o.penalty !== TEST_DEFAULTS.penalty) variant.push(`penalty ${o.penalty}`);
  if (o.allowSkip) variant.push('skip');
  return {
    mode: 'optiver',
    presetId: base.id + (variant.length ? ':' + variant.join(',') : ''),
    presetName: base.name + (variant.length ? ` (${variant.join(', ')})` : ''),
    mix: TEST_MIX,
    missingRate: 0.28,
    input: o.input,
    autoSubmit: false,
    timeLimit: base.seconds,
    questionCount: base.questions,
    penalty: o.penalty,
    allowSkip: o.allowSkip,
    feedback: false,
  };
}

// ---------- Custom drills ----------

export function customConfig(id: string, name: string, mix: MixEntry[], over: Partial<DrillConfig> = {}): DrillConfig {
  return {
    mode: 'custom',
    presetId: id,
    presetName: name,
    mix,
    missingRate: 0,
    input: 'typed',
    autoSubmit: false,
    timeLimit: 120,
    questionCount: null,
    penalty: 0,
    allowSkip: true,
    feedback: true,
    ...over,
  };
}

const cp = (id: string, name: string, mix: MixEntry[], over: Partial<DrillConfig> = {}): Preset => ({
  id,
  name,
  builtin: true,
  config: customConfig(id, name, mix, over),
});

export const CUSTOM_PRESETS: Preset[] = [
  cp('c-mismatch', 'Mismatched add/sub (2-5 digit)', [
    { spec: addSub([4, 5], [2, 3]), weight: 2 },
    { spec: addSub([3, 4], [2, 2]), weight: 1 },
    { spec: addSub([5, 5], [3, 4]), weight: 1 },
  ]),
  cp('c-dec-addsub', 'Decimal add/sub', [{ spec: decimal(['add', 'sub'], 2, 100), weight: 1 }]),
  cp('c-dec-muldiv', 'Decimal multiply/divide', [{ spec: decimal(['mul', 'div'], 2, 100), weight: 1 }]),
  cp('c-fracconv', 'Fractions ↔ decimals', [{ spec: fracConv(), weight: 1 }]),
  cp('c-frac', 'Fraction arithmetic', [{ spec: fraction(), weight: 1 }]),
  cp('c-pct', 'Percentages', [{ spec: percent(), weight: 1 }]),
  cp(
    'c-missing',
    'Missing operand mix',
    [
      { spec: addSub([3, 4], [2, 3]), weight: 3 },
      { spec: intMul([2, 2], [1, 1]), weight: 2 },
      { spec: intDiv([1, 1], [2, 2]), weight: 2 },
      { spec: decimal(ALL, 2, 100), weight: 3 },
      { spec: fraction(['add', 'sub'], [2, 3, 4, 5, 6, 8, 10]), weight: 1 },
    ],
    { missingRate: 1 },
  ),
  cp('c-bigmul', 'Big multiply (3x1, 3x2, 2x2)', [
    { spec: intMul([3, 3], [1, 1]), weight: 1 },
    { spec: intMul([3, 3], [2, 2]), weight: 1 },
    { spec: intMul([2, 2], [2, 2]), weight: 1 },
  ]),
  cp('c-tables', 'Times tables', [{ spec: timesTable(), weight: 1 }], { autoSubmit: true, timeLimit: 60 }),
  cp('c-squares', 'Squares', [{ spec: squares(), weight: 1 }], { autoSubmit: true, timeLimit: 60 }),
];

// ---------- Learn / Weak spots ----------

export const LEARN_MIX: MixEntry[] = [
  { spec: addSub([3, 4], [2, 3]), weight: 4 },
  { spec: intMul([2, 2], [1, 1]), weight: 2 },
  { spec: intMul([2, 2], [2, 2]), weight: 1 },
  { spec: intMul([3, 3], [1, 1]), weight: 1 },
  { spec: decimal(['add', 'sub', 'mul'], 2, 100), weight: 2 },
];

/** Broad mix the weak-spots drill explores so untouched skills still show up. */
export const WEAK_CATALOGUE: MixEntry[] = [
  { spec: addSub([2, 5], [2, 4]), weight: 3 },
  { spec: intMul([2, 3], [1, 2]), weight: 2 },
  { spec: intDiv([1, 2], [2, 2]), weight: 1 },
  { spec: intDiv([1, 1], [1, 2], 1), weight: 1 },
  { spec: decimal(ALL, 2, 100), weight: 3 },
  { spec: fraction(), weight: 2 },
  { spec: fracConv(), weight: 2 },
  { spec: percent(), weight: 2 },
  { spec: timesTable(), weight: 1 },
  { spec: squares(), weight: 1 },
];
