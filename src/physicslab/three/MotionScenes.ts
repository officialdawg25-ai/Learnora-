// Benches for the motion practicals (PL-12 to PL-17). The bodies are placed by the motion viewer's clock, from
// the same engine numbers as its picture, so pausing the viewer pauses the bench.

import * as THREE from 'three';
import type { LBase } from '../engine/common';
import type { Motion } from '../engine/motion';
import type { JState } from '../engine/projectile';
import type { VState } from '../engine/vertical';
import type { FirstState } from '../engine/firstlaw';
import { PULSE_S, type TState } from '../engine/thirdlaw';
import type { CState } from '../engine/collision';
import { HALF_ROAD_M, type DState } from '../engine/doppler';
import { BALLS } from '../engine/flight';
import { mesh, rbox, unitCylinder } from '../../science/stage/geometry';
import { metal, plastic, type Lcd } from '../../science/stage/objects/parts';
import { balance, lightGate, slotted, trolley } from '../../science/stage/objects/stands';
import { GLIDER_Y, airBlower, airTrack, glider, switchLamp } from './airtrack';
import { Apparatus } from './MechanicsScenes';
import { BENCH } from './room';

const COLOURS = { v: 0x1f5f8b, vx: 0x14695f, vy: 0x8a4a00, a: 0xa3231b, F: 0x6a3a94, p: 0x1f5f8b } as const;
abstract class MotionScene<S extends LBase<unknown>> extends Apparatus<S> {
  protected motion: Motion | null = null; protected t = 0; private arrows = new Map<string, THREE.Group>(); private max: Record<string, number> = {}; private maxOf = -1;
  follow(m: Motion | null, t: number) {
    this.motion = m; this.t = t;
    if (m && m.id !== this.maxOf) { this.maxOf = m.id; this.max = {}; for (let i = 0; i <= 40; i++) for (const b of m.at((m.duration * i) / 40).bodies) for (const a of b.arrows) { const k = a.kind[0]; this.max[k] = Math.max(this.max[k] ?? 0, Math.hypot(a.x, a.y)); } }
    if (this.state) this.pose(); this.wake();
  }
  protected update(_s: S) { this.pose(); }
  protected abstract pose(): void;
  /** Vector arrows on a body, drawn beside it at one scale for the whole run (longest `reach` metres). */
  protected vectors(body: string, at: THREE.Vector3, reach = 0.22) {
    const live = new Set<string>(), b = this.motion?.at(this.t).bodies.find((x) => x.id === body);
    for (const a of b?.arrows ?? []) { const L = (Math.hypot(a.x, a.y) / (this.max[a.kind[0]] || 1)) * reach; if (L < 0.012) continue; const key = `${body}-${a.kind}`; live.add(key); let g = this.arrows.get(key);
      if (!g) { g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: COLOURS[a.kind] }); g.add(mesh(unitCylinder(10), m, undefined, { cast: false }), mesh(new THREE.ConeGeometry(0.0085, 0.024, 16), m, undefined, { cast: false })); this.scene.add(g); this.arrows.set(key, g); }
      g.visible = true; g.position.copy(at); g.rotation.z = Math.atan2(a.y, a.x) - Math.PI / 2; const [shaft, head] = g.children, s = Math.max(0.001, L - 0.022); shaft.scale.set(0.0028, s, 0.0028); shaft.position.y = s / 2; head.position.y = s + 0.012; }
    for (const [k, g] of this.arrows) if (k.startsWith(`${body}-`) && !live.has(k)) g.visible = false;
  }
}

