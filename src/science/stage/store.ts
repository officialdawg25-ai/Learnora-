// The laboratory's storage: an open cupboard with a tall bay for stands and rules and labelled shelves for
// everything else. Each lab fills it with the apparatus of the practical that is open, grouped by what it is
// for, so a learner can find the right thing by reading the shelf labels.

import * as THREE from 'three';
import { mesh, rbox } from './geometry';
import type { MaterialLibrary } from './materials';
import { plastic, printed } from './objects/parts';

export interface Bay { z0: number; z1: number; /** Standing surfaces (m above the floor), lowest first. */ shelves: number[] }
export interface ShelfUnit { group: THREE.Group; bays: Bay[]; /** Where an item's centre stands, x. */ x: number; face: 1 | -1; front: number; h: number; plate(text: string, bay: number, shelf: number): THREE.Mesh; title(text: string): THREE.Mesh }

/** An open cupboard against a side wall. `face` is the way it opens along x (+1 towards +x). */
export function shelfUnit(lib: MaterialLibrary, o: { wall: number; face: 1 | -1; bays: Bay[]; h: number; depth: number }): ShelfUnit {
  const g = new THREE.Group(); g.name = 'store'; const { wall, face, bays, h, depth } = o, T = 0.025, cx = wall + face * depth / 2, front = wall + face * depth;
  const z0 = bays[0].z0, z1 = bays[bays.length - 1].z1, len = z1 - z0, zc = (z0 + z1) / 2, shell = lib.get('cabinet'), oak = lib.get('oakEdge');
  g.add(mesh(rbox(T, h, len + T, 0.004, 1), shell, [wall + face * T / 2, h / 2, zc], { cast: false })); // back
  for (const y of [0.05, h - T / 2]) g.add(mesh(rbox(depth, y === 0.05 ? 0.1 : T, len + T, 0.005, 2), y === 0.05 ? lib.get('skirting') : shell, [cx, y, zc], { cast: false }));
  for (const z of [...bays.map((b) => b.z0), z1]) g.add(mesh(rbox(depth, h, T, 0.005, 2), shell, [cx, h / 2, z], { cast: false }));
  for (const b of bays) for (const y of b.shelves) g.add(mesh(rbox(depth - 0.01, T, b.z1 - b.z0 - T, 0.004, 2), oak, [cx, y - T / 2, (b.z0 + b.z1) / 2], { cast: false }));
  const sign = (text: string, w: number, hh: number, bg: string, y: number, z: number) => {
    const m = printed(w, hh, 1024, (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; let s = H * 0.62; c.font = `bold ${s}px Arial`; const tw = c.measureText(text).width; if (tw > W * 0.94) { s *= (W * 0.94) / tw; c.font = `bold ${s}px Arial`; } c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H * 0.54); }, 0.45);
    m.rotation.y = face * Math.PI / 2; m.position.set(front + face * 0.004, y, z); return m;
  };
  const unit: ShelfUnit = { group: g, bays, x: cx + face * 0.03, face, front, h,
    plate(text, bay, shelf) { const b = bays[bay]; const w = Math.min(b.z1 - b.z0 - 0.06, 0.05 + text.length * 0.021); const m = sign(text, w, 0.04, '#23466f', b.shelves[shelf] - 0.022, (b.z0 + b.z1) / 2); g.add(m); return m; },
    title(text) { const m = sign(text, Math.min(len, 0.1 + text.length * 0.034), 0.075, '#1b6b45', h + 0.055, zc); g.add(m); return m; } };
  return unit;
}

/** Centres for items of the given widths along a shelf from z0 to z1, evenly spaced and never overlapping
 *  while they fit; if they do not fit they are set in two staggered rows (depth offset returned too). */
export function spread(widths: number[], z0: number, z1: number, gap = 0.02, rows = true): { z: number; back: boolean }[] {
  const total = widths.reduce((a, b) => a + b, 0), room = z1 - z0;
  if (rows && widths.length > 1 && total + gap * (widths.length + 1) > room) { // two rows: tallest are given first by the caller, so they go behind
    const half = Math.ceil(widths.length / 2), a = spread(widths.slice(0, half), z0, z1, 0, false), b = spread(widths.slice(half), z0, z1, 0, false);
    return [...a.map((q) => ({ z: q.z, back: true })), ...b.map((q) => ({ z: q.z, back: false }))];
  }
  const space = Math.min(0.12, (room - total) / (widths.length + 1)); let z = (z0 + z1) / 2 - (total + space * (widths.length - 1)) / 2;
  return widths.map((w) => { const c = z + w / 2; z += w + space; return { z: c, back: false }; });
}

/** A lidded storage crate with clipped ends. */
export function crate(parent: THREE.Object3D, x: number, y: number, z: number, face: number, colour: number) {
  const g = new THREE.Group(), body = plastic(colour, 0.5), lid = plastic(0xd4d8da, 0.5); g.add(mesh(rbox(0.3, 0.17, 0.26, 0.012, 3), body, [0, 0.086, 0], { cast: false })); g.add(mesh(rbox(0.32, 0.022, 0.28, 0.008, 3), lid, [0, 0.182, 0], { cast: false }));
  g.add(mesh(rbox(0.26, 0.012, 0.268, 0.004, 2), body, [0, 0.13, 0], { cast: false })); for (const s of [-1, 1]) g.add(mesh(rbox(0.03, 0.05, 0.012, 0.003, 2), lid, [s * 0.09, 0.168, 0.136], { cast: false })); g.position.set(x, y + 0.001, z); g.rotation.y = face * Math.PI / 2; parent.add(g);
}
