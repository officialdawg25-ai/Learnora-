// The learner's hands, shared by every Science Labs room. Each hand is one continuous surface: a smooth
// blend of bones (palm, thumb base, three segments per finger, wrist) described as a distance field and
// meshed once on the device, so there are no seams between joints. Fingers close until they touch what is
// held (grasp.ts), as real fingers do. Nothing is downloaded.
//
// Hand space, right hand: palm down, fingers towards −z, thumb on the −x side. The left hand is mirrored.

import * as THREE from 'three';
import { field, fingerBones, thumbBones, type Grasp, type Outline, type Section, type Shape, type V } from './grasp';
import { dress } from './look';

/** Surface nets: one vertex per crossed cell, pulled to the surface, quads between them. */
function mesher(d: (x: number, y: number, z: number) => number, lo: V, hi: V, h: number) {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / h) + 1), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Blocks far from the surface need only their sign, so most of the space is never measured point by point.
  const B = 5, far = ((B - 1) / 2) * h * Math.sqrt(3) * 1.15 + h * 1.8;
  for (let k0 = 0; k0 < nz; k0 += B) for (let j0 = 0; j0 < ny; j0 += B) for (let i0 = 0; i0 < nx; i0 += B) {
    const m = d(lo[0] + (i0 + (B - 1) / 2) * h, lo[1] + (j0 + (B - 1) / 2) * h, lo[2] + (k0 + (B - 1) / 2) * h), skip = Math.abs(m) > far;
    for (let k = k0; k < Math.min(nz, k0 + B); k++) for (let j = j0; j < Math.min(ny, j0 + B); j++) for (let i = i0; i < Math.min(nx, i0 + B); i++) g[id(i, j, k)] = skip ? m : d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos: number[] = [], idx: number[] = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const at = id(i, j, k), up = nx * ny, s0 = g[at] > 0; // most cells are wholly inside or outside
    if (g[at + 1] > 0 === s0 && g[at + nx] > 0 === s0 && g[at + nx + 1] > 0 === s0 && g[at + up] > 0 === s0 && g[at + up + 1] > 0 === s0 && g[at + up + nx] > 0 === s0 && g[at + up + nx + 1] > 0 === s0) continue;
    const v = C.map(([a, b, c]) => g[id(i + a, j + b, k + c)]);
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

export type Pose = 'rest' | 'pinch' | Grasp;
/** Where thumb and finger meet, in hand space. */
const PINCH: V = [-0.0285, -0.0515, -0.069];
function shapeOf(p: Pose): Shape {
  if (p === 'rest') return { fingers: [[0.2, 0.34, 0.2], [0.26, 0.4, 0.24], [0.32, 0.46, 0.26], [0.36, 0.5, 0.28]], thumb: { spread: 0.72, under: 0.18, bend: 0.32 } };
  if (p === 'pinch') return { fingers: [[0.75, 0.72, 0.22], [0.95, 0.9, 0.4], [1.12, 1.15, 0.6], [1.2, 1.25, 0.7]], thumb: { spread: 0.34, under: 0.5, bend: 0.12 } };
  return p.shape;
}

const made = new Map<string, THREE.BufferGeometry>();
const keyOf = (p: Pose) => (typeof p === 'string' ? p : `hold ${p.key}`);
/** Skin presses flat against what it holds: the hand stops this far from the surface. */
const SKIN = 0.0004;
function geometry(p: Pose, cell: number): THREE.BufferGeometry {
  const key = `${keyOf(p)}:${cell}`; const hit = made.get(key); if (hit) return hit;
  const s = shapeOf(p), open = field(s), d = typeof p === 'string' ? open : (x: number, y: number, z: number) => { const o = open(x, y, z); return o > 0 ? o : Math.max(o, SKIN - p.solid(x, y, z)); }, { pos, idx } = mesher(d, [-0.125, -0.12, -0.15], [0.052, 0.03, 0.112], cell);
  // The mesh is coarser than the item: any point it left inside is moved out to the surface.
  if (typeof p !== 'string') for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], s0 = p.solid(x, y, z); if (s0 >= SKIN * 0.5) break; const q = 0.0005, n = new THREE.Vector3(p.solid(x + q, y, z) - p.solid(x - q, y, z), p.solid(x, y + q, z) - p.solid(x, y - q, z), p.solid(x, y, z + q) - p.solid(x, y, z - q)); if (n.lengthSq() < 1e-12) break;
    n.normalize().multiplyScalar(SKIN - s0); pos[i] += n.x; pos[i + 1] += n.y; pos[i + 2] += n.z;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  // Smooth normals from the field itself, and gentle tone: paler palm, redder knuckles and fingertips, nails.
  const nor: number[] = [], col: number[] = [], e = 0.0009, tips = [...s.fingers.map((b, f) => fingerBones(f, b)), thumbBones(s.thumb)];
  const nails = tips.map((f, n) => { // the way the last segment points, and its back
    const L = f[2], dir = new THREE.Vector3(L.b[0] - L.a[0], L.b[1] - L.a[1], L.b[2] - L.a[2]).normalize(), up = new THREE.Vector3(n === 4 ? -0.75 : 0, 1, n === 4 ? 0.2 : 0); return { dir, back: up.addScaledVector(dir, -dir.dot(up)).normalize() };
  });
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]], q = new THREE.Vector3(d(x + e, y, z) - d(x - e, y, z), d(x, y + e, z) - d(x, y - e, z), d(x, y, z + e) - d(x, y, z - e)).normalize(); nor.push(q.x, q.y, q.z);
    const c = [1, 1, 1]; if (q.y < -0.2 && z > -0.05) { const k = Math.min(1, -q.y) * 0.16; c[0] += k * 0.8; c[1] += k; c[2] += k; }
    tips.forEach((f, n) => {
      for (let k = 1; k < 3; k++) { const j = f[k].a, t = Math.max(0, 1 - Math.hypot(x - j[0], y - j[1], z - j[2]) / 0.0125) * 0.3; c[1] *= 1 - t * 0.5; c[2] *= 1 - t * 0.55; }
      const L = f[2]; if (Math.hypot(x - L.b[0], y - L.b[1], z - L.b[2]) > 0.02) return; const { dir, back } = nails[n];
      const p2 = new THREE.Vector3(x - L.b[0], y - L.b[1], z - L.b[2]), along = p2.dot(dir), side = p2.clone().addScaledVector(dir, -along).addScaledVector(back, -p2.dot(back)).length();
      const u = (along + 0.001) / 0.0072, w = side / (L.rb * 0.78), nail = u * u + w * w * w * w; // a rounded rectangle on the last joint
      if (p2.dot(back) > L.rb * 0.45) { if (nail < 0.8) { c[0] = 1.2; c[1] = 1.24; c[2] = 1.28; } else if (nail < 1.35) { c[0] *= 0.84; c[1] *= 0.74; c[2] *= 0.7; } }
    });
    col.push(...c);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); made.set(key, g); return g;
}
/** Measures an item's outline from the meshes that are showing, as it stands once turned by `turn`. */
export function outlineOf(root: THREE.Object3D, turn = new THREE.Quaternion(), step = 0.004): Outline {
  root.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().makeRotationFromQuaternion(turn).multiply(root.matrixWorld.clone().invert()), tris: THREE.Vector3[] = []; let lo = Infinity, hi = -Infinity;
  root.traverseVisible((o) => {
    const m = o as THREE.Mesh; if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !m.geometry.attributes.position) return; /* loose contents (ice, crystals) are inside the glass */ const p = m.geometry.attributes.position, ix = m.geometry.index, to = inv.clone().multiply(m.matrixWorld), n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i) : i).applyMatrix4(to); tris.push(v); lo = Math.min(lo, v.y); hi = Math.max(hi, v.y); }
  });
  const n = Math.max(1, Math.ceil((hi - lo) / step - 1e-6)), pts: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < tris.length; i += 3) for (let e = 0; e < 3; e++) {
    // Each edge adds its ends and the points where it crosses into the next slice.
    const a = tris[i + e], b = tris[i + ((e + 1) % 3)], u = Math.min(n - 1, Math.floor((a.y - lo) / step)), v = Math.min(n - 1, Math.floor((b.y - lo) / step)); pts[u].push(a.x, a.z);
    for (let k = Math.min(u, v); k < Math.max(u, v); k++) { const t = (lo + (k + 1) * step - a.y) / (b.y - a.y), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; pts[k].push(x, z); pts[k + 1].push(x, z); }
  }
  const at = pts.map((q): Section | null => {
    if (!q.length) return null; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); z0 = Math.min(z0, q[i + 1]); z1 = Math.max(z1, q[i + 1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2; let r = 0; for (let i = 0; i < q.length; i += 2) r = Math.max(r, Math.hypot(q[i] - cx, q[i + 1] - cz)); return { cx, cz, hx, hz, round: r < Math.max(hx, hz) * 1.08 };
  });
  return { from: lo, step, at };
}
export function disposeHandCache() { for (const g of made.values()) g.dispose(); made.clear(); }

