// PL-06 coefficient of kinetic friction: experiment definition and analysis.

import { FRICTION_ENGINE_VERSION, FRICTION_ROWS, G, MASS_G, MAX_MASSES, createFrictionLab, stepFriction, type FAction, type FState } from '../engine/friction';
import type { FreeBody } from '../engine/motion';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

export const frictionRows = (s: FState) => tableRows(s, FRICTION_ROWS, ['M', 'F']).map((r) => ({ ...r, N: r.v.M !== null ? (r.v.M / 1000) * G : null }));
const points = (s: FState) => frictionRows(s).filter((r) => r.complete);
export function muFromData(s: FState): number | null { return fitThroughOrigin(points(s).map((r) => ({ x: r.N!, y: r.v.F! }))); }
const weighed = (s: FState) => s.measurements.filter((m) => m.quantity === 'block mass').map((m) => m.displayedValue);

function check(s: FState, v: number | null): PCheck {
  const mu = muFromData(s);
  if (mu === null) return { field: 'μ', expected: null, learner: v, ok: null, working: 'Record at least two mass and force pairs first.' };
  return { field: 'μ', expected: mu, learner: v, ok: within1(v, mu), working: `From your ${points(s).length} pairs, the best-fit gradient of F against N through the origin is μk = ${mu.toFixed(3)}.` };
}

/** The forces on the block, from the learner's own readings. */
function bodies(s: FState): FreeBody[] {
  const pull = [...s.measurements].reverse().find((m) => m.quantity === 'pull'), w = weighed(s)[0], kg = w ? w / 1000 + s.onTop * 0.1 : null, W = (kg ?? 0.2 + s.onTop * 0.1) * G, F = pull?.displayedValue ?? 0, say = kg === null ? 'weigh the block to find it' : undefined;
  return [{ id: 'block', name: `Block${s.onTop ? ' and masses' : ''}`, forces: [{ label: 'w', name: 'Weight (Earth on block)', N: W, deg: 270, say }, { label: 'N', name: 'Normal force (board on block)', N: W, deg: 90, say }, ...(F ? [{ label: 'F', name: 'Pull (string on block)', N: F, deg: 0 }, { label: 'f', name: 'Friction (board on block)', N: F, deg: 180 }] : [])],
    note: F ? 'At a steady speed the pull and the friction balance, so the newton meter shows the friction.' : 'Pull the block to add the pull and the friction.' }];
}

