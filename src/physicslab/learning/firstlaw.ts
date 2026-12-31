// PL-14 Newton's first law: experiment definition and analysis.

import { num, type FreeBody, type Motion } from '../engine/motion';
import { FIRST_ENGINE_VERSION, FIRST_ROWS, FULL_AIR, GATE_GAP_M, RUN_IN_M, coast, createFirstLab, stepFirst, type FirstAction, type FirstState } from '../engine/firstlaw';
import { G_LOCAL } from '../engine/pendulum';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, facts, graphOf, hints, point, rec, throughOrigin, trace } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows } from './table';

export const firstRows = (s: FirstState) => tableRows(s, FIRST_ROWS, ['s', 'u', 'w']).map((r) => ({ ...r, a: r.v.u !== null && r.v.w !== null ? (r.v.w ** 2 - r.v.u ** 2) / (2 * GATE_GAP_M) : null }));
const pts = (s: FirstState) => firstRows(s).filter((r) => r.complete), full = (s: FirstState) => pts(s).filter((r) => r.v.s === FULL_AIR), less = (s: FirstState) => pts(s).filter((r) => r.v.s! < FULL_AIR);
const fit = (s: FirstState) => throughOrigin(full(s).map((r) => ({ x: r.v.u!, y: r.v.w! })));
export const keepsSpeed = (s: FirstState) => fit(s)?.slope ?? null;
const check = (s: FirstState, v: number | null) => checkValue('ratio', v, keepsSpeed(s), 'Record at least two runs at full air first.', (k) => `From your ${full(s).length} runs at full air, the best-fit gradient of speed at gate 2 against speed at gate 1 is ${k.toFixed(3)}. A glider with no net force keeps its speed: the gradient would be exactly 1.`);
function rubric(s: FirstState, v: number | null): PRubric[] {
  const f = full(s), l = less(s), matched = pts(s).filter((r) => matchesReading(s, 'speed at gate 1', r.v.u, (m) => m.tags?.air === r.v.s) && matchesReading(s, 'speed at gate 2', r.v.w, (m) => m.tags?.air === r.v.s)), c = check(s, v), u = f.map((r) => r.v.u!), span = u.length ? Math.max(...u) - Math.min(...u) : 0;
  return [
    { id: 'range', description: 'At least five runs at full air, with speeds at least 0.3 m/s apart', marks: 2, awarded: f.length >= 5 && span >= 0.3 ? 2 : f.length >= 3 ? 1 : 0, evidence: `${f.length} runs at full air spanning ${span.toFixed(2)} m/s.` },
    { id: 'friction', description: 'At least three runs with less air, at two or more settings, to see what friction does', marks: 1, awarded: l.length >= 3 && new Set(l.map((r) => r.v.s)).size >= 2 ? 1 : 0, evidence: `${l.length} runs with less air at ${new Set(l.map((r) => r.v.s)).size} settings.` },
    { id: 'matched', description: 'Every row matches gate readings at the blower setting written down', marks: 1, awarded: pts(s).length > 0 && matched.length === pts(s).length ? 1 : 0, evidence: `${matched.length} of ${pts(s).length} rows match.` },
    { id: 'ratio', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
function motion(s: FirstState): Motion | null {
  if (!s.run) return null; const r = s.run, end = coast(r, 1e9), L = 1.0, far = Number.isFinite(end.stops) && end.x < L ? Math.min(end.stops + 0.3, 8) : (() => { let lo = 0, hi = 60; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (coast(r, m).x < L) lo = m; else hi = m; } return hi; })();
  return { id: r.id, duration: far, ground: 0, trail: ['glider'], world: { x0: -0.12, x1: 1.24, y0: -0.12, y1: 0.36 },
    at(t) { const c = coast(r, t), f = s.kg * r.mu * G_LOCAL, on = c.v > 0;
      return { bodies: [{ id: 'glider', label: 'Glider', x: c.x, y: 0.03, shape: 'box', arrows: [{ kind: 'v', label: 'v', x: c.v, y: 0, unit: 'm/s' }, ...(on && f > 0.004 ? [{ kind: 'F' as const, label: 'friction', x: -f, y: 0, unit: 'N' }] : [])] }],
        facts: facts(['Travelled', c.x, 'm'], ['Velocity', c.v, 'm/s', 3], ['Friction', on ? f : 0, 'N', 3], ['Acceleration', c.a, 'm/s²', 3]),
        note: !on ? 'The glider is at rest, and stays at rest: no net force acts on it.' : f < 0.004 ? 'Nothing pushes the glider and almost nothing rubs on it. The net force is almost zero, so its velocity hardly changes.' : `Nothing pushes the glider forward. Friction of ${num(f, 3)} N acts backwards, so there is a net force and it slows down.` }; },
    traces: [trace('v', 'm/s', (t) => coast(r, t).v)], stops: [{ t: 0, label: 'Let go' }, { t: far, label: 'End' }] };
}
function bodies(s: FirstState): FreeBody[] {
  const W = s.kg * G_LOCAL, moving = s.run !== null, f = moving ? s.kg * s.mu[s.air] * G_LOCAL : 0;
  return [{ id: 'glider', name: 'Glider, coasting to the right', forces: [{ label: 'w', name: 'Weight (Earth on glider)', N: W, deg: 270 }, { label: 'N', name: s.air ? 'Air and track on glider' : 'Normal force (track on glider)', N: W, deg: 90 }, ...(f > 0.0005 ? [{ label: 'f', name: 'Friction (track on glider)', N: f, deg: 180 }] : [])],
    note: f > 0.0005 ? `Up and down balance. Friction, ${num(f, 3)} N, is not balanced: the net force is ${num(f, 3)} N backwards.` : 'Up and down balance, and there is no force forwards: a moving object does not need one to keep moving.' }];
}
export const FIRSTLAW: LinearExperiment<FirstState, FirstAction> = {
  id: 'PL-14', tag: 'Mechanics', title: 'Newton’s first law: moving with no net force',
  aim: 'Push a glider and let go. Measure its speed at two gates with less and less friction, and decide what an object does when no net force acts on it.',
  objectives: ['Push the glider with the blower off, then with more and more air.', 'Record both gate speeds and the blower setting.', 'At full air, repeat with five different pushes.', 'Plot speed at gate 2 against speed at gate 1.'],
  background: [
    'Newton’s first law: an object stays at rest, or keeps moving at constant velocity, unless a net (resultant) force acts on it.',
    'Things around us slow down because friction and air resistance act on them, not because motion “runs out”.',
    'After your hand lets go, there is no force forwards on the glider.',
    'With less friction it keeps its speed for longer. No real track has exactly none: we work out what would happen without it.',
  ],
  safety: ['Keep fingers clear of the gliders and the end stops.', 'Switch the blower off when you finish.'],
  curriculumNote: NOT_MAPPED, engineVersion: FIRST_ENGINE_VERSION, create: createFirstLab, step: stepFirst,
  actions: (s): LAct<FirstAction>[] => [
    { id: 'push', label: 'Push the glider and let go', amount: { label: 'Push (1 gentle, 5 firm)', unit: '', min: 1, max: 5, step: 1, initial: 3 }, build: (v) => ({ type: 'push', strength: v }), primary: true },
    { id: 'air', label: 'Set the blower', amount: { label: `Blower setting (0 off, ${FULL_AIR} full air)`, unit: '', min: 0, max: FULL_AIR, step: 1, initial: Math.min(FULL_AIR, s.air + 1) }, build: (v) => ({ type: 'air', setting: v }) },
  ],
  status: (s) => ({ name: 'Air track', text: ` · blower ${s.air === 0 ? 'off' : `setting ${s.air}${s.air === FULL_AIR ? ' (full air)' : ''}`}` }),
  describe: (m) => `Gate ${m.quantity.endsWith('1') ? 1 : 2} reads ${m.displayedValue.toFixed(3)} m/s.`,
  quick(s, r) { const u = r.find((m) => m.quantity === 'speed at gate 1'), w = r.find((m) => m.quantity === 'speed at gate 2'), row = firstEmptyRow(firstRows(s)); if (!u || !w || !row) return null;
    return { label: `Record this run in row ${row.row}`, summary: `Blower ${s.air} · gate 1 ${u.displayedValue.toFixed(3)} m/s · gate 2 ${w.displayedValue.toFixed(3)} m/s`, records: [{ key: `s-${row.row}`, value: s.air }, { key: `u-${row.row}`, value: u.displayedValue }, { key: `w-${row.row}`, value: w.displayedValue }] }; },
  recordAction: rec, rows: FIRST_ROWS, columns: [col('s', 'Blower setting', '', 'Blower setting'), col('u', 'v₁', 'm/s', 'Speed at gate 1'), col('w', 'v₂', 'm/s', 'Speed at gate 2')],
  calcs: [{ head: 'a (m/s²)', value: (s, i) => fmt(firstRows(s)[i - 1].a, 3) }],
  notebookNote: `The gates are ${GATE_GAP_M.toFixed(2)} m apart; a = (v₂² − v₁²) ÷ 2d. Only runs at full air are used for the line. Raw readings are permanent; a correction keeps both values.`,
  graph: (s) => graphOf({ title: 'Speed at gate 2 against speed at gate 1', x: ['Speed at gate 1', 'm/s'], y: ['Speed at gate 2', 'm/s'], series: [{ name: 'Full air', points: full(s).map((r) => point(r, r.v.u!, r.v.w!)) }, { name: 'Less air', points: less(s).map((r) => point(r, r.v.u!, r.v.w!)) }], fit: fit(s), fitLabel: (f) => `Best-fit line for full air, through the origin, calculated from your points (gradient ${f.slope.toFixed(3)})`, note: 'A point on the line of gradient 1 kept its speed; a point below it slowed down.' }),
  result: { label: 'Gradient for full air', unit: 'no unit' }, checkHint: 'Use only the runs at full air, and the gradient through the origin.', check, rubric, motion, bodies,
  steps: [
    { id: 'off', title: 'Push with the blower off', hints: hints('What stops the glider?', 'Leave the blower off and push.', 'The track rubs on the glider.', 'Choose “Push the glider and let go…”.'), done: (s) => s.log.some((l, i) => l.ok && l.action.type === 'push' && !s.log.slice(0, i).some((k) => k.ok && k.action.type === 'air' && k.action.setting > 0)) },
    { id: 'less', title: 'Record three runs at two or more settings below full air', hints: hints('How does friction change the motion?', 'Turn the blower up a little at a time.', 'Compare gate 1 with gate 2 each time.', 'Set the blower to 2, push and record; then to 3 and 4.'), done: (s) => less(s).length >= 3 && new Set(less(s).map((r) => r.v.s)).size >= 2 },
    { id: 'full', title: 'At full air, record five runs with different pushes', hints: hints('What if there were almost no friction?', 'Set the blower to 5.', 'Use gentle and firm pushes.', 'Set the blower to 5; push at 1, 2, 3, 4 and 5 and record each.'), done: (s) => full(s).length >= 5 },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.FirstLawScene),
};
export const FIRST_GATES = [RUN_IN_M, RUN_IN_M + GATE_GAP_M];
