// The learner's hands, shared by every Science Labs room. Each hand is one continuous surface: a smooth
// blend of bones (palm, thumb base, three segments per finger, wrist) described as a distance field and
// meshed once on the device, so there are no seams between joints. Fingers close until they touch what is
// held (closeAround), as real fingers do. Nothing is downloaded.
//
// Hand space, right hand: palm down, fingers towards −z, thumb on the −x side. The left hand is mirrored.

import * as THREE from 'three';
import { dress } from './look';

type V = [number, number, number];
interface Bone { a: V; b: V; ra: number; rb: number }
/** Finger bends at the three joints (radians). */
export type Bends = [number, number, number];
interface Shape { fingers: Bends[]; thumb: { spread: number; under: number; bend: number } }

const LEN = [[0.041, 0.024, 0.019], [0.045, 0.028, 0.02], [0.042, 0.026, 0.02], [0.033, 0.02, 0.018]];
const KNUCKLE: V[] = [[-0.027, 0.002, -0.044], [-0.0085, 0.004, -0.049], [0.0098, 0.003, -0.045], [0.027, -0.001, -0.035]];
const RAD = [0.0093, 0.0096, 0.0091, 0.0081];
const FAN = [-0.07, -0.015, 0.04, 0.1];

function fingerBones(f: number, bends: Bends): Bone[] {
  const out: Bone[] = []; let p = KNUCKLE[f], ang = 0;
  for (let k = 0; k < 3; k++) {
    ang += bends[k]; const L = LEN[f][k], fan = FAN[f] * Math.cos(Math.min(ang, 1.4));
    const q: V = [p[0] + Math.sin(fan) * L, p[1] - Math.sin(ang) * L, p[2] - Math.cos(ang) * Math.cos(fan) * L];
    out.push({ a: p, b: q, ra: RAD[f] * (1 - k * 0.075), rb: RAD[f] * (0.94 - k * 0.09) }); p = q;
  }
  return out;
}
function thumbBones(t: Shape['thumb']): Bone[] {
  const out: Bone[] = []; let p: V = [-0.021, -0.006, 0.03]; const L = [0.04, 0.033, 0.026], r = [0.0142, 0.0118, 0.0106, 0.0088];
  for (let k = 0; k < 3; k++) {
    // Out from the palm's edge, then under the fingers, turning in at each joint.
    const out2 = t.spread - k * t.bend * 0.45, dn = t.under + k * t.bend * 0.3;
    const d: V = [-Math.sin(out2) * Math.cos(dn), -Math.sin(dn), -Math.cos(out2) * Math.cos(dn)];
    const q: V = [p[0] + d[0] * L[k], p[1] + d[1] * L[k], p[2] + d[2] * L[k]]; out.push({ a: p, b: q, ra: r[k], rb: r[k + 1] }); p = q;
  }
  return out;
}

const coneAt = (b: Bone, x: number, y: number, z: number) => {
  const bx = b.b[0] - b.a[0], by = b.b[1] - b.a[1], bz = b.b[2] - b.a[2], px = x - b.a[0], py = y - b.a[1], pz = z - b.a[2];
  const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (b.ra + (b.rb - b.ra) * h);
};
const blend = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/** The distance field of a whole hand. */
function field(s: Shape) {
  const fingers = s.fingers.map((b, f) => fingerBones(f, b)), thumb = thumbBones(s.thumb);
  const palm: Bone[] = KNUCKLE.map((k, i) => ({ a: [k[0] * 0.55 + 0.001, k[1] * 0.4 - 0.001, 0.046], b: [k[0], (k[1] - 0.003), k[2] + 0.004], ra: 0.0135, rb: i === 3 ? 0.0105 : 0.0118 }));
  const pads: Bone[] = [{ a: [-0.02, -0.0095, 0.034], b: [-0.027, -0.0095, 0.004], ra: 0.0135, rb: 0.0105 }, { a: [0.021, -0.008, 0.036], b: [0.024, -0.0075, -0.004], ra: 0.0118, rb: 0.0095 }];
  const wrist: Bone[] = [{ a: [-0.0095, -0.001, 0.045], b: [-0.0105, -0.001, 0.12], ra: 0.0172, rb: 0.019 }, { a: [0.0095, -0.001, 0.045], b: [0.0105, -0.001, 0.12], ra: 0.0168, rb: 0.019 }];
  return (x: number, y: number, z: number) => {
    let d = 1;
    for (const b of palm) d = blend(d, coneAt(b, x, y, z), 0.014);
    for (const b of pads) d = blend(d, coneAt(b, x, y, z), 0.012);
    if (z > 0.02) for (const b of wrist) d = blend(d, coneAt(b, x, y, z), 0.016);
    let hand = d;
    for (const f of fingers) {
      let e = 1; for (const b of f) e = blend(e, coneAt(b, x, y, z), 0.0035);
      // Knuckles stand slightly proud on the back of each joint.
      for (let k = 1; k < 3; k++) { const j = f[k].a; e = blend(e, Math.hypot(x - j[0], y - j[1] - 0.0012, z - j[2]) - f[k].ra * 1.03, 0.004); }
      hand = Math.min(hand, blend(d, e, 0.0085)); // each finger blends with the palm, not with its neighbour
    }
    let e = 1; for (const b of thumb) e = blend(e, coneAt(b, x, y, z), 0.006);
    return blend(hand, e, 0.0075);
  };
}

