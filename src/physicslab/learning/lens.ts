// PL-04 focal length of a converging lens: the experiment definition and its analysis. Every graph
// point and calculated value comes from the learner's own notebook records.

import { latestOf, type LMeasurement } from '../engine/common';
import { BENCH_CM, LENS_ENGINE_VERSION, LENS_ROWS, createLensLab, stepLens, type LAction, type LensState } from '../engine/lens';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';

export interface LensRow { row: number; u: number | null; v: number | null; sum: number | null; product: number | null; f: number | null; corrected: boolean }

export function lensRows(s: LensState): LensRow[] {
  const rec = latestOf(s);
  return Array.from({ length: LENS_ROWS }, (_, i) => {
    const u = rec.get(`u-${i + 1}`), v = rec.get(`v-${i + 1}`);
    const both = u && v && u.value > 0 && v.value > 0;
    return { row: i + 1, u: u?.value ?? null, v: v?.value ?? null, sum: both ? u.value + v.value : null, product: both ? u.value * v.value : null, f: both ? (u.value * v.value) / (u.value + v.value) : null, corrected: !!(u?.corrected || v?.corrected) };
  });
}
const points = (s: LensState) => lensRows(s).filter((q) => q.sum !== null);
export function fFromData(s: LensState): number | null { return fitThroughOrigin(points(s).map((q) => ({ x: q.sum!, y: q.product! }))); }

function check(s: LensState, value: number | null): PCheck {
  const f = fFromData(s);
  if (f === null) return { field: 'f', expected: null, learner: value, ok: null, working: 'Record at least two u and v pairs first.' };
  return { field: 'f', expected: f, learner: value, ok: value === null ? null : Math.abs(value - f) / f <= 0.01,
    working: `From your ${points(s).length} pairs, the best-fit gradient of uv against (u + v) through the origin is f = ${f.toFixed(2)} cm, since 1/f = 1/u + 1/v means uv = f(u + v).` };
}

