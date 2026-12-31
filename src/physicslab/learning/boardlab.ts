// PL-18 (a resistor and a filament lamp compared) and PL-19 (the internal resistance of a battery), both built
// on the breadboard. Everything reported comes from the learner's own notebook records.

import { didAction, type LAct, type LinearExperiment } from './experiment';
import { BOARD_ENGINE_VERSION, BOARD_ROWS, MAX_CELLS, RHEO_MAX, createBoardLab, flowing, has, partLabel, solveBoard, stepBoard, stripOf, type BAction, type BState } from '../engine/board';
import type { LMeasurement } from '../engine/common';
import type { Lead, Part } from '../engine/circuit';
import { NOT_MAPPED, checkValue, col, graphOf, hints, point, rec, straight } from './build';
import { hand } from './hand';
import { drawCircuit, type Diagram } from './schematic';
import { tableRows } from './table';
import type { PRubric } from './analysis';

/** The circuit diagram of what is on the board: parts whose ends share a strip (or a wire) are joined. */
export function boardDiagram(s: BState): Diagram {
  const strips = new Map<string, string>(), root = (k: string): string => { let r = k; while (strips.get(r) && strips.get(r) !== r) r = strips.get(r)!; return r; }, join = (a: string, b: string) => { for (const k of [a, b]) if (!strips.has(k)) strips.set(k, k); strips.set(root(a), root(b)); };
  for (const q of s.placed) { join(stripOf(q.a), stripOf(q.a)); join(stripOf(q.b), stripOf(q.b)); if (q.id[0] === 'W' && q.id !== s.broken) join(stripOf(q.a), stripOf(q.b)); }
  const parts: Part[] = [], leads: Lead[] = [], first = new Map<string, string>(); let n = 0;
  const put = (id: string, a: string, b: string) => { const p = id === 'supply' ? 'supply.+' : `${id}.a`, m = id === 'supply' ? 'supply.-' : `${id}.b`; parts.push({ id, p, n: m, ohms: 1 }); for (const [sock, strip] of [[p, a], [m, b]]) { if (!strip) continue; const k = root(strip), f = first.get(k); if (f) leads.push({ id: ++n, a: f, b: sock }); else first.set(k, sock); } };
  const b = has(s, 'battery'); put('supply', b ? stripOf(b.a) : '', b ? stripOf(b.b) : '');
  for (const q of s.placed) if (q.id !== 'battery' && q.id[0] !== 'W' && !(q.id[0] === 'M' && s.mode[q.id as 'M1'] === 'off')) put(q.id, stripOf(q.a), stripOf(q.b));
  return drawCircuit(parts, leads);
}
const rows = (s: BState) => tableRows(s, BOARD_ROWS, ['V', 'I']);
const pts = (s: BState) => rows(s).filter((r) => r.v.V !== null && r.v.I !== null);
const V = (what: string) => (m: LMeasurement) => m.quantity === 'potential difference' && String(m.tags?.of).split('+').includes(what);
const I = (what: string) => (m: LMeasurement) => m.quantity === 'current' && String(m.tags?.of).split('+').includes(what);
const mA = (m: LMeasurement) => (m.unit === 'A' ? m.displayedValue * 1000 : m.displayedValue);
const used = (s: BState, f: (m: LMeasurement) => boolean, v: number) => s.measurements.some((m) => f(m) && Math.abs((m.unit === 'V' ? m.displayedValue : mA(m)) - v) < 1e-6);
const matched = (s: BState, what: string) => pts(s).filter((r) => used(s, V(what), r.v.V!) && used(s, I(what), r.v.I!)).length;
const top = (s: BState) => pts(s).reduce<ReturnType<typeof pts>[0] | null>((a, r) => (!a || r.v.V! > a.v.V! ? r : a), null);
export const lampR = (s: BState) => { const t = top(s); return t && t.v.I ? t.v.V! / (t.v.I / 1000) : null; };
const lineOf = (s: BState) => { const p = pts(s).map((r) => ({ x: r.v.I! / 1000, y: r.v.V! })); return new Set(p.map((q) => q.x)).size < 2 ? null : straight(p); };
export const cellR = (s: BState) => { const f = lineOf(s); return f ? -f.slope : null; };

