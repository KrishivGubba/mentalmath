import { fmtMs, fmtPct } from './format';
import { bucketLabel } from './generate';
import { describeSettings, settingsId } from './settingsId';
import { breakdown, bucketStats, linreg, localDay, recentMistakes, timeProfile } from './stats';
import type { SessionRecord } from './types';

const table = (head: string[], rows: (string | number)[][]): string =>
  [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const stamp = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${localDay(iso)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const avg = (xs: number[]): number => (xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : 0);
const one = (x: number): string => (Math.round(x * 10) / 10).toString();

/**
 * A plain-text progress report over the whole history, written for someone (or an assistant)
 * reading it cold: what each preset's scores are doing, where the time goes, what is weak.
 */
export function summaryMarkdown(sessions: SessionRecord[], now = new Date()): string {
  const out: string[] = [];
  const sorted = sessions.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const problems = sorted.reduce((s, x) => s + x.problems.length, 0);

  out.push('# Mental math practice: progress summary', '');
  out.push(`Generated ${stamp(now.toISOString())} (local time) by the Mental Math practice app. This file is rewritten after every run.`);
  out.push('');
  out.push('Companion files in the same folder: `mentalmath-sessions.csv` (one row per run), `mentalmath-problems.csv` (one row per problem, with time taken), `mentalmath-backup.json` (full backup).');
  out.push('');
  if (!sorted.length) {
    out.push('No runs recorded yet.');
    return out.join('\n') + '\n';
  }
  out.push(`- Runs recorded: ${sorted.length}, from ${localDay(sorted[0].date)} to ${localDay(sorted[sorted.length - 1].date)}`);
  out.push(`- Problems recorded: ${problems}`);
  out.push(`- Days practised: ${new Set(sorted.map((s) => localDay(s.date))).size}`);
  out.push('');
  out.push('Notes for reading the numbers: "Zetamac" runs only advance on a correct answer, so they record no wrong answers and always show 100% accuracy; judge them by score and time. Score for Zetamac is problems solved in the time limit. ');
  out.push('');

  out.push('## Scores by settings', '');
  out.push('One row per distinct set of run settings. Runs are grouped by `settings_id`, a hash of the exact settings (problem mix, ranges, input mode, auto-submit, time limit, scoring), so every score in a row is directly comparable, and a preset whose settings were changed appears as separate rows. The same `settings_id` is in `mentalmath-sessions.csv`, with the full settings in its `settings_json` column.', '');
  const groups = new Map<string, SessionRecord[]>();
  for (const s of sorted) {
    const id = settingsId(s);
    groups.set(id, [...(groups.get(id) ?? []), s]);
  }
  out.push(table(
    ['Settings id', 'Preset name', 'Settings', 'Runs', 'Best', 'First', 'Latest', 'Avg of last 5', 'Avg of first 5', 'Trend per run', 'Last 10 scores (oldest first)', 'Last run'],
    [...groups.entries()].sort((a, b) => b[1].length - a[1].length).map(([id, runs]) => {
      const sc = runs.map((r) => r.score);
      const fit = linreg(sc);
      return [
        id, [...new Set(runs.map((r) => r.presetName))].join(' / '), describeSettings(runs[runs.length - 1]),
        sc.length, Math.max(...sc), sc[0], sc[sc.length - 1], one(avg(sc.slice(-5))), one(avg(sc.slice(0, 5))),
        fit ? `${fit.slope >= 0 ? '+' : ''}${fit.slope.toFixed(2)}` : 'n/a', sc.slice(-10).join(', '), localDay(runs[runs.length - 1].date),
      ];
    }),
  ));
  out.push('');

  out.push('## Last 14 days of practice', '');
  const byDay = new Map<string, SessionRecord[]>();
  for (const s of sorted) byDay.set(localDay(s.date), [...(byDay.get(localDay(s.date)) ?? []), s]);
  const days = [...byDay.entries()].slice(-14);
  out.push(table(
    ['Day', 'Runs', 'Problems', 'Accuracy', 'Minutes', 'Best Zetamac Default (120s)'],
    days.map(([day, ss]) => {
      const attempted = ss.reduce((n, s) => n + s.attempted, 0);
      const correct = ss.reduce((n, s) => n + s.correct, 0);
      const zeta = ss.filter((s) => s.presetId === 'zeta-default').map((s) => s.score);
      return [
        day, ss.length, ss.reduce((n, s) => n + s.problems.length, 0), attempted ? fmtPct(correct / attempted) : 'n/a',
        one(ss.reduce((n, s) => n + s.durationSec, 0) / 60), zeta.length ? Math.max(...zeta) : '',
      ];
    }),
  ));
  out.push('');

  const cutoff = new Date(now.getTime() - 14 * 86400000).toISOString();
  const recent = sorted.filter((s) => s.date >= cutoff);
  for (const [title, set] of [['all time', sorted], ['last 14 days', recent]] as const) {
    const rows = breakdown(set);
    if (!rows.length) continue;
    out.push(`## Time and accuracy by problem type, slowest first (${title})`, '');
    out.push(table(['Type and operation', 'Answered', 'Accuracy', 'Avg time'], rows.map((r) => [r.label, r.n, fmtPct(r.accuracy), fmtMs(r.avgMs)])));
    out.push('');
  }

  const weak = bucketStats(sessions).filter((b) => b.n >= 3).slice(0, 15);
  if (weak.length) {
    out.push('## Weakest specific skills (most recent 3,000 answers)', '');
    out.push('Weight above 1 means slower and/or less accurate than this person\'s typical problem. It uses raw time, so inherently longer problems rank higher.', '');
    out.push(table(['Skill', 'Answered', 'Accuracy', 'Avg time', 'Weight'], weak.map((b) => [bucketLabel(b.bucket), b.n, fmtPct(b.accuracy), fmtMs(b.avgMs), b.weight.toFixed(2)])));
    out.push('');
  }

  out.push('## Most recent 20 runs', '');
  out.push('"Slow problems" are those that took more than twice that run\'s median time; "share" is how much of the run\'s answering time they used.', '');
  out.push(table(
    ['When', 'Preset', 'Settings id', 'Score', 'Attempted', 'Accuracy', 'Median time', 'Avg time', 'Slow problems', 'Slow share', 'Slowest problem'],
    sorted.slice(-20).reverse().map((s) => {
      const tp = timeProfile(s.problems);
      const slowest = s.problems.slice().sort((a, b) => b.ms - a.ms)[0];
      return [
        stamp(s.date), s.presetName, settingsId(s), s.score, s.attempted, s.attempted ? fmtPct(s.accuracy) : 'n/a',
        tp ? fmtMs(tp.medianMs) : 'n/a', tp ? fmtMs(tp.meanMs) : 'n/a', tp ? `${tp.slowIdx.length} of ${tp.n}` : 'n/a',
        tp ? fmtPct(tp.slowShare) : 'n/a', slowest ? `${slowest.p} (${fmtMs(slowest.ms)})` : '',
      ];
    }),
  ));
  out.push('');

  const mistakes = recentMistakes(sessions, 30);
  if (mistakes.length) {
    out.push('## Most recent wrong or skipped answers', '');
    out.push(table(
      ['Problem', 'Correct answer', 'Typed', 'Time', 'Preset', 'Day'],
      mistakes.map((m) => [m.rec.p, m.rec.a, m.rec.s ? '(skipped)' : m.rec.u, fmtMs(m.rec.ms), m.preset, localDay(m.date)]),
    ));
    out.push('');
  }
  return out.join("\n") + "\n";
}
