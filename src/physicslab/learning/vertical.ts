// PL-13 vertical projectile motion: experiment definition and analysis.

import { BALLS, WORLDS, type BallId } from '../engine/flight';
import { VERTICAL_ENGINE_VERSION, VERTICAL_ROWS, V_SPEEDS, createVerticalLab, stepVertical, type VAction, type VState } from '../engine/vertical';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, graphOf, hints, point, rec, throughOrigin } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { shotMotion } from './projectile';
import { firstEmptyRow, fmt, matchesReading, tableRows } from './table';

export const verticalRows = (s: VState) => tableRows(s, VERTICAL_ROWS, ['v', 't', 'H']).map((r) => ({ ...r, v2: r.v.v !== null ? r.v.v ** 2 : null, g: r.v.v !== null && r.v.t ? (2 * r.v.v) / r.v.t : null }));
const pts = (s: VState) => verticalRows(s).filter((r) => r.complete);
const fit = (s: VState) => throughOrigin(pts(s).map((r) => ({ x: r.v2!, y: r.v.H! })));
export const gFromHeight = (s: VState) => { const f = fit(s); return f && f.slope > 0 ? 1 / (2 * f.slope) : null; };
const check = (s: VState, v: number | null) => checkValue('g', v, gFromHeight(s), 'Record at least two complete launches first.', (g) => `From your ${pts(s).length} launches, the best-fit gradient of H against v² through the origin is ${(1 / (2 * g)).toFixed(4)} s²/m, so g = 1 ÷ (2 × gradient) = ${g.toFixed(2)} m/s². The local value is ${WORLDS.earth.g} m/s².`);
function rubric(s: VState, v: number | null): PRubric[] {
  const p = pts(s), vs = p.map((r) => r.v.v!), span = vs.length ? Math.max(...vs) - Math.min(...vs) : 0, fair = p.filter((r) => matchesReading(s, 'greatest height', r.v.H, (m) => m.tags?.ball === 'steel')), c = check(s, v);
  return [
    { id: 'range', description: 'At least five launches, with speeds at least 2 m/s apart', marks: 2, awarded: p.length >= 5 && span >= 2 ? 2 : p.length >= 3 ? 1 : 0, evidence: `${p.length} launches spanning ${span.toFixed(2)} m/s.` },
    { id: 'fair', description: 'Fair test: the same steel ball for every recorded launch', marks: 1, awarded: p.length > 0 && fair.length === p.length ? 1 : 0, evidence: `${fair.length} of ${p.length} recorded heights match launches of the steel ball.` },
    { id: 'g', description: 'g calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
const other = (b: BallId): BallId => (b === 'steel' ? 'table-tennis' : 'steel');
export const VERTICAL: LinearExperiment<VState, VAction> = {
  id: 'PL-13', tag: 'Mechanics', title: 'Vertical projectile motion: up, stop and down',
  aim: 'Launch a ball straight up at different speeds, measure its greatest height and its time in the air, and find g.',
  objectives: ['Launch straight up at five or more speeds.', 'Record launch speed, time up and back, and greatest height.', 'Pause at the top and explain why the acceleration is not zero there.', 'Plot H against v² and find g.'],
  background: [
    'Take up as positive. The only force on the ball is its weight (when air resistance is negligible), so a = −g all the way: going up, at the top and coming down.',
    'v² = u² + 2aΔy with v = 0 at the top gives H = v² ÷ 2g: H against v² is a straight line with gradient 1 ÷ 2g.',
    'The time up equals the time down, so the whole flight takes t = 2v ÷ g, and the ball returns at the speed it left.',
    'With air resistance the ball returns more slowly than it left, and takes longer to come down than to go up.',
  ],
  safety: ['Wear safety glasses, and keep your face away from above the launcher.', 'Check that there is nothing overhead.'],
  curriculumNote: NOT_MAPPED, engineVersion: VERTICAL_ENGINE_VERSION, create: createVerticalLab, step: stepVertical,
  actions: (s): LAct<VAction>[] => [
    { id: 'launch', label: 'Launch the ball', build: () => ({ type: 'launch' }), primary: true },
    { id: 'speed', label: 'Set the launch speed', amount: { label: `Spring setting (1 is about ${V_SPEEDS[0].toFixed(1)} m/s, 6 about ${V_SPEEDS[5].toFixed(1)} m/s)`, unit: '', min: 1, max: V_SPEEDS.length, step: 1, initial: s.setting }, build: (v) => ({ type: 'speed', setting: v }) },
    { id: 'ball', label: `Load the ${BALLS[other(s.ball)].name}`, build: () => ({ type: 'ball', ball: other(s.ball) }) },
    { id: 'air', label: s.air ? 'Leave out air resistance (ideal model)' : 'Include air resistance', build: () => ({ type: 'air', on: !s.air }) },
  ],
  status: (s) => ({ name: 'Launcher', text: ` · straight up · setting ${s.setting} · ${s.ball === 'steel' ? 'steel' : 'table-tennis'} ball · ${s.air ? 'air' : 'no air'}` }),
  describe: (m) => ({ 'launch speed': `The muzzle gate reads ${m.displayedValue.toFixed(2)} m/s going up.`, 'time up and back': `The timer shows ${m.displayedValue.toFixed(3)} s up and back.`, 'greatest height': `The camera shows a greatest height of ${m.displayedValue.toFixed(3)} m.`, 'return speed': `The gate reads ${m.displayedValue.toFixed(2)} m/s coming down.` })[m.quantity] ?? '',
  quick(s, r) {
    const q = (n: string) => r.find((m) => m.quantity === n)?.displayedValue, v = q('launch speed'), t = q('time up and back'), H = q('greatest height'), row = firstEmptyRow(verticalRows(s)); if (v === undefined || t === undefined || H === undefined || !row) return null;
    return { label: `Record this launch in row ${row.row}`, summary: `v ${v.toFixed(2)} m/s · t ${t.toFixed(3)} s · H ${H.toFixed(3)} m · back at ${q('return speed')!.toFixed(2)} m/s`, records: [{ key: `v-${row.row}`, value: v }, { key: `t-${row.row}`, value: t }, { key: `H-${row.row}`, value: H }] };
  },
  recordAction: rec, rows: VERTICAL_ROWS, columns: [col('v', 'v', 'm/s', 'Launch speed'), col('t', 't', 's', 'Time up and back'), col('H', 'H', 'm', 'Greatest height')],
  calcs: [{ head: 'v² (m²/s²)', value: (s, i) => fmt(verticalRows(s)[i - 1].v2, 2) }, { head: '2v ÷ t (m/s²)', value: (s, i) => fmt(verticalRows(s)[i - 1].g, 2) }],
  notebookNote: '2v ÷ t is a second estimate of g, from the time alone. Raw readings are permanent; a correction keeps both values.',
  graph: (s) => graphOf({ title: 'Greatest height against v²', x: ['v²', 'm²/s²'], y: ['Greatest height H', 'm'], series: [{ name: 'Your launches', points: pts(s).map((r) => point(r, r.v2!, r.v.H!)) }], fit: fit(s), fitLabel: (f) => `Best-fit line through the origin, calculated from your points (gradient ${f.slope.toFixed(4)} s²/m)`, note: 'Each point is one of your launches.' }),
  result: { label: 'g from your graph (1 ÷ 2 × gradient)', unit: 'm/s²' }, checkHint: 'Find the gradient of H against v² through the origin; g is 1 ÷ (2 × gradient).', check, rubric,
  motion: (s) => (s.run ? shotMotion(s.run.id, s.run.shot, true) : null),
  steps: [
    { id: 'first', title: 'Launch and record it', hints: hints('What can you measure?', 'The gate, the timer and the camera give speed, time and height.', 'Record all three for every launch.', 'Choose “Launch the ball”, then record.'), done: (s) => pts(s).length >= 1 },
    { id: 'top', title: 'Pause at the top: what are v and a there?', hints: hints('Is anything zero at the top?', 'Use the Top button under the picture.', 'Velocity is zero for an instant. If the acceleration were zero too, the ball would stay there.', 'Stop at Top and read both values, then launch at another speed. This step ticks after two launches.'), done: (s) => s.log.filter((l) => l.ok && l.action.type === 'launch').length >= 2 },
    { id: 'repeat', title: 'Five launches, with speeds at least 2 m/s apart', hints: hints('How many points make a good line?', 'Use low and high settings.', 'H grows with v², so spread the speeds.', 'Launch at settings 1, 2, 4, 5 and 6 and record each.'), done: (s) => { const v = pts(s).map((r) => r.v.v!); return v.length >= 5 && Math.max(...v) - Math.min(...v) >= 2; } },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.VerticalScene),
};
