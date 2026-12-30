// Mechanics apparatus in the shared PhysicsLab room (PL-06 to PL-09; PL-05 is the NewtonStage bench). Every scene shows only what its
// engine's state says: masses where the engine has them, displays showing the engine's last reading,
// and a short run animation after each measured run (skipped when reduced motion is requested).

import * as THREE from 'three';
import type { LBase, LMeasurement } from '../engine/common';
import { MAX_MASSES, type FState } from '../engine/friction';
import type { MState } from '../engine/momentum';
import { heightM, type EState } from '../engine/energy';
import { MAX_PIECES, type WState } from '../engine/power';
import { mesh, rbox } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { metal, plastic, type Lcd } from '../../science/stage/objects/parts';
import { balance, lightGate, newtonMeter, slotted, thread, trolley } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';

/** Shared bits: the engine's latest readings and a run animation clock. */
abstract class Apparatus<S extends LBase<unknown>> extends PhysicsRoomScene {
  protected state: S | null = null; private seen = 0; protected runStart = -1e9;
  protected last(q: (m: LMeasurement) => boolean): LMeasurement | undefined { return [...(this.state?.measurements ?? [])].reverse().find(q); }
  /** Seconds since the latest measured run started, or null when no run is animating. */
  protected runT(now: number, dur: number) { const t = (now - this.runStart) / 1000; return t >= 0 && t <= dur ? t : null; }
  setState(s: S) {
    const first = this.state === null; this.state = s;
    if (!first && s.measurements.length > this.seen && !this.reducedMotion) this.runStart = performance.now();
    this.seen = s.measurements.length; this.update(s); this.refreshSelection(); this.wake();
  }
  protected abstract update(s: S): void;
}

