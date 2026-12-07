import { useEffect, useRef, useState, type ReactNode } from 'react';
import { loadUi, saveUi } from '../lib/storage';
import type { Range } from '../lib/types';

export function Seg<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** Number box that lets you clear and retype; commits a clamped integer on every valid edit. */
export function Num({
  value,
  onChange,
  min,
  max,
  step = 1,
  width,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  width?: number;
}) {
  const [text, setText] = useState(String(value));
  const last = useRef(value);
  if (last.current !== value) {
    last.current = value;
    if (Number(text) !== value) setText(String(value));
  }
  return (
    <input
      type="number"
      value={text}
      min={min}
      max={max}
      step={step}
      style={width ? { width } : undefined}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(n)) {
          const clamped = Math.min(max, Math.max(min, n));
          last.current = clamped;
          onChange(clamped);
        }
      }}
      onBlur={() => setText(String(last.current))}
    />
  );
}

export function RangeEdit({ value, onChange, min, max, width }: { value: Range; onChange: (v: Range) => void; min: number; max: number; width?: number }) {
  return (
    <>
      <Num value={value[0]} min={min} max={max} width={width} onChange={(v) => onChange([v, Math.max(v, value[1])])} />
      <span>to</span>
      <Num value={value[1]} min={min} max={max} width={width} onChange={(v) => onChange([Math.min(v, value[0]), v])} />
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="field">
      <span>{label}</span>
      {children}
    </span>
  );
}

/** State that survives reloads (stored under one localStorage key). */
export function usePersisted<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => loadUi(key, initial));
  return [
    value,
    (v: T) => {
      setValue(v);
      saveUi(key, v);
    },
  ];
}

/** Enter starts the drill from a setup page, unless focus is in a form control. */
export function useStartKey(start: () => void) {
  const ref = useRef(start);
  ref.current = start;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      e.preventDefault();
      ref.current();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
}

export function StartBar({ onStart, children }: { onStart: () => void; children?: ReactNode }) {
  return (
    <div className="row">
      <button className="btn primary big" onClick={onStart}>
        Start
      </button>
      <span className="muted small">
        <kbd>Enter</kbd> to start
      </span>
      {children}
    </div>
  );
}
