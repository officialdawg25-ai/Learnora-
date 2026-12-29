// Mechanics apparatus in the shared PhysicsLab room (PL-06 to PL-09; PL-05 is the NewtonStage bench). Every scene shows only what its
// engine's state says: masses where the engine has them, displays showing the engine's last reading,
// and a short run animation after each measured run (skipped when reduced motion is requested).

import * as THREE from 'three';
import type { LBase, LMeasurement } from '../engine/common';
import type { FState } from '../engine/friction';
import type { MState } from '../engine/momentum';
import { heightM, type EState } from '../engine/energy';
import type { WState } from '../engine/power';
import { BENCH, PhysicsRoomScene } from './room';

type Lcd = { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };
const BRASS = 0xb08d3c;

/** Shared bits: a display box with an LCD, slotted-mass discs, and a run animation clock. */
abstract class Apparatus<S extends LBase<unknown>> extends PhysicsRoomScene {
  protected state: S | null = null; private seen = 0; protected runStart = -1e9;
  protected display(x: number, z: number, title: string, w = 0.16): Lcd {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, 0.05), this.mat(0x2b2f33, 0.5)); box.position.set(x, BENCH + 0.035, z); box.rotation.x = -0.25; this.scene.add(box);
    const lcd = this.canvas(512, 224); const face = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 0.058), new THREE.MeshBasicMaterial({ map: lcd.tex }));
    face.position.set(x, BENCH + 0.038, z + 0.026); face.rotation.x = -0.25; this.scene.add(face);
    (lcd as Lcd & { title?: string }).title = title; this.writeLcd(lcd, '- - -'); return lcd;
  }
  protected writeLcd(l: Lcd, text: string, sub = '') {
    const title = (l as Lcd & { title?: string }).title ?? '';
    l.g.fillStyle = '#20262b'; l.g.fillRect(0, 0, 512, 224); l.g.fillStyle = '#e8ecef'; l.g.font = 'bold 30px Arial'; l.g.fillText(title, 18, 40);
    l.g.fillStyle = '#b9c4a6'; l.g.fillRect(18, 58, 476, 148); l.g.fillStyle = '#1b2016'; l.g.font = 'bold 84px "Courier New", monospace'; l.g.textAlign = 'right'; l.g.fillText(text, 480, 160); l.g.textAlign = 'left';
    if (sub) { l.g.font = 'bold 26px Arial'; l.g.fillText(sub, 30, 196); }
    l.tex.needsUpdate = true;
  }
  protected disc(r = 0.022, h = 0.008, color = BRASS) { return new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 24), this.mat(color, 0.35, 0.8)); }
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
  private block = new THREE.Group(); private meter = new THREE.Group(); private masses: THREE.Mesh[] = []; private bal: Lcd; private meterLcd: Lcd; private string: THREE.Line; private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['F = μk N', 'N = m g', 'μk = gradient']);
    const s = this.scene;
    const a1 = this.count;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.018, 0.16), this.mat(0xc9a777, 0.75)); board.position.set(-0.1, BENCH + 0.009, this.Z); s.add(board);
    this.apparatus({ id: 'board', name: 'Wooden board', category: 'Surface', purpose: 'The surface the block slides on.', summary: () => 'Level on the bench.', parts: this.since(a1) });
    const a2 = this.count;
    const wood = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.07), this.mat(0x8f6235, 0.8)); wood.position.y = 0.02; this.block.add(wood);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0015, 6, 12), this.steel()); eye.position.set(0.052, 0.02, 0); eye.rotation.y = Math.PI / 2; this.block.add(eye);
    s.add(this.block);
    this.apparatus({ id: 'block', name: 'Wooden block', category: 'Apparatus', purpose: 'The block whose friction you measure.', summary: () => 'Pulled by the newton meter along the board.', parts: this.since(a2) });
    const a3 = this.count;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.18, 16), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.7, roughness: 0.2, transparent: true, opacity: 0.6 })); tube.rotation.z = Math.PI / 2; this.meter.add(tube);
    const scale = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.003, 0.016), this.mat(0xf3f0e4, 0.6)); scale.position.y = 0.013; this.meter.add(scale);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0025, 8, 16), this.steel()); ring.position.x = 0.1; ring.rotation.y = Math.PI / 2; this.meter.add(ring); s.add(this.meter);
    this.apparatus({ id: 'meter', name: 'Newton meter', category: 'Measuring', purpose: 'Shows the pulling force.', summary: () => 'Hooked to the block by a string.', parts: this.since(a3) });
    this.string = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2efe6 })); s.add(this.string);
    const a4 = this.count;
    for (let i = 0; i < 7; i++) { const d = this.disc(0.02, 0.011); s.add(d); this.masses.push(d); }
    this.apparatus({ id: 'masses', name: '100 g masses', category: 'Load', purpose: 'Adds to the weight pressing the block down.', summary: () => `${this.state?.onTop ?? 0} on the block.`, parts: this.since(a4) });
    const a5 = this.count;
    const balance = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.16), this.mat(0xe7e9ea, 0.5)); balance.position.set(-0.48, BENCH + 0.0175, -0.06); s.add(balance);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.004, 24), this.steel()); pan.position.set(-0.48, BENCH + 0.037, -0.07); s.add(pan);
    this.apparatus({ id: 'balance', name: 'Electronic balance', category: 'Measuring', purpose: 'Weighs the block and masses.', summary: () => 'Its reading appears on the display behind it.', parts: this.since(a5) });
    this.bal = this.display(-0.25, -0.05, 'BALANCE  g'); this.meterLcd = this.display(0.12, -0.05, 'NEWTON METER  N');
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.12, BENCH + 0.03, this.Z + 0.08), dist: portrait ? 1.25 : 1.1, fov: portrait ? 62 : 46, lift: portrait ? 0.55 : 0.45 }; }
  protected update(_s: FState) {
    const b = this.last((m) => m.quantity === 'block mass'); this.writeLcd(this.bal, b ? b.displayedValue.toFixed(1) : '- - -');
    const F = this.last((m) => m.quantity === 'pull'); this.writeLcd(this.meterLcd, F ? F.displayedValue.toFixed(2) : '- - -', F ? (F.tags?.kind === 'static' ? 'as it starts to move' : 'sliding steadily') : 'scale read to 0.05 N');
    this.place(performance.now());
  }
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 1.5); const x = -0.35 + (t === null ? 0 : Math.min(0.3, 0.2 * t));
    this.block.position.set(x, BENCH + 0.018, this.Z);
    this.masses.forEach((d, i) => { d.visible = i < s.onTop; d.position.set(x, BENCH + 0.064 + i * 0.011, this.Z); });
    this.meter.position.set(x + 0.32, BENCH + 0.04, this.Z);
    this.string.geometry.dispose(); this.string.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x + 0.058, BENCH + 0.038, this.Z), new THREE.Vector3(x + 0.23, BENCH + 0.04, this.Z)]);
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 1.5) !== null; }
}