// PL-06: board, block with masses, newton meter on a string, electronic balance.
export class FrictionScene extends Apparatus<FState> {
  private block = new THREE.Group(); private meter = newtonMeter(this.lib, 5); private masses: THREE.Object3D[] = []; private bal = balance(); private readLcd: Lcd; private string = thread(); private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['F = μk N', 'N = m g', 'μk = gradient']);
    const s = this.scene, steel = this.steel();
    const board = new THREE.Group(); board.add(mesh(rbox(0.9, 0.018, 0.16, 0.0025, 2), this.lib.get('plywood'))); for (const x of [-0.44, 0.44]) board.add(mesh(rbox(0.02, 0.0186, 0.1605, 0.002, 2), this.lib.get('oakEdge'), [x, 0, 0])); board.position.set(-0.1, BENCH + 0.0093, this.Z); s.add(board);
    this.apparatus({ id: 'board', name: 'Wooden board', category: 'Surface', purpose: 'The surface the block slides on.', summary: () => 'Level on the bench.', parts: [board] });
    this.block.add(mesh(rbox(0.1, 0.04, 0.07, 0.0025, 3), this.lib.get('oakEdge'), [0, 0.02, 0])); const eye = mesh(new THREE.TorusGeometry(0.005, 0.0011, 10, 24), steel, [0.0575, 0.02, 0]); this.block.add(eye); const shank = mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.006, 10), steel, [0.0505, 0.02, 0]); shank.rotation.z = Math.PI / 2; this.block.add(shank); s.add(this.block);
    this.apparatus({ id: 'block', name: 'Wooden block', category: 'Apparatus', purpose: 'The block whose friction you measure.', summary: () => 'Pulled by the newton meter along the board.', actions: () => [{ id: 'steady', label: 'Pull at a steady speed', primary: true }, { id: 'start', label: 'Pull until it starts to move' }], parts: [this.block] });
    s.add(this.meter.group);
    this.apparatus({ id: 'meter', name: 'Newton meter', category: 'Measuring', purpose: 'Shows the pulling force.', summary: () => 'Hooked to the block by a string.', actions: () => [{ id: 'steady', label: 'Pull at a steady speed', primary: true }, { id: 'start', label: 'Pull until it starts to move' }], parts: [this.meter.group] });
    s.add(this.string.mesh);
    for (let i = 0; i < 7; i++) { const d = slotted(0.021, 0.0104, '100 g'); d.rotation.y = (i % 2) * Math.PI; s.add(d); this.masses.push(d); }
    this.apparatus({ id: 'masses', name: '100 g masses', category: 'Load', purpose: 'Adds to the weight pressing the block down.', summary: () => `${this.state?.onTop ?? 0} on the block.`, actions: () => [...((this.state?.onTop ?? 0) < MAX_MASSES ? [{ id: 'add', label: 'Put 100 g on the block', primary: true }] : []), ...((this.state?.onTop ?? 0) > 0 ? [{ id: 'remove', label: 'Take 100 g off' }] : [])], parts: [...this.masses], stored: () => { const g = new THREE.Group(); for (let i = 0; i < 7; i++) { const d = slotted(0.021, 0.0104, '100 g'); d.position.set(i < 4 ? 0 : 0.055, 0.0055 + (i % 4) * 0.0106, 0); g.add(d); } return g; } });
    this.bal.group.position.set(-0.68, BENCH, -0.22); s.add(this.bal.group);
    this.apparatus({ id: 'balance', name: 'Electronic balance', category: 'Measuring', purpose: 'Weighs the block and masses.', summary: () => this.state?.onTop ? 'Take the masses off to weigh the block alone.' : 'Ready to weigh the block.', actions: () => this.state?.onTop === 0 ? [{ id: 'weigh', label: 'Weigh the block', primary: true }] : [], parts: [this.bal.group] });
    this.readLcd = this.readout(0.17, -0.06, 'NEWTON METER READING', 0.19);
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.2, BENCH + 0.03, this.Z + 0.08), dist: portrait ? 1.45 : 1.2, fov: portrait ? 62 : 46, lift: portrait ? 0.55 : 0.45 }; }
  protected update(_s: FState) {
    const b = this.last((m) => m.quantity === 'block mass'); this.bal.lcd.show(b ? `${b.displayedValue.toFixed(1)} g` : '0.0 g', b ? 'last weighing' : '');
    const F = this.last((m) => m.quantity === 'pull'); this.pull = F?.displayedValue ?? 0; this.readLcd.show(F ? `${F.displayedValue.toFixed(2)} N` : '- - -', F ? (F.tags?.kind === 'static' ? 'as it starts to move' : 'sliding steadily') : 'scale read to 0.05 N');
    this.place(performance.now());
  }
  private pull = 0;
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 1.5); const x = -0.35 + (t === null ? 0 : Math.min(0.3, 0.2 * t));
    this.block.position.set(x, BENCH + 0.0186, this.Z);
    this.masses.forEach((d, i) => { d.visible = i < s.onTop; d.position.set(x, BENCH + 0.0642 + i * 0.0106, this.Z); });
    const my = BENCH + 0.0386; this.meter.group.position.set(x + 0.32, my, this.Z); this.meter.set(t === null ? 0 : this.pull); // it reads only while it pulls
    this.string.set(new THREE.Vector3(x + 0.062, my, this.Z), new THREE.Vector3(x + 0.32 - 0.119, my, this.Z));
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 1.5) !== null; }
}

