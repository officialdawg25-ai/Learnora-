import { describe, expect, it } from 'vitest';
import { FUSE_A, NOMINAL_R, R_AMMETER, R_SUPPLY, R_VOLTMETER, createOhmLab, meterDisplays, solve, stepOhm, type OAction } from './ohm';
import { stateHash } from './common';

const run = (seed: number, actions: OAction[]) => { let s = createOhmLab(seed); const ev = []; for (const a of actions) { const r = stepOhm(s, a); s = r.state; ev.push(...r.events); } return { s, ev }; };
const correct: OAction[] = [{ type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'parallel' }];

describe('Ohm engine', () => {
  it('keeps the resistor within its ±5 % tolerance', () => { for (let seed = 1; seed < 300; seed++) expect(Math.abs(createOhmLab(seed).R - NOMINAL_R) / NOMINAL_R).toBeLessThanOrEqual(0.05); });
  it('solves the correct circuit exactly', () => {
    const { s } = run(4, [...correct, { type: 'set-voltage', volts: 5 }, { type: 'switch', on: true }]);
    const E = 5 * s.supplyGain; const Rp = 1 / (1 / s.R + 1 / R_VOLTMETER); const I = E / (R_SUPPLY + R_AMMETER + Rp);
    const x = solve(s); expect(x.ammeterA).toBeCloseTo(I, 12); expect(x.voltmeterV).toBeCloseTo(I * Rp, 12);
    // V/I from the meters' true values is R in parallel with the voltmeter: low by about R/R_V = 0.001 %.
    expect(Math.abs(x.voltmeterV / x.ammeterA - s.R) / s.R).toBeLessThan(2e-5);
  });
  it('a voltmeter in series passes almost no current and reads nearly the supply', () => {
    const { s } = run(4, [{ type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'series' }, { type: 'set-voltage', volts: 6 }, { type: 'switch', on: true }]);
    const x = solve(s); expect(x.ammeterA).toBeLessThan(1e-6); expect(x.voltmeterV / x.emf).toBeGreaterThan(0.9999);
    expect(meterDisplays(s).mA).toBe(0);
  });
  it('an ammeter across the resistor blows its fuse, and then reads zero until replaced', () => {
    const { s, ev } = run(4, [{ type: 'wire-ammeter', placement: 'parallel' }, { type: 'wire-voltmeter', placement: 'parallel' }, { type: 'set-voltage', volts: 2 }, { type: 'switch', on: true }]);
    expect(s.fuseOk).toBe(false); expect(ev.some((e) => e.kind === 'notice' && /fuse blew/.test(e.text))).toBe(true);
    expect(solve(s).ammeterA).toBe(0);
    // Below the fuse rating (E small), the shunted ammeter carries most of the current.
    const low = run(4, [{ type: 'wire-ammeter', placement: 'parallel' }, { type: 'set-voltage', volts: 0.1 }, { type: 'switch', on: true }]).s;
    expect(low.fuseOk).toBe(true); expect(solve(low).ammeterA).toBeLessThan(FUSE_A); expect(solve(low).ammeterA).toBeGreaterThan(solve(low).resistorA * 50);
    const fixed = run(4, [{ type: 'wire-ammeter', placement: 'parallel' }, { type: 'set-voltage', volts: 2 }, { type: 'switch', on: true }, { type: 'replace-fuse' }, { type: 'switch', on: false }, { type: 'replace-fuse' }]).s;
    expect(fixed.fuseOk).toBe(true);
  });
  it('flags running the resistor above its 0.5 W rating', () => {
    expect(run(4, [...correct, { type: 'set-voltage', volts: 6 }, { type: 'switch', on: true }]).s.overRated).toBe(false);
    const hot = run(4, [...correct, { type: 'set-voltage', volts: 9 }, { type: 'switch', on: true }]);
    expect(hot.s.overRated).toBe(true); expect(hot.ev.some((e) => e.kind === 'notice' && /rating/.test(e.text))).toBe(true);
  });
  it('meter readings are within calibration plus one digit of the truth', () => {
    for (let seed = 1; seed < 200; seed++) {
      const { s } = run(seed, [...correct, { type: 'set-voltage', volts: 4 }, { type: 'switch', on: true }, { type: 'read' }]);
      const [a, v] = s.measurements;
      expect(Math.abs(a.displayedValue - a.trueValue)).toBeLessThanOrEqual(a.trueValue * 0.008 + 0.15 + 1e-9);
      expect(Math.abs(v.displayedValue - v.trueValue)).toBeLessThanOrEqual(v.trueValue * 0.005 + 0.015 + 1e-9);
    }
  });
  it('refuses rewiring while switched on, and is deterministic', () => {
    const { ev } = run(1, [{ type: 'switch', on: true }, { type: 'wire-ammeter', placement: 'series' }, { type: 'set-voltage', volts: 20 }, { type: 'read' }]);
    expect(ev.filter((e) => e.kind === 'refused')).toHaveLength(3);
    const acts: OAction[] = [...correct, { type: 'set-voltage', volts: 3 }, { type: 'switch', on: true }, { type: 'read' }];
    expect(stateHash(run(7, acts).s)).toBe(stateHash(run(7, acts).s));
  });
});
