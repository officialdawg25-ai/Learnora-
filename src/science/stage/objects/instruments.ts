// Electrical instruments and components shared by PhysicsLab and ChemLab, at the size of the real thing:
// digital multimeters set up as an ammeter or a voltmeter, a variable d.c. supply with a knob that turns,
// a knife switch, colour-banded resistors, a lamp in its holder and a cell. They show what they are told
// to show: every reading and setting comes from an engine.

import * as THREE from 'three';
import { mesh, rbox } from '../geometry';
import { dress } from '../look';
import { lcd, metal, plastic, printed, softTouch, type Lcd } from './parts';

/** Turn of a control knob: seven o'clock at its lowest setting, clockwise to five o'clock at its highest. */
export const KNOB_SWEEP = Math.PI * 1.5;
export const knobAngle = (v: number, max: number) => KNOB_SWEEP / 2 - (Math.max(0, Math.min(max, v)) / max) * KNOB_SWEEP;

/** A fluted control knob facing +z, with a white pointer at twelve o'clock when its angle is 0. */
export function knob(r: number, depth = 0.014, colour = 0x23272b): THREE.Group {
  const g = new THREE.Group(); g.name = 'knob'; const m = plastic(colour, 0.45);
  const s = new THREE.Shape(); const n = 24; for (let i = 0; i <= n * 4; i++) { const a = (i / (n * 4)) * Math.PI * 2, q = r * (1 - 0.045 * (0.5 + 0.5 * Math.cos(a * n))); if (i) s.lineTo(Math.cos(a) * q, Math.sin(a) * q); else s.moveTo(q, 0); }
  const body = new THREE.ExtrudeGeometry(s, { depth: depth * 0.82, bevelEnabled: true, bevelThickness: depth * 0.18, bevelSize: r * 0.09, bevelSegments: 3, curveSegments: 1 }); body.translate(0, 0, 0);
  g.add(mesh(body, m)); g.add(mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.24, 0.002, 40), m, [0, 0, 0.001]).rotateX(Math.PI / 2));
  g.add(mesh(rbox(r * 0.13, r * 0.62, 0.0012, 0.0004, 1), plastic(0xf7f7f3, 0.5), [0, r * 0.62, depth + 0.0004], { cast: false }));
  return g;
}

/** A 4 mm socket or binding post facing up its own axis (+y): coloured collar, brass inside. */
export function socket(colour: number, r = 0.0062): THREE.Group {
  const g = new THREE.Group(), ring = plastic(colour, 0.4);
  g.add(mesh(new THREE.LatheGeometry([[0.0024, 0], [r, 0], [r, 0.004], [r * 0.86, 0.0055], [0.0032, 0.0055], [0.0024, 0.0045]].map(([a, b]) => new THREE.Vector2(a, b)), 28), ring));
  g.add(mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.0044, 16), metal(0xb08a3a, 0.35), [0, 0.0022, 0])); return g;
}

export interface Multimeter { group: THREE.Group; /** Turns the selector to a range (selectable meters). */ select(i: number): void; lcd: Lcd; /** Socket tops in the meter's own frame: where plugs go in. */ sockets: { red: THREE.Vector3; black: THREE.Vector3 }; /** The way a plug comes out of them. */ out: THREE.Vector3 }
/**
 * A hand-held digital multimeter leaning on its stand so the display faces the reader: a rubber bumper, a
 * dark face, a big display, a range switch turned to the quantity in use, and two sockets. A coloured
 * plate with A or V says at a glance which meter it is, as its circuit symbol does.
 */