// PL-07: air track, gliders A and B with add-on masses, two light gates and a timer.
export class MomentumScene extends Apparatus<MState> {
  private A = new THREE.Group(); private B = new THREE.Group(); private addA: THREE.Object3D[] = []; private addB: THREE.Object3D[] = []; private lcd: Lcd; private blower = new THREE.Group(); private lamp = new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.4 }); private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['p = m v', 'mA u = (mA + mB) v', 'Ek = ½ m v²']);
    const s = this.scene;
    // Triangular box-section track on two feet, with its two rows of air holes and a printed scale.
    const track = new THREE.Group(), alu = dress(new THREE.MeshStandardMaterial({ color: 0xc3c8cc, roughness: 0.34, metalness: 1 }), { grain: { size: 0.0007, bump: 0.00001, rough: 0.12, tone: 0.02 } });
    const sec = new THREE.Shape(); sec.moveTo(-0.034, 0); sec.lineTo(0.034, 0); sec.lineTo(0.034, 0.012); sec.lineTo(0.004, 0.042); sec.lineTo(-0.004, 0.042); sec.lineTo(-0.034, 0.012); sec.closePath(); const tg = new THREE.ExtrudeGeometry(sec, { depth: 1.3, bevelEnabled: false }); tg.translate(0, 0, -0.65); tg.rotateY(Math.PI / 2); track.add(mesh(tg, alu, [-0.05, 0.036, 0]));
    const holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.0009, 8), new THREE.MeshBasicMaterial({ color: 0x20262a }), 128), at = new THREE.Object3D(); for (let i = 0; i < 128; i++) { const k = i % 2; at.position.set(-0.68 + Math.floor(i / 2) * 0.02, 0.036 + (k ? 0.032 : 0.022), (k ? 0.014 : 0.024) + 0.0003); at.rotation.set(-Math.PI / 4, 0, 0); at.updateMatrix(); holes.setMatrixAt(i, at.matrix); } track.add(holes);
    for (const x of [-0.6, 0.5]) { track.add(mesh(rbox(0.032, 0.026, 0.11, 0.004, 3), plastic(0x2b3036), [x, 0.021, 0])); for (const z of [-0.042, 0.042]) track.add(mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.01, 20), this.lib.get('rubber'), [x, 0.005, z])); }
    for (const x of [-0.702, 0.602]) track.add(mesh(rbox(0.006, 0.06, 0.07, 0.002, 2), plastic(0x2b3036), [x, 0.058, 0])); track.position.set(0, BENCH, this.Z); s.add(track);
    this.apparatus({ id: 'track', name: 'Air track', category: 'Apparatus', purpose: 'A cushion of air lets the gliders move with very little friction.', summary: () => this.state?.air ? 'Air supply on.' : 'Air supply off.', actions: () => air(), parts: [track] });
    const air = () => [this.state?.air ? { id: 'air-off', label: 'Switch the air off' } : { id: 'air-on', label: 'Switch the air on', primary: true }];
    const gates = [-0.18, 0.18].map((x) => { const g = lightGate(this.lib, 0.125, 0.235); g.position.set(x, BENCH, this.Z); s.add(g); return g; });
    this.apparatus({ id: 'gates', name: 'Light gates', category: 'Timing', purpose: 'Time each glider card as it passes.', summary: () => 'Two gates above the track.', parts: gates });
    // Gliders: an inverted V that rides on the air, with a bumper, a mass peg each side and A's card.
    const glider = (g: THREE.Group, color: number, card: boolean) => { const v = new THREE.Shape(); v.moveTo(-0.039, -0.02); v.lineTo(-0.0055, 0.0135); v.lineTo(0.0055, 0.0135); v.lineTo(0.039, -0.02); v.lineTo(0.036, -0.0225); v.lineTo(0.0043, 0.0095); v.lineTo(-0.0043, 0.0095); v.lineTo(-0.036, -0.0225); v.closePath(); const e = new THREE.ExtrudeGeometry(v, { depth: 0.136, bevelEnabled: true, bevelThickness: 0.0008, bevelSize: 0.0006, bevelSegments: 2 }); e.translate(0, 0, -0.068); e.rotateY(Math.PI / 2); g.add(mesh(e, dress(new THREE.MeshStandardMaterial({ color, roughness: 0.36, metalness: 0.55 }), {})));
      for (const x of [-0.045, 0.045]) { const p = mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.066, 12), this.steel(), [x, 0.003, 0]); p.rotation.x = Math.PI / 2; g.add(p); } g.add(mesh(rbox(0.006, 0.02, 0.012, 0.002, 2), this.lib.get('rubber'), [card ? 0.0715 : -0.0715, 0.004, 0]));
      if (card) { g.add(mesh(rbox(0.1, 0.045, 0.0016, 0.0004, 1), plastic(0x15171a, 0.8), [0, 0.0365, 0])); } s.add(g); };
    glider(this.A, 0x2d63b4, true); glider(this.B, 0xd5821e, false);
    const peg = (list: THREE.Object3D[]) => { for (let i = 0; i < 4; i++) { const a = new THREE.Group(), d = slotted(0.0125, 0.0085, ''); d.rotation.x = Math.PI / 2; a.add(d); s.add(a); list.push(a); } }; peg(this.addA); peg(this.addB);
    this.apparatus({ id: 'gliders', name: 'Gliders A and B', category: 'Apparatus', purpose: 'Glider A strikes glider B and they move off together.', summary: () => `Added masses: ${this.state?.addons.A ?? 0} on A, ${this.state?.addons.B ?? 0} on B.`, actions: () => [{ id: 'launch', label: 'Launch glider A…', primary: true }, { id: 'weigh-A', label: 'Weigh A' }, { id: 'weigh-B', label: 'Weigh B' }], parts: [this.A, this.B, ...this.addA, ...this.addB], stored: () => { const g = new THREE.Group(), a = this.A.clone(), b = this.B.clone(); a.position.set(-0.08, 0, 0); b.position.set(0.08, 0, 0); g.add(a, b); return g; } });
    // Air supply: a vented blower with a switch and a ribbed hose to the end of the track.
    const bl = this.blower, shell = plastic(0x4b5a68, 0.5); bl.add(mesh(rbox(0.17, 0.12, 0.14, 0.016, 5), shell, [0, 0.068, 0])); for (const x of [-0.06, 0.06]) for (const z of [-0.045, 0.045]) bl.add(mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.01, 18), this.lib.get('rubber'), [x, 0.005, z]));
    for (let i = 0; i < 7; i++) bl.add(mesh(rbox(0.07, 0.003, 0.003, 0.001, 1), plastic(0x14181b, 0.8), [-0.035, 0.042 + i * 0.009, 0.0705])); const sw = mesh(rbox(0.024, 0.03, 0.008, 0.003, 3), this.lamp, [0.05, 0.075, 0.072]); bl.add(sw); bl.position.set(-0.56, BENCH, -0.6); s.add(bl);
    const hose = new THREE.CatmullRomCurve3([[-0.64, 0.08, -0.6], [-0.72, 0.082, -0.58], [-0.775, 0.07, -0.45], [-0.765, 0.058, -0.33], [-0.705, 0.056, this.Z]].map(([x, y, z]) => new THREE.Vector3(x, BENCH + y, z))); const hm = mesh(new THREE.TubeGeometry(hose, 90, 0.013, 14), plastic(0x23282c, 0.6)); s.add(hm); const fr = hose.getSpacedPoints(46), ribs = new THREE.InstancedMesh(new THREE.TorusGeometry(0.0135, 0.0016, 6, 18), plastic(0x2f363b, 0.55), 45); for (let i = 0; i < 45; i++) { at.position.copy(fr[i]); at.lookAt(fr[i + 1]); at.updateMatrix(); ribs.setMatrixAt(i, at.matrix); } s.add(ribs);
    this.apparatus({ id: 'blower', name: 'Air supply', category: 'Apparatus', purpose: 'Feeds air to the track.', summary: () => this.state?.air ? 'Running.' : 'Off.', actions: air, gesture: 'Click or tap its green switch', parts: [bl, hm, ribs], stored: () => this.blower.clone() });
    this.controls.add({ id: 'air', kind: 'press', label: 'Air supply switch', size: 0.022, min: 0, max: 1, step: 1, at: () => sw.getWorldPosition(new THREE.Vector3()), value: () => (this.state?.air ? 1 : 0), commit: () => this.ui?.act(this.state?.air ? 'air-off' : 'air-on') });
    this.lcd = this.readout(0.3, -0.05, 'TIMER   GATE 1', 0.2);
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.05, BENCH + 0.06, this.Z + 0.05), dist: portrait ? 1.5 : 1.3, fov: portrait ? 62 : 46, lift: portrait ? 0.45 : 0.38 }; }
  protected update(s: MState) {
    const t1 = this.last((m) => m.quantity === 'gate 1 time'), t2 = this.last((m) => m.quantity === 'gate 2 time');
    this.lcd.show(t1 && t2 ? `${t1.displayedValue.toFixed(1)} ms` : '- - -', t1 && t2 ? `gate 2: ${t2.displayedValue.toFixed(1)} ms` : 'gate 2: - - -');
    this.lamp.color.setHex(s.air ? 0x1f8f3e : 0x3a4046); this.lamp.emissive.setHex(s.air ? 0x1fae44 : 0); this.lamp.emissiveIntensity = 0.8;
    this.place(performance.now());
  }
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 2.2); const y = BENCH + 0.0694 + (s.air ? 0.0016 : 0);
    let xa = -0.45, xb = 0.0;
    const m = this.last((q) => q.quantity === 'gate 1 time');
    if (t !== null && m) { const u = 0.1 / (m.trueValue / 1000); const vis = Math.min(0.6, u); const hit = (0.0 - 0.14 - -0.45) / vis;
      if (t < hit) xa = -0.45 + vis * t; else { const v = vis * 0.5; xa = -0.14 + Math.min(0.4, v * (t - hit)); xb = xa + 0.14; } }
    this.A.position.set(xa, y, this.Z); this.B.position.set(xb, y, this.Z);
    this.addA.forEach((d, i) => { d.visible = i < s.addons.A; d.position.set(xa - 0.045 + (i % 2) * 0.09, y + 0.003, this.Z + (i < 2 ? 0.027 : -0.027)); });
    this.addB.forEach((d, i) => { d.visible = i < s.addons.B; d.position.set(xb - 0.045 + (i % 2) * 0.09, y + 0.003, this.Z + (i < 2 ? 0.027 : -0.027)); });
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 2.2) !== null; }
}

