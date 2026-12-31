// The motion viewer: the last run, drawn from the engine's own numbers. Pause it, step to any moment, slow it
// down, and see velocity, acceleration and force as arrows. Also free-body diagrams and the prediction form.
// It holds no science of its own and needs no 3D.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { num, type Arrow, type ArrowKind, type FreeBody, type Motion, type Trace } from '../engine/motion';
import { rich, richSvg } from './rich';
import type { LPredict } from '../learning/experiment';
import type { MotionClock } from './motionClock';

export const ARROW: Record<ArrowKind, { name: string; colour: string; dash?: string }> = {
  v: { name: 'Velocity', colour: '#1f5f8b' }, vx: { name: 'Horizontal velocity', colour: '#14695f', dash: '7 3' }, vy: { name: 'Vertical velocity', colour: '#8a4a00', dash: '2.5 2.5' },
  a: { name: 'Acceleration', colour: '#a3231b' }, F: { name: 'Force', colour: '#6a3a94' }, p: { name: 'Momentum', colour: '#1f5f8b' },
};
const family = (k: ArrowKind) => (k === 'vx' || k === 'vy' ? 'v' : k);
/** Longest arrow of each family over the run, so that arrows keep one scale from start to end. */
export function longest(m: Motion): Partial<Record<string, number>> { const out: Record<string, number> = {}; for (let i = 0; i <= 60; i++) for (const b of m.at((m.duration * i) / 60).bodies) for (const a of b.arrows) out[family(a.kind)] = Math.max(out[family(a.kind)] ?? 0, Math.hypot(a.x, a.y)); return out; }

const W = 340;
function Vector({ x, y, dx, dy, kind, label, below }: { x: number; y: number; dx: number; dy: number; kind: ArrowKind; label: string; below?: boolean }) {
  const L = Math.hypot(dx, dy); if (L < 3) return null; const ux = dx / L, uy = dy / L, h = Math.min(7, L * 0.6), ex = x + dx, ey = y + dy, c = ARROW[kind];
  return <g stroke={c.colour} fill={c.colour}><line x1={x} y1={y} x2={ex - ux * h} y2={ey - uy * h} strokeWidth={2.4} strokeDasharray={c.dash} /><path stroke="none" d={`M${ex} ${ey}L${ex - ux * h - uy * h * 0.55} ${ey - uy * h + ux * h * 0.55}L${ex - ux * h + uy * h * 0.55} ${ey - uy * h - ux * h * 0.55}Z`} />
    <text className="mv-tag" stroke="none" x={Math.min(W - 16, Math.max(16, ex + ux * 11))} y={ey + uy * 11 + (Math.abs(uy) < 0.3 ? (below ? 15 : -7) : 4)}>{richSvg(label)}</text></g>;
}

