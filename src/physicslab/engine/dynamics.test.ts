import { describe, expect, it } from 'vitest';
import { flight, WORLDS, type Shot } from './flight';
import { createProjectileLab, stepProjectile } from './projectile';
import { createVerticalLab, stepVertical } from './vertical';
import { coast, createFirstLab, stepFirst } from './firstlaw';
import { createThirdLab, pairAt, PULSE_S, stepThird } from './thirdlaw';
import { collide, createCollisionLab, stepCollision } from './collision';
import { createDopplerLab, hearing, heard, passTime, places, stepDoppler, type DRun } from './doppler';
import type { LEvent } from './common';

const readings = (e: LEvent[]) => Object.fromEntries(e.flatMap((x) => (x.kind === 'measurement' ? [[x.measurement.quantity, x.measurement]] : [])));
const g = WORLDS.earth.g, base: Shot = { v: 3, deg: 40, h: 0, g, ball: 'steel', air: false, wind: 0 };

describe('Flight of a ball', () => {
  it('matches the textbook results without air', () => {
    const f = flight(base), th = (40 * Math.PI) / 180; expect(f.range).toBeCloseTo((9 * Math.sin(2 * th)) / g, 12); expect(f.T).toBeCloseTo((6 * Math.sin(th)) / g, 12); expect(f.top.y).toBeCloseTo((3 * Math.sin(th)) ** 2 / (2 * g), 12);
    expect(flight({ ...base, deg: 50 }).range).toBeCloseTo(f.range, 12); for (const t of [0, 0.1, 0.3]) { expect(f.at(t).vx).toBeCloseTo(3 * Math.cos(th), 12); expect(f.at(t).ay).toBe(-g); }
    const flat = flight({ ...base, deg: 0, h: 0.3 }); expect(flat.T).toBeCloseTo(Math.sqrt(0.6 / g), 12);
  });
  it('the numerical solution agrees with the exact one when the air is made negligible, and drag loses energy', () => {
    const heavy = flight({ ...base, air: true }), f = flight(base); expect(Math.abs(heavy.range - f.range) / f.range).toBeLessThan(0.02); expect(heavy.range).toBeLessThan(f.range);
    const light = flight({ ...base, air: true, ball: 'table-tennis' }); expect(light.range).toBeLessThan(heavy.range); const E = (t: number) => { const p = light.at(t); return 0.5 * (p.vx ** 2 + p.vy ** 2) + g * p.y; }; for (let t = 0; t < light.T - 0.02; t += 0.02) expect(E(t + 0.02)).toBeLessThan(E(t));
    expect(light.at(light.T).y).toBeCloseTo(0, 6); expect(light.at(light.top.t).vy).toBeCloseTo(0, 3);
  });
  it('a dropped ball approaches the terminal speed √(2mg/ρCdA)', () => { const f = flight({ v: 0, deg: 0, h: 60, g, ball: 'table-tennis', air: true, wind: 0 }); const vt = Math.sqrt((2 * 0.0027 * g) / (1.2 * 0.47 * Math.PI * 0.02 ** 2)); expect(-f.at(f.T).vy).toBeCloseTo(vt, 2); });
  it('wind carries the ball its own way', () => { const s: Shot = { ...base, air: true, ball: 'table-tennis' }; expect(flight({ ...s, wind: 4 }).range).toBeGreaterThan(flight(s).range); expect(flight({ ...s, wind: -4 }).range).toBeLessThan(flight(s).range); });
  it('goes further on Mars and the Moon in proportion to 1/g', () => { expect(flight({ ...base, g: WORLDS.moon.g }).range / flight(base).range).toBeCloseTo(g / 1.62, 9); });
});
describe('Launchers', () => {
  it('readings are close to the flight, and the lab refuses what cannot be done', () => {
    let s = createProjectileLab(4); expect(stepProjectile(s, { type: 'angle', deg: 95 }).events[0].kind).toBe('refused'); s = stepProjectile(s, { type: 'speed', setting: 4 }).state; const r = stepProjectile(s, { type: 'launch' }), m = readings(r.events);
    for (const q of ['launch speed', 'time of flight', 'range', 'greatest height']) expect(Math.abs(m[q].displayedValue - m[q].trueValue)).toBeLessThan(0.02); expect(m.range.trueValue).toBeCloseTo(flight(r.state.run!.shot).range, 12);
    s = stepProjectile(s, { type: 'angle', deg: 0 }).state; expect(stepProjectile(s, { type: 'launch' }).events[0].kind).toBe('refused'); expect(stepProjectile(stepProjectile(s, { type: 'air', on: false }).state, { type: 'wind', ms: 3 }).events[0].kind).toBe('refused');
  });
  it('straight up: v² = 2gH, the ball returns at almost its launch speed, and it stops for an instant with a = g', () => {
    let s = createVerticalLab(9); s = stepVertical(s, { type: 'air', on: false }).state; const r = stepVertical(stepVertical(s, { type: 'speed', setting: 5 }).state, { type: 'launch' }), m = readings(r.events), f = flight(r.state.run!.shot);
    expect(m['greatest height'].trueValue).toBeCloseTo(m['launch speed'].trueValue ** 2 / (2 * g), 10); expect(m['return speed'].trueValue).toBeCloseTo(m['launch speed'].trueValue, 10); const top = f.at(f.top.t); expect(top.vy).toBeCloseTo(0, 10); expect(top.ay).toBe(-g); expect(top.x).toBe(0);
  });
});
describe('Newton’s first and third laws', () => {
  it('with full air the glider keeps its speed; with less it loses it, by v² = u² − 2μgd', () => {
    let s = createFirstLab(3); const go = (air: number, k: number) => { const r = stepFirst(stepFirst(s, { type: 'air', setting: air }).state, { type: 'push', strength: k }); s = r.state; return readings(r.events); };
    const full = go(5, 4); expect(full['speed at gate 2'].trueValue / full['speed at gate 1'].trueValue).toBeGreaterThan(0.99); const less = go(3, 4); expect(less['speed at gate 1'].trueValue ** 2 - less['speed at gate 2'].trueValue ** 2).toBeCloseTo(2 * s.mu[3] * g * 0.6, 10);
    expect(Object.keys(go(0, 1))).toHaveLength(0); const c = coast(s.run!, 99); expect(c.v).toBe(0); expect(c.a).toBe(0);
  });
  it('the two forces are equal and opposite at every moment, whatever the masses; momentum stays zero', () => {
    let s = createThirdLab(5); for (let i = 0; i < 3; i++) s = stepThird(s, { type: 'add', on: 'B' }).state; for (const join of ['spring', 'band'] as const) { if (s.join !== join) s = stepThird(s, { type: 'join', join }).state; const r = stepThird(s, { type: 'release', strength: 3 }); s = r.state; const m = readings(r.events); expect(m['force on A'].trueValue).toBe(-m['force on B'].trueValue); expect(Math.sign(m['force on B'].trueValue)).toBe(join === 'spring' ? 1 : -1);
      for (const t of [0.02, 0.05, 0.12, 0.5]) { const p = pairAt(s.run!, t); expect(p.FA).toBe(-p.FB); expect(s.run!.mA * p.vA + s.run!.mB * p.vB).toBeCloseTo(0, 12); expect((pairAt(s.run!, t + 1e-6).xB - pairAt(s.run!, t - 1e-6).xB) / 2e-6).toBeCloseTo(p.vB, 5); } }
    expect(pairAt(s.run!, PULSE_S.band + 0.1).FB).toBe(0);
  });
});
describe('Collisions', () => {
  it('conserve momentum for every restitution, and kinetic energy only when e = 1', () => {
    for (let i = 0; i < 200; i++) { const mA = 0.2 + (i % 7) * 0.05, mB = 0.2 + (i % 5) * 0.06, uA = 0.1 + (i % 9) * 0.07, uB = -0.5 + (i % 11) * 0.05; for (const e of [0, 0.5, 1]) { const { vA, vB } = collide(mA, mB, uA, uB, e); expect(mA * vA + mB * vB).toBeCloseTo(mA * uA + mB * uB, 12); const k = (a: number, b: number) => 0.5 * mA * a * a + 0.5 * mB * b * b; if (e === 1) expect(k(vA, vB)).toBeCloseTo(k(uA, uB), 12); else if (Math.abs(uA - uB) > 1e-9) expect(k(vA, vB)).toBeLessThan(k(uA, uB)); if (e === 0) expect(vA).toBeCloseTo(vB, 12); } }
  });
  it('equal masses swap velocities in an elastic collision', () => { const { vA, vB } = collide(0.2, 0.2, 0.5, -0.3, 1); expect(vA).toBeCloseTo(-0.3, 12); expect(vB).toBeCloseTo(0.5, 12); });
  it('keeps the prediction with its own run only, and refuses gliders that never meet', () => {
    let s = createCollisionLab(2); s = stepCollision(s, { type: 'predict', vA: 0, vB: 0.4 }).state; s = stepCollision(s, { type: 'launch', step: 3 }).state; expect(s.run!.predicted).toEqual({ vA: 0, vB: 0.4 }); s = stepCollision(s, { type: 'launch', step: 3 }).state; expect(s.run!.predicted).toBeNull(); s = stepCollision(s, { type: 'speed-b', step: 3 }).state; expect(stepCollision(s, { type: 'launch', step: 3 }).events[0].kind).toBe('refused');
  });
});
describe('Doppler effect', () => {
  const r: DRun = { id: 1, fs: 800, vs: 30, vL: 0, off: 10, v: 343 };
  it('matches fL = fs(v ± vL)/(v ∓ vs) far away, and the siren’s own pitch when nothing moves', () => {
    expect(heard(r, true)).toBeCloseTo((800 * 343) / 313, 10); expect(heard(r, false)).toBeCloseTo((800 * 343) / 373, 10); expect(heard({ ...r, vs: 0 }, true)).toBe(800); expect(hearing(r, -500).hz).toBeCloseTo(heard(r, true), 3); expect(hearing(r, 900).hz).toBeCloseTo(heard(r, false), 2); expect(hearing({ ...r, vL: 10 }, -500).hz).toBeCloseTo(heard({ ...r, vL: 10 }, true), 3);
  });
  it('the frequency heard equals the rate at which wavefronts reach the listener', () => {
    const q = { ...r, vL: 6 }, arrive = (te: number) => { const S = places(q, te); let t = te; for (let i = 0; i < 200; i++) t = te + Math.hypot(places(q, t).xl - S.xs, q.off) / q.v; return t; };
    for (const te of [1, 4.6, 5, 8]) { const a = arrive(te), b = arrive(te + 1 / q.fs); expect(1 / (b - a)).toBeCloseTo(hearing(q, (a + b) / 2).hz, 1); }
  });
  it('falls steadily through the pass', () => { let was = Infinity; for (let t = 0; t <= passTime(r); t += 0.1) { const f = hearing(r, t).hz; expect(f).toBeLessThanOrEqual(was + 1e-9); was = f; } });
  it('gives one reading at rest and two for a pass; a siren that never catches up is refused', () => { let s = createDopplerLab(1); expect(stepDoppler(s, { type: 'pass' }).state.measurements).toHaveLength(2); s = stepDoppler(s, { type: 'source-speed', ms: 0 }).state; expect(stepDoppler(s, { type: 'pass' }).state.measurements).toHaveLength(1); s = stepDoppler(s, { type: 'listener-speed', ms: -5 }).state; expect(stepDoppler(s, { type: 'pass' }).events[0].kind).toBe('refused'); });
});