const actions = (s: BState): LAct<BAction>[] => {
  const out: LAct<BAction>[] = [{ id: 'read', label: 'Read the meters', build: () => ({ type: 'read' }), primary: flowing(solveBoard(s)) }];
  if (has(s, 'switch')) out.push(s.on ? { id: 'off', label: 'Open the switch', build: () => ({ type: 'switch', on: false }) } : { id: 'on', label: 'Close the switch', build: () => ({ type: 'switch', on: true }) });
  if (has(s, 'rheostat')) out.push({ id: 'rheostat', label: 'Slide the rheostat', amount: { label: 'Resistance in use', unit: 'Ω', min: 0, max: RHEO_MAX, step: 5, initial: s.rheo }, build: (v) => ({ type: 'rheostat', ohms: v }) });
  out.push({ id: 'cells', label: 'Change the number of cells', amount: { label: '1.5 V cells in series', unit: '', min: 1, max: MAX_CELLS, step: 1, initial: s.cells }, build: (v) => ({ type: 'cells', n: v }) });
  if (s.tripped) out.push({ id: 'reset-box', label: 'Reset the battery box', build: () => ({ type: 'reset-box' }) });
  for (const k of ['M1', 'M2'] as const) if (!s.fuseOk[k]) out.push({ id: `fuse-${k}`, label: `Fit a new fuse in ${partLabel(k)}`, build: () => ({ type: 'fuse', meter: k }) });
  if (s.experimentId === 'PL-18' && !s.broken) out.push({ id: 'faulty', label: 'Give me a faulty circuit to repair', build: () => ({ type: 'faulty' }) });
  return out;
};
const shared = {
  engineVersion: BOARD_ENGINE_VERSION, step: stepBoard, actions, recordAction: rec<BAction>, rows: BOARD_ROWS, curriculumNote: NOT_MAPPED,
  panel: () => import('../ui/BoardPanel'), tap: (what: string) => hand.tap(what),
  status: (s: BState) => { const x = solveBoard(s); return { name: 'Breadboard', text: ` · ${s.cells} cell${s.cells > 1 ? 's' : ''} · ${s.placed.length ? `${s.placed.length} piece${s.placed.length > 1 ? 's' : ''} in place` : 'empty'} · ${flowing(x) ? `${(x.I.battery * 1000).toFixed(0)} mA flowing` : 'no current'}${s.tripped ? ' · cut-out open' : ''}` }; },
  describe: (m: LMeasurement) => { const of = String(m.tags?.of ?? '').split('+').filter(Boolean).map((i) => `the ${partLabel(i).toLowerCase().replace(/ r(\d)$/, ' R$1')}`).join(' and '); return m.quantity === 'continuity' ? `${m.instrument}: ${m.displayedValue ? 'beep, joined' : 'no beep, not joined'}.` : `${m.instrument} reads ${m.displayedValue} ${m.unit}${of ? (m.quantity === 'current' ? ` through ${of}` : ` across ${of}`) : ''}.`; },
};
const quickFor = (what: string) => (s: BState, now: LMeasurement[]) => {
  const v = now.find(V(what)), i = now.find(I(what)); if (!v || !i) return null; const row = rows(s).find((r) => r.v.V === null && r.v.I === null); if (!row) return null;
  return { label: `Record ${v.displayedValue.toFixed(2)} V and ${mA(i).toFixed(1)} mA in row ${row.row}`, summary: `${v.displayedValue.toFixed(2)} V · ${mA(i).toFixed(1)} mA`, records: [{ key: `V-${row.row}`, value: v.displayedValue }, { key: `I-${row.row}`, value: mA(i) }] };
};
const both = [col('V', 'V', 'V', 'Voltage'), col('I', 'I', 'mA', 'Current')] as [ReturnType<typeof col>, ReturnType<typeof col>];
const spread = (s: BState, k: 'V' | 'I') => { const v = pts(s).map((r) => r.v[k]!); return v.length ? Math.max(...v) - Math.min(...v) : 0; };
const ROW = (s: BState, i: number, f: (V: number, I: number) => string) => { const r = rows(s)[i - 1]; return r.v.V === null || r.v.I === null ? '–' : f(r.v.V, r.v.I / 1000); };
const BASICS = [
  'Under a breadboard’s holes are metal strips. The five holes of a column (a to e, or f to j) are one strip. Each long rail is one strip. The gap down the middle separates the two halves.',
  'Two legs in the same strip are joined. Two legs in different strips are not, however close they look.',
  'A multimeter’s job depends on its selector. V goes across a part. mA and A go in the loop. Ω needs the part on its own, with no battery connected.',
];
const SAFE = ['Take a battery lead out before you rebuild.', 'Never put a meter set to mA or A across the battery.', 'Never measure resistance in a circuit that is powered.', 'Never use anything but cells or a low-voltage supply: mains electricity kills.'];

