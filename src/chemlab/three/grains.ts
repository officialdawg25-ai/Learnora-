// Solids as they look: powders and crystals as a rough heap, marble as chips, ice as wet broken lumps. How
// much is drawn follows the mass the engine gives; the shapes are only drawing.
import * as THREE from 'three';
import { dress } from '../../science/stage/look';

const rnd = (k: number) => { const x = Math.sin(k * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
type Kind = 'powder' | 'crystals' | 'sand' | 'mixture' | 'chips' | 'ice';
export function kindOf(id: string): Kind { return id === 'marble-chips' ? 'chips' : id === 'crushed-ice' ? 'ice' : id === 'sand' ? 'sand' : id === 'sand-salt-mixture' ? 'mixture' : id === 'marble-powder' || id === 'precipitate' ? 'powder' : 'crystals'; }
const HEAP: Record<Kind, { colour: number; size: number; tone: number; rough: number }> = {
  powder: { colour: 0xf6f5f1, size: 0.0005, tone: 0.03, rough: 0.96 }, crystals: { colour: 0xf4f7f9, size: 0.0011, tone: 0.1, rough: 0.5 },
  sand: { colour: 0xc9a873, size: 0.0008, tone: 0.24, rough: 0.92 }, mixture: { colour: 0xd8c8a8, size: 0.0009, tone: 0.3, rough: 0.85 },
  chips: { colour: 0xe9e7e1, size: 0.002, tone: 0.1, rough: 0.7 }, ice: { colour: 0xf0f8fd, size: 0.002, tone: 0.05, rough: 0.2 },
};
/** Broken lumps scattered by `place`. */
export function lumps(kind: 'chips' | 'ice' | 'crystals', n: number, size: number, place: (k: number, r: (j: number) => number) => THREE.Vector3): THREE.InstancedMesh {
  const mat = kind === 'ice' ? dress(new THREE.MeshPhysicalMaterial({ color: 0xf0f9ff, transparent: true, opacity: 0.72, roughness: 0.16, clearcoat: 1, ior: 1.31, envMapIntensity: 1.4 }), { glass: { edge: 0.95, tint: 0xcfe2ec }, scatter: { colour: 0xe4f4ff, strength: 0.9 }, grain: { size: 0.002, bump: 0.0003, rough: 0.12 } })
    : dress(new THREE.MeshStandardMaterial({ color: HEAP[kind].colour, roughness: HEAP[kind].rough, flatShading: true }), { grain: { size: 0.0012, bump: 0.0002, rough: 0.1, tone: 0.1 } });
  const geo = new THREE.IcosahedronGeometry(1, 0), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const h = rnd(Math.round(p.getX(i) * 50) + Math.round(p.getY(i) * 70) * 3 + Math.round(p.getZ(i) * 90) * 7), k = 0.72 + h * 0.5; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.82, p.getZ(i) * k); } geo.computeVertexNormals();
  const m = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D();
  for (let k = 0; k < n; k++) { const r = (j: number) => rnd(k * 7.3 + j); o.position.copy(place(k, r)); o.rotation.set(r(1) * 6.3, r(2) * 6.3, r(3) * 6.3); o.scale.setScalar(size * (0.7 + r(4) * 0.6)); o.updateMatrix(); m.setMatrixAt(k, o.matrix); }
  m.instanceMatrix.needsUpdate = true; m.renderOrder = 1; return m;
}
/** A solid filling a round container of radius r to about height h, its top uneven; `peak` > 0 heaps it in the middle. */
export function grains(id: string, r: number, h: number, peak = 0.12): THREE.Object3D {
  const kind = kindOf(id), look = HEAP[kind], g = new THREE.Group();
  if (kind === 'ice' || kind === 'chips') {
    const size = kind === 'ice' ? 0.0068 : 0.0052, perLayer = Math.max(3, Math.round((r / size) ** 2 * 0.5)), n = Math.min(150, Math.round(perLayer * Math.max(1, h / (size * 1.35))));
    g.add(lumps(kind, n, size, (k, q) => { const a = k * 2.39996, d = Math.sqrt(((k % perLayer) + 0.5) / perLayer) * Math.max(0.002, r - size); return new THREE.Vector3(Math.cos(a) * d, size * 0.8 + Math.max(0, h - size * 1.4) * (k / n) + q(9) * 0.002, Math.sin(a) * d); })); return g;
  }
  const R = 16, S = 40, pts: number[] = [], idx: number[] = [], top = (d: number, a: number) => h * (1 + peak * (1 - d * d * 1.6)) + (Math.sin(a * 3 + d * 7) + Math.sin(a * 7 + d * 13)) * 0.0005;
  for (let i = 0; i <= R; i++) for (let j = 0; j < S; j++) { const d = i / R, a = (j / S) * Math.PI * 2, edge = peak > 0.5 ? Math.max(0, 1 - d * d) : 1; pts.push(Math.cos(a) * d * r, peak > 0.5 ? h * edge + (d < 0.95 ? Math.sin(a * 5 + d * 9) * 0.0003 : 0) : top(d, a), Math.sin(a) * d * r); }
  for (let j = 0; j < S; j++) { const a = (j / S) * Math.PI * 2; pts.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let i = 0; i <= R; i++) for (let j = 0; j < S; j++) { const a = i * S + j, b = i * S + ((j + 1) % S), c = a + S, e = b + S; idx.push(a, b, c, b, e, c); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, dress(new THREE.MeshStandardMaterial({ color: look.colour, roughness: look.rough }), { grain: { size: look.size, bump: look.size * 0.35, rough: 0.12, tone: look.tone } })); m.renderOrder = 1; g.add(m);
  return g;
}
