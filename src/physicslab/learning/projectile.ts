// PL-12 projectile motion: experiment definition, analysis and motion.

import { num, type Motion } from '../engine/motion';
import { BALLS, WORLDS, flight, type BallId, type Shot } from '../engine/flight';
import { MAX_ANGLE, MAX_HEIGHT_CM, MAX_WIND, PROJECTILE_ENGINE_VERSION, PROJECTILE_ROWS, SPEEDS, createProjectileLab, stepProjectile, type JAction, type JState } from '../engine/projectile';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, facts, graphOf, hints, point, rec, throughOrigin, trace } from './build';
import { didAction, type LAct, type LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows } from './table';

const rad = (d: number) => (d * Math.PI) / 180;
export const projectileRows = (s: JState) => tableRows(s, PROJECTILE_ROWS, ['v', 'q', 't', 'R']).map((r) => ({ ...r, z: r.v.v !== null && r.v.q !== null ? r.v.v ** 2 * Math.sin(2 * rad(r.v.q)) : null, across: r.v.v !== null && r.v.q !== null && r.v.t !== null ? r.v.v * Math.cos(rad(r.v.q)) * r.v.t : null }));
const pts = (s: JState) => projectileRows(s).filter((r) => r.complete);
const fit = (s: JState) => throughOrigin(pts(s).map((r) => ({ x: r.z!, y: r.v.R! })));
export const gFromRange = (s: JState) => { const f = fit(s); return f && f.slope > 0 ? 1 / f.slope : null; };
const check = (s: JState, v: number | null) => checkValue('g', v, gFromRange(s), 'Record at least two complete launches first.', (g) => `From your ${pts(s).length} launches, the best-fit gradient of R against v²·sin 2θ through the origin is ${(1 / g).toFixed(4)} s²/m, so g = 1 ÷ gradient = ${g.toFixed(2)} m/s².`);

