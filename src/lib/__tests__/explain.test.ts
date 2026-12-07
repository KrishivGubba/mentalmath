import { describe, expect, it } from 'vitest';
import { explain, explainIntAdd, explainIntMul, explainIntSub, placeParts } from '../explain';
import { withSeparators } from '../format';
import { generateStrict, parseBinary, rebuildProblem } from '../generate';
import { CUSTOM_PRESETS, LEARN_MIX, WEAK_CATALOGUE } from '../presets';
import { seeded } from '../rng';
import { parseTok, qadd, qeq, qmul, qsub } from './helpers';

/** Every "x op y = z" fragment inside a step line must be true. */
function checkEquations(line: string) {
  const re = /(−?\d+(?:\.\d+)?) ([+−×]) (\d+(?:\.\d+)?) = (−?\d+(?:\.\d+)?)(?![\d/.])/g;
  for (const m of line.matchAll(re)) {
    if (m.index > 0 && '/×÷'.includes(line[m.index - 1])) continue;
    const before = line.slice(0, m.index);
    if (/[×÷+−] $/.test(before) || /\/$/.test(before)) continue; // middle of a longer expression
    const a = parseTok(m[1]);
    const b = parseTok(m[3]);
    const got = m[2] === '+' ? qadd(a, b) : m[2] === '−' ? qsub(a, b) : qmul(a, b);
    expect(qeq(got, parseTok(m[4])), `"${m[0]}" in "${line}"`).toBe(true);
  }
}

describe('worked steps', () => {
  it('subtraction, left to right and round-up', () => {
    const lines = explainIntSub(5203, 478).map(withSeparators);
    expect(lines[0]).toBe('5,203 − 478 → 5,203 − 400 = 4,803 → −70 = 4,733 → −8 = 4,725');
    expect(lines[1]).toBe('Round up: 5,203 − 500 = 4,703 → +22 = 4,725');
  });
  it('addition, left to right', () => {
    expect(explainIntAdd(5203, 478)[0]).toBe('5203 + 478 → 5203 + 400 = 5603 → +70 = 5673 → +8 = 5681');
    expect(explainIntAdd(37, 1005)[0]).toBe('1005 + 37 → 1005 + 30 = 1035 → +7 = 1042');
  });
  it('multiplication by parts', () => {
    expect(explainIntMul(7, 46)[0]).toBe('7 × 46 → 280 + 42 = 322');
    expect(explainIntMul(23, 46)[0]).toBe('23 × 46 → 23 × 40 = 920, 23 × 6 = 138 → 920 + 138 = 1058');
    expect(explainIntMul(97, 94).some((l) => l.includes('Near 100') && l.endsWith('= 9118'))).toBe(true);
    expect(explainIntMul(17, 17).some((l) => l.includes('14') && l.includes('20') && l.endsWith('= 289'))).toBe(true);
  });
  it('place parts', () => {
    expect(placeParts(478)).toEqual([400, 70, 8]);
    expect(placeParts(1005)).toEqual([1000, 5]);
  });
  it('decimals mention lining up the points or scaling to integers', () => {
    const p = rebuildProblem({ p: '3.5 + 2.25', t: 'decimal', o: 'add', b: 'decimal|add|2|10', a: '5.75', f: 'dec', u: '', c: 0, ms: 0 })!;
    const lines = explain(p);
    expect(lines[0]).toBe('Line up the decimal points: 3.50 + 2.25');
    expect(lines.some((l) => l.includes('scale to whole numbers'))).toBe(true);
    expect(lines[lines.length - 1]).toContain('= 5.75');
    const mul = rebuildProblem({ p: '0.6 × 1.2', t: 'decimal', o: 'mul', b: 'decimal|mul|2|10', a: '0.72', f: 'dec', u: '', c: 0, ms: 0 })!;
    const ml = explain(mul);
    expect(ml[0]).toBe('Ignore the decimal points: 6 × 12');
    expect(ml[ml.length - 1]).toBe('Put back 1 + 1 = 2 places: 0.6 × 1.2 = 0.72');
  });
  it('missing operand is rearranged first', () => {
    const bin = parseBinary('66 × ? = 138.6')!;
    expect(bin.missing).toBe('b');
    const p = rebuildProblem({ p: '66 × ? = 138.6', t: 'decimal', o: 'mul', b: 'decimal|mul|2|100|m', a: '2.1', f: 'dec', u: '', c: 0, ms: 0 })!;
    const lines = explain(p);
    expect(lines[0]).toBe('Rearrange: ? = 138.6 ÷ 66');
    expect(lines[lines.length - 1]).toBe('? = 2.1');
    const q = rebuildProblem({ p: '? − 478 = 4725', t: 'intAddSub', o: 'sub', b: 'intAddSub|sub|4|3|m', a: '5203', f: 'dec', u: '', c: 0, ms: 0 })!;
    expect(explain(q)[0]).toBe('Rearrange: ? = 4725 + 478');
  });
  it('every equation in every generated explanation is true, and the last value matches the answer', () => {
    const rng = seeded(42);
    const mixes = [...LEARN_MIX, ...WEAK_CATALOGUE, ...CUSTOM_PRESETS.flatMap((p) => p.config.mix)];
    for (const entry of mixes) {
      for (let i = 0; i < 200; i++) {
        const p = generateStrict(entry.spec, rng, 0.3);
        const lines = explain(p);
        expect(lines.length, p.text).toBeGreaterThan(0);
        lines.forEach(checkEquations);
        if (p.type === 'intAddSub' && !p.missing) {
          expect(lines[0].endsWith(`= ${p.answerText}`), `${p.text}: ${lines[0]}`).toBe(true);
        }
        if (p.type === 'intMul' && !p.missing) {
          for (const l of lines) expect(l.endsWith(`= ${p.answerText}`), `${p.text}: ${l}`).toBe(true);
        }
        if (p.missing) expect(lines[lines.length - 1]).toBe(`? = ${p.answerText}`);
      }
    }
  });
});
