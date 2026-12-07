import { useState } from 'react';
import { fmtDuration, fmtMs, fmtPct, show } from '../lib/format';
import { timeProfile } from '../lib/stats';
import type { SessionRecord } from '../lib/types';
import { binLabel, TimeHistogram } from './Chart';
import { Seg } from './common';

/** Everything known about one finished run: totals, where the time went, and every problem. */
export function SessionDetail({ session, sep }: { session: SessionRecord; sep: boolean }) {
  const [bin, setBin] = useState<number | null>(null);
  const [order, setOrder] = useState<'asked' | 'slowest'>('asked');
  const s = session;
  const recs = s.problems;
  const profile = timeProfile(recs);
  const penalty = s.settings.penalty;
  const timed = s.settings.timeLimit !== null;

  const tiles = (
    <div className="tiles">
      <div className="tile"><div className="v">{s.score}</div><div className="k">{penalty ? 'Net score' : 'Score'}</div></div>
      <div className="tile"><div className="v">{s.attempted}</div><div className="k">Attempted</div></div>
      <div className="tile"><div className="v">{s.correct}</div><div className="k">Correct</div></div>
      <div className="tile"><div className="v">{s.wrong}</div><div className="k">Wrong</div></div>
      {(s.settings.allowSkip || s.skipped > 0) && (
        <div className="tile"><div className="v">{s.skipped}</div><div className="k">{s.mode === 'learn' ? 'Shown' : 'Skipped'}</div></div>
      )}
      <div className="tile"><div className="v">{s.attempted ? fmtPct(s.accuracy) : '–'}</div><div className="k">Accuracy</div></div>
      <div className="tile"><div className="v">{profile ? fmtMs(profile.meanMs) : '–'}</div><div className="k">Time per question</div></div>
      <div className="tile"><div className="v">{fmtDuration(s.durationSec)}</div><div className="k">Duration</div></div>
    </div>
  );

  if (!profile) {
    return (
      <div className="detail">
        {tiles}
        <p className="muted small">The per-problem detail for this run is no longer stored (older runs are trimmed when browser storage fills up).</p>
      </div>
    );
  }

  const active = bin !== null && bin < profile.bins.length ? profile.bins[bin] : null;
  const rows = (active ? active.idx : recs.map((_, i) => i)).slice();
  if (order === 'slowest') rows.sort((a, b) => recs[b].ms - recs[a].ms);
  const slow = profile.slowIdx.length;
  const extra = Math.floor(profile.savedMs / profile.medianMs);

  return (
    <div className="detail">
      {tiles}

      <div className="section">
        <h3>Time per problem</h3>
        <TimeHistogram profile={profile} selected={active ? bin : null} onSelect={setBin} />
        <p className="muted small">
          Each bar counts the problems answered in that time band. Click a bar to list them.
          {profile.n >= 5 && slow > 0 && (
            <>
              {' '}<strong className="strong">{slow} of {profile.n}</strong> problems took longer than {fmtMs(profile.slowCutMs)} (twice your median) and
              used <strong className="strong">{fmtPct(profile.slowShare)}</strong> of the time.
              {timed && extra > 0 && <> At median pace on those, there was time for about {extra} more problem{extra === 1 ? '' : 's'}.</>}
            </>
          )}
          {profile.n >= 5 && slow === 0 && <> No problem took more than twice your median, so the pace was even.</>}
        </p>
      </div>

      {profile.byOp.length > 1 && (
        <div className="section">
          <h3>By operation, slowest first</h3>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Type and operation</th><th className="num">Problems</th><th className="num">Accuracy</th><th className="num">Median</th><th className="num">Average</th><th className="num">Share of time</th></tr></thead>
              <tbody>
                {profile.byOp.map((o) => (
                  <tr key={o.key}>
                    <td>{o.label}</td><td className="num">{o.n}</td><td className="num">{fmtPct(o.accuracy)}</td>
                    <td className="num">{fmtMs(o.medianMs)}</td><td className="num">{fmtMs(o.avgMs)}</td><td className="num">{fmtPct(o.share)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="section">
        <div className="row">
          <h3>{active ? `Problems taking ${binLabel(active)} (${rows.length})` : `Problems (${rows.length})`}</h3>
          {active && <button className="btn link" onClick={() => setBin(null)}>Show all</button>}
          <span className="grow" />
          <Seg value={order} options={[{ value: 'asked', label: 'In order' }, { value: 'slowest', label: 'Slowest first' }]} onChange={setOrder} />
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>#</th><th>Problem</th><th>Answer</th><th>Yours</th><th className="num">Time</th></tr></thead>
            <tbody>
              {rows.map((i) => {
                const x = recs[i];
                return (
                  <tr key={i}>
                    <td className="muted">{i + 1}</td>
                    <td>{show(x.p, sep)}</td>
                    <td>{show(x.a, sep)}</td>
                    <td className={x.c ? 'good' : 'bad'}>{x.s ? 'skipped' : `${x.c ? '✓' : '✗'} ${show(x.u, sep)}`}</td>
                    <td className={`num${x.ms > profile.slowCutMs ? ' slow' : ''}`}>{fmtMs(x.ms)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
