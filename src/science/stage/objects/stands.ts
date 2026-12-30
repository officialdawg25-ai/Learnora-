// Support and mechanics apparatus drawn from life: a retort stand with boss and clamp, slotted brass
// masses, a vernier caliper and a stopwatch.

import * as THREE from 'three';
import { cached, mesh, rbox, stretch, unitCylinder } from '../geometry';
import { dress } from '../look';
import type { MaterialLibrary } from '../materials';
import { lcd, metal, plastic, printed, type Lcd } from './parts';

const cast = (c = 0x2c3540) => dress(new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.35 }), { grain: { size: 0.0016, bump: 0.00016, rough: 0.14, tone: 0.05 } });

/** A retort stand whose clamp arm ends at (x, y, z), its rod at rodX: cast base, steel rod, a boss with two
 *  thumb screws and a jaw with cork pads. */
export function stand(lib: MaterialLibrary, x: number, y: number, z: number, rodX: number, bench: number): THREE.Group {
  const g = new THREE.Group(), steel = lib.get('stainless'), iron = cast(), h = y - bench + 0.1, dark = plastic(0x1f2326, 0.6);
  g.add(mesh(rbox(0.3, 0.02, 0.19, 0.007, 3), iron, [rodX + 0.06, bench + 0.012, z])); g.add(mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.016, 28), iron, [rodX, bench + 0.029, z])); for (const dx of [-0.075, 0.195]) for (const dz of [-0.08, 0.08]) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 14), dark, [rodX + dx, bench + 0.002, z + dz]));
  g.add(mesh(new THREE.CylinderGeometry(0.0062, 0.0062, h, 20), steel, [rodX, bench + h / 2, z])); g.add(mesh(new THREE.SphereGeometry(0.0062, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel, [rodX, bench + h, z]));
  g.add(mesh(rbox(0.036, 0.032, 0.034, 0.006, 3), iron, [rodX, y, z])); for (const [dx, dz, ry] of [[-0.026, 0, 1], [0.0, 0.027, 0]] as const) { const t = mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 10), dark, [rodX + dx * 1.35, y, z + dz * 1.35]); t.rotation.set(Math.PI / 2, 0, ry ? Math.PI / 2 : 0); g.add(t); const s = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.018, 10), steel, [rodX + dx, y, z + dz]); s.rotation.copy(t.rotation); g.add(s); }
  const arm = mesh(new THREE.CylinderGeometry(0.0052, 0.0052, x - rodX - 0.028, 16), steel, [(x - 0.028 + rodX) / 2, y, z]); arm.rotation.z = Math.PI / 2; g.add(arm);
  for (const s of [-1, 1]) { g.add(mesh(rbox(0.044, 0.018, 0.004, 0.0015, 2), steel, [x - 0.012, y, z + s * 0.0135])); g.add(mesh(rbox(0.024, 0.016, 0.004, 0.001, 1), lib.get('cork'), [x, y, z + s * 0.0098])); }
  g.add(mesh(rbox(0.012, 0.02, 0.032, 0.003, 2), iron, [x - 0.03, y, z])); return g;
}

