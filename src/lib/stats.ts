import { settingsId, settingsJson } from './settingsId';
import { specFromBucket } from './generate';
import { WEAK_CATALOGUE } from './presets';
import type { MixEntry, OpId, ProblemRecord, SessionRecord, TypeId } from './types';

export const TYPE_LABEL: Record<TypeId, string> = {
  intAddSub: 'Integer',
  intMul: 'Integer',
  intDiv: 'Integer',
  decimal: 'Decimal',
  fraction: 'Fraction',
  fracConv: 'Conversion',
  percent: 'Percent',
  timesTable: 'Times table',
  squares: 'Square',
};

export const OP_LABEL: Record<OpId, string> = {
  add: 'add',
  sub: 'subtract',
  mul: 'multiply',
  div: 'divide',
  toDec: 'fraction → decimal',
  toFrac: 'decimal → fraction',
  pctOf: 'X% of Y',
  pctChange: '% change',
  whatPct: 'what % of',
  square: 'square',
};

const newestFirst = (sessions: SessionRecord[]) =>
  sessions.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

// ---------- score series + trend ----------

export interface Series {
  presetId: string;
  name: string;
  mode: string;
  points: { date: string; score: number }[];
}

export function seriesByPreset(sessions: SessionRecord[]): Series[] {
  const map = new Map<string, Series>();
  for (const s of sessions.slice().sort((a, b) => (a.date < b.date ? -1 : 1))) {
    let series = map.get(s.presetId);
    if (!series) {
      series = { presetId: s.presetId, name: s.presetName, mode: s.mode, points: [] };
      map.set(s.presetId, series);
    }
    series.name = s.presetName;
    series.points.push({ date: s.date, score: s.score });
  }
  return [...map.values()];
}

/** Least-squares line through (0, y0), (1, y1), ... Returns null with fewer than 2 points. */
export function linreg(ys: number[]): { slope: number; intercept: number } | null {
  const n = ys.length;
  if (n < 2) return null;
  const mx = (n - 1) / 2;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  let sxy = 0;
  let sxx = 0;
  ys.forEach((y, x) => {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
  });
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx };
}

// ---------- breakdown by type and operation ----------

export interface BreakdownRow {
  key: string;
  label: string;
  n: number;
  accuracy: number;
  avgMs: number;
}

export function breakdown(sessions: SessionRecord[]): BreakdownRow[] {
  const map = new Map<string, { label: string; n: number; correct: number; ms: number }>();
  for (const s of sessions) {
    for (const r of s.problems) {
      const key = `${r.t}|${r.o}|${r.m ? 1 : 0}`;
      let row = map.get(key);
      if (!row) {
        row = { label: `${TYPE_LABEL[r.t]} · ${OP_LABEL[r.o]}${r.m ? ' · missing operand' : ''}`, n: 0, correct: 0, ms: 0 };
        map.set(key, row);
      }
      row.n++;
      row.correct += r.c;
      row.ms += r.ms;
    }
  }
  return [...map.entries()]
    .map(([key, r]) => ({ key, label: r.label, n: r.n, accuracy: r.correct / r.n, avgMs: r.ms / r.n }))
    .sort((a, b) => b.avgMs - a.avgMs);
}

// ---------- mistakes ----------

export interface Mistake {
  rec: ProblemRecord;
  date: string;
  preset: string;
}

