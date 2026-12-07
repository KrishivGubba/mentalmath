import { eq, gcd, isInt, rat, type Rat } from './rat';
import type { Problem } from './types';

export interface Parsed {
  value: Rat;
  /** Written with a slash (possibly as a mixed number). */
  isFraction: boolean;
  /** Written with a decimal point. */
  isDecimal: boolean;
  /** For fractions: the fraction as typed is in lowest terms. */
  lowest: boolean;
}

const MAX_DIGITS = 12;

/**
 * Parse what the user typed. Accepts "12", "-12", ".5", "0.50", "3/4", "1 1/2",
 * "1,234", "15%", "+15" and the unicode minus sign.
 */
export function parseAnswer(raw: string): Parsed | null {
  let s = raw.trim().replace(/,/g, '').replace(/−/g, '-').replace(/%$/, '').trim();
  if (s.startsWith('+')) s = s.slice(1);
  let sign = 1;
  if (s.startsWith('-')) {
    sign = -1;
    s = s.slice(1).trim();
  }
  if (s === '') return null;

  let m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (m) {
    if (m[0].replace(/\D/g, '').length > MAX_DIGITS) return null;
    const w = Number(m[1]);
    const n = Number(m[2]);
    const d = Number(m[3]);
    if (d === 0) return null;
    return {
      value: rat(sign * (w * d + n), d),
      isFraction: true,
      isDecimal: false,
      lowest: gcd(n, d) === 1 && n < d,
    };
  }

  m = /^(\d+)\/(\d+)$/.exec(s);
  if (m) {
    if (m[1].length + m[2].length > MAX_DIGITS) return null;
    const n = Number(m[1]);
    const d = Number(m[2]);
    if (d === 0) return null;
    return { value: rat(sign * n, d), isFraction: true, isDecimal: false, lowest: gcd(n, d) === 1 };
  }

  m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (m) {
    const int = m[1] ?? '';
    const frac = m[2] ?? '';
    if (int.length + frac.length === 0 || int.length + frac.length > MAX_DIGITS) return null;
    const value = rat(sign * Number(int + frac || '0'), 10 ** frac.length);
    return { value, isFraction: false, isDecimal: s.includes('.'), lowest: true };
  }
  return null;
}

export interface CheckOptions {
  requireLowestTerms: boolean;
}

/** Is the typed text a correct answer to the problem? */
export function checkAnswer(p: Problem, raw: string, opts: CheckOptions): boolean {
  const parsed = parseAnswer(raw);
  if (!parsed) return false;
  if (p.form === 'frac') {
    // Fraction answers must be typed as a fraction (or a whole number when the answer is whole).
    if (parsed.isDecimal) return false;
    if (!eq(parsed.value, p.answer)) return false;
    if (parsed.isFraction && isInt(p.answer)) return !opts.requireLowestTerms;
    return !parsed.isFraction || !opts.requireLowestTerms || parsed.lowest;
  }
  if (parsed.isFraction) return false;
  if (eq(parsed.value, p.answer)) return true;
  return (p.accept ?? []).some((a) => eq(a, parsed.value));
}
