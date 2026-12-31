// Walking about a laboratory whose usual view is a fixed one of the bench. The learner steps away from that
// view with W A S D or the on-screen pad, looks round by dragging, and goes back to the bench view when they
// like. The scene asks the walker where the eyes are; the walker keeps them on free floor.

import * as THREE from 'three';
import { Floor, type Block, type Spot } from './floor';

export const EYE_HEIGHT = 1.62;
/** How far off (m) apparatus can still be worked by hand while walking. */
export const ARM = 1.5;
const SPEED = 1.5, TURN = 1.7;

export class Walker {
  /** True while the learner is on their feet; false at the fixed bench view. */
  on = false;
  yaw = 0; pitch = 0; at: Spot = { x: 0, z: 0.7 };
  private keys = new Set<string>(); private pad = { x: 0, y: 0 }; private owed = 0; private last: { at: Spot; yaw: number; pitch: number } | null = null;
  private from: { p: THREE.Vector3; q: THREE.Quaternion } | null = null; private t = 0; private floor = new Floor({ x0: -1, x1: 1, z0: -1, z1: 1, keep: 0 }, []);
  constructor(private camera: THREE.PerspectiveCamera, /** The floor as it is now, asked for each time the learner sets off. */ private survey: () => Floor, private calm: boolean, private changed: (on: boolean) => void) {
    window.addEventListener('keydown', this.down); window.addEventListener('keyup', this.up); window.addEventListener('blur', this.clear);
  }
  dispose() { window.removeEventListener('keydown', this.down); window.removeEventListener('keyup', this.up); window.removeEventListener('blur', this.clear); }

