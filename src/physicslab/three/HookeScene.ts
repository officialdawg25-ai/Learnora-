// PL-02 apparatus in the shared PhysicsLab room: a retort stand with a clamp, a steel spring, a pointer
// against a vertical metre rule, a mass hanger and 50 g slotted masses (the spares wait on the bench).
// The pointer sits where the engine's model puts it; while the engine says the hanger is not yet at
// rest it bobs about that point (visual only: readings come from the engine).

import * as THREE from 'three';
import { MAX_SLOTS, pointerM, trueForce, type HState } from '../engine/hooke';
import { mesh } from '../../science/stage/geometry';
import { metal, plastic } from '../../science/stage/objects/parts';
import { slotted } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';

const CLAMP = new THREE.Vector3(0, BENCH + 1.2, -0.35);
const RULE_X = 0.055;
const DISC_H = 0.0065;

export class HookeScene extends PhysicsRoomScene {
  private spring: THREE.Mesh; private carrier = new THREE.Group(); private hanger = new THREE.Group();
  private discs: THREE.Object3D[] = []; private spares: THREE.Object3D[] = [];
  private state: HState | null = null; private bounceStart = 0;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['F = k · x', 'x = reading − no-load reading', 'k = gradient of F against x'], true);
    const s = this.scene; const steel = this.steel();
    const a1 = this.count;
    this.retortStand(CLAMP.x, CLAMP.y, CLAMP.z);
    this.apparatus({ id: 'stand', name: 'Retort stand and clamp', category: 'Support', purpose: 'Holds the top of the spring still.', summary: () => 'The spring hangs from the clamp.', parts: this.since(a1) });
    const a2 = this.count;
    this.metreRule(RULE_X, CLAMP.y, CLAMP.z - 0.01);
    this.apparatus({ id: 'rule', name: 'Metre rule', category: 'Measuring', purpose: 'The pointer is read against it.', summary: () => 'Fixed vertically beside the spring.', actions: () => [{ id: 'read', label: 'Read the pointer', primary: true }], parts: this.since(a2) });
    const a3 = this.count;
    // Spring: a helix of unit length, scaled to the current length (top fixed at the clamp).
    const turns = 34, r = 0.0105;
    const helix = new THREE.CatmullRomCurve3(Array.from({ length: turns * 12 + 1 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * r, -i / (turns * 12), Math.sin(a) * r); }));
    this.spring = new THREE.Mesh(new THREE.TubeGeometry(helix, turns * 14, 0.0012, 7, false), metal(0x8f969d, 0.3));
    this.spring.position.set(CLAMP.x, CLAMP.y - 0.015, CLAMP.z); s.add(this.spring);
    // Pointer (at the spring's lower end) and the hook below it.
    s.add(this.carrier);
    const tip = new THREE.Shape(); tip.moveTo(0, 0.0022); tip.lineTo(0.034, 0.0016); tip.lineTo(RULE_X - 0.012, 0); tip.lineTo(0.034, -0.0016); tip.lineTo(0, -0.0022); tip.closePath(); // a card pointer cut to a point at the scale
    this.carrier.add(mesh(new THREE.ExtrudeGeometry(tip, { depth: 0.0012, bevelEnabled: false }), plastic(0xc62a20, 0.6), [0, 0, 0.004])); this.carrier.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 20), plastic(0xc62a20, 0.5)));
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.026, 12), steel); hook.position.y = -0.013; this.carrier.add(hook); const loop = mesh(new THREE.TorusGeometry(0.004, 0.0011, 10, 24, Math.PI * 1.6), steel, [0, -0.0295, 0]); loop.rotation.z = -0.6; this.carrier.add(loop);
    this.apparatus({ id: 'spring', name: 'Spring and pointer', category: 'Apparatus', purpose: 'Stretches under load. The pointer marks the position you read.', summary: () => this.state?.settled ? 'At rest.' : 'Still bouncing.', parts: this.since(a3) });
    const a4 = this.count;
    // Mass hanger: a stem with a base disc; slotted masses stack on the base.
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0021, 0.0021, 0.106, 14), steel); stem.position.y = -0.055; this.hanger.add(stem);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.004, 48), metal(0xb58a3a, 0.36)); base.position.y = -0.11; this.hanger.add(base); this.hanger.add(mesh(new THREE.TorusGeometry(0.0042, 0.0011, 10, 24), steel, [0, -0.0035, 0]));
    for (let i = 0; i < MAX_SLOTS; i++) {
      const d = slotted(0.024, DISC_H * 0.96, '50 g'); d.rotation.y = (i % 2) * Math.PI; d.position.y = -0.108 + DISC_H / 2 + i * DISC_H; d.visible = false; this.hanger.add(d); this.discs.push(d);
      const sp = slotted(0.024, DISC_H * 0.96, '50 g'); sp.rotation.y = (i % 2) * Math.PI; sp.position.set(0.26, BENCH + DISC_H / 2 + i * DISC_H, -0.2); s.add(sp); this.spares.push(sp);
    }
    s.add(this.hanger);
    this.apparatus({ id: 'masses', name: 'Mass hanger and slotted masses', category: 'Load', purpose: 'Adds a known load: 50 g per piece.', summary: () => this.state?.hanger ? `On the spring, with ${this.state.slots} slotted mass${this.state.slots === 1 ? '' : 'es'}. Spares wait on the bench.` : 'On the bench, not yet hung.', actions: () => { const q = this.state; return !q?.hanger ? [{ id: 'hang', label: 'Hang it on the spring', primary: true }] : [...(q.slots < MAX_SLOTS ? [{ id: 'add', label: 'Add 50 g', primary: true }] : []), q.slots > 0 ? { id: 'remove', label: 'Take 50 g off' } : { id: 'unhook', label: 'Lift it off' }]; }, parts: this.since(a4),
      stored: () => { const g = new THREE.Group(); for (let i = 0; i < MAX_SLOTS; i++) { const d = slotted(0.024, DISC_H * 0.96, '50 g'); d.position.set((i % 2) * 0.06, DISC_H * (Math.floor(i / 2) + 0.5), 0); g.add(d); } return g; } });
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(0.04, CLAMP.y - 0.32, CLAMP.z), dist: portrait ? 1.2 : 1.25, fov: portrait ? 60 : 48 }; }

  setState(s: HState) {
    const changed = !this.state || this.state.slots !== s.slots || this.state.hanger !== s.hanger || (this.state.settled && !s.settled);
    this.state = s; if (changed && !s.settled) this.bounceStart = performance.now();
    this.discs.forEach((d, i) => { d.visible = s.hanger && i < s.slots; });
    this.spares.forEach((d, i) => { d.visible = i < MAX_SLOTS - s.slots; });
    this.place(0); this.refreshSelection(); this.wake();
  }

  /** Put the spring, pointer and hanger at the engine's pointer position plus a visual bounce offset. */
  private place(offset: number) {
    const s = this.state; if (!s) return;
    const y = CLAMP.y - pointerM(s) - offset;
    const top = CLAMP.y - 0.015; this.spring.scale.y = Math.max(0.02, top - y);
    this.carrier.position.set(CLAMP.x, y, CLAMP.z);
    if (s.hanger) { this.hanger.visible = true; this.hanger.position.set(CLAMP.x, y - 0.03, CLAMP.z); this.hanger.rotation.set(0, 0, 0); }
    else { this.hanger.position.set(-0.12, BENCH + 0.11, -0.15); }
  }

  protected animate(now: number) {
    const s = this.state; if (!s || s.settled || this.reducedMotion || !s.hanger) { if (s) this.place(0); return false; }
    const t = (now - this.bounceStart) / 1000;
    const m = trueForce(s) / 9.81; const w = Math.sqrt(s.k / Math.max(m, 0.01));
    const amp = Math.max(0.0015, 0.012 * Math.exp(-t / 6));
    this.place(amp * Math.cos(w * t)); return true;
  }
}
