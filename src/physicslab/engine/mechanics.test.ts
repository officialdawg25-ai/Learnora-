import { describe, expect, it } from 'vitest';
import type { AnyLinearExperiment } from '../learning/experiment';
import { NEWTON, massFromData } from '../learning/newton';
import { FRICTION, muFromData } from '../learning/friction';
import { MOMENTUM, ratioFromData as momentumRatio } from '../learning/momentum';
import { ENERGY, lineFromData } from '../learning/energy';
import { POWER, pFromData } from '../learning/power';
import { REFRACTION, nFromData } from '../learning/refraction';
import { NETWORKS_EXP, ratioFromData as networksRatio } from '../learning/networks';
import { hangerTotalKg, residualMs2, trolleyTotalKg } from './newton';
import { createRefractionLab, exitDeg, refractedDeg, stepRefraction } from './refraction';
import { stateHash } from './common';

/** A learner session driven only by what the instruments display. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function session(exp: AnyLinearExperiment, seed: number) {
  let s = exp.create(seed); const events: { kind: string }[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const act = (a: any) => { const r = exp.step(s, a); s = r.state; events.push(...r.events); return r.events; };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const readRecord = (a: any) => { const ev = act(a); const m = ev.filter((e) => e.kind === 'measurement').map((e) => (e as unknown as { measurement: never }).measurement); const q = exp.quick(s, m); if (!q) throw new Error('nothing to record'); for (const r of q.records) act(exp.recordAction(r.key, r.value)); return q; };
  const full = (v: number) => exp.rubric(s, v).every((r) => r.awarded === r.marks);
  return { get s() { return s; }, act, readRecord, full, events };
}
const stats = (errs: number[]) => ({ worst: Math.max(...errs), mean: errs.reduce((a, e) => a + e, 0) / errs.length });

describe('PL-05 Newton’s second law', () => {
  const careful = (seed: number) => {
    const L = session(NEWTON, seed); L.act({ type: 'unhook' });
    let lo = 0, hi = 40; // bisect the packing on the logger's sign, as a learner does
    for (let k = 0; k < 8; k++) { const mid = Math.round((lo + hi) / 2); L.act({ type: 'raise', mm: mid }); L.act({ type: 'push' }); const a = L.s.measurements.slice(-1)[0].displayedValue; if (Math.abs(a) < 0.008) break; if (a < 0) lo = mid; else hi = mid; }
    L.act({ type: 'hook' });
    for (let k = 0; k <= 10; k++) { L.readRecord({ type: 'release' }); if (k < 10) L.act({ type: 'to-hanger' }); }
    return L;
  };
  it('a careful learner compensates friction and finds M within 2 % (mean under 1 %), with full marks', () => {
    const errs = Array.from({ length: 30 }, (_, i) => { const L = careful(i + 1); const M = massFromData(L.s)!; expect(Math.abs(residualMs2(L.s))).toBeLessThan(0.015); expect(L.full(Number(M.toFixed(3)))).toBe(true); return Math.abs(M - (trolleyTotalKg(L.s) + hangerTotalKg(L.s) + 0.004)) / M; });
    const st = stats(errs); expect(st.worst).toBeLessThan(0.02); expect(st.mean).toBeLessThan(0.01);
  });
  it('taking masses from the bench changes the total mass and loses the mark; no compensation loses another', () => {
    const L = session(NEWTON, 3);
    for (let k = 0; k < 5; k++) { L.readRecord({ type: 'release' }); L.act({ type: 'bench-to-hanger' }); }
    const r = NEWTON.rubric(L.s, 1); expect(r.find((x) => x.id === 'mass')!.awarded).toBe(0); expect(r.find((x) => x.id === 'friction')!.awarded).toBe(0);
  });
});

describe('PL-06 friction', () => {
  it('a careful learner finds μk within 4 % (mean under 1.5 %), with full marks; the starting peak is larger', () => {
    const errs = Array.from({ length: 30 }, (_, i) => {
      const L = session(FRICTION, i + 1); L.act({ type: 'weigh' });
      for (let k = 0; k <= 6; k++) { L.readRecord({ type: 'pull-steady' }); if (k < 6) L.act({ type: 'add-mass' }); }
      const mu = muFromData(L.s)!; expect(L.full(Number(mu.toFixed(3)))).toBe(true); return Math.abs(mu - L.s.muK) / L.s.muK;
    });
    const st = stats(errs); expect(st.worst).toBeLessThan(0.04); expect(st.mean).toBeLessThan(0.015);
    const L = session(FRICTION, 9); L.act({ type: 'pull-start' }); L.act({ type: 'pull-steady' });
    const [peak, slide] = L.s.measurements.map((m: { trueValue: number }) => m.trueValue); expect(peak).toBeGreaterThan(slide * 1.1);
  });
});

describe('PL-07 momentum', () => {
  it('momentum after ≈ momentum before (gradient 0.98–1.00) with the air on; full marks for careful work', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const L = session(MOMENTUM, seed); L.act({ type: 'air', on: true });
      const plan: [number, number, number][] = [[0, 0, 3], [2, 0, 4], [0, 2, 2], [4, 1, 5], [1, 3, 3]];
      for (const [a, b, st] of plan) { while (L.s.addons.A < a) L.act({ type: 'add', glider: 'A' }); while (L.s.addons.A > a) L.act({ type: 'remove', glider: 'A' }); while (L.s.addons.B < b) L.act({ type: 'add', glider: 'B' }); while (L.s.addons.B > b) L.act({ type: 'remove', glider: 'B' });
        L.act({ type: 'weigh', glider: 'A' }); L.act({ type: 'weigh', glider: 'B' }); L.readRecord({ type: 'launch', strength: st }); }
      const k = momentumRatio(L.s)!; expect(k).toBeGreaterThan(0.98); expect(k).toBeLessThan(1.0); expect(L.full(Number(k.toFixed(3)))).toBe(true);
    }
  });
  it('without air the glider never reaches the gates', () => { const L = session(MOMENTUM, 2); L.act({ type: 'launch', strength: 5 }); expect(L.s.measurements).toHaveLength(0); });
});

describe('PL-08 energy', () => {
  it('gradient of ½v² against gh is 1/(1+k) within 2 %, intercept negative; full marks for careful work', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const L = session(ENERGY, seed);
      for (let b = 1; b <= 6; b++) { L.act({ type: 'prop', blocks: b }); L.act({ type: 'measure-height', how: 'vertical' }); L.readRecord({ type: 'release', push: false }); }
      const f = lineFromData(L.s)!; expect(Math.abs(f.slope * (1 + L.s.k) - 1)).toBeLessThan(0.02); expect(f.intercept).toBeLessThan(0); expect(L.full(Number(f.slope.toFixed(3)))).toBe(true);
    }
  });
  it('measuring along the ramp or pushing off loses the technique marks', () => {
    const L = session(ENERGY, 4); for (let b = 1; b <= 5; b++) { L.act({ type: 'prop', blocks: b }); L.act({ type: 'measure-height', how: 'along' }); L.readRecord({ type: 'release', push: true }); }
    const r = ENERGY.rubric(L.s, 1); expect(r.find((x) => x.id === 'vertical')!.awarded).toBe(0); expect(r.find((x) => x.id === 'rest')!.awarded).toBe(0);
  });
});

describe('PL-09 power', () => {
  it('a careful learner finds P within 4 % (mean under 2 %); timing from switch-on loses the mark', () => {
    const errs = Array.from({ length: 30 }, (_, i) => {
      const L = session(POWER, i + 1); for (let p = 1; p <= 7; p++) { L.readRecord({ type: 'time', from: 'marks' }); if (p < 7) L.act({ type: 'add' }); }
      const P = pFromData(L.s)!; expect(L.full(Number(P.toFixed(3)))).toBe(true); return Math.abs(P - L.s.P) / L.s.P;
    });
    const st = stats(errs); expect(st.worst).toBeLessThan(0.04); expect(st.mean).toBeLessThan(0.02);
    const L = session(POWER, 5); for (let p = 0; p < 5; p++) { L.readRecord({ type: 'time', from: 'switch-on' }); L.act({ type: 'add' }); }
    expect(POWER.rubric(L.s, 1).find((x) => x.id === 'marks')!.awarded).toBe(0);
  });
});

describe('PL-10 refraction', () => {
  it('centred: the exit point is at angle r; off centre it is not', () => {
    let s = createRefractionLab(3); s = stepRefraction(s, { type: 'set-angle', deg: 40 }).state;
    expect(exitDeg(s)).toBeCloseTo(refractedDeg(s)!, 9);
    s = stepRefraction(s, { type: 'aim', centred: false }).state; expect(Math.abs(exitDeg(s)! - refractedDeg(s)!)).toBeGreaterThan(1);
  });
  it('a careful learner finds n within 1.5 %, with full marks', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const L = session(REFRACTION, seed); for (const i of [10, 20, 30, 40, 50, 60, 70]) { L.act({ type: 'set-angle', deg: i }); L.readRecord({ type: 'read' }); }
      const n = nFromData(L.s)!; expect(Math.abs(n - L.s.n) / L.s.n).toBeLessThan(0.015); expect(L.full(Number(n.toFixed(3)))).toBe(true);
    }
  });
});

describe('PL-11 resistor networks', () => {
  const build = (L: ReturnType<typeof session>, set: number[], mode: 'series' | 'parallel') => {
    if (L.s.on) L.act({ type: 'switch', on: false });
    for (let i = 0; i < 3; i++) if (L.s.chosen[i] !== set.includes(i)) L.act({ type: 'toggle', r: i });
    if (set.length > 1 && L.s.mode !== mode) L.act({ type: 'connect', mode });
    L.act({ type: 'switch', on: true }); L.readRecord({ type: 'read' });
  };
  it('measured networks agree with the formulas from the learner’s own singles (gradient within 1 % of 1)', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const L = session(NETWORKS_EXP, seed); L.act({ type: 'set-voltage', volts: 2 });
      for (const [set, mode] of [[[0], 'series'], [[1], 'series'], [[2], 'series'], [[0, 1], 'series'], [[1, 2], 'series'], [[0, 1, 2], 'series'], [[0, 1], 'parallel'], [[1, 2], 'parallel'], [[0, 1, 2], 'parallel']] as const) build(L, [...set], mode);
      const k = networksRatio(L.s)!; expect(Math.abs(k - 1)).toBeLessThan(0.01); expect(L.full(Number(k.toFixed(3)))).toBe(true);
    }
  });
  it('6 V across the 47 Ω resistor exceeds its rating; changing the network while on is refused; replay is deterministic', () => {
    const L = session(NETWORKS_EXP, 2); L.act({ type: 'set-voltage', volts: 6 }); L.act({ type: 'switch', on: true }); expect(L.s.overRated).toBe(true);
    expect(L.act({ type: 'toggle', r: 1 }).some((e) => e.kind === 'refused')).toBe(true);
    const run = () => { const M = session(NETWORKS_EXP, 7); M.act({ type: 'set-voltage', volts: 1.5 }); M.act({ type: 'switch', on: true }); M.act({ type: 'read' }); return stateHash(M.s); };
    expect(run()).toBe(run());
  });
});

describe('challenge outcome', () => {
  it('is met only with a correct result and every technique check', async () => {
    const { challengeOutcome } = await import('../learning/challenge');
    // A careful learner's action list, recorded as it is dispatched (the attempt is seed + actions).
    const actions: unknown[] = []; let s = REFRACTION.create(11);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const act = (x: any) => { actions.push(x); s = REFRACTION.step(s, x).state; };
    for (const i of [10, 20, 30, 40, 50, 60]) { act({ type: 'set-angle', deg: i }); const before = s.measurements.length; act({ type: 'read' }); const q = REFRACTION.quick(s, s.measurements.slice(before))!; for (const r of q.records) act(REFRACTION.recordAction(r.key, r.value)); }
    const n = Number(nFromData(s)!.toFixed(3));
    const a = { experimentId: 'PL-10' as const, seed: 11, actions, engineVersion: REFRACTION.engineVersion, g: n, conclusion: '', hints: {}, startedAt: '', savedAt: '', mode: 'challenge' as const };
    expect(challengeOutcome(REFRACTION, { ...a, actions }).met).toBe(true);
    expect(challengeOutcome(REFRACTION, { ...a, actions, g: n * 1.2 }).met).toBe(false);
    const offCentre = [{ type: 'aim', centred: false }, ...actions];
    const o = challengeOutcome(REFRACTION, { ...a, actions: offCentre });
    expect(o.met).toBe(false); expect(o.missing.length).toBeGreaterThan(0);
  });
});
