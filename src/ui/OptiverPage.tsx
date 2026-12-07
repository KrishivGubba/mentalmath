import { TEST_DEFAULTS, TEST_PRESETS, testConfig, type TestOptions } from '../lib/presets';
import { Check, Seg, StartBar, usePersisted, useStartKey } from './common';
import type { PageProps } from './pageTypes';

export function OptiverPage({ sessions, start }: PageProps) {
  const [selId, setSelId] = usePersisted('test.sel', TEST_PRESETS[0].id);
  const [opts, setOpts] = usePersisted<TestOptions>('test.opts', TEST_DEFAULTS);
  const sel = TEST_PRESETS.find((p) => p.id === selId) ?? TEST_PRESETS[0];
  const config = testConfig(sel, opts);
  const go = () => start(config);
  useStartKey(go);
  const history = sessions.filter((s) => s.presetId === config.presetId).sort((a, b) => (a.date < b.date ? -1 : 1));

  return (
    <div className="page">
      <div className="page-head">
        <h2>Test simulation</h2>
        <span className="muted small">Integers, decimals and fractions in all four operations; roughly 28% are missing-operand questions.</span>
      </div>

      <div className="preset-list">
        {TEST_PRESETS.map((p) => (
          <button key={p.id} className={p.id === sel.id ? 'on' : ''} onClick={() => setSelId(p.id)}>
            <span>{p.name}</span>
            <span className="meta">{p.questions} questions · {p.seconds / 60} minutes</span>
          </button>
        ))}
      </div>

      <div className="card">
        <div className="row">
          <span className="muted" style={{ minWidth: 110 }}>Answers</span>
          <Seg value={opts.input} options={[{ value: 'mcq', label: 'Multiple choice' }, { value: 'typed', label: 'Typed' }]} onChange={(input) => setOpts({ ...opts, input })} />
        </div>
        <div className="row">
          <span className="muted" style={{ minWidth: 110 }}>Wrong answer</span>
          <Seg value={opts.penalty} options={[{ value: -1, label: '−1' }, { value: -2, label: '−2' }, { value: 0, label: 'no penalty' }]} onChange={(penalty) => setOpts({ ...opts, penalty })} />
        </div>
        <div className="row">
          <span className="muted" style={{ minWidth: 110 }}>Skipping</span>
          <Check checked={opts.allowSkip} onChange={(allowSkip) => setOpts({ ...opts, allowSkip })}>allow skip (scores 0)</Check>
        </div>
        <p className="muted small">
          +1 for a correct answer. {opts.input === 'mcq' ? 'Pick with keys 1–4; picking an answer moves on.' : 'Type the answer and press Enter; it moves on right or wrong.'} No going back.
          {opts.allowSkip ? ' Press S to skip.' : ' No skipping.'} The run ends at {sel.questions} questions or when the clock runs out.
        </p>
      </div>

      <StartBar onStart={go}>
        {history.length > 0 && (
          <span className="muted small">
            {history.length} run{history.length > 1 ? 's' : ''} with these rules · best {Math.max(...history.map((s) => s.score))} · last {history[history.length - 1].score}
          </span>
        )}
      </StartBar>
    </div>
  );
}
