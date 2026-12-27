// PL-07 conservation of momentum: experiment definition and analysis.

import { CARD_M, MAX_ADDONS, MOMENTUM_ENGINE_VERSION, MOMENTUM_ROWS, createMomentumLab, stepMomentum, type MAction, type MState } from '../engine/momentum';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

export function momentumRows(s: MState) {
  return tableRows(s, MOMENTUM_ROWS, ['mA', 'mB', 't1', 't2']).map((r) => {
    const { mA, mB, t1, t2 } = r.v;
    const u = t1 ? CARD_M / (t1 / 1000) : null, w = t2 ? CARD_M / (t2 / 1000) : null;
    const p1 = mA !== null && u !== null ? (mA / 1000) * u : null, p2 = mA !== null && mB !== null && w !== null ? ((mA + mB) / 1000) * w : null;
    const k1 = mA !== null && u !== null ? 0.5 * (mA / 1000) * u * u : null, k2 = mA !== null && mB !== null && w !== null ? 0.5 * ((mA + mB) / 1000) * w * w : null;
    return { ...r, u, w, p1, p2, k1, k2 };
  });
}
const points = (s: MState) => momentumRows(s).filter((r) => r.complete);
export function ratioFromData(s: MState): number | null { return fitThroughOrigin(points(s).map((r) => ({ x: r.p1!, y: r.p2! }))); }

function check(s: MState, v: number | null): PCheck {
  const k = ratioFromData(s);
  if (k === null) return { field: 'ratio', expected: null, learner: v, ok: null, working: 'Record at least two complete collisions first.' };
  return { field: 'ratio', expected: k, learner: v, ok: within1(v, k), working: `From your ${points(s).length} collisions, the best-fit gradient of momentum after against momentum before, through the origin, is ${k.toFixed(3)}. Momentum is conserved if it is 1 within your uncertainty.` };
}