/** A slotted mass: a disc with a slot to its centre, its value stamped on top. Origin at its middle. */
export function slotted(r: number, h: number, text: string, colour = 0xb58a3a): THREE.Group {
  const g = new THREE.Group(), slot = Math.max(0.0032, r * 0.15), shape = new THREE.Shape(), a = Math.asin(slot / r / 1); shape.absarc(0, 0, r, a, Math.PI * 2 - a, false); shape.lineTo(0, -slot); shape.absarc(0, 0, slot, -Math.PI / 2, Math.PI / 2, true); shape.lineTo(Math.cos(a) * r, slot);
  const geo = cached(`slot-${r}-${h}`, () => { const e = new THREE.ExtrudeGeometry(shape, { depth: h * 0.8, bevelEnabled: true, bevelThickness: h * 0.1, bevelSize: h * 0.1, bevelSegments: 2, curveSegments: 40 }); e.translate(0, 0, -h * 0.4); e.rotateX(-Math.PI / 2); return e; });
  g.add(mesh(geo, metal(colour, 0.36))); const t = printed(r * 0.9, r * 0.42, 128, (c, W, H) => { c.clearRect(0, 0, W, H); c.fillStyle = '#2a1e08'; c.font = 'bold 44px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H / 2); }); const m = t.material as THREE.MeshStandardMaterial; m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; t.rotation.set(-Math.PI / 2, 0, 0); t.position.set(-r * 0.45, h * 0.52, 0); t.rotation.z = Math.PI / 2; g.add(t); return g;
}

/** Vernier caliper lying on the bench: beam with a printed scale, fixed and sliding jaws, depth rod. */
export function caliper(): THREE.Group {
  const g = new THREE.Group(), st = metal(0xc9cdd1, 0.3), jaw = (dir: 1 | -1, L: number, w: number) => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0, L); s.lineTo(dir * w * 0.28, L); s.lineTo(dir * w, L * 0.35); s.lineTo(dir * w, 0); const e = new THREE.ExtrudeGeometry(s, { depth: 0.003, bevelEnabled: false }); e.rotateX(Math.PI / 2); return e; };
  g.add(mesh(rbox(0.165, 0.0035, 0.015, 0.0008, 1), st, [0.0125, 0, 0])); const s = printed(0.14, 0.0135, 1024, (c, W, H) => { c.fillStyle = '#d3d7da'; c.fillRect(0, 0, W, H); c.fillStyle = '#16191c'; c.font = `bold ${H * 0.4}px Arial`; for (let mm = 0; mm <= 140; mm++) { const x = 4 + (mm / 140) * (W - 8), L = mm % 10 === 0 ? 0.55 : mm % 5 ? 0.3 : 0.42; c.fillRect(x - 0.7, H - H * L, 1.6, H * L); if (mm % 10 === 0) c.fillText(String(mm / 10), x + 3, H * 0.4); } }, 0.35); s.rotation.x = -Math.PI / 2; s.position.set(0.02, 0.0019, 0); g.add(s);
  g.add(mesh(jaw(-1, 0.04, 0.018), st, [-0.052, 0.0015, 0.007])); g.add(mesh(jaw(-1, -0.018, 0.009), st, [-0.052, 0.0015, -0.007]));
  const v = new THREE.Group(); v.position.x = -0.034; g.add(v); v.add(mesh(rbox(0.045, 0.006, 0.0215, 0.0012, 1), st, [0.0225, 0, 0.0012])); v.add(mesh(jaw(1, 0.04, 0.016), st, [0, 0.0015, 0.007])); v.add(mesh(jaw(1, -0.018, 0.009), st, [0, 0.0015, -0.007])); v.add(mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.007, 14), metal(0x8c9094), [0.03, 0.001, -0.011]).rotateX(Math.PI / 2)); v.add(mesh(rbox(0.09, 0.0014, 0.0018, 0.0004, 1), st, [0.08, -0.001, 0])); return g;
}

/** Digital stopwatch on its lanyard ring: a rounded case, a display and three buttons. Faces +z. */
export function stopwatch(): { group: THREE.Group; lcd: Lcd; button: THREE.Vector3 } {
  const g = new THREE.Group(), s = new THREE.Shape(), R = 0.034; s.absarc(0, 0, R, 0, Math.PI * 2); const e = new THREE.ExtrudeGeometry(s, { depth: 0.009, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 4, curveSegments: 48 }); e.scale(1, 0.92, 1); e.translate(0, 0, -0.0045);
  g.add(mesh(e, plastic(0x20262b, 0.42))); g.add(mesh(new THREE.CylinderGeometry(R * 0.93, R * 0.93, 0.001, 48), plastic(0xe0a81e, 0.45), [0, 0, 0.0086]).rotateX(Math.PI / 2)); g.add(mesh(rbox(0.053, 0.026, 0.0016, 0.0007, 1), plastic(0x101417, 0.35), [0, 0, 0.0092])); const d = lcd(0.049, 0.0215); d.mesh.position.z = 0.0104; g.add(d.mesh);
  for (const [x, a, c] of [[0, 0, 0xc62a20], [-0.021, 0.62, 0x3a4046], [0.021, -0.62, 0x3a4046]] as const) { const b = mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.009, 18), plastic(c, 0.4), [x, x ? 0.029 : 0.0355, 0]); b.rotation.z = a; g.add(b); }
  const ring = mesh(new THREE.TorusGeometry(0.006, 0.0011, 8, 24), metal(), [0, 0.0455, 0]); g.add(ring); return { group: g, lcd: d, button: new THREE.Vector3(0, 0.0355, 0) };
}