export function MotionView({ clock, motion }: { clock: MotionClock; motion: Motion }) {
  const [, draw] = useState(0); useEffect(() => clock.on(() => draw((n) => n + 1)), [clock]);
  const { world: w } = motion, k = W / (w.x1 - w.x0), H = Math.min(300, Math.max(110, (w.y1 - w.y0) * k)), ky = Math.min(k, H / (w.y1 - w.y0)), ox = (W - (w.x1 - w.x0) * ky) / 2;
  const X = (x: number) => ox + (x - w.x0) * ky, Y = (y: number) => H - (y - w.y0) * ky;
  const max = useMemo(() => longest(motion), [motion.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = useMemo(() => [...new Set(motion.at(motion.duration * 0.25).bodies.concat(motion.at(motion.duration).bodies, motion.at(0).bodies).flatMap((b) => b.arrows.map((a) => a.kind)))], [motion.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hide, setHide] = useState<ArrowKind[]>([]); const t = Math.min(clock.t, motion.duration), f = motion.at(t);
  const trail = useMemo(() => (motion.trail ?? []).flatMap((id) => Array.from({ length: 13 }, (_, i) => { const q = (motion.duration * i) / 12, b = motion.at(q).bodies.find((x) => x.id === id)!; return { q, x: b.x, y: b.y }; })), [motion.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const path = useMemo(() => (motion.trail ?? []).map((id) => Array.from({ length: 81 }, (_, i) => { const b = motion.at((motion.duration * i) / 80).bodies.find((x) => x.id === id)!; return `${X(b.x).toFixed(1)},${Y(b.y).toFixed(1)}`; }).join(' ')), [motion.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (a: Arrow) => (Math.hypot(a.x, a.y) / (max[family(a.kind)] || 1)) * 62;
  const slow = [1, 0.25, 0.1]; const say = `${f.facts.map(([n, v]) => `${n} ${v}`).join(', ')}. ${f.note}`;
  return <section className="ck mv" aria-label="Motion viewer">
    <h3 className="pl-sub">Motion of the last run</h3>
    <svg className="mv-pic" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`At ${num(t, 2)} seconds: ${say}`}>
      {f.rings?.map((r, i) => <circle key={i} className="mv-ring" cx={X(r.x)} cy={Y(r.y)} r={r.r * ky} style={{ opacity: Math.max(0.15, 0.8 - i * 0.045) }} />)}
      {motion.ground !== undefined && <line className="mv-ground" x1={0} x2={W} y1={Y(motion.ground)} y2={Y(motion.ground)} />}
      {path.map((p, i) => <polyline key={i} className="mv-path" points={p} />)}{trail.map((d, i) => <circle key={i} className={`mv-dot${d.q <= t ? ' past' : ''}`} cx={X(d.x)} cy={Y(d.y)} r={2} />)}
      {f.bodies.map((b) => <g key={b.id}>
        {b.shape === 'ball' ? <circle className="mv-body" cx={X(b.x)} cy={Y(b.y)} r={6} /> : b.shape === 'person' ? <g className="mv-body"><circle cx={X(b.x)} cy={Y(b.y) - 7} r={4} /><rect x={X(b.x) - 4} y={Y(b.y) - 2} width={8} height={11} rx={3} /></g> : <rect className="mv-body" x={X(b.x) - (b.shape === 'source' ? 11 : 0.07 * ky)} y={Y(b.y) - (b.shape === 'source' ? 6 : 0.032 * ky)} width={b.shape === 'source' ? 22 : 0.14 * ky} height={b.shape === 'source' ? 12 : 0.064 * ky} rx={3} />}
        {b.shape !== 'ball' && <text className="mv-name" x={Math.min(W - 24, Math.max(24, X(b.x)))} y={Y(b.y) + (b.shape === 'box' ? 4.5 : b.shape === 'source' ? -11 : 23)}>{b.shape === 'box' && b.label.length > 2 ? '' : b.label}</text>}
        {b.arrows.filter((a) => !hide.includes(a.kind)).map((a) => { const L = at(a), m = Math.hypot(a.x, a.y) || 1; return <Vector key={a.kind} x={X(b.x)} y={Y(b.y) - (b.shape === 'box' ? 0.032 * ky + 10 : 0)} dx={(a.x / m) * L} dy={(-a.y / m) * L} kind={a.kind} label={a.label} below={a.kind === 'vx' || b.shape === 'person'} />; })}
      </g>)}
    </svg>
    {motion.bench && <p className="tiny">{motion.bench}</p>}
    <div className="mv-bar"><button className="mv-play" onClick={() => (clock.playing ? clock.pause() : clock.play())} aria-label={clock.playing ? 'Pause' : 'Play the run'}>{clock.playing ? <Pause size={18} /> : <Play size={18} />}</button>
      <input type="range" min={0} max={motion.duration} step={motion.duration / 200} value={t} onChange={(e) => clock.seek(Number(e.target.value))} aria-label="Time in the run" aria-valuetext={`${num(t, 2)} seconds`} /><output>{num(t, 2)} s</output></div>
    <div className="mv-row">{motion.stops?.map((s) => <button key={s.label} onClick={() => clock.seek(s.t)}>{s.label}</button>)}<span role="group" aria-label="Playing speed">{slow.map((v) => <button key={v} aria-pressed={clock.speed === v} onClick={() => clock.setSpeed(v)}>{v === 1 ? '1×' : v === 0.25 ? '¼×' : '⅒×'}</button>)}</span></div>
    {f.sound && <div className="mv-row"><button aria-pressed={clock.sound} onClick={() => clock.setSound(!clock.sound)}>{clock.sound ? <Volume2 size={15} aria-hidden /> : <VolumeX size={15} aria-hidden />} {clock.sound ? 'Sound on' : 'Turn the sound on'}</button><span className="tiny">You hear what the listener hears: {num(f.sound.hz, 0)} Hz now.</span></div>}
    {kinds.length > 0 && <div className="mv-row" role="group" aria-label="Arrows shown">{kinds.map((n) => <button key={n} aria-pressed={!hide.includes(n)} onClick={() => setHide((h) => (h.includes(n) ? h.filter((x) => x !== n) : [...h, n]))}><svg width={22} height={8} aria-hidden><line x1={0} y1={4} x2={22} y2={4} stroke={ARROW[n].colour} strokeWidth={3} strokeDasharray={ARROW[n].dash} /></svg>{ARROW[n].name}</button>)}</div>}
    <dl className="mv-facts">{f.facts.map(([n, v]) => <div key={n}><dt>{rich(n)}</dt><dd>{v}</dd></div>)}</dl>
    <p className="mv-note" aria-live={clock.playing ? 'off' : 'polite'}>{f.note}</p>
    {motion.traces?.map((tr) => <TraceView key={tr.label} trace={tr} motion={motion} t={t} />)}
  </section>;
}

function TraceView({ trace, motion, t }: { trace: Trace; motion: Motion; t: number }) {
  const H = 74, L = 40, B = 60, d = motion.duration;
  const { pts, lo, hi } = useMemo(() => { const v = Array.from({ length: 121 }, (_, i) => trace.at((d * i) / 120)); let a = Math.min(...v), b = Math.max(...v); if (a > 0 && (a < b * 0.6 || b - a < b * 0.1)) a = 0; if (b < 0 && (b > a * 0.6 || b - a < -a * 0.1)) b = 0; if (b - a < 1e-3 * Math.max(1, Math.abs(b))) { const m = Math.max(0.5, Math.abs(b) * 0.5); a -= m; b += m; if (b > 0 && a < 0 && Math.abs(v[0]) > 1e-6) { if (v[0] > 0) a = 0; else b = 0; } } return { pts: v, lo: a, hi: b }; }, [motion.id, trace.label]); // eslint-disable-line react-hooks/exhaustive-deps
  const X = (q: number) => L + (q / d) * (W - L - 8), Y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - 8), now = trace.at(t);
  return <svg className="mv-trace" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${trace.label} against time: ${num(pts[0], 2)} ${trace.unit} at the start, ${num(pts[120], 2)} ${trace.unit} at the end`}>
    <line className="axis" x1={L} x2={L} y1={6} y2={B} /><line className="axis" x1={L} x2={W - 8} y1={lo < 0 && hi > 0 ? Y(0) : B} y2={lo < 0 && hi > 0 ? Y(0) : B} />
    <text x={L - 4} y={13} textAnchor="end">{num(hi, Math.abs(hi) >= 20 ? 0 : 1)}</text><text x={L - 4} y={B + 1} textAnchor="end">{num(lo, Math.abs(lo) >= 20 ? 0 : 1)}</text><text x={W - 8} y={H - 2} textAnchor="end">time (s), 0 to {num(d, 2)}</text><text x={L + 6} y={H - 2} className="b">{richSvg(trace.label)} ({trace.unit})</text>
    <polyline points={pts.map((v, i) => `${X((d * i) / 120).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')} /><line className="now" x1={X(t)} x2={X(t)} y1={6} y2={B} /><circle cx={X(t)} cy={Y(now)} r={3.4} />
  </svg>;
}

/** Free-body diagrams: every force on each body, drawn from one point, to one scale. */
export function FreeBodies({ bodies }: { bodies: FreeBody[] }) {
  const big = Math.max(1e-6, ...bodies.flatMap((b) => b.forces.map((f) => f.N)));
  return <details className="ck mv-fbd" open><summary>Free-body diagram{bodies.length > 1 ? 's' : ''}</summary>{bodies.map((b) => <div key={b.id}><h4>{b.name}</h4>
    <svg viewBox="0 0 280 170" role="img" aria-label={`Forces on ${b.name}: ${b.forces.map((f) => `${f.name}, ${f.say ?? `${num(f.N)} newtons`}`).join('; ')}`}>
      {b.forces.map((f, i) => { const L = Math.max(14, (f.N / big) * 62), r = (f.deg * Math.PI) / 180, dx = Math.round(Math.cos(r) * L), dy = Math.round(-Math.sin(r) * L), c = ['#a3231b', '#1f5f8b', '#14695f', '#6a3a94'][i % 4];
        return <g key={f.label} stroke={c} fill={c}><line x1={140} y1={85} x2={140 + dx * 0.86} y2={85 + dy * 0.86} strokeWidth={2.6} /><path stroke="none" d={`M${140 + dx} ${85 + dy}l${-Math.cos(r) * 9 - Math.sin(r) * 5} ${Math.sin(r) * 9 - Math.cos(r) * 5}l${Math.sin(r) * 10} ${Math.cos(r) * 10}z`} /><text stroke="none" x={140 + dx + (dx ? Math.sign(dx) * 5 : 9)} y={85 + dy + (dx ? 4.5 : Math.sign(dy) * 4 + 4)} textAnchor={dx < 0 ? 'end' : 'start'}>{f.label}</text></g>; })}
      <circle cx={140} cy={85} r={4.5} fill="#1d2830" /></svg>
    <ul>{b.forces.map((f) => <li key={f.label}><b>{f.label}</b> {f.name}: {f.say ?? `${num(f.N)} N`}</li>)}</ul><p className="tiny">{b.note}</p></div>)}</details>;
}

/** Predict before you measure. The prediction is kept with the attempt and compared with the run. */
export function PredictForm<S, A>({ predict, state, onPredict }: { predict: LPredict<S, A>; state: S; onPredict: (a: A) => void }) {
  const [v, setV] = useState<Record<string, string>>({}); const now = predict.current(state); const ref = useRef<HTMLFormElement>(null);
  const ready = predict.fields.every((f) => (v[f.key] ?? '').trim() !== '' && Number.isFinite(Number(v[f.key].replace('−', '-').replace(',', '.'))));
  return <form ref={ref} className="ck mv-predict" aria-label="Prediction" onSubmit={(e) => { e.preventDefault(); if (!ready) return; onPredict(predict.build(Object.fromEntries(predict.fields.map((f) => [f.key, Number(v[f.key].replace('−', '-').replace(',', '.'))])))); setV({}); }}>
    <h3 className="pl-sub">Predict first</h3><p className="tiny">{predict.lead}</p>
    <div className="mv-row">{predict.fields.map((f) => <label key={f.key}>{f.label} ({f.unit})<input inputMode="text" value={v[f.key] ?? ''} onChange={(e) => setV((x) => ({ ...x, [f.key]: e.target.value }))} /></label>)}<button className="button small" disabled={!ready}>Save my prediction</button></div>
    {now && <p className="tiny" role="status"><b>Waiting for the run:</b> {predict.fields.map((f) => `${f.label} ${num(now[f.key], 2)} ${f.unit}`).join(', ')}.</p>}
  </form>;
}
