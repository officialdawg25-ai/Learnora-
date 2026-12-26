import { describe, expect, it } from 'vitest';
import { HOOKE, hookeRows, kFromData } from './hooke';
import { OHM, ohmRows, rFromData } from './ohm';
import { replayWith } from './experiment';
import type { HAction, HState } from '../engine/hooke';
import type { OAction, OState } from '../engine/ohm';
import type { LEvent } from '../engine/common';

/** A careful learner: reads at rest and records what the instruments show, through the quick record. */
function careful<S extends HState | OState, A>(exp: { create(n: number): S; step(s: S, a: A): { state: S; events: LEvent[] }; quick: (s: S, m: never[]) => unknown }, seed: number, plan: A[][], recordAction: (k: string, v: number) => A) {
  let s = exp.create(seed); const actions: A[] = [];
  const go = (a: A) => { const r = exp.step(s, a); s = r.state; actions.push(a); return r.events; };
  for (const group of plan) {
    let readings: never[] = [];
    for (const a of group) { const ev = go(a); const ms = ev.flatMap((e) => (e.kind === 'measurement' ? [e.measurement] : [])); if (ms.length) readings = ms as never[]; }
    const q = exp.quick(s, readings) as { records: { key: string; value: number }[] } | null;
    if (q) for (const r of q.records) go(recordAction(r.key, r.value));
  }
  return { s, actions };
}

describe('Hooke analysis', () => {
  const plan: HAction[][] = [[{ type: 'read' }], [{ type: 'hang' }, { type: 'wait' }, { type: 'read' }], ...Array.from({ length: 6 }, () => [{ type: 'add-mass' }, { type: 'wait' }, { type: 'read' }] as HAction[])];
  it('a careful learner finds k close to the true spring constant (mean error under 1 %, worst under 3 %)', () => {
    // Scatter comes from reading the rule (σ 0.5 mm, the zero reading included) and the ±1 % mass tolerance.
    const errs = Array.from({ length: 100 }, (_, i) => { const { s } = careful(HOOKE, i + 1, plan, (k, v) => HOOKE.recordAction(k, v)); return Math.abs(kFromData(s)! - s.k) / s.k; });
    expect(errs.reduce((a, e) => a + e, 0) / errs.length).toBeLessThan(0.01); expect(Math.max(...errs)).toBeLessThan(0.03);
  });
  it('rows compute F = mg and x from the no-load reading; graph points only from records', () => {
    const { s } = careful(HOOKE, 3, plan, (k, v) => HOOKE.recordAction(k, v));
    const rows = hookeRows(s); expect(rows[0].m).toBe(0); expect(rows[0].x).toBe(0); expect(rows[1].F).toBeCloseTo(0.05 * 9.81, 12);
    expect(HOOKE.graph(s).series[0].points).toHaveLength(8); expect(HOOKE.graph(s).fit?.slope).toBeCloseTo(kFromData(s)!, 12);
  });
  it('the check and rubric reward careful work and spot overloading', () => {
    const { s, actions } = careful(HOOKE, 3, [...plan, [{ type: 'remove-mass' }, { type: 'remove-mass' }, { type: 'remove-mass' }, { type: 'remove-mass' }, { type: 'remove-mass' }, { type: 'remove-mass' }, { type: 'unhook' }, { type: 'wait' }, { type: 'read' }]], (k, v) => HOOKE.recordAction(k, v));
    const k = kFromData(s)!;
    expect(HOOKE.check(s, Number(k.toFixed(2))).ok).toBe(true); expect(HOOKE.check(s, k * 1.05).ok).toBe(false);
    expect(HOOKE.rubric(s, Number(k.toFixed(2))).every((r) => r.awarded === r.marks)).toBe(true);
    expect(HOOKE.steps.every((st) => st.done(s))).toBe(true);
    const over = replayWith(HOOKE, 3, [...actions, { type: 'hang' }, ...Array.from({ length: 9 }, () => ({ type: 'add-mass' }) as HAction)] as HAction[]);
    expect(HOOKE.rubric(over, null).find((r) => r.id === 'elastic')!.awarded).toBe(0);
  });
  it('a reading taken while bouncing is not credited as taken at rest', () => {
    const { s } = careful(HOOKE, 8, [[{ type: 'read' }], [{ type: 'hang' }, { type: 'read' }]], (k, v) => HOOKE.recordAction(k, v));
    expect(HOOKE.rubric(s, null).find((r) => r.id === 'rest')!.awarded).toBe(0);
  });
});

describe('Ohm analysis', () => {
  const wire: OAction[] = [{ type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'parallel' }, { type: 'switch', on: true }];
  const plan: OAction[][] = [wire, ...[1, 2, 3, 4, 5, 6].map((v) => [{ type: 'set-voltage', volts: v }, { type: 'read' }] as OAction[]), [{ type: 'switch', on: false }]];
  it('a careful learner finds R within 1.5 % of the true resistance, for many resistors', () => {
    for (let seed = 1; seed < 60; seed++) { const { s } = careful(OHM, seed, plan, (k, v) => OHM.recordAction(k, v)); const R = rFromData(s)!; expect(Math.abs(R - s.R) / s.R).toBeLessThan(0.015); }
  });
  it('rows convert mA to A; the check, rubric and steps reward careful work', () => {
    const { s } = careful(OHM, 5, plan, (k, v) => OHM.recordAction(k, v));
    const r = ohmRows(s)[0]; expect(r.I).toBeCloseTo(r.mA! / 1000, 12);
    const R = rFromData(s)!;
    expect(OHM.check(s, Number(R.toFixed(1))).ok).toBe(true); expect(OHM.check(s, R / 1000).ok).toBe(false);
    expect(OHM.rubric(s, Number(R.toFixed(1))).every((x) => x.awarded === x.marks)).toBe(true);
    expect(OHM.steps.every((st) => st.done(s))).toBe(true);
  });
  it('readings taken with a wrongly wired voltmeter are not credited', () => {
    const bad: OAction[][] = [[{ type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'series' }, { type: 'switch', on: true }], [{ type: 'set-voltage', volts: 3 }, { type: 'read' }]];
    const { s } = careful(OHM, 5, bad, (k, v) => OHM.recordAction(k, v));
    expect(OHM.rubric(s, null).find((x) => x.id === 'wiring')!.awarded).toBe(0);
  });
});
