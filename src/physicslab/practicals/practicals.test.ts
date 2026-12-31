import { describe, expect, it } from 'vitest';
import { stepFair, type FAction, type FState, type Vals } from '../engine/fair';
import type { LMeasurement } from '../engine/common';
import { definitionOf, DEFINITIONS } from '../learning/definitions';
import { fairRows, fairTest, type FairSpec } from '../learning/fair';
import { LINEAR_LIST } from '../learning/registry';
import { CHEMISTRY_SPECS, BOIL, condensed, crossTime, distil, gasFrom, moleculeName, pHof } from './chemistry';
import { APPLIED_SPECS, eff, motor, sag, solar } from './applied';
import { JUNIOR_SPECS, bright, cooled, fallTime, gone, iceAt } from './junior';
import { moleculeAtoms } from '../three/molecule';

const ALL = [...CHEMISTRY_SPECS, ...APPLIED_SPECS, ...JUNIOR_SPECS];
const k = (key: string, values: number[], rest: Vals = {}): Vals[] => values.map((v) => ({ ...rest, [key]: v }));
/** What each guide tells the learner to do. */
const PLAN: Record<string, Vals[]> = {
  'CH-01': k('c', [0.2, 0.16, 0.12, 0.08, 0.04]), 'CH-02': k('T', [20, 28, 36, 44, 52]), 'CH-03': k('m', [0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.15, 0.18]), 'CH-04': k('T', [0, 20, 40, 60, 80, 100]), 'CH-05': k('T', [0, 20, 40, 60, 80, 100]), 'CH-06': k('v', [2, 10, 20, 30, 40, 50]), 'CH-07': k('d', [1, 2, 3, 4, 5]),
  'CH-08': k('v', [0, 5, 10, 15, 20, 30, 40]), 'CH-09': [1, 2].flatMap((a) => k('c', [1, 0.1, 0.01, 0.001], { a })), 'CH-10': [1, 2, 3].flatMap((f) => k('n', [1, 2, 3, 4], { k: f })),
  'EN-01': k('site', [1, 2, 3, 4, 5]), 'EN-02': k('R', [100, 80, 60, 45, 35, 28, 22, 16, 10]), 'EN-03': [1, 2, 3, 1, 2, 3].map((soil) => ({ soil })), 'EN-04': k('F', [1, 3, 5, 7, 9]), 'EN-05': k('m', [10, 20, 35, 50, 70, 90, 110]),
  'JR-01': k('c', [0, 3, 6, 9, 12, 16]), 'JR-02': k('t', [0, 2, 4, 6, 8, 10, 12, 14, 16, 18]), 'JR-03': k('d', [50, 20, 30, 45, 60, 75, 90]), 'JR-04': [{ c: 1 }, { c: 2 }, { c: 3 }, { c: 2, b: 2 }, { c: 2, b: 2, w: 2 }], 'JR-05': k('w', [5, 15, 25, 30, 40, 50, 60]), 'JR-06': [...k('T', [10, 20, 30, 40]), { T: 30, f: 2 }], 'JR-07': k('m', [0.1, 0.3, 0.5, 0.7, 0.9]), 'JR-08': k('n', [0, 1, 2, 3, 4, 6]), 'JR-09': [1, 1, 1, 1, 1, 2, 3].map((c) => ({ c })), 'JR-10': k('m', [1, 2, 3, 4]), 'JR-11': k('n', [10, 20, 40, 60, 80, 100]), 'JR-12': k('w', [20, 10, 20, 30, 40, 40, 50]),
};
const truth: Record<string, (h: Vals) => [number, number]> = { // true value and the error allowed, as a share of it
  'CH-01': (h) => [1 / h.k, 0.03], 'CH-02': (h) => [h.Ea, 0.05], 'CH-03': (h) => [0.0125 * h.acid * 24.305, 0.04], 'CH-04': () => [-273.15, 0.03], 'CH-05': () => [-273.15, 0.04], 'CH-09': () => [-1, 0.02], 'CH-10': () => [166.9, 0.01], 'EN-04': (h) => [sag({ F: 1, L: 60, t: 9 }, h), 0.02], 'JR-07': () => [9.8, 0.02], 'JR-02': () => [100, 0.01], 'JR-03': () => [5, 0.03],
};
function carry(e: FairSpec, seed: number, plan = PLAN[e.id]) {
  const x = fairTest(e); let s = x.create(seed); const log: FAction[] = [], go = (a: FAction) => { const r = x.step(s, a); s = r.state; log.push(a); return r.events; };
  const read = (v: Vals) => { for (const q of e.vars) { const w = v[q.key] ?? q.initial; if (s.v[q.key] !== w) go({ type: 'set', key: q.key, value: w }); } const ms = go({ type: 'measure' }).flatMap((q) => (q.kind === 'measurement' ? [q.measurement as LMeasurement] : [])); const q = x.quick(s, ms); if (q) for (const r of q.records) go(x.recordAction(r.key, r.value) as FAction); };
  for (const v of plan) read(v);
  if (e.id === 'CH-08') { const v0 = 250 * s.h.c2; for (const v of [Math.floor(v0 * 2) / 2 - 0.5, Math.floor(v0 * 2) / 2, Math.floor(v0 * 2) / 2 + 0.5]) read({ v }); }
  return { x, s, log };
}

