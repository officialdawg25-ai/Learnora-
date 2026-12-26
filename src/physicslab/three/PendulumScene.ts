// The PhysicsLab room: a physics teaching laboratory with its own look (sage walls, timber bench,
// chalkboard), a retort stand with a split-cork clamp, a string and brass bob, a metre rule, a
// protractor at the pivot, calipers and a stopwatch. It only draws what the engine's state says:
// the length, the release angle, and whether the bob is swinging. The swing is animated with the
// engine's own period; the readings shown in the panel come from the engine, never from this view.
//
// Phone care, as in ChemLab: the view draws only while something moves (a swing, a look-around) and
// for a moment after; resolution is capped on touch and low-memory devices and drops if frames are
// slow; losing the GPU context reports back so the action panel carries on alone.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BOB_DIAMETER_M, DAMPING_TAU_S, period, type PState } from '../engine/pendulum';

const BENCH = 0.9;
const PIVOT = new THREE.Vector3(0, BENCH + 1.4, -0.35);

export class PendulumScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private arm = new THREE.Group();        // rotates about the pivot
  private string: THREE.Mesh; private bob: THREE.Mesh;
  private watchTex: THREE.CanvasTexture; private watchCtx: CanvasRenderingContext2D;
  private state: PState | null = null;
  private swingStart = 0; private raf = 0; private activeUntil = 0; private disposed = false;
  private yaw = 0; private pitch = -0.12; private look = { id: -1, x: 0, y: 0 };
  private dprCap: number; private slow = 0; private frames = 0;
  readonly reducedMotion: boolean;

  constructor(private host: HTMLElement, private onContextLost: () => void) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const lowMem = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 3;
    this.dprCap = lowMem ? 1 : coarse ? 1.5 : 2;
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowMem, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost(); });
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 30);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    this.scene.environmentIntensity = 0.5;
    this.scene.background = new THREE.Color(0xdfe6da);
    this.buildRoom();
    const s = this.buildApparatus(); this.string = s.string; this.bob = s.bob; this.watchTex = s.watchTex; this.watchCtx = s.watchCtx;
    this.bindInput(); this.resize();
    new ResizeObserver(() => this.resize()).observe(host);
    this.wake(); this.raf = requestAnimationFrame(this.loop);
  }

  private mat(color: number, roughness = 0.8, metalness = 0) { return new THREE.MeshStandardMaterial({ color, roughness, metalness }); }

  private buildRoom() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffffff, 0x7d725f, 0.8));
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.1); sun.position.set(-2, 4, 3); s.add(sun);
    const wall = this.mat(0xc9d5c1, 0.95);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.6), wall); back.position.set(0, 1.8, -1.4); s.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.6), wall); left.position.set(-3.2, 1.8, 1); left.rotation.y = Math.PI / 2; s.add(left);
    const right = left.clone(); right.position.x = 3.2; right.rotation.y = -Math.PI / 2; s.add(right);
    // Timber strip floor.
    const fc = document.createElement('canvas'); fc.width = 256; fc.height = 256; const fg = fc.getContext('2d')!;
    for (let i = 0; i < 8; i++) { fg.fillStyle = i % 2 ? '#8a6a4a' : '#94744f'; fg.fillRect(0, i * 32, 256, 32); fg.fillStyle = 'rgba(40,25,10,.25)'; fg.fillRect(0, i * 32, 256, 2); fg.fillRect((i * 97) % 256, i * 32, 2, 32); }
    const ft = new THREE.CanvasTexture(fc); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(5, 4); ft.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshStandardMaterial({ map: ft, roughness: 0.75 })); floor.rotation.x = -Math.PI / 2; floor.position.z = 0.8; s.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), this.mat(0xf2f2ee)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.4, 0.8); s.add(ceil);
    // Bench: timber top on a dark frame.
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 1.0), this.mat(0x7a5232, 0.55)); top.position.set(0, BENCH - 0.025, -0.4); s.add(top);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.5, BENCH - 0.05, 0.9), this.mat(0x34393d, 0.7)); frame.position.set(0, (BENCH - 0.05) / 2, -0.4); s.add(frame);
    // Chalkboard with the relation being tested (a fact of the model, not a result).
    const cc = document.createElement('canvas'); cc.width = 1024; cc.height = 400; const cg = cc.getContext('2d')!;
    cg.fillStyle = '#23352b'; cg.fillRect(0, 0, 1024, 400); cg.strokeStyle = '#8c6b45'; cg.lineWidth = 18; cg.strokeRect(0, 0, 1024, 400);
    cg.fillStyle = 'rgba(240,240,230,.92)'; cg.font = '64px Georgia, serif'; cg.fillText('T = 2π √(L / g)', 70, 150);
    cg.font = '44px Georgia, serif'; cg.fillText('T² = (4π² / g) · L', 70, 250); cg.fillText('g = 4π² ÷ gradient', 70, 330);
    const ct = new THREE.CanvasTexture(cc); ct.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.86), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.9 })); board.position.set(-1.35, 2.05, -1.39); s.add(board);
    // Window on the right wall.
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), new THREE.MeshBasicMaterial({ color: 0xeef5fb })); win.position.set(3.19, 1.9, -0.2); win.rotation.y = -Math.PI / 2; s.add(win);
    // Shelf of physics kit on the back wall (trolleys, masses, a ray box): simple, labelled-free shapes.
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 0.3), this.mat(0x7a5232, 0.6)); shelf.position.set(1.5, 1.75, -1.25); s.add(shelf);
    const kit = [[0x2f5d8a, 0.3, 0.12, 0.18], [0x9a3b2e, 0.18, 0.16, 0.16], [0x4a4f55, 0.4, 0.1, 0.2], [0xc8a23c, 0.12, 0.14, 0.12]];
    let x = 0.85; for (const [c, w, h, d] of kit) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(c, 0.5)); b.position.set(x + w / 2, 1.765 + h / 2, -1.25); s.add(b); x += w + 0.08; }
  }

  private buildApparatus() {
    const s = this.scene; const steel = new THREE.MeshStandardMaterial({ color: 0xb4bac0, metalness: 0.9, roughness: 0.3 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.2), this.mat(0x2d3a4a, 0.5, 0.3)); base.position.set(-0.28, BENCH + 0.0125, PIVOT.z); s.add(base);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.5, 12), steel); rod.position.set(-0.34, BENCH + 0.75, PIVOT.z); s.add(rod);
    const boss = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), this.mat(0x30343a, 0.4, 0.6)); boss.position.set(-0.34, PIVOT.y, PIVOT.z); s.add(boss);
    const clampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 10), steel); clampArm.rotation.z = Math.PI / 2; clampArm.position.set(-0.17, PIVOT.y, PIVOT.z); s.add(clampArm);
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.009, 0.03, 12), this.mat(0xb08a5a, 0.9)); cork.position.copy(PIVOT).add(new THREE.Vector3(0, 0.005, 0)); s.add(cork);
    // Protractor at the pivot (printed half-disc facing the viewer).
    const pc = document.createElement('canvas'); pc.width = 512; pc.height = 256; const pg = pc.getContext('2d')!;
    pg.fillStyle = 'rgba(250,250,245,.85)'; pg.beginPath(); pg.arc(256, 0, 250, 0, Math.PI); pg.fill(); pg.strokeStyle = '#1d2430'; pg.fillStyle = '#1d2430'; pg.font = 'bold 18px Arial';
    for (let d = -90; d <= 90; d += 5) { const a = (d * Math.PI) / 180; const r0 = d % 10 === 0 ? 205 : 222; pg.lineWidth = d % 10 === 0 ? 3 : 1.5; pg.beginPath(); pg.moveTo(256 + Math.sin(a) * r0, Math.cos(a) * r0); pg.lineTo(256 + Math.sin(a) * 248, Math.cos(a) * 248); pg.stroke(); if (d % 30 === 0) pg.fillText(String(Math.abs(d)), 248 + Math.sin(a) * 180, Math.cos(a) * 180 + 6); }
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    const prot = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false })); prot.position.set(PIVOT.x, PIVOT.y - 0.05, PIVOT.z + 0.012); s.add(prot);
    // Metre rule clamped vertically beside the string.
    const rc = document.createElement('canvas'); rc.width = 64; rc.height = 2048; const rg = rc.getContext('2d')!;
    rg.fillStyle = '#f1e3b8'; rg.fillRect(0, 0, 64, 2048); rg.fillStyle = '#1d2430'; rg.font = 'bold 22px Arial';
    for (let mm = 0; mm <= 1000; mm += 10) { const y = (mm / 1000) * 2040 + 4; const big = mm % 100 === 0; rg.fillRect(0, y - 1, big ? 34 : mm % 50 === 0 ? 24 : 14, 2); if (big) rg.fillText(String(mm / 10), 36, y + 8); }
    const rt = new THREE.CanvasTexture(rc); rt.colorSpace = THREE.SRGBColorSpace;
    const rule = new THREE.Mesh(new THREE.BoxGeometry(0.028, 1.0, 0.004), [this.mat(0xe4d3a2), this.mat(0xe4d3a2), this.mat(0xe4d3a2), this.mat(0xe4d3a2), new THREE.MeshStandardMaterial({ map: rt, roughness: 0.7 }), this.mat(0xe4d3a2)]);
    rule.position.set(PIVOT.x + 0.07, PIVOT.y - 0.5, PIVOT.z - 0.01); s.add(rule);
    // String and bob on an arm that rotates about the pivot.
    this.arm.position.copy(PIVOT); s.add(this.arm);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 1, 6), this.mat(0xf4f1e8, 0.9)); this.arm.add(string);
    const bob = new THREE.Mesh(new THREE.SphereGeometry(BOB_DIAMETER_M / 2, 24, 16), new THREE.MeshStandardMaterial({ color: 0xc9a14a, metalness: 0.85, roughness: 0.28 })); this.arm.add(bob);
    // Calipers and stopwatch on the bench.
    const cal = new THREE.Group(); const calBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.004, 0.016), steel); cal.add(calBar);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.004, 0.04), steel); jaw.position.set(-0.075, 0, 0.02); cal.add(jaw); const jaw2 = jaw.clone(); jaw2.position.x = -0.045; cal.add(jaw2);
    cal.position.set(0.3, BENCH + 0.004, -0.15); cal.rotation.y = 0.3; s.add(cal);
    const watch = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.014, 24), this.mat(0x1f2328, 0.4)); body.rotation.x = Math.PI / 2; watch.add(body);
    const wc = document.createElement('canvas'); wc.width = 256; wc.height = 96; const wctx = wc.getContext('2d')!;
    const wt = new THREE.CanvasTexture(wc); wt.colorSpace = THREE.SRGBColorSpace;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.019), new THREE.MeshBasicMaterial({ map: wt })); face.position.z = 0.0075; watch.add(face);
    watch.position.set(0.45, BENCH + 0.04, -0.2); watch.rotation.x = -0.5; s.add(watch);
    return { string, bob, watchTex: wt, watchCtx: wctx };
  }

  setState(s: PState) {
    const wasSwinging = this.state?.swinging ?? false;
    this.state = s;
    if (s.swinging && !wasSwinging) this.swingStart = performance.now();
    const L = s.stringM + BOB_DIAMETER_M / 2;
    this.string.scale.y = s.stringM; this.string.position.y = -s.stringM / 2; this.bob.position.y = -L;
    const last = [...s.measurements].reverse().find((m) => m.instrument === 'stopwatch');
    const g = this.watchCtx; g.fillStyle = '#c9d3b8'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#1b1f1a'; g.font = 'bold 64px "Courier New", monospace'; g.textAlign = 'center'; g.fillText(last ? last.displayedValue.toFixed(2) : '0.00', 128, 70);
    this.watchTex.needsUpdate = true; this.wake();
  }

  private bindInput() {
    const el = this.renderer.domElement;
    let down = false;
    el.addEventListener('mousedown', () => { down = true; });
    window.addEventListener('mouseup', () => { down = false; });
    el.addEventListener('mousemove', (e) => { if (down) { this.turn(e.movementX, e.movementY); } });
    el.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; e.preventDefault(); }, { passive: false });
    el.addEventListener('touchmove', (e) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === this.look.id) { this.turn((t.clientX - this.look.x) * 1.5, (t.clientY - this.look.y) * 1.5); this.look.x = t.clientX; this.look.y = t.clientY; } e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', () => { this.look.id = -1; });
  }
  private turn(dx: number, dy: number) { this.yaw = Math.max(-0.7, Math.min(0.7, this.yaw - dx * 0.003)); this.pitch = Math.max(-0.6, Math.min(0.3, this.pitch - dy * 0.003)); this.wake(); }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // Frame the whole pendulum: stand further back on a narrow (portrait) screen.
    this.camera.fov = w / h < 0.8 ? 62 : 48; this.camera.updateProjectionMatrix(); this.wake();
  }
  private wake(ms = 400) { this.activeUntil = Math.max(this.activeUntil, performance.now() + ms); }

  /** Angle of the string now (radians), from the engine's period and amplitude; visual only. */
  private angleNow(): number {
    const s = this.state; if (!s || s.angleDeg <= 0) return 0;
    const amp = (s.angleDeg * Math.PI) / 180;
    if (!s.swinging) return amp;
    if (this.reducedMotion) return 0;
    const t = (performance.now() - this.swingStart) / 1000;
    const T = period(s.stringM + BOB_DIAMETER_M / 2, s.angleDeg);
    return amp * Math.exp(-t / DAMPING_TAU_S) * Math.cos((2 * Math.PI * t) / T);
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    const moving = !!this.state?.swinging && !this.reducedMotion;
    if (moving || now < this.activeUntil) {
      const t0 = performance.now();
      this.arm.rotation.z = this.angleNow();
      const dist = this.camera.aspect < 0.8 ? 2.6 : 2.2;
      const target = new THREE.Vector3(PIVOT.x + 0.05, PIVOT.y - 0.72, PIVOT.z);
      this.camera.position.set(target.x + Math.sin(this.yaw) * dist, target.y + 0.05 - Math.sin(this.pitch) * dist * 0.6, target.z + Math.cos(this.yaw) * dist);
      this.camera.lookAt(target);
      this.renderer.render(this.scene, this.camera);
      // Adaptive resolution: if frames are slow, lower the pixel ratio once.
      if (++this.frames > 20 && performance.now() - t0 > 30 && ++this.slow > 10 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(1); this.slow = 0; }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf);
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose(); });
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
