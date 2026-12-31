// PhysicsLab engine: the breadboard bench (PL-18 and PL-19). Model id: breadboard.v1
//
// A 14-column breadboard, a box of 1.5 V cells, resistors, a filament lamp, a push-to-hold switch, a rheostat,
// jumper wires and two digital multimeters whose job depends on their selector. The circuit is whatever the
// holes say: each column of five holes is one metal strip, and each long rail is one strip.
//
//  - Solved exactly by engine/circuit.ts for any arrangement. Wires and the closed switch have no resistance.
//  - Cells: 1.5 V each (±2 %), internal resistance 0.5 to 1.0 Ω each, fixed for the attempt. The box has a
//    resettable cut-out at 1 A.
//  - Resistors: 100, 220 and 330 Ω, each within ±5 %. Rheostat 0–100 Ω.
//  - Lamp, 6 V 60 mA: its filament heats, so R = 12 Ω + 88 Ω·√(P/0.36 W), found by iteration.
//  - Meters: V range 10 MΩ (0.01 V steps, ±0.5 %); mA range 1 Ω with a 200 mA fuse (0.1 mA, ±0.8 %); 10 A range
//    0.01 Ω (0.01 A, ±1 %); Ω range (0.1 Ω below 200 Ω, else 1 Ω, ±0.8 %), which only means something with no
//    voltage across what it measures; continuity, which beeps below 30 Ω.
//  - "Give me a faulty circuit" lays a ready-made loop with one hidden break, chosen by the attempt's seed.

