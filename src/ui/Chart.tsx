import { useEffect, useRef, useState } from 'react';
import { fmtMs } from '../lib/format';
import { linreg, type TimeBin, type TimeProfile } from '../lib/stats';

interface Point {
  date: string;
  score: number;
}

const H = 260;
const M = { top: 16, right: 44, bottom: 28, left: 40 };

function niceTicks(lo: number, hi: number, target = 5): number[] {
  const span = Math.max(hi - lo, 1);
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag);
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(v);
  return out;
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Score per session (in order) with a least-squares trend line. */
export function ScoreChart({ points }: { points: Point[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const n = points.length;
  const scores = points.map((p) => p.score);
  const ticks = niceTicks(Math.min(...scores), Math.max(...scores));
  const y0 = ticks[0];
  const y1 = ticks[ticks.length - 1];
  const iw = Math.max(width - M.left - M.right, 10);
  const ih = H - M.top - M.bottom;
  const x = (i: number) => M.left + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => M.top + ih - ((v - y0) / (y1 - y0 || 1)) * ih;
  const fit = linreg(scores);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.score).toFixed(1)}`).join('');
  const xTickCount = Math.min(n, Math.max(2, Math.floor(iw / 110)));
  const xTicks = [...new Set(Array.from({ length: xTickCount }, (_, k) => Math.round((k * (n - 1)) / Math.max(xTickCount - 1, 1))))];
  const clampY = (v: number) => Math.min(Math.max(v, y0), y1);

  const onMove = (e: React.MouseEvent) => {
    const rect = wrap.current!.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = n === 1 ? 0 : Math.round(((px - M.left) / iw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  return (
    <div>
      <div className="chart" ref={wrap} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg height={H} role="img" aria-label="Score per session with trend line">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={M.left + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--muted)">{t}</text>
            </g>
          ))}
          {xTicks.map((i) => (
            <text key={i} x={x(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize={12} fill="var(--muted)">
              {shortDate(points[i].date)}
            </text>
          ))}
          {fit && (
            <line
              x1={x(0)} y1={y(clampY(fit.intercept))}
              x2={x(n - 1)} y2={y(clampY(fit.intercept + fit.slope * (n - 1)))}
              stroke="var(--muted)" strokeWidth={2} strokeDasharray="6 5"
            />
          )}
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {n <= 40 && points.map((p, i) => (
            <circle key={i} cx={x(i)} cy={y(p.score)} r={4} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
          ))}
          <text x={x(n - 1) + 8} y={y(scores[n - 1])} dy="0.32em" fontSize={13} fontWeight={600} fill="var(--text)">{scores[n - 1]}</text>
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + ih} stroke="var(--muted)" strokeWidth={1} />
              <circle cx={x(hover)} cy={y(scores[hover])} r={5} fill="var(--accent)" stroke="var(--bg)" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <div className="tip" style={{ left: Math.min(Math.max(x(hover), 70), width - 70), top: y(scores[hover]) - 10 }}>
            <strong>{scores[hover]}</strong> · run {hover + 1} · {new Date(points[hover].date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </div>
        )}
      </div>
      <div className="legend">
        <span><span className="swatch" />Score per run</span>
        {fit && (
          <span>
            <span className="swatch trend" />Trend: {fit.slope >= 0 ? '+' : '−'}{Math.abs(fit.slope).toFixed(2)} per run
          </span>
        )}
        <span>Best {Math.max(...scores)} · average {(scores.reduce((s, v) => s + v, 0) / n).toFixed(1)} · {n} run{n > 1 ? 's' : ''}</span>
      </div>
    </div>
  );
}

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [wrap, width];
}

const secs = (ms: number) => `${Number((ms / 1000).toFixed(2))}s`;
export const binLabel = (b: TimeBin) => (b.hiMs === null ? `${secs(b.loMs)} or more` : `${secs(b.loMs)}–${secs(b.hiMs)}`);

const HH = 220;
const HM = { top: 30, right: 12, bottom: 28, left: 34 };

/**
 * Number of problems per time band. The last band may be open-ended ("8s+") and collects the
 * long tail. Clicking a bar selects that band; the caller filters the problem list with it.
 */
export function TimeHistogram({
  profile,
  selected,
  onSelect,
}: {
  profile: TimeProfile;
  selected: number | null;
  onSelect: (bin: number | null) => void;
}) {
  const [wrap, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const { bins, stepMs, medianMs, meanMs, n } = profile;
  const nb = bins.length;
  const iw = Math.max(width - HM.left - HM.right, 10);
  const ih = HH - HM.top - HM.bottom;
  const bw = iw / nb;
  const maxCount = Math.max(...bins.map((b) => b.idx.length));
  const ticks = niceTicks(0, maxCount, 4).filter((t) => Number.isInteger(t));
  const top = ticks[ticks.length - 1];
  const y = (c: number) => HM.top + ih - (c / top) * ih;
  // Time maps linearly onto the regular bins; anything in the tail sits in the middle of the last bar.
  const hasTail = bins[nb - 1].hiMs === null;
  const regular = hasTail ? nb - 1 : nb;
  const xOf = (ms: number) => HM.left + (ms < regular * stepMs ? (ms / stepMs) * bw : (nb - 0.5) * bw);
  const labelEvery = Math.max(1, Math.ceil(46 / bw));
  const medianX = xOf(medianMs);
  const meanX = xOf(meanMs);
  const meanRight = meanX >= medianX;

  const bar = (i: number) => {
    const c = bins[i].idx.length;
    const x0 = HM.left + i * bw + 1;
    const w = Math.max(bw - 2, 1);
    const h = c ? Math.max(HM.top + ih - y(c), 2) : 0;
    const r = Math.min(4, w / 2, h);
    const yt = HM.top + ih - h;
    return `M${x0},${HM.top + ih}V${yt + r}Q${x0},${yt} ${x0 + r},${yt}H${x0 + w - r}Q${x0 + w},${yt} ${x0 + w},${yt + r}V${HM.top + ih}Z`;
  };

  return (
    <div className="chart" ref={wrap} onMouseLeave={() => setHover(null)}>
      <svg height={HH} role="img" aria-label="Number of problems by time taken">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={HM.left} x2={HM.left + iw} y1={y(t)} y2={y(t)} stroke="var(--grid)" strokeWidth={1} />
            <text x={HM.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--muted)">{t}</text>
          </g>
        ))}
        {bins.map((b, i) => (
          <g key={i}>
            {b.idx.length > 0 && (
              <path d={bar(i)} fill="var(--accent)" opacity={selected !== null && selected !== i ? 0.3 : hover !== null && hover !== i ? 0.75 : 1} />
            )}
            {i % labelEvery === 0 && (
              <text x={HM.left + i * bw} y={HH - 8} textAnchor={i === 0 ? 'start' : 'middle'} fontSize={12} fill="var(--muted)">
                {b.hiMs === null ? `${secs(b.loMs)}+` : secs(b.loMs)}
              </text>
            )}
          </g>
        ))}
        <line x1={medianX} x2={medianX} y1={HM.top - 6} y2={HM.top + ih} stroke="var(--text)" strokeWidth={2} />
        <text x={medianX + (meanRight ? -6 : 6)} y={HM.top - 14} textAnchor={meanRight ? 'end' : 'start'} fontSize={12} fontWeight={600} fill="var(--text)">
          median {fmtMs(medianMs)}
        </text>
        <line x1={meanX} x2={meanX} y1={HM.top - 6} y2={HM.top + ih} stroke="var(--muted)" strokeWidth={2} strokeDasharray="5 4" />
        <text x={meanX + (meanRight ? 6 : -6)} y={HM.top - 14} textAnchor={meanRight ? 'start' : 'end'} fontSize={12} fill="var(--muted)">
          average {fmtMs(meanMs)}
        </text>
        {/* Full-height hit targets, larger than the bars themselves. */}
        {bins.map((b, i) => (
          <rect
            key={i} x={HM.left + i * bw} y={HM.top} width={bw} height={ih} fill="transparent"
            style={{ cursor: b.idx.length ? 'pointer' : 'default' }}
            onMouseEnter={() => setHover(i)}
            onClick={() => b.idx.length && onSelect(selected === i ? null : i)}
          />
        ))}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: Math.min(Math.max(HM.left + (hover + 0.5) * bw, 90), width - 90), top: y(bins[hover].idx.length) - 8 }}>
          <strong>{bins[hover].idx.length}</strong> problem{bins[hover].idx.length === 1 ? '' : 's'} · {binLabel(bins[hover])} · {Math.round((bins[hover].idx.length / n) * 100)}%
        </div>
      )}
    </div>
  );
}