export interface Hand {
  group: THREE.Group; skin: THREE.MeshStandardMaterial; sleeve: THREE.MeshStandardMaterial;
  /** Held items hang here; it stays upright while the hand is turned to grip them. */
  grip: THREE.Object3D;
  pose(p: Pose): void;
  /** Builds a grip ahead of time, so taking the item does not make the picture stop. */
  ready(p: Pose): void;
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
    if (keyOf(p) === now) return; now = keyOf(p); m.geometry = geometry(p, cell);
    // Gripping: the hand turns on its side, thumb up, so an upright item stands in the curl of the fingers.
    if (typeof p === 'string') { body.rotation.z = 0; grip.position.set(0, 0, 0); }
    else { body.rotation.z = (-side * Math.PI) / 2; grip.position.set(p.at[0] * side, p.at[1], p.at[2]).applyEuler(body.rotation).sub(new THREE.Vector3(...p.item)); }
  };
  return { group, skin, sleeve, grip, pose, ready: (p) => { geometry(p, cell); } };
}

/** Moves a pair of hands in front of the camera: at rest at the bottom of the view, breathing slightly; a
 *  hand can reach out to something on the bench (a knob, a mass) and comes back when let go. */
export class HandRig {
  readonly right: Hand; readonly left: Hand;
  private want: { at: THREE.Vector3; until: number; pose: Pose; roll: number } | null = null; private k = 0; private at = new THREE.Vector3(); private roll = 0;
  /** Extra turn of the right hand (tilting a vessel to pour). */
  tilt = 0;
  held: Grasp | null = null; hidden = false;
  /** Free space in front of the learner (m): close to a wall or cupboard the hands are drawn in and lowered. */
  room = 9;
  /** The smallest distance from the hand's skin to what it holds (negative: inside it), for the browser tests. */
  gap(): number | null {
    const g = this.held, m = this.right.group.children[0].children[0] as THREE.Mesh; if (!g) return null; const p = m.geometry.attributes.position; let near = 1; for (let i = 0; i < p.count; i++) near = Math.min(near, g.solid(p.getX(i), p.getY(i), p.getZ(i))); return near;
  }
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
    // Something wide is held from both sides, in the middle of the view.
    const two = this.held?.two && this.k === 0; if (two) rest.x = -(r.grip.position.x + this.held!.item[0]);
    const near = Math.max(0, Math.min(0.24, 0.64 - this.room)) * (1 - e); if (this.held) rest.multiplyScalar(1 - near * 1.3); else { rest.z += near * 0.5; rest.y -= near * 0.7; } // what is held is drawn in towards the learner, so it stays in view
    l.group.position.z += near * 0.5; l.group.position.y -= near * 0.7;
    r.group.position.copy(rest); r.group.quaternion.copy(turn).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.tilt));
    l.pose(two ? this.held! : 'rest');
    if (two) { l.group.quaternion.copy(r.group.quaternion); l.group.position.copy(r.grip.position).sub(l.grip.position).applyQuaternion(r.group.quaternion).add(r.group.position); }
  }
}
