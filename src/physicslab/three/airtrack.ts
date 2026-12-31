// The linear air track shared by the momentum, first-law and collision practicals: track, gliders and blower.

import * as THREE from 'three';
import type { MaterialLibrary } from '../../science/stage/materials';
import { mesh, rbox } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { plastic } from '../../science/stage/objects/parts';
import { BENCH } from './room';

/** Height of a glider's origin above the bench, floating and resting. */
export const GLIDER_Y = { on: 0.071, off: 0.0694 };
/** The track, 1.30 m long: x −0.70 to 0.60 about its own origin, which stands on the bench. */
export function airTrack(lib: MaterialLibrary): THREE.Group {
    // Triangular box-section track on two feet, with its two rows of air holes and a printed scale.
    const track = new THREE.Group(), alu = dress(new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.34, metalness: 1 }), { grain: { size: 0.0007, bump: 0.00001, rough: 0.12, tone: 0.02 } });
    const sec = new THREE.Shape(); sec.moveTo(-0.034, 0); sec.lineTo(0.034, 0); sec.lineTo(0.034, 0.012); sec.lineTo(0.004, 0.042); sec.lineTo(-0.004, 0.042); sec.lineTo(-0.034, 0.012); sec.closePath(); const tg = new THREE.ExtrudeGeometry(sec, { depth: 1.3, bevelEnabled: false }); tg.translate(0, 0, -0.65); tg.rotateY(Math.PI / 2); track.add(mesh(tg, alu, [-0.05, 0.036, 0]));
    const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0009, 8), new THREE.MeshBasicMaterial({ color: 0x20262a }), 128), at = new THREE.Object3D(); for (let i = 0; i < 128; i++) { const k = i % 2; at.position.set(-0.68 + Math.floor(i / 2) * 0.02, 0.036 + (k ? 0.032 : 0.022), (k ? 0.014 : 0.024) + 0.0003); at.rotation.set(-Math.PI / 4, 0, 0); at.updateMatrix(); holes.setMatrixAt(i, at.matrix); } track.add(holes);
    for (const x of [-0.6, 0.5]) { track.add(mesh(rbox(0.032, 0.026, 0.11, 0.004, 3), plastic(0x2b3036), [x, 0.021, 0])); for (const z of [-0.042, 0.042]) track.add(mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.01, 20), lib.get('rubber'), [x, 0.005, z])); }
    for (const x of [-0.702, 0.602]) track.add(mesh(rbox(0.006, 0.06, 0.07, 0.002, 2), plastic(0x2b3036), [x, 0.058, 0]));
  return track;
}
/** An inverted-V glider with a bumper at one end (`left`: the glider that comes from the left) and, if wanted, a card for the gates. */
export function glider(lib: MaterialLibrary, color: number, left: boolean, card = left, pad?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
 const v = new THREE.Shape(); v.moveTo(-0.039, -0.02); v.lineTo(-0.0055, 0.0135); v.lineTo(0.0055, 0.0135); v.lineTo(0.039, -0.02); v.lineTo(0.036, -0.0225); v.lineTo(0.0043, 0.0095); v.lineTo(-0.0043, 0.0095); v.lineTo(-0.036, -0.0225); v.closePath(); const e = new THREE.ExtrudeGeometry(v, { depth: 0.136, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0006, bevelSegments: 2 }); e.translate(0, 0, -0.068); e.rotateY(Math.PI / 2); g.add(mesh(e, dress(new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.55 }), {})));
      for (const x of [-0.045, 0.045]) { const p = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.066, 12), lib.get('stainless'), [x, 0.003, 0]); p.rotation.x = Math.PI / 2; g.add(p); } const tip = mesh(rbox(0.006, 0.02, 0.012, 0.002, 2), pad ?? lib.get('rubber'), [left ? 0.0715 : -0.0715, 0.004, 0]); tip.name = 'pad'; g.add(tip);
      if (card) { g.add(mesh(rbox(0.1, 0.045, 0.0016, 0.0004, 1), plastic(0x15171a, 0.8), [0, 0.0365, 0])); }
  return g;
}
/** The blower, its switch and the hose to the end of the track at depth Z. */
export function airBlower(lib: MaterialLibrary, lamp: THREE.Material, Z: number): { box: THREE.Group; sw: THREE.Mesh; hose: THREE.Object3D[] } {
    const bl = new THREE.Group(), at = new THREE.Object3D(), shell = plastic(0x4b5a68, 0.5); bl.add(mesh(rbox(0.17, 0.12, 0.14, 0.016, 5), shell, [0, 0.068, 0])); for (const x of [-0.06, 0.06]) for (const z of [-0.045, 0.045]) bl.add(mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.01, 18), lib.get('rubber'), [x, 0.005, z]));
    for (let i = 0; i < 7; i++) bl.add(mesh(rbox(0.07, 0.003, 0.003, 0.001, 1), plastic(0x14181b, 0.8), [-0.035, 0.042 + i * 0.009, 0.0705])); const sw = mesh(rbox(0.024, 0.03, 0.008, 0.003, 3), lamp, [0.05, 0.075, 0.072]); bl.add(sw); bl.position.set(-0.56, BENCH, -0.6);
    const hose = new THREE.CatmullRomCurve3([[-0.64, 0.08, -0.6], [-0.72, 0.082, -0.58], [-0.775, 0.07, -0.45], [-0.765, 0.058, -0.33], [-0.705, 0.056, Z]].map(([x, y, z]) => new THREE.Vector3(x, BENCH + y, z))); const hm = mesh(new THREE.TubeGeometry(hose, 90, 0.013, 14), plastic(0x23282c, 0.6)); const fr = hose.getSpacedPoints(46), ribs = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0135, 0.0016, 6, 18), plastic(0x2f363b, 0.55), 45); for (let i = 0; i < 45; i++) { at.position.copy(fr[i]); at.lookAt(fr[i + 1]); at.updateMatrix(); ribs.setMatrixAt(i, at.matrix); }
  return { box: bl, sw, hose: [hm, ribs] };
}
/** The blower's switch glows green while it runs. (Selectable apparatus owns copies of its materials, so ask the mesh.) */
export function switchLamp(sw: THREE.Mesh, on: boolean) { const m = sw.material as THREE.MeshStandardMaterial; m.color.setHex(on ? 0x1f8f3e : 0x3a4046); m.emissive.setHex(on ? 0x1fae44 : 0); m.emissiveIntensity = 0.8; }
