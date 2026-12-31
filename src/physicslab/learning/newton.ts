// PL-05 Newton's second law: experiment definition and analysis, from the learner's own records.

import { G, NEWTON_ENGINE_VERSION, NEWTON_ROWS, PIECES_ON_TROLLEY, createNewtonLab, hangerLabelG, hangerTotalKg, trolleyTotalKg, trueAccel, stepNewton, type NAction, type NState } from '../engine/newton';
import type { FreeBody } from '../engine/motion';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

export const newtonRows = (s: NState) => tableRows(s, NEWTON_ROWS, ['m', 'a']).map((r) => ({ ...r, F: r.v.m !== null ? (r.v.m / 1000) * G : null }));
const points = (s: NState) => newtonRows(s).filter((r) => r.complete);
export function massFromData(s: NState): number | null { const k = fitThroughOrigin(points(s).map((r) => ({ x: r.F!, y: r.v.a! }))); return k ? 1 / k : null; }

function check(s: NState, v: number | null): PCheck {
  const M = massFromData(s);
  if (M === null) return { field: 'M', expected: null, learner: v, ok: null, working: 'Record at least two force and acceleration pairs first.' };
  const k = 1 / M;
  return { field: 'M', expected: M, learner: v, ok: within1(v, M), working: `From your ${points(s).length} pairs, the best-fit gradient of a against F through the origin is ${k.toFixed(3)} kg⁻¹, so M = 1 ÷ gradient = ${M.toFixed(3)} kg.` };
}

/** The forces while the trolley is running. Drawn to scale; sizes the learner has to find are not written. */
function bodies(s: NState): FreeBody[] {
  const Wt = trolleyTotalKg(s) * G, Wh = hangerTotalKg(s) * G, a = s.hooked ? trueAccel(s) : 0, T = s.hooked ? Wh - hangerTotalKg(s) * a : 0;
  return [
    { id: 'trolley', name: 'Trolley', forces: [{ label: 'w', name: 'Weight (Earth on trolley)', N: Wt, deg: 270, say: 'balanced by N' }, { label: 'N', name: 'Normal force (runway on trolley)', N: Wt, deg: 90, say: 'balanced by w' }, ...(T ? [{ label: 'T', name: 'Tension (string on trolley)', N: T, deg: 0, say: 'the pull that accelerates it' }] : [])], note: s.hooked ? 'With friction compensated, the tension is the net force on the trolley. The slope’s small effect balances friction and is not drawn.' : 'Unhooked, nothing pulls it along: with friction compensated the net force is zero.' },
    { id: 'hanger', name: 'Hanger and its masses', forces: [{ label: 'mg', name: 'Weight (Earth on hanger)', N: Wh, deg: 270, say: `${((hangerLabelG(s) / 1000) * G).toFixed(3)} N from the labelled mass` }, ...(T ? [{ label: 'T', name: 'Tension (string on hanger)', N: T, deg: 90, say: 'a little less than mg while it falls' }] : [])], note: 'The hanger accelerates downwards because its weight is greater than the tension.' },
  ];
}

