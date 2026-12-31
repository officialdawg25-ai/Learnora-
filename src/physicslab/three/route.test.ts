import { describe, expect, it } from 'vitest';
import { LEAD_R, Router, type P2, type Rect } from './route';

const AREA: Rect = [-0.6, 0.6, -0.6, -0.02], METER: Rect = [-0.05, 0.05, -0.4, -0.1];
describe('Leads on the bench', () => {
  it('go round what stands in the way, never through it', () => {
    let seed = 5; const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32; const blocks: Rect[] = [METER, [0.2, 0.32, -0.35, -0.2], [-0.4, -0.2, -0.55, -0.3]];
    for (let k = 0; k < 60; k++) { const R = new Router(AREA, blocks), free = (): P2 => { for (;;) { const p: P2 = [-0.58 + r() * 1.16, -0.58 + r() * 0.54]; if (!blocks.some((b) => p[0] > b[0] - 0.012 && p[0] < b[1] + 0.012 && p[1] > b[2] - 0.012 && p[1] < b[3] + 0.012)) return p; } }; const a = free(), z = free(), way = R.lay(a, z); expect([way[0].x, way[0].z]).toEqual(a); expect([way.at(-1)!.x, way.at(-1)!.z]).toEqual(z); expect(way.every((p) => !R.blocked(p.x, p.z))).toBe(true); expect(way.every((p) => p.y === LEAD_R)).toBe(true); }
  });
  it('lift over a lead they have to cross, and lie flat again after it', () => {
    const R = new Router(AREA, []); R.lay([-0.3, -0.3], [0.3, -0.3]); const over = R.lay([0, -0.5], [0, -0.1]), at = over.reduce((m, p) => (Math.abs(p.z + 0.3) < Math.abs(m.z + 0.3) ? p : m)); expect(at.y).toBeGreaterThan(LEAD_R * 2.9); expect(over[0].y).toBe(LEAD_R); expect(over.at(-1)!.y).toBe(LEAD_R);
  });
  it('keep apart from a lead going the same way', () => { const R = new Router(AREA, []); R.lay([-0.3, -0.3], [0.3, -0.3]); const next = R.lay([-0.3, -0.29], [0.3, -0.29]), mid = next.filter((p) => Math.abs(p.x) < 0.2); expect(Math.min(...mid.map((p) => Math.abs(p.z + 0.3)))).toBeGreaterThan(LEAD_R * 2); });
});
