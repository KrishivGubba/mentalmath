import { useState } from 'react';
import { CUSTOM_PRESETS, customConfig } from '../lib/presets';
import type { DrillConfig, Preset } from '../lib/types';
import { Check, Field, Num, Seg, StartBar, usePersisted, useStartKey } from './common';
import { MixEditor } from './MixEditor';
import { newId, same, type PageProps } from './pageTypes';

type Limit = 'time' | 'count' | 'none';
const limitOf = (c: DrillConfig): Limit => (c.timeLimit !== null ? 'time' : c.questionCount !== null ? 'count' : 'none');

export function CustomPage({ userPresets, savePresets, start }: PageProps) {
  const all = [...CUSTOM_PRESETS, ...userPresets.filter((p) => p.config.mode === 'custom')];
  const [selId, setSelId] = usePersisted('custom.sel', CUSTOM_PRESETS[0].id);
  const sel = all.find((p) => p.id === selId) ?? all[0];
  const [cfg, setCfg] = useState<DrillConfig>(sel.config);
  const [name, setName] = useState('');
  const dirty = !same(cfg, sel.config);
  const set = (over: Partial<DrillConfig>) => setCfg({ ...cfg, ...over });

  const config: DrillConfig = {
    ...cfg,
    mode: 'custom',
    presetId: sel.id + (dirty ? ':mod' : ''),
    presetName: sel.name + (dirty ? ' (modified)' : ''),
  };
  const go = () => start(config);
  useStartKey(go);

  const select = (p: Preset) => {
    setSelId(p.id);
    setCfg(p.config);
  };
  const saveAs = () => {
    const title = name.trim();
    if (!title) return;
    const id = newId('custom');
    const saved = customConfig(id, title, cfg.mix, { ...cfg, presetId: id, presetName: title });
    savePresets([...userPresets, { id, name: title, builtin: false, config: saved }]);
    setSelId(id);
    setCfg(saved);
    setName('');
  };
  const overwrite = () => {
    const saved = { ...cfg, presetId: sel.id, presetName: sel.name };
    savePresets(userPresets.map((p) => (p.id === sel.id ? { ...p, config: saved } : p)));
    setCfg(saved);
  };
  const remove = () => {
    savePresets(userPresets.filter((p) => p.id !== sel.id));
    select(CUSTOM_PRESETS[0]);
  };

  const limit = limitOf(cfg);
  const summary = (c: DrillConfig) =>
    `${c.input === 'mcq' ? 'multiple choice' : c.autoSubmit ? 'typed, auto-submit' : 'typed'} · ${
      c.timeLimit !== null ? `${c.timeLimit}s` : c.questionCount !== null ? `${c.questionCount} questions` : 'untimed'
    }`;

  return (
    <div className="page">
      <div className="page-head">
        <h2>Custom drill</h2>
        <span className="muted small">Pick a preset, adjust anything below, and start. Save your own mixes as named presets.</span>
      </div>

      <div className="preset-list">
        {all.map((p) => (
          <button key={p.id} className={p.id === sel.id ? 'on' : ''} onClick={() => select(p)}>
            <span>{p.name}{p.builtin ? '' : ' (yours)'}</span>
            <span className="meta">{summary(p.config)}</span>
          </button>
        ))}
      </div>

      <StartBar onStart={go}>
        {dirty && <span className="muted small">modified: tracked separately from “{sel.name}” until you save it</span>}
      </StartBar>

      <div className="section">
        <h3>Rules</h3>
        <div className="card">
          <div className="row">
            <Field label="Answers">
              <Seg value={cfg.input} options={[{ value: 'typed', label: 'Typed' }, { value: 'mcq', label: 'Multiple choice' }]} onChange={(input) => set({ input })} />
            </Field>
            {cfg.input === 'typed' && (
              <Check checked={cfg.autoSubmit} onChange={(autoSubmit) => set({ autoSubmit })}>auto-submit when correct (no Enter, no wrong answers)</Check>
            )}
          </div>
          <div className="row">
            <Field label="Ends after">
              <Seg
                value={limit}
                options={[{ value: 'time', label: 'Time' }, { value: 'count', label: 'Question count' }, { value: 'none', label: 'Never (Esc to finish)' }]}
                onChange={(l) => set({ timeLimit: l === 'time' ? 120 : null, questionCount: l === 'count' ? 30 : null })}
              />
            </Field>
            {limit === 'time' && <Field label="Seconds"><Num value={cfg.timeLimit!} min={10} max={3600} step={10} onChange={(timeLimit) => set({ timeLimit })} /></Field>}
            {limit === 'count' && <Field label="Questions"><Num value={cfg.questionCount!} min={1} max={500} onChange={(questionCount) => set({ questionCount })} /></Field>}
          </div>
          <div className="row">
            <Field label="Wrong answer">
              <Seg value={cfg.penalty} options={[{ value: 0, label: 'no penalty' }, { value: -1, label: '−1' }, { value: -2, label: '−2' }]} onChange={(penalty) => set({ penalty })} />
            </Field>
            <Check checked={cfg.allowSkip} onChange={(allowSkip) => set({ allowSkip })}>allow skip</Check>
            <Check checked={cfg.feedback} onChange={(feedback) => set({ feedback })}>show right/wrong after each answer</Check>
          </div>
          <div className="row">
            <Field label="Missing-operand questions (%)">
              <Num value={Math.round(cfg.missingRate * 100)} min={0} max={100} step={5} onChange={(v) => set({ missingRate: v / 100 })} />
            </Field>
            <span className="muted small">shown as 66 × ? = 138.6</span>
          </div>
        </div>
      </div>

      <div className="section">
        <h3>Problem types and weights</h3>
        <MixEditor mix={cfg.mix} onChange={(mix) => set({ mix })} />
      </div>

      <div className="row">
        <input type="text" placeholder="New preset name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveAs()} />
        <button className="btn" onClick={saveAs} disabled={!name.trim()}>Save as new preset</button>
        {!sel.builtin && <button className="btn" onClick={overwrite} disabled={!dirty}>Save changes</button>}
        {!sel.builtin && <button className="btn" onClick={remove}>Delete preset</button>}
        {dirty && <button className="btn link" onClick={() => setCfg(sel.config)}>Reset</button>}
      </div>
    </div>
  );
}
