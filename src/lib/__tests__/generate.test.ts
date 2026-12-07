import { describe, expect, it } from 'vitest';
import { checkAnswer, parseAnswer } from '../answer';
import { makeOptions } from '../distractors';
import { withSeparators } from '../format';
import { COMMON_FRACTIONS, MUL_SPECIAL, PCT_BASES, generateStrict, specFromBucket } from '../generate';
import {
  CUSTOM_PRESETS, LEARN_MIX, TEST_DEFAULTS, TEST_PRESETS, WEAK_CATALOGUE, ZETA_PRESETS, addSub, decimal,
  fracConv, fraction, intDiv, intMul, percent, squares, testConfig, timesTable,
} from '../presets';
import { decimalPlaces, eq, gcd, rat, roundTo, toDecimal } from '../rat';
import { seeded } from '../rng';
import { createSource } from '../session';
import type { GenSpec, Problem } from '../types';
import { fromRat, parseTok, places, verify, type Checked } from './helpers';

const N = 1000;
const STRICT = { requireLowestTerms: true };

/** Checks that apply to every problem of every type. */
function common(p: Problem): Checked {
  const checked = verify(p); // answer is provably correct
  // The canonical answer text parses back to the answer and is accepted as correct.
  const parsed = parseAnswer(p.answerText);
  expect(parsed, p.text).not.toBeNull();
  expect(eq(parsed!.value, p.answer), p.text).toBe(true);
  expect(checkAnswer(p, p.answerText, STRICT), p.text).toBe(true);
  // Fraction answers are in lowest terms.
  if (p.form === 'frac') {
    const m = /^(\d+)(?:\/(\d+))?$/.exec(p.answerText);
    expect(m, p.answerText).not.toBeNull();
    if (m![2]) {
      expect(gcd(Number(m![1]), Number(m![2])), p.answerText).toBe(1);
      expect(Number(m![2])).toBeGreaterThan(1);
    }
  }
  expect(p.answer.n, p.text).not.toBe(0);
  return checked;
}

/** No x0, x1, +0, a − a, ÷1. */
function nonTrivial(p: Problem, checked: Checked, allowTens = true) {
  const o = p.operands!;
  expect(o.a.n, p.text).not.toBe(0);
  expect(o.b.n, p.text).not.toBe(0);
  if (o.op === 'mul' || o.op === 'div') {
    for (const v of [o.a, o.b]) expect(eq(v, rat(1)), p.text).toBe(false);
    expect(eq(o.c, rat(1)), p.text).toBe(false);
  }
  if (o.op === 'sub') expect(eq(o.a, o.b), p.text).toBe(false);
  if (!allowTens && o.op === 'mul') {
    for (const v of [o.a, o.b]) expect(v.d === 1 && v.n % 10 === 0, p.text).toBe(false);
  }
  expect(checked.tokens.length).toBeGreaterThan(0);
}

/** Four distinct options, exactly one correct, in the reported position. */
function checkOptions(p: Problem, rng: () => number): number {
  const { options, correctIndex } = makeOptions(p, rng);
  expect(options, p.text).toHaveLength(4);
  expect(new Set(options.map((o) => o.text)).size, p.text + ' ' + options.map((o) => o.text)).toBe(4);
  expect(options[correctIndex].text).toBe(p.answerText);
  options.forEach((o, i) => {
    const isAnswer = eq(o.value, p.answer);
    expect(isAnswer, `${p.text}: option ${o.text}`).toBe(i === correctIndex);
    expect(checkAnswer(p, o.text, { requireLowestTerms: false }), `${p.text}: option ${o.text}`).toBe(i === correctIndex);
    for (let j = 0; j < i; j++) expect(eq(o.value, options[j].value), p.text).toBe(false);
    if (p.answer.n > 0) expect(o.value.n, `${p.text}: option ${o.text}`).toBeGreaterThan(0);
    if (p.form === 'frac' && o.value.d !== 1) {
      const [n, d] = o.text.split('/').map(Number);
      expect(gcd(n, d), o.text).toBe(1);
    }
  });
  return correctIndex;
}