/** Top-loading electronic balance: housing, steel pan, a big display and a tare button on the front.
 *  Origin under its centre; the pan's top is at PAN_Y, 20 mm behind the middle. */
export const PAN_Y = 0.088;
export function balance(): { group: THREE.Group; lcd: Lcd; tare: THREE.Mesh; tareAt: THREE.Vector3 } {
  const g = new THREE.Group(); g.name = 'balance'; const shell = plastic(0xe9ebec, 0.42), dark = plastic(0x2b3137, 0.45), steel = metal(0xc4c8cc, 0.24);
  const s = new THREE.Shape(); s.moveTo(-0.125, 0); s.lineTo(0.128, 0); s.lineTo(0.128, 0.02); s.lineTo(0.082, 0.062); s.lineTo(0.06, 0.066); s.lineTo(-0.118, 0.066); s.lineTo(-0.125, 0.058); s.closePath(); // side view: the front slopes back so the display is read from above
  const body = cached('balance-body', () => { const e = new THREE.ExtrudeGeometry(s, { depth: 0.186, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 4 }); e.translate(0, 0, -0.093); e.rotateY(-Math.PI / 2); return e; });
  g.add(mesh(body, shell, [0, 0.0145, 0])); for (const x of [-0.078, 0.078]) for (const z of [-0.1, 0.1]) g.add(mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.009, 18), plastic(0x17191b, 0.8), [x, 0.0045, z]));
  g.add(mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.007, 32), dark, [0, 0.0835 - 0.003, -0.02])); g.add(mesh(new THREE.LatheGeometry([[0.0002, 0], [0.066, 0], [0.0705, 0.0012], [0.0712, 0.0032], [0.0695, 0.0032], [0.066, 0.002], [0.0002, 0.002]].map(([a, b]) => new THREE.Vector2(a, b)), 56), steel, [0, 0.086, -0.02]));
  const f = new THREE.Group(), slope = Math.atan2(0.046, 0.042); f.rotation.x = -(Math.PI / 2 - slope); f.position.set(0, 0.0145 + 0.041, 0.105); f.translateZ(0.0062); g.add(f);
  f.add(mesh(rbox(0.176, 0.052, 0.003, 0.0014, 2), dark)); const d = lcd(0.104, 0.038); d.mesh.position.set(-0.03, 0, 0.0019); f.add(d.mesh);
  const tare = mesh(rbox(0.05, 0.024, 0.006, 0.0025, 3), plastic(0x2a6fd6, 0.42), [0.056, 0, 0.0025]); f.add(tare); const t = printed(0.04, 0.014, 256, (c, W, H) => { c.fillStyle = '#2a6fd6'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = 'bold 58px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('TARE', W / 2, H * 0.54); }); t.position.set(0, 0, 0.0032); tare.add(t);
  g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.002, 20), new THREE.MeshStandardMaterial({ color: 0xb7d94a, roughness: 0.1 }), [0.076, 0.087, -0.102])); g.add(mesh(new THREE.TorusGeometry(0.0062, 0.0011, 8, 24), steel, [0.076, 0.0875, -0.102]).rotateX(Math.PI / 2));
  g.updateMatrixWorld(true); return { group: g, lcd: d, tare, tareAt: g.worldToLocal(tare.getWorldPosition(new THREE.Vector3())) };
}

