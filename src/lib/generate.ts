import { parseAnswer } from './answer';
import {
  abs,
  add,
  cmp,
  decimalPlaces,
  digitCount,
  div,
  eq,
  gcd,
  mul,
  rat,
  roundTo,
  sub,
  terminates,
  toDecimal,
  toFrac,
  truncTo,
  type Rat,
} from './rat';
import { pick, randInt } from './rng';
import type { BinOp, Form, GenSpec, Operands, Problem, ProblemRecord, Range, Rng, TypeId } from './types';

export const SYM: Record<BinOp, string> = { add: '+', sub: '−', mul: '×', div: '÷' };
const SYM_OP: Record<string, BinOp> = { '+': 'add', '−': 'sub', '×': 'mul', '÷': 'div' };

export function applyOp(op: BinOp, a: Rat, b: Rat): Rat {
  return op === 'add' ? add(a, b) : op === 'sub' ? sub(a, b) : op === 'mul' ? mul(a, b) : div(a, b);
}

/** Display form of a value: unicode minus for negatives, "%" suffix for percentages. */
export function fmtRat(r: Rat, form: Form): string {
  const a = abs(r);
  const s = form === 'frac' ? toFrac(a) : toDecimal(a);
  return (r.n < 0 ? '−' : '') + s + (form === 'pct' ? '%' : '');
}

interface Bin {
  type: TypeId;
  op: BinOp;
  a: Rat;
  b: Rat;
  form: 'dec' | 'frac';
  bucket: string;
}

const MAX_TRIES = 2000;

function clampRange(r: Range, lo: number, hi: number): Range {
  const a = Math.min(Math.max(Math.round(r[0]), lo), hi);
  const b = Math.min(Math.max(Math.round(r[1]), lo), hi);
  return a <= b ? [a, b] : [b, a];
}

/** Random integer with exactly `digits` digits; one-digit numbers start at `min1`. */
function nDigit(rng: Rng, digits: number, min1: number): number {
  return digits === 1 ? randInt(rng, min1, 9) : randInt(rng, 10 ** (digits - 1), 10 ** digits - 1);
}

function finishBinary(b: Bin, miss: null | 'a' | 'b'): Problem {
  const c = applyOp(b.op, b.a, b.b);
  const A = fmtRat(b.a, b.form);
  const B = fmtRat(b.b, b.form);
  const C = fmtRat(c, b.form);
  const s = SYM[b.op];
  const text = miss === 'a' ? `? ${s} ${B} = ${C}` : miss === 'b' ? `${A} ${s} ? = ${C}` : `${A} ${s} ${B}`;
  const answer = miss === 'a' ? b.a : miss === 'b' ? b.b : c;
  return {
    text,
    type: b.type,
    op: b.op,
    bucket: b.bucket + (miss ? '|m' : ''),
    answer,
    answerText: fmtRat(answer, b.form),
    form: b.form,
    missing: miss,
    operands: { a: b.a, b: b.b, c, op: b.op, form: b.form },
  };
}

// ---------- integer add / subtract ----------

function genIntAddSub(s: Extract<GenSpec, { kind: 'intAddSub' }>, rng: Rng): Bin {
  const ops: BinOp[] = [];
  if (s.add) ops.push('add');
  if (s.sub) ops.push('sub');
  if (!ops.length) ops.push('add');
  const ar = clampRange(s.a, 1, 6);
  const br = clampRange(s.b, 1, 6);
  for (let i = 0; i < MAX_TRIES; i++) {
    const op = pick(rng, ops);
    let x = nDigit(rng, randInt(rng, ar[0], ar[1]), 1);
    let y = nDigit(rng, randInt(rng, br[0], br[1]), 1);
    if (op === 'sub') {
      if (x === y) continue;
      if (!s.allowNegative && x < y) [x, y] = [y, x];
    }
    return {
      type: 'intAddSub',
      op,
      a: rat(x),
      b: rat(y),
      form: 'dec',
      bucket: `intAddSub|${op}|${digitCount(x)}|${digitCount(y)}`,
    };
  }
  throw new Error('intAddSub: could not generate');
}

// ---------- integer multiply ----------

