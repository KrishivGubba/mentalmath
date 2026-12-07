import { useState } from 'react';
import { ZETA_DURATIONS, ZETA_PRESETS, zetaConfig } from '../lib/presets';
import type { GenSpec, Preset, Range } from '../lib/types';
import { Check, RangeEdit, Seg, StartBar, usePersisted, useStartKey } from './common';
import { newId, same, type PageProps } from './pageTypes';

type ZetaSpec = Extract<GenSpec, { kind: 'zeta' }>;
const specOf = (p: Preset): ZetaSpec => p.config.mix[0].spec as ZetaSpec;

function describe(s: ZetaSpec): string {
  const r = (x: Range) => `${x[0]}-${x[1]}`;
  const bits: string[] = [];
  if (s.add || s.sub) bits.push(`${[s.add && '+', s.sub && '−'].filter(Boolean).join(' ')} (${r(s.addA)}) (${r(s.addB)})`);
  if (s.mul || s.div) bits.push(`${[s.mul && '×', s.div && '÷'].filter(Boolean).join(' ')} (${r(s.mulA)}) (${r(s.mulB)})`);
  return bits.join(' · ');
}

export function ZetamacPage({ sessions, userPresets, savePresets, start }: PageProps) {
  const all = [...ZETA_PRESETS, ...userPresets.filter((p) => p.config.mode === 'zetamac')];
  const [selId, setSelId] = usePersisted('zeta.sel', 'zeta-default');
  const [duration, setDuration] = usePersisted('zeta.duration', 120);
  const sel = all.find((p) => p.id === selId) ?? all[0];
  const [spec, setSpec] = useState<ZetaSpec>(specOf(sel));
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const dirty = !same(spec, specOf(sel));

  const config = zetaConfig(
    sel.id + (dirty ? ':mod' : '') + (duration !== 120 ? `:${duration}s` : ''),
    `Zetamac ${sel.name}${dirty ? ' (modified)' : ''}${duration !== 120 ? ` · ${duration}s` : ''}`,
    spec,
    duration,
  );
  const go = () => start(config);
  useStartKey(go);

  const select = (p: Preset) => {
    setSelId(p.id);
    setSpec(specOf(p));
  };
  const history = sessions.filter((s) => s.presetId === config.presetId).sort((a, b) => (a.date < b.date ? -1 : 1));
  const last5 = history.slice(-5);

  const saveAs = () => {
    const title = name.trim();
    if (!title) return;
    const id = newId('zeta-user');
    savePresets([...userPresets, { id, name: title, builtin: false, config: zetaConfig(id, title, spec) }]);
    setSelId(id);
    setName('');
  };
  const overwrite = () =>
    savePresets(userPresets.map((p) => (p.id === sel.id ? { ...p, config: zetaConfig(p.id, p.name, spec) } : p)));
  const remove = () => {
    savePresets(userPresets.filter((p) => p.id !== sel.id));
    select(ZETA_PRESETS[0]);
  };

  const opRow = (label: string, key: 'add' | 'sub' | 'mul' | 'div', body: React.ReactNode) => (
    <div className="row small">
      <Check
        checked={spec[key]}
        onChange={(on) => {
          const next = { ...spec, [key]: on };
          if (next.add || next.sub || next.mul || next.div) setSpec(next);
        }}
      >
        <span style={{ minWidth: 100, display: 'inline-block' }}>{label}</span>
      </Check>
      {body}
    </div>
  );

  return (
    <div className="page">
      <div className="page-head">
        <h2>Zetamac</h2>
        <span className="muted small">Type the answer; it advances the moment it is correct. No penalty for wrong keystrokes. Score = problems solved.</span>
      </div>

      <div className="preset-list">
        {all.map((p) => (
          <button key={p.id} className={p.id === sel.id ? 'on' : ''} onClick={() => select(p)}>
            <span>{p.name}</span>
            <span className="meta">{describe(specOf(p))}</span>
          </button>
        ))}
      </div>

      <div className="row">
        <span className="muted">Duration</span>
        <Seg value={duration} options={ZETA_DURATIONS.map((d) => ({ value: d, label: `${d}s` }))} onChange={setDuration} />
        <button className="btn" onClick={() => setEditing(!editing)}>
          {editing ? 'Hide ranges' : 'Edit ranges'}
        </button>
        {dirty && <span className="muted small">modified: scores are tracked separately from “{sel.name}”</span>}
      </div>

      {editing && (
        <div className="card">
          {opRow('Addition', 'add', (
            <>
              <RangeEdit value={spec.addA} min={1} max={99999} onChange={(addA) => setSpec({ ...spec, addA })} />
              <span>+</span>
              <RangeEdit value={spec.addB} min={1} max={99999} onChange={(addB) => setSpec({ ...spec, addB })} />
            </>
          ))}
          {opRow('Subtraction', 'sub', <span className="muted">addition problems in reverse</span>)}
          {opRow('Multiplication', 'mul', (
            <>
              <RangeEdit value={spec.mulA} min={1} max={9999} onChange={(mulA) => setSpec({ ...spec, mulA })} />
              <span>×</span>
              <RangeEdit value={spec.mulB} min={1} max={9999} onChange={(mulB) => setSpec({ ...spec, mulB })} />
            </>
          ))}
          {opRow('Division', 'div', <span className="muted">multiplication problems in reverse</span>)}
          <div className="row small">
            <input type="text" placeholder="New preset name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && saveAs()} />
            <button className="btn" onClick={saveAs} disabled={!name.trim()}>Save as new preset</button>
            {!sel.builtin && <button className="btn" onClick={overwrite} disabled={!dirty}>Save changes</button>}
            {!sel.builtin && <button className="btn" onClick={remove}>Delete preset</button>}
            {dirty && <button className="btn link" onClick={() => setSpec(specOf(sel))}>Reset</button>}
          </div>
        </div>
      )}

      <StartBar onStart={go}>
        {history.length > 0 && (
          <span className="muted small">
            {history.length} run{history.length > 1 ? 's' : ''} · best {Math.max(...history.map((s) => s.score))} · last {history[history.length - 1].score} · average of last {last5.length}:{' '}
            {(last5.reduce((s, x) => s + x.score, 0) / last5.length).toFixed(1)}
          </span>
        )}
      </StartBar>
    </div>
  );
}
