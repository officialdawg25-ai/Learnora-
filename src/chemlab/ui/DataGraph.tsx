import { rich, richSvg } from '../../physicslab/ui/rich';
import type { GraphSpec } from '../learning/graphs';

// A plain SVG scientific graph: labelled axes with units, even ticks, the learner's points joined in order.
// It draws only the points it is given (recorded values) and never smooths or extrapolates them. A spec may
// carry a straight line calculated from those same points; it is drawn dashed and labelled as calculated.

const W = 340, H = 220, L = 46, R = 12, T = 14, B = 40;
const COLOURS = ['#1f5f8b', '#b5532b'];

function niceStep(span: number, target = 5) {
  const raw = span / target; const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
function axis(min: number, max: number) {
  if (max - min < 1e-9) { min -= 1; max += 1; }
  const step = niceStep(max - min); const lo = Math.floor(min / step) * step; const hi = Math.ceil(max / step) * step;
  const ticks: number[] = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(6)));
  return { lo, hi, ticks };
}
const fmt = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v)) : String(Number(v.toFixed(1))));
/** Tick labels keep every significant decimal of the tick (a tick at 1.25 is labelled 1.25, never 1.3). */
const tickFmt = (v: number) => String(Number(v.toFixed(6)));

const named = (a: { label: string; unit: string }) => (a.unit ? `${a.label} (${a.unit})` : a.label);
export function DataGraph({ spec }: { spec: GraphSpec }) {
  const all = spec.series.flatMap((s) => s.points);
  const count = all.length;
  const summary = `${spec.title}: ${count} recorded point${count === 1 ? '' : 's'}${count ? `, ${spec.x.label.toLowerCase()} ${fmt(Math.min(...all.map((p) => p.x)))} to ${fmt(Math.max(...all.map((p) => p.x)))} ${spec.x.unit}, ${spec.y.label.toLowerCase()} ${fmt(Math.min(...all.map((p) => p.y)))} to ${fmt(Math.max(...all.map((p) => p.y)))} ${spec.y.unit}` : ''}.`;
  if (count === 0) return <figure className="cl-graph empty"><figcaption><b>{spec.title}</b><span>Your graph appears here as you record readings.</span></figcaption></figure>;
  const xa = axis(Math.min(0, ...all.map((p) => p.x)), Math.max(...all.map((p) => p.x)));
  const ya = axis(spec.fit ? Math.min(0, ...all.map((p) => p.y)) : Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)));
  const sx = (x: number) => L + ((x - xa.lo) / (xa.hi - xa.lo)) * (W - L - R);
  const sy = (y: number) => H - B - ((y - ya.lo) / (ya.hi - ya.lo)) * (H - T - B);
  const hasCorrected = all.some((p) => p.corrected);
  return <figure className="cl-graph">
    <figcaption><b>{rich(spec.title)}</b><span>{spec.note}</span></figcaption>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} preserveAspectRatio="xMidYMid meet">
      {ya.ticks.map((t) => <g key={'y' + t}><line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} className="grid" /><text x={L - 6} y={sy(t)} className="tick" textAnchor="end" dominantBaseline="middle">{tickFmt(t)}</text></g>)}
      {xa.ticks.map((t) => <g key={'x' + t}><line y1={T} y2={H - B} x1={sx(t)} x2={sx(t)} className="grid" /><text x={sx(t)} y={H - B + 14} className="tick" textAnchor="middle">{tickFmt(t)}</text></g>)}
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" /><line x1={L} x2={L} y1={T} y2={H - B} className="axis" />
      <text x={(L + W - R) / 2} y={H - 6} className="label" textAnchor="middle">{richSvg(named(spec.x))}</text>
      <text transform={`translate(12 ${(T + H - B) / 2}) rotate(-90)`} className="label" textAnchor="middle">{richSvg(named(spec.y))}</text>
      {spec.series.map((s, i) => <g key={s.name} style={{ color: COLOURS[i % COLOURS.length] }}>
        {s.points.length > 1 && !spec.scatter && <polyline points={s.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} className="line" />}
        {s.points.map((p) => <circle key={p.key} cx={sx(p.x)} cy={sy(p.y)} r={3.2} className={p.corrected ? 'pt corrected' : 'pt'}><title>{`${fmt(p.x)} ${spec.x.unit}: ${p.y} ${spec.y.unit}${p.corrected ? ' (corrected)' : ''}`}</title></circle>)}
      </g>)}
      {spec.fit && (() => { const f = spec.fit; const y = (x: number) => f.slope * x + f.intercept; const at = f.slope ? [(ya.lo - f.intercept) / f.slope, (ya.hi - f.intercept) / f.slope].sort((a, b) => a - b) : [xa.lo, xa.hi], x0 = Math.max(xa.lo, at[0]), x1 = Math.min(xa.hi, at[1]);
        return <line x1={sx(x0)} y1={sy(y(x0))} x2={sx(x1)} y2={sy(y(x1))} className="fit" />; })()}
    </svg>
    {(spec.series.length > 1 || hasCorrected || spec.fit) && <ul className="cl-graph-key">
      {spec.series.length > 1 && spec.series.map((s, i) => <li key={s.name}><i style={{ background: COLOURS[i % COLOURS.length] }} />{s.name}</li>)}
      {hasCorrected && <li><i className="hollow" />Corrected reading</li>}
      {spec.fit && <li><i className="dash" />{spec.fit.label}</li>}
    </ul>}
  </figure>;
}