function run(spec: GenSpec, seed: number, missingRate: number, each: (p: Problem, c: Checked) => void) {
  const rng = seeded(seed);
  const positions = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const p = generateStrict(spec, rng, missingRate);
    const c = common(p);
    each(p, c);
    positions[checkOptions(p, rng)]++;
  }
  // The correct option's position is random: each slot gets a fair share.
  for (const count of positions) expect(count).toBeGreaterThan(N * 0.18);
}

const digits = (tok: string) => tok.replace(/^[−-]/, '').length;
const intTok = (tok: string) => Number(tok.replace('−', '-'));

describe('integer add/subtract', () => {
  it('mismatched digit lengths, positive results', () => {
    run(addSub([4, 5], [2, 3]), 1, 0, (p, c) => {
      nonTrivial(p, c);
      expect(p.type).toBe('intAddSub');
      const [a, b] = c.tokens;
      if (p.op === 'add') {
        expect(digits(a)).toBeGreaterThanOrEqual(4);
        expect(digits(a)).toBeLessThanOrEqual(5);
        expect(digits(b)).toBeGreaterThanOrEqual(2);
        expect(digits(b)).toBeLessThanOrEqual(3);
      }
      expect(p.answer.n).toBeGreaterThan(0);
      expect(p.answer.d).toBe(1);
    });
  });
  it('every digit count 1-6 for each operand', () => {
    for (let da = 1; da <= 6; da++)
      for (let db = 1; db <= 6; db++) {
        const rng = seeded(da * 10 + db);
        for (let i = 0; i < 40; i++) {
          const p = generateStrict(addSub([da, da], [db, db], true, false), rng);
          const c = common(p);
          expect(digits(c.tokens[0])).toBe(da);
          expect(digits(c.tokens[1])).toBe(db);
        }
      }
  });
  it('negative results only when allowed', () => {
    let negatives = 0;
    run({ kind: 'intAddSub', a: [2, 2], b: [2, 3], add: false, sub: true, allowNegative: true }, 2, 0, (p, c) => {
      nonTrivial(p, c);
      if (p.answer.n < 0) {
        negatives++;
        expect(p.answerText.startsWith('−')).toBe(true);
        expect(checkAnswer(p, String(p.answer.n), STRICT)).toBe(true); // "-12" typed with ASCII minus
      }
    });
    expect(negatives).toBeGreaterThan(100);
  });
  it('missing operand', () => {
    run(addSub([3, 4], [2, 3]), 3, 1, (p, c) => {
      nonTrivial(p, c);
      expect(p.missing).not.toBeNull();
      expect(p.text).toMatch(/\?/);
      expect(p.bucket.endsWith('|m')).toBe(true);
    });
  });
});

describe('integer multiply', () => {
  const cases: [number, number][] = [[1, 2], [2, 2], [3, 1], [3, 2]];
  for (const [da, db] of cases) {
    it(`${da}x${db} digits, never x0/x1/x10`, () => {
      run(intMul([da, da], [db, db]), 10 + da * 3 + db, 0, (p, c) => {
        nonTrivial(p, c, false);
        expect(digits(c.tokens[0])).toBe(da);
        expect(digits(c.tokens[1])).toBe(db);
      });
    });
  }
  const special = (over: Partial<Extract<GenSpec, { kind: 'intMul' }>>): GenSpec => ({
    ...(intMul([2, 2], [1, 1]) as Extract<GenSpec, { kind: 'intMul' }>),
    base: false,
    ...over,
  });
  it('squares set', () => {
    run(special({ squares: true }), 20, 0, (p, c) => {
      nonTrivial(p, c, false);
      const [a, b] = c.tokens.map(intTok);
      expect(a).toBe(b);
      expect(a).toBeGreaterThanOrEqual(MUL_SPECIAL.squares[0]);
      expect(a).toBeLessThanOrEqual(MUL_SPECIAL.squares[1]);
    });
  });
  it('x11 set', () => {
    run(special({ x11: true }), 21, 0, (p, c) => {
      nonTrivial(p, c, false);
      const [a, b] = c.tokens.map(intTok);
      expect(a === 11 || b === 11).toBe(true);
      const other = a === 11 ? b : a;
      expect(other).toBeGreaterThanOrEqual(11);
      expect(other).toBeLessThanOrEqual(99);
    });
  });
  it('near-100 pairs', () => {
    run(special({ near100: true }), 22, 0, (p, c) => {
      nonTrivial(p, c, false);
      for (const v of c.tokens.map(intTok)) {
        expect(v).toBeGreaterThanOrEqual(MUL_SPECIAL.near100[0]);
        expect(v).toBeLessThanOrEqual(MUL_SPECIAL.near100[1]);
        expect(v).not.toBe(100);
      }
    });
  });
  it('x5 / x25 / x125', () => {
    run(special({ x5: true }), 23, 0, (p, c) => {
      nonTrivial(p, c, false);
      const [a, b] = c.tokens.map(intTok);
      expect([5, 25, 125].includes(a) || [5, 25, 125].includes(b)).toBe(true);
    });
  });
  it('missing operand', () => {
    run(intMul([2, 3], [1, 2]), 24, 1, (p, c) => {
      nonTrivial(p, c, false);
      expect(p.missing).not.toBeNull();
    });
  });
});

