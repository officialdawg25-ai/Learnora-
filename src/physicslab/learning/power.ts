// PL-09 work and power of an electric motor: experiment definition and analysis.

import { G, MARKS_M, MAX_PIECES, POWER_ENGINE_VERSION, POWER_ROWS, createPowerLab, loadLabelG, stepPower, type WAction, type WState } from '../engine/power';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

export const powerRows = (s: WState) => tableRows(s, POWER_ROWS, ['m', 't']).map((r) => ({ ...r, W: r.v.m !== null ? (r.v.m / 1000) * G * MARKS_M : null }));
const points = (s: WState) => powerRows(s).filter((r) => r.complete);
export function pFromData(s: WState): number | null { return fitThroughOrigin(points(s).map((r) => ({ x: r.v.t!, y: r.W! }))); }

function check(s: WState, v: number | null): PCheck {
  const P = pFromData(s);
  if (P === null) return { field: 'P', expected: null, learner: v, ok: null, working: 'Record at least two loads and times first.' };
  return { field: 'P', expected: P, learner: v, ok: within1(v, P), working: `From your ${points(s).length} runs, the best-fit gradient of W against t through the origin is P = ${P.toFixed(3)} W (W = mgh with h = 0.800 m).` };
}

function rubric(s: WState, v: number | null): PRubric[] {
  const pts = points(s); const ms = pts.map((r) => r.v.m!); const span = ms.length ? Math.max(...ms) - Math.min(...ms) : 0;
  const marks = pts.filter((r) => matchesReading(s, 'time', r.v.t, (m) => m.tags?.fromMarks === true && m.tags?.loadG === r.v.m));
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least five loads, spanning at least 400 g', marks: 2, awarded: pts.length >= 5 && span >= 400 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} runs, loads spanning ${span} g.` },
    { id: 'marks', description: 'Each run timed between the two marks, with the load already moving steadily', marks: 1, awarded: pts.length > 0 && marks.length === pts.length ? 1 : 0, evidence: `${marks.length} of ${pts.length} recorded times match timings between the marks for that load.` },
    { id: 'P', description: 'P calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const POWER: LinearExperiment<WState, WAction> = {
  id: 'PL-09', tag: 'Mechanics', title: 'Work and power: an electric motor lifting loads',
  aim: 'Time an electric motor lifting different loads through 80.0 cm, calculate the work done on each load, and find the motor’s useful output power from a graph of work against time.',
  objectives: ['Choose a load and time it between the two marks with the stopwatch.', 'Repeat for at least five loads spanning at least 400 g.', 'Calculate the work done W = mgh for each run.', 'Plot W against t and find P from the gradient.'],
  background: [
    'Work done lifting a load at steady speed: W = mgh, here with h = 0.800 m between the marks.',
    'Power is the rate of doing work: P = W/t. If the motor’s useful output power is constant, W = P·t, a straight line through the origin with gradient P.',
    'The motor needs a moment to reach a steady speed, so time only between the marks, not from switch-on.',
  ],
  safety: ['Keep hands, hair and loose clothing clear of the spinning axle.', 'Never stand or put your feet under the rising load; switch the motor off before the load reaches the top.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: POWER_ENGINE_VERSION, create: createPowerLab, step: stepPower,
  actions(s) {
    const out: LAct<WAction>[] = [{ id: 'time', label: 'Run the motor and time the load between the marks', build: () => ({ type: 'time', from: 'marks' }), primary: true },
      { id: 'time-on', label: 'Run the motor and time from switch-on to the top mark', build: () => ({ type: 'time', from: 'switch-on' }) }];
    if (s.pieces < MAX_PIECES) out.push({ id: 'add', label: 'Add a 100 g mass to the load', build: () => ({ type: 'add' }) });
    if (s.pieces > 0) out.push({ id: 'remove', label: 'Remove a 100 g mass from the load', build: () => ({ type: 'remove' }) });
    return out;
  },
  status: (s) => ({ name: 'Motor winch', text: ` · load ${loadLabelG(s)} g · marks 80.0 cm apart` }),
  describe: (m) => `The stopwatch shows ${m.displayedValue.toFixed(2)} s${m.tags?.fromMarks ? '' : ' (from switch-on)'}.`,
  quick(s, readings) {
    const t = readings.find((m) => m.quantity === 'time'); if (!t) return null; const row = firstEmptyRow(powerRows(s)); if (!row) return null; const m = loadLabelG(s);
    return { label: `Record ${m} g and ${t.displayedValue.toFixed(2)} s in row ${row.row}`, summary: `m ${m} g · t ${t.displayedValue.toFixed(2)} s`, records: [{ key: `m-${row.row}`, value: m }, { key: `t-${row.row}`, value: t.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: POWER_ROWS,
  columns: [{ key: 'm', head: 'load (g)', unit: 'g', fieldLabel: (i) => `Load ${i}` }, { key: 't', head: 't (s)', unit: 's', fieldLabel: (i) => `Time ${i}` }],
  calcs: [{ head: 'W = mgh (J)', value: (s, i) => fmt(powerRows(s)[i - 1].W, 3) }, { head: 'W ÷ t (W)', value: (s, i) => { const r = powerRows(s)[i - 1]; return r.complete ? fmt(r.W! / r.v.t!, 3) : '–'; } }],
  notebookNote: 'Record the labelled load (hanger included) and the time between the marks. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: r.v.t!, y: Number(r.W!.toFixed(4)), key: `row-${r.row}`, corrected: r.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'W against t', x: { label: 't', unit: 's' }, y: { label: 'W', unit: 'J' }, series: [{ name: 'Your runs', points: pts }], scatter: true, note: 'Each point is one of your runs; W is calculated from your recorded load.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)} W)` } } : {}) };
  },
  result: { label: 'P from your graph', unit: 'W' }, check, rubric,
  steps: [
    { id: 'first', title: 'Time the load between the marks and record it', hints: ['When should the stopwatch start?', 'The motor needs a moment to get up to speed.', 'Start at the lower mark, stop at the upper mark.', 'Choose “Run the motor and time the load between the marks”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat for at least five loads across at least 400 g', hints: ['Heavier loads take longer.', 'Add 100 g at a time.', 'Go from 200 g to at least 600 g.', 'Add a mass, time between the marks, record. Repeat.'], done: (s) => { const m = points(s).map((r) => r.v.m!); return m.length >= 5 && Math.max(...m) - Math.min(...m) >= 400; } },
  ],
  loadScene: () => import('../three/MechanicsScenes').then((m) => m.PowerScene),
};
