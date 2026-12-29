// PL-01 apparatus in the shared PhysicsLab room: a retort stand with a split-cork clamp, a string and
// brass bob, a metre rule, a protractor at the pivot, calipers and a stopwatch. It draws only what the
// engine's state says (the length, the release angle, whether the bob is swinging); the swing is
// animated with the engine's own period.

import * as THREE from 'three';
import { BOB_DIAMETER_M, DAMPING_TAU_S, period, type PState } from '../engine/pendulum';
import { BENCH, PhysicsRoomScene } from './room';

const PIVOT = new THREE.Vector3(0, BENCH + 1.4, -0.35);

export class PendulumScene extends PhysicsRoomScene {
  private arm = new THREE.Group();        // rotates about the pivot
  private string: THREE.Mesh; private bob: THREE.Mesh;
  private watch: { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };
  private state: PState | null = null;
  private swingStart = 0;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['T = 2π √(L / g)', 'T² = (4π² / g) · L', 'g = 4π² ÷ gradient']);
    const s = this.scene; const steel = this.steel();
    const a1 = this.count;
    this.retortStand(PIVOT.x, PIVOT.y, PIVOT.z);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.03, 12), this.mat(0xb08a5a, 0.9)); cork.position.copy(PIVOT).add(new THREE.Vector3(0, 0.005, 0)); s.add(cork);
    this.apparatus({ id: 'stand', name: 'Retort stand and clamp', category: 'Support', purpose: 'Holds the top of the string still, so the pendulum swings from one fixed point.', summary: () => 'A clamp with split cork holds the string at the pivot.', parts: this.since(a1) });
    // Protractor at the pivot (printed half-disc facing the viewer).
    const a2 = this.count;
    const p = this.canvas(512, 256); const pg = p.g;
    pg.fillStyle = 'rgba(250,250,245,.85)'; pg.beginPath(); pg.arc(256, 0, 250, 0, Math.PI); pg.fill(); pg.strokeStyle = '#1d2430'; pg.fillStyle = '#1d2430'; pg.font = 'bold 18px Arial';
    for (let d = -90; d <= 90; d += 5) { const a = (d * Math.PI) / 180; const r0 = d % 10 === 0 ? 205 : 222; pg.lineWidth = d % 10 === 0 ? 3 : 1.5; pg.beginPath(); pg.moveTo(256 + Math.sin(a) * r0, Math.cos(a) * r0); pg.lineTo(256 + Math.sin(a) * 248, Math.cos(a) * 248); pg.stroke(); if (d % 30 === 0) pg.fillText(String(Math.abs(d)), 248 + Math.sin(a) * 180, Math.cos(a) * 180 + 6); }
    const prot = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ map: p.tex, transparent: true, depthWrite: false })); prot.position.set(PIVOT.x, PIVOT.y - 0.05, PIVOT.z + 0.012); s.add(prot);
    this.apparatus({ id: 'protractor', name: 'Protractor', category: 'Measuring', purpose: 'Shows the release angle of the string.', summary: () => 'Mounted behind the pivot.', parts: this.since(a2) });
    const a3 = this.count;
    this.metreRule(PIVOT.x + 0.07, PIVOT.y, PIVOT.z - 0.01);
    this.apparatus({ id: 'rule', name: 'Metre rule', category: 'Measuring', purpose: 'Used to measure the length of the pendulum from the pivot.', summary: () => 'Hangs beside the string. Read it at eye level.', parts: this.since(a3) });
    // String and bob on an arm that rotates about the pivot.
    const a4 = this.count;
    this.arm.position.copy(PIVOT); s.add(this.arm);
    this.string = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 6), this.mat(0xf4f1e8, 0.9)); this.arm.add(this.string);
    this.bob = new THREE.Mesh(new THREE.SphereGeometry(BOB_DIAMETER_M / 2, 24, 16), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.85, roughness: 0.28 })); this.arm.add(this.bob);
    this.apparatus({ id: 'pendulum', name: 'String and bob', category: 'Apparatus', purpose: 'The pendulum itself: its period depends on its length.', summary: () => this.state?.swinging ? 'Swinging.' : 'At rest.', parts: this.since(a4) });
    // Calipers and stopwatch on the bench.
    const a5 = this.count;
    const cal = new THREE.Group(); cal.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.016), steel));
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.04), steel); jaw.position.set(-0.075, 0, 0.02); cal.add(jaw); const jaw2 = jaw.clone(); jaw2.position.x = -0.045; cal.add(jaw2);
    cal.position.set(0.3, BENCH + 0.004, -0.15); cal.rotation.y = 0.3; s.add(cal);
    this.apparatus({ id: 'calipers', name: 'Calipers', category: 'Measuring', purpose: 'Used to measure the diameter of the bob.', summary: () => 'Lying on the bench.', parts: this.since(a5) });
    const a6 = this.count;
    const watch = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.014, 24), this.mat(0x1f2328, 0.4)); body.rotation.x = Math.PI / 2; watch.add(body);
    this.watch = this.canvas(256, 96);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.019), new THREE.MeshBasicMaterial({ map: this.watch.tex })); face.position.z = 0.0075; watch.add(face);
    watch.position.set(0.45, BENCH + 0.04, -0.2); watch.rotation.x = -0.5; s.add(watch);
    this.apparatus({ id: 'stopwatch', name: 'Stopwatch', category: 'Timing', purpose: 'Times a set number of swings.', summary: () => 'Shows the last timing taken.', parts: this.since(a6) });
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(PIVOT.x + 0.05, PIVOT.y - 0.72, PIVOT.z), dist: portrait ? 2.6 : 2.2, fov: portrait ? 62 : 48 }; }

  setState(s: PState) {
    const wasSwinging = this.state?.swinging ?? false;
    this.state = s;
    if (s.swinging && !wasSwinging) this.swingStart = performance.now();
    const L = s.stringM + BOB_DIAMETER_M / 2;
    this.string.scale.y = s.stringM; this.string.position.y = -s.stringM / 2; this.bob.position.y = -L;
    const last = [...s.measurements].reverse().find((m) => m.instrument === 'stopwatch');
    const g = this.watch.g; g.fillStyle = '#c9d3b8'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#1b1f1a'; g.font = 'bold 64px "Courier New", monospace'; g.textAlign = 'center'; g.fillText(last ? last.displayedValue.toFixed(2) : '0.00', 128, 70);
    this.watch.tex.needsUpdate = true; this.arm.rotation.z = this.angleNow(); this.refreshSelection(); this.wake();
  }

  /** Angle of the string now (radians), from the engine's period and amplitude; visual only. */
  private angleNow(): number {
    const s = this.state; if (!s || s.angleDeg <= 0) return 0;
    const amp = (s.angleDeg * Math.PI) / 180;
    if (!s.swinging) return amp;
    if (this.reducedMotion) return 0;
    const t = (performance.now() - this.swingStart) / 1000;
    return amp * Math.exp(-t / DAMPING_TAU_S) * Math.cos((2 * Math.PI * t) / period(s.stringM + BOB_DIAMETER_M / 2, s.angleDeg));
  }

  protected animate() { this.arm.rotation.z = this.angleNow(); return !!this.state?.swinging && !this.reducedMotion; }
}
