import { Fragment, useState } from 'react';
import { fmtDuration, fmtMs, fmtPct, show } from '../lib/format';
import { rebuildProblem } from '../lib/generate';
import { download } from '../lib/storage';
import { breakdown, problemsCsv, recentMistakes, seriesByPreset, sessionsCsv, todaySummary } from '../lib/stats';
import type { DrillConfig, Problem } from '../lib/types';
import { ScoreChart } from './Chart';
import type { PageProps } from './pageTypes';
import { SessionDetail } from './SessionDetail';

const stamp = () => new Date().toISOString().slice(0, 10);

export function StatsPage({ sessions, settings, start }: PageProps) {
  const sep = settings.separators;
  const series = seriesByPreset(sessions);
  // Benchmarks first: Default Zetamac, then the test simulations, then by number of runs.
  const rank = (id: string) => (id === 'zeta-default' ? 0 : id === 'optiver-80' ? 1 : id === 'flow-60' ? 2 : 3);
  series.sort((a, b) => rank(a.presetId) - rank(b.presetId) || b.points.length - a.points.length);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const active = series.find((s) => s.presetId === chosen) ?? series[0];

  const today = todaySummary(sessions);
  const rows = breakdown(sessions);
  const mistakes = recentMistakes(sessions, 50);
  const recent = sessions.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 30);

  const redrill = () => {
    const fixed = mistakes.map((m) => rebuildProblem(m.rec)).filter((p): p is Problem => p !== null);
    if (!fixed.length) return;
    const config: DrillConfig = {
      mode: 'mistakes',
      presetId: 'mistakes',
      presetName: 'Mistakes re-drill',
      mix: [],
      missingRate: 0,
      input: 'typed',
      autoSubmit: false,
      timeLimit: null,
      questionCount: fixed.length,
      penalty: 0,
      allowSkip: true,
      feedback: true,
      fixed,
    };
    start(config);
  };

  if (!sessions.length) {
    return (
      <div className="page">
        <h2>Stats</h2>
        <p className="muted">Nothing here yet. Finish a run and it will show up: score history, a breakdown by problem type, and your mistakes.</p>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-head">
        <h2>Stats</h2>
        <div className="row">
          <button className="btn" onClick={() => download(`mentalmath-sessions-${stamp()}.csv`, sessionsCsv(sessions), 'text/csv')}>Export sessions CSV</button>
          <button className="btn" onClick={() => download(`mentalmath-problems-${stamp()}.csv`, problemsCsv(sessions), 'text/csv')}>Export problems CSV</button>
        </div>
      </div>

      <div className="section">
        <h3>Today</h3>
        {today.sessions === 0 ? (
          <p className="muted">No runs yet today.</p>
        ) : (
          <>
            <div className="tiles">
              <div className="tile"><div className="v">{today.sessions}</div><div className="k">Runs</div></div>
              <div className="tile"><div className="v">{today.problems}</div><div className="k">Problems attempted</div></div>
              <div className="tile"><div className="v">{fmtPct(today.accuracy)}</div><div className="k">Accuracy</div></div>
              <div className="tile"><div className="v">{fmtDuration(today.seconds)}</div><div className="k">Time practising</div></div>
            </div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Preset</th><th className="num">Runs today</th><th className="num">Best</th><th className="num">Last</th></tr></thead>
                <tbody>
                  {today.byPreset.map((p) => (
                    <tr key={p.name}><td>{p.name}</td><td className="num">{p.runs}</td><td className="num">{p.best}</td><td className="num">{p.last}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {active && (
        <div className="section">
          <div className="row">
            <h3>Score over time</h3>
            <span className="grow" />
            <select value={active.presetId} onChange={(e) => setChosen(e.target.value)} aria-label="Preset">
              {series.map((s) => (
                <option key={s.presetId} value={s.presetId}>{s.name} ({s.points.length})</option>
              ))}
            </select>
          </div>
          {active.points.length < 2 ? (
            <p className="muted">
              One run so far on “{active.name}”: score {active.points[0].score}. The chart and trend line appear after the second run.
            </p>
          ) : (
            <ScoreChart key={active.presetId} points={active.points} />
          )}
        </div>
      )}

      <div className="section">
        <h3>By problem type, slowest first</h3>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Type and operation</th><th className="num">Answered</th><th className="num">Accuracy</th><th className="num">Avg time</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}><td>{r.label}</td><td className="num">{r.n}</td><td className="num">{fmtPct(r.accuracy)}</td><td className="num">{fmtMs(r.avgMs)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Auto-submit runs (Zetamac) never record a wrong answer, so they count toward time but always show 100% accuracy.</p>
      </div>

      <div className="section">
        <div className="row">
          <h3>Recent mistakes</h3>
          <span className="grow" />
          <button className="btn primary" onClick={redrill} disabled={!mistakes.length}>Re-drill these ({mistakes.length})</button>
        </div>
        {mistakes.length === 0 ? (
          <p className="muted">No wrong or skipped answers recorded.</p>
        ) : (
          <div className="table-wrap scroll">
            <table>
              <thead><tr><th>Problem</th><th>Answer</th><th>Yours</th><th className="num">Time</th><th>From</th></tr></thead>
              <tbody>
                {mistakes.map((m, i) => (
                  <tr key={i}>
                    <td>{show(m.rec.p, sep)}</td>
                    <td>{show(m.rec.a, sep)}</td>
                    <td className="bad">{m.rec.s ? 'skipped' : show(m.rec.u, sep)}</td>
                    <td className="num">{fmtMs(m.rec.ms)}</td>
                    <td className="muted">{m.preset} · {new Date(m.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="section">
        <h3>Recent sessions</h3>
        <p className="muted small">Click a run to see its problems and where the time went.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Preset</th><th className="num">Score</th><th className="num">Attempted</th><th className="num">Accuracy</th><th className="num">Per question</th><th className="num">Duration</th></tr></thead>
            <tbody>
              {recent.map((s) => {
                const isOpen = open === s.id;
                return (
                  <Fragment key={s.id}>
                    <tr className={`click${isOpen ? ' open' : ''}`} onClick={() => setOpen(isOpen ? null : s.id)}>
                      <td className="muted nowrap">
                        <button className="disclose" aria-expanded={isOpen} aria-label={isOpen ? 'Hide details' : 'Show details'}>{isOpen ? '▼' : '▶'}</button>
                        {new Date(s.date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                      </td>
                      <td>{s.presetName}</td>
                      <td className="num">{s.score}</td>
                      <td className="num">{s.attempted}</td>
                      <td className="num">{s.attempted ? fmtPct(s.accuracy) : '–'}</td>
                      <td className="num">{s.problems.length ? fmtMs((s.durationSec * 1000) / s.problems.length) : '–'}</td>
                      <td className="num">{fmtDuration(s.durationSec)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="detail-row">
                        <td colSpan={7}><SessionDetail session={s} sep={sep} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {sessions.length > recent.length && <p className="muted small">Showing the latest {recent.length} of {sessions.length}. The CSV export has all of them.</p>}
      </div>
    </div>
  );
}
