// The breadboard panel (PL-18, PL-19): choose a part, tap two holes. The picture shows the metal strips under
// the holes and the current in every piece, and each meter does what its selector says. All of it comes from the
// engine; placing by the lists below the picture needs no pointer and no 3D.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CircleCheck } from 'lucide-react';
import { KIT, MODES, SUSPECTS, boardFaults, display, flowing, has, holeName, holesOf, partLabel, solveBoard, stripOf, type BAction, type BState, type Hole, type Kind, type Mode } from '../engine/board';
import { ALL_HOLES, BOARD_H, BOARD_W, flowOf, holeAt, nearestHole } from '../engine/boardmap';
import { boardDiagram } from '../learning/boardlab';
import { hand } from '../learning/hand';
import type { PanelProps } from '../learning/experiment';
import { Schematic } from './CircuitPanel';

const U = 20, X = (x: number) => x * U, Y = (y: number) => y * U, INK: Record<string, string> = { battery: '#b3201a', switch: '#6b3a1c', R1: '#8a5a12', R2: '#8a5a12', R3: '#8a5a12', lamp: '#a06a00', rheostat: '#4b3f8f', M1: '#1f5fa8', M2: '#a34a12' };
const TAG: Record<string, string> = { battery: 'Battery', switch: 'S', lamp: 'Lamp', rheostat: 'Rheo' };
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function Piece({ s, id, a, b, amps, flow, now }: { s: BState; id: string; a: Hole; b: Hole; amps: number; flow: 'off' | 'I' | 'e'; now: number }) {
  const [x1, y1] = holeAt(a).map((v) => v * U), [x2, y2] = holeAt(b).map((v) => v * U), wire = id[0] === 'W', dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, bow = wire || L < 45 ? 10 : 0, cx = (x1 + x2) / 2 - (dy / L) * bow, cy = (y1 + y2) / 2 + (dx / L) * bow, at = (t: number) => [(1 - t) ** 2 * x1 + 2 * t * (1 - t) * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * t * (1 - t) * cy + t * t * y2];
  const ink = wire ? '#2f7d4f' : INK[id], tag = TAG[id] ?? id, [m0, my] = at(0.5), w = tag.length * 7.4 + 10, mx = Math.min(BOARD_W * U - w / 2 - 2, Math.max(w / 2 + 2, m0)), dir = Math.sign(amps) * (flow === 'e' ? -1 : 1), show = flow !== 'off' && Math.abs(amps) > 1e-5, n = Math.max(1, Math.round(L / 26)), speed = 0.25 + Math.min(1.6, Math.sqrt(Math.abs(amps)) * 3);
  return <g data-piece={id}><path d={`M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}`} fill="none" stroke={ink} strokeWidth={wire ? 4 : 3} strokeLinecap="round" opacity={0.9} /><circle cx={x1} cy={y1} r={4} fill={ink} /><circle cx={x2} cy={y2} r={4} fill={ink} />
    {!wire && <><rect x={mx - w / 2} y={my - 9} width={w} height={18} rx={5} fill={id === 'lamp' ? `rgb(255 ${240 - Math.min(1, solveBoard(s).lampW / 0.36) * 30} ${225 - Math.min(1, solveBoard(s).lampW / 0.36) * 160})` : '#fff'} stroke={ink} strokeWidth={1.6} /><text x={mx} y={my + 4.5}>{tag}</text></>}
    {show && Array.from({ length: n }, (_, i) => { const t = (((i / n + dir * now * speed * (26 / L)) % 1) + 1) % 1, [px, py] = at(t); if (flow === 'e') return <circle key={i} className="bb-e" cx={px} cy={py} r={3.4} />; const [qx, qy] = at(Math.min(1, Math.max(0, t + dir * 0.02))), ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI; return <path key={i} className="bb-i" d="M-4 -4L5 0L-4 4z" transform={`translate(${px} ${py}) rotate(${Number.isFinite(ang) ? ang : 0})`} />; })}</g>;
}

function Meter({ s, k, act }: { s: BState; k: 'M1' | 'M2'; act: (a: BAction) => void }) {
  const d = display(s, k), mode = s.mode[k];
  return <div className="bb-meter"><b>{partLabel(k)}</b><output aria-label={`${partLabel(k)} display`} aria-live="off">{mode === 'off' ? 'OFF' : `${d.text}${d.unit && d.value !== null ? ` ${d.unit}` : ''}`}</output>
    <div role="radiogroup" aria-label={`${partLabel(k)} selector`}>{MODES.map((m) => <button key={m.id} role="radio" aria-checked={mode === m.id} aria-label={m.name} title={m.name} onClick={() => act({ type: 'select', meter: k, mode: m.id as Mode })}>{m.sign}</button>)}</div>{!s.fuseOk[k] && <p className="warn">Fuse blown</p>}</div>;
}

