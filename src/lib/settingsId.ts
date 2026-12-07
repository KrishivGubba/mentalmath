import type { BinOp, GenSpec, Range, SessionRecord } from './types';

/**
 * Everything that determines what a run asked and how it was scored, in a fixed shape.
 * Two runs with the same value here are directly comparable, whatever their preset was called.
 */
export function settingsObject(s: SessionRecord) {
  const st = s.settings;
  return {
    mode: s.mode,
    input: st.input,
    autoSubmit: st.autoSubmit,
    timeLimit: st.timeLimit,
    questionCount: st.questionCount,
    penalty: st.penalty,
    allowSkip: st.allowSkip,
    missingRate: st.missingRate,
    mix: st.mix,
  };
}

/** JSON with object keys sorted, so equal settings always give the same text. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

export const settingsJson = (s: SessionRecord): string => canonical(settingsObject(s));

/** cyrb53: a small, well-distributed 53-bit string hash. Not cryptographic; used only for grouping. */
function hash53(str: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** Ten hex characters identifying a run's exact settings. */
export const settingsId = (s: SessionRecord): string => hash53(settingsJson(s)).toString(16).padStart(14, '0').slice(-10);

// ---------- human-readable description ----------

const OPS: Record<BinOp, string> = { add: 'add', sub: 'subtract', mul: 'multiply', div: 'divide' };
const span = (r: Range): string => (r[0] === r[1] ? `${r[0]}` : `${r[0]}–${r[1]}`);
const digits = (r: Range): string => `${span(r)}-digit`;

/** 2,3,4,5,8 -> "2–5, 8" */
function compact(nums: number[]): string {
  const xs = [...new Set(nums)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < xs.length; i++) {
    let j = i;
    while (j + 1 < xs.length && xs[j + 1] === xs[j] + 1) j++;
    parts.push(j > i + 1 ? `${xs[i]}–${xs[j]}` : j > i ? `${xs[i]}, ${xs[j]}` : `${xs[i]}`);
    i = j;
  }
  return parts.join(', ');
}

export function describeSpec(spec: GenSpec): string {
  switch (spec.kind) {
    case 'intAddSub': {
      const ops = [spec.add && 'add', spec.sub && 'subtract'].filter(Boolean).join('/');
      return `integer ${ops} ${digits(spec.a)} with ${digits(spec.b)}${spec.allowNegative ? ', negative answers allowed' : ''}`;
    }
    case 'intMul': {
      const parts = [
        spec.base && `${digits(spec.a)} × ${digits(spec.b)}`,
        spec.squares && 'squares 1–30',
        spec.x11 && '×11',
        spec.near100 && 'near 100',
        spec.x5 && '×5/25/125',
      ].filter(Boolean);
      return `integer multiply ${parts.join(', ')}${spec.allowTens ? ', multiples of 10 allowed' : ''}`;
    }
    case 'intDiv':
      return `integer divide ${digits(spec.divisor)} divisor, ${digits(spec.quotient)} quotient${spec.places ? `, answers up to ${spec.places} dp` : ''}`;
    case 'decimal':
      return `decimal ${spec.ops.map((o) => OPS[o]).join('/')}, up to ${spec.places} dp, values under ${spec.maxWhole}`;
    case 'fraction':
      return `fraction ${spec.ops.map((o) => OPS[o]).join('/')}, denominators ${compact(spec.denoms)}`;
    case 'fracConv': {
      const dir = [spec.toDec && 'fraction→decimal', spec.toFrac && 'decimal→fraction'].filter(Boolean).join(' and ');
      return `${dir}${spec.only ? ` (only ${spec.only[0]}/${spec.only[1]})` : ''}`;
    }
    case 'percent':
      return `percent ${[spec.of && 'X% of Y', spec.change && '% change', spec.whatPct && 'what % of'].filter(Boolean).join(', ')}`;
    case 'timesTable':
      return `times tables ${span(spec.a)} × ${span(spec.b)}${spec.allowTens ? ', ×10 allowed' : ''}`;
    case 'squares':
      return `squares ${spec.min}–${spec.max}${spec.allowTens ? ', multiples of 10 allowed' : ''}`;
    case 'zeta': {
      const addOps = [spec.add && 'add', spec.sub && 'subtract'].filter(Boolean).join('/');
      const mulOps = [spec.mul && 'multiply', spec.div && 'divide'].filter(Boolean).join('/');
      return [
        addOps && `${addOps} (${span(spec.addA)}) + (${span(spec.addB)})`,
        mulOps && `${mulOps} (${span(spec.mulA)}) × (${span(spec.mulB)})`,
      ].filter(Boolean).join(', ');
    }
  }
}

/** One line: how answers were given and scored, then the problem mix with each entry's share. */
export function describeSettings(s: SessionRecord): string {
  const st = s.settings;
  const rules = [
    st.input === 'mcq' ? 'multiple choice' : st.autoSubmit ? 'typed, auto-submit' : 'typed, Enter to submit',
    st.timeLimit !== null && `${st.timeLimit}s limit`,
    st.questionCount !== null && `${st.questionCount} questions`,
    st.timeLimit === null && st.questionCount === null && 'untimed',
    st.penalty !== 0 && `${st.penalty} per wrong answer`,
    st.allowSkip && 'skip allowed',
    s.mode === 'learn' && 'steps shown after each answer',
  ].filter(Boolean);
  const total = st.mix.reduce((n, m) => n + m.weight, 0);
  const mix = !st.mix.length
    ? 'fixed list of earlier mistakes'
    : st.mix
        .map((m) => {
          const share = st.mix.length > 1 && total > 0 ? `${Math.round((m.weight / total) * 100)}% ` : '';
          const missing = m.missing !== undefined ? ` (${Math.round(m.missing * 100)}% missing-operand)` : '';
          return `${share}${describeSpec(m.spec)}${missing}`;
        })
        .join('; ');
  const missingRate = st.missingRate > 0 ? `; ${Math.round(st.missingRate * 100)}% shown as missing-operand` : '';
  return `${rules.join(', ')}. Mix: ${mix}${missingRate}`;
}
