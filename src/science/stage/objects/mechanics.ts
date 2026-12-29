// Mechanics apparatus for the stage, built to the dimensions of real school kit. Each builder returns a
// group whose origin is documented, so experiments can place and animate it. Shapes are made from
// lathe profiles, extruded cross-sections and rounded boxes, not bare primitives: a slotted mass has its
// slot, a pulley its groove and spokes, a runway its extruded profile and printed scale.

import * as THREE from 'three';
import { loadGlb } from '../glb';
import carUrl from '../models/dynamics-car.glb?url';
import { cached, canvasTexture, mesh, rbox } from '../geometry';
import type { MatName, MaterialLibrary } from '../materials';

const lathe = (key: string, pts: [number, number][], seg: number) => cached(key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));

/** Aluminium runway (track), length L along +x from its origin, its top surface at y = 0.
 *  Extruded cross-section: base plate with two raised lips; a printed millimetre scale on the front lip. */
export function runway(lib: MaterialLibrary, L: number, detail: number) {
  const g = new THREE.Group(); g.name = 'runway';
  const W = 0.14, base = 0.006, lip = 0.012, lipT = 0.006;
  const s = new THREE.Shape(); // cross-section in (z, y)
  s.moveTo(-W / 2, -base); s.lineTo(W / 2, -base); s.lineTo(W / 2, lip); s.lineTo(W / 2 - lipT, lip); s.lineTo(W / 2 - lipT, 0); s.lineTo(-W / 2 + lipT, 0); s.lineTo(-W / 2 + lipT, lip); s.lineTo(-W / 2, lip); s.closePath();
  const geo = cached(`runway${L}`, () => { const e = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 2 }); e.rotateY(Math.PI / 2); return e; });
  const alu = lib.get('aluminium') as THREE.MeshStandardMaterial;
  g.add(mesh(geo, alu));
  // Printed scale along the front lip (0 at the far end), so positions can be read off the track.
  const sc = canvasTexture(4096, 64, (c) => {
    c.fillStyle = '#e9ecef'; c.fillRect(0, 0, 4096, 64); c.fillStyle = '#20252b'; c.font = 'bold 20px Arial';
    const mm = Math.round(L * 1000);
    for (let i = 0; i <= mm; i += 10) { const x = (i / mm) * 4086 + 5; const big = i % 100 === 0; c.fillRect(x, 0, 2, big ? 34 : i % 50 === 0 ? 24 : 14); if (big) c.fillText(String(i / 10), x + 4, 56); }
  });
  const strip = mesh(new THREE.PlaneGeometry(L, lip + base - 0.002), lib.own(new THREE.MeshStandardMaterial({ map: sc.tex, roughness: 0.6 })), [L / 2, (lip - base) / 2, W / 2 + 0.0013], { cast: false });
  g.add(strip);
  // End stop with a rubber buffer at the far end; adjustable feet under both ends.
  g.add(mesh(rbox(0.012, 0.03, W, 0.003, 2), lib.get('steelDark'), [-0.006, 0.012, 0]));
  g.add(mesh(rbox(0.008, 0.02, 0.06, 0.004, 2), lib.get('rubber'), [0.004, 0.014, 0]));
  for (const x of [0.03, L - 0.03]) for (const z of [-0.055, 0.055]) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.006, Math.round(16 * detail)), lib.get('rubber'), [x, -base - 0.003, z]));
  return g;
}

/** Bench pulley: a G-clamp on the bench edge carrying a bracket and a grooved, spoked wheel.
 *  Origin: wheel centre. The clamp grips a bench edge at x = −0.035, top at y = −topDrop. */