/** A dynamics trolley: painted body, steel axles, four grooved wheels, the interrupter card on top. */
export function trolley(lib: MaterialLibrary, cardL: number, cardH: number, colour = 0xb8322a): { group: THREE.Group; wheels: THREE.Object3D[] } {
  const g = new THREE.Group(), wheels: THREE.Object3D[] = [], paint = plastic(colour, 0.35);
  g.add(mesh(rbox(0.14, 0.02, 0.066, 0.006, 4), paint, [0, 0.03, 0])); g.add(mesh(rbox(0.128, 0.004, 0.054, 0.001, 1), plastic(0x2b3036), [0, 0.0405, 0])); for (const x of [-0.071, 0.071]) g.add(mesh(rbox(0.006, 0.014, 0.05, 0.002, 2), lib.get('rubber'), [x, 0.03, 0]));
  for (const x of [-0.048, 0.048]) { const a = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.086, 12), lib.get('stainless'), [x, 0.0135, 0]); a.rotation.x = Math.PI / 2; g.add(a); for (const z of [-0.04, 0.04]) { const w = new THREE.Group(); w.position.set(x, 0.0135, z); w.add(mesh(new THREE.LatheGeometry([[0.0024, -0.0045], [0.011, -0.0045], [0.0135, -0.003], [0.0135, 0.003], [0.011, 0.0045], [0.0024, 0.0045]].map(([r, y]) => new THREE.Vector2(r, y)), 32), plastic(0x1c1e20, 0.6)).rotateX(Math.PI / 2)); for (let i = 0; i < 5; i++) { const h = mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.0094, 10), plastic(0xd8dadb), [Math.cos(i * 1.257) * 0.0068, Math.sin(i * 1.257) * 0.0068, 0]); h.rotation.x = Math.PI / 2; w.add(h); } g.add(w); wheels.push(w); } }
  const base = 0.0425; for (const x of [-cardL / 2 + 0.006, cardL / 2 - 0.006]) g.add(mesh(rbox(0.006, 0.01, 0.008, 0.001, 1), lib.get('stainless'), [x, base + 0.003, 0])); g.add(mesh(rbox(cardL, cardH, 0.0016, 0.0004, 1), plastic(0x15171a, 0.8), [0, base + cardH / 2, 0])); return { group: g, wheels };
}
/** Ray box / lamp housing: a vented metal case with a slit (or window) in its +x face and a lead at the back. */
export function lampCase(lib: MaterialLibrary, w: number, h: number, d: number): THREE.Group {
  const g = new THREE.Group(), shell = dress(new THREE.MeshStandardMaterial({ color: 0x31373d, roughness: 0.5, metalness: 0.4 }), { grain: { size: 0.0008, bump: 0.00004, rough: 0.12, tone: 0.03 } });
  g.add(mesh(rbox(w, h, d, 0.004, 3), shell)); for (let i = 0; i < 5; i++) g.add(mesh(rbox(0.004, 0.0015, d * 0.62, 0.0006, 1), plastic(0x0c0e10, 0.9), [-w * 0.28 + i * w * 0.12, h / 2 + 0.0002, 0]));
  g.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.01, 14), lib.get('rubber'), [-w / 2 - 0.004, -h * 0.22, 0]).rotateZ(Math.PI / 2)); return g;
}

/** A thread or string: a real round line that casts a shadow, stretched between two points. */
export function thread(colour = 0xf2ede0, r = 0.0007): { mesh: THREE.Mesh; set(a: THREE.Vector3, b: THREE.Vector3): void } {
  const m = mesh(unitCylinder(7), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.92 })); return { mesh: m, set: (a, b) => stretch(m, a, b, r) };
}

