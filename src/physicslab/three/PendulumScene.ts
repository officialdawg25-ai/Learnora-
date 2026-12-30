// PL-01 apparatus in the shared PhysicsLab room: a retort stand with a split-cork clamp, a string and
// brass bob, a metre rule, a protractor at the pivot, calipers and a stopwatch. It draws only what the
// engine's state says (the length, the release angle, whether the bob is swinging); the swing is
// animated with the engine's own period.

import * as THREE from 'three';
import { ANGLE_RANGE, BOB_DIAMETER_M, DAMPING_TAU_S, period, type PState } from '../engine/pendulum';
import { mesh } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { metal } from '../../science/stage/objects/parts';
import { caliper, stopwatch } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';

const PIVOT = new THREE.Vector3(0, BENCH + 1.4, -0.35);

export class PendulumScene extends PhysicsRoomScene {
  private arm = new THREE.Group();        // rotates about the pivot
  private string: THREE.Mesh; private bob: THREE.Mesh; private eye: THREE.Object3D; private pulled: number | null = null;
  private watch = stopwatch();
  private state: PState | null = null;
  private swingStart = 0;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['T = 2π √(L / g)', 'T² = (4π² / g) · L', 'g = 4π² ÷ gradient'], true);
    const s = this.scene;
    const a1 = this.count;
    this.retortStand(PIVOT.x, PIVOT.y, PIVOT.z);
    for (const k of [0, 1]) { const half = mesh(new THREE.CylinderGeometry(0.0095, 0.0075, 0.026, 28, 1, false, k * Math.PI + 0.08, Math.PI - 0.16), this.lib.get('cork'), [PIVOT.x, PIVOT.y + 0.013, PIVOT.z]); s.add(half); } // the string is gripped between two halves, so the pivot is a point
    this.apparatus({ id: 'stand', name: 'Retort stand and clamp', category: 'Support', purpose: 'Holds the top of the string still, so the pendulum swings from one fixed point.', summary: () => 'A clamp with split cork holds the string at the pivot.', parts: this.since(a1) });
    // Protractor at the pivot (printed half-disc facing the viewer).
    const a2 = this.count;
    const p = this.canvas(1024, 512); p.tex.anisotropy = 8; const pg = p.g; pg.scale(2, 2);
    pg.fillStyle = 'rgba(236,246,250,.62)'; pg.beginPath(); pg.arc(256, 0, 250, 0, Math.PI); pg.fill(); pg.strokeStyle = '#1d2430'; pg.fillStyle = '#1d2430'; pg.font = 'bold 18px Arial';
    for (let d = -90; d <= 90; d += 5) { const a = (d * Math.PI) / 180; const r0 = d % 10 === 0 ? 205 : 222; pg.lineWidth = d % 10 === 0 ? 3 : 1.5; pg.beginPath(); pg.moveTo(256 + Math.sin(a) * r0, Math.cos(a) * r0); pg.lineTo(256 + Math.sin(a) * 248, Math.cos(a) * 248); pg.stroke(); if (d % 30 === 0) pg.fillText(String(Math.abs(d)), 248 + Math.sin(a) * 180, Math.cos(a) * 180 + 6); }
    const prot = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ map: p.tex, transparent: true, depthWrite: false })); prot.position.set(PIVOT.x, PIVOT.y - 0.05, PIVOT.z + 0.012); s.add(prot);
    this.apparatus({ id: 'protractor', name: 'Protractor', category: 'Measuring', purpose: 'Shows the release angle of the string.', summary: () => 'Mounted behind the pivot.', parts: this.since(a2) });
    const a3 = this.count;
    this.metreRule(PIVOT.x + 0.07, PIVOT.y, PIVOT.z - 0.01);
    this.apparatus({ id: 'rule', name: 'Metre rule', category: 'Measuring', purpose: 'Used to measure the length of the pendulum from the pivot.', summary: () => 'Hangs beside the string. Read it at eye level.', parts: this.since(a3) });
    // String and bob on an arm that rotates about the pivot.
    const a4 = this.count;
    this.arm.position.copy(PIVOT); s.add(this.arm);
    this.string = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 8), this.mat(0x27324a, 0.85)); this.arm.add(this.string);
    this.bob = new THREE.Mesh(new THREE.SphereGeometry(BOB_DIAMETER_M / 2, 48, 32), dress(new THREE.MeshStandardMaterial({ color: 0xc79a3c, metalness: 1, roughness: 0.24 }), { grain: { size: 0.0009, bump: 0.00001, rough: 0.1, tone: 0.03 } })); this.eye = mesh(new THREE.TorusGeometry(0.0022, 0.0007, 8, 18), metal()); this.arm.add(this.eye); this.arm.add(this.bob);
    this.apparatus({ id: 'pendulum', name: 'String and bob', category: 'Apparatus', purpose: 'The pendulum itself: its period depends on its length.', summary: () => this.state?.swinging ? 'Swinging.' : (this.state?.angleDeg ?? 0) > 0 ? 'Held aside.' : 'At rest.', actions: () => this.state?.swinging ? [{ id: 'time10', label: 'Time 10 swings', primary: true }, { id: 'stop', label: 'Stop it' }] : [...((this.state?.angleDeg ?? 0) > 0 ? [{ id: 'release', label: 'Release the bob', primary: true }] : []), { id: 'pull', label: 'Pull it aside…' }, { id: 'length', label: 'Set the length…' }], gesture: 'Drag the bob to one side, then release it', parts: this.since(a4) });
    this.controls.add({ id: 'pull', kind: 'slide', label: 'Angle', size: 0.022, min: ANGLE_RANGE.min, max: ANGLE_RANGE.max, step: 1, format: (v) => `${v}°`, ready: () => !this.state?.swinging, at: () => this.bob.getWorldPosition(new THREE.Vector3()), value: () => this.state?.angleDeg ?? 0,
      along: (ray) => { const q = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -PIVOT.z), new THREE.Vector3()); return q ? Math.abs((Math.atan2(q.x - PIVOT.x, PIVOT.y - q.y) * 180) / Math.PI) : null; },
      show: (v) => { this.pulled = v; this.arm.rotation.z = (v * Math.PI) / 180; }, commit: (v) => this.ui?.act('pull', v) });
    // Calipers and stopwatch on the bench.
    const a5 = this.count;
    const cal = caliper(); cal.position.set(0.3, BENCH + 0.004, -0.15); cal.rotation.y = 0.3; s.add(cal);
    this.apparatus({ id: 'calipers', name: 'Calipers', category: 'Measuring', purpose: 'Used to measure the diameter of the bob.', summary: () => 'Lying on the bench.', actions: () => this.state?.swinging ? [] : [{ id: 'calipers', label: 'Measure the bob', primary: true }], parts: this.since(a5) });
    const a6 = this.count;
    this.watch.group.position.set(0.45, BENCH + 0.012, -0.17); this.watch.group.rotation.x = -1.2; s.add(this.watch.group);
    this.apparatus({ id: 'stopwatch', name: 'Stopwatch', category: 'Timing', purpose: 'Times a set number of swings.', summary: () => 'Shows the last timing taken.', actions: () => this.state?.swinging ? [{ id: 'time10', label: 'Time 10 swings', primary: true }] : [], parts: this.since(a6) });
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(PIVOT.x + 0.05, PIVOT.y - 0.72, PIVOT.z), dist: portrait ? 2.6 : 2.2, fov: portrait ? 62 : 48 }; }

  setState(s: PState) {
    const wasSwinging = this.state?.swinging ?? false;
    this.state = s; this.pulled = null;
    if (s.swinging && !wasSwinging) this.swingStart = performance.now();
    const L = s.stringM + BOB_DIAMETER_M / 2;
    this.string.scale.y = s.stringM; this.string.position.y = -s.stringM / 2; this.bob.position.y = -L; this.eye.position.y = -s.stringM;
    const last = [...s.measurements].reverse().find((m) => m.instrument === 'stopwatch');
    this.watch.lcd.show(last ? last.displayedValue.toFixed(2) : '0.00', 's'); this.arm.rotation.z = this.angleNow(); this.refreshSelection(); this.wake();
  }

  /** Angle of the string now (radians), from the engine's period and amplitude; visual only. */
  private angleNow(): number {
    if (this.pulled !== null && this.controls.held) return (this.pulled * Math.PI) / 180;
    const s = this.state; if (!s || s.angleDeg <= 0) return 0;
    const amp = (s.angleDeg * Math.PI) / 180;
    if (!s.swinging) return amp;
    if (this.reducedMotion) return 0;
    const t = (performance.now() - this.swingStart) / 1000;
    return amp * Math.exp(-t / DAMPING_TAU_S) * Math.cos((2 * Math.PI * t) / period(s.stringM + BOB_DIAMETER_M / 2, s.angleDeg));
  }

  protected animate() { this.arm.rotation.z = this.angleNow(); return !!this.state?.swinging && !this.reducedMotion; }
}
