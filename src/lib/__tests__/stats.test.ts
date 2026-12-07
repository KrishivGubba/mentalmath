import { describe, expect, it } from 'vitest';
import { generateStrict } from '../generate';
import { seeded } from '../rng';
import { breakdown, bucketStats, buildWeakMix, linreg, quantile, recentMistakes, sessionsCsv, timeProfile, todaySummary } from '../stats';
import { describeSettings, settingsId, settingsJson } from '../settingsId';
import { summaryMarkdown } from '../summary';
import type { ProblemRecord, SessionRecord } from '../types';

const rec = (p: string, b: string, c: 0 | 1, ms: number, t: ProblemRecord['t'] = 'intAddSub', o: ProblemRecord['o'] = 'add'): ProblemRecord => ({
  p, t, o, b, a: '1', f: 'dec', u: c ? '1' : '2', c, ms,
});

const session = (id: string, date: string, problems: ProblemRecord[], score = 10): SessionRecord => ({
  id, date, mode: 'custom', presetId: 'x', presetName: 'X, "quoted"',
  settings: { input: 'typed', autoSubmit: false, timeLimit: 120, questionCount: null, penalty: 0, allowSkip: false, missingRate: 0, mix: [] },
  score, correct: problems.filter((r) => r.c).length, wrong: problems.filter((r) => !r.c).length, skipped: 0,
  attempted: problems.length, accuracy: problems.length ? problems.filter((r) => r.c).length / problems.length : 0,
  durationSec: 120, problems,
});