/** The spring launcher: a barrel on a pivot between two cheeks, with a muzzle gate. The pivot is at the muzzle's centre. */
function launcher(steel: THREE.Material) {
  const g = new THREE.Group(), barrel = new THREE.Group(), blue = plastic(0x1f4f8f, 0.4), dark = plastic(0x23292e, 0.6);
  const tube = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 36, 1, true), new THREE.MeshStandardMaterial({ color: 0x1f4f8f, roughness: 0.4, side: THREE.DoubleSide })); tube.rotation.z = Math.PI / 2; tube.position.x = -0.13; barrel.add(tube); const cap = mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.014, 36), dark, [-0.232, 0, 0]); cap.rotation.z = Math.PI / 2; barrel.add(cap);
  const rod = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 16), steel, [-0.28, 0, 0]); rod.rotation.z = Math.PI / 2; const pull = mesh(new THREE.SphereGeometry(0.012, 24, 16), plastic(0xb8322a, 0.4), [-0.325, 0, 0]); barrel.add(rod, pull);
  const fork = mesh(new THREE.TorusGeometry(0.034, 0.006, 12, 36), dark, [-0.026, 0, 0]); fork.rotation.y = Math.PI / 2; barrel.add(fork); g.add(barrel);
  const cheeks: THREE.Mesh[] = []; for (const z of [-0.04, 0.04]) { const c = mesh(rbox(0.07, 1, 0.008, 0.002, 2), blue); c.position.z = z; g.add(c); cheeks.push(c); } const base = mesh(rbox(0.26, 0.014, 0.16, 0.004, 3), dark); g.add(base);
  /** Muzzle `h` above the bench, tilted by `deg`. */
  const set = (h: number, deg: number, setting: number, of: number) => { barrel.rotation.z = (deg * Math.PI) / 180; const bx = -0.13 * Math.cos(barrel.rotation.z), by = -0.13 * Math.sin(barrel.rotation.z), foot = -h + 0.014; for (const c of cheeks) { c.scale.y = Math.max(0.02, by - foot + 0.03); c.position.set(bx, (by + foot + 0.03) / 2, c.position.z); } base.position.set(bx, foot - 0.007, 0); rod.position.x = -0.25 - 0.045 * (setting / of); pull.position.x = rod.position.x - 0.047; };
  return { group: g, set };
}
const ballOf = () => { const g = new THREE.Group(); const steel = mesh(new THREE.SphereGeometry(BALLS.steel.r, 32, 24), metal(0xc6cacd, 0.18)), tt = mesh(new THREE.SphereGeometry(BALLS['table-tennis'].r, 32, 24), plastic(0xf3efe2, 0.55)); g.add(steel, tt); return { group: g, show: (b: string) => { steel.visible = b === 'steel'; tt.visible = b !== 'steel'; } }; };

