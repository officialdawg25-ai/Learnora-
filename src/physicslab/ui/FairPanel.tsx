// The panel of a fair-test practical: everything that can be changed, in one place, with what the instruments
// show now. Nothing is worked out here.
import { useEffect, useState } from 'react';
import { showVar, type FAction, type FState, type FVar } from '../engine/fair';
import type { PanelProps } from '../learning/experiment';

function Slider({ q, v, set }: { q: FVar; v: number; set: (v: number) => void }) {
  const [d, setD] = useState(v); useEffect(() => setD(v), [v]); const go = () => { if (d !== v) set(d); };
  return <label className="fp-var"><span>{q.name} <output>{showVar(q, d)}</output></span><span className="fp-slide"><button type="button" aria-label={`${q.name}: less`} disabled={v <= q.min} onClick={() => set(Math.max(q.min, Number((v - q.step).toFixed(6))))}>−</button><input type="range" min={q.min} max={q.max} step={q.step} value={d} aria-valuetext={showVar(q, d)} aria-label={q.name} onChange={(e) => setD(Number(e.target.value))} onPointerUp={go} onKeyUp={go} onBlur={go} /><button type="button" aria-label={`${q.name}: more`} disabled={v >= q.max} onClick={() => set(Math.min(q.max, Number((v + q.step).toFixed(6))))}>+</button></span></label>;
}
export default function FairPanel({ state: s, act, exp }: PanelProps<FState, FAction>) {
  const f = exp?.fair; if (!f) return null;
  return <section className="ck fp" aria-label="Set up"><h3 className="pl-sub">Set up</h3>
    {f.vars.map((q) => (q.choices ? <div key={q.key} className="fp-var" role="radiogroup" aria-label={q.name}><span>{q.name}</span><div className="fp-chips">{q.choices.map((c) => <button key={c.v} role="radio" aria-checked={s.v[q.key] === c.v} onClick={() => act({ type: 'set', key: q.key, value: c.v })}>{c.label}</button>)}</div></div> : <Slider key={q.key} q={q} v={s.v[q.key]} set={(value) => act({ type: 'set', key: q.key, value })} />))}
    <div className="fp-shows" aria-label="Instruments">{f.meas.map((m) => <div key={m.key}><span>{m.name}</span><output>{s.last ? `${s.last[m.key].toFixed(m.dp)}${m.unit ? ` ${m.unit}` : ''}` : '– – –'}</output></div>)}</div>
  </section>;
}
