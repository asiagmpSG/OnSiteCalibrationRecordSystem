import { useId } from 'react';

const W = 640;
const H = 200;
const PAD = { left: 48, right: 12, top: 14, bottom: 26 };

const hm = (iso) => iso.slice(11, 16);

/**
 * The whole recording as a line, with the tolerance band (set point ± tolerance) in pale green,
 * the set point dashed, and the recording window shaded between its START and END lines.
 * Display only: positions come from the reading times and values; nothing is calculated for results.
 * The scale covers the tolerance band with some room; readings far outside it (e.g. room temperature
 * at the start) are cut off at the edge.
 */
export default function WindowGraph({ readings, window, setpoint, tolerance }) {
  const clipId = useId();
  const points = readings.filter((r) => r.timestamp && r.value !== null).map((r) => ({ t: Date.parse(r.timestamp), v: Number(r.value), iso: r.timestamp }));
  if (points.length < 2) return null;

  const sp = Number(setpoint);
  const tol = Number(tolerance);
  const values = points.map((p) => p.v);
  const lo = Math.max(Math.min(sp - tol * 1.25, ...values), sp - tol * 1.6);
  const hi = Math.min(Math.max(sp + tol * 1.25, ...values), sp + tol * 1.6);
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (t) => PAD.left + ((t - t0) / (t1 - t0 || 1)) * plotW;
  const y = (v) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join(' ');
  const ws = window ? Date.parse(window.start) : null;
  const we = window ? Date.parse(window.end) : null;
  const ticks = [0, 1 / 3, 2 / 3, 1].map((f) => points[Math.round(f * (points.length - 1))]);
  const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

  return (
    <svg className="window-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Readings over the whole recording; tolerance ${fmt(sp - tol)} to ${fmt(sp + tol)} °C; the recording window is shaded`}>
      <defs>
        <clipPath id={clipId}><rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} /></clipPath>
      </defs>
      <rect x={PAD.left} y={y(sp + tol)} width={plotW} height={y(sp - tol) - y(sp + tol)} fill="#f0fdf4" />
      {window && (
        <>
          <rect x={x(ws)} y={PAD.top} width={x(we) - x(ws)} height={plotH} fill="#bbf7d0" opacity="0.55" />
          <line x1={x(ws)} x2={x(ws)} y1={PAD.top} y2={PAD.top + plotH} stroke="#15803d" strokeWidth="2" />
          <line x1={x(we)} x2={x(we)} y1={PAD.top} y2={PAD.top + plotH} stroke="#374151" strokeWidth="2" />
        </>
      )}
      {[sp + tol, sp, sp - tol].map((v) => (
        <g key={v}>
          <line x1={PAD.left} x2={PAD.left + plotW} y1={y(v)} y2={y(v)} stroke={v === sp ? '#15803d' : '#86c99b'} strokeDasharray={v === sp ? '4 4' : undefined} />
          <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="axis">{fmt(v)}</text>
        </g>
      ))}
      <text x={PAD.left + plotW - 4} y={y(sp + tol) - 4} textAnchor="end" className="axis band">tolerance ± {fmt(tol)} °C</text>
      <path d={line} fill="none" stroke="#1f2937" strokeWidth="1.6" clipPath={`url(#${clipId})`} />
      {ticks.map((p, i) => (
        <text key={i} x={x(p.t)} y={H - 8} textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'} className="axis">{hm(p.iso)}</text>
      ))}
    </svg>
  );
}
