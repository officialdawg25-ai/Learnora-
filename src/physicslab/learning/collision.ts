// PL-16 collisions between two moving gliders: experiment definition and analysis.

import { num, type Motion } from '../engine/motion';
import { COLLISION_ENGINE_VERSION, COLLISION_ROWS, C_MAX, PADS, createCollisionLab, stepCollision, type CAction, type CRun, type CState, type Pads } from '../engine/collision';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, facts, graphOf, hints, point, rec, throughOrigin, trace } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows } from './table';

export function collisionRows(s: CState) {
  return tableRows(s, COLLISION_ROWS, ['mA', 'mB', 'uA', 'uB', 'vA', 'vB']).map((r) => { const { mA, mB, uA, uB, vA, vB } = r.v, ok = r.complete, a = (mA ?? 0) / 1000, b = (mB ?? 0) / 1000;
    return { ...r, p1: ok ? a * uA! + b * uB! : null, p2: ok ? a * vA! + b * vB! : null, k1: ok ? 500 * (a * uA! ** 2 + b * uB! ** 2) : null, k2: ok ? 500 * (a * vA! ** 2 + b * vB! ** 2) : null }; });
}
const pts = (s: CState) => collisionRows(s).filter((r) => r.complete), fit = (s: CState) => throughOrigin(pts(s).map((r) => ({ x: r.p1!, y: r.p2! })));
export const momentumGradient = (s: CState) => fit(s)?.slope ?? null;
const check = (s: CState, v: number | null) => checkValue('gradient', v, momentumGradient(s), 'Record at least two complete collisions first.', (k) => `From your ${pts(s).length} collisions, the best-fit gradient of total momentum after against total momentum before is ${k.toFixed(3)}. Momentum is conserved if it is 1 within your uncertainty.`);
function rubric(s: CState, v: number | null): PRubric[] {
  const p = pts(s), tag = (r: (typeof p)[number]) => s.measurements.find((m) => m.quantity === 'velocity of A after' && m.displayedValue === r.v.vA)?.tags, tags = p.map(tag), weighed = p.filter((r) => matchesReading(s, 'mass of glider A', r.v.mA) && matchesReading(s, 'mass of glider B', r.v.mB)), c = check(s, v), pads = new Set(tags.map((t) => t?.pads).filter(Boolean)), moving = tags.filter((t) => t?.moving === true).length, told = tags.filter((t) => t?.predicted === true).length;
  return [
    { id: 'range', description: 'At least five collisions, with two or more kinds of pad and at least one with B moving', marks: 2, awarded: p.length >= 5 && pads.size >= 2 && moving >= 1 ? 2 : p.length >= 3 ? 1 : 0, evidence: `${p.length} collisions, ${pads.size} kinds of pad, ${moving} with B moving.` },
    { id: 'predict', description: 'A prediction written before at least two of them', marks: 1, awarded: told >= 2 ? 1 : 0, evidence: `${told} recorded collisions had a prediction. Whether it was right does not affect your marks.` },
    { id: 'weighed', description: 'Glider masses taken from the balance', marks: 1, awarded: p.length > 0 && weighed.length === p.length ? 1 : 0, evidence: `${weighed.length} of ${p.length} mass pairs match balance readings.` },
    { id: 'gradient', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
/** Half the distance between glider centres when their pads touch (m). */
export const TOUCH = 0.0745;
export function runAt(r: CRun, t: number, before: number) { const q = t - before, after = q >= 0; return { after, xA: -TOUCH + (after ? r.vA : r.uA) * q, xB: TOUCH + (after ? r.vB : r.uB) * q, vA: after ? r.vA : r.uA, vB: after ? r.vB : r.uB }; }
export function collisionTimes(r: CRun) { const room = 0.5; const before = Math.min(3, (room - TOUCH) / Math.max(0.05, r.uA, Math.abs(r.uB))), v = Math.max(0.05, Math.abs(r.vA), Math.abs(r.vB)); return { before, after: Math.min(3, (room - TOUCH) / v) }; }
function motion(s: CState): Motion | null {
  if (!s.run) return null; const r = s.run, { before, after } = collisionTimes(r), P = r.mA * r.uA + r.mB * r.uB, K = (a: number, b: number) => 500 * (r.mA * a * a + r.mB * b * b);
  return { id: r.id, duration: before + after, ground: 0, world: { x0: -0.7, x1: 0.7, y0: -0.12, y1: 0.36 },
    at(t) { const q = runAt(r, t, before), pA = r.mA * q.vA, pB = r.mB * q.vB;
      return { bodies: [{ id: 'A', label: 'A', x: q.xA, y: 0.035, shape: 'box', arrows: [{ kind: 'p', label: 'p of A', x: pA, y: 0, unit: 'kg·m/s' }] }, { id: 'B', label: 'B', x: q.xB, y: 0.035, shape: 'box', arrows: [{ kind: 'p', label: 'p of B', x: pB, y: 0, unit: 'kg·m/s' }] }],
        facts: facts(['v of A', q.vA, 'm/s', 3], ['v of B', q.vB, 'm/s', 3], ['p of A', pA, 'kg·m/s', 4], ['p of B', pB, 'kg·m/s', 4], ['Total p', pA + pB, 'kg·m/s', 4], ['Total Eₖ', K(q.vA, q.vB), 'mJ', 2]),
        note: !q.after ? `Before they meet, the total momentum is ${num(P, 4)} kg·m/s.` : `During the collision each glider pushed the other equally hard, so one gained the momentum the other lost. The total is ${num(pA + pB, 4)} kg·m/s. ${K(q.vA, q.vB) / K(r.uA, r.uB) > 0.9 ? 'Almost all the kinetic energy is still there: nearly elastic.' : `Only ${num((100 * K(q.vA, q.vB)) / K(r.uA, r.uB), 0)} % of the kinetic energy is left; the rest became heat and sound: inelastic.`}` }; },
    traces: [trace('v of A', 'm/s', (t) => runAt(r, t, before).vA), trace('v of B', 'm/s', (t) => runAt(r, t, before).vB)], stops: [{ t: 0, label: 'Start' }, { t: before, label: 'They meet' }, { t: before + after, label: 'End' }] };
}
export const COLLISION: LinearExperiment<CState, CAction> = {
  id: 'PL-16', tag: 'Mechanics', title: 'Collisions: elastic and inelastic',
  aim: 'Collide two moving gliders with bouncy, rubbery and sticky pads. Predict what will happen, then test whether momentum and kinetic energy are conserved.',
  objectives: ['Weigh both gliders with the masses they carry.', 'Write a prediction, then launch.', 'Record all four velocities, with their signs.', 'Compare elastic and inelastic collisions, with B at rest and moving.', 'Plot total momentum after against total momentum before.'],
  background: [
    'Momentum p = mv is a vector: right is positive, left is negative.',
    'In an isolated system (no net external force) the total momentum before a collision equals the total momentum after it.',
    'Elastic: the total kinetic energy is also conserved. Inelastic: some kinetic energy becomes heat, sound and changes of shape. The total energy is always conserved.',
    'Further: vB − vA = e·(uA − uB). The coefficient of restitution e is 1 for a perfectly elastic collision and 0 when the objects stay together.',
  ],
  safety: ['Keep fingers clear of the gliders and the end stops.', 'Switch the blower off when you finish.'],
  curriculumNote: NOT_MAPPED, engineVersion: COLLISION_ENGINE_VERSION, create: createCollisionLab, step: stepCollision,
  predict: { lead: 'What will their velocities be afterwards? Right is positive.', fields: [{ key: 'vA', label: 'Glider A', unit: 'm/s' }, { key: 'vB', label: 'Glider B', unit: 'm/s' }], current: (s) => s.predicted && { ...s.predicted }, build: (v) => ({ type: 'predict', vA: v.vA, vB: v.vB }) },
  actions(s) {
    const out: LAct<CAction>[] = [
      { id: 'launch', label: 'Launch glider A', amount: { label: 'Launch strength (each step is about 0.12 m/s)', unit: '', min: 1, max: 5, step: 1, initial: 3 }, build: (v) => ({ type: 'launch', step: v }), primary: true },
      { id: 'speed-b', label: 'Choose how glider B moves', amount: { label: '0 at rest; −1 to −5 towards A; 1 to 3 away from A', unit: '', min: -5, max: 3, step: 1, initial: s.stepB }, build: (v) => ({ type: 'speed-b', step: v }) },
      { id: 'weigh-A', label: 'Weigh glider A', build: () => ({ type: 'weigh', on: 'A' }) }, { id: 'weigh-B', label: 'Weigh glider B', build: () => ({ type: 'weigh', on: 'B' }) },
    ];
    for (const p of ['spring', 'rubber', 'velcro'] as Pads[]) if (p !== s.pads) out.push({ id: `pads-${p}`, label: `Fit ${PADS[p]}`, build: () => ({ type: 'pads', pads: p }) });
    for (const k of ['A', 'B'] as const) { if (s.adds[k] < C_MAX) out.push({ id: `add-${k}`, label: `Add a 50 g mass to glider ${k}`, build: () => ({ type: 'add', on: k }) }); if (s.adds[k]) out.push({ id: `rem-${k}`, label: `Remove a 50 g mass from glider ${k}`, build: () => ({ type: 'remove', on: k }) }); }
    return out;
  },
  status: (s) => ({ name: 'Air track', text: ` · ${PADS[s.pads]} · A +${s.adds.A * 50} g · B +${s.adds.B * 50} g · B ${s.stepB === 0 ? 'at rest' : s.stepB < 0 ? 'towards A' : 'away from A'}` }),
  describe: (m) => (m.instrument === 'balance' ? `The balance reads ${m.displayedValue.toFixed(1)} g for ${m.quantity.replace('mass of ', '')}.` : `${m.quantity[0].toUpperCase()}${m.quantity.slice(1)}: ${num(m.displayedValue, 3)} m/s.`),
  quick(s, r) {
    const q = (n: string) => r.find((m) => m.quantity === n)?.displayedValue, uA = q('velocity of A before'), uB = q('velocity of B before'), vA = q('velocity of A after'), vB = q('velocity of B after'), w = (k: 'A' | 'B') => s.measurements.filter((m) => m.quantity === `mass of glider ${k}` && m.tags?.adds === s.adds[k]).slice(-1)[0]?.displayedValue, mA = w('A'), mB = w('B'), row = firstEmptyRow(collisionRows(s));
    if (uA === undefined || uB === undefined || vA === undefined || vB === undefined || mA === undefined || mB === undefined || !row) return null;
    return { label: `Record this collision in row ${row.row}`, summary: `mA ${mA.toFixed(1)} g · mB ${mB.toFixed(1)} g · before ${num(uA, 3)} and ${num(uB, 3)} m/s · after ${num(vA, 3)} and ${num(vB, 3)} m/s`, records: Object.entries({ mA, mB, uA, uB, vA, vB }).map(([k, value]) => ({ key: `${k}-${row.row}`, value })) };
  },
  recordAction: rec, rows: COLLISION_ROWS,
  columns: [col('mA', 'mA', 'g', 'Mass of A'), col('mB', 'mB', 'g', 'Mass of B'), col('uA', 'uA', 'm/s', 'Velocity of A before'), col('uB', 'uB', 'm/s', 'Velocity of B before'), col('vA', 'vA', 'm/s', 'Velocity of A after'), col('vB', 'vB', 'm/s', 'Velocity of B after')],
  calcs: [{ head: 'p before (kg·m/s)', value: (s, i) => fmt(collisionRows(s)[i - 1].p1, 4) }, { head: 'p after (kg·m/s)', value: (s, i) => fmt(collisionRows(s)[i - 1].p2, 4) }, { head: 'Eₖ before (mJ)', value: (s, i) => fmt(collisionRows(s)[i - 1].k1, 2) }, { head: 'Eₖ after (mJ)', value: (s, i) => fmt(collisionRows(s)[i - 1].k2, 2) }],
  notebookNote: 'Weigh both gliders again whenever you change their masses. Keep the signs: left is negative. Raw readings are permanent; a correction keeps both values.',
  graph: (s) => graphOf({ title: 'Total momentum after against before', x: ['Total p before', 'kg·m/s'], y: ['Total p after', 'kg·m/s'], series: [{ name: 'Your collisions', points: pts(s).map((r) => point(r, r.p1!, r.p2!)) }], fit: fit(s), fitLabel: (f) => `Best-fit line through the origin, calculated from your points (gradient ${f.slope.toFixed(3)})`, note: 'Each point is one collision, calculated from your recorded masses and velocities.' }),
  result: { label: 'Gradient of p after against p before', unit: 'no unit' }, check, rubric, motion,
  steps: [
    { id: 'weigh', title: 'Weigh both gliders', hints: hints('Momentum needs mass.', 'Use the balance for each glider.', 'Weigh again after changing masses.', 'Choose “Weigh glider A” and “Weigh glider B”.'), done: (s) => ['A', 'B'].every((k) => s.measurements.some((m) => m.quantity === `mass of glider ${k}`)) },
    { id: 'predict', title: 'Predict, launch and record', hints: hints('What do you expect?', 'Think about two equal gliders, B at rest.', 'Write both velocities, then test your idea.', 'Fill in the prediction, choose “Launch glider A…”, then record.'), done: (s) => s.measurements.some((m) => m.tags?.predicted === true) && pts(s).length >= 1 },
    { id: 'pads', title: 'Change the pads and compare the kinetic energy', hints: hints('Is anything lost?', 'Fit Velcro or rubber pads.', 'Compare Eₖ before and after in the notebook.', 'Fit Velcro pads, launch and record.'), done: (s) => new Set(s.measurements.map((m) => m.tags?.pads).filter(Boolean)).size >= 2 && pts(s).length >= 2 },
    { id: 'moving', title: 'Set B moving towards A', hints: hints('What if both move?', 'Give B a negative velocity.', 'Momentum to the left is negative, so the total can even be zero.', 'Choose “Choose how glider B moves…”, −3, then launch and record.'), done: (s) => s.measurements.some((m) => m.tags?.moving === true) },
    { id: 'repeat', title: 'Five collisions in all, with different masses', hints: hints('Is it always true?', 'Add masses to one glider.', 'Weigh again first.', 'Change masses, weigh both, launch, record. Repeat.'), done: (s) => pts(s).length >= 5 },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.CollisionScene),
};