function rubric(s: LensState, value: number | null): PRubric[] {
  const pts = points(s); const us = pts.map((q) => q.u!);
  const sharp = s.measurements.filter((m) => m.tags?.sharp === true);
  const matched = pts.filter((q) => sharp.some((m) => m.quantity === 'object distance u' && m.displayedValue === q.u) && sharp.some((m) => m.quantity === 'image distance v' && m.displayedValue === q.v));
  const span = us.length ? Math.max(...us) - Math.min(...us) : 0;
  const both = pts.some((q) => q.v! > q.u!) && pts.some((q) => q.v! < q.u!);
  const c = check(s, value);
  return [
    { id: 'range', description: 'At least five object distances, spanning at least 15 cm', marks: 2, awarded: pts.length >= 5 && span >= 15 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} pairs, u spanning ${span.toFixed(1)} cm.` },
    { id: 'sharp', description: 'Each pair read with the image focused sharply on the screen', marks: 1, awarded: pts.length > 0 && matched.length === pts.length ? 1 : 0, evidence: `${matched.length} of ${pts.length} recorded pairs match readings taken with a sharp image.` },
    { id: 'both', description: 'Both magnified and diminished images investigated', marks: 1, awarded: both ? 1 : 0, evidence: both ? 'Your pairs include v > u (magnified) and v < u (diminished).' : 'Your pairs do not yet include both v > u and v < u.' },
    { id: 'f', description: 'f calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

const fmt = (v: number | null, dp: number) => (v === null ? '–' : v.toFixed(dp));
const about = (cm: number | null) => (cm === null ? 'not placed' : `about ${cm.toFixed(1)} cm`);

export const LENS: LinearExperiment<LensState, LAction> = {
  id: 'PL-04', tag: 'Optics', title: 'Focal length of a converging lens',
  aim: 'Form sharp images of an illuminated object on a screen, measure the object and image distances, and find the focal length of the lens from a graph of uv against (u + v).',
  objectives: ['Place the lens and move the screen until the image is sharp.', 'Read the object distance u and the image distance v on the bench rule.', 'Repeat for at least five lens positions, spanning at least 15 cm, including magnified and diminished images.', 'Plot uv against (u + v) and find f from the gradient.'],
  background: [
    'The lens formula, with real distances positive: 1/f = 1/u + 1/v.',
    'Multiplying by uvf gives uv = f(u + v): a straight line through the origin with gradient f.',
    'A real image forms on a screen only when the object is further from the lens than its focal length.',
    'The image is sharp over a small range of screen positions (the depth of focus): move the screen both ways to find the middle of that range.',
    'This lens is unmarked: find its focal length from your measurements.',
  ],
  safety: ['The lamp housing gets hot: hold the object box by its base.', 'Do not look directly into the lamp.', 'Handle the lens by its edge and keep it in its holder.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: LENS_ENGINE_VERSION,
  create: createLensLab, step: stepLens,
  actions(s) {
    const out: LAct<LAction>[] = [];
    if (s.screenCm !== null) out.push({ id: 'read', label: 'Read u and v on the bench rule', build: () => ({ type: 'read' }), primary: true });
    out.push({ id: 'lens', label: 'Place the lens on the bench', amount: { label: 'Lens position on the bench', unit: 'cm', min: 5, max: 90, step: 0.5, initial: s.lensCm !== null ? Math.round(s.lensCm) : 30 }, build: (v) => ({ type: 'place-lens', cm: v }) });
    if (s.lensCm !== null) {
      out.push({ id: 'screen', label: 'Place the screen on the bench', amount: { label: 'Screen position on the bench', unit: 'cm', min: 6, max: BENCH_CM, step: 0.5, initial: s.screenCm !== null ? Math.round(s.screenCm) : Math.min(BENCH_CM, Math.round(s.lensCm) + 20) }, build: (v) => ({ type: 'place-screen', cm: v }) });
      if (s.screenCm !== null) for (const [d, label] of [[1, 'Move the screen 1 cm further from the lens'], [-1, 'Move the screen 1 cm closer to the lens'], [0.2, 'Move the screen 2 mm further from the lens'], [-0.2, 'Move the screen 2 mm closer to the lens']] as const)
        out.push({ id: `nudge${d}`, label, build: () => ({ type: 'nudge-screen', deltaCm: d }) });
    }
    return out;
  },
  status: (s) => ({ name: 'Optical bench', text: ` · object at 0 cm · lens ${about(s.lensCm)} · screen ${about(s.screenCm)}` }),
  describe: (m: LMeasurement) => `The bench rule gives ${m.quantity === 'object distance u' ? 'u' : 'v'} = ${m.displayedValue.toFixed(1)} cm.`,
  quick(s, readings) {
    const u = readings.find((m) => m.quantity === 'object distance u'), v = readings.find((m) => m.quantity === 'image distance v');
    if (!u || !v) return null;
    const row = lensRows(s).find((q) => q.u === null && q.v === null); if (!row) return null;
    return { label: `Record u = ${u.displayedValue.toFixed(1)} cm and v = ${v.displayedValue.toFixed(1)} cm in row ${row.row}`, summary: `u ${u.displayedValue.toFixed(1)} cm · v ${v.displayedValue.toFixed(1)} cm`,
      records: [{ key: `u-${row.row}`, value: u.displayedValue }, { key: `v-${row.row}`, value: v.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: LENS_ROWS,
  columns: [{ key: 'u', head: 'u (cm)', unit: 'cm', fieldLabel: (i) => `Object distance ${i}` }, { key: 'v', head: 'v (cm)', unit: 'cm', fieldLabel: (i) => `Image distance ${i}` }],
  calcs: [{ head: 'u + v (cm)', value: (s, i) => fmt(lensRows(s)[i - 1].sum, 1) }, { head: 'uv (cm²)', value: (s, i) => fmt(lensRows(s)[i - 1].product, 0) }, { head: 'uv ÷ (u + v) (cm)', value: (s, i) => fmt(lensRows(s)[i - 1].f, 2) }],
  notebookNote: 'Record u and v in centimetres, read with the image sharp. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((q) => ({ x: Number(q.sum!.toFixed(2)), y: Number(q.product!.toFixed(2)), key: `row-${q.row}`, corrected: q.corrected }));
    const f = fitThroughOrigin(pts);
    return { title: 'uv against (u + v)', x: { label: 'u + v', unit: 'cm' }, y: { label: 'uv', unit: 'cm²' }, series: [{ name: 'Your measurements', points: pts }], scatter: true,
      note: 'Each point is one of your pairs; u + v and uv are calculated from your records.',
      ...(f && pts.length >= 2 ? { fit: { slope: f, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${f.toFixed(2)} cm)` } } : {}) };
  },
  result: { label: 'f from your graph', unit: 'cm' },
  check, rubric,
  steps: [
    { id: 'lens', title: 'Place the lens well away from the object', hints: ['Where should the lens go first?', 'Start with the lens about 40 cm from the object.', 'A real image needs the object beyond the focal length.', 'Choose "Place the lens on the bench…" and enter 40 cm.'], done: (s) => s.lensCm !== null },
    { id: 'focus', title: 'Place the screen and move it until the image is sharp', hints: ['Look at the screen.', 'Move the screen in 1 cm steps, then 2 mm steps.', 'Find where the image is sharpest: move past it both ways.', 'Choose "Place the screen…", then the "Move the screen…" actions until it says the image is sharp.'], done: (s) => s.measurements.some((m) => m.tags?.sharp === true) },
    { id: 'record', title: 'Read u and v and record them', hints: ['Write down what you measured.', 'u is from the object to the lens; v from the lens to the screen.', 'Read with the image sharp.', 'Choose "Read u and v…", then use the quick record button.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat for at least five lens positions across at least 15 cm', hints: ['More points make a better line.', 'Move the lens, then refocus the screen each time.', 'Try lens positions such as 20, 25, 30, 40 and 50 cm.', 'Place the lens, refocus, read and record. Repeat.'], done: (s) => { const p = points(s); return p.length >= 5 && Math.max(...p.map((q) => q.u!)) - Math.min(...p.map((q) => q.u!)) >= 15; } },
    { id: 'both', title: 'Include both a magnified and a diminished image', hints: ['Does the image size change?', 'Close to the lens the object gives a large image; far away, a small one.', 'Magnified when v > u, diminished when v < u.', 'Make sure some pairs have v > u and some v < u.'], done: (s) => { const p = points(s); return p.some((q) => q.v! > q.u!) && p.some((q) => q.v! < q.u!); } },
  ],
  loadScene: () => import('../three/LensScene').then((m) => m.LensScene),
};