export function recentMistakes(sessions: SessionRecord[], limit = 50): Mistake[] {
  const out: Mistake[] = [];
  const seen = new Set<string>();
  for (const s of newestFirst(sessions)) {
    for (let i = s.problems.length - 1; i >= 0; i--) {
      const rec = s.problems[i];
      if (rec.c || seen.has(rec.p)) continue;
      seen.add(rec.p);
      out.push({ rec, date: s.date, preset: s.presetName });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

// ---------- today ----------

export interface TodaySummary {
  sessions: number;
  problems: number;
  correct: number;
  accuracy: number;
  seconds: number;
  byPreset: { name: string; runs: number; best: number; last: number }[];
}

export const localDay = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function todaySummary(sessions: SessionRecord[], now = new Date()): TodaySummary {
  const today = localDay(now.toISOString());
  const todays = sessions.filter((s) => localDay(s.date) === today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const by = new Map<string, { name: string; runs: number; best: number; last: number }>();
  let problems = 0;
  let correct = 0;
  let seconds = 0;
  for (const s of todays) {
    problems += s.attempted;
    correct += s.correct;
    seconds += s.durationSec;
    const row = by.get(s.presetId) ?? { name: s.presetName, runs: 0, best: -Infinity, last: 0 };
    row.runs++;
    row.best = Math.max(row.best, s.score);
    row.last = s.score;
    by.set(s.presetId, row);
  }
  return {
    sessions: todays.length,
    problems,
    correct,
    accuracy: problems ? correct / problems : NaN,
    seconds,
    byPreset: [...by.values()],
  };
}

// ---------- weak spots ----------

export interface BucketStat {
  bucket: string;
  n: number;
  accuracy: number;
  avgMs: number;
  /** >1 means slower and/or less accurate than your typical problem. */
  weight: number;
}

const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/**
 * Score each narrow skill from the most recent `maxRecords` answers:
 * (average time / your median time) × (1 + 3 × error rate), shrunk toward 1
 * when there are only a few samples so one slow answer doesn't dominate.
 */
export function bucketStats(sessions: SessionRecord[], maxRecords = 3000): BucketStat[] {
  const recs: ProblemRecord[] = [];
  for (const s of newestFirst(sessions)) {
    for (const r of s.problems) {
      if (recs.length >= maxRecords) break;
      recs.push(r);
    }
    if (recs.length >= maxRecords) break;
  }
  const med = median(recs.map((r) => r.ms)) || 1;
  const map = new Map<string, { n: number; correct: number; ms: number }>();
  for (const r of recs) {
    const b = map.get(r.b) ?? { n: 0, correct: 0, ms: 0 };
    b.n++;
    b.correct += r.c;
    b.ms += r.ms;
    map.set(r.b, b);
  }
  return [...map.entries()]
    .map(([bucket, b]) => {
      const accuracy = b.correct / b.n;
      const avgMs = b.ms / b.n;
      const raw = (avgMs / med) * (1 + 3 * (1 - accuracy));
      const PRIOR = 3;
      return { bucket, n: b.n, accuracy, avgMs, weight: (b.n * raw + PRIOR) / (b.n + PRIOR) };
    })
    .sort((a, b) => b.weight - a.weight);
}

/** Mix for the weak-spots drill: ~75% your worst skills, ~25% broad exploration. */
export function buildWeakMix(stats: BucketStat[], top = 12): MixEntry[] {
  const focus: MixEntry[] = [];
  for (const s of stats) {
    if (focus.length >= top) break;
    const found = specFromBucket(s.bucket);
    if (!found) continue;
    focus.push({ spec: found.spec, weight: s.weight ** 2, missing: found.missing ? 1 : 0 });
  }
  if (!focus.length) return WEAK_CATALOGUE.map((e) => ({ ...e, missing: 0.2 }));
  const focusTotal = focus.reduce((s, e) => s + e.weight, 0);
  const catTotal = WEAK_CATALOGUE.reduce((s, e) => s + e.weight, 0);
  const scale = focusTotal / 3 / catTotal;
  return [...focus, ...WEAK_CATALOGUE.map((e) => ({ ...e, weight: e.weight * scale, missing: 0.2 }))];
}

// ---------- CSV ----------

const csvCell = (v: string | number | null): string => {
  const s = v === null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (rows: (string | number | null)[][]): string => rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n';

const localStamp = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${localDay(iso)} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

export function sessionsCsv(sessions: SessionRecord[]): string {
  const rows: (string | number | null)[][] = [
    [
      'date', 'mode', 'preset', 'score', 'correct', 'wrong', 'skipped', 'attempted', 'accuracy_pct',
      'duration_sec', 'avg_sec_per_question', 'input', 'time_limit_sec', 'question_count', 'penalty',
      'auto_submit', 'settings_id', 'settings_json',
    ],
  ];
  for (const s of newestFirst(sessions).reverse()) {
    rows.push([
      localStamp(s.date), s.mode, s.presetName, s.score, s.correct, s.wrong, s.skipped, s.attempted,
      s.attempted ? Math.round(s.accuracy * 1000) / 10 : null,
      Math.round(s.durationSec * 10) / 10,
      s.attempted ? Math.round((s.durationSec / s.attempted) * 100) / 100 : null,
      s.settings.input, s.settings.timeLimit, s.settings.questionCount, s.settings.penalty,
      s.settings.autoSubmit ? 'true' : 'false', settingsId(s), settingsJson(s),
    ]);
  }
  return csv(rows);
}

export function problemsCsv(sessions: SessionRecord[]): string {
  const rows: (string | number | null)[][] = [
    ['date', 'mode', 'preset', 'problem', 'type', 'operation', 'missing_operand', 'correct_answer', 'your_answer', 'correct', 'skipped', 'time_sec'],
  ];
  for (const s of newestFirst(sessions).reverse()) {
    for (const r of s.problems) {
      rows.push([
        localStamp(s.date), s.mode, s.presetName, r.p, TYPE_LABEL[r.t], OP_LABEL[r.o], r.m ? 1 : 0, r.a, r.u,
        r.c, r.s ? 1 : 0, Math.round(r.ms / 10) / 100,
      ]);
    }
  }
  return csv(rows);
}

// ---------- time profile of one session ----------

export interface TimeBin {
  loMs: number;
  /** null for the open-ended last bin that collects the long tail. */
  hiMs: number | null;
  /** Positions in the session's problem list. */
  idx: number[];
}

export interface OpTime {
  key: string;
  label: string;
  n: number;
  accuracy: number;
  medianMs: number;
  avgMs: number;
  /** Fraction of the run's answering time spent on this kind of problem. */
  share: number;
}

export interface TimeProfile {
  n: number;
  meanMs: number;
  medianMs: number;
  stepMs: number;
  bins: TimeBin[];
  /** Problems slower than this (twice the median) count as slow. */
  slowCutMs: number;
  slowIdx: number[];
  /** Fraction of the run's answering time spent on the slow problems. */
  slowShare: number;
  /** Time that would have been saved had every slow problem taken the median time. */
  savedMs: number;
  byOp: OpTime[];
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const BIN_STEPS = [100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 30000, 60000];
const MAX_BINS = 12;

/** How the time per problem is distributed within one session, and where the time went. */
export function timeProfile(records: ProblemRecord[]): TimeProfile | null {
  const n = records.length;
  if (!n) return null;
  const times = records.map((r) => r.ms);
  const sorted = times.slice().sort((a, b) => a - b);
  const total = times.reduce((s, v) => s + v, 0);
  const medianMs = quantile(sorted, 0.5);

  // Regular bins cover the bulk (up to the 95th percentile); the tail shares one open-ended bin
  // so a single very slow problem cannot squash everything else into two bars.
  const cover = n >= 20 ? quantile(sorted, 0.95) : sorted[n - 1];
  let stepMs = BIN_STEPS.find((s) => cover / s <= MAX_BINS) ?? BIN_STEPS[BIN_STEPS.length - 1];
  while (cover / stepMs > MAX_BINS) stepMs *= 2;
  const regular = Math.floor(cover / stepMs) + 1;
  const bins: TimeBin[] = Array.from({ length: regular }, (_, i) => ({ loMs: i * stepMs, hiMs: (i + 1) * stepMs, idx: [] }));
  const tail: TimeBin = { loMs: regular * stepMs, hiMs: null, idx: [] };
  times.forEach((ms, i) => {
    const b = Math.floor(ms / stepMs);
    (b < regular ? bins[b] : tail).idx.push(i);
  });
  if (tail.idx.length) bins.push(tail);

  const slowCutMs = medianMs * 2;
  const slowIdx = times.map((ms, i) => (ms > slowCutMs ? i : -1)).filter((i) => i >= 0);
  const slowTotal = slowIdx.reduce((s, i) => s + times[i], 0);

  const groups = new Map<string, { label: string; ms: number[]; correct: number }>();
  for (const r of records) {
    const key = `${r.t}|${r.o}|${r.m ? 1 : 0}`;
    let g = groups.get(key);
    if (!g) {
      g = { label: `${TYPE_LABEL[r.t]} · ${OP_LABEL[r.o]}${r.m ? ' · missing operand' : ''}`, ms: [], correct: 0 };
      groups.set(key, g);
    }
    g.ms.push(r.ms);
    g.correct += r.c;
  }
  const byOp: OpTime[] = [...groups.entries()]
    .map(([key, g]) => {
      const sum = g.ms.reduce((s, v) => s + v, 0);
      return {
        key,
        label: g.label,
        n: g.ms.length,
        accuracy: g.correct / g.ms.length,
        medianMs: quantile(g.ms.slice().sort((a, b) => a - b), 0.5),
        avgMs: sum / g.ms.length,
        share: total ? sum / total : 0,
      };
    })
    .sort((a, b) => b.avgMs - a.avgMs);

  return {
    n,
    meanMs: total / n,
    medianMs,
    stepMs,
    bins,
    slowCutMs,
    slowIdx,
    slowShare: total ? slowTotal / total : 0,
    savedMs: slowIdx.reduce((s, i) => s + (times[i] - medianMs), 0),
    byOp,
  };
}