// PL-12: launcher at the left end of the bench, landing strip with carbon paper, timer display.
export class ProjectileScene extends MotionScene<JState> {
  private gun: ReturnType<typeof launcher>; private ball = ballOf(); private lcd: Lcd; private mark: THREE.Mesh; private dots: THREE.InstancedMesh; private X = -1.25; private Z = -0.42; private Y0 = 0.36;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['vₓ = v cos θ', 'up: v sin θ − g t', 'R = v² sin 2θ ÷ g']);
    const s = this.scene; this.gun = launcher(this.steel()); s.add(this.gun.group);
    const act = () => [{ id: 'launch', label: 'Launch the ball', primary: true }, { id: 'angle', label: 'Set the angle…' }, { id: 'speed', label: 'Set the speed…' }];
    this.apparatus({ id: 'launcher', name: 'Spring launcher', category: 'Apparatus', purpose: 'Fires the ball at the angle and speed you set.', summary: () => `${this.state?.deg ?? 0}° above the horizontal, setting ${this.state?.setting ?? 1}.`, actions: act, parts: [this.gun.group] });
    // The landing strip stands so that its top is level with the lowest muzzle position.
    const strip = new THREE.Group(), L = 3.0; strip.add(mesh(rbox(L, 0.012, 0.2, 0.003, 2), this.lib.get('plywood'), [L / 2, this.Y0 - 0.02 - 0.006, 0])); for (const x of [0.1, L / 2, L - 0.1]) strip.add(mesh(rbox(0.05, this.Y0 - 0.032, 0.17, 0.003, 2), this.lib.get('oakEdge'), [x, (this.Y0 - 0.032) / 2, 0]));
    const { tex, g } = this.canvas(4096, 128); g.fillStyle = '#f5f2e6'; g.fillRect(0, 0, 4096, 128); g.fillStyle = '#20262b'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; for (let i = 0; i <= 300; i++) { const x = 8 + (i / 300) * 4080; g.fillRect(x - 1, 0, 2, i % 10 ? (i % 5 ? 18 : 28) : 44); if (i % 10 === 0) g.fillText(String(i), Math.min(4060, Math.max(30, x)), 82); }
    const scale = mesh(new THREE.PlaneGeometry(L, 0.09), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }), [L / 2, this.Y0 - 0.0195, 0.05]); scale.rotation.x = -Math.PI / 2; strip.add(scale); const carbon = mesh(new THREE.PlaneGeometry(L, 0.1), plastic(0x22262b, 0.95), [L / 2, this.Y0 - 0.0195, -0.045]); carbon.rotation.x = -Math.PI / 2; strip.add(carbon); strip.position.set(this.X, BENCH, this.Z); s.add(strip);
    this.apparatus({ id: 'strip', name: 'Landing strip and rule', category: 'Measuring', purpose: 'Carbon paper marks where the ball lands; the scale is in centimetres from the muzzle.', summary: () => { const R = this.last((m) => m.quantity === 'range'); return R ? `Last mark: ${R.displayedValue.toFixed(3)} m.` : 'No mark yet.'; }, parts: [strip], stored: () => { const c = strip.clone(); c.scale.setScalar(0.2); return c; } });
    this.mark = mesh(new THREE.RingGeometry(0.006, 0.011, 28), new THREE.MeshBasicMaterial({ color: 0xffd34d }), undefined, { cast: false }); this.mark.rotation.x = -Math.PI / 2; s.add(this.mark);
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0062, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffb52e }), 24); this.dots.frustumCulled = false; s.add(this.dots); s.add(this.ball.group);
    this.apparatus({ id: 'ball', name: 'Ball', category: 'Apparatus', purpose: 'Its centre is followed from the muzzle to the landing pad.', summary: () => BALLS[this.state?.ball ?? 'steel'].name, actions: () => [{ id: 'ball', label: 'Change the ball', primary: true }], parts: [this.ball.group] });
    this.lcd = this.readout(-0.55, -0.1, 'TIME OF FLIGHT', 0.2); this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(portrait ? -0.5 : -0.5, BENCH + 0.42, this.Z), dist: portrait ? 2.8 : 2.3, fov: portrait ? 64 : 48, lift: portrait ? 0.4 : 0.3 }; }
  protected pose() {
    const s = this.state!, h = s.heightCm / 100, y0 = BENCH + this.Y0; this.gun.group.position.set(this.X, y0 + h, this.Z); this.gun.set(this.Y0 + h, s.deg, s.setting, 5); this.ball.show(s.run ? s.run.shot.ball : s.ball);
    const T = this.last((m) => m.quantity === 'time of flight'); this.lcd.show(T ? `${T.displayedValue.toFixed(3)} s` : '- - -', T ? 'last launch' : 'ready');
    const m = this.motion, b = m?.at(this.t).bodies[0], room = (x: number, y: number) => x < 3 && x > -0.5 && y < 1.6;
    const at = b ? new THREE.Vector3(this.X + b.x, y0 + b.y, this.Z) : new THREE.Vector3(this.X, y0 + h, this.Z); this.ball.group.position.copy(at); this.ball.group.visible = !b || room(b.x, b.y);
    const end = m?.at(m.duration).bodies[0]; this.mark.visible = !!m && !!end && this.t >= m.duration - 1e-6 && end.x < 3 && end.x > 0; if (end) this.mark.position.set(this.X + end.x, y0 - 0.0188, this.Z - 0.045);
    const o = new THREE.Object3D(); let n = 0; if (m) for (let i = 0; i < 24; i++) { const q = (m.duration * i) / 23, p = m.at(q).bodies[0]; if (q > this.t || !room(p.x, p.y)) continue; o.position.set(this.X + p.x, y0 + p.y, this.Z); o.updateMatrix(); this.dots.setMatrixAt(n++, o.matrix); } this.dots.count = n; this.dots.instanceMatrix.needsUpdate = true;
    this.vectors('ball', this.ball.group.visible ? at : new THREE.Vector3(0, -5, 0));
  }
}