describe('stats', () => {
  it('linear trend', () => {
    expect(linreg([1])).toBeNull();
    const fit = linreg([27, 29, 31, 33])!;
    expect(fit.slope).toBeCloseTo(2);
    expect(fit.intercept).toBeCloseTo(27);
  });
  it('breakdown is sorted slowest first', () => {
    const s = session('a', '2026-11-30T10:00:00.000Z', [
      rec('1 + 1', 'intAddSub|add|1|1', 1, 1000),
      rec('5203 − 478', 'intAddSub|sub|4|3', 0, 9000, 'intAddSub', 'sub'),
      rec('5203 − 479', 'intAddSub|sub|4|3', 1, 7000, 'intAddSub', 'sub'),
    ]);
    const rows = breakdown([s]);
    expect(rows[0].label).toContain('subtract');
    expect(rows[0].avgMs).toBe(8000);
    expect(rows[0].accuracy).toBe(0.5);
    expect(rows[1].avgMs).toBe(1000);
  });
  it('weak spots weight slow and inaccurate skills highest and can be turned back into problems', () => {
    const fast = Array.from({ length: 20 }, (_, i) => rec(`a${i}`, 'intAddSub|add|2|2', 1, 1500));
    const slow = Array.from({ length: 20 }, (_, i) => rec(`b${i}`, 'intAddSub|sub|4|3', i % 2 ? 1 : 0, 6000, 'intAddSub', 'sub'));
    const fact = Array.from({ length: 6 }, (_, i) => rec(`c${i}`, 'timesTable|7|8', 0, 5000, 'timesTable', 'mul'));
    const stats = bucketStats([session('a', '2026-11-30T10:00:00.000Z', [...fast, ...slow, ...fact])]);
    expect(stats[0].bucket).not.toBe('intAddSub|add|2|2');
    expect(stats[stats.length - 1].bucket).toBe('intAddSub|add|2|2');
    const mix = buildWeakMix(stats);
    const rng = seeded(1);
    const texts = mix.slice(0, 3).map((e) => generateStrict(e.spec, rng, e.missing ?? 0).text);
    expect(texts).toContain('7 × 8');
    expect(mix.length).toBeGreaterThan(3); // exploration entries included
    expect(buildWeakMix([]).length).toBeGreaterThan(0); // works with no history
  });
  it('mistakes are newest first and de-duplicated', () => {
    const a = session('a', '2026-11-29T10:00:00.000Z', [rec('1 + 2', 'k', 0, 1), rec('3 + 4', 'k', 1, 1)]);
    const b = session('b', '2026-11-30T10:00:00.000Z', [rec('5 + 6', 'k', 0, 1), rec('1 + 2', 'k', 0, 1)]);
    expect(recentMistakes([a, b]).map((m) => m.rec.p)).toEqual(['1 + 2', '5 + 6']);
  });
  it('today summary only counts today', () => {
    const now = new Date(2026, 11, 1, 15, 0, 0);
    const today = session('a', new Date(2026, 11, 1, 9, 0, 0).toISOString(), [rec('1 + 2', 'k', 1, 1)], 55);
    const yesterday = session('b', new Date(2026, 10, 30, 9, 0, 0).toISOString(), [rec('1 + 2', 'k', 1, 1)], 99);
    const t = todaySummary([today, yesterday], now);
    expect(t.sessions).toBe(1);
    expect(t.byPreset[0].best).toBe(55);
  });
  it('CSV has a header, one row per session, and quotes fields', () => {
    const lines = sessionsCsv([session('a', '2026-11-30T10:00:00.000Z', [rec('1 + 2', 'k', 1, 1)])]).trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith('date,mode,preset,score')).toBe(true);
    expect(lines[1]).toContain('"X, ""quoted"""');
  });
  it('time profile bins every problem exactly once and isolates the long tail', () => {
    expect(timeProfile([])).toBeNull();
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    const rng = seeded(7);
    for (let round = 0; round < 50; round++) {
      const n = 1 + Math.floor(rng() * 80);
      const recs = Array.from({ length: n }, (_, i) =>
        rec(`p${i}`, 'b', 1, Math.round(300 + rng() * 4000 + (rng() < 0.05 ? 40000 : 0)), 'intAddSub', i % 2 ? 'add' : 'sub'),
      );
      const tp = timeProfile(recs)!;
      const all = tp.bins.flatMap((b) => b.idx).sort((a, b) => a - b);
      expect(all).toEqual(recs.map((_, i) => i));
      expect(tp.bins.length).toBeLessThanOrEqual(14);
      for (const b of tp.bins) {
        for (const i of b.idx) {
          expect(recs[i].ms).toBeGreaterThanOrEqual(b.loMs);
          if (b.hiMs !== null) expect(recs[i].ms).toBeLessThan(b.hiMs);
        }
      }
      expect(tp.bins.filter((b) => b.hiMs === null).length).toBeLessThanOrEqual(1);
      expect(tp.byOp.reduce((s, o) => s + o.n, 0)).toBe(n);
      expect(tp.byOp.reduce((s, o) => s + o.share, 0)).toBeCloseTo(1);
      for (const i of tp.slowIdx) expect(recs[i].ms).toBeGreaterThan(tp.slowCutMs);
    }
  });
  it('time profile numbers', () => {
    const tp = timeProfile([1000, 1000, 2000, 2000, 9000].map((ms, i) => rec(`p${i}`, 'b', 1, ms)))!;
    expect(tp.medianMs).toBe(2000);
    expect(tp.meanMs).toBe(3000);
    expect(tp.slowIdx).toEqual([4]);
    expect(tp.slowShare).toBeCloseTo(0.6);
    expect(tp.savedMs).toBe(7000);
  });
  it('progress summary covers presets, weak skills and mistakes', () => {
    const now = new Date('2026-12-01T12:00:00.000Z');
    expect(summaryMarkdown([], now)).toContain('No runs recorded yet');
    const probs = [
      rec('5203 − 478', 'intAddSub|sub|4|3', 0, 9000, 'intAddSub', 'sub'),
      rec('5203 − 479', 'intAddSub|sub|4|3', 1, 7000, 'intAddSub', 'sub'),
      rec('5203 − 480', 'intAddSub|sub|4|3', 1, 8000, 'intAddSub', 'sub'),
      rec('1 + 1', 'intAddSub|add|1|1', 1, 1000),
    ];
    const md = summaryMarkdown([session('a', '2026-11-29T10:00:00.000Z', probs, 12), session('b', '2026-11-30T10:00:00.000Z', probs, 15)], now);
    expect(md).toContain('Runs recorded: 2');
    expect(md).toContain('Problems recorded: 8');
    expect(md).toMatch(/\| [0-9a-f]{10} \| X, "quoted" \| typed, Enter to submit, 120s limit\. Mix: fixed list of earlier mistakes \| 2 \| 15 \| 12 \| 15 \|/);
    expect(md).toContain('4-digit − 3-digit');
    expect(md).toContain('| 5203 − 478 | 1 | 2 |');
    for (const line of md.split('\n').filter((l) => l.startsWith('|'))) expect(line.endsWith('|')).toBe(true);
  });
  it('settings id groups identical settings and separates different ones', () => {
    const mix = [{ spec: { kind: 'intAddSub' as const, a: [4, 5] as [number, number], b: [2, 3] as [number, number], add: true, sub: true, allowNegative: false }, weight: 2 },
      { spec: { kind: 'fraction' as const, ops: ['add' as const, 'mul' as const], denoms: [2, 3, 4, 5, 8] }, weight: 2 }];
    const a = session('a', '2026-11-29T10:00:00.000Z', []);
    a.settings.mix = mix;
    // Same settings, different name, date, score and key order.
    const b: SessionRecord = { ...session('b', '2026-11-30T10:00:00.000Z', [], 99), presetName: 'Renamed' };
    b.settings = { mix: JSON.parse(JSON.stringify(mix)), missingRate: 0, allowSkip: false, penalty: 0, questionCount: null, timeLimit: 120, autoSubmit: false, input: 'typed' };
    b.settings.mix[0].spec = { allowNegative: false, sub: true, add: true, b: [2, 3], a: [4, 5], kind: 'intAddSub' };
    expect(settingsId(a)).toMatch(/^[0-9a-f]{10}$/);
    expect(settingsId(b)).toBe(settingsId(a));
    expect(JSON.parse(settingsJson(a)).mix[1].spec.denoms).toEqual([2, 3, 4, 5, 8]);

    const variants: ((s: SessionRecord) => void)[] = [
      (s) => (s.settings.autoSubmit = true),
      (s) => (s.settings.timeLimit = 60),
      (s) => (s.settings.mix[0].weight = 3),
      (s) => ((s.settings.mix[0].spec as { a: [number, number] }).a = [3, 5]),
      (s) => ((s.settings.mix[1].spec as { denoms: number[] }).denoms = [2, 3, 4, 5]),
      (s) => (s.settings.missingRate = 0.25),
      (s) => (s.mode = 'learn'),
    ];
    const ids = new Set([settingsId(a)]);
    for (const change of variants) {
      const v: SessionRecord = JSON.parse(JSON.stringify(a));
      change(v);
      ids.add(settingsId(v));
    }
    expect(ids.size).toBe(variants.length + 1);
    expect(describeSettings(a)).toBe(
      'typed, Enter to submit, 120s limit. Mix: 50% integer add/subtract 4–5-digit with 2–3-digit; 50% fraction add/multiply, denominators 2–5, 8',
    );

    const csvText = sessionsCsv([a, b]);
    const header = csvText.split('\n')[0].split(',');
    expect(header.slice(-3)).toEqual(['auto_submit', 'settings_id', 'settings_json']);
    expect(csvText).toContain(`,false,${settingsId(a)},"{""allowSkip"":false,""autoSubmit"":false,`);
    const md = summaryMarkdown([a, b], new Date('2026-12-01T12:00:00.000Z'));
    expect(md).toContain(`| ${settingsId(a)} | X, "quoted" / Renamed | typed, Enter to submit`);
  });
});
