// The wiring panel of the electricity practicals: a live circuit diagram drawn from the leads on the bench,
// a check of what is wrong with the circuit, a board of every socket (tap one, then the other end: the same
// two taps as on the 3D bench, and all that is needed without it) and the leads in place. It holds no
// science: the diagram comes from the leads, and the faults and currents from the engine.

import { useMemo } from 'react';
import { AlertTriangle, CircleCheck, Unplug } from 'lucide-react';
import { leadColour, socketName, type Socket } from '../engine/circuit';
import type { LWiring } from '../learning/experiment';
import { CELL_W, drawCircuit, partName, type Diagram, type Sym } from '../learning/schematic';

const LABEL: Record<string, string> = { ammeter: 'A', voltmeter: 'V', switch: 'S', R: 'R', rheostat: '' };

function Symbol({ s, closed }: { s: Sym; closed: boolean }) {
  const h = CELL_W / 2, lamp = s.id === 'lamp', meter = s.id === 'ammeter' || s.id === 'voltmeter' || /^M\d$/.test(s.id), rheo = s.id === 'rheostat', resistor = /^R/.test(s.id) || rheo, body = meter ? 15 : resistor ? 20 : 15, plusLeft = !s.flip;
  return <g transform={`translate(${s.x} ${s.y})${s.vertical ? ' rotate(90)' : ''}`} data-part={s.id} data-flip={s.flip || undefined}>
    <path className="ck-wire" d={`M${-h} 0H${-body}M${body} 0H${h}`} />
    {resistor && <rect className="ck-body" x={-20} y={-8} width={40} height={16} />}
    {(meter || lamp) && <circle className="ck-body" r={15} />}{lamp && <path className="ck-wire" d="M-10.6 -10.6L10.6 10.6M-10.6 10.6L10.6 -10.6" />}{rheo && <><path className="ck-wire" d="M-13 15L13 -15" /><path className="ck-arrow" d="M16 -18L13.5 -9L7 -14.5z" /></>}
    {s.id === 'switch' && <><path className="ck-wire" d={closed ? 'M-15 0H15' : 'M-15 0L11 -13'} /><circle className="ck-dot" cx={-15} r={2.6} /><circle className="ck-dot" cx={15} r={2.6} /></>}
    <text className={`ck-name${meter || resistor ? '' : ' above'}`} y={meter || resistor ? 4.5 : lamp ? -20 : -15} transform={s.vertical ? 'rotate(-90)' : undefined}>{lamp ? 'Lamp' : LABEL[s.id] ?? s.id}</text>
    {meter && <><text className="ck-plus" x={plusLeft ? -23 : 23} y={-6}>+</text><text className="ck-minus" x={plusLeft ? 23 : -23} y={-6}>−</text></>}
  </g>;
}

export function Schematic({ d, closed, live }: { d: Diagram; closed: boolean; live: boolean }) {
  const { x, y } = d.supply;
  return <svg className={`ck-diagram${live ? ' live' : ''}`} viewBox={`0 0 ${d.w} ${d.h}`} style={{ maxWidth: d.w * 1.25 }} role="img" aria-label={`Circuit diagram. ${d.words}`}>
    {d.wires.map((w, i) => <polyline key={i} className="ck-wire" points={w.map((p) => p.join(',')).join(' ')} />)}
    <g transform={`translate(${x} ${y})`}><path className="ck-wire" d="M-14 0H-4M4 0H14" /><path className="ck-long" d="M-4 -14V14" /><path className="ck-short" d="M4 -7V7" /><text className="ck-plus" x={-15} y={-7}>+</text><text className="ck-minus" x={16} y={-7}>−</text></g>
    {d.syms.map((s) => <Symbol key={s.id} s={s} closed={closed} />)}
    {d.dots.map(([a, b], i) => <circle key={i} className="ck-dot" cx={a} cy={b} r={3} />)}
    {d.gap && <g className="ck-gap"><circle cx={d.gap.x - 13} cy={d.gap.y} r={3} /><circle cx={d.gap.x + 13} cy={d.gap.y} r={3} /></g>}
    {live && <g className="ck-current"><path d={`M${(x + 12) / 2 + 6} ${y - 6}l-12 6l12 6z`} /><text x={(x + 12) / 2} y={y - 11}>I</text></g>}
  </svg>;
}

