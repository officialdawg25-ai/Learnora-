import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { coneAt, fingerBones, graspOf, thumbBones, type Bends, type V } from './grasp';
import { outlineOf } from './hand';

const lathe = (pts: [number, number][]) => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 48))); return g; };
const box = (w: number, h: number, d: number) => { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.y = h / 2; g.add(m); return g; };
const shapes: [string, THREE.Group][] = [
  ['reagent bottle', lathe([[0.049, 0], [0.049, 0.12], [0.03, 0.155], [0.018, 0.17], [0.018, 0.21]])], ['jar', lathe([[0.038, 0], [0.038, 0.12]])], ['conical flask', lathe([[0.043, 0], [0.044, 0.012], [0.019, 0.112], [0.02, 0.143]])],
  ['burette', lathe([[0.0065, 0], [0.0065, 0.66]])], ['thermometer', lathe([[0.003, 0], [0.003, 0.3]])], ['beaker', lathe([[0.036, 0], [0.036, 0.1]])], ['balance', box(0.18, 0.07, 0.22)], ['electrode', box(0.022, 0.12, 0.002)], ['tile', box(0.15, 0.008, 0.15)],
];
/** Points along the middle of every finger and thumb bone, with the bone's thickness there. */
const inside = (g: ReturnType<typeof graspOf>) => [...g.shape.fingers.map((b: Bends, f: number) => fingerBones(f, b)), thumbBones(g.shape.thumb)].flat().flatMap((b) => [0, 0.25, 0.5, 0.75, 1].map((u) => ({ p: [0, 1, 2].map((i) => b.a[i] + (b.b[i] - b.a[i]) * u) as V, r: b.ra + (b.rb - b.ra) * u })));

describe('holding an item', () => {
  it.each(shapes)('%s: no bone of the hand is inside it, and the fingers touch it', (name, o) => {
    const g = graspOf(name, outlineOf(o)), gaps = inside(g).map(({ p, r }) => g.solid(...p) - r);
    expect(Math.min(...gaps)).toBeGreaterThan(-0.0045); // skin gives by up to 4 mm where it presses; the mesh is then cut flat at the surface
    for (const { p } of inside(g)) expect(g.solid(...p)).toBeGreaterThan(0.002); // the middle of a finger is always outside
    if (!['tile'].includes(name)) expect(Math.min(...gaps)).toBeLessThan(0.002);
  });
  it('the thumb does not pass through a finger', () => {
    for (const [name, o] of shapes) { const g = graspOf(name, outlineOf(o)), tip = thumbBones(g.shape.thumb)[2]; for (const b of g.shape.fingers.flatMap((q, f) => fingerBones(f, q))) expect(coneAt(b, ...tip.b) - tip.rb).toBeGreaterThan(-0.0025); }
  });
  it('wide things are held in both hands, narrow ones in one', () => { const two = (n: string) => graspOf(n, outlineOf(shapes.find((s) => s[0] === n)![1])).two; expect(two('balance')).toBe(true); expect(two('jar')).toBe(false); expect(two('burette')).toBe(false); });
  it('measures a shape from its meshes, and leaves out loose contents drawn as many copies', () => {
    const o = lathe([[0.038, 0], [0.038, 0.12]]); o.add(new THREE.InstancedMesh(new THREE.SphereGeometry(1), undefined, 3)); const s = outlineOf(o).at[10]!; expect(s.hx).toBeCloseTo(0.038, 3); expect(s.round).toBe(true);
  });
});
