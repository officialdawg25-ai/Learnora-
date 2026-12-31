import { describe, expect, it } from 'vitest';
import type { AnyLinearExperiment } from './experiment';
import { replayWith } from './experiment';
import { COLLISION } from './collision';
import { DOPPLER } from './doppler';
import { FIRSTLAW } from './firstlaw';
import { PROJECTILE } from './projectile';
import { THIRDLAW } from './thirdlaw';
import { VERTICAL } from './vertical';
import { longest } from '../ui/MotionPanel';

/** Works through a practical with its own action ids, recording each run as the learner's button does. */
function work(exp: AnyLinearExperiment, seed: number, script: (string | [string, number])[]) {
  let s = exp.create(seed); const log: unknown[] = []; const run = (a: unknown) => { const r = exp.step(s, a); const bad = r.events.find((e) => e.kind === 'refused'); expect(bad, JSON.stringify([a, bad])).toBeUndefined(); s = r.state; log.push(a); return r.events; };
  for (const step of script) {
    if (step === 'predict') { run(exp.predict!.build(Object.fromEntries(exp.predict!.fields.map((f) => [f.key, 0.2])))); continue; }
    const [raw, v] = Array.isArray(step) ? step : [step, 0], id = raw.replace('!', ''); // '!' runs without recording
    const a = exp.actions(s).find((x) => x.id === id); expect(a, `${exp.id} offers ${id}`).toBeTruthy();
    const got = run(a!.build(v)).flatMap((e) => (e.kind === 'measurement' ? [e.measurement] : [])); for (const m of got) expect(exp.describe(m)).not.toBe('');
    const q = got.length && a!.primary && raw === id ? exp.quick(s, got) : null; if (q) q.records.forEach((r) => run(exp.recordAction(r.key, r.value)));
  }
  expect(replayWith(exp, seed, log)).toEqual(s); return s;
}
const SCRIPTS: Record<string, { exp: AnyLinearExperiment; script: (string | [string, number])[]; truth: (s: { tempC: number }) => number; within: number }> = {
  'PL-12': { exp: PROJECTILE, truth: () => 9.81, within: 0.03, script: ['launch', ['angle', 30], 'launch', ['angle', 60], 'launch', ['speed', 4], ['angle', 30], 'launch', ['angle', 45], 'launch', ['angle', 60], 'launch', 'ball', '!launch'] },
  'PL-13': { exp: VERTICAL, truth: () => 9.81, within: 0.03, script: ['launch', ['speed', 2], 'launch', ['speed', 4], 'launch', ['speed', 5], 'launch', ['speed', 6], 'launch'] },
  'PL-14': { exp: FIRSTLAW, truth: () => 1, within: 0.01, script: [['push', 3], ['air', 2], ['push', 5], ['air', 3], ['push', 4], ['push', 5], ['air', 5], ['push', 1], ['push', 2], ['push', 3], ['push', 4], ['push', 5]] },
  'PL-15': { exp: THIRDLAW, truth: () => -1, within: 0.02, script: [['release', 1], ['release', 5], 'join', ['release', 3], 'add-B', 'add-B', 'add-B', ['release', 2], ['release', 4]] },
  'PL-16': { exp: COLLISION, truth: () => 1, within: 0.05, script: ['weigh-A', 'weigh-B', 'predict', ['launch', 3], 'predict', ['launch', 5], 'pads-velcro', ['launch', 4], ['speed-b', -2], ['launch', 5], 'pads-spring', 'add-A', 'add-A', 'weigh-A', ['launch', 5]] },
  'PL-17': { exp: DOPPLER, truth: (s) => 331.3 + 0.606 * s.tempC, within: 0.03, script: ['pass', ['source-speed', 30], 'pass', ['source-speed', 45], 'pass', ['source-speed', 70], 'pass', ['listener-speed', 10], 'pass'] },
};
describe('Motion practicals, worked from start to report', () => {
  for (const [id, { exp, script, truth, within }] of Object.entries(SCRIPTS)) it(`${id}: careful work earns every mark, ticks every step and gives the true value`, () => {
    for (const seed of [1, 7, 42, 99, 1234]) {
      const s = work(exp, seed, script), c = exp.check(s, null); expect(c.expected).not.toBeNull(); const t = truth(s); expect(Math.abs(c.expected! - t) / Math.abs(t), `${id} seed ${seed}: ${c.expected}`).toBeLessThan(within);
      const all = exp.rubric(s, c.expected); expect(all.filter((r) => r.awarded !== r.marks)).toEqual([]); expect(exp.rubric(s, c.expected! * 1.2).some((r) => r.awarded === 0)).toBe(true);
      expect(exp.steps.filter((x) => !x.done(s)).map((x) => x.id)).toEqual([]); expect(exp.graph(s).fit).toBeTruthy(); expect(exp.graph(s).series.some((x) => x.points.length >= 5)).toBe(true);
    }
    const fresh = exp.create(5); expect(exp.motion!(fresh)).toBeNull(); expect(exp.rubric(fresh, null).every((r) => r.awarded === 0)).toBe(true); expect(exp.steps.every((x) => !x.done(fresh))).toBe(true);
  });
  for (const [id, { exp, script }] of Object.entries(SCRIPTS)) it(`${id}: every frame of the viewer is finite and stays in the picture`, () => {
    const m = exp.motion!(work(exp, 3, script))!; expect(m.duration).toBeGreaterThan(0.05); expect(m.duration).toBeLessThan(20); expect(Object.keys(longest(m)).length).toBeGreaterThan(0);
    for (let i = 0; i <= 50; i++) { const f = m.at((m.duration * i) / 50); expect(f.note.length).toBeGreaterThan(20); for (const b of f.bodies) { for (const v of [b.x, b.y, ...b.arrows.flatMap((a) => [a.x, a.y])]) expect(Number.isFinite(v)).toBe(true); expect(b.x).toBeGreaterThanOrEqual(m.world.x0 - 1e-6); expect(b.x).toBeLessThanOrEqual(m.world.x1 + 1e-6); expect(b.y).toBeLessThanOrEqual(m.world.y1); } for (const [, v] of f.facts) expect(v).not.toMatch(/NaN|Infinity/); }
    for (const q of m.stops!) expect(q.t).toBeLessThanOrEqual(m.duration + 1e-9);
  });
});