export const MUL_SPECIAL = {
  squares: [2, 30] as Range,
  x11: [12, 99] as Range,
  near100: [89, 111] as Range,
};

function genIntMul(s: Extract<GenSpec, { kind: 'intMul' }>, rng: Rng): Bin {
  const cats: string[] = [];
  if (s.base) cats.push('base');
  if (s.squares) cats.push('squares');
  if (s.x11) cats.push('x11');
  if (s.near100) cats.push('near100');
  if (s.x5) cats.push('x5');
  if (!cats.length) cats.push('base');
  const ar = clampRange(s.a, 1, 6);
  const br = clampRange(s.b, 1, 6);
  for (let i = 0; i < MAX_TRIES; i++) {
    const cat = pick(rng, cats);
    let x: number;
    let y: number;
    if (cat === 'base') {
      x = nDigit(rng, randInt(rng, ar[0], ar[1]), 2);
      y = nDigit(rng, randInt(rng, br[0], br[1]), 2);
    } else if (cat === 'squares') {
      x = y = randInt(rng, MUL_SPECIAL.squares[0], MUL_SPECIAL.squares[1]);
    } else if (cat === 'x11') {
      x = randInt(rng, MUL_SPECIAL.x11[0], MUL_SPECIAL.x11[1]);
      y = 11;
      if (rng() < 0.5) [x, y] = [y, x];
    } else if (cat === 'near100') {
      const near = () => (rng() < 0.75 ? randInt(rng, 89, 99) : randInt(rng, 101, 111));
      x = near();
      y = near();
    } else {
      y = pick(rng, [5, 25, 125]);
      x = y === 125 ? randInt(rng, 12, 99) : randInt(rng, 12, 999);
      if (x % 10 === 0) continue; // the non-special factor is never a round number
      if (rng() < 0.5) [x, y] = [y, x];
    }
    if (!s.allowTens && (x % 10 === 0 || y % 10 === 0)) continue;
    return {
      type: 'intMul',
      op: 'mul',
      a: rat(x),
      b: rat(y),
      form: 'dec',
      bucket: `intMul|${digitCount(x)}|${digitCount(y)}`,
    };
  }
  throw new Error('intMul: could not generate');
}

// ---------- integer divide (reverse multiplication) ----------

function genIntDiv(s: Extract<GenSpec, { kind: 'intDiv' }>, rng: Rng): Bin {
  const dr = clampRange(s.divisor, 1, 4);
  const qr = clampRange(s.quotient, 1, 4);
  for (let i = 0; i < MAX_TRIES; i++) {
    const d = nDigit(rng, randInt(rng, dr[0], dr[1]), 2);
    if (d % 10 === 0) continue;
    const qd = randInt(rng, qr[0], qr[1]);
    const lo = qd === 1 ? 1 : 10 ** (qd - 1);
    const hi = 10 ** qd - 1;
    let p = 0;
    let k: number; // quotient scaled by 10^p
    if (s.places === 0) {
      k = randInt(rng, Math.max(lo, 2), hi);
    } else {
      p = randInt(rng, 1, s.places);
      const scale = 10 ** p;
      const step = scale / gcd(d, scale); // k must be a multiple of this for a whole dividend
      if (step % 10 === 0) continue;
      const mLo = Math.ceil((lo * scale) / step);
      const mHi = Math.floor(((hi + 1) * scale - 1) / step);
      if (mLo > mHi) continue;
      k = step * randInt(rng, mLo, mHi);
      if (k % 10 === 0) continue; // must genuinely need p places
    }
    const scale = 10 ** p;
    const dividend = (d * k) / scale;
    if (dividend === d) continue;
    return {
      type: 'intDiv',
      op: 'div',
      a: rat(dividend),
      b: rat(d),
      form: 'dec',
      bucket: `intDiv|${digitCount(d)}|${qd}|${p}`,
    };
  }
  throw new Error('intDiv: could not generate');
}

// ---------- decimals ----------

