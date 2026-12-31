// PL-15 Newton's third law: experiment definition and analysis.

import { num, type FreeBody, type Motion } from '../engine/motion';
import { MAX_BLOCKS, PULSE_S, THIRD_ENGINE_VERSION, THIRD_ROWS, createThirdLab, massOf, pairAt, stepThird, type TAction, type TState } from '../engine/thirdlaw';
import { G_LOCAL } from '../engine/pendulum';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, facts, graphOf, hints, point, rec, throughOrigin, trace } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows } from './table';

export const thirdRows = (s: TState) => tableRows(s, THIRD_ROWS, ['a', 'b']).map((r) => ({ ...r, sum: r.v.a !== null && r.v.b !== null ? r.v.a + r.v.b : null }));
const pts = (s: TState) => thirdRows(s).filter((r) => r.complete), fit = (s: TState) => throughOrigin(pts(s).map((r) => ({ x: r.v.a!, y: r.v.b! })));
export const pairGradient = (s: TState) => fit(s)?.slope ?? null;
const check = (s: TState, v: number | null) => checkValue('gradient', v, pairGradient(s), 'Record at least two pairs of forces first.', (k) => `From your ${pts(s).length} pairs, the best-fit gradient of the force on B against the force on A is ${k.toFixed(3)}. Equal and opposite forces would give exactly −1.`);
function rubric(s: TState, v: number | null): PRubric[] {
  const p = pts(s), tag = (r: (typeof p)[number]) => s.measurements.find((m) => m.quantity === 'force on A' && m.displayedValue === r.v.a)?.tags, tags = p.map(tag), matched = p.filter((r) => matchesReading(s, 'force on A', r.v.a) && matchesReading(s, 'force on B', r.v.b)), c = check(s, v);
  return [
    { id: 'range', description: 'At least five pairs of forces, including pushes and pulls', marks: 2, awarded: p.length >= 5 && new Set(tags.map((t) => t?.join)).size >= 2 ? 2 : p.length >= 3 ? 1 : 0, evidence: `${p.length} pairs: ${tags.filter((t) => t?.join === 'spring').length} pushes, ${tags.filter((t) => t?.join === 'band').length} pulls.` },
    { id: 'masses', description: 'At least two pairs with unequal masses', marks: 1, awarded: tags.filter((t) => t?.unequal === true).length >= 2 ? 1 : 0, evidence: `${tags.filter((t) => t?.unequal === true).length} pairs with unequal masses.` },
    { id: 'matched', description: 'Both forces recorded as the sensors showed them, with their signs', marks: 1, awarded: p.length > 0 && matched.length === p.length ? 1 : 0, evidence: `${matched.length} of ${p.length} pairs match sensor readings.` },
    { id: 'gradient', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
/** Where the trolleys start (centre positions, m). */
export const START = { spring: 0.095, band: 0.3 };
function motion(s: TState): Motion | null {
  if (!s.run) return null; const r = s.run, x0 = START[r.join], tau = PULSE_S[r.join]; let T = 1.6; while (T > tau + 0.02) { const p = pairAt(r, T), a = -x0 + p.xA, b = x0 + p.xB; if (Math.abs(a) < 0.55 && Math.abs(b) < 0.55 && b - a > 0.15) break; T -= 0.01; }
  return { id: r.id, duration: T, ground: 0, world: { x0: -0.66, x1: 0.66, y0: -0.1, y1: 0.34 },
    at(t) { const p = pairAt(r, t), on = Math.abs(p.FB) > 1e-9;
      return { bodies: [{ id: 'A', label: 'A', x: -x0 + p.xA, y: 0.035, shape: 'box', arrows: on ? [{ kind: 'F', label: 'B on A', x: p.FA, y: 0, unit: 'N' }] : [{ kind: 'v', label: 'v', x: p.vA, y: 0, unit: 'm/s' }] }, { id: 'B', label: 'B', x: x0 + p.xB, y: 0.035, shape: 'box', arrows: on ? [{ kind: 'F', label: 'A on B', x: p.FB, y: 0, unit: 'N' }] : [{ kind: 'v', label: 'v', x: p.vB, y: 0, unit: 'm/s' }] }],
        facts: facts(['Force on A', p.FA, 'N'], ['Force on B', p.FB, 'N'], ['a of A', p.FA / r.mA, 'm/s²'], ['a of B', p.FB / r.mB, 'm/s²'], ['v of A', p.vA, 'm/s'], ['v of B', p.vB, 'm/s']),
        note: on ? `The two forces are the same size and point opposite ways at every moment. ${Math.abs(r.mA - r.mB) > 0.05 ? 'The heavier trolley accelerates less, because a = F ÷ m.' : ''}` : `The ${r.join === 'spring' ? 'spring' : 'band'} no longer acts: both forces are zero together, and each trolley keeps its velocity.` }; },
    traces: [trace('F on A', 'N', (t) => pairAt(r, t).FA), trace('F on B', 'N', (t) => pairAt(r, t).FB)], stops: [{ t: 0, label: 'Release' }, { t: tau / 2, label: 'Greatest force' }, { t: T, label: 'End' }] };
}
function bodies(s: TState): FreeBody[] {
  const F = s.run?.F0 ?? 0, push = (s.run?.join ?? s.join) === 'spring', n = (k: 'A' | 'B') => massOf(s, k) * G_LOCAL;
  const one = (k: 'A' | 'B', o: 'A' | 'B'): FreeBody => ({ id: k, name: `Trolley ${k}`, forces: [{ label: 'w', name: `Weight (Earth on ${k})`, N: n(k), deg: 270 }, { label: 'N', name: `Normal force (bench on ${k})`, N: n(k), deg: 90 }, ...(F ? [{ label: `F ${o} on ${k}`, name: `Force of ${o} on ${k}, through the ${push ? 'spring' : 'band'}`, N: F, deg: (k === 'A') === push ? 180 : 0 }] : [])], note: F ? `The greatest force on ${k}: ${num(F)} N.` : 'Release the trolleys to see the pair of forces.' });
  return [one('A', 'B'), one('B', 'A')];
}
export const THIRDLAW: LinearExperiment<TState, TAction> = {
  id: 'PL-15', tag: 'Mechanics', title: 'Newton’s third law: forces in pairs',
  aim: 'Let two trolleys push and pull each other, measure the force on each at the same moment, and find how the two forces compare, whatever the masses.',
  objectives: ['Push the trolleys apart with a spring and pull them together with a band.', 'Record the greatest force on each trolley, with its sign.', 'Repeat with unequal masses.', 'Plot the force on B against the force on A.'],
  background: [
    'Newton’s third law: when object A exerts a force on object B, B exerts a force of equal size and opposite direction on A at the same time.',
    'The two forces act on different objects, so they never cancel. Balanced forces, such as weight and normal force, act on the same object.',
    'Equal forces do not mean equal accelerations: a = F ÷ m, so the lighter trolley accelerates more.',
    'Forces to the right are positive here, and forces to the left are negative.',
  ],
  safety: ['Keep fingers from between the trolleys.', 'Check the elastic band for cracks, and wear safety glasses.'],
  curriculumNote: NOT_MAPPED, engineVersion: THIRD_ENGINE_VERSION, create: createThirdLab, step: stepThird,
  actions(s) {
    const out: LAct<TAction>[] = [{ id: 'release', label: s.join === 'spring' ? 'Squeeze the spring and let go' : 'Stretch the band and let go', amount: { label: s.join === 'spring' ? 'How far to squeeze (1 to 5)' : 'How far to stretch (1 to 5)', unit: '', min: 1, max: 5, step: 1, initial: 3 }, build: (v) => ({ type: 'release', strength: v }), primary: true },
      s.join === 'spring' ? { id: 'join', label: 'Change to the elastic band (pull)', build: () => ({ type: 'join', join: 'band' }) } : { id: 'join', label: 'Change to the spring (push)', build: () => ({ type: 'join', join: 'spring' }) }];
    for (const k of ['A', 'B'] as const) { if (s.blocks[k] < MAX_BLOCKS) out.push({ id: `add-${k}`, label: `Put a 250 g block on trolley ${k}`, build: () => ({ type: 'add', on: k }) }); if (s.blocks[k]) out.push({ id: `rem-${k}`, label: `Take a 250 g block off trolley ${k}`, build: () => ({ type: 'remove', on: k }) }); }
    return out;
  },
  status: (s) => ({ name: 'Trolleys', text: ` · ${s.join === 'spring' ? 'spring: push' : 'band: pull'} · A ${(500 + 250 * s.blocks.A)} g · B ${(500 + 250 * s.blocks.B)} g` }),
  describe: (m) => `Sensor ${m.quantity.endsWith('A') ? 'A' : 'B'}: greatest force ${num(m.displayedValue)} N.`,
  quick(s, r) { const a = r.find((m) => m.quantity === 'force on A'), b = r.find((m) => m.quantity === 'force on B'), row = firstEmptyRow(thirdRows(s)); return !a || !b || !row ? null : { label: `Record this pair in row ${row.row}`, summary: `Force on A ${num(a.displayedValue)} N · force on B ${num(b.displayedValue)} N`, records: [{ key: `a-${row.row}`, value: a.displayedValue }, { key: `b-${row.row}`, value: b.displayedValue }] }; },
  recordAction: rec, rows: THIRD_ROWS, columns: [col('a', 'Force on A', 'N', 'Force on A'), col('b', 'Force on B', 'N', 'Force on B')], calcs: [{ head: 'Sum (N)', value: (s, i) => fmt(thirdRows(s)[i - 1].sum, 2) }],
  notebookNote: 'Keep the signs: right is positive. The sum shows how nearly the two are equal and opposite; it is not a net force, because they act on different trolleys.',
  graph: (s) => graphOf({ title: 'Force on B against force on A', x: ['Force on A', 'N'], y: ['Force on B', 'N'], series: [{ name: 'Your pairs', points: pts(s).map((r) => point(r, r.v.a!, r.v.b!)) }], fit: fit(s), fitLabel: (f) => `Best-fit line through the origin, calculated from your points (gradient ${f.slope.toFixed(3)})`, note: 'Each point is one push or pull.' }),
  result: { label: 'Gradient of your graph', unit: 'no unit' }, checkHint: 'Keep the minus sign, and use the gradient through the origin.', check, rubric, motion, bodies,
  steps: [
    { id: 'push', title: 'Push them apart with the spring and record both forces', hints: hints('What does each sensor show?', 'Squeeze the spring and let go.', 'One force is negative because it points left.', 'Choose “Squeeze the spring and let go…”, then record.'), done: (s) => pts(s).length >= 1 },
    { id: 'pull', title: 'Pull them together with the band', hints: hints('Is it the same for a pull?', 'Change to the elastic band.', 'Now the force on A points right.', 'Choose “Change to the elastic band”, then stretch and let go, and record.'), done: (s) => s.measurements.some((m) => m.tags?.join === 'band') && pts(s).length >= 2 },
    { id: 'mass', title: 'Make one trolley much heavier, and record two more pairs', hints: hints('Does the heavier one push harder?', 'Put blocks on one trolley only.', 'Compare the forces, then the accelerations in the motion viewer.', 'Put three or four blocks on B; let go and record twice.'), done: (s) => s.measurements.filter((m) => m.quantity === 'force on A' && m.tags?.unequal === true && pts(s).some((r) => r.v.a === m.displayedValue)).length >= 2 },
    { id: 'repeat', title: 'Five pairs in all, at different strengths', hints: hints('One size of force is not enough.', 'Change how far you squeeze or stretch.', 'Spread the strengths from 1 to 5.', 'Repeat at strengths 1, 3 and 5 and record.'), done: (s) => pts(s).length >= 5 },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.ThirdLawScene),
};