describe('integer divide', () => {
  it('whole answers by default', () => {
    run(intDiv([1, 2], [1, 3]), 30, 0, (p, c) => {
      nonTrivial(p, c);
      expect(p.answer.d).toBe(1);
      const [, divisor] = c.tokens;
      expect(digits(divisor)).toBeLessThanOrEqual(2);
      expect(intTok(divisor) % 10).not.toBe(0);
      expect(String(p.answer.n).length).toBeLessThanOrEqual(3);
    });
  });
  for (const pl of [1, 2] as const) {
    it(`answers with up to ${pl} decimal place(s)`, () => {
      run(intDiv([1, 2], [1, 2], pl), 31 + pl, 0, (p, c) => {
        nonTrivial(p, c);
        const dp = decimalPlaces(p.answer);
        expect(dp).toBeGreaterThanOrEqual(1);
        expect(dp).toBeLessThanOrEqual(pl);
        for (const t of c.tokens) expect(places(t)).toBe(0); // dividend and divisor are whole
      });
    });
  }
  it('missing operand', () => {
    run(intDiv([1, 1], [2, 2]), 34, 1, (p, c) => nonTrivial(p, c));
  });
});

describe('decimals', () => {
  for (const pl of [1, 2, 3] as const) {
    for (const maxWhole of [10, 100, 1000]) {
      it(`all four operations terminate within ${pl} place(s), magnitude under ${maxWhole}`, () => {
        const seenOps = new Set<string>();
        run(decimal(['add', 'sub', 'mul', 'div'], pl, maxWhole), 40 + pl * 7 + maxWhole, 0, (p, c) => {
          nonTrivial(p, c, false);
          seenOps.add(p.op);
          expect(decimalPlaces(p.answer), p.text).toBeLessThanOrEqual(pl);
          for (const t of c.tokens) expect(places(t), p.text).toBeLessThanOrEqual(pl);
          expect([...c.tokens, p.answerText].some((t) => t.includes('.')), p.text).toBe(true);
          expect(p.answer.n).toBeGreaterThan(0);
          // Magnitude: the operands you are given stay under maxWhole (dividends are products).
          const operands = p.op === 'div' ? [c.tokens[1]] : c.tokens.slice(0, 2);
          for (const t of operands) expect(Number(t), p.text).toBeLessThan(maxWhole);
        });
        expect(seenOps.size).toBe(4);
      });
    }
  }
  it('missing operand, e.g. 66 × ? = 138.6', () => {
    run(decimal(['add', 'sub', 'mul', 'div'], 2, 100), 49, 1, (p, c) => {
      nonTrivial(p, c, false);
      expect(p.missing).not.toBeNull();
      expect(decimalPlaces(p.answer)).toBeLessThanOrEqual(2);
      for (const t of c.tokens) expect(places(t)).toBeLessThanOrEqual(2);
    });
  });
});