function rubric(s: JState, v: number | null): PRubric[] {
  const p = pts(s), angles = new Set(p.map((r) => r.v.q)), speeds = new Set(s.measurements.filter((m) => m.quantity === 'range' && p.some((r) => r.v.R === m.displayedValue)).map((m) => speedOf(s, m.seq)));
  const fair = p.filter((r) => matchesReading(s, 'range', r.v.R, (m) => m.tags?.heightCm === 0 && m.tags?.world === 'earth' && m.tags?.ball === 'steel' && m.tags?.wind === 0)), c = check(s, v);
  const pair = p.some((a) => p.some((b) => a !== b && a.v.q! + b.v.q! === 90));
  return [
    { id: 'range', description: 'At least six launches, with at least three angles and two launch settings', marks: 2, awarded: p.length >= 6 && angles.size >= 3 && speeds.size >= 2 ? 2 : p.length >= 3 ? 1 : 0, evidence: `${p.length} launches, ${angles.size} angles, ${speeds.size} settings.` },
    { id: 'fair', description: 'Fair test: every recorded launch level with the pad, steel ball, still air, on Earth', marks: 1, awarded: p.length > 0 && fair.length === p.length ? 1 : 0, evidence: `${fair.length} of ${p.length} recorded ranges match launches under those conditions.` },
    { id: 'pair', description: 'A pair of angles that add up to 90° compared', marks: 1, awarded: pair ? 1 : 0, evidence: pair ? 'Your notebook has two angles that add up to 90°.' : 'No two of your angles add up to 90° yet.' },
    { id: 'g', description: 'g calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
/** The launch setting in force at a step. */
function speedOf(s: JState, seq: number) { let n = 1; for (const l of s.log) { if (l.seq > seq) break; if (l.ok && l.action.type === 'speed') n = Math.round(l.action.setting); } return n; }

/** How far a ball can fly along the bench (m). */
export const ROOM_M = 3;
/** The motion of a shot, for PL-12 and PL-13. */
export function shotMotion(id: number, shot: Shot, straightUp = false): Motion {
  const f = flight(shot), W = Math.max(f.range, 0.4), H = Math.max(f.top.y, 0.25), pad = Math.max(W, H) * 0.1;
  return {
    id, duration: f.T, ground: 0, trail: ['ball'], world: straightUp ? { x0: -H * 0.42, x1: H * 0.42, y0: -H * 0.12, y1: H * 1.15 } : { x0: Math.min(0, f.range) - pad, x1: Math.max(0, f.range) + pad * 1.6, y0: -H * 0.18, y1: H * 1.3 },
    at(t) {
      const p = f.at(t), up = p.vy > 1e-3, a = Math.hypot(p.ax, p.ay);
      const kx = !shot.air ? 'Nothing pushes the ball sideways, so its horizontal velocity stays the same.' : Math.abs(p.ax) < 0.01 * shot.g ? 'Air resistance is tiny for this ball, so its horizontal velocity hardly changes.' : 'Air resistance acts against the ball’s motion through the air, so its horizontal velocity changes too.';
      const top = Math.abs(p.vy) < 0.02 * Math.max(0.5, shot.v), note = top ? `At the top the vertical velocity is zero for an instant, but the acceleration is still ${num(a, 1)} m/s² downwards: that is what turns the ball back.` : `${up ? 'Gravity is reducing the upward velocity.' : 'Gravity is increasing the downward velocity.'}${straightUp ? '' : ` ${kx}`}`;
      return {
        bodies: [{ id: 'ball', label: 'Ball', x: p.x, y: p.y, shape: 'ball', arrows: [
          ...(straightUp ? [] : [{ kind: 'v' as const, label: 'v', x: p.vx, y: p.vy, unit: 'm/s' }, { kind: 'vx' as const, label: 'vₓ', x: p.vx, y: 0, unit: 'm/s' }]),
          { kind: 'vy', label: 'v_y', x: 0, y: p.vy, unit: 'm/s' }, { kind: 'a', label: 'a', x: p.ax, y: p.ay, unit: 'm/s²' }] }],
        facts: straightUp ? facts(['Height', p.y, 'm'], ['Velocity', p.vy, 'm/s'], ['Acceleration', p.ay, 'm/s²'], ['Speed', Math.abs(p.vy), 'm/s']) : facts(['Across x', p.x, 'm'], ['Height y', p.y, 'm'], ['vₓ', p.vx, 'm/s'], ['v_y', p.vy, 'm/s'], ['Speed', Math.hypot(p.vx, p.vy), 'm/s'], ['Acceleration', a, 'm/s²']),
        note,
      };
    },
    traces: straightUp ? [trace('y', 'm', (t) => f.at(t).y), trace('v_y', 'm/s', (t) => f.at(t).vy), trace('a', 'm/s²', (t) => f.at(t).ay)] : [trace('vₓ', 'm/s', (t) => f.at(t).vx), trace('v_y', 'm/s', (t) => f.at(t).vy)],
    ...(!straightUp && (f.range > ROOM_M || f.top.y > 1.6) ? { bench: 'This flight is bigger than the laboratory. The bench shows it only until it leaves the room; the picture here shows all of it.' } : {}),
    stops: [{ t: 0, label: 'Launch' }, ...(f.top.t > 0.01 ? [{ t: f.top.t, label: 'Top' }] : []), { t: f.T, label: straightUp ? 'Return' : 'Landing' }],
  };
}
const other = (b: BallId): BallId => (b === 'steel' ? 'table-tennis' : 'steel');

export const PROJECTILE: LinearExperiment<JState, JAction> = {
  id: 'PL-12', tag: 'Mechanics', title: 'Projectile motion: range, height and time',
  aim: 'Launch a ball at different speeds and angles, measure how far, how high and how long it flies, and find g from a graph of range.',
  objectives: ['Launch level with the landing pad at three or more angles and two or more speeds.', 'Record launch speed, angle, time of flight and range each time.', 'Compare a pair of angles that add up to 90°.', 'Pause the flight and compare the horizontal and vertical velocity.', 'Plot R against v²·sin 2θ and find g.'],
  background: [
    'The horizontal and vertical motions are independent. Without air resistance vₓ = v·cos θ never changes, while v_y = v·sin θ − g·t changes steadily.',
    'Level launch and landing: R = v²·sin 2θ ÷ g, so R against v²·sin 2θ is a straight line with gradient 1 ÷ g.',
    'Angles that add up to 90° give the same range; 45° gives the greatest range, when there is no air resistance.',
    'Mass does not appear in these formulas. With air resistance it matters: a light ball is slowed much more.',
    'Further: air resistance is worked out here as ½ρC_dA·u², where u is the speed through the air.',
  ],
  safety: ['Wear safety glasses, and never look into a launcher.', 'Check that the path is clear before every launch.', 'Launch only the balls supplied.'],
  curriculumNote: NOT_MAPPED, engineVersion: PROJECTILE_ENGINE_VERSION, create: createProjectileLab, step: stepProjectile,
  actions(s) {
    const out: LAct<JAction>[] = [
      { id: 'launch', label: 'Launch the ball', build: () => ({ type: 'launch' }), primary: true },
      { id: 'angle', label: 'Set the launch angle', amount: { label: 'Angle above the horizontal', unit: '°', min: 0, max: MAX_ANGLE, step: 1, initial: s.deg }, build: (v) => ({ type: 'angle', deg: v }) },
      { id: 'speed', label: 'Set the launch speed', amount: { label: `Spring setting (1 is about ${SPEEDS[0].toFixed(1)} m/s, 5 about ${SPEEDS[4].toFixed(1)} m/s)`, unit: '', min: 1, max: SPEEDS.length, step: 1, initial: s.setting }, build: (v) => ({ type: 'speed', setting: v }) },
      { id: 'height', label: 'Set the launch height', amount: { label: 'Height above the landing pad', unit: 'cm', min: 0, max: MAX_HEIGHT_CM, step: 1, initial: s.heightCm }, build: (v) => ({ type: 'height', cm: v }) },
      { id: 'ball', label: `Load the ${BALLS[other(s.ball)].name}`, build: () => ({ type: 'ball', ball: other(s.ball) }) },
      { id: 'air', label: s.air ? 'Leave out air resistance (ideal model)' : 'Include air resistance', build: () => ({ type: 'air', on: !s.air }) },
    ];
    if (s.air) out.push({ id: 'wind', label: 'Set a wind', amount: { label: 'Wind (+ with the ball, − against it)', unit: 'm/s', min: -MAX_WIND, max: MAX_WIND, step: 0.5, initial: s.wind }, build: (v) => ({ type: 'wind', ms: v }) });
    for (const w of ['earth', 'mars', 'moon'] as const) if (w !== s.world) out.push({ id: `world-${w}`, label: `Use the gravity of ${WORLDS[w].name} (${WORLDS[w].g} m/s²)`, build: () => ({ type: 'world', world: w }) });
    return out;
  },
  status: (s) => ({ name: 'Launcher', text: ` · ${s.deg}° · setting ${s.setting} · ${s.heightCm} cm up · ${s.ball === 'steel' ? 'steel' : 'table-tennis'} ball · ${s.air ? (s.wind ? `wind ${s.wind} m/s` : 'air') : 'no air'}${s.world === 'earth' ? '' : ` · ${WORLDS[s.world].name}`}` }),
  describe: (m) => ({ 'launch speed': `The muzzle gate reads ${m.displayedValue.toFixed(2)} m/s.`, 'time of flight': `The timer shows ${m.displayedValue.toFixed(3)} s.`, range: `The mark is ${m.displayedValue.toFixed(3)} m from the muzzle.`, 'greatest height': `The camera shows a greatest height of ${m.displayedValue.toFixed(3)} m.` })[m.quantity] ?? '',
  quick(s, r) {
    const q = (n: string) => r.find((m) => m.quantity === n)?.displayedValue, v = q('launch speed'), t = q('time of flight'), R = q('range'), row = firstEmptyRow(projectileRows(s)); if (v === undefined || t === undefined || R === undefined || !row) return null;
    return { label: `Record this launch in row ${row.row}`, summary: `v ${v.toFixed(2)} m/s · θ ${s.deg}° · t ${t.toFixed(3)} s · R ${R.toFixed(3)} m · greatest height ${q('greatest height')!.toFixed(3)} m`, records: [{ key: `v-${row.row}`, value: v }, { key: `q-${row.row}`, value: s.deg }, { key: `t-${row.row}`, value: t }, { key: `R-${row.row}`, value: R }] };
  },
  recordAction: rec, rows: PROJECTILE_ROWS, columns: [col('v', 'v', 'm/s', 'Launch speed'), col('q', 'θ', '°', 'Angle'), col('t', 't', 's', 'Time of flight'), col('R', 'R', 'm', 'Range')],
  calcs: [{ head: 'v²·sin 2θ (m²/s²)', value: (s, i) => fmt(projectileRows(s)[i - 1].z, 3) }, { head: 'v·cos θ × t (m)', value: (s, i) => fmt(projectileRows(s)[i - 1].across, 3) }],
  notebookNote: 'v·cos θ × t is how far the ball would go if its horizontal velocity never changed: compare it with R. Raw readings are permanent; a correction keeps both values.',
  graph: (s) => graphOf({ title: 'Range against v²·sin 2θ', x: ['v²·sin 2θ', 'm²/s²'], y: ['Range R', 'm'], series: [{ name: 'Your launches', points: pts(s).map((r) => point(r, r.z!, r.v.R!)) }], fit: fit(s), fitLabel: (f) => `Best-fit line through the origin, calculated from your points (gradient ${f.slope.toFixed(4)} s²/m)`, note: 'Each point is one of your launches, calculated from your recorded speed and angle.' }),
  result: { label: 'g from your graph (1 ÷ gradient)', unit: 'm/s²' }, checkHint: 'Find the gradient of R against v²·sin 2θ through the origin; g is 1 ÷ gradient.', check, rubric,
  motion: (s) => (s.run ? shotMotion(s.run.id, s.run.shot) : null),
  steps: [
    { id: 'first', title: 'Launch at 45° and record it', hints: hints('What do you need to know about each launch?', 'The gate, the timer and the carbon paper give speed, time and range.', 'The launcher is level with the pad, so the ball lands at the height it left.', 'Choose “Launch the ball”, then record the launch.'), done: (s) => pts(s).length >= 1 },
    { id: 'look', title: 'Pause the flight and look at vₓ and v_y', hints: hints('Which velocity changes?', 'Drag the time slider under the picture of the flight.', 'Compare the two graphs of vₓ and v_y.', 'Stop at Launch, Top and Landing and read vₓ and v_y each time. This step ticks when you have launched twice.'), done: (s) => s.log.filter((l) => l.ok && l.action.type === 'launch').length >= 2 },
    { id: 'pair', title: 'Compare two angles that add up to 90°', hints: hints('Which angles could give the same range?', 'Try 30° and 60°.', 'sin 2θ is the same for both.', 'Set 30°, launch and record; set 60°, launch and record.'), done: (s) => { const p = pts(s); return p.some((a) => p.some((b) => a !== b && a.v.q! + b.v.q! === 90)); } },
    { id: 'repeat', title: 'Six launches: three angles, two launch settings', hints: hints('One speed is not enough for a good graph.', 'Change the spring setting as well as the angle.', 'Keep the height, ball, air and gravity the same.', 'Set the speed to 3 or more, launch at three angles and record each.'), done: (s) => pts(s).length >= 6 && new Set(pts(s).map((r) => r.v.q)).size >= 3 },
    { id: 'air', title: 'Try the table-tennis ball', hints: hints('Does mass matter?', 'The formula has no mass in it.', 'Air resistance is large for a light ball. Do not record this one: it is not part of the fair test.', 'Load the table-tennis ball, launch, and compare vₓ at launch and at landing.'), done: (s) => didAction(s, 'ball') && s.measurements.some((m) => m.tags?.ball === 'table-tennis') },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.ProjectileScene),
};
