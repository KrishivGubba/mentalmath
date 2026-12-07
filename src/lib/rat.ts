// Exact rational arithmetic. Every answer in the app is a Rat, so there is no
// floating point anywhere in problem generation or answer checking.

export interface Rat {
  n: number; // numerator (carries the sign)
  d: number; // denominator, always > 0
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) {
    [a, b] = [b, a % b];
  }
  return a;
}

export function lcm(a: number, b: number): number {
  return (a / gcd(a, b)) * b;
}

export function rat(n: number, d = 1): Rat {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
    throw new Error(`rat: non-integer or unsafe ${n}/${d}`);
  }
  if (d === 0) throw new Error('rat: zero denominator');
  if (d < 0) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}

export const add = (a: Rat, b: Rat): Rat => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rat, b: Rat): Rat => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rat, b: Rat): Rat => rat(a.n * b.n, a.d * b.d);
export const div = (a: Rat, b: Rat): Rat => rat(a.n * b.d, a.d * b.n);
export const neg = (a: Rat): Rat => ({ n: -a.n, d: a.d });
export const abs = (a: Rat): Rat => ({ n: Math.abs(a.n), d: a.d });
export const eq = (a: Rat, b: Rat): boolean => a.n === b.n && a.d === b.d;
export const cmp = (a: Rat, b: Rat): number => a.n * b.d - b.n * a.d;
export const isInt = (a: Rat): boolean => a.d === 1;
export const toNumber = (a: Rat): number => a.n / a.d;

/** Number of decimal places needed to write r exactly, or Infinity if it repeats. */
export function decimalPlaces(r: Rat): number {
  let d = r.d;
  let twos = 0;
  let fives = 0;
  while (d % 2 === 0) {
    d /= 2;
    twos++;
  }
  while (d % 5 === 0) {
    d /= 5;
    fives++;
  }
  return d === 1 ? Math.max(twos, fives) : Infinity;
}

export const terminates = (r: Rat): boolean => decimalPlaces(r) !== Infinity;

/** Exact decimal string for a terminating rational. Uses ASCII '-' for negatives. */
export function toDecimal(r: Rat): string {
  const p = decimalPlaces(r);
  if (p === Infinity) throw new Error(`toDecimal: ${r.n}/${r.d} does not terminate`);
  const scaled = Math.abs(r.n) * (10 ** p / r.d);
  let s = String(scaled);
  if (p > 0) {
    s = s.padStart(p + 1, '0');
    s = s.slice(0, s.length - p) + '.' + s.slice(s.length - p);
  }
  return (r.n < 0 ? '-' : '') + s;
}

/** Round half away from zero to `places` decimal places, exactly. */
export function roundTo(r: Rat, places: number): Rat {
  const scale = 10 ** places;
  const a = Math.abs(r.n) * scale;
  const q = Math.floor((2 * a + r.d) / (2 * r.d));
  return rat(r.n < 0 ? -q : q, scale);
}

/** Truncate toward zero to `places` decimal places, exactly. */
export function truncTo(r: Rat, places: number): Rat {
  const scale = 10 ** places;
  const q = Math.floor((Math.abs(r.n) * scale) / r.d);
  return rat(r.n < 0 ? -q : q, scale);
}

/** "n/d" in lowest terms, or just "n" for whole numbers. ASCII '-' for negatives. */
export function toFrac(r: Rat): string {
  return r.d === 1 ? String(r.n) : `${r.n}/${r.d}`;
}

export function digitCount(n: number): number {
  return String(Math.abs(Math.trunc(n))).length;
}
