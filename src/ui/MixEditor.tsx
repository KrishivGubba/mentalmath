import { cleanDenoms } from '../lib/generate';
import { DEFAULT_SPECS, KIND_LABEL } from '../lib/presets';
import type { BinOp, GenSpec, MixEntry } from '../lib/types';
import { Check, Field, Num, RangeEdit, Seg } from './common';

type Kind = Exclude<GenSpec['kind'], 'zeta'>;
const KINDS = Object.keys(DEFAULT_SPECS) as Kind[];
const OPS: { op: BinOp; label: string }[] = [
  { op: 'add', label: '+' },
  { op: 'sub', label: '−' },
  { op: 'mul', label: '×' },
  { op: 'div', label: '÷' },
];

function OpChecks({ ops, onChange }: { ops: BinOp[]; onChange: (ops: BinOp[]) => void }) {
  return (
    <>
      {OPS.map(({ op, label }) => (
        <Check
          key={op}
          checked={ops.includes(op)}
          onChange={(on) => {
            const next = on ? [...ops, op] : ops.filter((o) => o !== op);
            if (next.length) onChange(next);
          }}
        >
          {label}
        </Check>
      ))}
    </>
  );
}

/** "2-12" or "2,3,4,8" -> list of denominators. */
export function parseDenoms(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const lo = Number(m[1]);
    const hi = m[2] ? Number(m[2]) : lo;
    for (let d = lo; d <= Math.min(hi, 99); d++) out.push(d);
  }
  return cleanDenoms(out);
}

export function denomsText(denoms: number[]): string {
  const d = cleanDenoms(denoms);
  const contiguous = d.every((v, i) => i === 0 || v === d[i - 1] + 1);
  return contiguous && d.length > 2 ? `${d[0]}-${d[d.length - 1]}` : d.join(',');
}

