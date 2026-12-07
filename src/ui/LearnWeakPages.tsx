import { fmtMs, fmtPct } from '../lib/format';
import { bucketLabel } from '../lib/generate';
import { CUSTOM_PRESETS, LEARN_MIX } from '../lib/presets';
import { bucketStats, buildWeakMix } from '../lib/stats';
import type { DrillConfig } from '../lib/types';
import { Seg, StartBar, usePersisted, useStartKey } from './common';
import type { PageProps } from './pageTypes';

export function LearnPage({ userPresets, start }: PageProps) {
  const sources = [
    { id: 'learn-default', name: 'Add, subtract and multiply (default)', mix: LEARN_MIX, missingRate: 0 },
    ...[...CUSTOM_PRESETS, ...userPresets.filter((p) => p.config.mode === 'custom')].map((p) => ({
      id: p.id,
      name: p.name,
      mix: p.config.mix,
      missingRate: p.config.missingRate,
    })),
  ];
  const [selId, setSelId] = usePersisted('learn.sel', 'learn-default');
  const sel = sources.find((s) => s.id === selId) ?? sources[0];
  const config: DrillConfig = {
    mode: 'learn',
    presetId: `learn:${sel.id}`,
    presetName: `Learn: ${sel.name}`,
    mix: sel.mix,
    missingRate: sel.missingRate,
    input: 'typed',
    autoSubmit: false,
    timeLimit: null,
    questionCount: null,
    penalty: 0,
    allowSkip: false,
    feedback: false,
  };
  const go = () => start(config);
  useStartKey(go);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Learn</h2>
        <span className="muted small">Untimed. After each answer you see the left-to-right steps.</span>
      </div>
      <div className="preset-list">
        {sources.map((s) => (
          <button key={s.id} className={s.id === sel.id ? 'on' : ''} onClick={() => setSelId(s.id)}>
            <span>{s.name}</span>
          </button>
        ))}
      </div>
      <div className="card small">
        <div className="mono">5,203 − 478 → 5,203 − 400 = 4,803 → −70 = 4,733 → −8 = 4,725</div>
        <div className="mono">Round up: 5,203 − 500 = 4,703 → +22 = 4,725</div>
        <div className="muted">
          <kbd>Enter</kbd> submit, then <kbd>Enter</kbd> for the next problem · <kbd>?</kbd> show me the steps without answering · <kbd>Esc</kbd> finish
        </div>
      </div>
      <StartBar onStart={go} />
    </div>
  );
}

export function WeakPage({ sessions, start }: PageProps) {
  const [count, setCount] = usePersisted('weak.count', 30);
  const stats = bucketStats(sessions);
  const config: DrillConfig = {
    mode: 'weak',
    presetId: 'weak',
    presetName: 'Weak spots',
    mix: buildWeakMix(stats),
    missingRate: 0,
    input: 'typed',
    autoSubmit: false,
    timeLimit: null,
    questionCount: count,
    penalty: 0,
    allowSkip: true,
    feedback: true,
  };
  const go = () => start(config);
  useStartKey(go);
  const top = stats.slice(0, 12);

  return (
    <div className="page">
      <div className="page-head">
        <h2>Weak spots</h2>
        <span className="muted small">
          About three quarters of the questions come from the skills below; the rest sample everything so new gaps show up.
        </span>
      </div>
      <div className="row">
        <span className="muted">Questions</span>
        <Seg value={count} options={[20, 30, 50].map((n) => ({ value: n, label: String(n) }))} onChange={setCount} />
      </div>
      <StartBar onStart={go} />
      {top.length === 0 ? (
        <p className="muted">No history yet, so this starts as a broad mix of every problem type. It adapts as you practise.</p>
      ) : (
        <div className="section">
          <h3>Slowest and least accurate right now</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Skill</th>
                  <th className="num">Answered</th>
                  <th className="num">Accuracy</th>
                  <th className="num">Avg time</th>
                  <th className="num">Weight</th>
                </tr>
              </thead>
              <tbody>
                {top.map((s) => (
                  <tr key={s.bucket}>
                    <td>{bucketLabel(s.bucket)}</td>
                    <td className="num">{s.n}</td>
                    <td className="num">{fmtPct(s.accuracy)}</td>
                    <td className="num">{fmtMs(s.avgMs)}</td>
                    <td className="num">{s.weight.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            Weight = (average time ÷ your median time) × (1 + 3 × error rate), pulled toward 1 when a skill has only a few answers. Based on your last 3,000 answers.
          </p>
        </div>
      )}
    </div>
  );
}