export function multimeter(kind: 'A' | 'V' | '1' | '2', o: { unit?: string; lean?: number; ranges?: string[] } = {}): Multimeter {
  const g = new THREE.Group(); g.name = kind === 'A' ? 'ammeter' : kind === 'V' ? 'voltmeter' : `meter-${kind}`; const W = 0.092, L = 0.178, T = 0.032, accent = kind === 'A' || kind === '2' ? '#c2571a' : '#1f5fa8';
  const body = new THREE.Group(); body.rotation.x = o.lean ?? 0.62; g.add(body); // hinged at the front edge
  const b = new THREE.Group(); b.position.set(0, T / 2, -L / 2); body.add(b);
  b.add(mesh(rbox(W, T, L, 0.013, 5), softTouch(0xe8a312))); for (const x of [-1, 1]) for (let i = 0; i < 5; i++) b.add(mesh(rbox(0.004, T * 0.7, 0.007, 0.0018, 2), softTouch(0xd6920c), [x * (W / 2 - 0.0008), 0, 0.012 + i * 0.012]));
  b.add(mesh(rbox(W - 0.014, 0.005, L - 0.014, 0.0022, 3), plastic(0x24282c, 0.5), [0, T / 2, 0]));
  const face = new THREE.Group(); face.position.y = T / 2 + 0.0026; face.rotation.x = -Math.PI / 2; b.add(face); // now +y runs up the face, +z out of it
  const ranges = o.ranges ?? ['OFF', 'V~', 'V⎓', 'mA⎓', 'A⎓', 'Ω'], at = o.ranges ? -1 : kind === 'A' ? 3 : 2, ang = (i: number) => (i / ranges.length) * Math.PI * 2 + Math.PI * 0.72;
  face.add(Object.assign(printed(W - 0.017, L - 0.017, 640, (c, w, h) => {
    c.fillStyle = '#24282c'; c.fillRect(0, 0, w, h); const u = w / (W - 0.017), cx = w / 2, cy = h / 2 + 0.022 * u;
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.strokeStyle = '#8d979e'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 0.0212 * u, 0, 7); c.stroke();
    ranges.forEach((t, i) => { const a = ang(i); c.fillStyle = i === at ? '#ffd24a' : '#dfe4e7'; c.font = `bold ${i === at ? 46 : 36}px Arial`; c.fillText(t, cx + Math.cos(a) * 0.0295 * u, cy + Math.sin(a) * 0.0275 * u); });
    c.fillStyle = accent; c.beginPath(); c.arc(w * 0.13, h * 0.485, 36, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = 'bold 50px Arial'; c.fillText(kind, w * 0.13, h * 0.487);
    c.font = 'bold 32px Arial'; c.fillStyle = '#eef1f3'; c.fillText('COM', w * 0.3, h * 0.865); c.fillText(kind === 'A' ? 'mA' : kind === 'V' ? 'V Ω' : 'V Ω A', w * 0.7, h * 0.865);
    c.font = 'bold 92px Arial'; c.fillStyle = '#fff'; c.fillText('−', w * 0.13, h * 0.93); c.fillStyle = '#ff8a7d'; c.fillText('+', w * 0.87, h * 0.93);
    c.fillStyle = accent; c.fillRect(0, 0, w, h * 0.075); c.fillStyle = '#fff'; c.font = 'bold 46px Arial'; c.fillText(kind === 'A' ? 'AMMETER' : kind === 'V' ? 'VOLTMETER' : `METER ${kind}`, cx, h * 0.041);
  }, 0.55), { name: 'face' }));
  const d = lcd(W - 0.024, 0.036); d.mesh.position.set(0, L / 2 - 0.044, 0.0008); face.add(d.mesh);
  const frame = plastic(0x0e1113, 0.35); for (const [w, h, x, y] of [[W - 0.019, 0.003, 0, 0.0195], [W - 0.019, 0.003, 0, -0.0195], [0.003, 0.042, -(W - 0.021) / 2, 0], [0.003, 0.042, (W - 0.021) / 2, 0]]) face.add(mesh(rbox(w, h, 0.003, 0.001, 1), frame, [x, L / 2 - 0.044 + y, 0.001]));
  const k = knob(0.0135, 0.008, 0x3a4046); k.position.set(0, -0.022, 0.0003); const select = (i: number) => { k.rotation.z = -ang(i) - Math.PI / 2; }; select(Math.max(0, at)); face.add(k);
  const sockets = {} as Multimeter['sockets'];
  for (const [x, c] of [[-0.0152, 0x141414], [0.0152, 0xc62a20]] as const) { const s = socket(c); s.rotation.x = Math.PI / 2; s.position.set(x, -L / 2 + 0.0195, 0); face.add(s); }
  // Folding stand behind, from the back of the case to the bench.
  const lean = o.lean ?? 0.62, back = Math.sin(lean) * L * 0.72; if (lean > 0.1) { const leg = mesh(rbox(W * 0.55, 0.003, Math.hypot(back, 0.03), 0.001, 1), frame, [0, back / 2, -Math.cos(lean) * L * 0.72 - 0.015]); leg.name = 'stand'; leg.rotation.x = -Math.atan2(back, 0.03); /* top on the case, foot behind it */ g.add(leg); }
  g.updateMatrixWorld(true); for (const [n, x] of [['black', -0.0152], ['red', 0.0152]] as const) sockets[n] = g.worldToLocal(face.localToWorld(new THREE.Vector3(x, -L / 2 + 0.0195, 0.005)));
  const out = g.worldToLocal(face.localToWorld(new THREE.Vector3(0, 0, 1))).sub(g.worldToLocal(face.localToWorld(new THREE.Vector3(0, 0, 0)))).normalize();
  if (o.unit) d.show('- - -', o.unit); return { group: g, select, lcd: d, sockets, out };
}

