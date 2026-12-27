// Geometry helpers for the stage: rounded boxes (real furniture and equipment has no razor edges),
// soft contact shadows, and thin cylinders between two points (strings, cables, rods).

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const geoCache = new Map<string, THREE.BufferGeometry>();
/** A box with rounded edges and corners (radius r), cached by size. */
export function rbox(w: number, h: number, d: number, r = Math.min(w, h, d) * 0.12, seg = 3): THREE.BufferGeometry {
  const key = `rb:${w}:${h}:${d}:${r}:${seg}`; let g = geoCache.get(key);
  if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2) * 0.999); geoCache.set(key, g); }
  return g;
}
export function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T { let g = geoCache.get(key) as T | undefined; if (!g) { g = make(); geoCache.set(key, g); } return g; }
export function disposeGeometryCache() { for (const g of geoCache.values()) g.dispose(); geoCache.clear(); }

export function mesh(g: THREE.BufferGeometry, m: THREE.Material, at?: [number, number, number], opts: { cast?: boolean; receive?: boolean; name?: string } = {}) {
  const o = new THREE.Mesh(g, m); if (at) o.position.set(...at);
  o.castShadow = opts.cast ?? true; o.receiveShadow = opts.receive ?? true; if (opts.name) o.name = opts.name; return o;
}

let blobTex: THREE.Texture | null = null;
/** A soft contact shadow: a radial gradient lying on a surface, under an object resting on it.
 *  Drawn on every profile, so objects stay grounded even where real-time shadows are switched off. */
export function contactShadow(w: number, d: number, opacity = 0.55): THREE.Mesh {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 64); grd.addColorStop(0, 'rgba(0,0,0,1)'); grd.addColorStop(0.45, 'rgba(0,0,0,.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128); blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(cached('plane1', () => new THREE.PlaneGeometry(1, 1)), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false, color: 0x000000 }));
  m.rotation.x = -Math.PI / 2; m.scale.set(w, d, 1); m.renderOrder = 1; m.castShadow = false; m.receiveShadow = false; m.name = 'contact-shadow';
  return m;
}
export function disposeContactShadow() { blobTex?.dispose(); blobTex = null; }

/** Places a unit cylinder (height 1 along y) between a and b with radius r. */
export function stretch(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const d = new THREE.Vector3().subVectors(b, a); const len = Math.max(1e-5, d.length());
  o.position.copy(a).addScaledVector(d, 0.5); o.scale.set(r, len, r);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
}
export const unitCylinder = (radial = 8) => cached(`ucyl${radial}`, () => new THREE.CylinderGeometry(1, 1, 1, radial, 1, true));

/** A canvas texture for printed text and markings (labels, scales, displays). */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, aniso = 4) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; draw(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; return { tex: t, g, canvas: c };
}
