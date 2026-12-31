import { describe, expect, it } from 'vitest';
import { CELLS, LAMP, boardDiagram, cellR, lampR } from './boardlab';
import { SCOPE } from './scopelab';
import type { BAction, BState } from '../engine/board';
import type { SAction, SState } from '../engine/scope';
import type { LinearExperiment } from './experiment';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function bench<S, A>(exp: LinearExperiment<any, any>, seed: number) {
  let s = exp.create(seed); return { get s() { return s as S; }, do(...a: A[]) { for (const x of a) { const r = exp.step(s, x); const no = r.events.find((e) => e.kind === 'refused'); if (no) throw new Error(JSON.stringify([x, no])); s = r.state; } }, read(a: A) { const r = exp.step(s, a); s = r.state; const m = r.events.flatMap((e) => (e.kind === 'measurement' ? [e.measurement] : [])), q = exp.quick(s, m); if (!q) throw new Error(`nothing to record: ${JSON.stringify(m)}`); for (const k of q.records) s = exp.step(s, exp.recordAction(k.key, k.value)).state; } };
}
const put = (part: string, a: string, b: string) => ({ type: 'place', part, a, b }) as BAction, sel = (meter: 'M1' | 'M2', mode: 'V' | 'mA' | 'ohm' | 'beep'): BAction => ({ type: 'select', meter, mode });
const full = (exp: LinearExperiment<any, any>, s: unknown, v: number) => exp.rubric(s, v).filter((r) => r.awarded !== r.marks).map((r) => `${r.id}: ${r.evidence}`); // eslint-disable-line @typescript-eslint/no-explicit-any

describe('PL-18 to PL-20, worked as the hints say', () => {
  it('PL-18: strips, ohmmeter, lamp curve, fault', () => {
    const b = bench<BState, BAction>(LAMP, 11);
    b.do(put('M1', 'c2a', 'c2e'), sel('M1', 'beep'), { type: 'read' }, { type: 'clear' }, put('R1', 'c2a', 'c6a'), put('M1', 'c2b', 'c6b'), sel('M1', 'ohm'), { type: 'read' }, { type: 'clear' });
    b.do(put('battery', 'T+1', 'T-1'), put('wire', 'T+2', 'c2a'), put('switch', 'c2b', 'c4b'), put('rheostat', 'c4a', 'c7a'), put('lamp', 'c7b', 'c10b'), put('M2', 'c10a', 'T-10'), sel('M2', 'mA'), put('M1', 'c7d', 'c10d'), sel('M1', 'V'), { type: 'switch', on: true });
    expect(boardDiagram(b.s).words).toBe('From supply +: switch, then rheostat, then (lamp in parallel with M1), then M2, then supply −.');
    for (const n of [1, 2, 3, 4]) for (const ohms of [0, 100]) { b.do({ type: 'cells', n }, { type: 'rheostat', ohms }); b.read({ type: 'read' }); }
    b.do({ type: 'faulty' }, { type: 'diagnose', id: b.s.broken ?? 'W1' }); if (b.s.broken) b.do({ type: 'diagnose', id: b.s.broken });
    expect(LAMP.steps.filter((q) => !q.done(b.s)).map((q) => q.id)).toEqual([]); const R = lampR(b.s)!; expect(R).toBeGreaterThan(70); expect(full(LAMP, b.s, R)).toEqual([]);
    const g = LAMP.graph(b.s).series[0].points.slice().sort((p, q) => p.x - q.x); expect(g[0].y / g[0].x).toBeGreaterThan(1.3 * (g[g.length - 1].y / g[g.length - 1].x));
  });
  it('PL-19: the line gives the battery’s own resistance', () => {
    for (const seed of [3, 9, 21]) { const b = bench<BState, BAction>(CELLS, seed);
      b.do(put('battery', 'T+1', 'T-1'), put('wire', 'T+2', 'c2a'), put('switch', 'c2b', 'c4b'), put('rheostat', 'c4a', 'c7a'), put('M2', 'c7b', 'T-7'), sel('M2', 'mA'), put('M1', 'T+14', 'T-14'), sel('M1', 'V'), { type: 'switch', on: true });
      for (const ohms of [100, 80, 65, 50, 40, 30]) { b.do({ type: 'rheostat', ohms }); b.read({ type: 'read' }); } b.do({ type: 'switch', on: false });
      const r = cellR(b.s)!, truth = b.s.r.slice(0, 3).reduce((a, q) => a + q, 0); expect(Math.abs(r / truth - 1)).toBeLessThan(0.12); expect(full(CELLS, b.s, r)).toEqual([]); expect(CELLS.steps.every((q) => q.done(b.s))).toBe(true); }
  });
  it('PL-20: period against 1 ÷ f has gradient 1', () => {
    const b = bench<SState, SAction>(SCOPE, 4); b.do({ type: 'read-height' }); for (const [hz, i] of [[50, 6], [100, 5], [200, 4], [500, 3], [1000, 2]]) { b.do({ type: 'frequency', hz }, { type: 'time-div', i }); b.read({ type: 'read-time' }); }
    const c = SCOPE.check(b.s, null); expect(c.expected).toBeGreaterThan(0.97); expect(c.expected).toBeLessThan(1.03); expect(full(SCOPE, b.s, c.expected!)).toEqual([]); expect(SCOPE.steps.every((q) => q.done(b.s))).toBe(true);
  });
});
