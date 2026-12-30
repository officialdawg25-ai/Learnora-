import { describe, expect, it } from 'vitest';
import { snap, travel } from './control';
import { knobAngle, KNOB_SWEEP } from './objects/instruments';
import { spread } from './store';

describe('controls worked by hand', () => {
  const dial = { min: 0, max: 6, step: 1 };
  it('stop at whole settings and never pass the ends', () => { expect(snap(dial, 1.4)).toBe(1); expect(snap(dial, -3)).toBe(0); expect(snap(dial, 99)).toBe(6); expect(snap({ min: 20, max: 60, step: 0.5 }, 33.26)).toBe(33.5); });
  it('a whole range fits on a phone screen', () => { expect(travel(dial)).toBeLessThanOrEqual(320); expect(travel(dial)).toBeGreaterThanOrEqual(150); });
  it('a knob turns clockwise as its setting rises', () => { expect(knobAngle(0, 6) - knobAngle(6, 6)).toBeCloseTo(KNOB_SWEEP, 9); expect(knobAngle(1, 6)).toBeLessThan(knobAngle(0, 6)); });
});
describe('shelf spacing', () => {
  it('keeps items apart and inside the shelf while they fit', () => {
    const w = [0.1, 0.2, 0.15], at = spread(w, 0, 1); at.forEach((q, i) => { expect(q.z - w[i] / 2).toBeGreaterThanOrEqual(-1e-9); expect(q.z + w[i] / 2).toBeLessThanOrEqual(1 + 1e-9); if (i) expect(q.z - w[i] / 2).toBeGreaterThan(at[i - 1].z + w[i - 1] / 2); });
  });
  it('uses two rows when they do not, and always finishes, even with one item wider than the shelf', () => { expect(spread([0.4, 0.4, 0.4, 0.4], 0, 1).filter((q) => q.back)).toHaveLength(2); expect(spread([3], 0, 1)).toHaveLength(1); expect(spread([3, 3, 3], 0, 1)).toHaveLength(3); });
});