/** The diagram, always the circuit now on the bench, and what is wrong with it (not told in a challenge). */
export function CircuitView<S>({ wiring, state, challenge }: { wiring: LWiring<S>; state: S; challenge: boolean }) {
  const leads = wiring.leads(state), live = wiring.live(state), key = JSON.stringify(leads);
  const d = useMemo(() => drawCircuit(wiring.parts(state), leads), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const faults = challenge ? [] : wiring.faults(state);
  return <section className="ck" aria-label="Circuit diagram">
    <h3 className="pl-sub">Circuit diagram <span className={`ck-state${live ? ' on' : ''}`}>{live ? 'Current flowing' : 'No current'}</span></h3>
    <Schematic d={d} closed={!wiring.off(state)} live={live} />
    {leads.length > 0 && d.loose.length > 0 && <p className="tiny">Not in the circuit: {d.loose.map((l) => `${partName(l.id)}${['', ' (one end plugged in)', ' (plugged in, but no current can pass through it)'][l.ends]}`).join(', ')}.</p>}
    {!challenge && <div className="ck-check" aria-live="polite">
      {faults.map((f) => <p key={f.id} className={f.danger ? 'danger' : ''}><AlertTriangle size={14} aria-hidden /> <span>{f.text}</span></p>)}
      {!faults.length && <p className="ok"><CircleCheck size={14} aria-hidden /> <span>No wiring fault found. Check that it is the circuit you meant to build.</span></p>}
    </div>}
  </section>;
}

interface Props<S> { wiring: LWiring<S>; state: S; held: Socket | null; onSocket: (s: Socket) => void; onUnplug: (id: number) => void; onClear: () => void }
/** Every socket, and every lead in place. */
export function SocketBoard<S>({ wiring, state, held, onSocket, onUnplug, onClear }: Props<S>) {
  const leads = wiring.leads(state), off = wiring.off(state);
  return <section className="ck" aria-label="Leads">
    <h3 className="pl-sub">Plug in a lead</h3>
    <p className="tiny" role="status">{!off ? 'Switch off to move leads.' : held ? `One end is in ${socketName(held)}. Now choose the socket for the other end.` : 'Tap a socket here or on the bench, then the socket for the other end.'}</p>
    <div className="ck-board">{wiring.items.map((it) => <div key={it.id} role="group" aria-label={it.name}><span>{it.name}</span>
      {it.sockets.map((k) => { const n = leads.filter((l) => l.a === k.id || l.b === k.id).length; return <button key={k.id} disabled={!off} aria-pressed={held === k.id} data-socket={k.id} aria-label={`${socketName(k.id)}, ${n === 0 ? 'empty' : `${n} lead${n > 1 ? 's' : ''}`}`}
        className={`${k.label === '+' ? 'plus' : k.label === '−' ? 'minus' : ''}${n ? ' used' : ''}`} onClick={() => onSocket(k.id)}>{k.label}{n > 0 && <i aria-hidden>{n}</i>}</button>; })}</div>)}</div>
    {leads.length > 0 && <><h3 className="pl-sub">Leads on the bench ({leads.length})</h3>
      <ul className="ck-leads">{leads.map((l) => <li key={l.id}><i className={leadColour(l)} aria-hidden /><span>{socketName(l.a)} to {socketName(l.b)}</span><button className="text-button" disabled={!off} onClick={() => onUnplug(l.id)} aria-label={`Take out the lead from ${socketName(l.a)} to ${socketName(l.b)}`}><Unplug size={13} aria-hidden /> Take out</button></li>)}</ul>
      <button className="text-button" disabled={!off} onClick={onClear}>Take all the leads off</button></>}
  </section>;
}
