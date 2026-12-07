import { describe, expect, it } from 'vitest';
import { checkAnswer, parseAnswer } from '../answer';
import { rat } from '../rat';
import type { Problem } from '../types';

const val = (s: string) => parseAnswer(s)?.value ?? null;
const prob = (over: Partial<Problem>): Problem => ({
  text: '',
  type: 'decimal',
  op: 'add',
  bucket: '',
  answer: rat(1, 2),
  answerText: '0.5',
  form: 'dec',
  missing: null,
  ...over,
});
const STRICT = { requireLowestTerms: true };

describe('parseAnswer', () => {
  it('treats equivalent decimal forms as equal', () => {
    expect(val('0.5')).toEqual(rat(1, 2));
    expect(val('.5')).toEqual(rat(1, 2));
    expect(val('0.50')).toEqual(rat(1, 2));
    expect(val(' 0.500 ')).toEqual(rat(1, 2));
    expect(val('5.')).toEqual(rat(5));
  });
  it('handles negatives, separators, percent signs and fractions', () => {
    expect(val('-12')).toEqual(rat(-12));
    expect(val('−12')).toEqual(rat(-12));
    expect(val('+15%')).toEqual(rat(15));
    expect(val('4,725')).toEqual(rat(4725));
    expect(val('3/4')).toEqual(rat(3, 4));
    expect(val('6/8')).toEqual(rat(3, 4));
    expect(val('1 1/6')).toEqual(rat(7, 6));
    expect(val('-1/2')).toEqual(rat(-1, 2));
  });
  it('rejects junk and incomplete input', () => {
    for (const s of ['', '-', '.', '3/', '/4', '3/0', '1.2.3', 'abc', '1/2/3', '--1']) expect(val(s), s).toBeNull();
  });
});

describe('checkAnswer', () => {
  it('decimal answers', () => {
    const p = prob({});
    for (const s of ['0.5', '.5', '0.50']) expect(checkAnswer(p, s, STRICT), s).toBe(true);
    for (const s of ['0.05', '5', '1/2', '0.51']) expect(checkAnswer(p, s, STRICT), s).toBe(false);
  });
  it('negative answers', () => {
    const p = prob({ answer: rat(-12), answerText: '−12' });
    expect(checkAnswer(p, '-12', STRICT)).toBe(true);
    expect(checkAnswer(p, '12', STRICT)).toBe(false);
  });
  it('fraction answers', () => {
    const p = prob({ answer: rat(3, 4), answerText: '3/4', form: 'frac' });
    expect(checkAnswer(p, '3/4', STRICT)).toBe(true);
    expect(checkAnswer(p, '6/8', STRICT)).toBe(false);
    expect(checkAnswer(p, '6/8', { requireLowestTerms: false })).toBe(true);
    expect(checkAnswer(p, '0.75', STRICT)).toBe(false);
    expect(checkAnswer(p, '4/3', STRICT)).toBe(false);
    const improper = prob({ answer: rat(7, 6), answerText: '7/6', form: 'frac' });
    expect(checkAnswer(improper, '7/6', STRICT)).toBe(true);
    expect(checkAnswer(improper, '1 1/6', STRICT)).toBe(true);
    const whole = prob({ answer: rat(2), answerText: '2', form: 'frac' });
    expect(checkAnswer(whole, '2', STRICT)).toBe(true);
    expect(checkAnswer(whole, '4/2', STRICT)).toBe(false);
  });
  it('rounded repeating decimals accept the truncated form too', () => {
    const p = prob({ answer: rat(667, 1000), answerText: '0.667', accept: [rat(666, 1000)], approx: true });
    expect(checkAnswer(p, '0.667', STRICT)).toBe(true);
    expect(checkAnswer(p, '.666', STRICT)).toBe(true);
    expect(checkAnswer(p, '0.67', STRICT)).toBe(false);
  });
});
