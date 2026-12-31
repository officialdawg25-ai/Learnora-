import { describe, expect, it } from 'vitest';
import { BENCH_BACK, BENCH_FRONT, BENCH_X, BLOCKS, SLOT_X, ahead, free, step, type Spot } from './walk';

/** Walks in a straight line towards a point, as holding a key down does, and says where that ends. */
const walk = (from: Spot, to: Spot, stride = 0.027): Spot => { let p = from; for (let i = 0; i < 600; i++) { const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz); if (d < stride) break; p = step(p, (dx / d) * stride, (dz / d) * stride); } return p; };
const start = { x: -0.42, z: 0.42 }, near = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z) < 0.06;

describe('walking round the bench', () => {
  it.each([['left', -1], ['right', 1]])('reaches the window side past the %s end, and comes back', (_, s) => {
    const x = s * (s < 0 ? 2.58 : 2.55), window = { x: 0, z: -1.35 };
    for (const stride of [0.027, 0.4]) { // a fast and a very slow device
      let p: Spot = start; for (const q of [{ x, z: 0.3 }, { x, z: -1.35 }, window, { x, z: -1.35 }, { x, z: 0.3 }, start]) { p = walk(p, q, stride); expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(Math.max(0.06, stride)); }
    }
  });
  it('goes all the way round in one circle', () => {
    let p: Spot = start; for (const q of [{ x: -2.58, z: 0.3 }, { x: -2.58, z: -1.35 }, { x: 2.55, z: -1.35 }, { x: 2.55, z: 0.3 }, start]) p = walk(p, q); expect(near(p, start)).toBe(true);
  });
  it('leaves a way at least 0.2 m wide for the eyes on every side of the bench', () => {
    const room = (at: (t: number) => Spot) => { let n = 0; for (let t = 0; t < 1; t += 0.005) { const p = at(t), f = free(p); if (Math.hypot(f.x - p.x, f.z - p.z) < 1e-6) n++; } return n * 0.005; };
    expect(room((t) => ({ x: -BENCH_X - t, z: -0.6 }))).toBeGreaterThan(0.2); expect(room((t) => ({ x: BENCH_X + t, z: -0.6 }))).toBeGreaterThan(0.2); expect(room((t) => ({ x: 0, z: BENCH_BACK - t }))).toBeGreaterThan(0.2);
  });
  it('never enters furniture, whatever the direction or the frame rate', () => {
    let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; let p: Spot = start;
    for (let i = 0; i < 6000; i++) { const a = rnd() * 6.283, l = rnd() * 0.5; p = step(p, Math.cos(a) * l, Math.sin(a) * l); for (const b of BLOCKS) expect(p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1).toBe(false); expect(Math.abs(p.x)).toBeLessThan(3.6); }
  });
  it('slides along the bench when walking into it at an angle', () => { const p = step({ x: 0, z: 0.01 }, 0.3, -0.3); expect(p.x).toBeGreaterThan(0.25); expect(p.z).toBeGreaterThan(BENCH_FRONT); });
  it('all eight positions are on the bench', () => { expect(SLOT_X(0) - 0.25).toBeGreaterThanOrEqual(-BENCH_X); expect(SLOT_X(7) + 0.25).toBeLessThanOrEqual(BENCH_X); });
  it('knows how far the wall or cupboard ahead is', () => { expect(ahead({ x: -2.7, z: 0.2 }, Math.PI / 2)).toBeCloseTo(0.42, 1); expect(ahead({ x: 0, z: 0.4 }, 0)).toBeGreaterThan(2.5); });
});
