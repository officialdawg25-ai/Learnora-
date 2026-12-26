import { describe, expect, it } from 'vitest';
import { BOB_DIAMETER_M, G_LOCAL, createPendulumLab, period, stepPendulum, type PAction, type PState } from '../engine/pendulum';
import { PL01_STEPS, checkG, fitThroughOrigin, gFromData, pendulumGraph, pendulumRubric } from './analysis';

const play = (seed: number, acts: PAction[]) => { let s = createPendulumLab(seed); for (const a of acts) s = stepPendulum(s, a).state; return s; };

/** A careful learner: for each length, measure, add the radius, time 10 small swings, record. */
function careful(seed: number, lengths = [1.0, 0.8, 0.6, 0.4, 0.25]): PState {
  let s = play(seed, [{ type: 'measure-diameter' }]);
  lengths.forEach((L, i) => {
    for (const a of [{ type: 'set-length', lengthM: L }, { type: 'measure-length' }] as PAction[]) s = stepPendulum(s, a).state;
    const rule = s.measurements[s.measurements.length - 1].displayedValue;
    for (const a of [{ type: 'pull', angleDeg: 6 }, { type: 'release' }, { type: 'time', oscillations: 10 }] as PAction[]) s = stepPendulum(s, a).state;
    const t = s.measurements[s.measurements.length - 1].displayedValue;
    for (const a of [{ type: 'record', key: `L-${i + 1}`, value: Number((rule + BOB_DIAMETER_M / 2).toFixed(4)) }, { type: 'record', key: `t-${i + 1}`, value: t }, { type: 'stop' }] as PAction[]) s = stepPendulum(s, a).state;
  });
  return s;
}

describe('pendulum analysis', () => {
  it('fit through the origin recovers an exact gradient', () => {
    expect(fitThroughOrigin([{ x: 1, y: 4 }, { x: 2, y: 8 }, { x: 0.5, y: 2 }])).toBeCloseTo(4, 12);
    expect(fitThroughOrigin([{ x: 1, y: 4 }])).toBeNull();
  });

  it('noise-free small-angle data gives g exactly', () => {
    let s = createPendulumLab(1);
    [0.3, 0.5, 0.7, 0.9].forEach((L, i) => {
      s = stepPendulum(s, { type: 'record', key: `L-${i + 1}`, value: L }).state;
      s = stepPendulum(s, { type: 'record', key: `t-${i + 1}`, value: 10 * period(L, 0) }).state;
    });
    expect(gFromData(s)).toBeCloseTo(G_LOCAL, 9);
  });

  it('a careful simulated learner finds g within 1.5 % of the local value, across seeds', () => {
    for (const seed of [2, 5, 11, 99, 1234]) {
      const g = gFromData(careful(seed))!;
      expect(Math.abs(g - G_LOCAL) / G_LOCAL).toBeLessThan(0.015);
    }
  });

  it('the graph plots only recorded pairs, with a labelled calculated line', () => {
    const s = careful(3);
    const spec = pendulumGraph(s);
    expect(spec.series[0].points).toHaveLength(5);
    expect(spec.scatter).toBe(true);
    expect(spec.fit?.label).toMatch(/calculated from your points/);
    const half = stepPendulum(createPendulumLab(1), { type: 'record', key: 'L-1', value: 0.5 }).state;
    expect(pendulumGraph(half).series[0].points).toHaveLength(0);
  });

  it('g is judged against the learner’s own data, not the textbook value', () => {
    const s = careful(4); const own = gFromData(s)!;
    expect(checkG(s, Number(own.toFixed(2))).ok).toBe(true);
    expect(checkG(s, 9.0).ok).toBe(false);
    expect(checkG(createPendulumLab(1), 9.81).ok).toBeNull();
  });

  it('rubric rewards good technique and spots the missing radius and a large angle', () => {
    const good = careful(6); const r = pendulumRubric(good, Number(gFromData(good)!.toFixed(2)));
    expect(r.reduce((a, x) => a + x.awarded, 0)).toBe(r.reduce((a, x) => a + x.marks, 0));
    // No radius added, and a 30° swing:
    let s = play(6, [{ type: 'set-length', lengthM: 0.9 }, { type: 'measure-length' }]);
    const rule = s.measurements[0].displayedValue;
    for (const a of [{ type: 'pull', angleDeg: 30 }, { type: 'release' }, { type: 'time', oscillations: 10 }] as PAction[]) s = stepPendulum(s, a).state;
    s = stepPendulum(s, { type: 'record', key: 'L-1', value: rule }).state;
    s = stepPendulum(s, { type: 'record', key: 't-1', value: s.measurements[s.measurements.length - 1].displayedValue }).state;
    const bad = pendulumRubric(s, null);
    expect(bad.find((x) => x.id === 'radius')!.awarded).toBe(0);
    expect(bad.find((x) => x.id === 'small')!.awarded).toBe(0);
  });

  it('guide steps tick off as the careful learner works', () => {
    const s = careful(8);
    expect(PL01_STEPS.map((st) => st.done(s))).toEqual(PL01_STEPS.map(() => true));
    expect(PL01_STEPS.map((st) => st.done(createPendulumLab(1))).some(Boolean)).toBe(false);
  });
});