export const LAMP: LinearExperiment<BState, BAction> = { ...shared,
  id: 'PL-18', tag: 'Electricity', title: 'Breadboard circuits: a lamp and a resistor compared',
  aim: 'Build circuits on a breadboard, use a multimeter for voltage, current, resistance and continuity, and find how a lamp’s resistance changes as it heats.',
  objectives: ['Find out which holes are joined.', 'Measure a resistor on its own with the ohmmeter.', 'Build a loop with the battery, switch, rheostat and lamp, with one meter for current and one for voltage.', 'Record six or more pairs and plot I against V.', 'Find and repair a broken circuit.'],
  background: [...BASICS, 'Resistance R = V ÷ I. Power P = V × I: for the lamp, it is the energy given out each second as light and heat.', 'A resistor at steady temperature is ohmic: I against V is a straight line. A lamp’s filament gets very hot, its resistance rises, and its line bends over.', 'Conventional current goes from + to −. The electrons in the wires drift the other way, very slowly: the picture speeds them up.'],
  safety: SAFE, create: (seed) => createBoardLab('PL-18', seed), quick: quickFor('lamp'), columns: both,
  calcs: [{ head: 'R = V ÷ I (Ω)', value: (s, i) => ROW(s, i, (v, a) => (a ? (v / a).toFixed(1) : '–')) }, { head: 'P = V × I (W)', value: (s, i) => ROW(s, i, (v, a) => (v * a).toFixed(3)) }],
  notebookNote: 'Record the voltage across the lamp and the current through it. Readings of other parts are kept in the list below.',
  graph: (s) => graphOf({ title: 'Current in the lamp against its voltage', x: ['V', 'V'], y: ['I', 'A'], series: [{ name: 'Lamp', points: pts(s).map((r) => point(r, r.v.V!, r.v.I! / 1000)) }], note: 'No straight line is drawn: look at the shape. Equal steps in V give smaller and smaller steps in I.', fit: null, fitLabel: () => '' }),
  result: { label: 'Lamp’s resistance at your highest voltage', unit: 'Ω' }, checkHint: 'Take the row with the highest voltage and divide V by I in amperes.',
  check: (s, v) => checkValue('R', v, lampR(s), 'Record the voltage and current of the lamp first.', (k) => { const t = top(s)!; return `Highest voltage ${t.v.V} V with ${(t.v.I! / 1000).toFixed(4)} A: R = V ÷ I = ${k.toFixed(1)} Ω.`; }),
  rubric: (s, v): PRubric[] => { const n = pts(s).length, sp = spread(s, 'V'), ok = matched(s, 'lamp'), alone = s.measurements.some((m) => m.quantity === 'resistance' && m.tags?.alone === true), c = LAMP.check(s, v); return [
    { id: 'range', description: 'At least six pairs for the lamp, spread over 3 V or more', marks: 2, awarded: n >= 6 && sp >= 3 ? 2 : n >= 3 ? 1 : 0, evidence: `${n} pairs over ${sp.toFixed(2)} V.` },
    { id: 'matched', description: 'Readings taken across the lamp and in series with it', marks: 1, awarded: n > 0 && ok === n ? 1 : 0, evidence: `${ok} of ${n} rows match meter readings of the lamp.` },
    { id: 'ohmmeter', description: 'A part’s resistance measured on its own, with no battery', marks: 1, awarded: alone ? 1 : 0, evidence: alone ? 'An isolated part was measured with the ohmmeter.' : 'No isolated resistance reading.' },
    { id: 'fault', description: 'A faulty circuit found and repaired', marks: 1, awarded: s.mended ? 1 : 0, evidence: s.mended ? `${s.mended} faulty circuit${s.mended > 1 ? 's' : ''} repaired.` : 'No faulty circuit repaired yet.' },
    { id: 'R', description: 'Lamp’s resistance calculated correctly from your own readings (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working }]; },
  steps: [
    { id: 'strips', title: 'Find out which holes are joined', hints: hints('How could a meter tell you that two holes are joined?', 'The continuity setting beeps when metal joins its probes.', 'Try two holes of one column, then two columns.', 'Choose Meter 1, tap a2 then e2, turn its selector to continuity and choose "Read the meters". Then try a2 and a3.'), done: (s) => s.measurements.some((m) => m.quantity === 'continuity' && m.tags?.same === true) },
    { id: 'ohm', title: 'Measure R1 on its own', hints: hints('What must not be connected when you measure resistance?', 'The ohmmeter sends its own small current.', 'Only the resistor and the meter should be on the board.', 'Clear the board. Put R1 from a2 to a6, Meter 1 from b2 to b6, turn it to Ω and read.'), done: (s) => s.measurements.some((m) => m.quantity === 'resistance' && m.tags?.alone === true) },
    { id: 'loop', title: 'Build the lamp’s loop, with Meter 2 for current', hints: hints('Can you trace one path from + back to −?', 'Each part begins in the strip where the one before it ended.', 'Battery +, switch, rheostat, lamp, Meter 2 (mA), battery −.', 'Clear the board. Battery: top + rail 1, top − rail 1. Wire: + rail 2 to a2. Switch: b2 to b4. Rheostat: a4 to a7. Lamp: b7 to b10. Meter 2: a10 to − rail 10, set to mA.'), done: (s) => pts(s).length > 0 || s.measurements.some(I('lamp')) },
    { id: 'volt', title: 'Put Meter 1 across the lamp and take a pair of readings', hints: hints('Where does a voltmeter go?', 'It compares the two ends of the lamp.', 'Its probes go in the same strips as the lamp’s legs.', 'Meter 1: d7 to d10, set to V. Close the switch, read the meters and record the pair.'), done: (s) => matched(s, 'lamp') > 0 },
    { id: 'more', title: 'Take six or more pairs over 3 V or more', hints: hints('How can you change the lamp’s voltage?', 'Two things on the bench can do it.', 'Use the rheostat and the number of cells.', 'Use 1 to 4 cells, with the rheostat at 0 and at 100 Ω. Read and record each time.'), done: (s) => pts(s).length >= 6 && spread(s, 'V') >= 3 },
    { id: 'fault', title: 'Repair a faulty circuit', hints: hints('What is the voltage across a break in a loop?', 'With no current, no other part uses any voltage.', 'So the whole battery voltage appears across the break.', 'Choose "Give me a faulty circuit to repair". Measure the voltage across each part. Name the one that shows about 6 V.'), done: (s) => s.mended > 0 },
  ],
  loadScene: () => import('../three/BoardScenes').then((m) => m.BoardScene),
};

export const CELLS: LinearExperiment<BState, BAction> = { ...shared,
  id: 'PL-19', tag: 'Electricity', title: 'The internal resistance of a battery',
  aim: 'Measure a battery’s voltage as you draw more current from it, and find its emf and internal resistance.',
  objectives: ['Build a loop with the battery, switch, rheostat and a meter for current.', 'Put a second meter across the battery.', 'Record six or more pairs over at least 25 mA.', 'Find the internal resistance from the gradient.'],
  background: [...BASICS, 'A battery is itself made of materials that resist current: its internal resistance r. When it drives a current I, some voltage is lost inside it.', 'emf ε = I(R + r), so the voltage across its terminals is V = ε − I·r. V against I is a straight line with gradient −r, and it meets the V axis at ε.', 'Open the switch before you change anything: real cells run down quickly at high current.'],
  safety: SAFE, create: (seed) => createBoardLab('PL-19', seed), quick: quickFor('battery'), columns: both,
  calcs: [{ head: 'I (A)', value: (s, i) => ROW(s, i, (_, a) => a.toFixed(4)) }, { head: 'Outside R = V ÷ I (Ω)', value: (s, i) => ROW(s, i, (v, a) => (a ? (v / a).toFixed(0) : '–')) }],
  notebookNote: 'Record the voltage across the battery and the current through it. Keep the number of cells the same throughout.',
  graph: (s) => graphOf({ title: 'Battery voltage against current', x: ['I', 'A'], y: ['V', 'V'], series: [{ name: 'Your readings', points: pts(s).map((r) => point(r, r.v.I! / 1000, r.v.V!)) }], note: 'The line falls because more voltage is lost inside the battery as the current grows.', fit: lineOf(s), fitLabel: (f) => `Best-fit line: gradient ${f.slope.toFixed(2)} Ω, meets the V axis at ${f.intercept.toFixed(2)} V` }),
  result: { label: 'Internal resistance r from your graph', unit: 'Ω' }, checkHint: 'r is the gradient of V against I with its minus sign removed. Use amperes.',
  check: (s, v) => checkValue('r', v, cellR(s), 'Record at least two pairs with different currents first.', (k) => `Gradient of your line = ${(-k).toFixed(2)} Ω, so r = ${k.toFixed(2)} Ω. It meets the V axis at ε = ${lineOf(s)!.intercept.toFixed(2)} V.`),
  rubric: (s, v): PRubric[] => { const n = pts(s).length, sp = spread(s, 'I'), ok = matched(s, 'battery'), cells = new Set(s.measurements.filter(V('battery')).filter((m) => pts(s).some((r) => r.v.V === m.displayedValue)).map((m) => m.tags?.cells)), c = CELLS.check(s, v); return [
    { id: 'range', description: 'At least six pairs spread over 25 mA or more', marks: 2, awarded: n >= 6 && sp >= 25 ? 2 : n >= 3 ? 1 : 0, evidence: `${n} pairs over ${sp.toFixed(1)} mA.` },
    { id: 'matched', description: 'Readings taken across the battery and in series with it', marks: 1, awarded: n > 0 && ok === n ? 1 : 0, evidence: `${ok} of ${n} rows match meter readings of the battery.` },
    { id: 'fair', description: 'The same number of cells throughout', marks: 1, awarded: n > 1 && cells.size === 1 ? 1 : 0, evidence: cells.size > 1 ? `Readings were taken with ${[...cells].join(' and ')} cells.` : n > 1 ? 'The battery was not changed.' : 'Not enough readings yet.' },
    { id: 'r', description: 'Internal resistance found correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working }]; },
  steps: [
    { id: 'loop', title: 'Build the loop: battery, switch, rheostat, Meter 2', hints: hints('Can you trace one path from + back to −?', 'The rheostat sets how much current is drawn.', 'Battery +, switch, rheostat, Meter 2 (mA), battery −.', 'Battery: top + rail 1, top − rail 1. Wire: + rail 2 to a2. Switch: b2 to b4. Rheostat: a4 to a7. Meter 2: b7 to − rail 7, set to mA.'), done: (s) => s.measurements.some(I('battery')) || pts(s).length > 0 },
    { id: 'volt', title: 'Put Meter 1 across the battery and take a pair of readings', hints: hints('Which two points are the battery’s ends?', 'The rails are joined to the battery’s leads.', 'One probe in each rail.', 'Meter 1: top + rail 14, top − rail 14, set to V. Close the switch, read and record.'), done: (s) => matched(s, 'battery') > 0 },
    { id: 'more', title: 'Take six or more pairs over 25 mA or more', hints: hints('How do you change the current without changing the battery?', 'Less resistance outside means more current.', 'Slide the rheostat, but not so low that the meter’s 200 mA fuse blows.', 'With 3 cells, use 100, 80, 65, 50, 40 and 30 Ω. Read and record each time.'), done: (s) => pts(s).length >= 6 && spread(s, 'I') >= 25 },
    { id: 'open', title: 'Open the switch and write up your results', hints: hints('What happens to cells left running?', 'They run down.', 'Open the switch.', 'Choose "Open the switch", then "Write up results".'), done: (s) => didAction(s, 'switch', (a) => a.type === 'switch' && !a.on) && !s.on },
  ],
  loadScene: () => import('../three/BoardScenes').then((m) => m.BoardScene),
};
