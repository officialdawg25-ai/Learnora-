import { describe, expect, it } from 'vitest';
import { BOB_DIAMETER_M, G_LOCAL, createPendulumLab, durationOf, pendulumHash, period, replayPendulum, stepPendulum, type PAction, type PState } from './pendulum';

/** Exact large-amplitude period ratio T/T0 = 1 / AGM(1, cos(θ0/2)), computed independently of the engine's series. */
function exactRatio(deg: number): number {
  let a = 1, b = Math.cos((deg * Math.PI) / 360);
  for (let i = 0; i < 30; i++) { const an = (a + b) / 2; b = Math.sqrt(a * b); a = an; }
  return 1 / a;
}
const run = (seed: number, acts: PAction[]) => { let s = createPendulumLab(seed); const all = []; for (const a of acts) { const r = stepPendulum(s, a); s = r.state; all.push(...r.events); } return { s, all }; };

describe('pendulum physics (reference values)', () => {
  it('small-angle period of a 1 m pendulum is 2π√(L/g)', () => {
    expect(period(1, 0)).toBeCloseTo(2 * Math.PI * Math.sqrt(1 / 9.81), 12);
    expect(period(1, 0)).toBeCloseTo(2.006067, 5);
  });
  it('finite-amplitude series matches the exact elliptic-integral period', () => {
    for (const [deg, tol] of [[5, 1e-9], [10, 1e-8], [20, 1e-6], [30, 1e-5], [40, 5e-5]] as const) {
      expect(Math.abs(period(1, deg) / period(1, 0) - exactRatio(deg))).toBeLessThan(tol);
    }
    expect(period(1, 30) / period(1, 0)).toBeCloseTo(1.01741, 5);
  });
  it('T² is proportional to L, with slope 4π²/g', () => {
    const k = period(0.8, 0) ** 2 / 0.8;
    expect(k).toBeCloseTo((4 * Math.PI ** 2) / G_LOCAL, 10);
    expect(period(0.3, 0) ** 2 / 0.3).toBeCloseTo(k, 10);
  });
  it('light damping only changes the time through the shrinking amplitude', () => {
    const d = durationOf(10, 0.5, 8, 0);
    expect(d).toBeLessThan(10 * period(0.5, 8));
    expect(d).toBeGreaterThan(10 * period(0.5, 0));
  });
});

describe('pendulum engine', () => {
  const routine: PAction[] = [{ type: 'measure-diameter' }, { type: 'set-length', lengthM: 0.6 }, { type: 'measure-length' }, { type: 'pull', angleDeg: 8 }, { type: 'release' }, { type: 'time', oscillations: 10 }, { type: 'stop' }];

  it('is deterministic: same seed and actions give the same state', () => {
    expect(pendulumHash(replayPendulum(42, routine))).toBe(pendulumHash(replayPendulum(42, routine)));
    expect(pendulumHash(replayPendulum(42, routine))).not.toBe(pendulumHash(replayPendulum(43, routine)));
  });

  it('the timing comes from the physics of the actual length and amplitude, plus reaction time', () => {
    const { s } = run(7, routine);
    const t = s.measurements.find((m) => m.instrument === 'stopwatch')!;
    const L = s.stringM + BOB_DIAMETER_M / 2;
    expect(t.trueValue).toBeGreaterThan(10 * period(L, 0));
    expect(Math.abs(t.displayedValue - t.trueValue)).toBeLessThan(0.43); // bounded normal, 6σ
    expect(Math.abs(s.stringM - 0.6)).toBeLessThanOrEqual(0.002);
    const rule = s.measurements.find((m) => m.instrument === 'metre-rule')!;
    expect(Math.abs(rule.displayedValue - s.stringM)).toBeLessThan(0.0036);
    expect(Math.round(rule.displayedValue * 1000)).toBe(rule.displayedValue * 1000);
  });

  it('stopwatch error has mean about 0 and spread about 0.07 s over many attempts', () => {
    const errs: number[] = [];
    for (let seed = 1; seed <= 400; seed++) { const t = run(seed, routine).s.measurements.find((m) => m.instrument === 'stopwatch')!; errs.push(t.displayedValue - t.trueValue); }
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    const sd = Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / (errs.length - 1));
    expect(Math.abs(mean)).toBeLessThan(0.012);
    expect(sd).toBeGreaterThan(0.055); expect(sd).toBeLessThan(0.085);
  });

  it('refuses what cannot be done, without changing the apparatus', () => {
    const s0 = createPendulumLab(1);
    const cases: [PAction, RegExp][] = [
      [{ type: 'time', oscillations: 10 }, /Release/], [{ type: 'release' }, /Pull/], [{ type: 'stop' }, /not swinging/],
      [{ type: 'set-length', lengthM: 2 }, /between/], [{ type: 'pull', angleDeg: 60 }, /between/], [{ type: 'record', key: 'x', value: 1 }, /not a field/],
    ];
    for (const [a, re] of cases) { const r = stepPendulum(s0, a); expect(r.events[0]).toMatchObject({ kind: 'refused' }); expect((r.events[0] as { reason: string }).reason).toMatch(re); expect(r.state.stringM).toBe(s0.stringM); }
    const swinging = run(1, [{ type: 'pull', angleDeg: 5 }, { type: 'release' }]).s;
    expect(stepPendulum(swinging, { type: 'set-length', lengthM: 0.5 }).events[0]).toMatchObject({ kind: 'refused' });
  });

  it('a large release angle gives a notice and a longer measured period', () => {
    const small = run(3, [{ type: 'set-length', lengthM: 0.8 }, { type: 'pull', angleDeg: 5 }, { type: 'release' }, { type: 'time', oscillations: 20 }]);
    const large = run(3, [{ type: 'set-length', lengthM: 0.8 }, { type: 'pull', angleDeg: 35 }, { type: 'release' }, { type: 'time', oscillations: 20 }]);
    expect(large.all.some((e) => e.kind === 'notice')).toBe(true);
    const tt = (st: PState) => st.measurements.find((m) => m.instrument === 'stopwatch')!.trueValue;
    expect(tt(large.s) / tt(small.s)).toBeGreaterThan(1.015);
  });

  it('records are permanent; a correction is a new record', () => {
    let s = run(1, [{ type: 'record', key: 'L-1', value: 0.61 }]).s;
    s = stepPendulum(s, { type: 'record', key: 'L-1', value: 0.612, corrects: s.records[0].seq }).state;
    expect(s.records.map((r) => r.value)).toEqual([0.61, 0.612]);
    expect(stepPendulum(s, { type: 'record', key: 't-1', value: 15, corrects: 999 }).events[0]).toMatchObject({ kind: 'refused' });
  });
});