  private down = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase(), t = e.target as HTMLElement | null, arrow = k.startsWith('arrow');
    if (e.ctrlKey || e.metaKey || e.altKey || t?.closest?.('input, textarea, select, [aria-modal=true]') || document.querySelector('[aria-modal=true]')) return;
    // Arrow keys belong to the page (tabs, scrolling) unless the learner is walking and nothing else has the focus.
    if (arrow ? !this.on || !(t === document.body || t?.closest?.('.cl-viewport')) : !(this.on ? ['w', 'a', 's', 'd', 'q', 'e'] : ['w', 'a', 's', 'd']).includes(k)) return;
    if (!this.on) this.begin(); this.keys.add(k); if (arrow) e.preventDefault(); this.changed(true);
  };
  private up = (e: KeyboardEvent) => { this.keys.delete(e.key.toLowerCase()); };
  private clear = () => { this.keys.clear(); this.pad = { x: 0, y: 0 }; };

  /** The pad: x to the right, y forwards, each −1 to 1. */
  push(x: number, y: number) { this.pad = { x, y }; if ((x || y) && !this.on) this.begin(); this.changed(this.on); }
  /** Some steps forwards (or back, if negative), taken at walking pace. */
  steps(m: number) { this.owed = Math.max(-1.2, Math.min(1.2, this.owed + m)); }
  look(dYaw: number, dPitch: number) { this.yaw += dYaw; this.pitch = Math.max(-1.3, Math.min(1.1, this.pitch + dPitch)); }

  /** Stands up from the fixed view: where the learner last stood, or on the free floor nearest the camera. */
  private begin() {
    this.glide(); this.on = true; this.owed = 0; this.floor = this.survey();
    if (this.last) { this.at = this.floor.free(this.last.at); this.yaw = this.last.yaw; this.pitch = this.last.pitch; return; }
    const d = this.camera.getWorldDirection(new THREE.Vector3()), p = this.camera.position; this.at = this.floor.free({ x: p.x, z: p.z });
    // Keep looking at what the fixed view looked at, from eye height.
    const far = Math.max(0.3, d.y < -0.05 ? Math.min(3, (0.95 - p.y) / d.y) : 1.5), at = p.clone().addScaledVector(d, far), dx = at.x - this.at.x, dz = at.z - this.at.z;
    this.yaw = Math.atan2(-dx, -dz); this.pitch = Math.max(-0.9, Math.min(0.4, Math.atan2(at.y - EYE_HEIGHT, Math.hypot(dx, dz))));
  }
  /** Back to a fixed view. `keep` remembers the spot, so that walking on starts from there. */
  end(keep: boolean) {
    if (this.on) { this.glide(); this.last = keep ? { at: { ...this.at }, yaw: this.yaw, pitch: this.pitch } : null; } else if (!keep) this.last = null;
    this.on = false; this.owed = 0; this.clear(); this.changed(false);
  }
  /** The view changes over from here smoothly (at once with reduced motion). */
  private glide() { this.t = 0; this.from = this.calm ? null : { p: this.camera.position.clone(), q: this.camera.quaternion.clone() }; }

  /** True while the view is still moving of its own accord or under the learner's hand. */
  get busy() { return this.from !== null || (this.on && (this.keys.size > 0 || this.pad.x !== 0 || this.pad.y !== 0 || Math.abs(this.owed) > 1e-4)); }
  /** Can this point be worked by hand from here? */
  near(p: THREE.Vector3) { return !this.on || this.camera.position.distanceTo(p) <= ARM; }
  /** Free space ahead of the hands. */
  get room() { return this.on ? this.floor.ahead(this.at, this.yaw) / Math.max(0.3, Math.cos(this.pitch)) : 9; }

  /** Call each frame after the fixed view (if any) has placed the camera. `raw` is the real time since the last frame. */
  update(raw: number) {
    const dt = Math.min(0.12, raw);
    if (this.on) {
      const has = (...k: string[]) => k.some((x) => this.keys.has(x)) ? 1 : 0;
      this.yaw += (has('arrowleft', 'q') - has('arrowright', 'e')) * TURN * dt;
      let side = has('d') - has('a') + this.pad.x, on = has('w', 'arrowup') - has('s', 'arrowdown') + this.pad.y; const l = Math.hypot(side, on); if (l > 1) { side /= l; on /= l; }
      side *= SPEED * dt; on *= SPEED * dt; if (this.owed) { const d = Math.sign(this.owed) * Math.min(Math.abs(this.owed), SPEED * dt); this.owed -= d; on += d; }
      if (side || on) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.at = this.floor.step(this.at, side * c - on * s, -side * s - on * c); }
      this.camera.position.set(this.at.x, EYE_HEIGHT, this.at.z); this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    }
    if (this.from) {
      this.t += Math.min(0.25, raw) / 0.45; const k = Math.min(1, this.t), e = k * k * (3 - 2 * k);
      this.camera.position.lerpVectors(this.from.p, this.camera.position.clone(), e); this.camera.quaternion.slerpQuaternions(this.from.q, this.camera.quaternion.clone(), e); if (k >= 1) this.from = null;
    }
  }
}

/** The space an object takes up, from the parts of it that are showing (hidden spare parts do not count). */
export function visibleBox(root: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3(), one = new THREE.Box3(); root.updateWorldMatrix(true, true);
  root.traverseVisible((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !(Array.isArray(m.material) ? m.material : [m.material]).some((x) => x.visible)) return; one.makeEmpty(); const kids = m.children; m.children = []; one.expandByObject(m, true); m.children = kids; box.union(one); });
  return box;
}

/** The parts of the apparatus that stand out past the edge of the bench (a hanger over the end), as something to walk round. */
export function overhangs(boxes: THREE.Box3[], bench: { x0: number; x1: number; z0: number; z1: number }): Block[] {
  const out: Block[] = [];
  for (const b of boxes) {
    if (b.isEmpty() || b.min.y > EYE_HEIGHT + 0.1) continue;
    if (b.max.x > bench.x1 + 0.02) out.push({ x0: Math.max(bench.x1, b.min.x), x1: b.max.x, z0: b.min.z, z1: b.max.z, keep: 0.18, tall: false });
    if (b.min.x < bench.x0 - 0.02) out.push({ x0: b.min.x, x1: Math.min(bench.x0, b.max.x), z0: b.min.z, z1: b.max.z, keep: 0.18, tall: false });
  }
  return out;
}
