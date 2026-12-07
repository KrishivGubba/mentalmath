// Left-to-right worked steps for Learn mode. Pure functions; numbers are written
// without thousands separators (the UI adds them when the setting is on).

import { SYM, applyOp, fmtRat, parseBinary } from './generate';
import { decimalPlaces, div, gcd, isInt, lcm, mul, rat, roundTo, sub, terminates, toDecimal, toFrac, type Rat } from './rat';
import type { BinOp, Problem } from './types';

const ARROW = ' → ';
const num = (n: number): string => (n < 0 ? '−' + Math.abs(n) : String(n));

/** 478 -> [400, 70, 8] (zero digits skipped). */
export function placeParts(n: number): number[] {
  const s = String(Math.abs(n));
  const out: number[] = [];
  for (let i = 0; i < s.length; i++) {
    const digit = Number(s[i]);
    if (digit) out.push(digit * 10 ** (s.length - 1 - i));
  }
  return out;
}

function chain(x: number, y: number, sym: '+' | '−'): string {
  const sign = sym === '+' ? 1 : -1;
  const parts = placeParts(y);
  if (parts.length <= 1) return `${num(x)} ${sym} ${y} = ${num(x + sign * y)}`;
  const segs = [`${num(x)} ${sym} ${y}`];
  let acc = x;
  parts.forEach((part, i) => {
    const next = acc + sign * part;
    segs.push(i === 0 ? `${num(acc)} ${sym} ${part} = ${num(next)}` : `${sym}${part} = ${num(next)}`);
    acc = next;
  });
  return segs.join(ARROW);
}

/** Round-up alternative: 5203 − 478 -> 5203 − 500 = 4703 -> +22 = 4725. */
function roundAlt(x: number, y: number, sym: '+' | '−'): string | null {
  if (placeParts(y).length < 2) return null;
  const unit = 10 ** (String(y).length - 1);
  const up = Math.ceil(y / unit) * unit;
  const diff = up - y;
  if (diff <= 0 || diff > 0.3 * unit) return null;
  const sign = sym === '+' ? 1 : -1;
  const back = sym === '+' ? '−' : '+';
  return `Round up: ${num(x)} ${sym} ${up} = ${num(x + sign * up)}${ARROW}${back}${diff} = ${num(x + sign * y)}`;
}

export function explainIntAdd(x: number, y: number): string[] {
  if (y > x) [x, y] = [y, x];
  const lines = [chain(x, y, '+')];
  const alt = roundAlt(x, y, '+');
  if (alt) lines.push(alt);
  return lines;
}

export function explainIntSub(x: number, y: number): string[] {
  if (x < y) {
    return [`Smaller minus bigger: ${x} − ${y} = −(${y} − ${x})`, ...explainIntSub(y, x), `So the answer is ${num(x - y)}`];
  }
  const lines = [chain(x, y, '−')];
  const alt = roundAlt(x, y, '−');
  if (alt) lines.push(alt);
  return lines;
}