function genDecimal(s: Extract<GenSpec, { kind: 'decimal' }>, rng: Rng): Bin {
  const ops = s.ops.length ? s.ops : (['add'] as BinOp[]);
  const P = Math.min(Math.max(s.places, 1), 3);
  const M = Math.max(s.maxWhole, 10);
  for (let i = 0; i < MAX_TRIES; i++) {
    const op = pick(rng, ops);
    let a: Rat;
    let b: Rat;
    if (op === 'add' || op === 'sub') {
      const pa = randInt(rng, 1, P);
      const pb = rng() < 0.15 ? 0 : randInt(rng, 1, P);
      const ka = randInt(rng, 1, M * 10 ** pa - 1);
      const kb = pb === 0 ? randInt(rng, 2, M - 1) : randInt(rng, 1, M * 10 ** pb - 1);
      if (ka % 10 === 0 || (pb > 0 && kb % 10 === 0)) continue;
      a = rat(ka, 10 ** pa);
      b = rat(kb, 10 ** pb);
      if (rng() < 0.5) [a, b] = [b, a];
      if (op === 'sub') {
        if (eq(a, b)) continue;
        if (cmp(a, b) < 0) [a, b] = [b, a];
      }
    } else {
      // places(x*y) <= pa + pb, so the product (and the quotient y) stay within P places.
      const pairs: [number, number][] = [];
      for (let pa = 0; pa <= P; pa++)
        for (let pb = 0; pb <= P; pb++) if (pa + pb >= 1 && pa + pb <= P) pairs.push([pa, pb]);
      const [pa, pb] = pick(rng, pairs);
      const hiA = Math.min(99, M * 10 ** pa - 1);
      const hiB = Math.min(rng() < 0.6 ? 9 : 99, M * 10 ** pb - 1);
      if (hiA < 2 || hiB < 2) continue;
      const ka = randInt(rng, 2, hiA);
      const kb = randInt(rng, 2, hiB);
      if (ka % 10 === 0 || kb % 10 === 0) continue;
      const x = rat(ka, 10 ** pa);
      const y = rat(kb, 10 ** pb);
      if (eq(mul(x, y), rat(1))) continue; // 5 × 0.2 and 1 ÷ 0.5 are too easy
      if (op === 'mul') {
        [a, b] = rng() < 0.5 ? [x, y] : [y, x];
      } else {
        a = mul(x, y);
        b = x;
        if (eq(a, b)) continue;
      }
    }
    return { type: 'decimal', op, a, b, form: 'dec', bucket: `decimal|${op}|${P}|${M}` };
  }
  throw new Error('decimal: could not generate');
}

// ---------- fractions ----------

function properFraction(rng: Rng, denoms: number[]): Rat {
  for (;;) {
    const d = pick(rng, denoms);
    const n = randInt(rng, 1, d - 1);
    if (gcd(n, d) === 1) return rat(n, d);
  }
}

export function cleanDenoms(denoms: number[]): number[] {
  const out = [...new Set(denoms.map(Math.round).filter((d) => d >= 2 && d <= 99))].sort((a, b) => a - b);
  return out.length ? out : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
}

function genFraction(s: Extract<GenSpec, { kind: 'fraction' }>, rng: Rng): Bin {
  const ops = s.ops.length ? s.ops : (['add'] as BinOp[]);
  const denoms = cleanDenoms(s.denoms);
  for (let i = 0; i < MAX_TRIES; i++) {
    const op = pick(rng, ops);
    let a = properFraction(rng, denoms);
    let b = properFraction(rng, denoms);
    if (op === 'sub' || op === 'div') {
      if (eq(a, b)) continue;
    }
    if (op === 'sub' && cmp(a, b) < 0) [a, b] = [b, a];
    return { type: 'fraction', op, a, b, form: 'frac', bucket: `fraction|${op}` };
  }
  throw new Error('fraction: could not generate');
}

// ---------- fraction <-> decimal conversion ----------

/** Every n/d in lowest terms with 2 <= d <= 12: 1/2 .. 1/12 and their multiples. */
export const COMMON_FRACTIONS: Rat[] = (() => {
  const out: Rat[] = [];
  for (let d = 2; d <= 12; d++) for (let n = 1; n < d; n++) if (gcd(n, d) === 1) out.push(rat(n, d));
  return out;
})();

