import { describe, expect, it } from 'vitest';
import { APERTURE_CM, F_RANGE_CM, SHARP_MM, blurMm, createLensLab, imageDistance, isSharp, stepLens, type LAction } from './lens';
import { stateHash } from './common';
import { LENS, fFromData, lensRows } from '../learning/lens';

const run = (seed: number, actions: LAction[]) => { let s = createLensLab(seed); const ev = []; for (const a of actions) { const r = stepLens(s, a); s = r.state; ev.push(...r.events); } return { s, ev }; };

/** Find the sharpest screen position as a learner would: 1 cm steps while it improves, then 2 mm steps. */
function focus(seed: number, actions: LAction[]): LAction[] {
  let { s } = run(seed, actions); const out = [...actions];
  const go = (a: LAction) => { const r = stepLens(s, a); s = r.state; out.push(a); return r.events.some((e) => e.kind === 'refused'); };
  for (const step of [1, 0.2]) {
    for (const dir of [1, -1]) { let before = blurMm(s); while (!go({ type: 'nudge-screen', deltaCm: dir * step })) { if (blurMm(s) > before) { go({ type: 'nudge-screen', deltaCm: -dir * step }); break; } before = blurMm(s); } }
  }
  return out;
}

describe('Lens engine', () => {
  it('draws f within the stated range and obeys 1/f = 1/u + 1/v', () => {
    for (let seed = 1; seed < 100; seed++) { const { s } = run(seed, [{ type: 'place-lens', cm: 35 }]); expect(s.f).toBeGreaterThanOrEqual(F_RANGE_CM.min); expect(s.f).toBeLessThanOrEqual(F_RANGE_CM.max); const v = imageDistance(s)!; expect(1 / s.lensCm! + 1 / v).toBeCloseTo(1 / s.f, 12); }
  });
  it('forms no real image when u ≤ f, and says so', () => {
    const { s, ev } = run(2, [{ type: 'place-lens', cm: 8 }, { type: 'place-screen', cm: 60 }]);
    expect(imageDistance(s)).toBeNull(); expect(blurMm(s)).toBe(Infinity);
    expect(ev.some((e) => e.kind === 'observation' && /No image forms/.test(e.text))).toBe(true);
  });
  it('blur follows b = A|s − v|/v and the depth of focus is about ±v/80', () => {
    const { s } = run(3, [{ type: 'place-lens', cm: 30 }, { type: 'place-screen', cm: 60 }]);
    const v = imageDistance(s)!; const d = s.screenCm! - s.lensCm!;
    expect(blurMm(s)).toBeCloseTo((APERTURE_CM * 10 * Math.abs(d - v)) / v, 12);
    expect((SHARP_MM * v) / (APERTURE_CM * 10)).toBeCloseTo(v / 80, 12);
  });
  it('a learner refocusing by sharper/more-blurred comparisons ends with a sharp image', () => {
    for (let seed = 1; seed < 40; seed++) { const acts = focus(seed, [{ type: 'place-lens', cm: 30 }, { type: 'place-screen', cm: 52 }]); expect(isSharp(run(seed, acts).s)).toBe(true); }
  });
  it('reads u and v to 1 mm, flags a reading taken out of focus, and is deterministic', () => {
    const { s, ev } = run(4, [{ type: 'place-lens', cm: 30 }, { type: 'place-screen', cm: 90 }, { type: 'read' }]);
    expect(s.measurements).toHaveLength(2); expect(s.measurements[0].tags?.sharp).toBe(false);
    expect(ev.some((e) => e.kind === 'notice' && /not sharp/.test(e.text))).toBe(true);
    for (const m of s.measurements) expect(Math.round(m.displayedValue * 10) / 10).toBe(m.displayedValue);
    const acts: LAction[] = [{ type: 'place-lens', cm: 25 }, { type: 'place-screen', cm: 70 }, { type: 'read' }];
    expect(stateHash(run(9, acts).s)).toBe(stateHash(run(9, acts).s));
  });
  it('refuses impossible placements', () => {
    const { ev } = run(1, [{ type: 'place-screen', cm: 50 }, { type: 'place-lens', cm: 95 }, { type: 'place-lens', cm: 40 }, { type: 'place-screen', cm: 39 }, { type: 'nudge-screen', deltaCm: 80 }, { type: 'read' }]);
    expect(ev.filter((e) => e.kind === 'refused')).toHaveLength(5);
  });
});

describe('Lens analysis', () => {
  const careful = (seed: number) => {
    let acts: LAction[] = [];
    // Lens positions from 1.4f to 4.5f: both magnified (u < 2f) and diminished (u > 2f) images.
    const f = createLensLab(seed).f;
    for (const k of [1.4, 1.7, 2.5, 3.5, 4.5]) {
      const lens = Math.round(k * f * 2) / 2; const v = (lens * f) / (lens - f);
      acts = focus(seed, [...acts, { type: 'place-lens', cm: lens }, { type: 'place-screen', cm: Math.min(100, Math.round(lens + v + 3)) }]);
      acts.push({ type: 'read' });
      let { s } = run(seed, acts); const q = LENS.quick(s, s.measurements.slice(-2))!;
      for (const r of q.records) acts.push(LENS.recordAction(r.key, r.value) as LAction);
      s = run(seed, acts).s;
    }
    return run(seed, acts).s;
  };
  it('a careful learner finds f within 2 % of the lens (mean under 1 %)', () => {
    const errs = Array.from({ length: 40 }, (_, i) => { const s = careful(i + 1); return Math.abs(fFromData(s)! - s.f) / s.f; });
    expect(Math.max(...errs)).toBeLessThan(0.02); expect(errs.reduce((a, e) => a + e, 0) / errs.length).toBeLessThan(0.01);
  });
  it('rows, check, rubric and guide reward careful work', () => {
    const s = careful(7); const r = lensRows(s)[0]; expect(r.product).toBeCloseTo(r.u! * r.v!, 12);
    const f = fFromData(s)!;
    expect(LENS.check(s, Number(f.toFixed(2))).ok).toBe(true); expect(LENS.check(s, f * 1.1).ok).toBe(false);
    expect(LENS.rubric(s, Number(f.toFixed(2))).every((x) => x.awarded === x.marks)).toBe(true);
    expect(LENS.steps.every((st) => st.done(s))).toBe(true);
    expect(LENS.graph(s).fit?.slope).toBeCloseTo(f, 12);
  });
});
