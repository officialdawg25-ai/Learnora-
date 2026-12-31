// Straight-chain molecules built from bond lengths and the tetrahedral angle, for the ball-and-stick model.
// 1 ångström is drawn as 1.35 cm. Bond lengths in ångström: C–C 1.54, C–H 1.09, C–O 1.43, C=O 1.21, O–H 0.96.
import { Vector3 } from 'three';
export interface Atom { el: 'C' | 'H' | 'O'; at: Vector3 }
export type Bond = [number, number, 1 | 2];
const SCALE = 0.0135, HALF = (109.47 / 2) * (Math.PI / 180);
/** Family 1 alkane, 2 alcohol, 3 carboxylic acid; n carbon atoms. */
export function moleculeAtoms(family: number, n: number): { atoms: Atom[]; bonds: Bond[] } {
  const atoms: Atom[] = [], bonds: Bond[] = [], add = (el: Atom['el'], at: Vector3, to?: number, order: 1 | 2 = 1) => { atoms.push({ el, at }); if (to !== undefined) bonds.push([to, atoms.length - 1, order]); return atoms.length - 1; };
  // The backbone zigzags in the plane of the page: directions along +x, up and down in turn.
  const dir = (i: number) => new Vector3(Math.sin(HALF), i % 2 ? -Math.cos(HALF) : Math.cos(HALF), 0), C: number[] = []; let p = new Vector3();
  for (let i = 0; i < n; i++) { C.push(add('C', p.clone(), i ? C[i - 1] : undefined)); p = p.clone().addScaledVector(dir(i), 1.54); }
  for (let i = 0; i < n; i++) {
    const c = atoms[C[i]].at, last = i === n - 1, acid = last && family === 3, up = i % 2 ? 1 : -1; // the free side of this carbon
    if (acid) { const out = dir(i).setZ(0).normalize(), a = Math.PI / 180 * 60; const o1 = add('O', c.clone().addScaledVector(new Vector3(0, up, 0), 1.21), C[i], 2); void o1; const single = add('O', c.clone().addScaledVector(out, 1.36), C[i]); add('H', atoms[single].at.clone().addScaledVector(new Vector3(Math.cos(a), up * Math.sin(a), 0), 0.96), single); if (n === 1) add('H', c.clone().addScaledVector(new Vector3(-Math.sin(HALF * 1.1), Math.cos(HALF * 1.1), 0), 1.09), C[i]); continue; }
    for (const z of [-1, 1]) add('H', c.clone().add(new Vector3(0, up * Math.cos(HALF), z * Math.sin(HALF)).multiplyScalar(1.09)), C[i]);
    if (i === 0) add('H', c.clone().add(new Vector3(-Math.sin(HALF), Math.cos(HALF), 0).multiplyScalar(1.09)), C[i]);
    if (last && family === 1) add('H', c.clone().addScaledVector(dir(i), 1.09), C[i]);
    if (last && family === 2) { const o = add('O', c.clone().addScaledVector(dir(i), 1.43), C[i]); add('H', atoms[o].at.clone().addScaledVector(dir(i + 1), 0.96), o); }
  }
  const mid = atoms.reduce((a, q) => a.add(q.at), new Vector3()).divideScalar(atoms.length); for (const a of atoms) a.at.sub(mid).multiplyScalar(SCALE); return { atoms, bonds };
}