function SpecEditor({ spec, onChange }: { spec: GenSpec; onChange: (s: GenSpec) => void }) {
  switch (spec.kind) {
    case 'intAddSub':
      return (
        <div className="row small">
          <Field label="First operand digits"><RangeEdit value={spec.a} min={1} max={6} width={54} onChange={(a) => onChange({ ...spec, a })} /></Field>
          <Field label="Second operand digits"><RangeEdit value={spec.b} min={1} max={6} width={54} onChange={(b) => onChange({ ...spec, b })} /></Field>
          <Check checked={spec.add} onChange={(add) => (add || spec.sub) && onChange({ ...spec, add })}>+</Check>
          <Check checked={spec.sub} onChange={(sub) => (sub || spec.add) && onChange({ ...spec, sub })}>−</Check>
          <Check checked={spec.allowNegative} onChange={(allowNegative) => onChange({ ...spec, allowNegative })}>allow negative results</Check>
        </div>
      );
    case 'intMul':
      return (
        <div className="row small">
          <Field label="Digits"><RangeEdit value={spec.a} min={1} max={4} width={54} onChange={(a) => onChange({ ...spec, a })} /></Field>
          <Field label="× digits"><RangeEdit value={spec.b} min={1} max={4} width={54} onChange={(b) => onChange({ ...spec, b })} /></Field>
          <Check checked={spec.base} onChange={(base) => onChange({ ...spec, base })}>digit ranges</Check>
          <Check checked={spec.squares} onChange={(squares) => onChange({ ...spec, squares })}>squares to 30</Check>
          <Check checked={spec.x11} onChange={(x11) => onChange({ ...spec, x11 })}>× 11</Check>
          <Check checked={spec.near100} onChange={(near100) => onChange({ ...spec, near100 })}>near-100 pairs</Check>
          <Check checked={spec.x5} onChange={(x5) => onChange({ ...spec, x5 })}>× 5 / 25 / 125</Check>
          <Check checked={spec.allowTens} onChange={(allowTens) => onChange({ ...spec, allowTens })}>allow multiples of 10</Check>
        </div>
      );
    case 'intDiv':
      return (
        <div className="row small">
          <Field label="Divisor digits"><RangeEdit value={spec.divisor} min={1} max={4} width={54} onChange={(divisor) => onChange({ ...spec, divisor })} /></Field>
          <Field label="Answer digits"><RangeEdit value={spec.quotient} min={1} max={4} width={54} onChange={(quotient) => onChange({ ...spec, quotient })} /></Field>
          <Field label="Answers">
            <Seg
              value={spec.places}
              options={[{ value: 0, label: 'whole' }, { value: 1, label: '1 dp' }, { value: 2, label: 'up to 2 dp' }]}
              onChange={(places) => onChange({ ...spec, places })}
            />
          </Field>
        </div>
      );
    case 'decimal':
      return (
        <div className="row small">
          <OpChecks ops={spec.ops} onChange={(ops) => onChange({ ...spec, ops })} />
          <Field label="Smallest place">
            <Seg
              value={spec.places}
              options={[{ value: 1, label: '0.1' }, { value: 2, label: '0.01' }, { value: 3, label: '0.001' }]}
              onChange={(places) => onChange({ ...spec, places })}
            />
          </Field>
          <Field label="Numbers under">
            <Seg
              value={spec.maxWhole}
              options={[{ value: 10, label: '10' }, { value: 100, label: '100' }, { value: 1000, label: '1,000' }]}
              onChange={(maxWhole) => onChange({ ...spec, maxWhole })}
            />
          </Field>
        </div>
      );
    case 'fraction':
      return (
        <div className="row small">
          <OpChecks ops={spec.ops} onChange={(ops) => onChange({ ...spec, ops })} />
          <Field label="Denominators">
            <input
              type="text"
              key={denomsText(spec.denoms)}
              defaultValue={denomsText(spec.denoms)}
              style={{ width: 130 }}
              onBlur={(e) => onChange({ ...spec, denoms: parseDenoms(e.target.value) })}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </Field>
          <span className="muted">e.g. 2-12 or 2,3,4,8</span>
        </div>
      );
    case 'fracConv':
      return (
        <div className="row small">
          <Check checked={spec.toDec} onChange={(toDec) => (toDec || spec.toFrac) && onChange({ ...spec, toDec })}>fraction → decimal</Check>
          <Check checked={spec.toFrac} onChange={(toFrac) => (toFrac || spec.toDec) && onChange({ ...spec, toFrac })}>decimal → fraction</Check>
          <span className="muted">halves to twelfths; repeating decimals to 3 places</span>
        </div>
      );
    case 'percent':
      return (
        <div className="row small">
          <Check checked={spec.of} onChange={(of) => onChange({ ...spec, of })}>X% of Y</Check>
          <Check checked={spec.change} onChange={(change) => onChange({ ...spec, change })}>percent change</Check>
          <Check checked={spec.whatPct} onChange={(whatPct) => onChange({ ...spec, whatPct })}>A is what % of B</Check>
        </div>
      );
    case 'timesTable':
      return (
        <div className="row small">
          <Field label="From"><RangeEdit value={spec.a} min={2} max={30} width={54} onChange={(a) => onChange({ ...spec, a })} /></Field>
          <Field label="×"><RangeEdit value={spec.b} min={2} max={30} width={54} onChange={(b) => onChange({ ...spec, b })} /></Field>
          <Check checked={spec.allowTens} onChange={(allowTens) => onChange({ ...spec, allowTens })}>include × 10</Check>
        </div>
      );
    case 'squares':
      return (
        <div className="row small">
          <Field label="From">
            <RangeEdit value={[spec.min, spec.max]} min={2} max={99} width={54} onChange={([min, max]) => onChange({ ...spec, min, max })} />
          </Field>
          <Check checked={spec.allowTens} onChange={(allowTens) => onChange({ ...spec, allowTens })}>include multiples of 10</Check>
        </div>
      );
    case 'zeta':
      return null;
  }
}

export function MixEditor({ mix, onChange }: { mix: MixEntry[]; onChange: (mix: MixEntry[]) => void }) {
  const set = (i: number, entry: MixEntry) => onChange(mix.map((e, j) => (j === i ? entry : e)));
  return (
    <div className="section">
      {mix.map((entry, i) => (
        <div className="mix-row" key={i}>
          <div className="row">
            <select
              value={entry.spec.kind}
              onChange={(e) => set(i, { ...entry, spec: DEFAULT_SPECS[e.target.value as Kind]() })}
              aria-label="Problem type"
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>{KIND_LABEL[k]}</option>
              ))}
            </select>
            <Field label="Weight"><Num value={entry.weight} min={1} max={20} width={56} onChange={(weight) => set(i, { ...entry, weight })} /></Field>
            <span className="grow" />
            <button className="btn link" onClick={() => onChange(mix.filter((_, j) => j !== i))} disabled={mix.length <= 1}>
              Remove
            </button>
          </div>
          <SpecEditor spec={entry.spec} onChange={(spec) => set(i, { ...entry, spec })} />
        </div>
      ))}
      <div>
        <button className="btn" onClick={() => onChange([...mix, { spec: DEFAULT_SPECS.intAddSub(), weight: 1 }])}>
          Add problem type
        </button>
      </div>
    </div>
  );
}