import { nextFloat, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { solveCircuit, type Part, type Solved } from './circuit';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const BOARD_ENGINE_VERSION = 'physicslab-board/0.1.0';
export const COLS = 14; export const ROWS_TOP = 'abcde'; export const ROWS_BOT = 'fghij'; export const RAILS = ['T+', 'T-', 'B+', 'B-'] as const;
export const BOARD_ROWS = 10; export const FUSE = 0.2; export const CELL_CUTOUT = 1; export const MAX_WIRES = 12; export const MAX_CELLS = 4; export const RHEO_MAX = 100; export const LAMP_COLD = 12;
/** A hole: 'c5a' (column 5, row a) or 'T+3' (top + rail, place 3). */
export type Hole = string;
export const holeOk = (h: Hole) => { const c = /^c(\d+)([a-j])$/.exec(h), r = /^([TB][+-])(\d+)$/.exec(h), n = Number(c?.[1] ?? r?.[2]); return !!(c || r) && n >= 1 && n <= COLS; };
/** The metal strip a hole belongs to. */
export const stripOf = (h: Hole) => { const c = /^c(\d+)([a-j])$/.exec(h); return c ? `${c[1]}${c[2] <= 'e' ? 't' : 'b'}` : h.slice(0, 2); };
export const holesOf = (strip: string): Hole[] => { const c = /^(\d+)([tb])$/.exec(strip); return c ? [...(c[2] === 't' ? ROWS_TOP : ROWS_BOT)].map((r) => `c${c[1]}${r}`) : Array.from({ length: COLS }, (_, i) => `${strip}${i + 1}`); };
export const holeName = (h: Hole) => { const c = /^c(\d+)([a-j])$/.exec(h); return c ? `${c[2]}${c[1]}` : `${h[0] === 'T' ? 'top' : 'bottom'} ${h[1] === '+' ? '+' : '−'} rail, place ${h.slice(2)}`; };

export type Kind = 'battery' | 'switch' | 'R1' | 'R2' | 'R3' | 'lamp' | 'rheostat' | 'M1' | 'M2' | 'wire';
export const KIT: { id: Kind; name: string; a: string; b: string }[] = [
  { id: 'battery', name: 'Battery box', a: 'red lead (+)', b: 'black lead (−)' }, { id: 'switch', name: 'Switch', a: 'first leg', b: 'second leg' },
  { id: 'R1', name: 'Resistor R1, 100 Ω', a: 'first leg', b: 'second leg' }, { id: 'R2', name: 'Resistor R2, 220 Ω', a: 'first leg', b: 'second leg' }, { id: 'R3', name: 'Resistor R3, 330 Ω', a: 'first leg', b: 'second leg' },
  { id: 'lamp', name: 'Lamp', a: 'first leg', b: 'second leg' }, { id: 'rheostat', name: 'Rheostat', a: 'first leg', b: 'second leg' },
  { id: 'M1', name: 'Meter 1', a: 'red probe', b: 'black probe' }, { id: 'M2', name: 'Meter 2', a: 'red probe', b: 'black probe' }, { id: 'wire', name: 'Jumper wire', a: 'first end', b: 'second end' },
];
export const NOMINAL = { R1: 100, R2: 220, R3: 330 } as const;
export type Mode = 'off' | 'V' | 'mA' | '10A' | 'ohm' | 'beep';
export const MODES: { id: Mode; sign: string; name: string }[] = [{ id: 'off', sign: 'OFF', name: 'Off' }, { id: 'V', sign: 'V', name: 'Voltage' }, { id: 'mA', sign: 'mA', name: 'Current, up to 200 mA' }, { id: '10A', sign: '10 A', name: 'Current, up to 10 A' }, { id: 'ohm', sign: 'Ω', name: 'Resistance' }, { id: 'beep', sign: '•)))', name: 'Continuity' }];
export interface Placed { id: string; a: Hole; b: Hole }
export type BAction =
  | { type: 'place'; part: Kind; a: Hole; b: Hole } | { type: 'take'; id: string } | { type: 'clear' } | { type: 'cells'; n: number } | { type: 'switch'; on: boolean } | { type: 'rheostat'; ohms: number }
  | { type: 'select'; meter: 'M1' | 'M2'; mode: Mode } | { type: 'read' } | { type: 'fuse'; meter: 'M1' | 'M2' } | { type: 'reset-box' } | { type: 'faulty' } | { type: 'diagnose'; id: string } | RecordAction;
export type BoardLab = 'PL-18' | 'PL-19';
export interface BState extends LBase<BAction> {
  experimentId: BoardLab; ohms: { R1: number; R2: number; R3: number }; emf: number[]; r: number[]; gain: Record<'M1' | 'M2', { V: number; A: number; R: number }>;
  placed: Placed[]; wireNo: number; cells: number; on: boolean; rheo: number; mode: Record<'M1' | 'M2', Mode>; fuseOk: Record<'M1' | 'M2', boolean>; tripped: boolean;
  /** The hidden break, and how many have been found. */ broken: string | null; tries: number; mended: number;
}
export function createBoardLab(id: BoardLab, seed: number): BState {
  const rng = seedRng(seed), g = () => ({ V: 1 + uniform(rng, -0.005, 0.005), A: 1 + uniform(rng, -0.008, 0.008), R: 1 + uniform(rng, -0.008, 0.008) });
  return { experimentId: id, engineVersion: BOARD_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    ohms: { R1: 100 * uniform(rng, 0.95, 1.05), R2: 220 * uniform(rng, 0.95, 1.05), R3: 330 * uniform(rng, 0.95, 1.05) }, emf: Array.from({ length: MAX_CELLS }, () => 1.5 * uniform(rng, 0.98, 1.02)), r: Array.from({ length: MAX_CELLS }, () => uniform(rng, 0.5, 1)), gain: { M1: g(), M2: g() },
    placed: [], wireNo: 0, cells: 3, on: false, rheo: 50, mode: { M1: 'off', M2: 'off' }, fuseOk: { M1: true, M2: true }, tripped: false, broken: null, tries: 0, mended: 0 };
}
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
export const batteryOf = (s: BState) => ({ emf: sum(s.emf.slice(0, s.cells)), r: sum(s.r.slice(0, s.cells)) });
export const has = (s: BState, id: string) => s.placed.find((p) => p.id === id);

export interface Net extends Solved { parts: Part[]; lampW: number }
/** Everything on the board as parts between strips. `test` puts a small test voltage in a meter and none in the battery. */
function partsOf(s: BState, lampR: number, test?: string): Part[] {
  const out: Part[] = [], B = batteryOf(s);
  for (const q of s.placed) {
    const at = { id: q.id, p: stripOf(q.a), n: stripOf(q.b) }; if (at.p === at.n) continue;
    if (q.id === s.broken) { out.push({ ...at, ohms: Infinity }); continue; }
    if (q.id === 'battery') out.push({ ...at, ohms: s.tripped ? Infinity : B.r, emf: test ? 0 : B.emf });
    else if (q.id === 'switch') out.push({ ...at, ohms: s.on ? 0 : Infinity });
    else if (q.id === 'lamp') out.push({ ...at, ohms: lampR }); else if (q.id === 'rheostat') out.push({ ...at, ohms: s.rheo });
    else if (q.id === 'M1' || q.id === 'M2') { const m = s.mode[q.id]; out.push(test === q.id ? { ...at, ohms: 1e-3, emf: 1 } : { ...at, ohms: m === 'V' ? 10e6 : m === 'mA' ? (s.fuseOk[q.id] ? 1 : Infinity) : m === '10A' ? 0.01 : Infinity }); }
    else if (q.id[0] === 'W') out.push({ ...at, ohms: 0 }); else out.push({ ...at, ohms: s.ohms[q.id as 'R1'] });
  }
  return out;
}
export function solveBoard(s: BState, test?: string): Net {
  let R = LAMP_COLD, x: Solved = { I: {}, V: {}, node: {} }, parts: Part[] = [], P = 0;
  for (let i = 0; i < 40; i++) { parts = partsOf(s, R, test); x = solveCircuit(parts, []); P = test ? 0 : Math.abs((x.I.lamp ?? 0) * (x.V.lamp ?? 0)); const next = LAMP_COLD + 88 * Math.sqrt(P / 0.36); if (Math.abs(next - R) < 1e-6 || test) break; R = (R + next) / 2; }
  return { ...x, parts, lampW: P };
}
export const flowing = (x: Net) => Math.abs(x.I.battery ?? 0) > 1e-5;
/** What a meter's display shows: its number (null when it has none), its unit and words for it. */
export function display(s: BState, k: 'M1' | 'M2', flicker = 0): { value: number | null; true: number; unit: string; text: string; error?: string } {
  const mode = s.mode[k], q = has(s, k), g = s.gain[k]; if (mode === 'off') return { value: null, true: 0, unit: '', text: '' }; if (!q) return { value: null, true: 0, unit: '', text: '- - -' };
  if (mode === 'V' || mode === 'mA' || mode === '10A') {
    const x = solveBoard(s), t = mode === 'V' ? x.V[k] ?? 0 : (x.I[k] ?? 0) * (mode === 'mA' ? 1000 : 1), step = mode === 'V' || mode === '10A' ? 0.01 : 0.1, dp = mode === 'mA' ? 1 : 2, raw = roundStep(t * (mode === 'V' ? g.V : g.A), step), shown = Math.abs(t) < step / 100 ? 0 : fix(t > 0 ? Math.max(0, raw + step * flicker) : Math.min(0, raw + step * flicker), dp) + 0;
    return { value: shown, true: t, unit: mode === 'V' ? 'V' : mode === 'mA' ? 'mA' : 'A', text: shown.toFixed(dp) };
  }
  const live = Math.abs(solveBoard(s).V[k] ?? 0) > 1e-3; if (live) return { value: null, true: 0, unit: 'Ω', text: 'Err', error: 'There is a voltage across the probes. A resistance reading means nothing until the battery is disconnected.' };
  const a = q, same = stripOf(a.a) === stripOf(a.b), I = same ? Infinity : solveBoard(s, k).I[k] ?? 0, R = same ? 0 : I > 1e-8 ? Math.max(0, 1 / I - 1e-3) : Infinity;
  if (mode === 'beep') return { value: R < 30 ? 1 : 0, true: R, unit: '', text: R < 30 ? 'BEEP' : 'OL' };
  if (R > 2e6) return { value: null, true: R, unit: 'Ω', text: 'OL' }; const step = R < 200 ? 0.1 : 1, v = fix(Math.max(0, roundStep(R * g.R, step) + step * flicker), R < 200 ? 1 : 0); return { value: v, true: R, unit: 'Ω', text: v.toFixed(R < 200 ? 1 : 0) };
}
/** Parts whose two ends lie on the same two strips-with-wires as this one. */
export function acrossWhat(_s: BState, x: Net, id: string): string[] { const me = x.parts.find((p) => p.id === id); if (!me) return []; const n = x.node, a = n[me.p], b = n[me.n]; if (a === b) return []; return x.parts.filter((p) => p.id !== id && p.ohms !== 0 && !/^M/.test(p.id) && ((n[p.p] === a && n[p.n] === b) || (n[p.p] === b && n[p.n] === a))).map((p) => p.id); }
/** Parts that carry the same current as this one. */
export function seriesWith(x: Net, id: string): string[] { const I = Math.abs(x.I[id] ?? 0); return I < 1e-7 ? [] : x.parts.filter((p) => p.id !== id && p.ohms !== 0 && !/^M/.test(p.id) && Math.abs(Math.abs(x.I[p.id]) - I) < 2e-3 * I + 2e-6).map((p) => p.id); }

export interface BoardFault { id: string; text: string; danger?: boolean }
const NAME = (id: string) => (id[0] === 'W' ? `jumper wire ${id.slice(1)}` : KIT.find((k) => k.id === id)!.name.split(',')[0]);
export { NAME as partLabel };
export function boardFaults(s: BState): BoardFault[] {
  const out: BoardFault[] = [], closed: BState = { ...s, on: true, tripped: false, broken: null, fuseOk: { M1: true, M2: true } }, x = solveBoard(closed), b = has(s, 'battery');
  if (s.tripped) out.push({ id: 'tripped', danger: true, text: `The battery box’s cut-out has opened: more than ${CELL_CUTOUT} A was drawn. Find the short circuit, then reset the box.` });
  for (const k of ['M1', 'M2'] as const) { const q = has(s, k), m = s.mode[k]; if (!s.fuseOk[k]) out.push({ id: `fuse-${k}`, text: `${NAME(k)}’s 200 mA fuse has blown. Put the circuit right, then fit a new fuse.` }); if (!q || m === 'off') continue; const ac = acrossWhat(s, x, k);
    if (m === 'mA' || m === '10A') { if (ac.length) out.push({ id: `parallel-${k}`, danger: true, text: `${NAME(k)} is set to current but is across ${ac.map((i) => (i === 'battery' ? 'the battery' : NAME(i))).join(' and ')}. It has almost no resistance, so this is a short circuit. Put it in the loop, or turn it to V.` }); }
    else if (m === 'V') { const I = Math.abs(x.I.battery ?? 0); if (I > 0 && I < 2e-6 && Math.abs(Math.abs(x.I[k] ?? 0) - I) < 1e-9 && !ac.length) out.push({ id: `series-${k}`, text: `${NAME(k)} is set to voltage but is in the loop. Its resistance is so high that almost no current can flow. A voltmeter goes across a component.` }); }
    else if (Math.abs(solveBoard(s).V[k] ?? 0) > 1e-3) out.push({ id: `live-${k}`, danger: true, text: `${NAME(k)} is measuring resistance in a circuit that is still powered. Take out the battery leads or open the switch first.` }); }
  for (const q of s.placed) if (stripOf(q.a) === stripOf(q.b)) out.push(q.id === 'battery' ? { id: 'short', danger: true, text: 'Both battery leads are in the same strip: that is a short circuit.' } : { id: `strip-${q.id}`, text: `Both ends of ${NAME(q.id)} are in the same strip, so the metal underneath joins them and it does nothing.` });
  if (b && stripOf(b.a) !== stripOf(b.b)) { if (x.node[stripOf(b.a)] === x.node[stripOf(b.b)]) out.push({ id: 'short', danger: true, text: 'Short circuit: wires join the battery’s + straight to its −, with nothing in between.' }); else if (Math.abs(x.I.battery ?? 0) < 2e-6 && !out.some((f) => /^series|^live/.test(f.id))) out.push({ id: 'open', text: 'There is no complete loop from the battery’s + back to its −. Follow the strips: holes in different columns are not joined.' }); }
  else if (!b && s.placed.length) out.push({ id: 'no-battery', text: 'The battery is not connected. That is right for measuring resistance; connect it to make a current.' });
  return out;
}
const READY: Placed[] = [{ id: 'battery', a: 'T+1', b: 'T-1' }, { id: 'W1', a: 'T+3', b: 'c3a' }, { id: 'switch', a: 'c3c', b: 'c5c' }, { id: 'R1', a: 'c5d', b: 'c8d' }, { id: 'lamp', a: 'c8b', b: 'c11b' }, { id: 'W2', a: 'c11a', b: 'T-11' }];
export const SUSPECTS = ['W1', 'W2', 'switch', 'R1', 'lamp'];
const KEYS = new Set(Array.from({ length: BOARD_ROWS }, (_, i) => [`V-${i + 1}`, `I-${i + 1}`]).flat());

export function stepBoard(prev: BState, action: BAction): { state: BState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => { events.push({ kind: 'refused', reason }); }, say = (text: string) => events.push({ kind: 'observation', text });
    const settle = () => { let x = solveBoard(s); for (const k of ['M1', 'M2'] as const) if (s.mode[k] === 'mA' && s.fuseOk[k] && Math.abs(x.I[k] ?? 0) > FUSE) { s.fuseOk[k] = false; events.push({ kind: 'notice', text: `Snap: about ${Math.abs(x.I[k]).toFixed(2)} A passed through ${NAME(k)} and its 200 mA fuse blew.` }); x = solveBoard(s); } const b = has(s, 'battery'), dead = b && stripOf(b.a) === stripOf(b.b); if (!s.tripped && (dead || Math.abs(x.I.battery ?? 0) > CELL_CUTOUT)) { s.tripped = true; events.push({ kind: 'notice', text: 'Short circuit: the battery box’s cut-out opened. Real cells would get dangerously hot.' }); } };
    switch (action.type) {
      case 'place': {
        const { part, a, b } = action; if (!holeOk(a) || !holeOk(b) || !KIT.some((k) => k.id === part)) { refuse('There is no such hole or part.'); break; } if (a === b) { refuse('Its two ends need two different holes.'); break; }
        const free = s.placed.filter((p) => p.id !== part); const used = [a, b].find((h) => free.some((p) => p.a === h || p.b === h)); if (used) { refuse(`Hole ${holeName(used)} is already in use. Use another hole of the same strip.`); break; }
        if (part === 'wire') { if (s.placed.filter((p) => p.id[0] === 'W').length >= MAX_WIRES) { refuse('All the jumper wires are in use.'); break; } s.wireNo++; s.placed.push({ id: `W${s.wireNo}`, a, b }); say(`Jumper wire from ${holeName(a)} to ${holeName(b)}.`); }
        else { s.placed = [...free, { id: part, a, b }]; say(`${NAME(part)}: ${holeName(a)} and ${holeName(b)}.`); } settle(); break;
      }
      case 'take': if (!has(s, action.id)) { refuse('That is not on the board.'); break; } s.placed = s.placed.filter((p) => p.id !== action.id); if (s.broken === action.id) s.broken = null; say(`You take ${NAME(action.id)} off the board.`); break;
      case 'clear': s.placed = []; s.broken = null; say('You clear the board.'); break;
      case 'cells': if (!(action.n >= 1 && action.n <= MAX_CELLS)) { refuse(`The box holds 1 to ${MAX_CELLS} cells.`); break; } s.cells = Math.round(action.n); say(`The battery now has ${s.cells} cell${s.cells > 1 ? 's' : ''} in series.`); settle(); break;
      case 'switch': if (s.on === action.on) { refuse(`The switch is already ${s.on ? 'closed' : 'open'}.`); break; } s.on = action.on; say(s.on ? 'You close the switch.' : 'You open the switch.'); settle(); break;
      case 'rheostat': if (!(action.ohms >= 0 && action.ohms <= RHEO_MAX)) { refuse(`The rheostat goes from 0 to ${RHEO_MAX} Ω.`); break; } s.rheo = action.ohms; say(`You slide the rheostat to about ${s.rheo} Ω.`); settle(); break;
      case 'select': if (!MODES.some((m) => m.id === action.mode)) { refuse('The meter has no such setting.'); break; } s.mode[action.meter] = action.mode; say(`${NAME(action.meter)} set to ${MODES.find((m) => m.id === action.mode)!.name.toLowerCase()}.`); settle(); break;
      case 'fuse': if (s.fuseOk[action.meter]) { refuse('That meter’s fuse is fine.'); break; } s.fuseOk[action.meter] = true; say(`You fit a new 200 mA fuse in ${NAME(action.meter)}.`); settle(); break;
      case 'reset-box': if (!s.tripped) { refuse('The battery box is working.'); break; } s.tripped = false; say('You reset the battery box.'); settle(); break;
      case 'faulty': { const ids = SUSPECTS.filter((i) => i !== s.broken); s.placed = READY.map((p) => ({ ...p })); s.wireNo = Math.max(s.wireNo, 2); s.on = true; s.tripped = false; s.cells = MAX_CELLS; s.broken = ids[Math.floor(nextFloat(s.rng) * ids.length)]; s.tries = 0; say('A classmate built this circuit: battery, switch, R1 and lamp in one loop. The lamp does not light. One part has a hidden break. Find it with a meter.'); break; }
      case 'diagnose': if (!s.broken) { refuse('There is no faulty circuit on the board.'); break; } s.tries++; if (action.id === s.broken) { const n = NAME(s.broken); s.broken = null; s.mended++; say(`Correct: ${n} had a break inside. You fit a good one, and the lamp lights.`); } else say(`${NAME(action.id)} is sound. Test again: with the switch closed, almost all the battery’s voltage appears across a break.`); break;
      case 'read': {
        const on = (['M1', 'M2'] as const).filter((k) => s.mode[k] !== 'off' && has(s, k)); if (!on.length) { refuse('Put a meter’s two probes in the board and turn its selector first.'); break; } const x = solveBoard(s);
        for (const k of on) { const d = display(s, k, Math.floor(nextFloat(s.rng) * 3) - 1); if (d.error) { events.push({ kind: 'notice', text: `${NAME(k)}: ${d.error}` }); continue; } const mode = s.mode[k];
          if (mode === 'beep') { const same = stripOf(has(s, k)!.a) === stripOf(has(s, k)!.b); measure({ instrument: NAME(k), quantity: 'continuity', unit: '', trueValue: d.true < 30 ? 1 : 0, displayedValue: d.value!, effects: ['Beeps below 30 Ω'], tags: { same } }); say(d.value ? 'Beep: the two holes are joined by metal.' : 'No beep: the two holes are not joined.'); continue; }
          if (d.value === null) { say(`${NAME(k)} shows OL: no path between its probes, so the resistance is too large to measure.`); continue; }
          const q = mode === 'V' ? 'potential difference' : mode === 'ohm' ? 'resistance' : 'current', of = mode === 'V' || mode === 'ohm' ? acrossWhat(s, x, k) : seriesWith(x, k), alone = mode === 'ohm' && s.placed.length === 2 && of.length === 1;
          measure({ instrument: NAME(k), quantity: q, unit: d.unit, trueValue: d.true, displayedValue: d.value, effects: [mode === 'V' ? '0.01 V steps, within ±0.5 %' : mode === 'ohm' ? 'Test current from the meter, within ±0.8 %' : 'Within ±1 %'], tags: { mode, of: of.sort().join('+'), alone, flowing: flowing(x), cells: s.cells } }); if (d.value < 0) say('A minus sign means the probes are the other way round.'); }
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