export function pulley(lib: MaterialLibrary, r: number, topDrop: number, detail: number) {
  const g = new THREE.Group(); g.name = 'pulley';
  const seg = Math.round(48 * detail);
  // Wheel: lathe profile with a V groove for the string, then hub; spokes as rounded bars.
  const w = 0.012;
  const prof: [number, number][] = [[0.004, -w / 2], [r * 0.32, -w / 2], [r * 0.36, -w * 0.18], [r * 0.86, -w * 0.18], [r * 0.9, -w / 2], [r + 0.002, -w / 2], [r + 0.002, -w * 0.38], [r - 0.003, 0], [r + 0.002, w * 0.38], [r + 0.002, w / 2], [r * 0.9, w / 2], [r * 0.86, w * 0.18], [r * 0.36, w * 0.18], [r * 0.32, w / 2], [0.004, w / 2]];
  const wheel = new THREE.Group(); wheel.name = 'wheel';
  const rim = mesh(lathe(`pulley-${r}-${seg}`, prof, seg), lib.get('plasticWhite')); rim.rotation.x = Math.PI / 2; wheel.add(rim);
  for (let i = 0; i < 4; i++) { const sp = mesh(rbox(r * 0.55, 0.003, 0.004, 0.0012, 1), lib.get('plasticWhite'), [0, 0, 0]); sp.rotation.z = (i * Math.PI) / 4 * 2 + Math.PI / 4; sp.position.set(Math.cos(sp.rotation.z) * r * 0.6, Math.sin(sp.rotation.z) * r * 0.6, 0); wheel.add(sp); }
  wheel.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, w + 0.004, 20), lib.get('brass'), [0, 0, 0]).rotateX(Math.PI / 2));
  g.add(wheel);
  // Axle, and a fork bracket beside the wheel on an upright standing on the clamp.
  g.add(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.034, 12), lib.get('stainless'), [0, 0, 0]).rotateX(Math.PI / 2));
  for (const z of [-0.012, 0.012]) {
    g.add(mesh(rbox(0.044, 0.014, 0.004, 0.0015, 2), lib.get('steelDark'), [-0.014, 0, z]));
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.003, 6), lib.get('stainless'), [0, 0, z + Math.sign(z) * 0.0035]).rotateX(Math.PI / 2));
  }
  g.add(mesh(rbox(0.01, topDrop, 0.032, 0.003, 2), lib.get('steelDark'), [-0.034, -topDrop / 2, 0]));
  // G-clamp on the bench end (bench top at y = −topDrop, end face at x = −0.035, 40 mm thick top):
  // a C-frame whose jaws reach back over and under the worktop, a screw with a swivel pad and tommy bar.
  const C = new THREE.Shape(); const t = 0.01, hgt = 0.085, reach = 0.05;
  C.moveTo(0, 0); C.lineTo(reach, 0); C.lineTo(reach, t); C.lineTo(t, t); C.lineTo(t, hgt - t); C.lineTo(reach, hgt - t); C.lineTo(reach, hgt); C.lineTo(0, hgt); C.closePath();
  const cg = cached('gclamp', () => { const e = new THREE.ExtrudeGeometry(C, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2 }); e.translate(0, 0, -0.008); return e; });
  const frame = mesh(cg, lib.get('frameCharcoal')); frame.rotation.y = Math.PI; frame.position.set(-0.035 + t + 0.003, -topDrop - (hgt - t), 0); g.add(frame);
  const jawTop = -topDrop - hgt + 2 * t, under = -topDrop - 0.04;
  g.add(mesh(new THREE.CylinderGeometry(0.0045, 0.0045, under - jawTop + 0.03, 14), lib.get('stainless'), [-0.058, (under + jawTop - 0.03) / 2, 0]));
  g.add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 18), lib.get('stainless'), [-0.058, under - 0.002, 0]));
  const bar = mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.05, 10), lib.get('stainless'), [-0.058, jawTop - 0.028, 0]); bar.rotation.x = Math.PI / 2; g.add(bar);
  return { group: g, wheel };
}

/** A 20 g slotted mass: brass disc 25 mm across, 5 mm thick, with a slot to its centre.
 *  Shared geometry; origin at the centre of its bottom face. */
export function slottedMassGeometry(detail: number) {
  return cached(`slotted-${detail}`, () => {
    const R = 0.0125, slot = 0.0034, seg = Math.round(40 * detail);
    const s = new THREE.Shape();
    const a0 = Math.asin(slot / R);
    s.absarc(0, 0, R, a0, Math.PI * 2 - a0, false); s.lineTo(0.0036, -slot); s.absarc(0, 0, 0.0036, -Math.PI / 2, Math.PI / 2, true); s.lineTo(R * Math.cos(a0), slot);
    const e = new THREE.ExtrudeGeometry(s, { depth: 0.0046, bevelEnabled: true, bevelThickness: 0.0003, bevelSize: 0.0004, bevelSegments: 1, curveSegments: seg });
    e.rotateX(-Math.PI / 2); e.translate(0, 0.0003, 0); return e;
  });
}
export const MASS_H = 0.0052;

/** Mass hanger: a 20 g base disc on a stem with a hook at the top. Origin: bottom of the base. */
export function massHanger(lib: MaterialLibrary, detail: number) {
  const g = new THREE.Group(); g.name = 'hanger';
  g.add(mesh(lathe(`hanger-base-${detail}`, [[0, 0], [0.0125, 0], [0.0128, 0.0008], [0.0128, 0.0036], [0.0125, 0.0044], [0.0032, 0.0044], [0.0032, 0.0052], [0, 0.0052]], Math.round(36 * detail)), lib.get('stainless')));
  g.add(mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.07, 12), lib.get('stainless'), [0, 0.04, 0]));
  const hook = mesh(new THREE.TorusGeometry(0.006, 0.0013, 8, 20, Math.PI * 1.5), lib.get('stainless'), [0, 0.081, 0]); hook.rotation.z = -Math.PI / 4; g.add(hook);
  return g;
}

