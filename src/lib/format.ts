/** Insert thousands separators into every number in a string: "5203 − 478" -> "5,203 − 478". */
export function withSeparators(text: string): string {
  return text.replace(/\d+(\.\d+)?/g, (m) => {
    const dot = m.indexOf('.');
    const int = dot === -1 ? m : m.slice(0, dot);
    const frac = dot === -1 ? '' : m.slice(dot);
    if (int.length < 4) return m;
    return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + frac;
  });
}

export const show = (text: string, separators: boolean): string =>
  separators ? withSeparators(text) : text;

export function fmtMs(ms: number): string {
  return (ms / 1000).toFixed(ms < 10000 ? 2 : 1) + 's';
}

export function fmtDuration(sec: number): string {
  const s = Math.round(sec);
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
}

export const fmtPct = (x: number): string => (Number.isFinite(x) ? Math.round(x * 100) + '%' : '–');
