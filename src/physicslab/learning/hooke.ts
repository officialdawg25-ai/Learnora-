// PL-02 Hooke's law: the experiment definition and its analysis. Every graph point and calculated value
// comes from the learner's own notebook records; calculated columns are labelled as calculated.

import { latestOf } from '../engine/common';
import { G_LOCAL } from '../engine/pendulum';
import { ELASTIC_LIMIT_N, HOOKE_ENGINE_VERSION, HOOKE_ROWS, MAX_SLOTS, createHookeLab, labelLoadG, stepHooke, type HAction, type HState } from '../engine/hooke';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LinearExperiment } from './experiment';

export interface HookeRow { row: number; m: number | null; r: number | null; F: number | null; x: number | null; corrected: boolean }

export function hookeRows(s: HState): HookeRow[] {
  const rec = latestOf(s);
  const raw = Array.from({ length: HOOKE_ROWS }, (_, i) => { const m = rec.get(`m-${i + 1}`), r = rec.get(`r-${i + 1}`); return { row: i + 1, m: m?.value ?? null, r: r?.value ?? null, corrected: !!(m?.corrected || r?.corrected) }; });
  const zero = raw.find((q) => q.m === 0 && q.r !== null)?.r ?? null;
  return raw.map((q) => ({ ...q, F: q.m !== null ? (q.m / 1000) * G_LOCAL : null, x: q.r !== null && zero !== null && q.m !== null ? q.r - zero : null }));
}
const points = (s: HState) => hookeRows(s).filter((q) => q.F !== null && q.x !== null);
export function kFromData(s: HState): number | null { return fitThroughOrigin(points(s).map((q) => ({ x: q.x!, y: q.F! }))); }

function check(s: HState, v: number | null): PCheck {
  const k = kFromData(s);
  if (k === null) return { field: 'k', expected: null, learner: v, ok: null, working: 'Record the reading with no load and at least one loaded reading first.' };
  return { field: 'k', expected: k, learner: v, ok: v === null ? null : Math.abs(v - k) / k <= 0.01,
    working: `From your ${points(s).length} points, the best-fit gradient of F against x through the origin is k = ${k.toFixed(2)} N/m. F = m·g with g = ${G_LOCAL} m/s², and x = reading − reading with no load.` };
}

