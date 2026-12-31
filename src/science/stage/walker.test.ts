import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Spot } from './floor';
import { physicsFloor } from './room';
import { overhangs, visibleBox } from './walker';

const benches = { trolley: { x0: -1.45, x1: 1.25 }, others: { x0: -1.9, x1: 1.9 } } as const;
const box = (b: { x0: number; x1: number }) => ({ ...b, z0: -0.78, z1: 0, y: 0.9 });
const hanger = new THREE.Box3(new THREE.Vector3(1.2, 0.3, -0.4), new THREE.Vector3(1.34, 1.0, -0.28));

describe('walking in the physics room', () => {
  it.each(Object.entries(benches))('goes right round the bench from the front, both ways (%s)', (name, b) => {
    const f = physicsFloor(box(b), name === 'trolley' ? overhangs([hanger], box(b)) : []), start = { x: 0, z: 0.6 }, left = b.x0 - 0.5, right = b.x1 + 0.45;
    const walk = (p: Spot, q: Spot, stride: number) => { for (let i = 0; i < 900; i++) { const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz); if (d < stride) break; p = f.step(p, (dx / d) * stride, (dz / d) * stride); } return p; };
    for (const stride of [0.025, 0.18]) for (const way of [[left, right], [right, left]]) {
      let p: Spot = start; for (const q of [{ x: way[0], z: 0.4 }, { x: way[0], z: -1.17 }, { x: way[1], z: -1.17 }, { x: way[1], z: 0.4 }, start]) { p = walk(p, q, stride); expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThanOrEqual(stride); }
    }
  });
  it('never enters furniture, whatever the direction or the frame rate', () => {
    const f = physicsFloor(box(benches.trolley), overhangs([hanger], box(benches.trolley))); let q = 11; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647; let p: Spot = { x: 0, z: 0.6 };
    for (let i = 0; i < 6000; i++) { const a = rnd() * 6.283, l = rnd() * 0.5; p = f.step(p, Math.cos(a) * l, Math.sin(a) * l); for (const b of f.blocks) expect(p.x > b.x0 && p.x < b.x1 && p.z > b.z0 && p.z < b.z1).toBe(false); expect(Math.abs(p.x)).toBeLessThan(3.6); expect(p.z).toBeGreaterThan(-2.2); expect(p.z).toBeLessThan(3.2); }
  });
  it('measures only the parts that show', () => {
    const g = new THREE.Group(), part = (x: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial()); m.position.x = x; g.add(m); return m; }; part(0); part(2).visible = false; (part(3).material as THREE.Material).visible = false;
    const b = visibleBox(g); expect(b.max.x).toBeCloseTo(0.05); expect(b.min.x).toBeCloseTo(-0.05); expect(g.children).toHaveLength(3);
  });
  it('counts only what stands out past the bench as something to walk round', () => {
    const on = new THREE.Box3(new THREE.Vector3(-0.2, 0.9, -0.5), new THREE.Vector3(0.2, 1.2, -0.2)); expect(overhangs([on], box(benches.trolley))).toHaveLength(0); expect(overhangs([hanger], box(benches.trolley))).toHaveLength(1);
  });
});