// PL-08: a ramp propped on blocks, a trolley at the release line, a light gate at the foot and a timer.
export class EnergyScene extends Apparatus<EState> {
  private ramp = new THREE.Group(); private cart = trolley(this.lib, 0.05, 0.04); private blocks: THREE.Mesh[] = []; private lcd: Lcd; private rule: THREE.Mesh; private Z = -0.3; private foot = 0.35;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['Ep = m g h', 'Ek = ½ m v²', 'v = card length ÷ time']);
    const s = this.scene;
    const board = new THREE.Group(); board.position.set(-0.55, 0, 0); board.add(mesh(rbox(1.1, 0.015, 0.12, 0.002, 2), this.lib.get('plywood'))); for (const z of [-0.0575, 0.0575]) board.add(mesh(rbox(1.1, 0.012, 0.005, 0.001, 1), this.lib.get('oakEdge'), [0, 0.0125, z])); this.ramp.add(board);
    this.ramp.add(mesh(rbox(0.004, 0.0008, 0.108, 0.0002, 1), plastic(0xc62a20, 0.6), [-1.0, 0.0079, 0]));
    this.ramp.position.set(this.foot, BENCH + 0.0075, this.Z); s.add(this.ramp); this.ramp.add(this.cart.group);
    this.apparatus({ id: 'ramp', name: 'Ramp', category: 'Apparatus', purpose: 'The trolley rolls from the release line down to the gate.', summary: () => 'The red line marks where the trolley is released.', actions: () => (this.state?.blocks ?? 0) > 0 ? [{ id: 'release', label: 'Release the trolley', primary: true }, { id: 'vertical', label: 'Measure the height' }] : [{ id: 'prop', label: 'Prop up the ramp…', primary: true }], parts: [this.ramp], stored: () => { const g = this.ramp.clone(), c = g.children[this.ramp.children.indexOf(this.cart.group)]; g.rotation.set(0, 0, 0); c.removeFromParent(); return g; } });
    this.apparatus({ id: 'trolley', name: 'Dynamics trolley', category: 'Apparatus', purpose: 'Rolls down the ramp with very little friction. Its 5.0 cm card cuts the light beam.', summary: () => 'At the release line, near the top of the ramp.', actions: () => (this.state?.blocks ?? 0) > 0 ? [{ id: 'release', label: 'Release the trolley', primary: true }] : [], parts: [this.cart.group] });
    const gate = lightGate(this.lib, 0.155, 0.13); gate.position.set(this.foot - 0.05, BENCH, this.Z); s.add(gate);
    this.apparatus({ id: 'gate', name: 'Light gate', category: 'Timing', purpose: 'Times the card on the trolley at the foot of the ramp.', summary: () => 'At the bottom of the ramp.', parts: [gate] });
    for (let i = 0; i < 8; i++) { const b = mesh(rbox(0.1, 0.0495, 0.14, 0.003, 3), this.lib.get(i % 2 ? 'oakEdge' : 'plywood')); s.add(b); this.blocks.push(b); }
    this.apparatus({ id: 'blocks', name: 'Blocks', category: 'Support', purpose: 'Raise the top of the ramp to set the height.', summary: () => `${this.state?.blocks ?? 0} under the ramp.`, actions: () => [{ id: 'prop', label: 'Change the number of blocks…', primary: true }], parts: [...this.blocks], stored: () => { const g = new THREE.Group(); for (let i = 0; i < 8; i++) g.add(mesh(rbox(0.1, 0.0495, 0.14, 0.003, 3), this.lib.get(i % 2 ? 'oakEdge' : 'plywood'), [(i % 2) * 0.108, 0.025 + Math.floor(i / 2) * 0.05, 0])); return g; } });
    const r0 = this.count; this.metreRule(0, BENCH + 1, 0); this.rule = this.scene.children[r0] as THREE.Mesh;
    this.lcd = this.readout(0.14, -0.05, 'TIMER   LIGHT GATE', 0.18);
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.12, BENCH + 0.12, this.Z), dist: portrait ? 1.7 : 1.5, fov: portrait ? 62 : 46, lift: portrait ? 0.35 : 0.25 }; }
  protected update(s: EState) {
    const h = heightM(s); const th = Math.asin(Math.min(0.99, h / 1.0)); this.ramp.rotation.z = -th;
    const topX = this.foot - Math.cos(th) * 1.0;
    this.blocks.forEach((b, i) => { b.visible = i < s.blocks; b.position.set(topX, BENCH + 0.025 + i * 0.05, this.Z); });
    const hm = this.last((m) => m.quantity === 'height');
    this.rule.visible = !!hm && hm.tags?.blocks === s.blocks && hm.tags?.vertical === true;
    this.rule.rotation.z = Math.PI; this.rule.position.set(topX - 0.075, BENCH + 0.5, this.Z + 0.084); // stood on the bench, zero at the bottom
    const t = this.last((m) => m.quantity === 'gate time'); this.lcd.show(t ? `${t.displayedValue.toFixed(1)} ms` : '- - -', '5.0 cm card');
    this.place(performance.now());
  }
  private place(now: number) {
    const t = this.runT(now, 1.4); const along = t === null ? -1.0 + 0.07 : Math.min(-0.07, -1.0 + 0.07 + 0.5 * 2.5 * t * t);
    this.cart.group.position.set(along, 0.0075, 0); for (const w of this.cart.wheels) w.rotation.z = -along / 0.0135;
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 1.4) !== null; }
}