/** Surface nets: one vertex per crossed cell, pulled to the surface, quads between them. */
function mesher(d: (x: number, y: number, z: number) => number, lo: V, hi: V, h: number) {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / h) + 1), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[id(i, j, k)] = d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], idx: number[] = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = C.map(([a, b, c]) => g[id(i + a, j + b, k + c)]); if (v.every((q) => q > 0) || v.every((q) => q <= 0)) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of E) if (v[a] > 0 !== v[b] > 0) { const t = v[a] / (v[a] - v[b]); x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; m++; }
    vid[id(i, j, k)] = pos.length / 3; pos.push(lo[0] + (i + x / m) * h, lo[1] + (j + y / m) * h, lo[2] + (k + z / m) * h);
  }
  const quad = (a: number, b: number, c: number, e: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || e < 0) return; if (flip) idx.push(a, c, b, a, e, c); else idx.push(a, b, c, a, c, e); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[id(i, j, k)] <= 0;
    if (s !== g[id(i + 1, j, k)] <= 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
    if (s !== g[id(i, j + 1, k)] <= 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
    if (s !== g[id(i, j, k + 1)] <= 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
  }
  return { pos, idx };
}

/** Joint bends that wrap a finger around a rod of radius R lying across the palm: each segment turns until it
 *  touches the rod, or the joint reaches its limit. Exported for tests. */
export function closeAround(f: number, R: number): Bends {
  const r = RAD[f], cy = -(0.0135 + R), cz = -0.034, most: Bends = [1.35, 1.75, 1.15], bends: Bends = [0, 0, 0];
  for (let k = 0; k < 3; k++) for (let a = 0; a <= most[k]; a += 0.03) {
    const t: Bends = [...bends]; t[k] = a; const b = fingerBones(f, t)[k]; let near = 1;
    for (let u = 0.35; u <= 1; u += 0.13) near = Math.min(near, Math.hypot(b.a[1] + (b.b[1] - b.a[1]) * u - cy, b.a[2] + (b.b[2] - b.a[2]) * u - cz));
    if (a > 0 && near < R + r * 0.92) break; bends[k] = a;
  }
  return bends;
}
export type Pose = 'rest' | 'pinch' | { hold: number };
/** Centre of a held rod of radius R, in hand space. */
const heldAt = (R: number): V => [0, -(0.0135 + R), -0.034];
/** Where thumb and finger meet, in hand space. */
const PINCH: V = [-0.0285, -0.0515, -0.069];

function shapeOf(p: Pose): Shape {
  if (p === 'rest') return { fingers: [[0.2, 0.34, 0.2], [0.26, 0.4, 0.24], [0.32, 0.46, 0.26], [0.36, 0.5, 0.28]], thumb: { spread: 0.72, under: 0.18, bend: 0.32 } };
  if (p === 'pinch') return { fingers: [[0.75, 0.72, 0.22], [0.95, 0.9, 0.4], [1.12, 1.15, 0.6], [1.2, 1.25, 0.7]], thumb: { spread: 0.34, under: 0.5, bend: 0.12 } };
  const R = p.hold; return { fingers: [0, 1, 2, 3].map((f) => closeAround(f, R)), thumb: { spread: 0.75 - Math.min(0.35, 0.012 / (R + 0.012)), under: 0.45 + Math.min(0.5, R * 9), bend: 0.25 } };
}

const made = new Map<string, THREE.BufferGeometry>();
const keyOf = (p: Pose) => (typeof p === 'string' ? p : `hold${p.hold}`);
function geometry(p: Pose, cell: number): THREE.BufferGeometry {
  const key = `${keyOf(p)}:${cell}`; const hit = made.get(key); if (hit) return hit;
  const s = shapeOf(p), d = field(s), { pos, idx } = mesher(d, [-0.092, -0.12, -0.15], [0.052, 0.03, 0.112], cell);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  // Smooth normals from the field itself, and gentle tone: paler palm, redder knuckles and fingertips, nails.
  const nor: number[] = [], col: number[] = [], e = 0.0009, tips = [...s.fingers.map((b, f) => fingerBones(f, b)), thumbBones(s.thumb)];
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], q = new THREE.Vector3(d(x + e, y, z) - d(x - e, y, z), d(x, y + e, z) - d(x, y - e, z), d(x, y, z + e) - d(x, y, z - e)).normalize(); nor.push(q.x, q.y, q.z);
    const c = [1, 1, 1]; if (q.y < -0.2 && z > -0.05) { const k = Math.min(1, -q.y) * 0.16; c[0] += k * 0.8; c[1] += k; c[2] += k; }
    tips.forEach((f, n) => {
      for (let k = 1; k < 3; k++) { const j = f[k].a, t = Math.max(0, 1 - Math.hypot(x - j[0], y - j[1], z - j[2]) / 0.0125) * 0.3; c[1] *= 1 - t * 0.5; c[2] *= 1 - t * 0.55; }
      const L = f[2], dir = new THREE.Vector3(L.b[0] - L.a[0], L.b[1] - L.a[1], L.b[2] - L.a[2]).normalize(); // the back of the last segment
      const back = new THREE.Vector3(n === 4 ? -0.75 : 0, 1, n === 4 ? 0.2 : 0).addScaledVector(dir, -dir.dot(new THREE.Vector3(n === 4 ? -0.75 : 0, 1, n === 4 ? 0.2 : 0))).normalize();
      const p2 = new THREE.Vector3(x - L.b[0], y - L.b[1], z - L.b[2]), along = p2.dot(dir), side = p2.clone().addScaledVector(dir, -along).addScaledVector(back, -p2.dot(back)).length();
      const u = (along + 0.001) / 0.0072, w = side / (L.rb * 0.78), nail = u * u + w * w * w * w; // a rounded rectangle on the last joint
      if (p2.dot(back) > L.rb * 0.45) { if (nail < 0.8) { c[0] = 1.2; c[1] = 1.24; c[2] = 1.28; } else if (nail < 1.35) { c[0] *= 0.84; c[1] *= 0.74; c[2] *= 0.7; } }
    });
    col.push(...c);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); made.set(key, g); return g;
}
export function disposeHandCache() { for (const g of made.values()) g.dispose(); made.clear(); }