/** Repeating decimals are given rounded to this many places, everywhere in the app. */
export const APPROX_PLACES = 3;

function genFracConv(s: Extract<GenSpec, { kind: 'fracConv' }>, rng: Rng): Problem {
  const dirs: ('toDec' | 'toFrac')[] = [];
  if (s.toDec) dirs.push('toDec');
  if (s.toFrac) dirs.push('toFrac');
  if (!dirs.length) dirs.push('toDec');
  const dir = pick(rng, dirs);
  const exact = s.only ? rat(s.only[0], s.only[1]) : pick(rng, COMMON_FRACTIONS);
  const fracText = toFrac(exact);
  const bucket = `fracConv|${dir}|${exact.n}|${exact.d}`;
  const term = terminates(exact);
  const rounded = term ? exact : roundTo(exact, APPROX_PLACES);
  if (dir === 'toDec') {
    const p: Problem = {
      text: term ? `${fracText} as a decimal` : `${fracText} as a decimal (${APPROX_PLACES} dp)`,
      type: 'fracConv',
      op: 'toDec',
      bucket,
      answer: rounded,
      answerText: toDecimal(rounded),
      form: 'dec',
      missing: null,
      exact,
    };
    if (!term) {
      p.approx = true;
      const t = truncTo(exact, APPROX_PLACES);
      if (!eq(t, rounded)) p.accept = [t];
    }
    return p;
  }
  return {
    text: term ? `${toDecimal(exact)} as a fraction` : `≈ ${toDecimal(rounded)} as a fraction`,
    type: 'fracConv',
    op: 'toFrac',
    bucket,
    answer: exact,
    answerText: fracText,
    form: 'frac',
    missing: null,
    exact,
  };
}

// ---------- percentages ----------

export const PCT_BASES = [
  20, 25, 40, 50, 60, 75, 80, 120, 125, 150, 160, 200, 240, 250, 300, 400, 500, 600, 750, 800, 1200, 1500,
  2000, 2500, 4000,
];
const HALF_PCTS = [rat(5, 2), rat(15, 2), rat(25, 2), rat(75, 2), rat(125, 2), rat(175, 2)];

function genPercent(s: Extract<GenSpec, { kind: 'percent' }>, rng: Rng): Problem {
  const subs: ('pctOf' | 'pctChange' | 'whatPct')[] = [];
  if (s.of) subs.push('pctOf');
  if (s.change) subs.push('pctChange');
  if (s.whatPct) subs.push('whatPct');
  if (!subs.length) subs.push('pctOf');
  const kind = pick(rng, subs);
  const base = { type: 'percent' as const, op: kind, bucket: `percent|${kind}`, missing: null };
  for (let i = 0; i < MAX_TRIES; i++) {
    if (kind === 'pctOf') {
      const x = randInt(rng, 2, 99);
      if (x === 10) continue;
      const digits = randInt(rng, 2, 4);
      const y = 10 * randInt(rng, digits === 2 ? 2 : 10 ** (digits - 2), 10 ** (digits - 1) - 1);
      const answer = rat(x * y, 100);
      return { ...base, text: `${x}% of ${y}`, answer, answerText: fmtRat(answer, 'dec'), form: 'dec' };
    }
    const b = pick(rng, PCT_BASES);
    if (kind === 'pctChange') {
      const up = rng() < 0.5;
      const p = randInt(rng, 1, up ? 150 : 95);
      if (p % 100 === 0 || (b * p) % 100 !== 0) continue;
      const delta = (b * p) / 100;
      const to = up ? b + delta : b - delta;
      const answer = rat(up ? p : -p);
      return {
        ...base,
        text: `% change: ${b} → ${to}`,
        answer,
        answerText: fmtRat(answer, 'pct'),
        form: 'pct',
      };
    }
    const p = rng() < 0.15 ? pick(rng, HALF_PCTS) : rat(randInt(rng, 1, 199));
    if (eq(p, rat(100))) continue;
    const part = mul(rat(b), div(p, rat(100)));
    if (part.d !== 1) continue;
    return {
      ...base,
      text: `${part.n} is what % of ${b}`,
      answer: p,
      answerText: fmtRat(p, 'pct'),
      form: 'pct',
    };
  }
  throw new Error('percent: could not generate');
}