// PL-13: launcher pointing straight up beside a tall rule.
export class VerticalScene extends MotionScene<VState> {
  private gun: ReturnType<typeof launcher>; private ball = ballOf(); private lcd: Lcd; private X = -0.1; private Z = -0.4; private Y0 = 0.36; private flag: THREE.Mesh;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['v = u + aΔt', 'v² = u² + 2aΔy', 'a = −g all the way']);
    const s = this.scene; this.gun = launcher(this.steel()); this.gun.group.position.set(this.X, BENCH + this.Y0, this.Z); s.add(this.gun.group);
    this.apparatus({ id: 'launcher', name: 'Spring launcher', category: 'Apparatus', purpose: 'Fires the ball straight up. Its gate times the ball going up and coming back.', summary: () => `Setting ${this.state?.setting ?? 1}.`, actions: () => [{ id: 'launch', label: 'Launch the ball', primary: true }, { id: 'speed', label: 'Set the speed…' }], parts: [this.gun.group] });
    const rule = this.metreRule(this.X + 0.16, BENCH + this.Y0 + 1.4, this.Z - 0.02, 1.4, true); const foot = mesh(rbox(0.2, 0.016, 0.16, 0.004, 3), plastic(0x23292e, 0.6), [this.X + 0.22, BENCH + 0.008, this.Z - 0.04]), rod = mesh(new THREE.CylinderGeometry(0.006, 0.006, this.Y0 + 1.2, 18), this.steel(), [this.X + 0.185, BENCH + (this.Y0 + 1.2) / 2, this.Z - 0.034]); s.add(foot, rod);
    this.apparatus({ id: 'rule', name: 'Tall rule and camera scale', category: 'Measuring', purpose: 'Heights are read from the muzzle upwards, to 5 mm, from the camera picture.', summary: () => { const H = this.last((m) => m.quantity === 'greatest height'); return H ? `Last greatest height: ${H.displayedValue.toFixed(3)} m.` : 'Zero is level with the muzzle.'; }, parts: [rule, foot, rod] });
    this.flag = mesh(rbox(0.05, 0.003, 0.012, 0.001, 1), new THREE.MeshBasicMaterial({ color: 0xc62a20 }), [this.X + 0.12, 0, this.Z], { cast: false }); s.add(this.flag); s.add(this.ball.group);
    this.apparatus({ id: 'ball', name: 'Ball', category: 'Apparatus', purpose: 'Goes up, stops for an instant and comes back.', summary: () => BALLS[this.state?.ball ?? 'steel'].name, actions: () => [{ id: 'ball', label: 'Change the ball', primary: true }], parts: [this.ball.group] });
    this.lcd = this.readout(0.32, -0.1, 'TIME UP AND BACK', 0.2); this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(this.X + 0.05, BENCH + 0.86, this.Z), dist: portrait ? 2.75 : 2.6, fov: portrait ? 60 : 48, lift: 0.05 }; }
  protected pose() {
    const s = this.state!; this.gun.set(this.Y0, 90, s.setting, 6); this.ball.show(s.run ? s.run.shot.ball : s.ball); const T = this.last((m) => m.quantity === 'time up and back'); this.lcd.show(T ? `${T.displayedValue.toFixed(3)} s` : '- - -', T ? 'last launch' : 'ready');
    const b = this.motion?.at(this.t).bodies[0], at = new THREE.Vector3(this.X, BENCH + this.Y0 + (b?.y ?? 0), this.Z); this.ball.group.position.copy(at);
    const stop = this.motion?.stops?.find((q) => q.label === 'Top'); this.flag.visible = !!stop && this.t >= stop.t - 1e-6; if (stop) this.flag.position.y = BENCH + this.Y0 + this.motion!.at(stop.t).bodies[0].y; this.vectors('ball', at.clone().add(new THREE.Vector3(-0.05, 0, 0)));
  }
}

// PL-14: one glider on the air track, two gates.
export class FirstLawScene extends MotionScene<FirstState> {
  private G: THREE.Group; private lcd: Lcd; private sw: THREE.Mesh; private X0 = -0.5; private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['no net force:', 'velocity stays the same']); const s = this.scene, track = airTrack(this.lib); track.position.set(0, BENCH, this.Z); s.add(track);
    this.apparatus({ id: 'track', name: 'Air track', category: 'Apparatus', purpose: 'Air from its holes lifts the glider, so it hardly rubs.', summary: () => (this.state?.air ? `Blower setting ${this.state.air}.` : 'The blower is off.'), actions: () => [{ id: 'air', label: 'Set the blower…', primary: true }], parts: [track] });
    const gates = [0.15, 0.75].map((x) => { const g = lightGate(this.lib, 0.125, 0.235); g.position.set(this.X0 + x, BENCH, this.Z); s.add(g); return g; }); this.apparatus({ id: 'gates', name: 'Light gates', category: 'Timing', purpose: 'Show the glider’s speed at two places 0.60 m apart.', summary: () => 'Gate 1 on the left, gate 2 on the right.', parts: gates });
    this.G = glider(this.lib, 0x2d63b4, true); s.add(this.G); this.apparatus({ id: 'glider', name: 'Glider', category: 'Apparatus', purpose: 'You push it and let go. After that nothing pushes it.', summary: () => 'Its black card cuts the light beams.', actions: () => [{ id: 'push', label: 'Push and let go…', primary: true }], parts: [this.G] });
    const { box, sw, hose } = airBlower(this.lib, new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.4 }), this.Z); this.sw = sw; s.add(box, ...hose); this.apparatus({ id: 'blower', name: 'Air supply', category: 'Apparatus', purpose: 'Feeds air to the track. More air means less rubbing.', summary: () => (this.state?.air ? `Setting ${this.state.air} of 5.` : 'Off.'), actions: () => [{ id: 'air', label: 'Set the blower…', primary: true }], parts: [box, ...hose], stored: () => box.clone() });
    this.controls.add({ id: 'air', kind: 'press', label: 'Air supply switch', size: 0.022, min: 0, max: 5, step: 1, at: () => sw.getWorldPosition(new THREE.Vector3()), value: () => this.state?.air ?? 0, commit: () => this.ui?.act('air') });
    this.lcd = this.readout(0.3, -0.05, 'GATE 1', 0.2); this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.05, BENCH + 0.08, this.Z + 0.05), dist: portrait ? 1.7 : 1.5, fov: portrait ? 62 : 46, lift: portrait ? 0.45 : 0.38 }; }
  protected pose() {
    const s = this.state!, id = s.run?.id, v = (q: string) => s.measurements.find((m) => m.quantity === q && m.seq === id)?.displayedValue, u = v('speed at gate 1'), w = v('speed at gate 2'); this.lcd.show(u !== undefined ? `${u.toFixed(3)} m/s` : '- - -', `gate 2: ${w !== undefined ? `${w.toFixed(3)} m/s` : '- - -'}`);
    switchLamp(this.sw, s.air > 0);
    const x = this.motion?.at(this.t).bodies[0].x ?? 0; this.G.position.set(this.X0 + x, BENCH + GLIDER_Y.off + (GLIDER_Y.on - GLIDER_Y.off) * Math.min(1, s.air / 4), this.Z); this.vectors('glider', this.G.position.clone().add(new THREE.Vector3(0, 0.085, 0)));
  }
}