describe('every new practical, done as its guide says', () => {
  it.each(ALL.map((e) => [e.id, e] as const))('%s: full marks for careful work, a correct answer accepted and a wrong one refused', (_id, e) => {
    for (const seed of [1, 7, 2026]) {
      const { x, s, log } = carry(e, seed), rows = fairRows(e, s), want = x.check(s, null).expected; expect(rows.length).toBeGreaterThan(0); expect(want, `${e.id} ${x.check(s, null).working}`).not.toBeNull();
      const ok = x.check(s, want!); expect(ok.ok).toBe(true); expect(x.check(s, want! * 1.1 + 0.5).ok).toBe(false);
      for (const r of x.rubric(s, want)) expect(r.awarded, `${e.id} seed ${seed}: ${r.description} (${r.evidence})`).toBe(r.marks);
      expect(x.steps.every((q) => q.done(s)), `${e.id} steps`).toBe(true);
      const g = x.graph(s); expect(g.series.flatMap((q) => q.points).length).toBe(rows.length);
      if (truth[e.id]) { const [t, tol] = truth[e.id](s.h); expect(Math.abs(want! - t) / Math.abs(t), `${e.id} seed ${seed}: ${want} against ${t}`).toBeLessThan(tol); }
      const again = log.reduce((q: FState, a) => x.step(q, a).state, x.create(seed)); expect(again.measurements).toEqual(s.measurements); // replay is exact
    }
  });
  it('an unfair test loses the fair-test mark', () => { const e = CHEMISTRY_SPECS[0], { x, s } = carry(e, 3, [{ c: 0.2, T: 20 }, { c: 0.16, T: 40 }, { c: 0.12, T: 30 }]); expect(x.rubric(s, null).find((r) => r.id === 'fair')!.awarded).toBe(0); });
  it('refuses settings outside the stated range, and unknown ones', () => { for (const e of ALL) { const x = fairTest(e), s = x.create(1); for (const q of e.vars) { const r = stepFair(e, s, { type: 'set', key: q.key, value: q.max + q.step * 3 }); expect(r.events[0].kind).toBe('refused'); expect(r.state.v[q.key]).toBe(q.initial); } } });
  it('has a complete scientific definition, four hints for each step, and unique ids', () => {
    for (const e of ALL) { for (const [key, v] of Object.entries(e.sci)) expect(Array.isArray(v) ? v.length : v, `${e.id} ${key}`).toBeTruthy(); expect(e.first).toHaveLength(4); expect(e.range).toHaveLength(4); }
    expect(new Set(LINEAR_LIST.map((e) => e.id)).size).toBe(LINEAR_LIST.length); for (const e of LINEAR_LIST) { const d = definitionOf(e); expect(d, e.id).toBeTruthy(); expect(d!.instruments.length, e.id).toBeGreaterThan(0); } expect(Object.keys(DEFINITIONS)).toHaveLength(28);
  });
});