// ---------- quick types ----------

function genTimesTable(s: Extract<GenSpec, { kind: 'timesTable' }>, rng: Rng): Bin {
  const ar = clampRange(s.a, 2, 99);
  const br = clampRange(s.b, 2, 99);
  for (let i = 0; i < MAX_TRIES; i++) {
    const x = randInt(rng, ar[0], ar[1]);
    const y = randInt(rng, br[0], br[1]);
    if (!s.allowTens && (x % 10 === 0 || y % 10 === 0)) continue;
    return {
      type: 'timesTable',
      op: 'mul',
      a: rat(x),
      b: rat(y),
      form: 'dec',
      bucket: `timesTable|${Math.min(x, y)}|${Math.max(x, y)}`,
    };
  }
  throw new Error('timesTable: could not generate');
}

function genSquares(s: Extract<GenSpec, { kind: 'squares' }>, rng: Rng): Problem {
  const [lo, hi] = clampRange([s.min, s.max], 2, 99);
  for (let i = 0; i < MAX_TRIES; i++) {
    const n = randInt(rng, lo, hi);
    if (!s.allowTens && n % 10 === 0) continue;
    const answer = rat(n * n);
    return {
      text: `${n}²`,
      type: 'squares',
      op: 'square',
      bucket: `squares|${n}`,
      answer,
      answerText: String(n * n),
      form: 'dec',
      missing: null,
    };
  }
  throw new Error('squares: could not generate');
}

// ---------- Zetamac ----------

function genZeta(s: Extract<GenSpec, { kind: 'zeta' }>, rng: Rng): Bin {
  const ops: BinOp[] = [];
  if (s.add) ops.push('add');
  if (s.sub) ops.push('sub');
  if (s.mul) ops.push('mul');
  if (s.div) ops.push('div');
  if (!ops.length) ops.push('add');
  const order = (r: Range): Range => (r[0] <= r[1] ? r : [r[1], r[0]]);
  for (let i = 0; i < MAX_TRIES; i++) {
    const op = pick(rng, ops);
    if (op === 'add' || op === 'sub') {
      const a = randInt(rng, ...order(s.addA));
      const b = randInt(rng, ...order(s.addB));
      // Subtraction is the addition problem reversed: (a + b) − a = b.
      const [x, y] = op === 'add' ? [a, b] : [a + b, a];
      return {
        type: 'intAddSub',
        op,
        a: rat(x),
        b: rat(y),
        form: 'dec',
        bucket: `intAddSub|${op}|${digitCount(x)}|${digitCount(y)}`,
      };
    }
    const a = randInt(rng, ...order(s.mulA));
    const b = randInt(rng, ...order(s.mulB));
    if (op === 'mul') {
      return {
        type: 'intMul',
        op,
        a: rat(a),
        b: rat(b),
        form: 'dec',
        bucket: `intMul|${digitCount(a)}|${digitCount(b)}`,
      };
    }
    if (a === 0) continue;
    // Division is the multiplication problem reversed: (a × b) ÷ a = b.
    return {
      type: 'intDiv',
      op,
      a: rat(a * b),
      b: rat(a),
      form: 'dec',
      bucket: `intDiv|${digitCount(a)}|${digitCount(b)}|0`,
    };
  }
  throw new Error('zeta: could not generate');
}

// ---------- entry point ----------

function generateUnsafe(spec: GenSpec, rng: Rng, missingRate: number): Problem {
  const miss = (): null | 'a' | 'b' => (rng() < missingRate ? (rng() < 0.5 ? 'a' : 'b') : null);
  switch (spec.kind) {
    case 'intAddSub':
      return finishBinary(genIntAddSub(spec, rng), miss());
    case 'intMul':
      return finishBinary(genIntMul(spec, rng), miss());
    case 'intDiv':
      return finishBinary(genIntDiv(spec, rng), miss());
    case 'decimal':
      return finishBinary(genDecimal(spec, rng), miss());
    case 'fraction':
      return finishBinary(genFraction(spec, rng), miss());
    case 'timesTable':
      return finishBinary(genTimesTable(spec, rng), miss());
    case 'zeta':
      return finishBinary(genZeta(spec, rng), miss());
    case 'fracConv':
      return genFracConv(spec, rng);
    case 'percent':
      return genPercent(spec, rng);
    case 'squares':
      return genSquares(spec, rng);
  }
}