/** Light gate: a blue forked head on two legs, with the lamp and sensor facing each other. Origin at the foot. */
export function lightGate(lib: MaterialLibrary, w: number, h: number): THREE.Group {
  const g = new THREE.Group(), body = plastic(0x1f56a0, 0.42), dark = plastic(0x14181b, 0.5);
  for (const s of [-1, 1]) { g.add(mesh(rbox(0.018, h, 0.016, 0.003, 3), body, [0, h / 2, s * w / 2])); g.add(mesh(rbox(0.05, 0.008, 0.026, 0.003, 2), dark, [0, 0.004, s * w / 2])); const l = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.002, 14), s < 0 ? new THREE.MeshStandardMaterial({ color: 0x701512, emissive: 0xff2a1a, emissiveIntensity: 0.9 }) : dark, [0, h - 0.045, s * (w / 2 - 0.0082)]); l.rotation.x = Math.PI / 2; g.add(l); }
  g.add(mesh(rbox(0.024, 0.02, w + 0.016, 0.004, 3), body, [0, h, 0])); g.add(mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.014, 12), lib.get('rubber'), [0, h, -w / 2 - 0.014]).rotateX(Math.PI / 2)); return g;
}

/** Tubular spring balance lying along x: clear barrel over a printed scale, coil and indicator inside,
 *  ring at the +x end and hook at −x. */
export function newtonMeter(lib: MaterialLibrary, maxN: number): { group: THREE.Group; set(N: number): void } {
  const g = new THREE.Group(), L = 0.18, steel = lib.get('stainless'), along = (m: THREE.Mesh) => { m.rotation.z = Math.PI / 2; return m; };
  const tube = along(mesh(new THREE.CylinderGeometry(0.0125, 0.0125, L, 36, 1, true), dress(new THREE.MeshStandardMaterial({ color: 0xe6f0f4, roughness: 0.06, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }), { glass: { edge: 0.5, tint: 0x8aa2ab } }), undefined, { cast: false })); g.add(tube);
  for (const s of [-1, 1]) g.add(along(mesh(new THREE.CylinderGeometry(0.0138, 0.0138, 0.016, 32), plastic(0xc62a20, 0.4), [s * L / 2, 0, 0])));
  const sc = printed(L - 0.02, 0.013, 1024, (c, W, H) => { c.fillStyle = '#fbfaf4'; c.fillRect(0, 0, W, H); c.fillStyle = '#16191c'; c.font = `bold ${H * 0.44}px Arial`; c.textAlign = 'center'; const n = maxN * 10; for (let i = 0; i <= n; i++) { const x = W - 20 - (i / n) * (W - 40), k = i % 10 === 0 ? 0.5 : i % 5 ? 0.24 : 0.36; c.fillRect(x - 1, 0, 2, H * k); if (i % 10 === 0) c.fillText(String(i / 10), Math.min(W - 14, Math.max(14, x)), H * 0.95); } }, 0.5); sc.rotation.x = -0.75; sc.position.set(0, 0.0045, 0.0052); g.add(sc);
  const pin = along(mesh(new THREE.CylinderGeometry(0.0108, 0.0108, 0.003, 28), plastic(0xe0301e, 0.4))), rod = mesh(unitCylinder(10), steel); g.add(pin, rod);
  const pts = Array.from({ length: 22 * 10 + 1 }, (_, i) => new THREE.Vector3(i / 220, Math.cos(i * 0.6283) * 0.0055, Math.sin(i * 0.6283) * 0.0055)), coil = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 440, 0.0007, 5), steel); coil.position.z = -0.002; g.add(coil);
  const ring = mesh(new THREE.TorusGeometry(0.011, 0.0018, 12, 32), steel, [L / 2 + 0.019, 0, 0]); g.add(ring); const hook = mesh(new THREE.TorusGeometry(0.005, 0.0011, 10, 24, Math.PI * 1.5), steel); g.add(hook);
  const set = (N: number) => { const x = L / 2 - 0.02 - (Math.min(maxN, Math.max(0, N)) / maxN) * (L - 0.04); pin.position.x = x; coil.position.x = x; coil.scale.x = L / 2 - 0.008 - x; const end = -L / 2 - 0.022; stretch(rod, new THREE.Vector3(x, 0, 0), new THREE.Vector3(end, 0, 0), 0.0012); hook.position.set(end - 0.004, 0, 0); }; set(0);
  return { group: g, set };
}