describe('fractions', () => {
  const denoms = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  it('arithmetic: operands from the denominator set, answers in lowest terms', () => {
    const seenOps = new Set<string>();
    run(fraction(), 50, 0, (p, c) => {
      nonTrivial(p, c);
      seenOps.add(p.op);
      expect(p.form).toBe('frac');
      for (const t of c.tokens) {
        const [n, d] = t.split('/').map(Number);
        expect(denoms).toContain(d);
        expect(gcd(n, d)).toBe(1);
        expect(n).toBeLessThan(d);
      }
      expect(p.answer.n).toBeGreaterThan(0);
    });
    expect(seenOps.size).toBe(4);
  });
  it('custom denominator set', () => {
    run(fraction(['add', 'mul'], [3, 7]), 51, 0, (_p, c) => {
      for (const t of c.tokens) expect([3, 7]).toContain(Number(t.split('/')[1]));
    });
  });
  it('missing operand', () => {
    run(fraction(), 52, 1, (p, c) => {
      nonTrivial(p, c);
      expect(p.missing).not.toBeNull();
    });
  });
  it('un-simplified typed answers are rejected only when lowest terms are required', () => {
    const p = generateStrict(fraction(['add'], [4]), seeded(1)); // k/4 + k/4
    const { n, d } = p.answer;
    const unsimplified = `${n * 2}/${d * 2}`;
    expect(checkAnswer(p, unsimplified, { requireLowestTerms: true })).toBe(false);
    expect(checkAnswer(p, unsimplified, { requireLowestTerms: false })).toBe(true);
  });
});

describe('fraction <-> decimal conversion', () => {
  it('covers 1/2 .. 1/12 and their multiples', () => {
    expect(COMMON_FRACTIONS.some((f) => f.n === 3 && f.d === 8)).toBe(true);
    expect(COMMON_FRACTIONS.some((f) => f.n === 5 && f.d === 6)).toBe(true);
    for (let d = 2; d <= 12; d++) expect(COMMON_FRACTIONS.some((f) => f.n === 1 && f.d === d)).toBe(true);
    for (const f of COMMON_FRACTIONS) expect(gcd(f.n, f.d)).toBe(1);
  });
  it('3-place rounding never makes two common fractions look the same', () => {
    const shown = COMMON_FRACTIONS.map((f) => toDecimal(roundTo(f, 3)));
    expect(new Set(shown).size).toBe(COMMON_FRACTIONS.length);
  });
  it('fraction -> decimal', () => {
    let approx = 0;
    run(fracConv(true, false), 60, 0, (p) => {
      expect(p.op).toBe('toDec');
      expect(p.form).toBe('dec');
      expect(decimalPlaces(p.answer)).toBeLessThanOrEqual(3);
      if (p.approx) {
        approx++;
        expect(p.text).toMatch(/\(3 dp\)$/);
        // Typing the rounded or the truncated 3-place value is accepted; 2 places is not.
        for (const alt of p.accept ?? []) expect(checkAnswer(p, toDecimal(alt), STRICT)).toBe(true);
        // 1/11 is the one exception: truncated to 3 places it is 0.090, which is 0.09.
        if (p.text !== '1/11 as a decimal (3 dp)') expect(checkAnswer(p, p.answerText.slice(0, -1), STRICT)).toBe(false);
      }
    });
    expect(approx).toBeGreaterThan(200);
  });
  it('decimal -> fraction', () => {
    run(fracConv(false, true), 61, 0, (p) => {
      expect(p.op).toBe('toFrac');
      expect(p.form).toBe('frac');
      expect(p.answer.d).toBeLessThanOrEqual(12);
      expect(checkAnswer(p, toDecimal(roundTo(p.answer, 3)), STRICT)).toBe(false); // must answer as a fraction
    });
  });
});

describe('percentages', () => {
  it('X% of Y, percent change, what percent', () => {
    const seen = new Set<string>();
    run(percent(), 70, 0, (p, c) => {
      seen.add(p.op);
      expect(decimalPlaces(p.answer), p.text).toBeLessThanOrEqual(1);
      const nums = c.tokens.map(Number);
      if (p.op === 'pctOf') {
        expect(nums[0]).toBeGreaterThanOrEqual(2);
        expect(nums[0]).toBeLessThanOrEqual(99);
        expect(nums[0]).not.toBe(10);
        expect(nums[1]).toBeLessThanOrEqual(9990);
      } else if (p.op === 'pctChange') {
        expect(PCT_BASES).toContain(nums[0]);
        expect(nums[1]).toBeGreaterThan(0);
        expect(nums[1]).not.toBe(nums[0]);
        expect(p.answerText.endsWith('%')).toBe(true);
        expect(checkAnswer(p, String(p.answer.n), STRICT)).toBe(true); // "%" is optional when typing
      } else {
        expect(PCT_BASES).toContain(nums[1]);
        expect(nums[0]).not.toBe(nums[1]);
      }
    });
    expect(seen).toEqual(new Set(['pctOf', 'pctChange', 'whatPct']));
  });
});