// PL-07: air track, gliders A and B with add-on masses, two light gates and a timer.
export class MomentumScene extends Apparatus<MState> {
  private A = new THREE.Group(); private B = new THREE.Group(); private addA: THREE.Mesh[] = []; private addB: THREE.Mesh[] = []; private lcd: Lcd; private blower: THREE.Mesh; private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['p = m v', 'mA u = (mA + mB) v', 'Ek = ½ m v²']);
    const s = this.scene;
    const a1 = this.count;
    const track = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.04, 0.06), this.mat(0xb7bec5, 0.3, 0.8)); track.position.set(-0.05, BENCH + 0.06, this.Z); s.add(track);
    for (const x of [-0.6, 0.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.1), this.mat(0x30343a, 0.5)); leg.position.set(x, BENCH + 0.02, this.Z); s.add(leg); }
    this.apparatus({ id: 'track', name: 'Air track', category: 'Apparatus', purpose: 'A cushion of air lets the gliders move with very little friction.', summary: () => this.state?.air ? 'Air supply on.' : 'Air supply off.', parts: this.since(a1) });
    const a2 = this.count;
    for (const x of [-0.18, 0.18]) { const gate = new THREE.Group(); for (const zz of [-0.05, 0.05]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.16, 0.015), this.mat(0x1d4f91, 0.5)); p.position.set(0, 0.08, zz); gate.add(p); }
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.115), this.mat(0x1d4f91, 0.5)); top.position.y = 0.16; gate.add(top); gate.position.set(x, BENCH + 0.08, this.Z); s.add(gate); }
    this.apparatus({ id: 'gates', name: 'Light gates', category: 'Timing', purpose: 'Time each glider card as it passes.', summary: () => 'Two gates above the track.', parts: this.since(a2) });
    const glider = (g: THREE.Group, color: number, card: boolean) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.075), this.mat(color, 0.4, 0.4)); g.add(b);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.025, 0.04), this.mat(0x2b2f33, 0.9)); pad.position.x = card ? 0.073 : -0.073; g.add(pad);
      if (card) { const c = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.002), this.mat(0x1b1b1b, 0.7)); c.position.y = 0.043; g.add(c); } s.add(g); };
    const a3 = this.count;
    glider(this.A, 0x3b6fb6, true); glider(this.B, 0xd08a2a, false);
    this.apparatus({ id: 'gliders', name: 'Gliders A and B', category: 'Apparatus', purpose: 'Glider A strikes glider B and they move off together.', summary: () => `Added masses: ${this.state?.addons.A ?? 0} on A, ${this.state?.addons.B ?? 0} on B.`, parts: this.since(a3) });
    for (let i = 0; i < 4; i++) { const a = this.disc(0.016, 0.009); a.rotation.x = Math.PI / 2; s.add(a); this.addA.push(a); const b = this.disc(0.016, 0.009); b.rotation.x = Math.PI / 2; s.add(b); this.addB.push(b); }
    const a4 = this.count;
    this.blower = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.14), this.mat(0x55606a, 0.6)); this.blower.position.set(-0.75, BENCH + 0.06, -0.62); s.add(this.blower);
    this.apparatus({ id: 'blower', name: 'Air supply', category: 'Apparatus', purpose: 'Feeds air to the track.', summary: () => this.state?.air ? 'Running.' : 'Off.', parts: this.since(a4) });
    this.lcd = this.display(0.25, -0.05, 'TIMER  ms', 0.22);
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.05, BENCH + 0.06, this.Z + 0.05), dist: portrait ? 1.5 : 1.3, fov: portrait ? 62 : 46, lift: portrait ? 0.45 : 0.38 }; }
  protected update(s: MState) {
    const t1 = this.last((m) => m.quantity === 'gate 1 time'), t2 = this.last((m) => m.quantity === 'gate 2 time');
    this.writeLcd(this.lcd, t1 && t2 ? `${t1.displayedValue.toFixed(1)}` : '- - -', t1 && t2 ? `gate 1 · gate 2: ${t2.displayedValue.toFixed(1)} ms` : 'gate 1 · gate 2');
    (this.blower.material as THREE.MeshStandardMaterial).color.setHex(s.air ? 0x3f8f5a : 0x55606a);
    this.place(performance.now());
  }
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 2.2); const y = BENCH + 0.0975 + (s.air ? 0.002 : 0);
    let xa = -0.45, xb = 0.0;
    const m = this.last((q) => q.quantity === 'gate 1 time');
    if (t !== null && m) { const u = 0.1 / (m.trueValue / 1000); const vis = Math.min(0.6, u); const hit = (0.0 - 0.14 - -0.45) / vis;
      if (t < hit) xa = -0.45 + vis * t; else { const v = vis * 0.5; xa = -0.14 + Math.min(0.4, v * (t - hit)); xb = xa + 0.14; } }
    this.A.position.set(xa, y, this.Z); this.B.position.set(xb, y, this.Z);
    this.addA.forEach((d, i) => { d.visible = i < s.addons.A; d.position.set(xa - 0.045 + (i % 2) * 0.09, y + 0.003, this.Z + (i < 2 ? 0.046 : -0.046)); });
    this.addB.forEach((d, i) => { d.visible = i < s.addons.B; d.position.set(xb - 0.045 + (i % 2) * 0.09, y + 0.003, this.Z + (i < 2 ? 0.046 : -0.046)); });
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 2.2) !== null; }
}