// PL-15: two trolleys with force sensors, a spring or an elastic band between them.
export class ThirdLawScene extends MotionScene<TState> {
  private carts = { A: trolley(this.lib, 0.02, 0.001, 0x2d63b4), B: trolley(this.lib, 0.02, 0.001, 0xd5821e) }; private blocks: Record<'A' | 'B', THREE.Object3D[]> = { A: [], B: [] }; private coil: THREE.Mesh; private band: THREE.Mesh; private lcd: { A: Lcd; B: Lcd }; private Z = -0.34;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['F of A on B = −F of B on A', 'at every moment']); const s = this.scene;
    for (const k of ['A', 'B'] as const) { const c = this.carts[k].group, side = k === 'A' ? 1 : -1; c.add(mesh(rbox(0.05, 0.024, 0.036, 0.004, 3), plastic(0x23292e, 0.5), [side * 0.042, 0.055, 0])); const hook = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.01, 14), this.steel(), [side * 0.071, 0.055, 0]); hook.rotation.z = Math.PI / 2; c.add(hook);
      const tag = this.canvas(128, 128); tag.g.fillStyle = '#ffffff'; tag.g.fillRect(0, 0, 128, 128); tag.g.fillStyle = '#17191b'; tag.g.font = 'bold 96px Arial'; tag.g.textAlign = 'center'; tag.g.fillText(k, 64, 98); c.add(mesh(new THREE.PlaneGeometry(0.016, 0.016), new THREE.MeshStandardMaterial({ map: tag.tex, roughness: 0.6 }), [0, 0.0305, 0.0336])); s.add(c);
      for (let i = 0; i < 4; i++) { const b = mesh(rbox(0.05, 0.02, 0.05, 0.002, 3), metal(0x9aa1a7, 0.42)); s.add(b); this.blocks[k].push(b); }
      this.apparatus({ id: `cart-${k}`, name: `Trolley ${k}`, category: 'Apparatus', purpose: `Carries force sensor ${k}, which shows the force on this trolley.`, summary: () => `${this.state?.blocks[k] ?? 0} blocks of 250 g on it.`, actions: () => [{ id: 'release', label: 'Let go…', primary: true }, ...((this.state?.blocks[k] ?? 0) < 4 ? [{ id: `add-${k}`, label: 'Add a 250 g block' }] : []), ...(this.state?.blocks[k] ? [{ id: `rem-${k}`, label: 'Take a block off' }] : [])], parts: [c, ...this.blocks[k]], stored: () => c.clone() }); }
    const pts = Array.from({ length: 12 * 14 + 1 }, (_, i) => new THREE.Vector3(i / 168, Math.cos((i / 14) * Math.PI * 2) * 0.0085, Math.sin((i / 14) * Math.PI * 2) * 0.0085)); this.coil = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 420, 0.0011, 6), this.steel()); this.band = mesh(unitCylinder(8), plastic(0xc9862f, 0.7)); this.band.rotation.z = Math.PI / 2; s.add(this.coil, this.band);
    this.apparatus({ id: 'join', name: 'Spring or elastic band', category: 'Apparatus', purpose: 'Acts on both trolleys at once: the spring pushes, the band pulls.', summary: () => (this.state?.join === 'band' ? 'The elastic band is fitted.' : 'The spring is fitted.'), actions: () => [{ id: 'join', label: 'Change it', primary: true }], parts: [this.coil, this.band] });
    this.lcd = { A: this.readout(-0.3, -0.06, 'FORCE ON A (MOST)', 0.2), B: this.readout(0.3, -0.06, 'FORCE ON B (MOST)', 0.2) }; this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0, BENCH + 0.06, this.Z + 0.08), dist: portrait ? 1.6 : 1.25, fov: portrait ? 62 : 46, lift: portrait ? 0.5 : 0.42 }; }
  protected pose() {
    const s = this.state!, join = s.join, show = this.motion && s.run?.join === join, f = show ? this.motion!.at(this.t) : null, home = join === 'spring' ? 0.095 : 0.3, x = { A: f?.bodies[0].x ?? -home, B: f?.bodies[1].x ?? home };
    for (const k of ['A', 'B'] as const) { this.carts[k].group.position.set(x[k], BENCH, this.Z); for (const w of this.carts[k].wheels) w.rotation.z = -x[k] / 0.0135; this.blocks[k].forEach((b, i) => { b.visible = i < s.blocks[k]; b.position.set(x[k] - (k === 'A' ? 0.032 : -0.032) + (i % 2 ? 0 : 0), BENCH + 0.0525 + i * 0.0203, this.Z); }); const m = this.last((q) => q.quantity === `force on ${k}`); this.lcd[k].show(m ? `${m.displayedValue < 0 ? '-' : ''}${Math.abs(m.displayedValue).toFixed(2)} N` : '- - -', 'right is +'); }
    const a = x.A + 0.076, b = x.B - 0.076, touching = !f || this.t < PULSE_S[join]; this.coil.visible = join === 'spring'; this.coil.position.set(a, BENCH + 0.055, this.Z); this.coil.scale.x = touching ? b - a : Math.min(b - a, 0.078); this.band.visible = join === 'band'; const slack = Math.min(b - a, 0.42); this.band.position.set(a + slack / 2, BENCH + (touching ? 0.055 : 0.047), this.Z); this.band.scale.set(touching ? 0.0018 : 0.0024, slack, touching ? 0.0018 : 0.0024);
    for (const k of ['A', 'B'] as const) this.vectors(k, new THREE.Vector3(x[k], BENCH + 0.17, this.Z));
  }
}