export interface Supply { group: THREE.Group; knob: THREE.Group; rocker: THREE.Group; plus: THREE.Vector3; minus: THREE.Vector3; max: number; set(volts: number, on: boolean, note?: string): void; turn(volts: number): void }
/** Bench d.c. supply: steel case with vents and feet, a display of the voltage it is set to, a voltage
 *  knob with a printed scale, a lit on/off rocker and two terminals. Front towards +z, origin on the bench. */
export function supply(max: number, o: { width?: number } = {}): Supply {
  const W = o.width ?? 0.24, H = 0.125, D = 0.17, g = new THREE.Group(); g.name = 'supply';
  const steel = dress(new THREE.MeshStandardMaterial({ color: 0x5f7484, roughness: 0.55, metalness: 0.1 }), { grain: { size: 0.0007, bump: 0.00004, rough: 0.1, tone: 0.02 } });
  g.add(mesh(rbox(W, H, D, 0.006, 3), steel, [0, H / 2 + 0.006, -D / 2])); for (const x of [-1, 1]) for (const z of [-0.02, -D + 0.02]) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.009, 0.007, 14), plastic(0x17191b, 0.8), [x * (W / 2 - 0.02), 0.0035, z]));
  const slot = plastic(0x12161a, 0.8); for (let i = 0; i < 9; i++) g.add(mesh(rbox(W * 0.62, 0.0015, 0.0045, 0.0005, 1), slot, [0, H + 0.0062, -0.035 - i * 0.013], { cast: false }));
  const handle = new THREE.CatmullRomCurve3([[-0.05, 0], [-0.05, 0.018], [-0.038, 0.026], [0.038, 0.026], [0.05, 0.018], [0.05, 0]].map(([x, y]) => new THREE.Vector3(x, H + 0.006 + y, -D * 0.82))); g.add(mesh(new THREE.TubeGeometry(handle, 36, 0.0048, 10), plastic(0x1c2023, 0.7)));
  const f = new THREE.Group(); f.position.set(0, H / 2 + 0.006, 0.0008); g.add(f);
  f.add(mesh(rbox(W - 0.008, H - 0.008, 0.004, 0.0018, 2), plastic(0xe4e6e3, 0.5), [0, 0, 0.0005]));
  const kx = W * 0.16, ky = 0.014, step = max > 8 ? 2 : 1;
  const panel = printed(W - 0.012, H - 0.012, 1024, (c, w, h) => {
    c.fillStyle = '#e4e6e3'; c.fillRect(0, 0, w, h); const u = w / (W - 0.012), px = (x: number) => w / 2 + x * u, py = (y: number) => h / 2 - y * u;
    c.fillStyle = '#1d3a55'; c.fillRect(0, h - 34, w, 34); c.fillStyle = '#fff'; c.font = 'bold 25px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`DC POWER SUPPLY   0–${max} V`, w / 2, h - 16);
    c.fillStyle = '#1b2329'; c.strokeStyle = '#1b2329'; c.lineWidth = 5; c.font = 'bold 32px Arial';
    for (let v = 0; v <= max; v += step / 2) { const a = knobAngle(v, max) + Math.PI / 2, major = v % step === 0; c.beginPath(); c.moveTo(px(kx + Math.cos(a) * 0.0215), py(ky + Math.sin(a) * 0.0215)); const e = major ? 0.0258 : 0.0238; c.lineTo(px(kx + Math.cos(a) * e), py(ky + Math.sin(a) * e)); c.stroke(); if (major) c.fillText(String(v), px(kx + Math.cos(a) * 0.0305), py(ky + Math.sin(a) * 0.0305)); }
    c.font = 'bold 27px Arial'; c.fillText('VOLTS', px(kx), py(ky - 0.029)); c.fillText('ON', px(W * 0.405), py(0.036)); c.fillText('OFF', px(W * 0.405), py(-0.002));
    c.fillStyle = '#b3201a'; c.font = 'bold 84px Arial'; c.fillText('+', px(-W * 0.12), py(-0.0115)); c.fillStyle = '#141414'; c.fillText('−', px(-W * 0.33), py(-0.0115));
  }); panel.position.z = 0.0028; f.add(panel);
  const d = lcd(W * 0.36, 0.034, 'SET'); d.mesh.position.set(-W * 0.225, 0.03, 0.0044); f.add(d.mesh); f.add(mesh(rbox(W * 0.36 + 0.007, 0.041, 0.004, 0.0015, 2), plastic(0x14181b, 0.35), [-W * 0.225, 0.03, 0.002]));
  const kn = knob(0.0175, 0.017); kn.position.set(kx, ky, 0.003); f.add(kn);
  const rocker = new THREE.Group(); rocker.name = 'rocker'; rocker.position.set(W * 0.405, 0.017, 0.004); f.add(rocker); f.add(mesh(rbox(0.0185, 0.03, 0.004, 0.0015, 2), plastic(0x15181b), [W * 0.405, 0.017, 0.0028]));
  const lit = new THREE.MeshStandardMaterial({ color: 0x2c8c45, roughness: 0.3, emissive: 0x2dff6a, emissiveIntensity: 0 }), key = mesh(rbox(0.0145, 0.025, 0.006, 0.0018, 2), lit); rocker.add(key);
  for (const [x, c] of [[-W * 0.33, 0x151515], [-W * 0.12, 0xc62a20]] as const) { const t = socket(c, 0.0085); t.rotation.x = Math.PI / 2; t.position.set(x, -0.034, 0.003); f.add(t); const post = mesh(new THREE.CylinderGeometry(0.0052, 0.0062, 0.011, 18), plastic(c, 0.35), [x, -0.034, 0.0135]); post.rotation.x = Math.PI / 2; f.add(post); }
  const y0 = H / 2 + 0.006 - 0.034, turn = (v: number) => { kn.rotation.z = knobAngle(v, max); };
  return { group: g, knob: kn, rocker, max, turn, plus: new THREE.Vector3(-W * 0.12, y0 + 0.002, 0.0145), minus: new THREE.Vector3(-W * 0.33, y0 + 0.002, 0.0145),
    set(v, on, note = '') { turn(v); d.show(`${v.toFixed(1)} V`, note); rocker.rotation.x = on ? -0.16 : 0.16; lit.emissiveIntensity = on ? 0.85 : 0; } };
}