// PL-08: a ramp propped on blocks, a trolley at the release line, a light gate at the foot and a timer.
export class EnergyScene extends Apparatus<EState> {
  private ramp = new THREE.Group(); private trolley = new THREE.Group(); private blocks: THREE.Mesh[] = []; private lcd: Lcd; private rule: THREE.Mesh; private Z = -0.3; private foot = 0.35;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['Ep = m g h', 'Ek = ½ m v²', 'v = card length ÷ time']);
    const s = this.scene;
    const a1 = this.count;
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.015, 0.12), this.mat(0xc9a777, 0.75)); board.position.set(-0.55, 0, 0); this.ramp.add(board);
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0162, 0.12), this.mat(0xb3261e, 0.6)); line.position.set(-1.0, 0, 0); this.ramp.add(line);
    this.ramp.position.set(this.foot, BENCH + 0.0075, this.Z); s.add(this.ramp);
    this.apparatus({ id: 'ramp', name: 'Ramp and trolley', category: 'Apparatus', purpose: 'The trolley rolls from the release line down to the gate.', summary: () => 'The red line marks where the trolley is released.', parts: this.since(a1) });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.075), this.mat(0xc23a2b, 0.5)); body.position.y = 0.03; this.trolley.add(body);
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.002), this.mat(0x1b1b1b, 0.7)); card.position.y = 0.065; this.trolley.add(card);
    for (const [x, z] of [[-0.05, -0.04], [0.05, -0.04], [-0.05, 0.04], [0.05, 0.04]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.008, 16), this.mat(0x1b1b1b, 0.6)); w.rotation.x = Math.PI / 2; w.position.set(x, 0.014, z); this.trolley.add(w); }
    this.ramp.add(this.trolley);
    const a2 = this.count;
    const gate = new THREE.Group(); for (const zz of [-0.07, 0.07]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.12, 0.015), this.mat(0x1d4f91, 0.5)); p.position.set(0, 0.06, zz); gate.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.155), this.mat(0x1d4f91, 0.5)); top.position.y = 0.12; gate.add(top); gate.position.set(this.foot - 0.05, BENCH, this.Z); s.add(gate);
    this.apparatus({ id: 'gate', name: 'Light gate', category: 'Timing', purpose: 'Times the card on the trolley at the foot of the ramp.', summary: () => 'At the bottom of the ramp.', parts: this.since(a2) });
    const a3 = this.count;
    for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.14), this.mat(i % 2 ? 0x7a5a3a : 0x8a6a44, 0.85)); s.add(b); this.blocks.push(b); }
    this.apparatus({ id: 'blocks', name: 'Blocks', category: 'Support', purpose: 'Raise the top of the ramp to set the height.', summary: () => `${this.state?.blocks ?? 0} under the ramp.`, parts: this.since(a3) });
    this.rule = new THREE.Mesh(new THREE.BoxGeometry(0.028, 1, 0.004), this.mat(0xe4d3a2, 0.7)); s.add(this.rule);
    this.lcd = this.display(0.12, -0.04, 'TIMER  ms');
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.12, BENCH + 0.12, this.Z), dist: portrait ? 1.7 : 1.5, fov: portrait ? 62 : 46, lift: portrait ? 0.35 : 0.25 }; }
  protected update(s: EState) {
    const h = heightM(s); const th = Math.asin(Math.min(0.99, h / 1.0)); this.ramp.rotation.z = -th;
    const topX = this.foot - Math.cos(th) * 1.0;
    this.blocks.forEach((b, i) => { b.visible = i < s.blocks; b.position.set(topX, BENCH + 0.025 + i * 0.05, this.Z); });
    const hm = this.last((m) => m.quantity === 'height');
    this.rule.visible = !!hm && hm.tags?.blocks === s.blocks && hm.tags?.vertical === true;
    this.rule.scale.y = Math.max(0.05, h); this.rule.position.set(topX + 0.08, BENCH + h / 2, this.Z + 0.08);
    const t = this.last((m) => m.quantity === 'gate time'); this.writeLcd(this.lcd, t ? t.displayedValue.toFixed(1) : '- - -', '5.0 cm card');
    this.place(performance.now());
  }
  private place(now: number) {
    const t = this.runT(now, 1.4); const along = t === null ? -1.0 + 0.07 : Math.min(-0.07, -1.0 + 0.07 + 0.5 * 2.5 * t * t);
    this.trolley.position.set(along, 0.008, 0);
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 1.4) !== null; }
}