function rubric(s: HState, v: number | null): PRubric[] {
  const pts = points(s); const loads = pts.map((q) => q.m!);
  const readings = s.measurements.filter((m) => m.instrument === 'metre-rule');
  const recorded = hookeRows(s).filter((q) => q.r !== null);
  const atRest = recorded.filter((q) => readings.some((m) => m.tags?.settled === true && m.displayedValue === q.r));
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least six loads (including no load), up to at least 300 g', marks: 2, awarded: pts.length >= 6 && Math.max(...loads) >= 300 ? 2 : pts.length >= 4 ? 1 : 0, evidence: `${pts.length} points, loads up to ${loads.length ? Math.max(...loads) : 0} g.` },
    { id: 'zero', description: 'Extension measured from the reading with no load', marks: 1, awarded: hookeRows(s).some((q) => q.m === 0 && q.r !== null) ? 1 : 0, evidence: hookeRows(s).some((q) => q.m === 0 && q.r !== null) ? 'A no-load reading is recorded.' : 'No reading with zero load is recorded.' },
    { id: 'rest', description: 'Each recorded reading was taken with the hanger at rest', marks: 1, awarded: recorded.length > 0 && atRest.length === recorded.length ? 1 : 0, evidence: `${atRest.length} of ${recorded.length} recorded readings match a reading taken at rest.` },
    { id: 'elastic', description: 'The spring was kept within its elastic limit', marks: 1, awarded: s.setM === 0 ? 1 : 0, evidence: s.setM === 0 ? 'The spring stayed elastic.' : `The spring was overloaded and took a permanent set of about ${(s.setM * 1000).toFixed(0)} mm.` },
    { id: 'k', description: 'k calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

const fmt = (v: number | null, dp: number) => (v === null ? '–' : v.toFixed(dp));

export const HOOKE: LinearExperiment<HState, HAction> = {
  id: 'PL-02', tag: 'Mechanics', title: 'Hooke’s law: the spring constant',
  aim: 'Load a spring in steps, measure its extension, and find its spring constant k from a graph of force against extension.',
  objectives: ['Read the pointer with no load to find the zero of extension.', 'Add 50 g masses one at a time, letting the hanger settle before each reading.', 'Record at least six loads up to at least 300 g.', 'Plot F against x and find k from the gradient.', 'Unload the spring and check that it returns to its zero reading.'],
  background: [
    'Hooke’s law: within the elastic limit, the extension of a spring is proportional to the force on it, F = k·x.',
    `The force is the weight of the masses, F = m·g, with g = ${G_LOCAL} m/s² in this laboratory. Convert grams to kilograms first.`,
    'The extension x is the pointer reading minus the reading with no load.',
    'Past its elastic limit a spring is permanently stretched: it no longer returns to its original length or obeys F = k·x.',
    'Every spring is a little different: find this spring’s k from your own measurements.',
  ],
  safety: ['Keep your feet clear of the hanger in case the masses fall.', 'Clamp the stand firmly and add masses gently.', 'Wear eye protection: an overstretched spring can whip back if it slips off the clamp.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: HOOKE_ENGINE_VERSION,
  create: createHookeLab, step: stepHooke,
  actions(s) {
    const out: ReturnType<LinearExperiment<HState, HAction>['actions']> = [];
    if (!s.settled) out.push({ id: 'wait', label: 'Steady the hanger and wait for it to settle', build: () => ({ type: 'wait' }), primary: true });
    out.push({ id: 'read', label: 'Read the pointer on the metre rule', build: () => ({ type: 'read' }), primary: s.settled });
    if (!s.hanger) out.push({ id: 'hang', label: 'Hang the 50 g mass hanger on the spring', build: () => ({ type: 'hang' }) });
    else {
      if (s.slots < MAX_SLOTS) out.push({ id: 'add', label: 'Add a 50 g slotted mass', build: () => ({ type: 'add-mass' }) });
      if (s.slots > 0) out.push({ id: 'remove', label: 'Remove a 50 g slotted mass', build: () => ({ type: 'remove-mass' }) });
      else out.push({ id: 'unhook', label: 'Lift the hanger off the spring', build: () => ({ type: 'unhook' }) });
    }
    return out;
  },
  status: (s) => ({ name: 'Spring', text: ` · load ${labelLoadG(s)} g · ${s.settled ? 'at rest' : 'bouncing'}` }),
  describe: (m) => `The pointer reads ${m.displayedValue.toFixed(3)} m on the metre rule${m.tags?.settled === false ? ' (the hanger was still moving)' : ''}.`,
  quick(s, readings) {
    const m = readings.find((x) => x.instrument === 'metre-rule'); if (!m) return null;
    const row = hookeRows(s).find((q) => q.m === null && q.r === null); if (!row) return null;
    const load = Number(m.tags?.loadG ?? 0);
    return { label: `Record ${load} g and ${m.displayedValue.toFixed(3)} m in row ${row.row}`, summary: `Load ${load} g · pointer ${m.displayedValue.toFixed(3)} m`, records: [{ key: `m-${row.row}`, value: load }, { key: `r-${row.row}`, value: m.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: HOOKE_ROWS,
  columns: [{ key: 'm', head: 'Load m (g)', unit: 'g', fieldLabel: (i) => `Load ${i}` }, { key: 'r', head: 'Pointer (m)', unit: 'm', fieldLabel: (i) => `Reading ${i}` }],
  calcs: [{ head: 'F = mg (N)', value: (s, i) => fmt(hookeRows(s)[i - 1].F, 3) }, { head: 'x (m)', value: (s, i) => fmt(hookeRows(s)[i - 1].x, 3) }],
  notebookNote: 'Record the load from the labels on the masses and the pointer reading from the metre rule. Row with load 0 g is the zero of extension. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((q) => ({ x: Number(q.x!.toFixed(4)), y: Number(q.F!.toFixed(4)), key: `row-${q.row}`, corrected: q.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'Force against extension', x: { label: 'Extension x', unit: 'm' }, y: { label: 'Force F', unit: 'N' }, series: [{ name: 'Your measurements', points: pts }], scatter: true,
      note: 'Each point is one of your rows; F = m·g and x = reading − no-load reading are calculated from your records.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(2)} N/m)` } } : {}) };
  },
  result: { label: 'k from your graph', unit: 'N/m' },
  check, rubric,
  steps: [
    { id: 'zero', title: 'Read the pointer with no load and record it as load 0 g', hints: ['Where does the extension start from?', 'With nothing on the spring, the pointer sits at the zero of extension.', 'Extension = reading − no-load reading, so you need this reading first.', 'Choose "Read the pointer on the metre rule", then record it with load 0 g.'], done: (s) => hookeRows(s).some((q) => q.m === 0 && q.r !== null) },
    { id: 'hang', title: 'Hang the mass hanger, let it settle, and read the pointer', hints: ['The hanger is a load too.', 'It bounces when you hang it.', 'A reading taken while it moves is unreliable.', 'Choose "Hang the 50 g mass hanger…", then "Steady the hanger…", then "Read the pointer…".'], done: (s) => s.measurements.some((m) => m.tags?.loadG === 50 && m.tags?.settled === true) },
    { id: 'record', title: 'Record the load and the reading', hints: ['Write down what you measured.', 'Use the mass labels for the load.', 'The notebook calculates F and x for you from your records.', 'Use the quick record button, or fill in the next row of the Notebook.'], done: (s) => points(s).length >= 2 },
    { id: 'repeat', title: 'Add masses one at a time: at least six loads, up to at least 300 g', hints: ['More points make a better line.', 'Add one 50 g mass at a time.', `Stay below about ${Math.floor((ELASTIC_LIMIT_N / G_LOCAL) * 1000 / 50) * 50} g so the spring stays elastic.`, 'Add a mass, let it settle, read, record. Repeat.'], done: (s) => { const p = points(s); return p.length >= 6 && Math.max(...p.map((q) => q.m!)) >= 300; } },
    { id: 'unload', title: 'Unload the spring and check it returns to its zero reading', hints: ['Is the spring still the same?', 'Take all the masses and the hanger off.', 'If it does not return to zero, it went past its elastic limit.', 'Remove the masses, lift the hanger off, wait, and read the pointer.'], done: (s) => { const i = s.measurements.findIndex((m) => Number(m.tags?.loadG) >= 300); return i >= 0 && s.measurements.slice(i).some((m) => m.tags?.loadG === 0 && m.tags?.settled === true); } },
  ],
  loadScene: () => import('../three/HookeScene').then((m) => m.HookeScene),
};

