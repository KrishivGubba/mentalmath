import { parseAnswer } from './answer';
import { COMMON_FRACTIONS, APPROX_PLACES, applyOp, fmtRat } from './generate';
import {
  abs,
  add,
  cmp,
  decimalPlaces,
  div,
  eq,
  gcd,
  lcm,
  mul,
  neg,
  rat,
  roundTo,
  sub,
  toDecimal,
  toNumber,
  type Rat,
} from './rat';
import { randInt, shuffle } from './rng';
import type { BinOp, Problem, Rng } from './types';

export interface Option {
  text: string;
  value: Rat;
}

export interface Choices {
  options: Option[];
  correctIndex: number;
}

const ALL_OPS: BinOp[] = ['add', 'sub', 'mul', 'div'];

/** Safe constructor: null instead of throwing on a zero denominator or overflow. */
function tryRat(n: number, d: number): Rat | null {
  try {
    return rat(n, d);
  } catch {
    return null;
  }
}

function tryOp(op: BinOp, a: Rat, b: Rat): Rat | null {
  try {
    return applyOp(op, a, b);
  } catch {
    return null;
  }
}

/** Values produced by swapping two adjacent digits of a decimal number. */
function digitSwaps(r: Rat): Rat[] {
  const s = toDecimal(abs(r));
  const out: Rat[] = [];
  const chars = s.split('');
  const idx = chars.map((c, i) => (c === '.' ? -1 : i)).filter((i) => i >= 0);
  for (let k = 0; k + 1 < idx.length; k++) {
    const i = idx[k];
    const j = idx[k + 1];
    if (chars[i] === chars[j]) continue;
    const t = chars.slice();
    [t[i], t[j]] = [t[j], t[i]];
    const str = t.join('');
    // Don't create a leading zero ("072") or destroy one ("0.72" -> "7.02").
    if (/^0\d/.test(str) || (s.startsWith('0') && !str.startsWith('0'))) continue;
    const v = parseAnswer(str)?.value;
    if (v) out.push(r.n < 0 ? neg(v) : v);
  }
  return out;
}

/** Results of using the wrong operation, for plain and missing-operand problems. */
function wrongOpValues(p: Problem): Rat[] {
  const o = p.operands;
  if (!o) return [];
  const out: (Rat | null)[] = [];
  if (!p.missing) {
    for (const op of ALL_OPS) if (op !== o.op) out.push(tryOp(op, o.a, o.b));
    if (o.op === 'sub' || o.op === 'div') out.push(tryOp(o.op, o.b, o.a));
  } else {
    // Solving "known op ? = c" with the wrong inverse.
    const known = p.missing === 'a' ? o.b : o.a;
    for (const op of ALL_OPS) {
      out.push(tryOp(op, o.c, known));
      out.push(tryOp(op, known, o.c));
    }
  }
  return out.filter((x): x is Rat => x !== null);
}

function numberGroups(p: Problem): Rat[][] {
  const ans = p.answer;
  const dp = decimalPlaces(ans);
  const u = rat(1, 10 ** dp);
  const ten = rat(10);
  const involvesDecimals =
    dp > 0 || (p.operands ? decimalPlaces(p.operands.a) + decimalPlaces(p.operands.b) > 0 : false);

  const shift: Rat[] = [mul(ans, ten)];
  if (involvesDecimals || ans.n % 10 === 0) shift.push(div(ans, ten));

  const carry: Rat[] = [add(ans, mul(u, ten)), sub(ans, mul(u, ten))];
  if (cmp(abs(ans), mul(u, rat(100))) >= 0) {
    carry.push(add(ans, mul(u, rat(100))), sub(ans, mul(u, rat(100))));
  }

  const lastDigit: Rat[] = [add(ans, u), sub(ans, u), add(ans, mul(u, rat(2))), sub(ans, mul(u, rat(2)))];

  const groups = [shift, carry, lastDigit, digitSwaps(ans), wrongOpValues(p)];
  if (ans.n < 0) groups.push([neg(ans)]); // sign error
  if (p.op === 'pctChange') {
    groups.push([neg(ans)]);
    // Wrong base: dividing the change by the new value instead of the old one.
    const m = /^% change: (\d+) → (\d+)$/.exec(p.text);
    if (m) {
      const from = Number(m[1]);
      const to = Number(m[2]);
      const wrong = tryRat((to - from) * 100, to);
      if (wrong) groups.push([roundTo(wrong, 1)]);
    }
  }
  return groups;
}

function toDecConvGroups(p: Problem): Rat[][] {
  const ex = p.exact!;
  const r = (x: Rat | null) => (x ? roundTo(x, APPROX_PLACES) : null);
  const neighbours = [
    r(tryRat(ex.n + 1, ex.d)),
    r(tryRat(ex.n - 1, ex.d)),
    r(tryRat(ex.n, ex.d + 1)),
    r(tryRat(ex.n, ex.d - 1)),
  ].filter((x): x is Rat => x !== null);
  const ans = p.answer;
  const u = rat(1, 10 ** decimalPlaces(ans));
  return [
    neighbours,
    [mul(ans, rat(10)), div(ans, rat(10))],
    digitSwaps(ans),
    [add(ans, u), sub(ans, u)],
  ];
}