function rubric(s: NState, v: number | null): PRubric[] {
  const pts = points(s); const Fs = pts.map((r) => r.F!);
  const comp = pts.filter((r) => matchesReading(s, 'acceleration', r.v.a, (m) => m.tags?.compensated === true && m.tags?.hangerG === r.v.m));
  const fixedMass = pts.length > 0 && pts.every((r) => matchesReading(s, 'acceleration', r.v.a, (m) => m.tags?.system === PIECES_ON_TROLLEY && m.tags?.hangerG === r.v.m));
  const span = Fs.length ? Math.max(...Fs) - Math.min(...Fs) : 0;
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least five different forces, spanning at least 1 N', marks: 2, awarded: new Set(Fs.map((f) => f.toFixed(3))).size >= 5 && span >= 1 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} pairs, F spanning ${span.toFixed(2)} N.` },
    { id: 'friction', description: 'Friction compensated for every recorded run', marks: 1, awarded: pts.length > 0 && comp.length === pts.length ? 1 : 0, evidence: `${comp.length} of ${pts.length} recorded runs match readings taken with friction compensated.` },
    { id: 'mass', description: 'Total accelerated mass kept constant (masses moved from the trolley to the hanger)', marks: 1, awarded: fixedMass ? 1 : 0, evidence: fixedMass ? 'Every recorded run used the same set of masses.' : 'Some recorded runs changed the total mass being accelerated (masses taken from or put back on the bench).' },
    { id: 'M', description: 'M calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const NEWTON: LinearExperiment<NState, NAction> = {
  id: 'PL-05', tag: 'Mechanics', title: 'Newton’s second law: force and acceleration',
  aim: 'Compensate a runway for friction, measure the acceleration of a trolley for different pulling forces at constant total mass, and find the mass being accelerated from a graph of a against F.',
  objectives: ['Raise the runway until a pushed trolley (string unhooked) runs at a steady speed.', 'Move 20 g masses from the trolley to the hanger one at a time, releasing the trolley each time.', 'Record the hanger mass and the acceleration for at least five forces, spanning at least 1 N.', 'Plot a against F = mg and find M = 1 ÷ gradient.'],
  background: [
    'Newton’s second law: the resultant force F on a system gives it an acceleration a = F/M, where M is the mass being accelerated.',
    'Here the system is the trolley, everything on it and the hanging mass. Moving masses from the trolley to the hanger changes F but not M.',
    'Friction would make the graph cut the F-axis above zero. Tilting the runway until the trolley runs at steady speed cancels it.',
    'The pulling force is the weight of the hanging mass: F = mg, with g = 9.81 m/s².',
  ],
  safety: ['Catch the trolley before it reaches the pulley, and never let the masses fall onto your feet.', 'Keep the runway packing stable; do not lean on the runway.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: NEWTON_ENGINE_VERSION, create: createNewtonLab, step: stepNewton,
  actions(s) {
    const out: LAct<NAction>[] = [];
    if (s.hooked) out.push({ id: 'release', label: 'Release the trolley and read the data logger', build: () => ({ type: 'release' }), primary: true });
    else out.push({ id: 'push', label: 'Give the trolley a push and read the data logger', build: () => ({ type: 'push' }), primary: true });
    out.push({ id: 'raise', label: 'Raise the end of the runway', amount: { label: 'Packing under the end', unit: 'mm', min: 0, max: 40, step: 1, initial: Math.round(s.raiseMm) }, build: (v) => ({ type: 'raise', mm: v }) });
    out.push(s.hooked ? { id: 'unhook', label: 'Unhook the string from the trolley', build: () => ({ type: 'unhook' }) } : { id: 'hook', label: 'Hook the string to the trolley', build: () => ({ type: 'hook' }) });
    if (s.where.includes('trolley')) out.push({ id: 'to-hanger', label: 'Move a 20 g mass from the trolley to the hanger', build: () => ({ type: 'to-hanger' }) });
    if (s.where.includes('hanger')) out.push({ id: 'to-trolley', label: 'Move a 20 g mass from the hanger to the trolley', build: () => ({ type: 'to-trolley' }) });
    if (s.where.includes('bench')) out.push({ id: 'bench', label: 'Add a 20 g mass from the bench to the hanger', build: () => ({ type: 'bench-to-hanger' }) });
    if (s.where.includes('hanger')) out.push({ id: 'unbench', label: 'Put a 20 g mass from the hanger on the bench', build: () => ({ type: 'hanger-to-bench' }) });
    return out;
  },
  status: (s) => ({ name: 'Runway', text: ` · raised ${Math.round(s.raiseMm)} mm · string ${s.hooked ? 'hooked' : 'unhooked'} · hanger ${hangerLabelG(s)} g` }),
  describe: (m) => `The data logger shows a = ${m.displayedValue.toFixed(3)} m/s²${m.quantity.includes('pushed') ? ' (pushed, string unhooked)' : ''}.`,
  quick(s, readings) {
    const a = readings.find((m) => m.quantity === 'acceleration'); if (!a) return null;
    const row = firstEmptyRow(newtonRows(s)); if (!row) return null; const m = hangerLabelG(s);
    return { label: `Record ${m} g and ${a.displayedValue.toFixed(3)} m/s² in row ${row.row}`, summary: `m ${m} g · a ${a.displayedValue.toFixed(3)} m/s²`, records: [{ key: `m-${row.row}`, value: m }, { key: `a-${row.row}`, value: a.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: NEWTON_ROWS,
  columns: [{ key: 'm', head: 'm on hanger (g)', unit: 'g', fieldLabel: (i) => `Hanging mass ${i}` }, { key: 'a', head: 'a (m/s²)', unit: 'm/s²', fieldLabel: (i) => `Acceleration ${i}` }],
  calcs: [{ head: 'F = mg (N)', value: (s, i) => fmt(newtonRows(s)[i - 1].F, 3) }, { head: 'F ÷ a (kg)', value: (s, i) => { const r = newtonRows(s)[i - 1]; return r.complete && r.v.a ? fmt(r.F! / r.v.a, 3) : '–'; } }],
  notebookNote: 'Record the labelled mass on the hanger (hanger included) and the logger’s acceleration. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: Number(r.F!.toFixed(4)), y: r.v.a!, key: `row-${r.row}`, corrected: r.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'a against F', x: { label: 'F', unit: 'N' }, y: { label: 'a', unit: 'm/s²' }, series: [{ name: 'Your measurements', points: pts }], scatter: true, note: 'Each point is one of your runs; F is calculated from your recorded mass.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)} kg⁻¹)` } } : {}) };
  },
  result: { label: 'M from your graph', unit: 'kg' }, check, rubric,
  checkHint: 'M is 1 ÷ the gradient of your best-fit line through the origin.',
  steps: [
    { id: 'friction', title: 'Compensate for friction', hints: ['A pushed trolley should neither speed up nor slow down.', 'Unhook the string, then push the trolley and read the logger.', 'If it slows down, raise the runway; if it speeds up, lower it. Aim for under 0.015 m/s².', 'Unhook, push, then raise the runway 1 mm at a time until the logger reads about 0.000 m/s².'], done: (s) => s.measurements.some((m) => m.quantity.includes('pushed') && m.tags?.compensated === true) },
    { id: 'first', title: 'Hook the string, move one mass to the hanger and release', hints: ['Now apply a force.', 'The hanger alone pulls with 20 g.', 'Hook the string, then release the trolley.', 'Choose “Hook the string…”, then “Release the trolley…”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Move masses from the trolley to the hanger, one at a time, at least five forces', hints: ['Keep the total mass the same.', 'Take masses from the trolley, not from the bench.', 'After each move, release and record.', 'Use “Move a 20 g mass from the trolley to the hanger”, release, record. Repeat to at least 140 g.'], done: (s) => { const F = points(s).map((r) => r.F!); return F.length >= 5 && Math.max(...F) - Math.min(...F) >= 1; } },
  ],
  predict: { lead: 'Work it out first: F = mg for the hanger, then a = F ÷ M.', fields: [{ key: 'a', label: 'Acceleration', unit: 'm/s²' }], current: (s) => (typeof s.predicted === 'number' ? { a: s.predicted } : null), build: (v) => ({ type: 'predict', a: v.a }) },
  bodies,
  loadScene: () => import('../three/NewtonStage').then((m) => m.NewtonStage),
};