// PL-09: a motor clamped at the top of a stand, a thread to a load, two tape marks 80.0 cm apart and a
// stopwatch.
export class PowerScene extends Apparatus<WState> {
  private load = new THREE.Group(); private pieces: THREE.Mesh[] = []; private thread: THREE.Line; private lcd: Lcd; private X = 0.12; private Z = -0.3; private top = BENCH + 1.05;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['W = m g h', 'P = W / t', 'P = gradient of W against t']);
    const s = this.scene;
    const a1 = this.count;
    this.retortStand(this.X, this.top, this.Z);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 20), this.mat(0x3a3f44, 0.4, 0.6)); motor.rotation.x = Math.PI / 2; motor.position.set(this.X, this.top, this.Z); s.add(motor);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 12), this.steel()); axle.rotation.x = Math.PI / 2; axle.position.set(this.X, this.top, this.Z + 0.055); s.add(axle);
    this.apparatus({ id: 'motor', name: 'Motor and stand', category: 'Apparatus', purpose: 'Winds the thread to lift the load at a steady speed.', summary: () => 'Clamped at the top of the stand.', parts: this.since(a1) });
    const a2 = this.count;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.95, 0.01), this.mat(0xf2efe6, 0.8)); board.position.set(this.X + 0.08, BENCH + 0.5, this.Z - 0.02); s.add(board);
    for (const y of [BENCH + 0.12, BENCH + 0.92]) { const tape = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.006, 0.012), this.mat(0xb3261e, 0.6)); tape.position.set(this.X + 0.08, y, this.Z - 0.014); s.add(tape); }
    this.apparatus({ id: 'marks', name: 'Marked board', category: 'Measuring', purpose: 'Two tape marks a fixed distance apart, for timing the lift.', summary: () => 'Red tape marks behind the thread.', parts: this.since(a2) });
    const a3 = this.count;
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.04, 6), this.steel()); hook.position.y = 0.02; this.load.add(hook);
    const base = this.disc(0.025, 0.008, 0x6f7479); this.load.add(base); s.add(this.load);
    for (let i = 0; i < 7; i++) { const d = this.disc(0.025, 0.012); s.add(d); this.pieces.push(d); }
    this.apparatus({ id: 'load', name: 'Load', category: 'Load', purpose: 'The mass the motor lifts.', summary: () => `${this.state?.pieces ?? 0} slotted pieces on the hanger.`, parts: this.since(a3) });
    this.thread = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf2efe6 })); s.add(this.thread);
    this.lcd = this.display(-0.15, -0.1, 'STOPWATCH  s');
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0.02, BENCH + 0.5, this.Z), dist: portrait ? 2.9 : 2.1, fov: portrait ? 62 : 46, lift: portrait ? 0.05 : 0.02 }; }
  protected update(_s: WState) { const t = this.last((m) => m.quantity === 'time'); this.writeLcd(this.lcd, t ? t.displayedValue.toFixed(2) : '0.00', t && !t.tags?.fromMarks ? 'from switch-on' : 'between the marks'); this.place(performance.now()); }
  private place(now: number) {
    const s = this.state!; const t = this.runT(now, 2.0); const y0 = BENCH + 0.04; const y = t === null ? y0 : y0 + Math.min(0.88, 0.45 * t);
    this.load.position.set(this.X, y, this.Z + 0.055);
    this.pieces.forEach((d, i) => { d.visible = i < s.pieces; d.position.set(this.X, y + 0.012 + i * 0.012, this.Z + 0.055); });
    this.thread.geometry.dispose(); this.thread.geometry = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(this.X, this.top - 0.006, this.Z + 0.055), new THREE.Vector3(this.X, y + 0.04, this.Z + 0.055)]);
  }
  protected animate(now: number) { if (!this.state) return false; this.place(now); return this.runT(now, 2.0) !== null; }
}