const FALLBACK: GenSpec = { kind: 'intAddSub', a: [2, 2], b: [2, 2], add: true, sub: true, allowNegative: false };

/**
 * Generate one problem. `missingRate` is the probability that a binary problem
 * is shown with a missing operand ("66 × ? = 138.6"). A spec that cannot produce
 * anything (e.g. a times table of only 10 × 10 with tens disabled) falls back to
 * 2-digit add/subtract rather than throwing mid-run.
 */
export function generate(spec: GenSpec, rng: Rng = Math.random, missingRate = 0): Problem {
  try {
    return generateUnsafe(spec, rng, missingRate);
  } catch {
    return generateUnsafe(FALLBACK, rng, 0);
  }
}

/** Strict variant used by tests: throws instead of falling back. */
export function generateStrict(spec: GenSpec, rng: Rng, missingRate = 0): Problem {
  return generateUnsafe(spec, rng, missingRate);
}

// ---------- buckets ----------

/** Turn a bucket key back into a spec that generates that exact skill. */
export function specFromBucket(bucket: string): { spec: GenSpec; missing: boolean } | null {
  const parts = bucket.split('|');
  const missing = parts[parts.length - 1] === 'm';
  if (missing) parts.pop();
  const num = (i: number) => Number(parts[i]);
  const ok = (...idx: number[]) => idx.every((i) => Number.isInteger(num(i)) && num(i) > 0);
  const isOp = (s: string): s is BinOp => s === 'add' || s === 'sub' || s === 'mul' || s === 'div';
  let spec: GenSpec | null = null;
  switch (parts[0]) {
    case 'intAddSub':
      if (isOp(parts[1]) && ok(2, 3))
        spec = {
          kind: 'intAddSub',
          a: [num(2), num(2)],
          b: [num(3), num(3)],
          add: parts[1] === 'add',
          sub: parts[1] === 'sub',
          allowNegative: false,
        };
      break;
    case 'intMul':
      if (ok(1, 2))
        spec = {
          kind: 'intMul',
          a: [num(1), num(1)],
          b: [num(2), num(2)],
          base: true,
          squares: false,
          x11: false,
          near100: false,
          x5: false,
          allowTens: false,
        };
      break;
    case 'intDiv':
      if (ok(1, 2) && [0, 1, 2].includes(num(3)))
        spec = {
          kind: 'intDiv',
          divisor: [num(1), num(1)],
          quotient: [num(2), num(2)],
          places: num(3) as 0 | 1 | 2,
        };
      break;
    case 'decimal':
      if (isOp(parts[1]) && ok(2, 3) && num(2) <= 3)
        spec = { kind: 'decimal', ops: [parts[1]], places: num(2) as 1 | 2 | 3, maxWhole: num(3) };
      break;
    case 'fraction':
      if (isOp(parts[1])) spec = { kind: 'fraction', ops: [parts[1]], denoms: cleanDenoms([]) };
      break;
    case 'fracConv':
      if ((parts[1] === 'toDec' || parts[1] === 'toFrac') && ok(2, 3) && num(2) < num(3))
        spec = {
          kind: 'fracConv',
          toDec: parts[1] === 'toDec',
          toFrac: parts[1] === 'toFrac',
          only: [num(2), num(3)],
        };
      break;
    case 'percent':
      if (['pctOf', 'pctChange', 'whatPct'].includes(parts[1]))
        spec = {
          kind: 'percent',
          of: parts[1] === 'pctOf',
          change: parts[1] === 'pctChange',
          whatPct: parts[1] === 'whatPct',
        };
      break;
    case 'timesTable':
      if (ok(1, 2) && num(1) >= 2)
        spec = { kind: 'timesTable', a: [num(1), num(1)], b: [num(2), num(2)], allowTens: true };
      break;
    case 'squares':
      if (ok(1) && num(1) >= 2) spec = { kind: 'squares', min: num(1), max: num(1), allowTens: true };
      break;
  }
  return spec ? { spec, missing } : null;
}