export function explainIntMul(x: number, y: number): string[] {
  const lines: string[] = [];
  const px = placeParts(x);
  const py = placeParts(y);
  // Split the factor with more non-zero digits; multiply each part by the other factor.
  const splitY = py.length > px.length || (py.length === px.length && y >= x);
  const m = splitY ? x : y;
  const split = splitY ? y : x;
  const parts = splitY ? py : px;
  const head = `${x} × ${y}`;
  if (parts.length <= 1) {
    lines.push(`${head} = ${x * y}`);
  } else if (placeParts(m).length === 1) {
    lines.push(`${head}${ARROW}${parts.map((p) => m * p).join(' + ')} = ${x * y}`);
  } else {
    lines.push(
      `${head}${ARROW}${parts.map((p) => `${m} × ${p} = ${m * p}`).join(', ')}${ARROW}${parts
        .map((p) => m * p)
        .join(' + ')} = ${x * y}`,
    );
  }

  // Shortcuts worth knowing.
  if (parts.length > 1) {
    const unit = 10 ** (String(split).length - 1);
    const up = Math.ceil(split / unit) * unit;
    const diff = up - split;
    if (diff > 0 && diff <= 0.2 * unit) {
      lines.push(`Round up: ${m} × ${up} − ${m} × ${diff} = ${m * up} − ${m * diff} = ${x * y}`);
    }
  }
  if (x === y && x > 10 && x % 10 !== 0) {
    const d = Math.min(x % 10, 10 - (x % 10));
    lines.push(`Square trick: (${x - d}) × (${x + d}) + ${d}² = ${(x - d) * (x + d)} + ${d * d} = ${x * x}`);
  }
  const other = (k: number) => (x === k ? y : y === k ? x : null);
  const n11 = other(11);
  if (n11 !== null && n11 !== 11) lines.push(`× 11: ${n11} × 10 + ${n11} = ${n11 * 10} + ${n11} = ${n11 * 11}`);
  const n5 = other(5);
  if (n5 !== null && n5 > 9) lines.push(`× 5: ${n5} × 10 ÷ 2 = ${n5 * 10} ÷ 2 = ${n5 * 5}`);
  const n25 = other(25);
  if (n25 !== null && n25 !== 25) lines.push(`× 25: ${n25} × 100 ÷ 4 = ${n25 * 100} ÷ 4 = ${n25 * 25}`);
  const n125 = other(125);
  if (n125 !== null) lines.push(`× 125: ${n125} × 1000 ÷ 8 = ${n125 * 1000} ÷ 8 = ${n125 * 125}`);
  const near = (v: number) => v >= 89 && v <= 111 && v !== 100;
  if (near(x) && near(y) && x !== y) {
    const a = x - 100;
    const b = y - 100;
    const base = x + b;
    const tail = a * b;
    lines.push(
      `Near 100: ${x} ${b < 0 ? '−' : '+'} ${Math.abs(b)} = ${base}${ARROW}${base * 100} ${tail < 0 ? '−' : '+'} ${Math.abs(a)} × ${Math.abs(b)} = ${x * y}`,
    );
  }
  return lines;
}

export function explainIntDiv(a: number, b: number): string[] {
  const q = rat(a, b);
  if (!isInt(q)) {
    if (!terminates(q)) return [`${a} ÷ ${b} = ${toFrac(q)}`];
    const p = decimalPlaces(q);
    const scaled = q.n * (10 ** p / q.d);
    return [
      `Scale up so it divides evenly: ${a * 10 ** p} ÷ ${b} = ${scaled}`,
      `Shift back ${p} place${p > 1 ? 's' : ''}: ${a} ÷ ${b} = ${toDecimal(q)}`,
    ];
  }
  const parts = placeParts(q.n);
  const lines = [`Think of it as ${b} × ? = ${a}`];
  if (parts.length > 1) {
    lines.push(
      `${a} ÷ ${b}${ARROW}${parts.map((p) => `${b} × ${p} = ${b * p}`).join(', ')}${ARROW}${parts.join(' + ')} = ${q.n}`,
    );
  } else {
    lines.push(`${b} × ${q.n} = ${a}, so ${a} ÷ ${b} = ${q.n}`);
  }
  return lines;
}

function explainInt(op: BinOp, x: number, y: number): string[] {
  if (op === 'add') return explainIntAdd(x, y);
  if (op === 'sub') return explainIntSub(x, y);
  if (op === 'mul') return explainIntMul(x, y);
  return explainIntDiv(x, y);
}

const pad = (r: Rat, places: number): string => {
  const s = toDecimal(r);
  const have = s.includes('.') ? s.length - s.indexOf('.') - 1 : 0;
  if (places === 0) return s;
  return (have === 0 ? s + '.' : s) + '0'.repeat(places - have);
};