describe('quick types', () => {
  it('times tables 2-12, no x10 unless enabled', () => {
    run(timesTable(), 80, 0, (p, c) => {
      nonTrivial(p, c, false);
      for (const v of c.tokens.map(intTok)) {
        expect(v).toBeGreaterThanOrEqual(2);
        expect(v).toBeLessThanOrEqual(12);
      }
    });
    let tens = 0;
    run({ kind: 'timesTable', a: [2, 12], b: [2, 12], allowTens: true }, 81, 0, (p, c) => {
      if (c.tokens.includes('10')) tens++;
      expect(p.type).toBe('timesTable');
    });
    expect(tens).toBeGreaterThan(0);
  });
  it('squares up to 30', () => {
    run(squares(), 82, 0, (_p, c) => {
      const n = intTok(c.tokens[0]);
      expect(n).toBeGreaterThanOrEqual(2);
      expect(n).toBeLessThanOrEqual(30);
      expect(n % 10).not.toBe(0);
    });
  });
});

describe('Zetamac', () => {
  const zetaSpec = (id: string) => ZETA_PRESETS.find((p) => p.id === id)!.config.mix[0].spec;
  it('default: add (2-100)+(2-100), sub reversed, mul (2-12)x(2-100), div reversed', () => {
    const seen = new Set<string>();
    run(zetaSpec('zeta-default'), 90, 0, (p, c) => {
      seen.add(p.op);
      const [a, b] = c.tokens.map(intTok);
      const ans = p.answer.n;
      expect(p.answer.d).toBe(1);
      const in2to100 = (v: number) => v >= 2 && v <= 100;
      if (p.op === 'add') expect(in2to100(a) && in2to100(b)).toBe(true);
      if (p.op === 'sub') {
        expect(in2to100(b) && in2to100(ans)).toBe(true); // (x + y) − x = y
        expect(ans).toBeGreaterThan(0);
      }
      if (p.op === 'mul') expect(a >= 2 && a <= 12 && in2to100(b)).toBe(true);
      if (p.op === 'div') expect(b >= 2 && b <= 12 && in2to100(ans)).toBe(true); // (x × y) ÷ x = y
    });
    expect(seen.size).toBe(4);
  });
  it('stage and multiplication presets stay in range', () => {
    const between = (v: number, lo: number, hi: number) => v >= lo && v <= hi;
    run(zetaSpec('zeta-stage1'), 91, 0, (p, c) => {
      expect(p.op).toBe('add');
      for (const v of c.tokens.map(intTok)) expect(between(v, 10, 99)).toBe(true);
    });
    run(zetaSpec('zeta-stage1.5'), 92, 0, (p, c) => {
      expect(p.op).toBe('sub');
      expect(between(intTok(c.tokens[1]), 10, 99) && between(p.answer.n, 10, 99)).toBe(true);
    });
    run(zetaSpec('zeta-stage3'), 93, 0, (p, c) => {
      const [a, b] = c.tokens.map(intTok);
      if (p.op === 'add') expect(between(a, 100, 999) && between(b, 10, 99)).toBe(true);
      else expect(between(b, 100, 999) && between(p.answer.n, 10, 99)).toBe(true);
    });
    run(zetaSpec('zeta-stage4'), 94, 0, (p, c) => {
      const [a, b] = c.tokens.map(intTok);
      if (p.op === 'add') expect(between(a, 100, 999) && between(b, 100, 999)).toBe(true);
    });
    run(zetaSpec('zeta-m1'), 95, 0, (p, c) => {
      const [a, b] = c.tokens.map(intTok);
      expect(p.op).toBe('mul');
      expect(between(a, 2, 9) && between(b, 10, 99)).toBe(true);
    });
    run(zetaSpec('zeta-m3'), 96, 0, (_p, c) => {
      for (const v of c.tokens.map(intTok)) expect(between(v, 10, 99)).toBe(true);
    });
  });
});