const OP_WORD: Record<string, string> = { add: 'add', sub: 'subtract', mul: 'multiply', div: 'divide' };

export function bucketLabel(bucket: string): string {
  const parts = bucket.split('|');
  const missing = parts[parts.length - 1] === 'm';
  if (missing) parts.pop();
  const tail = missing ? ' (missing operand)' : '';
  const [k, a, b, c] = parts;
  switch (k) {
    case 'intAddSub':
      return `${b}-digit ${a === 'add' ? '+' : '−'} ${c}-digit${tail}`;
    case 'intMul':
      return `${a}-digit × ${b}-digit${tail}`;
    case 'intDiv':
      return `÷ ${a}-digit, ${b}-digit quotient${c !== '0' ? ` (${c} dp)` : ''}${tail}`;
    case 'decimal':
      return `Decimal ${OP_WORD[a]} (${b} dp, under ${c})${tail}`;
    case 'fraction':
      return `Fraction ${OP_WORD[a]}${tail}`;
    case 'fracConv':
      return a === 'toDec' ? `${b}/${c} → decimal` : `${b}/${c} ← decimal`;
    case 'percent':
      return a === 'pctOf' ? 'X% of Y' : a === 'pctChange' ? 'Percent change' : 'A is what % of B';
    case 'timesTable':
      return `${a} × ${b}${tail}`;
    case 'squares':
      return `${a}²`;
    default:
      return bucket;
  }
}

// ---------- rebuilding problems from history ----------

/** Recover the operands of "a op b" / "a op ? = c" / "? op b = c" from problem text. */
export function parseBinary(text: string): { operands: Operands; missing: null | 'a' | 'b' } | null {
  const m = /^(\S+) ([+−×÷]) (\S+)(?: = (\S+))?$/.exec(text);
  if (!m) return null;
  const op = SYM_OP[m[2]];
  const val = (s: string | undefined): Rat | null => (s && s !== '?' ? (parseAnswer(s)?.value ?? null) : null);
  const form = text.includes('/') ? 'frac' : 'dec';
  let a = val(m[1]);
  let b = val(m[3]);
  let c = val(m[4]);
  let missing: null | 'a' | 'b' = null;
  try {
    if (m[1] === '?') {
      if (!b || !c) return null;
      missing = 'a';
      a = op === 'add' ? sub(c, b) : op === 'sub' ? add(c, b) : op === 'mul' ? div(c, b) : mul(c, b);
    } else if (m[3] === '?') {
      if (!a || !c) return null;
      missing = 'b';
      b = op === 'add' ? sub(c, a) : op === 'sub' ? sub(a, c) : op === 'mul' ? div(c, a) : div(a, c);
    }
    if (!a || !b) return null;
    c = applyOp(op, a, b);
  } catch {
    return null;
  }
  return { operands: { a, b, c, op, form }, missing };
}

/** Rebuild a playable Problem from a stored history record (used by the mistakes re-drill). */
export function rebuildProblem(rec: ProblemRecord): Problem | null {
  const parsed = parseAnswer(rec.a);
  if (!parsed) return null;
  const bin = parseBinary(rec.p);
  const p: Problem = {
    text: rec.p,
    type: rec.t,
    op: rec.o,
    bucket: rec.b,
    answer: parsed.value,
    answerText: rec.a,
    form: rec.f,
    missing: bin?.missing ?? null,
    operands: bin?.operands,
  };
  if (rec.t === 'fracConv') {
    const spec = specFromBucket(rec.b)?.spec;
    if (spec?.kind === 'fracConv' && spec.only) {
      p.exact = rat(spec.only[0], spec.only[1]);
      if (rec.o === 'toDec' && decimalPlaces(p.exact) === Infinity) {
        p.approx = true;
        const t = truncTo(p.exact, APPROX_PLACES);
        if (!eq(t, p.answer)) p.accept = [t];
      }
    }
  }
  return p;
}