describe('chemistry models against independent values', () => {
  it('rate: halving the concentration doubles the time; Arrhenius with 47.5 kJ/mol gives about ×1.8 for 25 → 35 °C', () => { const h = { k: 4.4, Ea: 47.5 }; expect(crossTime(0.1, 25, h) / crossTime(0.2, 25, h)).toBeCloseTo(2, 9); const q = crossTime(0.1, 25, h) / crossTime(0.1, 35, h); expect(q).toBeCloseTo(Math.exp((47500 / 8.314) * (1 / 298.15 - 1 / 308.15)), 6); expect(q).toBeGreaterThan(1.8); expect(q).toBeLessThan(1.9); });
  it('stoichiometry: 0.0243 g of magnesium gives 1.00 mmol, 24.8 cm³; the acid sets the ceiling', () => { expect(gasFrom(0.024305, { acid: 1 })).toBeCloseTo(24.8, 6); expect(gasFrom(0.2, { acid: 0.3 })).toBeCloseTo(0.00375 * 24800, 6); });
  it('pH: 0.1 mol/dm³ strong acid is 1.00, ethanoic acid 2.88; half-equivalence gives pKa; equivalence near 8.73', () => { expect(pHof(0.1, 1e6, 0, 0.1)).toBeCloseTo(1, 3); expect(pHof(0.1, 1.75e-5, 0, 0.1)).toBeCloseTo(2.88, 2); expect(pHof(0.1, 1.75e-5, 12.5, 0.1)).toBeCloseTo(4.76, 1); expect(pHof(0.1, 1.75e-5, 25, 0.1)).toBeCloseTo(8.73, 1); expect(pHof(0.1, 1e6, 25, 0.1)).toBeCloseTo(7, 2); });
  it('distillation: ethanol is conserved, the first drops are much richer, and the temperature rises to 100 °C', () => {
    let got = 0; for (let v = 1; v <= 90; v++) got += distil(v - 0.5, 30).pct / 100; expect(got).toBeGreaterThan(28.5); expect(got).toBeLessThan(30.5); expect(distil(2, 30).pct).toBeGreaterThan(65); let T = 0; for (const v of [2, 10, 20, 30, 40, 50, 60]) { const q = distil(v, 30).T; expect(q).toBeGreaterThan(T); T = q; } expect(T).toBeGreaterThan(97); expect(T).toBeLessThanOrEqual(100);
  });
  it('organic: boiling points rise along each family and with hydrogen bonding; names and formulae are right', () => { for (const f of [1, 2, 3]) for (let n = 1; n < 6; n++) expect(BOIL[f][n]).toBeGreaterThan(BOIL[f][n - 1]); for (let n = 0; n < 6; n++) { expect(BOIL[2][n]).toBeGreaterThan(BOIL[1][n]); expect(BOIL[3][n]).toBeGreaterThan(BOIL[2][n]); } expect([moleculeName(1, 1), moleculeName(2, 2), moleculeName(2, 3), moleculeName(3, 2)]).toEqual(['methane', 'ethanol', 'propan-1-ol', 'ethanoic acid']); expect([condensed(1, 1), condensed(1, 2), condensed(1, 4), condensed(2, 1), condensed(2, 3), condensed(3, 1), condensed(3, 2)]).toEqual(['CH₄', 'CH₃CH₃', 'CH₃CH₂CH₂CH₃', 'CH₃OH', 'CH₃CH₂CH₂OH', 'HCOOH', 'CH₃COOH']); });
  it('models: every atom has its right number of bonds and no two atoms touch', () => { const need = { C: 4, H: 1, O: 2 }; for (const f of [1, 2, 3]) for (let n = 1; n <= 6; n++) { const { atoms, bonds } = moleculeAtoms(f, n), v = atoms.map(() => 0); for (const [a, b, o] of bonds) { v[a] += o; v[b] += o; } atoms.forEach((a, i) => expect(v[i], `${f}-${n} ${a.el}${i}`).toBe(need[a.el])); const H = atoms.filter((a) => a.el === 'H').length; expect(H).toBe(f === 3 ? 2 * n : 2 * n + 2); for (let i = 0; i < atoms.length; i++) for (let j = 0; j < i; j++) expect(atoms[i].at.distanceTo(atoms[j].at) / 0.0135, `${f}-${n} ${i}-${j}`).toBeGreaterThan(0.95); } });
});
describe('applied and junior models against independent values', () => {
  it('solar: open circuit near 7.2 V, short circuit near 0.33 A, one power maximum, cosine with angle', () => { const h = { g: 1 }; expect(solar({ R: 1e6, a: 0 }, h).V).toBeCloseTo(7.2, 1); expect(solar({ R: 0.01, a: 0 }, h).I).toBeCloseTo(0.33, 2); expect(solar({ R: 0.01, a: 60 }, h).I).toBeCloseTo(0.165, 2); const P = Array.from({ length: 96 }, (_, i) => { const q = solar({ R: 5 + i, a: 0 }, h); return q.V * q.I; }), top = P.indexOf(Math.max(...P)); expect(top).toBeGreaterThan(5); expect(top).toBeLessThan(40); for (let i = 1; i < P.length; i++) expect(Math.sign(P[i] - P[i - 1])).toBe(i <= top ? 1 : -1); });
  it('beam: 5 N on a 60 cm span of 30 × 9 mm pine at 10 GPa sags 1.23 mm; doubling the thickness divides it by eight', () => { const h = { E: 10 }; expect(sag({ F: 5, L: 60, t: 9 }, h)).toBeCloseTo((5 * 0.216) / (48 * 1e10 * ((0.03 * 0.009 ** 3) / 12)) * 1000, 9); expect(sag({ F: 5, L: 60, t: 6 }, h) / sag({ F: 5, L: 60, t: 12 }, h)).toBeCloseTo(8, 9); });
  it('motor: energy adds up, and the learner’s efficiency equals the model’s', () => { const h = { k: 0.0125, R: 2.7 }; for (const m of [10, 50, 110]) { const q = motor({ m, V: 6 }, h), w = (q.rpm * 2 * Math.PI) / 60; expect(6 * q.I).toBeCloseTo(q.I ** 2 * h.R + q.out + 0.0006 * w, 9); expect(eff({ m, V: 6, I: q.I, n: q.rpm })).toBeCloseTo((q.out / (6 * q.I)) * 100, 6); expect(q.out / (6 * q.I)).toBeLessThan(1); } });
  it('ice: level at 0 °C and at 100 °C; parachute: near its terminal speed; lamps: parallel equals one lamp', () => { expect([iceAt(0).T, iceAt(3).T, iceAt(16).T]).toEqual([-10, 0, 100]); const vt = Math.sqrt((0.02 * 9.8) / (0.5 * 1.2 * 1.3 * 0.16)); expect(3 / fallTime({ w: 40, m: 20 })).toBeLessThan(vt); expect(3 / fallTime({ w: 40, m: 20 })).toBeGreaterThan(vt * 0.85); expect(bright({ c: 2, b: 3, w: 2 })).toBe(bright({ c: 2, b: 1, w: 1 })); expect(bright({ c: 2, b: 2, w: 1 })).toBeLessThan(bright({ c: 2, b: 1, w: 1 })); });
  it('cooling and evaporation go the right way and stay physical', () => { const h = { R: 1.9 }; expect(cooled({ n: 0, t: 20 }, h)).toBeLessThan(cooled({ n: 3, t: 20 }, h)); expect(cooled({ n: 6, t: 40 }, h)).toBeLessThan(80); expect(gone({ T: 40, f: 2 })).toBeGreaterThan(gone({ T: 40, f: 0 })); expect(gone({ T: 40, f: 2 })).toBeLessThan(200); expect(gone({ T: 25, f: 0 })).toBeGreaterThan(25); expect(gone({ T: 25, f: 0 })).toBeLessThan(35); });
});
describe('catalogue', () => {
  it('lists every practical with the title it carries', async () => { const { PHYSICS_ROWS } = await import('../../science/ScienceCatalogue'); for (const e of LINEAR_LIST) { const r = PHYSICS_ROWS.find((q) => q.id === e.id); expect(r?.title, e.id).toBe(e.title); if (e.level) expect(r?.level).toBe(e.level); } expect(PHYSICS_ROWS).toHaveLength(LINEAR_LIST.length + 1); });
});