function explainDecimal(op: BinOp, a: Rat, b: Rat): string[] {
  const pa = decimalPlaces(a);
  const pb = decimalPlaces(b);
  const c = applyOp(op, a, b);
  const A = fmtRat(a, 'dec');
  const B = fmtRat(b, 'dec');
  const C = terminates(c) ? fmtRat(c, 'dec') : toFrac(c);
  const places = (n: number) => `${n} place${n === 1 ? '' : 's'}`;
  if (op === 'add' || op === 'sub') {
    const P = Math.max(pa, pb);
    const ia = a.n * (10 ** P / a.d);
    const ib = b.n * (10 ** P / b.d);
    return [
      `Line up the decimal points: ${pad(a, P)} ${SYM[op]} ${pad(b, P)}`,
      `Or scale to whole numbers (× ${10 ** P}):`,
      ...explainInt(op, ia, ib),
      `Shift back ${places(P)}: ${A} ${SYM[op]} ${B} = ${C}`,
    ];
  }
  if (op === 'mul') {
    const ia = a.n * (10 ** pa / a.d);
    const ib = b.n * (10 ** pb / b.d);
    return [
      `Ignore the decimal points: ${ia} × ${ib}`,
      ...explainIntMul(ia, ib),
      `Put back ${pa && pb ? `${pa} + ${pb} = ` : ''}${places(pa + pb)}: ${A} × ${B} = ${C}`,
    ];
  }
  const lines: string[] = [];
  let x = a;
  let y = b;
  if (pb > 0) {
    x = mul(a, rat(10 ** pb));
    y = mul(b, rat(10 ** pb));
    lines.push(`Make the divisor whole (× ${10 ** pb} on both): ${A} ÷ ${B} = ${fmtRat(x, 'dec')} ÷ ${fmtRat(y, 'dec')}`);
  }
  const px = decimalPlaces(x);
  if (px > 0 && px !== Infinity && terminates(c)) {
    const ix = x.n * (10 ** px / x.d);
    const q = div(rat(ix), y);
    lines.push(`Ignore the decimal point: ${ix} ÷ ${y.n} = ${terminates(q) ? toDecimal(q) : toFrac(q)}`);
    lines.push(`Shift back ${places(px)}: ${C}`);
  } else if (isInt(x) && isInt(y)) {
    lines.push(...explainIntDiv(x.n, y.n));
  }
  lines.push(`Check: ${B} × ${C} = ${A}`);
  return lines;
}

function explainFraction(op: BinOp, a: Rat, b: Rat): string[] {
  const c = applyOp(op, a, b);
  const A = fmtRat(a, 'frac');
  const B = fmtRat(b, 'frac');
  const C = fmtRat(c, 'frac');
  const raw = (n: number, d: number) => `${num(n)}/${d}`;
  if (op === 'add' || op === 'sub') {
    const L = lcm(a.d, b.d);
    const n1 = a.n * (L / a.d);
    const n2 = b.n * (L / b.d);
    const rn = op === 'add' ? n1 + n2 : n1 - n2;
    let s = `${A} ${SYM[op]} ${B}`;
    if (a.d !== b.d) s += `${ARROW}${raw(n1, L)} ${SYM[op]} ${raw(n2, L)}`;
    s += ` = ${raw(rn, L)}`;
    if (raw(rn, L) !== C) s += ` = ${C}`;
    const lines = [s];
    if (a.d !== b.d) lines.push(`Common denominator: the lowest common multiple of ${a.d} and ${b.d} is ${L}`);
    return lines;
  }
  const lines: string[] = [];
  let x = a;
  let y = b;
  let head = `${A} × ${B}`;
  if (op === 'div') {
    y = rat(b.d, b.n);
    head = `${A} ÷ ${B}${ARROW}flip and multiply: ${A} × ${fmtRat(y, 'frac')}`;
  }
  const rn = x.n * y.n;
  const rd = x.d * y.d;
  let s = `${head}${ARROW}(${x.n} × ${y.n})/(${x.d} × ${y.d}) = ${raw(rn, rd)}`;
  if (raw(rn, rd) !== C) s += ` = ${C}`;
  lines.push(s);
  if (gcd(rn, rd) > 1) lines.push('Faster: cancel common factors across the fractions before multiplying.');
  return lines;
}

function explainBinary(op: BinOp, a: Rat, b: Rat, form: 'dec' | 'frac'): string[] {
  if (form === 'frac') return explainFraction(op, a, b);
  if (isInt(a) && isInt(b)) return explainInt(op, a.n, b.n);
  return explainDecimal(op, a, b);
}