function fractionGroups(p: Problem): Rat[][] {
  const ans = p.answer;
  const groups: (Rat | null)[][] = [];
  const o = p.operands;

  if (p.type === 'fracConv') {
    // Other common fractions with nearby values.
    const near = COMMON_FRACTIONS.filter((f) => !eq(f, ans))
      .sort((x, y) => Math.abs(toNumber(x) - toNumber(ans)) - Math.abs(toNumber(y) - toNumber(ans)))
      .slice(0, 5);
    groups.push(near);
  } else if (o) {
    if (!p.missing) {
      const { a, b } = o;
      const wrong: (Rat | null)[] = [];
      if (o.op === 'add' || o.op === 'sub') {
        const sgn = o.op === 'add' ? 1 : -1;
        // Classic mistakes: operate straight across, or keep the wrong denominator.
        wrong.push(tryRat(a.n + sgn * b.n, a.d + sgn * b.d));
        wrong.push(tryRat(a.n + sgn * b.n, a.d * b.d));
        wrong.push(tryRat(a.n + sgn * b.n, lcm(a.d, b.d)));
        wrong.push(tryRat(a.n * b.d + sgn * b.n * a.d, a.d + b.d));
      } else if (o.op === 'mul') {
        wrong.push(tryOp('div', a, b), tryRat(a.n * b.n, a.d + b.d), tryRat(a.n * b.n, lcm(a.d, b.d)));
      } else {
        wrong.push(tryOp('mul', a, b), tryOp('div', b, a));
      }
      groups.push(wrong);
      groups.push(wrongOpValues(p));

      // Half-simplified: cancelled the common factor from only one side.
      const rawN = o.op === 'add' ? a.n * b.d + b.n * a.d : o.op === 'sub' ? a.n * b.d - b.n * a.d : o.op === 'mul' ? a.n * b.n : a.n * b.d;
      const rawD = o.op === 'div' ? a.d * b.n : a.d * b.d;
      const g = gcd(rawN, rawD);
      if (g > 1) groups.push([tryRat(rawN / g, rawD), tryRat(rawN, rawD / g)]);
    } else {
      groups.push(wrongOpValues(p));
    }
  }

  groups.push([tryRat(ans.n + 1, ans.d), tryRat(ans.n - 1, ans.d)]);
  groups.push([tryRat(ans.n, ans.d + 1), tryRat(ans.n, ans.d - 1)]);
  if (ans.n !== 0) groups.push([tryRat(ans.d, ans.n)]);
  return groups.map((g) => g.filter((x): x is Rat => x !== null));
}

/**
 * Build four multiple-choice options: the answer plus three distractors modelled
 * on real mistakes (shifted decimal point, carry/borrow error, last digit off,
 * swapped digits, wrong operation, and for fractions a wrong-denominator or
 * half-simplified result). Distractors are distinct and never equal the answer.
 */
export function makeOptions(p: Problem, rng: Rng = Math.random): Choices {
  const form = p.form;
  const isFrac = form === 'frac';
  const groups = isFrac
    ? fractionGroups(p)
    : p.type === 'fracConv' && p.exact
      ? toDecConvGroups(p)
      : numberGroups(p);

  const positive = p.answer.n > 0;
  // Whole-number problems only get whole-number distractors; a stray decimal would be a tell.
  const dpAns = decimalPlaces(p.answer);
  const operandPlaces = p.operands ? decimalPlaces(p.operands.a) + decimalPlaces(p.operands.b) : 0;
  const maxPlaces = isFrac
    ? Infinity
    : p.type === 'fracConv'
      ? APPROX_PLACES + 1
      : form === 'pct'
        ? Math.max(dpAns, 1)
        : dpAns === 0 && operandPlaces === 0 && p.type !== 'percent'
          ? 0
          : dpAns + 1;
  const banned = [p.answer, ...(p.accept ?? [])];
  const chosen: Rat[] = [];
  const texts = new Set<string>([p.answerText]);

  const valid = (v: Rat): boolean => {
    if (v.n === 0) return false;
    if (positive && v.n < 0) return false;
    if (!isFrac && decimalPlaces(v) > maxPlaces) return false;
    if (Math.abs(v.n) > 1e12 || v.d > 1e6) return false;
    if (banned.some((b) => eq(b, v)) || chosen.some((c) => eq(c, v))) return false;
    return !texts.has(fmtRat(v, form));
  };
  const take = (v: Rat) => {
    chosen.push(v);
    texts.add(fmtRat(v, form));
  };

  // Round-robin over shuffled mistake categories so the three distractors differ in kind.
  const pools = shuffle(rng, groups.map((g) => shuffle(rng, g)));
  for (let round = 0; chosen.length < 3 && round < 6; round++) {
    for (const pool of pools) {
      if (chosen.length >= 3) break;
      const v = pool[round];
      if (v && valid(v)) take(v);
    }
  }

  // Fallback: walk outwards from the answer in steps of its last place.
  const unit = isFrac ? rat(1, p.answer.d) : rat(1, 10 ** decimalPlaces(p.answer));
  for (let k = 2; chosen.length < 3 && k < 200; k++) {
    for (const v of [add(p.answer, mul(unit, rat(k))), sub(p.answer, mul(unit, rat(k)))]) {
      if (chosen.length < 3 && valid(v)) take(v);
    }
  }
  if (chosen.length < 3) throw new Error(`makeOptions: could not build distractors for ${p.text}`);

  const correctIndex = randInt(rng, 0, 3);
  const options: Option[] = chosen.map((v) => ({ text: fmtRat(v, form), value: v }));
  options.splice(correctIndex, 0, { text: p.answerText, value: p.answer });
  return { options, correctIndex };
}
