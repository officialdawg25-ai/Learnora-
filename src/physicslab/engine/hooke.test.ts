import { describe, expect, it } from 'vitest';
import { ELASTIC_LIMIT_N, HARDENING, K_RANGE, createHookeLab, labelLoadG, pointerM, stepHooke, trueForce, type HAction, type HState } from './hooke';
import { stateHash } from './common';
import { G_LOCAL } from './pendulum';

const run = (seed: number, actions: HAction[]) => { let s = createHookeLab(seed); const ev = []; for (const a of actions) { const r = stepHooke(s, a); s = r.state; ev.push(...r.events); } return { s, ev }; };
const load = (n: number): HAction[] => [{ type: 'hang' }, ...Array.from({ length: n }, () => ({ type: 'add-mass' }) as HAction), { type: 'wait' }];

describe('Hooke engine', () => {
  it('draws k within the batch range and piece masses within ±1 % of 50 g', () => {
    for (let seed = 1; seed < 200; seed++) { const s = createHookeLab(seed); expect(s.k).toBeGreaterThanOrEqual(K_RANGE.min); expect(s.k).toBeLessThanOrEqual(K_RANGE.max); for (const m of s.pieces) expect(Math.abs(m - 0.05) / 0.05).toBeLessThanOrEqual(0.01); }
  });
  it('obeys F = kx exactly within the elastic limit', () => {
    const { s } = run(5, load(5)); // 300 g
    expect(labelLoadG(s)).toBe(300);
    expect(pointerM(s) - s.zeroM).toBeCloseTo(trueForce(s) / s.k, 12);
    expect(s.setM).toBe(0);
  });
  it('takes a permanent set past the elastic limit, and does not return to zero', () => {
    const { s, ev } = run(5, [...load(8), ...Array.from({ length: 8 }, () => ({ type: 'remove-mass' }) as HAction), { type: 'unhook' }, { type: 'wait' }]);
    expect(ev.some((e) => e.kind === 'notice' && /elastic limit/.test(e.text))).toBe(true);
    const F = run(5, load(8)).s; expect(trueForce(F)).toBeGreaterThan(ELASTIC_LIMIT_N);
    expect(s.setM).toBeCloseTo((trueForce(F) - ELASTIC_LIMIT_N) / (HARDENING * s.k), 12);
    expect(pointerM(s) - s.zeroM).toBeCloseTo(s.setM, 12);
  });
  it('400 g (labelled) never passes the elastic limit, for any seed', () => {
    for (let seed = 1; seed < 300; seed++) expect(run(seed, load(7)).s.setM).toBe(0);
  });
  it('reads to 1 mm, with a larger error while the hanger bounces', () => {
    const errs = (settled: boolean) => Array.from({ length: 300 }, (_, i) => { const acts: HAction[] = [{ type: 'hang' }, ...(settled ? [{ type: 'wait' } as HAction] : []), { type: 'read' }]; const { s } = run(1000 + i, acts); const m = s.measurements[0]; expect(Math.round(m.displayedValue * 1000) / 1000).toBe(m.displayedValue); return m.displayedValue - m.trueValue; });
    const sd = (a: number[]) => Math.sqrt(a.reduce((x, v) => x + v * v, 0) / a.length);
    expect(sd(errs(true))).toBeLessThan(0.0009); expect(sd(errs(false))).toBeGreaterThan(0.003);
  });
  it('is deterministic and refuses impossible steps', () => {
    const acts: HAction[] = [...load(3), { type: 'read' }, { type: 'record', key: 'r-1', value: 0.2 }];
    expect(stateHash(run(9, acts).s)).toBe(stateHash(run(9, acts).s));
    const { ev } = run(1, [{ type: 'add-mass' }, { type: 'unhook' }, { type: 'remove-mass' }, { type: 'record', key: 'zz', value: 1 }, { type: 'record', key: 'm-1', value: 1, corrects: 99 }]);
    expect(ev.filter((e) => e.kind === 'refused')).toHaveLength(5);
  });
  it('uses F = m g with the stated g', () => { const s: HState = run(3, load(0)).s; expect(trueForce(s)).toBeCloseTo(s.pieces[0] * G_LOCAL, 12); });
});