function explainConv(p: Problem): string[] {
  const ex = p.exact;
  if (!ex) return [];
  const unit = rat(1, ex.d);
  const unitText = terminates(unit) ? toDecimal(unit) : toDecimal(roundTo(unit, 4)) + '…';
  const eqs = terminates(ex) ? '=' : '≈';
  const dec = toDecimal(terminates(ex) ? ex : roundTo(ex, 3));
  const f = toFrac(ex);
  if (p.op === 'toDec') {
    return ex.n === 1
      ? [`${f} ${eqs} ${dec} (worth memorising)`]
      : [`${f} = ${ex.n} × 1/${ex.d} ${eqs} ${ex.n} × ${unitText} ${eqs} ${dec}`];
  }
  return ex.n === 1
    ? [`${dec} ${eqs} ${f} (worth memorising)`]
    : [`${dec} ${eqs} ${ex.n} × ${unitText}, and ${unitText} is 1/${ex.d}${ARROW}${f}`];
}

function explainPercent(p: Problem): string[] {
  let m = /^(\d+)% of (\d+)$/.exec(p.text);
  if (m) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    const ten = rat(y, 10);
    const one = rat(y, 100);
    const t = Math.floor(x / 10);
    const o = x % 10;
    const lines = [`10% of ${y} = ${toDecimal(ten)}, 1% = ${toDecimal(one)}`];
    const bits: string[] = [];
    if (t) bits.push(`${t} × ${toDecimal(ten)}`);
    if (o) bits.push(`${o} × ${toDecimal(one)}`);
    const vals: string[] = [];
    if (t) vals.push(toDecimal(mul(ten, rat(t))));
    if (o) vals.push(toDecimal(mul(one, rat(o))));
    lines.push(`${x}% = ${bits.join(' + ')}${vals.length > 1 ? ` = ${vals.join(' + ')}` : ''} = ${p.answerText}`);
    if (o >= 8 && t < 9) {
      const up = (t + 1) * 10;
      lines.push(
        `Round up: ${up}% − ${10 - o}% = ${toDecimal(mul(ten, rat(t + 1)))} − ${toDecimal(mul(one, rat(10 - o)))} = ${p.answerText}`,
      );
    }
    return lines;
  }
  m = /^% change: (\d+) → (\d+)$/.exec(p.text);
  if (m) {
    const from = Number(m[1]);
    const to = Number(m[2]);
    const f = rat(to - from, from);
    return [
      `Change ÷ original: (${to} − ${from}) / ${from} = ${num(to - from)}/${from}${f.d !== from ? ` = ${fmtRat(f, 'frac')}` : ''} = ${p.answerText}`,
    ];
  }
  m = /^(\d+) is what % of (\d+)$/.exec(p.text);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const f = rat(a, b);
    return [`${a}/${b}${f.d !== b ? ` = ${toFrac(f)}` : ''} = ${p.answerText}`];
  }
  return [];
}

/** Worked steps for a problem. Empty when there is nothing useful to say. */
export function explain(p: Problem): string[] {
  if (p.type === 'fracConv') return explainConv(p);
  if (p.type === 'percent') return explainPercent(p);
  if (p.type === 'squares') {
    const n = Number(p.text.replace('²', ''));
    return explainIntMul(n, n);
  }
  const bin = p.operands ? { operands: p.operands, missing: p.missing } : parseBinary(p.text);
  if (!bin) return [];
  const { a, b, c, op, form } = bin.operands;
  if (!bin.missing) return explainBinary(op, a, b, form);

  // Missing operand: rearrange first, then solve the rearranged problem.
  const f = (r: Rat) => fmtRat(r, form);
  let inv: BinOp;
  let x: Rat;
  let y: Rat;
  if (bin.missing === 'a') {
    inv = op === 'add' ? 'sub' : op === 'sub' ? 'add' : op === 'mul' ? 'div' : 'mul';
    [x, y] = [c, b];
  } else if (op === 'add' || op === 'mul') {
    inv = op === 'add' ? 'sub' : 'div';
    [x, y] = [c, a];
  } else {
    inv = op; // a − ? = c  ->  ? = a − c ;  a ÷ ? = c  ->  ? = a ÷ c
    [x, y] = [a, c];
  }
  const answer = bin.missing === 'a' ? a : b;
  const lines = [`Rearrange: ? = ${f(x)} ${SYM[inv]} ${f(y)}`];
  if (x.n >= 0 && y.n > 0 && (inv !== 'sub' || sub(x, y).n >= 0 || form === 'dec')) {
    lines.push(...explainBinary(inv, x, y, form));
  }
  lines.push(`? = ${f(answer)}`);
  return lines;
}