export interface Hand {
  group: THREE.Group; skin: THREE.MeshStandardMaterial; sleeve: THREE.MeshStandardMaterial;
  /** Held items hang here; it stays upright while the hand is turned to grip them. */
  grip: THREE.Object3D;
  pose(p: Pose): void;
}
/** Builds one hand (side 1 = right, −1 = left). `cell` is the mesh size: smaller is smoother. */
export function buildHand(side: 1 | -1, cell = 0.0026): Hand {
  // Skin scatters light: warm, soft shadow edges and a glow at thin fingertips; fine creases and uneven tone.
  const skin = dress(new THREE.MeshStandardMaterial({ color: 0xa8775a, roughness: 0.6, metalness: 0, envMapIntensity: 0.35, vertexColors: true }), { scatter: { colour: 0xff8a62, strength: 0.4, wrap: 0.5 }, grain: { size: 0.0013, bump: 0.00012, rough: 0.12, tone: 0.06 } });
  const sleeve = dress(new THREE.MeshStandardMaterial({ color: 0x3c4a5d, roughness: 0.9, side: THREE.DoubleSide }), { grain: { size: 0.0012, bump: 0.0002, rough: 0.04, tone: 0.08, stretch: [1, 0.4, 1] } });
  const group = new THREE.Group(), body = new THREE.Group(), grip = new THREE.Object3D(); group.add(body, grip); body.scale.x = side;
  const m = new THREE.Mesh(geometry('rest', cell), skin); body.add(m);
  // Sleeve: cloth with a turned cuff and a few soft folds, flattened like a forearm.
  const pts = [[0.0265, 0.088], [0.0292, 0.086], [0.0302, 0.09], [0.0302, 0.104], [0.029, 0.107], [0.031, 0.118], [0.0325, 0.135], [0.0325, 0.15], [0.035, 0.168], [0.0365, 0.195], [0.0365, 0.215], [0.039, 0.24], [0.042, 0.3], [0.05, 1.05]].map(([r, y]) => new THREE.Vector2(r, y));
  const cloth = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(40), 28); cloth.rotateX(Math.PI / 2); cloth.scale(1.12, 0.88, 1);
  body.add(new THREE.Mesh(cloth, sleeve));
  let now = 'rest';
  const pose = (p: Pose) => {
    const q: Pose = typeof p === 'string' ? p : { hold: [0.004, 0.009, 0.016, 0.026, 0.038, 0.05].reduce((a, b) => (Math.abs(b - p.hold) < Math.abs(a - p.hold) ? b : a)) };
    if (keyOf(q) === now) return; now = keyOf(q); m.geometry = geometry(q, cell);
    // Gripping: the hand turns on its side, thumb up, so an upright item sits in the curl of the fingers.
    if (typeof q === 'string') { body.rotation.z = 0; grip.position.set(0, 0, 0); }
    else { body.rotation.z = -side * 1.42; const c = heldAt(q.hold); grip.position.set(c[0] * side, c[1], c[2]).applyEuler(body.rotation); }
  };
  return { group, skin, sleeve, grip, pose };
}