/** Knife switch on an insulating base: a brass blade hinged at one end that drops into a clip. Terminals
 *  along x. */
export function knifeSwitch(len = 0.09) {
  const g = new THREE.Group(); g.name = 'switch'; const brass = metal(0xc09a45, 0.3), h = len / 2;
  g.add(mesh(rbox(len + 0.03, 0.012, 0.045, 0.004, 3), plastic(0x7a2f22, 0.45), [0, 0.006, 0]));
  for (const x of [-h, h]) { g.add(mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.008, 18), brass, [x, 0.016, 0])); g.add(mesh(new THREE.CylinderGeometry(0.0024, 0.0024, 0.013, 12), brass, [x, 0.0185, 0])); }
  for (const x of [-h * 0.52, h * 0.52]) { for (const z of [-0.0045, 0.0045]) g.add(mesh(rbox(0.01, 0.016, 0.0016, 0.0005, 1), brass, [x, 0.019, z])); g.add(mesh(rbox(h * 0.5, 0.0016, 0.009, 0.0005, 1), brass, [x * 1.45, 0.0128, 0])); }
  const lever = new THREE.Group(); lever.name = 'lever'; lever.position.set(-h * 0.52, 0.0215, 0); g.add(lever);
  lever.add(mesh(rbox(h * 1.2, 0.007, 0.0028, 0.001, 1), brass, [h * 0.56, 0, 0])); lever.add(mesh(new THREE.CapsuleGeometry(0.0055, 0.018, 6, 16), plastic(0x1b1d1f, 0.4), [h * 1.3, 0.004, 0]).rotateZ(Math.PI / 2 + 0.25));
  return { group: g, lever, set(on: boolean) { lever.rotation.z = on ? 0 : 0.85; } };
}