// PL-16: two gliders, both free to move, with changeable pads.
export class CollisionScene extends MotionScene<CState> {
  private A = glider(this.lib, 0x2d63b4, true, true, plastic(0x2f6fb5, 0.5)); private B = glider(this.lib, 0xd5821e, false, true, plastic(0x2f6fb5, 0.5)); private adds: Record<'A' | 'B', THREE.Object3D[]> = { A: [], B: [] }; private lcd: Lcd; private lamp = new THREE.MeshStandardMaterial({ color: 0x1f8f3e, emissive: 0x1fae44, emissiveIntensity: 0.8, roughness: 0.4 }); private bal = balance(); private C = -0.05; private Z = -0.3;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['p = m v', 'Σp before = Σp after', 'elastic: ΣEₖ also stays the same']); const s = this.scene, track = airTrack(this.lib); track.position.set(0, BENCH, this.Z); s.add(track, this.A, this.B);
    this.apparatus({ id: 'track', name: 'Air track', category: 'Apparatus', purpose: 'Lets both gliders move with very little friction.', summary: () => 'The air supply is on.', parts: [track] });
    const gates = [-0.24, 0.24].map((x) => { const g = lightGate(this.lib, 0.125, 0.235); g.position.set(this.C + x, BENCH, this.Z); s.add(g); return g; }); this.apparatus({ id: 'gates', name: 'Light gates', category: 'Timing', purpose: 'Show each glider’s velocity before and after they meet. Right is positive.', summary: () => 'One gate for each glider.', parts: gates });
    for (const k of ['A', 'B'] as const) { for (let i = 0; i < 4; i++) { const a = new THREE.Group(), d = slotted(0.0125, 0.0085, ''); d.rotation.x = Math.PI / 2; a.add(d); s.add(a); this.adds[k].push(a); } const body = k === 'A' ? this.A : this.B;
      this.apparatus({ id: `glider-${k}`, name: `Glider ${k}`, category: 'Apparatus', purpose: k === 'A' ? 'Launched from the left.' : 'At rest, or set moving either way.', summary: () => `${this.state?.adds[k] ?? 0} added masses of 50 g.`, actions: () => [k === 'A' ? { id: 'launch', label: 'Launch…', primary: true } : { id: 'speed-b', label: 'Choose how it moves…', primary: true }, { id: `weigh-${k}`, label: 'Weigh it' }, ...((this.state?.adds[k] ?? 0) < 4 ? [{ id: `add-${k}`, label: 'Add 50 g' }] : [])], parts: [body, ...this.adds[k]], stored: () => body.clone() }); }
    const { box, hose } = airBlower(this.lib, this.lamp, this.Z); s.add(box, ...hose); this.apparatus({ id: 'blower', name: 'Air supply', category: 'Apparatus', purpose: 'Feeds air to the track.', summary: () => 'Running.', parts: [box, ...hose], stored: () => box.clone() });
    this.bal.group.position.set(0.78, BENCH, -0.3); s.add(this.bal.group); this.apparatus({ id: 'balance', name: 'Electronic balance', category: 'Measuring', purpose: 'Weighs each glider with the masses it carries.', summary: () => 'To 0.1 g.', actions: () => [{ id: 'weigh-A', label: 'Weigh A', primary: true }, { id: 'weigh-B', label: 'Weigh B' }], parts: [this.bal.group] });
    this.lcd = this.readout(0.3, -0.05, 'VELOCITY OF A', 0.2); this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0.0, BENCH + 0.08, this.Z + 0.05), dist: portrait ? 1.6 : 1.35, fov: portrait ? 62 : 46, lift: portrait ? 0.45 : 0.38 }; }
  protected pose() {
    const s = this.state!, f = this.motion?.at(this.t), m = [...s.measurements].reverse().find((q) => q.instrument === 'balance'); this.bal.lcd.show(m ? `${m.displayedValue.toFixed(1)} g` : '0.0 g', m ? `glider ${m.tags?.on}` : ''); for (const g of [this.A, this.B]) ((g.getObjectByName('pad') as THREE.Mesh).material as THREE.MeshStandardMaterial).color.setHex({ spring: 0x2f6fb5, rubber: 0x1c1e20, velcro: 0x7a5a34 }[s.pads]);
    const now = (q: string) => (s.run ? s.measurements.find((x) => x.seq === s.run!.id && x.quantity === q)?.displayedValue : undefined), sg = (v?: number) => (v === undefined ? '- - -' : `${v < 0 ? '-' : ''}${Math.abs(v).toFixed(3)}`); const met = !!this.motion && this.t >= (this.motion.stops?.[1]?.t ?? 0), w = met ? 'after' : 'before'; this.lcd.show(`${sg(now(`velocity of A ${w}`))} m/s`, `B: ${sg(now(`velocity of B ${w}`))} m/s (${w})`);
    const x = { A: this.C + (f?.bodies[0].x ?? -0.42), B: this.C + (f?.bodies[1].x ?? 0.15) }, y = BENCH + GLIDER_Y.on; this.A.position.set(x.A, y, this.Z); this.B.position.set(x.B, y, this.Z);
    for (const k of ['A', 'B'] as const) { this.adds[k].forEach((d, i) => { d.visible = i < s.adds[k]; d.position.set(x[k] - 0.045 + (i % 2) * 0.09, y + 0.003, this.Z + (i < 2 ? 0.027 : -0.027)); }); this.vectors(k, new THREE.Vector3(x[k], y + 0.085, this.Z)); }
  }
}

