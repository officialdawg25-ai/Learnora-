// Analysis for PL-01 (simple pendulum). Everything here is calculated from the learner's own notebook
// records and the engine's measurement log. Nothing is invented: a point exists only where the learner
// recorded both a length and a time, and every calculated value is labelled as calculated.

import type { GraphSpec } from '../../chemlab/learning/graphs';
import { BOB_DIAMETER_M, DATA_KEYS, G_LOCAL, MAX_PAIRS, SMALL_ANGLE_DEG, latestRecords, type PState } from '../engine/pendulum';

export const PL01 = {
  id: 'PL-01',
  title: 'The simple pendulum: finding g',
  aim: 'Measure how the period of a pendulum depends on its length, and use a graph of T² against L to find the gravitational acceleration g.',
  objectives: ['Measure the length from the pivot to the centre of the bob.', 'Time 10 complete oscillations at a small release angle.', 'Repeat for at least five lengths across at least 0.5 m.', 'Plot T² against L and find g from the gradient.'],
  background: [
    'For small swings, T = 2π√(L/g), so T² = (4π²/g)·L: a straight line through the origin with gradient 4π²/g.',
    'L is measured from the pivot to the centre of the bob: string length plus the bob’s radius.',
    'Timing 10 oscillations and dividing by 10 reduces the effect of your reaction time on each period.',
    'The frequency f is the number of oscillations per second: f = 1 ÷ T, in hertz (Hz). A longer pendulum has a longer period and so a lower frequency.',
    'At large angles the period is longer than the formula predicts, so keep the swing small (under about 10°).',
    `This laboratory’s local value of g is ${G_LOCAL} m/s². Compare your result with it.`,
  ],
  safety: ['Keep the swing clear of people and glassware.', 'Clamp the retort stand firmly so it cannot tip over.'],
  curriculum: { framework: 'CAPS', status: 'awaiting_verification' as const, note: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.' },
} as const;

export interface Pair { pair: number; L: number | null; t: number | null; T: number | null; T2: number | null; correctedL: boolean; correctedT: boolean }

export function pairs(s: PState): Pair[] {
  const r = latestRecords(s);
  return Array.from({ length: MAX_PAIRS }, (_, i) => {
    const L = r.get(`L-${i + 1}`), t = r.get(`t-${i + 1}`);
    const T = t ? t.value / 10 : null;
    return { pair: i + 1, L: L?.value ?? null, t: t?.value ?? null, T, T2: T !== null ? T * T : null, correctedL: !!L?.corrected, correctedT: !!t?.corrected };
  });
}

/** Least-squares gradient of y = k·x through the origin. */
export function fitThroughOrigin(points: { x: number; y: number }[]): number | null {
  const sxx = points.reduce((a, p) => a + p.x * p.x, 0);
  if (points.length < 2 || sxx === 0) return null;
  return points.reduce((a, p) => a + p.x * p.y, 0) / sxx;
}

export function completePairs(s: PState) { return pairs(s).filter((p) => p.L !== null && p.T2 !== null && p.L > 0); }

/** g from the learner's own points (m/s²), or null with fewer than two complete pairs. */
export function gFromData(s: PState): number | null {
  const k = fitThroughOrigin(completePairs(s).map((p) => ({ x: p.L!, y: p.T2! })));
  return k ? (4 * Math.PI ** 2) / k : null;
}

export function pendulumGraph(s: PState): GraphSpec {
  const pts = pairs(s).filter((p) => p.L !== null && p.T2 !== null).map((p) => ({ x: p.L!, y: Number(p.T2!.toFixed(4)), key: `pair-${p.pair}`, corrected: p.correctedL || p.correctedT }));
  const k = fitThroughOrigin(pts);
  return {
    title: 'T² against L', x: { label: 'Length L', unit: 'm' }, y: { label: 'Period squared T²', unit: 's²' },
    series: [{ name: 'Your measurements', points: pts }], scatter: true,
    note: 'Each point is one of your length and time pairs; T = (time for 10 oscillations) ÷ 10 is calculated from your time.',
    ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)} s²/m)` } } : {}),
  };
}

export interface PCheck { field: string; expected: number | null; learner: number | null; ok: boolean | null; working: string }

/** The learner's g, checked against the g their own data gives (so a careful method on imperfect data still scores). */
export function checkG(s: PState, learnerG: number | null): PCheck {
  const g = gFromData(s); const n = completePairs(s).length;
  if (g === null) return { field: 'g', expected: null, learner: learnerG, ok: null, working: 'Record at least two complete length and time pairs first.' };
  const ok = learnerG === null ? null : Math.abs(learnerG - g) / g <= 0.01;
  return { field: 'g', expected: g, learner: learnerG, ok,
    working: `From your ${n} pairs, the best-fit gradient through the origin is ${(4 * Math.PI ** 2 / g).toFixed(3)} s²/m, so g = 4π² ÷ gradient = ${g.toFixed(2)} m/s² (${((g - G_LOCAL) / G_LOCAL * 100).toFixed(1)} % from the local value ${G_LOCAL} m/s²).` };
}

export interface PRubric { id: string; description: string; marks: number; awarded: number; evidence: string }

export function pendulumRubric(s: PState, learnerG: number | null): PRubric[] {
  const done = completePairs(s);
  const span = done.length ? Math.max(...done.map((p) => p.L!)) - Math.min(...done.map((p) => p.L!)) : 0;
  const timings = s.measurements.filter((m) => m.instrument === 'stopwatch');
  const rules = s.measurements.filter((m) => m.instrument === 'metre-rule').map((m) => m.displayedValue);
  const r = BOB_DIAMETER_M / 2;
  const withRadius = done.filter((p) => rules.some((m) => Math.abs(p.L! - (m + r)) <= 0.003));
  const c = checkG(s, learnerG);
  return [
    { id: 'range', description: 'At least five lengths, spanning at least 0.5 m', marks: 2, awarded: done.length >= 5 && span >= 0.5 ? 2 : done.length >= 3 ? 1 : 0, evidence: `${done.length} complete pairs spanning ${span.toFixed(2)} m.` },
    { id: 'ten', description: 'Each timing covers at least 10 oscillations', marks: 1, awarded: timings.length > 0 && timings.every((m) => (m.oscillations ?? 0) >= 10) ? 1 : 0, evidence: `Timings: ${timings.map((m) => m.oscillations).join(', ') || 'none'} oscillations.` },
    { id: 'small', description: `Every timing at a small amplitude (≤ ${SMALL_ANGLE_DEG}°)`, marks: 1, awarded: timings.length > 0 && timings.every((m) => (m.angleDeg ?? 99) <= SMALL_ANGLE_DEG + 0.5) ? 1 : 0, evidence: `Largest amplitude while timing: ${timings.length ? Math.max(...timings.map((m) => m.angleDeg ?? 0)).toFixed(1) : '–'}°.` },
    { id: 'radius', description: 'Lengths measured to the centre of the bob (string length plus radius)', marks: 1, awarded: done.length > 0 && withRadius.length === done.length ? 1 : 0, evidence: `${withRadius.length} of ${done.length} recorded lengths match a metre-rule reading plus the ${(r * 1000).toFixed(1)} mm radius.` },
    { id: 'g', description: 'g calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export interface PStep { id: string; title: string; hints: [string, string, string, string]; done: (s: PState) => boolean }
const did = (s: PState, type: string, pred: (a: Record<string, unknown>) => boolean = () => true) => s.log.some((e) => e.ok && e.action.type === type && pred(e.action as unknown as Record<string, unknown>));

export const PL01_STEPS: PStep[] = [
  { id: 'diameter', title: 'Measure the bob’s diameter with the vernier calipers', hints: ['You will need the bob’s radius later.', 'The calipers are on the bench beside the stand.', 'L is measured to the centre of the bob, so you need half its diameter.', 'Choose "Measure the bob with the calipers".'], done: (s) => did(s, 'measure-diameter') },
  { id: 'length', title: 'Set a string length and measure it with the metre rule', hints: ['Start with a long string.', 'Adjust the string at the clamp, then measure from the pivot to the top of the bob.', 'The clamp grip is not exact: measure after you set it.', 'Choose "Set the string length…", then "Measure the string with the metre rule".'], done: (s) => did(s, 'measure-length') },
  { id: 'pull', title: `Pull the bob aside to a small angle (no more than ${SMALL_ANGLE_DEG}°)`, hints: ['How far should it swing?', 'Use the protractor at the pivot.', 'The formula T = 2π√(L/g) holds for small angles only.', `Choose "Pull the bob aside…" and enter ${SMALL_ANGLE_DEG}° or less.`], done: (s) => did(s, 'pull', (a) => Number(a.angleDeg) <= SMALL_ANGLE_DEG) },
  { id: 'time', title: 'Release it and time 10 complete oscillations', hints: ['One oscillation is there and back again.', 'Start timing as the bob passes the lowest point.', 'Timing many swings shrinks the effect of your reaction time.', 'Choose "Release", then "Time 10 oscillations".'], done: (s) => s.measurements.some((m) => m.instrument === 'stopwatch' && (m.oscillations ?? 0) >= 10) },
  { id: 'record', title: 'Record the length to the centre of the bob and the time', hints: ['Which length goes in the notebook?', 'Add the bob’s radius to the string length.', 'L = string length + radius; the time is for 10 oscillations.', 'Open the Notebook and fill in Length 1 and Time 1.'], done: (s) => completePairs(s).length >= 1 },
  { id: 'repeat', title: 'Repeat for at least five lengths across at least 0.5 m', hints: ['One point does not make a graph.', 'Shorten the string in steps, for example 1.0, 0.8, 0.6, 0.4 and 0.2 m.', 'A wide range of lengths gives a reliable gradient.', 'Stop the pendulum, set a new length, measure, time and record. Repeat.'],
    done: (s) => { const d = completePairs(s); return d.length >= 5 && Math.max(...d.map((p) => p.L!)) - Math.min(...d.map((p) => p.L!)) >= 0.5; } },
  { id: 'stop', title: 'Stop the pendulum and write up your results', hints: ['Leave the apparatus safe.', 'Catch the bob gently.', 'A swinging bob can knock over glassware.', 'Choose "Stop the pendulum", then "Write up results".'], done: (s) => !s.swinging && completePairs(s).length >= 5 },
];

/** The notebook fields, in pairs, for rendering. */
export const NOTEBOOK_FIELDS = DATA_KEYS;

/** Least-squares straight line y = slope·x + intercept, or null with fewer than two distinct x values. */
export function fitLine(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length; if (n < 2) return null;
  const mx = points.reduce((a, p) => a + p.x, 0) / n, my = points.reduce((a, p) => a + p.y, 0) / n;
  const sxx = points.reduce((a, p) => a + (p.x - mx) ** 2, 0); if (sxx === 0) return null;
  const slope = points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  return { slope, intercept: my - slope * mx };
}