const BANDS = [0x141414, 0x6b3a1c, 0xc42a22, 0xe2701e, 0xe8c81e, 0x2f8a3c, 0x2a56b0, 0x7a3fa0, 0x8a8d90, 0xf2f2f0];
/** Colour bands for a value: two digits, a multiplier and a gold tolerance band. */
export function bandColours(ohms: number): number[] { const e = Math.floor(Math.log10(ohms)) - 1, two = Math.round(ohms / 10 ** e); return [BANDS[Math.floor(two / 10)], BANDS[two % 10], e < 0 ? 0xc8a23c : BANDS[e], 0xc8a23c]; }
/** A carbon-film resistor lying along x with its bands and wire ends. `k` enlarges it for the bench board. */
export function resistor(ohms: number, k = 1, wire = 0.09): THREE.Group {
  const g = new THREE.Group(), r = 0.0062 * k, L = 0.032 * k, pts: THREE.Vector2[] = []; const at = (t: number) => r * (0.8 + 0.2 * Math.min(1, Math.pow(Math.abs(Math.abs(t) - 0.24) < 0.24 ? Math.sin(((Math.abs(t) - 0) / 0.48) * Math.PI) : 0, 0.6)));
  for (let i = 0; i <= 40; i++) { const t = i / 40 - 0.5, end = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, Math.abs(t) - 0.44) / 0.06, 2))); pts.push(new THREE.Vector2(Math.max(0.0004, at(t) * end), t * L)); }
  const body = mesh(new THREE.LatheGeometry(pts, 28), dress(new THREE.MeshStandardMaterial({ color: 0xdcc59a, roughness: 0.42 }), { scatter: { colour: 0xffe0b0, strength: 0.2 } })); body.rotation.z = Math.PI / 2; g.add(body);
  const c = bandColours(ohms); [-0.32, -0.12, 0.03, 0.31].forEach((t, i) => { const b = mesh(new THREE.CylinderGeometry(at(t) * 1.012, at(t) * 1.012, L * 0.085, 28, 1, true), new THREE.MeshStandardMaterial({ color: c[i], roughness: i === 3 ? 0.35 : 0.5, metalness: i === 3 ? 0.8 : 0 }), [t * L, 0, 0], { cast: false }); b.rotation.z = Math.PI / 2; g.add(b); });
  const w = mesh(new THREE.CylinderGeometry(0.0008, 0.0008, wire, 8), metal(0xd4d6d8, 0.25)); w.rotation.z = Math.PI / 2; g.add(w); return g;
}

/** A small lamp (bulb) screwed into a holder with two terminals. It is a component, unlit. */
export function lampHolder(): THREE.Group {
  const g = new THREE.Group(); g.name = 'lamp'; const brass = metal(0xc09a45, 0.32);
  g.add(mesh(rbox(0.075, 0.012, 0.045, 0.005, 3), plastic(0x1d2124), [0, 0.006, 0])); for (const x of [-0.028, 0.028]) g.add(mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.011, 16), brass, [x, 0.017, 0]));
  g.add(mesh(new THREE.CylinderGeometry(0.0105, 0.012, 0.016, 24), plastic(0xeeeeea), [0, 0.02, 0]));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.TorusGeometry(0.0082, 0.0009, 6, 28), brass, [0, 0.0295 + i * 0.0019, 0]).rotateX(Math.PI / 2 + 0.04));
  const glass = dress(new THREE.MeshStandardMaterial({ color: 0xf4f8fa, roughness: 0.03, transparent: true, opacity: 0.12, depthWrite: false }), { glass: { edge: 0.6, tint: 0x8ea6ab } });
  g.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve([[0.0076, 0], [0.0085, 0.006], [0.0125, 0.016], [0.0125, 0.024], [0.007, 0.0315], [0.0002, 0.0332]].map(([a, b]) => new THREE.Vector2(a, b))).getPoints(28), 32), glass, [0, 0.036, 0], { cast: false }));
  for (const s of [-1, 1]) { const w = mesh(new THREE.CylinderGeometry(0.0004, 0.0004, 0.02, 6), metal(), [s * 0.004, 0.047, 0]); w.rotation.z = -s * 0.12; g.add(w); }
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 33 }, (_, i) => new THREE.Vector3(-0.0052 + (i / 32) * 0.0104, 0.0572 + Math.cos(i * 1.6) * 0.0009, Math.sin(i * 1.6) * 0.0009))), 64, 0.00025, 5), metal(0x6d6f72, 0.4))); return g;
}
/** A 1.5 V cell standing in the store: a printed can with its positive cap. */
export function cell(): THREE.Group {
  const g = new THREE.Group(); g.add(mesh(new THREE.CylinderGeometry(0.0168, 0.0168, 0.056, 32), plastic(0x1f3f6b, 0.35), [0, 0.028, 0])); g.add(mesh(new THREE.CylinderGeometry(0.0169, 0.0169, 0.012, 32), metal(0xc58a3a, 0.35), [0, 0.0495, 0])); g.add(mesh(new THREE.CylinderGeometry(0.0048, 0.0052, 0.003, 18), metal(), [0, 0.0575, 0]));
  const p = printed(0.02, 0.016, 256, (c, w, h) => { c.fillStyle = '#1f3f6b'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = 'bold 84px Arial'; c.textAlign = 'center'; c.fillText('1.5 V', w / 2, h * 0.62); }, 0.4); p.geometry.dispose(); p.geometry = new THREE.CylinderGeometry(0.0169, 0.0169, 0.018, 16, 1, true, -0.6, 1.2); p.position.y = 0.026; g.add(p); return g;
}