function rubric(s: MState, v: number | null): PRubric[] {
  const pts = points(s);
  const air = pts.filter((r) => matchesReading(s, 'gate 1 time', r.v.t1, (m) => m.tags?.air === true) && matchesReading(s, 'gate 2 time', r.v.t2, (m) => m.tags?.air === true));
  const combos = new Set(pts.map((r) => `${r.v.mA}/${r.v.mB}`));
  const weighed = pts.filter((r) => matchesReading(s, 'mass of glider A', r.v.mA) && matchesReading(s, 'mass of glider B', r.v.mB));
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least five collisions, with at least three different pairs of masses', marks: 2, awarded: pts.length >= 5 && combos.size >= 3 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} collisions, ${combos.size} different mass pairs.` },
    { id: 'air', description: 'Every timing taken with the air supply on', marks: 1, awarded: pts.length > 0 && air.length === pts.length ? 1 : 0, evidence: `${air.length} of ${pts.length} recorded collisions match timings taken with the air on.` },
    { id: 'weighed', description: 'Glider masses taken from the balance', marks: 1, awarded: pts.length > 0 && weighed.length === pts.length ? 1 : 0, evidence: `${weighed.length} of ${pts.length} recorded mass pairs match balance readings.` },
    { id: 'ratio', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const MOMENTUM: LinearExperiment<MState, MAction> = {
  id: 'PL-07', tag: 'Mechanics', title: 'Conservation of momentum in a collision',
  aim: 'Collide a moving glider with one at rest on an air track, measure the velocities before and after with light gates, and test whether momentum is conserved; compare the kinetic energy before and after.',
  objectives: ['Switch on the air supply.', 'Weigh both gliders with the masses they carry.', 'Launch glider A at glider B (at rest); read both gate times.', 'Repeat for at least five collisions with at least three different pairs of masses.', 'Plot momentum after against momentum before.'],
  background: [
    'Momentum p = mv. In a collision with no resultant external force, the total momentum before equals the total momentum after.',
    'Here B starts at rest and they stick together: mA·u = (mA + mB)·v.',
    'Each velocity is the card length (10.0 cm) divided by the gate time.',
    'Kinetic energy ½mv² is not conserved when objects stick together: some is transferred to sound and heat.',
  ],
  safety: ['Keep fingers clear of the gliders and the end stops.', 'Do not block the air holes; switch the blower off when you finish.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: MOMENTUM_ENGINE_VERSION, create: createMomentumLab, step: stepMomentum,
  actions(s) {
    const out: LAct<MAction>[] = [
      { id: 'launch', label: 'Launch glider A at glider B', amount: { label: 'Launch strength', unit: '', min: 1, max: 5, step: 1, initial: 3 }, build: (v) => ({ type: 'launch', strength: v }), primary: s.air },
      s.air ? { id: 'air-off', label: 'Switch the air supply off', build: () => ({ type: 'air', on: false }) } : { id: 'air-on', label: 'Switch the air supply on', build: () => ({ type: 'air', on: true }), primary: true },
      { id: 'weigh-A', label: 'Weigh glider A', build: () => ({ type: 'weigh', glider: 'A' }) },
      { id: 'weigh-B', label: 'Weigh glider B', build: () => ({ type: 'weigh', glider: 'B' }) },
    ];
    for (const g of ['A', 'B'] as const) {
      if (s.addons[g] < MAX_ADDONS) out.push({ id: `add-${g}`, label: `Add a 50 g mass to glider ${g}`, build: () => ({ type: 'add', glider: g }) });
      if (s.addons[g] > 0) out.push({ id: `rem-${g}`, label: `Remove a 50 g mass from glider ${g}`, build: () => ({ type: 'remove', glider: g }) });
    }
    return out;
  },
  status: (s) => ({ name: 'Air track', text: ` · air ${s.air ? 'on' : 'off'} · A +${s.addons.A * 50} g · B +${s.addons.B * 50} g` }),
  describe: (m) => (m.instrument === 'balance' ? `The balance reads ${m.displayedValue.toFixed(1)} g for ${m.quantity.replace('mass of ', '')}.` : `The timer shows ${m.displayedValue.toFixed(1)} ms at ${m.quantity.replace(' time', '')}.`),
  quick(s, readings) {
    const t1 = readings.find((m) => m.quantity === 'gate 1 time'), t2 = readings.find((m) => m.quantity === 'gate 2 time'); if (!t1 || !t2) return null;
    const lastOf = (q: string, add: number) => s.measurements.filter((m) => m.quantity === q && m.tags?.addons === add).slice(-1)[0];
    const a = lastOf('mass of glider A', s.addons.A), b = lastOf('mass of glider B', s.addons.B); if (!a || !b) return null;
    const row = firstEmptyRow(momentumRows(s)); if (!row) return null;
    return { label: `Record this collision in row ${row.row}`, summary: `mA ${a.displayedValue.toFixed(1)} g · mB ${b.displayedValue.toFixed(1)} g · gate 1 ${t1.displayedValue.toFixed(1)} ms · gate 2 ${t2.displayedValue.toFixed(1)} ms`,
      records: [{ key: `mA-${row.row}`, value: a.displayedValue }, { key: `mB-${row.row}`, value: b.displayedValue }, { key: `t1-${row.row}`, value: t1.displayedValue }, { key: `t2-${row.row}`, value: t2.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: MOMENTUM_ROWS,
  columns: [{ key: 'mA', head: 'mA (g)', unit: 'g', fieldLabel: (i) => `Mass of A ${i}` }, { key: 'mB', head: 'mB (g)', unit: 'g', fieldLabel: (i) => `Mass of B ${i}` },
    { key: 't1', head: 'gate 1 (ms)', unit: 'ms', fieldLabel: (i) => `Gate 1 time ${i}` }, { key: 't2', head: 'gate 2 (ms)', unit: 'ms', fieldLabel: (i) => `Gate 2 time ${i}` }],
  calcs: [{ head: 'p before (kg·m/s)', value: (s, i) => fmt(momentumRows(s)[i - 1].p1, 4) }, { head: 'p after (kg·m/s)', value: (s, i) => fmt(momentumRows(s)[i - 1].p2, 4) },
    { head: 'KE before (mJ)', value: (s, i) => { const k = momentumRows(s)[i - 1].k1; return k === null ? '–' : fmt(k * 1000, 2); } }, { head: 'KE after (mJ)', value: (s, i) => { const k = momentumRows(s)[i - 1].k2; return k === null ? '–' : fmt(k * 1000, 2); } }],
  notebookNote: 'Record both masses from the balance and both gate times. Velocities are the 10.0 cm card divided by each time. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: Number(r.p1!.toFixed(5)), y: Number(r.p2!.toFixed(5)), key: `row-${r.row}`, corrected: r.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'Momentum after against momentum before', x: { label: 'p before', unit: 'kg·m/s' }, y: { label: 'p after', unit: 'kg·m/s' }, series: [{ name: 'Your collisions', points: pts }], scatter: true, note: 'Each point is one of your collisions, calculated from your recorded masses and times.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)})` } } : {}) };
  },
  result: { label: 'Gradient of p after against p before', unit: 'no unit' }, check, rubric,
  steps: [
    { id: 'air', title: 'Switch on the air supply', hints: ['The gliders must move without friction.', 'The blower makes a film of air.', 'Turn the air on before launching.', 'Choose “Switch the air supply on”.'], done: (s) => s.air || s.log.some((e) => e.ok && e.action.type === 'air' && e.action.on) },
    { id: 'weigh', title: 'Weigh both gliders', hints: ['You need both masses.', 'Weigh them with the masses they carry.', 'Weigh again after changing masses.', 'Choose “Weigh glider A” and “Weigh glider B”.'], done: (s) => s.measurements.some((m) => m.quantity === 'mass of glider A') && s.measurements.some((m) => m.quantity === 'mass of glider B') },
    { id: 'first', title: 'Launch A at B and record the collision', hints: ['Time both gates.', 'Launch with any strength.', 'The timer gives both gate times.', 'Choose “Launch glider A…”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat: five collisions, three different mass pairs', hints: ['Change the masses.', 'Add 50 g masses to A or B, then weigh again.', 'Vary the launch strength too.', 'Change masses, weigh both, launch, record. Repeat.'], done: (s) => points(s).length >= 5 && new Set(points(s).map((r) => `${r.v.mA}/${r.v.mB}`)).size >= 3 },
  ],
  loadScene: () => import('../three/MechanicsScenes').then((m) => m.MomentumScene),
};