// PL-09: a motor clamped at the top of a stand, a thread to a load, two tape marks 80.0 cm apart and a
// stopwatch.
export class PowerScene extends Apparatus<WState> {
  private load = new THREE.Group(); private pieces: THREE.Object3D[] = []; private line = thread(0x27324a); private lcd: Lcd; private spool!: THREE.Mesh; private X = 0.12; private Z = -0.3; private top = BENCH + 1.05;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['W = m g h', 'P = W / t', 'P = gradient of W against t'], true);
    const s = this.scene;
    const a1 = this.count, steel = this.steel(), front = this.Z + 0.055;
    this.retortStand(this.X, this.top, this.Z);
    const motor = new THREE.Group(); motor.position.set(this.X, this.top, this.Z); const turn = (r: number, h: number, m: THREE.Material, z: number, seg = 40) => { const c = mesh(new THREE.CylinderGeometry(r, r, h, seg), m, [0, 0, z]); c.rotation.x = Math.PI / 2; motor.add(c); return c; };
    turn(0.027, 0.056, metal(0x8d959c, 0.34), -0.002); turn(0.0276, 0.01, plastic(0x1c2023), -0.034); turn(0.0276, 0.007, plastic(0x1c2023), 0.03); turn(0.0032, 0.05, steel, 0.055, 16); this.spool = turn(0.006, 0.018, plastic(0xc99a2e, 0.4), 0.055, 28); for (const z of [0.045, 0.065]) turn(0.0105, 0.002, plastic(0xc99a2e, 0.4), z, 32);
    for (const [x, c] of [[-0.012, 0xc62a20], [0.012, 0x17191b]] as const) turn(0.0035, 0.008, plastic(c), -0.043, 14).position.x = x; s.add(motor);
    const runs = () => [{ id: 'time', label: 'Run and time between the marks', primary: true }];
    this.apparatus({ id: 'motor', name: 'Motor and stand', category: 'Apparatus', purpose: 'Winds the thread to lift the load at a steady speed.', summary: () => 'Clamped at the top of the stand.', actions: runs, parts: this.since(a1) });
    const marks = new THREE.Group(); marks.position.set(this.X + 0.08, 0, this.Z - 0.02); marks.add(mesh(rbox(0.07, 1.02, 0.01, 0.002, 2), plastic(0xf4f4f0, 0.5), [0, BENCH + 0.53, 0])); marks.add(mesh(rbox(0.13, 0.02, 0.09, 0.004, 3), this.lib.get('oakEdge'), [0, BENCH + 0.01, 0])); for (const y of [BENCH + 0.12, BENCH + 0.92]) marks.add(mesh(rbox(0.0712, 0.006, 0.0112, 0.0004, 1), plastic(0xc62a20, 0.6), [0, y, 0])); s.add(marks);
    this.apparatus({ id: 'marks', name: 'Marked board', category: 'Measuring', purpose: 'Two tape marks a fixed distance apart, for timing the lift.', summary: () => 'Red tape marks behind the thread.', parts: [marks] });
    this.load.add(mesh(new THREE.CylinderGeometry(0.0016, 0.0016, 0.108, 12), steel, [0, 0.054, 0])); this.load.add(mesh(new THREE.TorusGeometry(0.005, 0.0012, 10, 24), steel, [0, 0.1125, 0])); this.load.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.007, 40), metal(0x9a9fa3, 0.35))); s.add(this.load);
    for (let i = 0; i < 7; i++) { const d = slotted(0.0245, 0.0114, '100 g'); d.rotation.y = (i % 2) * Math.PI; s.add(d); this.pieces.push(d); }
    this.apparatus({ id: 'load', name: 'Load', category: 'Load', purpose: 'The mass the motor lifts.', summary: () => `${this.state?.pieces ?? 0} slotted pieces on the hanger.`, actions: () => [...((this.state?.pieces ?? 0) < MAX_PIECES ? [{ id: 'add', label: 'Add 100 g', primary: true }] : []), ...((this.state?.pieces ?? 0) > 0 ? [{ id: 'remove', label: 'Take 100 g off' }] : [])], parts: [this.load, ...this.pieces] });
    s.add(this.line.mesh); this.front = front;
    this.lcd = this.readout(-0.12, -0.08, 'STOPWATCH', 0.2);
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0.02, BENCH + 0.5, this.Z), dist: portrait ? 2.9 : 2.1, fov: portrait ? 62 : 46, lift: portrait ? 0.05 : 0.02 }; }
  protected update(_s: WState) { const t = this.last((m) => m.quantity === 'time'); this.lcd.show(`${t ? t.displayedValue.toFixed(2) : '0.00'} s`, t && !t.tags?.fromMarks ? 'from switch-on' : 'between the marks'); this.place(performance.now()); }
  private front = 0;
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 2.0); const y0 = BENCH + 0.006; const y = t === null ? y0 : y0 + Math.min(0.88, 0.45 * t);
    this.load.position.set(this.X, y, this.front); this.spool.rotation.y = (y - y0) / 0.006;
    this.pieces.forEach((d, i) => { d.visible = i < s.pieces; d.position.set(this.X, y + 0.0097 + i * 0.0116, this.front); });
    this.line.set(new THREE.Vector3(this.X + 0.006, this.top, this.front), new THREE.Vector3(this.X, y + 0.1175, this.front));
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 2.0) !== null; }
}
