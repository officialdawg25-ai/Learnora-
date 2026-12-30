// Puts a practical's apparatus into the storage cupboard: long things stand in the tall bay, the rest go on
// shelves grouped by what they are for, each shelf labelled.

import * as THREE from 'three';
import { crate, spread, type ShelfUnit } from './store';

export interface ToStore { id: string; name: string; category: string; make: () => THREE.Object3D; spare?: boolean }
export interface Stored { key: string; id: string; name: string; shelf: string; object: THREE.Object3D; spare: boolean; shown?: never | { id: string; name: string; category: string; purpose: string; summary: () => string; parts: THREE.Object3D[]; actions?: () => { id: string; label: string; primary?: boolean }[] } }

/** Which shelf a piece of apparatus belongs on. */
export function shelfFor(category: string): string {
  switch (category) {
    case 'Electrical': case 'Component': case 'electricity': return 'Electricity';
    case 'Measuring': case 'Timing': case 'measurement': return 'Measuring instruments';
    case 'Optics': case 'Light source': return 'Light and optics';
    case 'Spare': return 'Spare: not needed today';
    default: return 'Mechanics';
  }
}
/** Turns a long thing on end and returns its size as it will stand, facing +z, base at y = 0. */
function settle(o: THREE.Object3D, tall: boolean): { g: THREE.Group; size: THREE.Vector3; upright: boolean } {
  const g = new THREE.Group(), inner = new THREE.Group(); inner.add(o); g.add(inner); let b = new THREE.Box3().setFromObject(inner), s = b.getSize(new THREE.Vector3());
  const long = Math.max(s.x, s.z) > 0.62; if (long && tall) { if (s.z > s.x) inner.rotation.x = -Math.PI / 2; else inner.rotation.z = Math.PI / 2; inner.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(inner); s = b.getSize(new THREE.Vector3()); }
  const c = b.getCenter(new THREE.Vector3()); inner.position.sub(new THREE.Vector3(c.x, b.min.y, c.z)); return { g, size: s, upright: s.y > 0.36 || long };
}

export function fillStore(u: ShelfUnit, parent: THREE.Object3D, items: ToStore[]): Stored[] {
  const out: Stored[] = []; u.title('Apparatus for this practical');
  const placed = items.map((i) => { const o = i.make(); o.traverse((x) => { x.visible = true; }); return { i, ...settle(o, true) }; });
  const filled = new Set<string>();
  const put = (list: typeof placed, bay: number, shelf: number, label: string) => {
    if (!list.length) return; filled.add(`${bay}:${shelf}`); const b = u.bays[bay], y = b.shelves[shelf]; list.sort((p, q) => q.size.y - p.size.y); const at = spread(list.map((p) => p.size.x), b.z0 + 0.03, b.z1 - 0.03);
    list.forEach((p, k) => {
      // Deep things are turned end on by the caller's model; nothing may stick out through the back.
      const room = Math.abs(u.front - u.x) * 2, squeeze = Math.min(1, (bay ? (b.shelves[shelf + 1] ?? u.h) - y - 0.045 : u.h - y - 0.05) / p.size.y, 0.36 / Math.max(p.size.z, 0.001), (b.z1 - b.z0 - 0.06) / Math.max(p.size.x, 0.001)); if (squeeze < 1) p.g.scale.setScalar(squeeze);
      p.g.position.set(u.x - (at[k].back ? u.face * room * 0.2 : at.some((q) => q.back) ? -u.face * room * 0.18 : 0), y + 0.001, at[k].z); p.g.rotation.y = u.face * Math.PI / 2; p.g.name = `stored-${p.i.id}`; parent.add(p.g);
      p.g.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) m.castShadow = false; });
      out.push({ key: `store:${p.i.id}`, id: p.i.id, name: p.i.name, shelf: label, object: p.g, spare: !!p.i.spare });
    });
    u.plate(label, bay, shelf);
  };
  put(placed.filter((p) => p.upright), 0, 0, 'Stands and long items');
  const groups = new Map<string, typeof placed>(); for (const p of placed) if (!p.upright) { const k = shelfFor(p.i.category); groups.set(k, [...(groups.get(k) ?? []), p]); }
  // Eye level first: the shelves are filled from the second highest down, spare kit always at the bottom.
  const order = [2, 1, 3, 0], spare = groups.get(shelfFor('Spare')); groups.delete(shelfFor('Spare')); let n = 0;
  for (const [k, list] of groups) if (n < order.length) put(list, 1, order[n++], k); if (spare) put(spare, 1, 0, shelfFor('Spare'));
  // Shelves this practical does not need hold closed, marked crates for the others.
  const empty = [...order.filter((s) => !filled.has(`1:${s}`)).map((s) => [1, s]), ...(filled.has('0:0') ? [] : [[0, 0]])];
  for (const [b, s] of empty) { const bay = u.bays[b], y = bay.shelves[s], n2 = b ? 3 : 1; for (let i = 0; i < n2; i++) for (let k = 0; k < (b ? 1 : 3); k++) crate(parent, u.x - u.face * 0.02, y + k * 0.205, bay.z0 + ((i + 0.5) / n2) * (bay.z1 - bay.z0), u.face, (i + k + s) % 2 ? 0x2f5f9e : 0x5b6670); u.plate('Other practicals', b, s); }
  return out;
}