describe('presets and sessions', () => {
  it('every shipped preset generates valid problems with valid options', () => {
    const mixes = [
      ...ZETA_PRESETS.map((p) => p.config),
      ...CUSTOM_PRESETS.map((p) => p.config),
      ...TEST_PRESETS.map((t) => testConfig(t, TEST_DEFAULTS)),
      { mix: LEARN_MIX, missingRate: 0 },
      { mix: WEAK_CATALOGUE, missingRate: 0.2 },
    ];
    mixes.forEach((cfg, k) => {
      const rng = seeded(500 + k);
      for (const entry of cfg.mix) {
        for (let i = 0; i < 150; i++) {
          const p = generateStrict(entry.spec, rng, cfg.missingRate);
          common(p);
          checkOptions(p, rng);
        }
      }
    });
  });
  it('Optiver mix: 80 questions, all four operations, about 25-30% missing operand', () => {
    const cfg = testConfig(TEST_PRESETS[0], TEST_DEFAULTS);
    expect(cfg.questionCount).toBe(80);
    expect(cfg.timeLimit).toBe(480);
    const next = createSource(cfg, seeded(7));
    let missing = 0;
    const ops = new Set<string>();
    const types = new Set<string>();
    const total = 4000;
    for (let i = 0; i < total; i++) {
      const p = next()!;
      if (p.missing) missing++;
      ops.add(p.op);
      types.add(p.type);
    }
    expect(missing / total).toBeGreaterThan(0.24);
    expect(missing / total).toBeLessThan(0.32);
    expect(ops).toEqual(new Set(['add', 'sub', 'mul', 'div']));
    expect(types.has('decimal') && types.has('fraction') && types.has('intAddSub')).toBe(true);
  });
  it('no problem repeats within a session', () => {
    for (const preset of [...ZETA_PRESETS, ...CUSTOM_PRESETS.filter((p) => !['c-tables', 'c-squares', 'c-fracconv'].includes(p.id))]) {
      const next = createSource(preset.config, seeded(11));
      const seen = new Set<string>();
      for (let i = 0; i < 150; i++) {
        const p = next()!;
        expect(seen.has(p.text), `${preset.name}: ${p.text}`).toBe(false);
        seen.add(p.text);
      }
    }
  });
  it('small problem spaces cycle through everything before repeating', () => {
    const cfg = CUSTOM_PRESETS.find((p) => p.id === 'c-squares')!.config;
    const next = createSource(cfg, seeded(3));
    const first = new Set<string>();
    for (let i = 0; i < 26; i++) first.add(next()!.text); // 2..29 without 10 and 20
    expect(first.size).toBe(26);
  });
  it('bucket keys round-trip to a spec that regenerates the same skill', () => {
    const rng = seeded(99);
    for (const entry of [...WEAK_CATALOGUE, ...CUSTOM_PRESETS.flatMap((p) => p.config.mix)]) {
      for (let i = 0; i < 60; i++) {
        const p = generateStrict(entry.spec, rng, 0.3);
        const found = specFromBucket(p.bucket);
        expect(found, p.bucket).not.toBeNull();
        expect(found!.missing).toBe(p.missing !== null);
        const again = generateStrict(found!.spec, rng, found!.missing ? 1 : 0);
        expect(again.bucket, p.text).toBe(p.bucket);
        common(again);
      }
    }
  });
});

describe('formatting', () => {
  it('thousands separators', () => {
    expect(withSeparators('5203 − 478')).toBe('5,203 − 478');
    expect(withSeparators('1005 − 37')).toBe('1,005 − 37');
    expect(withSeparators('? − 478 = 4725')).toBe('? − 478 = 4,725');
    expect(withSeparators('18% of 4250')).toBe('18% of 4,250');
    expect(withSeparators('1234567.8912')).toBe('1,234,567.8912');
    expect(withSeparators('999 + 0.0375')).toBe('999 + 0.0375');
  });
  it('the test checker itself rejects wrong answers', () => {
    const p = generateStrict(addSub([3, 3], [2, 2]), seeded(5));
    expect(() => verify({ ...p, answer: rat(p.answer.n + 1) })).toThrow();
    expect(fromRat(rat(6, 8))).toEqual(parseTok('3/4'));
  });
});