// PL-17: a 1:100 model of a straight road with a siren van and a listener; wavefronts are drawn on the board.
export class DopplerScene extends MotionScene<DState> {
  private van = new THREE.Group(); private person = new THREE.Group(); private lcd: Lcd; private g: CanvasRenderingContext2D; private tex: THREE.CanvasTexture; private beacon = new THREE.MeshStandardMaterial({ color: 0x2456c8, emissive: 0x2f6bff, emissiveIntensity: 1.2 }); private ROAD = -0.62; private drawn = '';
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['closer: more waves each second', 'so a higher pitch', 'apart: fewer, a lower pitch']); const s = this.scene;
    const c = this.canvas(2048, 432); this.g = c.g; this.tex = c.tex; this.tex.anisotropy = 4; const board = new THREE.Group(); board.add(mesh(rbox(3.4, 0.014, 0.7, 0.003, 2), this.lib.get('oakEdge'), [0, 0.007, 0])); const top = mesh(new THREE.PlaneGeometry(3.36, 0.68), new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.85 }), [0, 0.0145, 0]); top.rotation.x = -Math.PI / 2; board.add(top); board.position.set(0, BENCH, -0.39); s.add(board);
    this.apparatus({ id: 'road', name: 'Model road, scale 1 : 100', category: 'Model', purpose: '1 cm on the board is 1 m outside. The circles are wavefronts spreading at the speed of sound; far fewer are drawn than are really sent out.', summary: () => 'The road is 340 m long in real life.', parts: [board], stored: () => { const b = board.clone(); b.scale.setScalar(0.16); return b; } });
    const white = plastic(0xf2f3f1, 0.35), dark = plastic(0x1c2227, 0.3); this.van.add(mesh(rbox(0.05, 0.02, 0.022, 0.004, 4), white, [0, 0.0155, 0]), mesh(rbox(0.014, 0.009, 0.0205, 0.002, 2), dark, [0.017, 0.0225, 0]), mesh(rbox(0.05, 0.003, 0.0226, 0.0005, 1), plastic(0xc62a20, 0.4), [0, 0.013, 0]), mesh(rbox(0.006, 0.004, 0.014, 0.001, 2), this.beacon, [0.002, 0.0272, 0])); for (const x of [-0.015, 0.015]) for (const z of [-0.0105, 0.0105]) { const w = mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 18), dark, [x, 0.0045, z]); w.rotation.x = Math.PI / 2; this.van.add(w); } s.add(this.van);
    this.apparatus({ id: 'siren', name: 'Siren van', category: 'Model', purpose: 'Its siren always gives out the same frequency.', summary: () => `${this.state?.fs ?? 0} Hz, ${this.state?.vs ?? 0} m/s.`, actions: () => [{ id: 'pass', label: 'Start the pass', primary: true }, { id: 'source-speed', label: 'Set its speed…' }, { id: 'frequency', label: 'Set its frequency…' }], parts: [this.van] });
    const coat = plastic(0xb8322a, 0.7), skin = plastic(0x8d5a3a, 0.6); this.person.add(mesh(new THREE.CylinderGeometry(0.0052, 0.0075, 0.02, 20), coat, [0, 0.012, 0]), mesh(new THREE.SphereGeometry(0.0055, 20, 16), skin, [0, 0.027, 0]), mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.002, 24), dark, [0, 0.001, 0])); s.add(this.person);
    this.apparatus({ id: 'listener', name: 'Listener', category: 'Model', purpose: 'Hears the frequency shown on the analyser.', summary: () => `${this.state?.off ?? 0} m from the road, ${this.state?.vL ? `moving at ${Math.abs(this.state.vL)} m/s` : 'standing still'}.`, actions: () => [{ id: 'listener-speed', label: 'Set moving…', primary: true }, { id: 'distance', label: 'Move nearer or further…' }], parts: [this.person] });
    this.lcd = this.readout(0.62, -0.01, 'LISTENER HEARS', 0.2); this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0, BENCH, -0.4), dist: portrait ? 2.9 : 1.9, fov: portrait ? 64 : 52, lift: portrait ? 1.1 : 0.85 }; }
  protected pose() {
    const s = this.state!, f = this.motion?.at(this.t), K = 0.01, xs = f?.bodies[0].x ?? -HALF_ROAD_M * 0.8, xl = f?.bodies[1].x ?? 0, off = s.run ? s.run.off : s.off, y = BENCH + 0.0145;
    this.van.position.set(xs * K, y, this.ROAD); this.person.position.set(xl * K, y, this.ROAD + off * K); this.van.visible = Math.abs(xs * K) < 1.72;
    this.lcd.show(f?.sound ? `${Math.round(f.sound.hz)} Hz` : '- - -', `siren: ${s.run?.fs ?? s.fs} Hz`);
    const key = `${this.motion?.id}|${this.t.toFixed(3)}|${off}`; if (key !== this.drawn) { this.drawn = key; const g = this.g, px = 2048 / 336, X = (m: number) => 1024 + m * px, Yr = (this.ROAD + 0.39 + 0.34) * 100 * px * (432 / (68 * px)); g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#a9b98c'; g.fillRect(0, 0, 2048, 432); g.fillStyle = '#565b5f'; g.fillRect(0, Yr - 26, 2048, 52); g.fillStyle = '#f1f1ec'; for (let x = 0; x < 2048; x += 60) g.fillRect(x, Yr - 1.5, 32, 3); g.fillStyle = '#d6cbb0'; g.fillRect(0, Yr + off * 6.35 - 7, 2048, 14);
      g.lineWidth = 3; (f?.rings ?? []).forEach((r, i) => { if (r.r <= 0) return; g.strokeStyle = `rgba(16,64,128,${Math.max(0.12, 0.85 - i * 0.055)})`; g.beginPath(); g.ellipse(X(r.x), Yr, r.r * px, r.r * 6.35, 0, 0, Math.PI * 2); g.stroke(); }); this.tex.needsUpdate = true; }
    this.vectors('source', this.van.position.clone().add(new THREE.Vector3(0, 0.05, 0)), 0.16); this.vectors('listener', this.person.position.clone().add(new THREE.Vector3(0, 0.05, 0)), 0.16);
  }
}