export default function BoardPanel({ state: s, act, challenge }: PanelProps<BState, BAction>) {
  const h = useSyncExternalStore(hand.on, hand.get), [strips, setStrips] = useState(false), [flow, setFlow] = useState<'off' | 'I' | 'e'>('off'), [over, setOver] = useState<Hole | null>(null), [now, setNow] = useState(0), [form, setForm] = useState<{ part: Kind; a: Hole; b: Hole }>({ part: 'battery', a: 'T+1', b: 'T-1' });
  const x = useMemo(() => solveBoard(s), [s]), I = useMemo(() => flowOf(s), [s]), live = flowing(x), d = useMemo(() => boardDiagram(s), [s]), faults = useMemo(() => (challenge ? [] : boardFaults(s)), [s, challenge]);
  useEffect(() => () => hand.drop(), []);
  useEffect(() => { if (flow === 'off' || !live || still()) return; let f = 0, t0 = 0; const run = (t: number) => { t0 ||= t; setNow((t - t0) / 1000); f = requestAnimationFrame(run); }; f = requestAnimationFrame(run); return () => cancelAnimationFrame(f); }, [flow, live]);
  const busy = useMemo(() => new Set(s.placed.filter((p) => p.id !== h.part).flatMap((p) => [p.a, p.b])), [s, h.part]), kit = KIT.find((k) => k.id === h.part), lit = h.first ? new Set(holesOf(stripOf(h.first))) : over && strips ? new Set(holesOf(stripOf(over))) : null;
  const find = (e: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); return nearestHole(((e.clientX - r.left) / r.width) * BOARD_W, ((e.clientY - r.top) / r.height) * BOARD_H); };
  const tap = (q: Hole | null) => { if (!q) return; if (h.part && busy.has(q)) { setOver(q); return; } const a = hand.tap(q); if (a) act(a); };
  const say = !kit ? 'Choose a part, then tap two holes: here, or on the bench.' : !h.first ? `${kit.name}: tap a hole for its ${kit.a}.` : `${kit.a[0].toUpperCase()}${kit.a.slice(1)} is in ${holeName(h.first)}. Now tap a hole for its ${kit.b}.`;
  return <section className="ck bb" aria-label="Breadboard">
    <h3 className="pl-sub">Breadboard <span className={`ck-state${live ? ' on' : ''}`}>{live ? 'Current flowing' : 'No current'}</span></h3>
    <div className="bb-kit" role="group" aria-label="Parts">{KIT.map((k) => <button key={k.id} aria-pressed={h.part === k.id} className={has(s, k.id) ? 'used' : ''} onClick={() => hand.take(k.id)}>{k.name.replace('Resistor ', '').replace('Battery box', 'Battery').replace('Jumper wire', 'Wire')}</button>)}</div>
    <p className="tiny" role="status">{say}</p>
    <svg className={`bb-board${h.part ? ' placing' : ''}`} viewBox={`0 0 ${BOARD_W * U} ${BOARD_H * U}`} role="img" aria-label={`Breadboard. ${s.placed.length ? s.placed.map((p) => `${partLabel(p.id)} from ${holeName(p.a)} to ${holeName(p.b)}`).join('; ') : 'Empty'}.`} onClick={(e) => tap(find(e))} onPointerMove={(e) => setOver(find(e))} onPointerLeave={() => setOver(null)}>
      <rect width={BOARD_W * U} height={BOARD_H * U} rx={8} fill="#f3f1ea" /><rect x={0} y={Y(8.35) - 5} width={BOARD_W * U} height={10} fill="#d8d4c8" />
      {(['T+', 'T-', 'B+', 'B-'] as const).map((r) => { const y = holeAt(`${r}1`)[1], red = r[1] === '+'; return <g key={r}><path d={`M${X(0.55)} ${Y(y) + (red ? -10 : 10)}H${X(BOARD_W - 0.55)}`} stroke={red ? '#b3201a' : '#1f4f8f'} strokeWidth={1.6} /><text className={red ? 'p' : 'm'} x={8} y={Y(y) + 5}>{red ? '+' : '−'}</text></g>; })}
      {strips && [...new Set(ALL_HOLES.map(stripOf))].map((k) => { const q = holesOf(k), [ax, ay] = holeAt(q[0]), [bx, by] = holeAt(q[q.length - 1]); return <rect key={k} className="bb-strip" x={X(ax) - 5.5} y={Y(ay) - 5.5} width={X(bx - ax) + 11} height={Y(by - ay) + 11} rx={5} />; })}
      {ALL_HOLES.map((q) => { const [px, py] = holeAt(q); return <rect key={q} x={X(px) - 3} y={Y(py) - 3} width={6} height={6} rx={1.4} fill={lit?.has(q) ? '#0f8f70' : '#3a3f45'} />; })}
      {Array.from({ length: 14 }, (_, i) => i + 1).filter((c) => c === 1 || c % 2 === 0).map((c) => <text key={c} className="n" x={X(c)} y={Y(8.35) + 3.5}>{c}</text>)}{[...'abcdefghij'].map((r) => <text key={r} className="n" x={7} y={Y(holeAt(`c1${r}`)[1]) + 3.5}>{r}</text>)}
      {s.placed.map((p) => <Piece key={p.id} s={s} {...p} amps={I[p.id] ?? 0} flow={flow} now={now} />)}
      {h.first && <circle className="bb-first" cx={X(holeAt(h.first)[0])} cy={Y(holeAt(h.first)[1])} r={8} />}{h.part && over && over !== h.first && <circle className={`bb-over${busy.has(over) ? ' no' : ''}`} cx={X(holeAt(over)[0])} cy={Y(holeAt(over)[1])} r={8} />}
    </svg>
    <div className="mv-row"><button aria-pressed={strips} onClick={() => setStrips(!strips)}>Metal strips</button><button aria-pressed={flow === 'I'} onClick={() => setFlow(flow === 'I' ? 'off' : 'I')}>Current (+ to −)</button><button aria-pressed={flow === 'e'} onClick={() => setFlow(flow === 'e' ? 'off' : 'e')}>Electrons (− to +)</button></div>
    {flow !== 'off' && <p className="tiny">{live ? `${flow === 'I' ? 'Arrows show conventional current.' : 'Dots show the electrons’ direction.'} They move faster where the current is larger, and far faster than real electrons drift.` : 'Nothing moves: there is no current.'}</p>}
    <div className="bb-meters"><Meter s={s} k="M1" act={act} /><Meter s={s} k="M2" act={act} /></div>
    {!challenge && <div className="ck-check" aria-live="polite">{faults.map((f) => <p key={f.id} className={f.danger ? 'danger' : ''}><AlertTriangle size={14} aria-hidden /> <span>{f.text}</span></p>)}{!faults.length && s.placed.length > 0 && <p className="ok"><CircleCheck size={14} aria-hidden /> <span>{s.broken ? 'The wiring is right, yet the lamp is dark: one part is broken inside. Test it.' : 'No wiring fault found. Check that it is the circuit you meant to build.'}</span></p>}</div>}
    {s.broken && <div className="bb-find" role="group" aria-label="Name the broken part"><p><b>Which part has the hidden break?</b></p><div className="mv-row">{SUSPECTS.map((i) => <button key={i} onClick={() => act({ type: 'diagnose', id: i })}>{partLabel(i)[0].toUpperCase() + partLabel(i).slice(1)}</button>)}</div></div>}
    {live && <details className="mv-fbd"><summary>Power in each part</summary><table className="pl-table"><thead><tr><th>Part</th><th>V (V)</th><th>I (mA)</th><th>P = VI (W)</th></tr></thead><tbody>{x.parts.filter((p) => p.ohms > 0 && !/^[MW]/.test(p.id)).map((p) => <tr key={p.id}><td>{partLabel(p.id)}{p.id === 'battery' ? ' (gives)' : ''}</td><td>{Math.abs(x.V[p.id]).toFixed(2)}</td><td>{(Math.abs(x.I[p.id]) * 1000).toFixed(1)}</td><td>{Math.abs(x.V[p.id] * x.I[p.id]).toFixed(3)}</td></tr>)}</tbody></table><p className="tiny">True values from the model, to compare with your own V × I. They are not meter readings and cannot be recorded for you.</p></details>}
    {s.placed.length > 0 && <Schematic d={d} closed={s.on} live={live} />}
    <details className="mv-fbd bb-list"><summary>Place parts by name{s.placed.length ? `, or take them off (${s.placed.length})` : ''}</summary>
      <form onSubmit={(e) => { e.preventDefault(); act({ type: 'place', ...form }); }}><label>Part<select value={form.part} onChange={(e) => setForm({ ...form, part: e.target.value as Kind })}>{KIT.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
        {(['a', 'b'] as const).map((e2) => <label key={e2}>{KIT.find((k) => k.id === form.part)![e2]}<select value={form[e2]} onChange={(e) => setForm({ ...form, [e2]: e.target.value })}>{ALL_HOLES.map((q) => <option key={q} value={q}>{holeName(q)}</option>)}</select></label>)}<button className="button small">Place it</button></form>
      <ul className="ck-leads">{s.placed.map((p) => <li key={p.id}><span>{partLabel(p.id)}: {holeName(p.a)} to {holeName(p.b)}</span><button className="text-button" aria-label={`Take off ${partLabel(p.id)}`} onClick={() => act({ type: 'take', id: p.id })}>Take off</button></li>)}</ul></details>
    {s.placed.length > 0 && <button className="text-button" onClick={() => act({ type: 'clear' })}>Clear the board</button>}
  </section>;
}