/** Light gate on a stand straddling the runway: two posts, a top bar, an emitter and detector at card
 *  height, and an LED that lights while the beam is blocked. Origin: on the runway centre line, at the
 *  runway surface. Returns the LED so the experiment can switch it. */
export function lightGate(lib: MaterialLibrary, beamY: number) {
  const g = new THREE.Group(); g.name = 'light-gate';
  const span = 0.09, postH = beamY + 0.03;
  for (const z of [-span, span]) {
    g.add(mesh(rbox(0.024, postH, 0.02, 0.005, 2), lib.get('plasticBlue'), [0, postH / 2, z]));
    g.add(mesh(rbox(0.05, 0.008, 0.04, 0.003, 2), lib.get('steelDark'), [0, 0.004, z]));
    const lens = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 16), lib.get('lcdGlass'), [0, beamY, z - Math.sign(z) * 0.011]); lens.rotation.x = Math.PI / 2; g.add(lens);
  }
  g.add(mesh(rbox(0.026, 0.02, span * 2 + 0.02, 0.006, 2), lib.get('plasticBlue'), [0, postH + 0.006, 0]));
  const led = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 14), lib.get('ledOff'), [0, postH + 0.0175, -span + 0.01], { cast: false });
  g.add(led);
  const label = canvasTexture(256, 64, (c) => { c.fillStyle = '#1f4f8c'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#fff'; c.font = 'bold 30px Arial'; c.fillText('LIGHT GATE', 30, 44); });
  const lp = mesh(new THREE.PlaneGeometry(0.06, 0.015), lib.own(new THREE.MeshStandardMaterial({ map: label.tex, roughness: 0.5 })), [0.0131, postH + 0.006, 0.02], { cast: false }); lp.rotation.y = Math.PI / 2; g.add(lp);
  return { group: g, led, postH };
}

/** Data logger: a sloped-face instrument with an LCD, keys and a cable gland. Origin: under its centre.
 *  The LCD is a canvas the experiment writes engine readings to. */
export function dataLogger(lib: MaterialLibrary) {
  const g = new THREE.Group(); g.name = 'data-logger';
  const s = new THREE.Shape(); s.moveTo(-0.07, 0); s.lineTo(0.07, 0); s.lineTo(0.07, 0.075); s.lineTo(-0.07, 0.03); s.closePath(); // side profile: low at the front (+z), high at the back
  const body = cached('logger-body', () => { const e = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 3 }); e.translate(0, 0, -0.1); e.rotateY(Math.PI / 2); return e; });
  g.add(mesh(body, lib.get('plasticGrey')));
  const slope = Math.atan2(0.045, 0.14);
  // Face-local frame: x across, y out of the face, z down the slope towards the learner.
  const face = new THREE.Group(); face.position.set(0, 0.0525 + 0.0062, 0); face.rotation.x = slope; g.add(face);
  face.add(mesh(rbox(0.17, 0.004, 0.11, 0.0018, 2), lib.get('plasticDark'), [0, 0.002, 0]));
  const lcd = canvasTexture(512, 224, () => undefined);
  const screen = mesh(new THREE.PlaneGeometry(0.15, 0.065), lib.own(new THREE.MeshBasicMaterial({ map: lcd.tex, toneMapped: false })), [0, 0.0045, -0.012], { cast: false }); screen.rotation.x = -Math.PI / 2; face.add(screen);
  const cover = mesh(new THREE.PlaneGeometry(0.152, 0.067), lib.get('lcdGlass'), [0, 0.0049, -0.012], { cast: false }); cover.rotation.x = -Math.PI / 2; face.add(cover);
  const keyM: MatName[] = ['plasticBlue', 'plasticWhite', 'plasticWhite', 'lampTail'];
  keyM.forEach((m, i) => face.add(mesh(rbox(0.022, 0.006, 0.012, 0.003, 2), lib.get(m), [-0.045 + i * 0.03, 0.006, 0.04])));
  g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.012, 14), lib.get('rubber'), [0.0, 0.02, -0.077]).rotateX(Math.PI / 2));
  const write = (title: string, value: string, sub: string) => {
    const c = lcd.g; c.fillStyle = '#101417'; c.fillRect(0, 0, 512, 224);
    c.fillStyle = '#a9b99a'; c.fillRect(10, 10, 492, 204);
    c.fillStyle = '#26301f'; c.font = 'bold 26px Arial'; c.fillText(title, 26, 44);
    c.font = 'bold 92px "Courier New", monospace'; c.textAlign = 'right'; c.fillText(value, 486, 150); c.textAlign = 'left';
    c.font = 'bold 24px Arial'; c.fillText(sub, 26, 196); lcd.tex.needsUpdate = true;
  };
  return { group: g, write };
}