function rubric(s: FState, v: number | null): PRubric[] {
  const pts = points(s); const Ns = pts.map((r) => r.N!); const span = Ns.length ? Math.max(...Ns) - Math.min(...Ns) : 0;
  const kinetic = pts.filter((r) => matchesReading(s, 'pull', r.v.F, (m) => m.tags?.kind === 'kinetic'));
  const w = weighed(s);
  const massOk = pts.filter((r) => w.some((b) => Array.from({ length: MAX_MASSES + 1 }, (_, k) => b + k * MASS_G).some((t) => Math.abs(t - r.v.M!) <= 1.5)));
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least five normal forces, spanning at least 4 N', marks: 2, awarded: pts.length >= 5 && span >= 4 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} pairs, N spanning ${span.toFixed(2)} N.` },
    { id: 'kinetic', description: 'Every force read with the block sliding steadily (not the starting peak)', marks: 1, awarded: pts.length > 0 && kinetic.length === pts.length ? 1 : 0, evidence: `${kinetic.length} of ${pts.length} recorded forces match steady-pull readings.` },
    { id: 'block', description: 'Each total mass includes the weighed block', marks: 1, awarded: pts.length > 0 && massOk.length === pts.length ? 1 : 0, evidence: w.length ? `${massOk.length} of ${pts.length} recorded masses equal the weighed block plus whole 100 g masses.` : 'The block was not weighed.' },
    { id: 'mu', description: 'μk calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const FRICTION: LinearExperiment<FState, FAction> = {
  id: 'PL-06', tag: 'Mechanics', title: 'Friction: the coefficient of kinetic friction',
  aim: 'Pull a block along a board at a steady speed with different loads on it, and find the coefficient of kinetic friction from a graph of friction against normal force.',
  objectives: ['Weigh the block on the balance.', 'Pull the block at a slow, steady speed and read the newton meter.', 'Repeat with 100 g masses added, at least five loads spanning at least 4 N.', 'Plot F against N = Mg and find μk from the gradient.'],
  background: [
    'On a horizontal surface the normal force equals the weight: N = Mg, with M the block plus the masses on it.',
    'While the block slides at a steady speed, the pull equals the kinetic friction force: F = μk·N.',
    'Getting the block moving needs a larger force (static friction, μs > μk). Read the meter only once it slides steadily.',
  ],
  safety: ['Pull gently along the board: a sudden jerk can send the block and masses off the bench.', 'Do not pull the newton meter beyond 5 N.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: FRICTION_ENGINE_VERSION, create: createFrictionLab, step: stepFriction,
  actions(s) {
    const out: LAct<FAction>[] = [{ id: 'steady', label: 'Pull the block at a steady speed and read the meter', build: () => ({ type: 'pull-steady' }), primary: true },
      { id: 'start', label: 'Pull until the block starts to move and read the meter', build: () => ({ type: 'pull-start' }) }];
    if (s.onTop === 0) out.push({ id: 'weigh', label: 'Weigh the block on the balance', build: () => ({ type: 'weigh' }) });
    if (s.onTop < MAX_MASSES) out.push({ id: 'add', label: 'Put a 100 g mass on the block', build: () => ({ type: 'add-mass' }) });
    if (s.onTop > 0) out.push({ id: 'remove', label: 'Lift a 100 g mass off the block', build: () => ({ type: 'remove-mass' }) });
    return out;
  },
  status: (s) => ({ name: 'Block on board', text: ` · ${s.onTop} × 100 g on top` }),
  describe: (m) => (m.quantity === 'block mass' ? `The balance reads ${m.displayedValue.toFixed(1)} g.` : `The newton meter reads ${m.displayedValue.toFixed(2)} N${m.tags?.kind === 'static' ? ' as the block starts to move' : ' while the block slides'}.`),
  quick(s, readings) {
    const F = readings.find((m) => m.quantity === 'pull'); const b = s.measurements.filter((m) => m.quantity === 'block mass').slice(-1)[0];
    if (!F || !b) return null; const row = firstEmptyRow(frictionRows(s)); if (!row) return null;
    const M = Number((b.displayedValue + s.onTop * MASS_G).toFixed(1));
    return { label: `Record ${M} g and ${F.displayedValue.toFixed(2)} N in row ${row.row}`, summary: `M ${M} g (block ${b.displayedValue.toFixed(1)} g + ${s.onTop} × 100 g) · F ${F.displayedValue.toFixed(2)} N`, records: [{ key: `M-${row.row}`, value: M }, { key: `F-${row.row}`, value: F.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: FRICTION_ROWS,
  columns: [{ key: 'M', head: 'M total (g)', unit: 'g', fieldLabel: (i) => `Total mass ${i}` }, { key: 'F', head: 'F (N)', unit: 'N', fieldLabel: (i) => `Friction force ${i}` }],
  calcs: [{ head: 'N = Mg (N)', value: (s, i) => fmt(frictionRows(s)[i - 1].N, 3) }, { head: 'F ÷ N', value: (s, i) => { const r = frictionRows(s)[i - 1]; return r.complete ? fmt(r.v.F! / r.N!, 3) : '–'; } }],
  notebookNote: 'Record the total mass (the weighed block plus the masses on it) and the steady pull. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: Number(r.N!.toFixed(4)), y: r.v.F!, key: `row-${r.row}`, corrected: r.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'F against N', x: { label: 'N', unit: 'N' }, y: { label: 'F', unit: 'N' }, series: [{ name: 'Your measurements', points: pts }], scatter: true, note: 'Each point is one of your pulls; N is calculated from your recorded mass.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)})` } } : {}) };
  },
  result: { label: 'μk from your graph', unit: 'no unit' }, check, rubric,
  steps: [
    { id: 'weigh', title: 'Weigh the block', hints: ['You need the mass of the block itself.', 'Use the electronic balance.', 'Take any masses off the block first.', 'Choose “Weigh the block on the balance”.'], done: (s) => s.measurements.some((m) => m.quantity === 'block mass') },
    { id: 'first', title: 'Pull the block at a steady speed and record the force', hints: ['Which reading is the kinetic friction?', 'The steady pull, not the starting peak.', 'Pull slowly and steadily.', 'Choose “Pull the block at a steady speed…”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Add masses and repeat: at least five loads across at least 4 N', hints: ['More load, more friction.', 'Add 100 g at a time.', 'Go up to at least 500 g on the block.', 'Put a mass on, pull steadily, record. Repeat.'], done: (s) => { const N = points(s).map((r) => r.N!); return N.length >= 5 && Math.max(...N) - Math.min(...N) >= 4; } },
  ],
  bodies,
  loadScene: () => import('../three/MechanicsScenes').then((m) => m.FrictionScene),
};