/** Moves a pair of hands in front of the camera: at rest at the bottom of the view, breathing slightly; a
 *  hand can reach out to something on the bench (a knob, a mass) and comes back when let go. */
export class HandRig {
  readonly right: Hand; readonly left: Hand;
  private want: { at: THREE.Vector3; until: number; pose: Pose; roll: number } | null = null; private k = 0; private at = new THREE.Vector3(); private roll = 0;
  /** Extra turn of the right hand (tilting a vessel to pour). */
  tilt = 0;
  held: Pose | null = null; hidden = false;
  constructor(private camera: THREE.PerspectiveCamera, private calm: boolean, cell: number) {
    this.right = buildHand(1, cell); this.left = buildHand(-1, cell);
    camera.add(this.right.group, this.left.group); for (const h of [this.left, this.right]) h.group.traverse((o) => { o.userData.shadow = true; });
    this.update(0, 0);
  }
  /** Reaches the right hand to a world point until release() or for `ms`. */
  reach(p: THREE.Vector3, pose: Pose = 'pinch', ms = Infinity) { this.want = { at: p.clone(), until: performance.now() + ms, pose, roll: this.want?.roll ?? 0 }; }
  turn(roll: number) { if (this.want) this.want.roll = roll; }
  release() { this.want = null; }
  get busy() { return this.want !== null || this.k > 0.002; }
  update(now: number, dt: number) {
    if (this.want && now > this.want.until) this.want = null;
    const goal = this.want ? 1 : 0; this.k = this.calm ? goal : this.k + (goal - this.k) * (1 - Math.exp(-dt * 9)); if (Math.abs(goal - this.k) < 0.002) this.k = goal;
    if (this.want) { this.at.copy(this.want.at); this.roll = this.want.roll; }
    // A narrow (phone) view sees less to each side: the hands come in and sit lower.
    const half = Math.tan((this.camera.fov * Math.PI) / 360) * 0.46, side = Math.min(0.2, half * this.camera.aspect * 0.62), low = -half - 0.012;
    const bob = this.calm ? 0 : Math.sin(now / 700) * 0.0035, r = this.right, l = this.left;
    r.group.visible = l.group.visible = !this.hidden;
    l.group.position.set(-side, low + bob * 0.8, -0.46); l.group.rotation.set(0.32, -0.16, 0.1);
    const rest = new THREE.Vector3(side, low + bob, -0.43), e = this.k * this.k * (3 - 2 * this.k);
    r.pose((this.k > 0.25 && this.want?.pose) || this.held || 'rest');
    if (this.held) { rest.y += 0.075; rest.x *= 0.8; }
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.held ? 0.12 : 0.32, 0.16, this.held ? 0 : -0.1, 'YXZ'));
    if (this.k > 0) {
      // The fingertips meet the point and the arm runs back to the learner's shoulder, below right of the view.
      this.camera.updateMatrixWorld(); const p = this.camera.worldToLocal(this.at.clone());
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), p.clone().sub(new THREE.Vector3(0.2, -0.42, 0.05)).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.roll - 0.2));
      rest.lerp(p.sub(new THREE.Vector3(...PINCH).applyQuaternion(q)), e); turn.slerp(q, e);
    }
    r.group.position.copy(rest); r.group.quaternion.copy(turn).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.tilt));
  }
}
