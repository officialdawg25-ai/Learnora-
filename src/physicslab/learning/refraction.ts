// PL-10 refraction and Snell's law: experiment definition and analysis.

import { REFRACTION_ENGINE_VERSION, REFRACTION_ROWS, createRefractionLab, stepRefraction, type RAction, type RState } from '../engine/refraction';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

const sin = (d: number) => Math.sin((d * Math.PI) / 180);
export const refractionRows = (s: RState) => tableRows(s, REFRACTION_ROWS, ['i', 'r']).map((q) => ({ ...q, si: q.v.i !== null ? sin(q.v.i) : null, sr: q.v.r !== null ? sin(q.v.r) : null }));
const points = (s: RState) => refractionRows(s).filter((q) => q.complete && q.v.i! > 0);
export function nFromData(s: RState): number | null { return fitThroughOrigin(points(s).map((q) => ({ x: q.sr!, y: q.si! }))); }

function check(s: RState, v: number | null): PCheck {
  const n = nFromData(s);
  if (n === null) return { field: 'n', expected: null, learner: v, ok: null, working: 'Record at least two angles of incidence above 0° and their angles of refraction first.' };
  return { field: 'n', expected: n, learner: v, ok: within1(v, n), working: `From your ${points(s).length} pairs, the best-fit gradient of sin i against sin r through the origin is n = ${n.toFixed(3)}.` };
}

function rubric(s: RState, v: number | null): PRubric[] {
  const pts = points(s); const is = pts.map((q) => q.v.i!); const span = is.length ? Math.max(...is) - Math.min(...is) : 0;
  const centred = pts.filter((q) => matchesReading(s, 'angle of refraction', q.v.r, (m) => m.tags?.centred === true && m.tags?.i === q.v.i));
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least five angles of incidence, spanning at least 40°', marks: 2, awarded: pts.length >= 5 && span >= 40 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} pairs, i spanning ${span}°.` },
    { id: 'centre', description: 'Ray aimed at the centre of the flat face for every reading', marks: 1, awarded: pts.length > 0 && centred.length === pts.length ? 1 : 0, evidence: `${centred.length} of ${pts.length} recorded angles match readings with the ray centred at that angle of incidence.` },
    { id: 'n', description: 'n calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const REFRACTION: LinearExperiment<RState, RAction> = {
  id: 'PL-10', tag: 'Optics', title: 'Refraction: Snell’s law and refractive index',
  aim: 'Shine a ray into a semicircular glass block at different angles of incidence, measure the angles of refraction, and find the refractive index of the glass from a graph of sin i against sin r.',
  objectives: ['Aim the ray at the centre of the flat face of the block.', 'Set an angle of incidence and read the angle of refraction on the polar paper.', 'Repeat for at least five angles spanning at least 40°.', 'Plot sin i against sin r and find n from the gradient.'],
  background: [
    'Snell’s law: n₁ sin i = n₂ sin r. From air (n ≈ 1.00) into glass, sin i = n sin r.',
    'The ray bends towards the normal as it enters the glass.',
    'Aimed at the centre of the flat face, the ray travels along a radius inside the block, so it leaves the curved face without bending again.',
    'Going the other way, from glass to air, rays beyond the critical angle (sin c = 1/n) are totally internally reflected.',
  ],
  safety: ['The ray box lamp gets hot: hold it by its base.', 'Handle the glass block by its sides; report chipped edges.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: REFRACTION_ENGINE_VERSION, create: createRefractionLab, step: stepRefraction,
  actions(s) {
    const out: LAct<RAction>[] = [];
    if (s.setDeg !== null) out.push({ id: 'read', label: 'Read the angle of refraction on the polar paper', build: () => ({ type: 'read' }), primary: true });
    out.push({ id: 'angle', label: 'Set the angle of incidence', amount: { label: 'Angle of incidence', unit: '°', min: 0, max: 80, step: 1, initial: s.setDeg ?? 20 }, build: (v) => ({ type: 'set-angle', deg: v }), primary: s.setDeg === null });
    out.push(s.centred ? { id: 'off', label: 'Move the ray 3 mm off the centre of the flat face', build: () => ({ type: 'aim', centred: false }) } : { id: 'on', label: 'Aim the ray at the centre of the flat face', build: () => ({ type: 'aim', centred: true }) });
    return out;
  },
  status: (s) => ({ name: 'Ray box and glass block', text: ` · i ${s.setDeg === null ? 'not set' : `${s.setDeg}°`} · ray ${s.centred ? 'centred' : 'off centre'}` }),
  describe: (m) => `The ray leaves the block at ${m.displayedValue.toFixed(1)}° from the normal.`,
  quick(s, readings) {
    const r = readings.find((m) => m.quantity === 'angle of refraction'); if (!r || s.setDeg === null) return null; const row = firstEmptyRow(refractionRows(s)); if (!row) return null;
    return { label: `Record i = ${s.setDeg}° and r = ${r.displayedValue.toFixed(1)}° in row ${row.row}`, summary: `i ${s.setDeg}° · r ${r.displayedValue.toFixed(1)}°`, records: [{ key: `i-${row.row}`, value: s.setDeg }, { key: `r-${row.row}`, value: r.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: REFRACTION_ROWS,
  columns: [{ key: 'i', head: 'i (°)', unit: '°', fieldLabel: (k) => `Angle of incidence ${k}` }, { key: 'r', head: 'r (°)', unit: '°', fieldLabel: (k) => `Angle of refraction ${k}` }],
  calcs: [{ head: 'sin i', value: (s, k) => fmt(refractionRows(s)[k - 1].si, 3) }, { head: 'sin r', value: (s, k) => fmt(refractionRows(s)[k - 1].sr, 3) }, { head: 'sin i ÷ sin r', value: (s, k) => { const q = refractionRows(s)[k - 1]; return q.complete && q.sr ? fmt(q.si! / q.sr, 3) : '–'; } }],
  notebookNote: 'Record the angle of incidence you set and the angle of refraction you read. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((q) => ({ x: Number(q.sr!.toFixed(4)), y: Number(q.si!.toFixed(4)), key: `row-${q.row}`, corrected: q.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'sin i against sin r', x: { label: 'sin r', unit: '' }, y: { label: 'sin i', unit: '' }, series: [{ name: 'Your measurements', points: pts }], scatter: true, note: 'Each point is one of your pairs; the sines are calculated from your recorded angles.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)})` } } : {}) };
  },
  result: { label: 'n from your graph', unit: 'no unit' }, check, rubric,
  steps: [
    { id: 'aim', title: 'Set an angle of incidence with the ray at the centre', hints: ['Where must the ray meet the block?', 'At the centre of the flat face.', 'Then it leaves the curved side without bending.', 'Choose “Set the angle of incidence…”, for example 20°.'], done: (s) => s.setDeg !== null && s.centred },
    { id: 'first', title: 'Read the angle of refraction and record it', hints: ['Read where the ray leaves the block.', 'Measure from the normal.', 'The protractor reads to 0.5°.', 'Choose “Read the angle of refraction…”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat for at least five angles across at least 40°', hints: ['Change the angle of incidence.', 'Try 10° steps.', 'Go from 10° to at least 50°.', 'Set the angle, read, record. Repeat.'], done: (s) => { const i = points(s).map((q) => q.v.i!); return i.length >= 5 && Math.max(...i) - Math.min(...i) >= 40; } },
  ],
  loadScene: () => import('../three/BenchScenes').then((m) => m.RefractionScene),
};