/** Packing under the raised end of the runway: 10 mm plywood blocks, then 1 mm card shims, showing
 *  the raise the learner set (nominal: the engine's small placement scatter is invisible at this size). */
export function packing(lib: MaterialLibrary) {
  const g = new THREE.Group(); g.name = 'packing';
  const blocks: THREE.Mesh[] = [], cards: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) { const b = mesh(rbox(0.06, 0.0098, 0.1, 0.0015, 1), lib.get('plywood')); b.visible = false; g.add(b); blocks.push(b); }
  for (let i = 0; i < 10; i++) { const c = mesh(rbox(0.055, 0.00095, 0.09, 0.0002, 1), lib.get(i % 2 ? 'paper' : 'cabinet')); c.visible = false; g.add(c); cards.push(c); }
  const set = (mm: number) => {
    const n10 = Math.min(4, Math.floor(mm / 10 + 1e-6)); const n1 = Math.min(10, Math.round(mm - n10 * 10));
    let y = 0;
    blocks.forEach((b, i) => { b.visible = i < n10; if (b.visible) { b.position.set(0, y + 0.0049, (i % 2) * 0.003); y += 0.01; } });
    cards.forEach((c, i) => { c.visible = i < n1; if (c.visible) { c.position.set(0.002 * (i % 3), y + 0.0005, 0); y += 0.001; } });
    return y;
  };
  return { group: g, set };
}

/** The dynamics car (PL-05's trolley), modelled in Blender (scripts/stage/dynamics_car.py). Origin: on
 *  the track surface under the centre of the car; front towards +x. Falls back to a simpler car built
 *  here if the model cannot be loaded (offline before first use). */
export interface Car { group: THREE.Group; wheels: THREE.Object3D[]; pegs: THREE.Vector3[]; card: { y0: number; y1: number; half: number }; eye: THREE.Vector3; fallback: boolean }
export async function loadCar(lib: MaterialLibrary): Promise<Car> {
  const pegs = [new THREE.Vector3(-0.074, 0.031, 0), new THREE.Vector3(-0.028, 0.031, 0)];
  const card = { y0: 0.095, y1: 0.117, half: 0.05 }; const eye = new THREE.Vector3(0.1095, 0.022, 0);
  try {
    const model = await loadGlb(carUrl);
    const group = new THREE.Group(); group.name = 'car'; group.add(model);
    const map: Record<string, MatName> = { paint: 'carPaint', glass: 'carGlass', chrome: 'chrome', steel: 'stainless', rubber: 'tyre', hub: 'plasticWhite', plastic_dark: 'plasticDark', lamp_head: 'lampHead', lamp_tail: 'lampTail' };
    model.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true;
      const n = (Array.isArray(m.material) ? m.material[0] : m.material).name.replace(/\.\d+$/, '');
      if (map[n]) m.material = lib.get(map[n]);
    });
    const wheels = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'].map((n) => model.getObjectByName(n)).filter((w): w is THREE.Object3D => !!w);
    return { group, wheels, pegs, card, eye, fallback: false };
  } catch {
    return { ...fallbackCar(lib), pegs, card, eye, fallback: true };
  }
}

function fallbackCar(lib: MaterialLibrary) {
  const group = new THREE.Group(); group.name = 'car';
  const s = new THREE.Shape(); [[-0.1, 0.015], [0.095, 0.015], [0.101, 0.024], [0.101, 0.037], [0.093, 0.046], [0.044, 0.05], [0.03, 0.084], [-0.004, 0.087], [-0.006, 0.05], [-0.1, 0.049]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  const body = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 3 }); body.translate(0, 0, -0.04);
  group.add(mesh(body, lib.get('carPaint')));
  const wheels: THREE.Object3D[] = [];
  for (const [x, z] of [[0.062, -0.0465], [0.062, 0.0465], [-0.062, -0.0465], [-0.062, 0.0465]]) {
    const w = new THREE.Group(); w.position.set(x, 0.0182, z);
    w.add(mesh(new THREE.TorusGeometry(0.0122, 0.006, 12, 32), lib.get('tyre')));
    w.add(mesh(new THREE.CylinderGeometry(0.0094, 0.0094, 0.0105, 24), lib.get('plasticWhite')).rotateX(Math.PI / 2));
    group.add(w); wheels.push(w);
  }
  group.add(mesh(rbox(0.1, 0.022, 0.0016, 0.0006, 1), lib.get('plasticDark'), [0.011, 0.106, 0]));
  return { group, wheels };
}
