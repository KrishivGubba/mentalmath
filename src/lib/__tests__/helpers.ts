// Independent checker used by the tests: it re-derives every answer from the
// problem TEXT alone using BigInt fractions, sharing no arithmetic with the app.

import type { Problem } from '../types';

export interface Q {
  n: bigint;
  d: bigint;
}

const bgcd = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};

export function q(n: bigint, d = 1n): Q {
  if (d === 0n) throw new Error('zero denominator');
  if (d < 0n) [n, d] = [-n, -d];
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

export const qeq = (a: Q, b: Q) => a.n === b.n && a.d === b.d;
export const qadd = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
export const qsub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
export const qmul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
export const qdiv = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
export const fromRat = (r: { n: number; d: number }): Q => q(BigInt(r.n), BigInt(r.d));

/** Parse "12", "−3.50", "3/4", "15%" into an exact fraction. */
export function parseTok(tok: string): Q {
  let s = tok.replace(/%$/, '');
  let sign = 1n;
  if (s.startsWith('−') || s.startsWith('-')) {
    sign = -1n;
    s = s.slice(1);
  }
  let m = /^(\d+)\/(\d+)$/.exec(s);
  if (m) return q(sign * BigInt(m[1]), BigInt(m[2]));
  m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new Error(`cannot parse number "${tok}"`);
  const frac = m[2] ?? '';
  return q(sign * BigInt(m[1] + frac), 10n ** BigInt(frac.length));
}

const OPS: Record<string, (a: Q, b: Q) => Q> = { '+': qadd, '−': qsub, '×': qmul, '÷': qdiv };

export interface Checked {
  /** Number tokens that appear in the text (operands and any shown result). */
  tokens: string[];
  op?: string;
}

/** Throws unless p.answer is the correct answer to p.text. */
export function verify(p: Problem): Checked {
  const ans = fromRat(p.answer);
  const fail = (why: string): never => {
    throw new Error(`${p.text} => ${p.answerText}: ${why}`);
  };
  let m = /^(\S+) ([+−×÷]) (\S+)(?: = (\S+))?$/.exec(p.text);
  if (m) {
    const [, A, op, B, C] = m;
    if (C === undefined) {
      if (!qeq(OPS[op](parseTok(A), parseTok(B)), ans)) fail('wrong result');
      return { tokens: [A, B], op };
    }
    // Missing operand: substitute the answer and check the equation holds.
    const a = A === '?' ? ans : parseTok(A);
    const b = B === '?' ? ans : parseTok(B);
    if ((A === '?') === (B === '?')) fail('expected exactly one "?"');
    if (!qeq(OPS[op](a, b), parseTok(C))) fail('equation does not hold');
    return { tokens: [A, B, C].filter((t) => t !== '?'), op };
  }
  m = /^(\d+)²$/.exec(p.text);
  if (m) {
    if (!qeq(q(BigInt(m[1]) ** 2n), ans)) fail('wrong square');
    return { tokens: [m[1]] };
  }
  m = /^(\d+)% of (\d+)$/.exec(p.text);
  if (m) {
    if (!qeq(q(BigInt(m[1]) * BigInt(m[2]), 100n), ans)) fail('wrong percent-of');
    return { tokens: [m[1], m[2]] };
  }
  m = /^% change: (\d+) → (\d+)$/.exec(p.text);
  if (m) {
    const from = BigInt(m[1]);
    const to = BigInt(m[2]);
    if (!qeq(q((to - from) * 100n, from), ans)) fail('wrong percent change');
    return { tokens: [m[1], m[2]] };
  }
  m = /^(\d+) is what % of (\d+)$/.exec(p.text);
  if (m) {
    if (!qeq(q(BigInt(m[1]) * 100n, BigInt(m[2])), ans)) fail('wrong what-percent');
    return { tokens: [m[1], m[2]] };
  }
  m = /^(\d+)\/(\d+) as a decimal( \(3 dp\))?$/.exec(p.text);
  if (m) {
    const exact = q(BigInt(m[1]), BigInt(m[2]));
    if (m[3]) {
      // Rounded to 3 places: |answer − exact| <= 0.0005 and the answer has at most 3 places.
      const diff = qsub(ans, exact);
      const absDiff = diff.n < 0n ? -diff.n : diff.n;
      if (absDiff * 2000n > diff.d) fail('not within half a unit of the third place');
      if (1000n % ans.d !== 0n) fail('more than 3 decimal places');
    } else if (!qeq(exact, ans)) fail('wrong decimal');
    return { tokens: [`${m[1]}/${m[2]}`] };
  }
  m = /^(≈ )?(\d+\.\d+) as a fraction$/.exec(p.text);
  if (m) {
    const shown = parseTok(m[2]);
    if (m[1]) {
      const diff = qsub(shown, ans);
      const absDiff = diff.n < 0n ? -diff.n : diff.n;
      if (absDiff * 2000n > diff.d) fail('shown decimal is not the answer rounded to 3 places');
    } else if (!qeq(shown, ans)) fail('wrong fraction');
    return { tokens: [m[2]] };
  }
  return fail('unrecognised problem text');
}

export const places = (tok: string): number => {
  const s = tok.replace(/%$/, '');
  return s.includes('.') ? s.length - s.indexOf('.') - 1 : 0;
};
