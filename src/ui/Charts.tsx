import { useId, useState } from 'react';
import { num } from '../i18n/strings';

export interface Point { label: string; value: number; note?: string }
const W = 520, H = 170, L = 38, B = 20;
const nice = (m: number) => { const p = 10 ** Math.floor(Math.log10(Math.max(m, 1e-6))); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= m) ?? m; };

/** One series over time with a crosshair. The axis starts at `min` when the data never comes near zero. */
export function Line({ title, data, max, unit = '', min = 0, d = 0 }: { title: string; data: Point[]; max?: number; min?: number; unit?: string; d?: number }) {
  const [at, set] = useState<number | null>(null), id = useId(); const top = max ?? min + nice(Math.max(...data.map((p) => p.value - min), 1)); const n = data.length, x = (i: number) => (n < 2 ? (L + W) / 2 : L + 8 + (i / (n - 1)) * (W - L - 20)), y = (v: number) => 12 + (1 - (v - min) / (top - min)) * (H - 12 - B); const i = at ?? n - 1, p = data[i];
  return <figure className="chart"><figcaption id={id}><b>{title}</b>{p && <span dir="ltr">{num(p.value, d)}{unit}<small>{p.label}{p.note ? ` · ${p.note}` : ''}</small></span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={id} tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowLeft') set(Math.max(0, i - 1)); if (e.key === 'ArrowRight') set(Math.min(n - 1, i + 1)); }} onPointerLeave={() => set(null)} onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; set(Math.max(0, Math.min(n - 1, Math.round(((px - L - 8) / (W - L - 20)) * (n - 1))))); }}>
      {[0, 0.5, 1].map((k) => <g key={k}><line className="grid" x1={L} x2={W} y1={y(min + (top - min) * k)} y2={y(min + (top - min) * k)} /><text x={L - 6} y={y(min + (top - min) * k) + 4} textAnchor="end">{num(min + (top - min) * k, top - min < 4 ? 1 : 0)}</text></g>)}
      {p && at !== null && <line className="cross" x1={x(i)} x2={x(i)} y1={12} y2={H - B} />}<polyline className="line" points={data.map((q, k) => `${x(k)},${y(q.value)}`).join(' ')} />{p && <circle className="mark" cx={x(i)} cy={y(p.value)} r={5} />}
    </svg></figure>;
}
export function Bars({ title, data, max, unit = '' }: { title: string; data: Point[]; max?: number; unit?: string }) {
  const top = max ?? Math.max(...data.map((p) => p.value), 1); return <figure className="chart"><figcaption><b>{title}</b></figcaption><ul className="bars">{data.map((p) => <li key={p.label} title={p.note}><span>{p.label}</span><i><u style={{ width: `${(p.value / top) * 100}%` }} /></i><b dir="ltr">{num(p.value)}{unit}</b><small>{p.note}</small></li>)}</ul></figure>;
}
/** Impacts relative to the centre of ring targets; rings are drawn to the same scale. */
export function Impacts({ title, pts, radius }: { title: string; pts: { x: number; y: number; ring: number }[]; radius: number }) {
  const [at, set] = useState<number | null>(null), k = 90 / radius, p = at === null ? null : pts[at]; return <figure className="chart impacts"><figcaption><b>{title}</b><span dir="ltr">{p ? `${num(p.ring)} · ${num(p.x * 100, 1)}, ${num(p.y * 100, 1)} cm` : num(pts.length)}</span></figcaption><svg viewBox="-100 -100 200 200" role="img" aria-label={title} onPointerLeave={() => set(null)}>{[90, 72, 54, 36, 18].map((r) => <circle key={r} className="ring" r={r} />)}<path className="grid" d="M-96 0H96M0-96V96" />{pts.map((q, i) => <circle key={i} className="imp" cx={q.x * k} cy={-q.y * k} r={at === i ? 4.5 : 3} onPointerEnter={() => set(i)} onPointerDown={() => set(i)} />)}</svg></figure>;
}
