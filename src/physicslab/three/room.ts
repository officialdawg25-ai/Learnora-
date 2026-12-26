// The shared PhysicsLab room: a physics teaching laboratory with its own look (sage walls, timber floor
// and bench, chalkboard, physics kit on a shelf), the renderer set-up, look-around input and the
// on-demand render loop. Each experiment's scene extends it with its apparatus. A scene only draws what
// its engine's state says; readings shown in the panel always come from the engine.
//
// Phone care, as in ChemLab: the view draws only while something moves (a swing, a bounce, a
// look-around) and for a moment after; resolution is capped on touch and low-memory devices and drops if
// frames are slow; losing the GPU context reports back so the action panel carries on alone.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const BENCH = 0.9;

export abstract class PhysicsRoomScene {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera: THREE.PerspectiveCamera;
  readonly reducedMotion: boolean;
  private raf = 0; private activeUntil = 0; private disposed = false;
  private yaw = 0; private pitch = -0.12; private look = { id: -1, x: 0, y: 0 };
  private frames = 0; private slow = 0; private ro: ResizeObserver | null = null;
  private onUp = () => { this.down = false; }; private down = false;

  constructor(protected host: HTMLElement, private onContextLost: () => void, chalk: [string, ...string[]]) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const lowMem = ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 3;
    this.renderer = new THREE.WebGLRenderer({ antialias: !lowMem, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowMem ? 1 : coarse ? 1.5 : 2));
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
    this.buildRoom(chalk);
  }

  /** Call at the end of the subclass constructor, once its apparatus exists. */
  protected start() {
    this.bindInput(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
    this.wake(); this.raf = requestAnimationFrame(this.loop);
  }

  /** Where the camera looks and how far back it stands (a portrait phone stands further back). */
  protected abstract view(portrait: boolean): { target: THREE.Vector3; dist: number; fov: number; lift?: number };
  /** Per-frame animation; return true while something is moving (keeps the loop drawing). */
  protected animate(_now: number): boolean { return false; }

  protected mat(color: number, roughness = 0.8, metalness = 0) { return new THREE.MeshStandardMaterial({ color, roughness, metalness }); }
  protected steel() { return new THREE.MeshStandardMaterial({ color: 0xb4bac0, metalness: 0.9, roughness: 0.3 }); }
  protected canvas(w: number, h: number): { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D } {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return { tex, g: c.getContext('2d')! };
  }

  /** A retort stand: base, rod, boss and a horizontal clamp arm ending at (x, y, z). */
  protected retortStand(x: number, y: number, z: number, rodX = x - 0.34) {
    const steel = this.steel();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.2), this.mat(0x2d3a4a, 0.5, 0.3)); base.position.set(rodX + 0.06, BENCH + 0.0125, z); this.scene.add(base);
    const h = y - BENCH + 0.1;
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, h, 12), steel); rod.position.set(rodX, BENCH + h / 2, z); this.scene.add(rod);
    const boss = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), this.mat(0x30343a, 0.4, 0.6)); boss.position.set(rodX, y, z); this.scene.add(boss);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, x - rodX, 10), steel); arm.rotation.z = Math.PI / 2; arm.position.set((x + rodX) / 2, y, z); this.scene.add(arm);
  }

  /** A metre rule: `length` m long, its zero mark at the top, at (x, yTop, z). */
  protected metreRule(x: number, yTop: number, z: number, length = 1.0) {
    const { tex, g } = this.canvas(64, 2048);
    g.fillStyle = '#f1e3b8'; g.fillRect(0, 0, 64, 2048); g.fillStyle = '#1d2430'; g.font = 'bold 22px Arial';
    const mmMax = length * 1000;
    for (let mm = 0; mm <= mmMax; mm += 10) { const y = (mm / mmMax) * 2040 + 4; const big = mm % 100 === 0; g.fillRect(0, y - 1, big ? 34 : mm % 50 === 0 ? 24 : 14, 2); if (big) g.fillText(String(mm / 10), 36, y + 8); }
    const face = this.mat(0xe4d3a2);
    const rule = new THREE.Mesh(new THREE.BoxGeometry(0.028, length, 0.004), [face, face, face, face, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), face]);
    rule.position.set(x, yTop - length / 2, z); this.scene.add(rule); return rule;
  }

  private buildRoom(chalk: string[]) {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffffff, 0x7d725f, 0.8));
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.1); sun.position.set(-2, 4, 3); s.add(sun);
    const wall = this.mat(0xc9d5c1, 0.95);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.6), wall); back.position.set(0, 1.8, -1.4); s.add(back);
    const left = new THREE.Mesh(new THREE.PlaneGeometry(5, 3.6), wall); left.position.set(-3.2, 1.8, 1); left.rotation.y = Math.PI / 2; s.add(left);
    const right = left.clone(); right.position.x = 3.2; right.rotation.y = -Math.PI / 2; s.add(right);
    // Timber strip floor.
    const f = this.canvas(256, 256);
    for (let i = 0; i < 8; i++) { f.g.fillStyle = i % 2 ? '#8a6a4a' : '#94744f'; f.g.fillRect(0, i * 32, 256, 32); f.g.fillStyle = 'rgba(40,25,10,.25)'; f.g.fillRect(0, i * 32, 256, 2); f.g.fillRect((i * 97) % 256, i * 32, 2, 32); }
    f.tex.wrapS = f.tex.wrapT = THREE.RepeatWrapping; f.tex.repeat.set(5, 4);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), new THREE.MeshStandardMaterial({ map: f.tex, roughness: 0.75 })); floor.rotation.x = -Math.PI / 2; floor.position.z = 0.8; s.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), this.mat(0xf2f2ee)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 3.4, 0.8); s.add(ceil);
    // Bench: timber top on a dark frame.
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 1.0), this.mat(0x7a5232, 0.55)); top.position.set(0, BENCH - 0.025, -0.4); s.add(top);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.5, BENCH - 0.05, 0.9), this.mat(0x34393d, 0.7)); frame.position.set(0, (BENCH - 0.05) / 2, -0.4); s.add(frame);
    // Chalkboard with the relation being tested (a fact of the model, not a result).
    const c = this.canvas(1024, 400);
    c.g.fillStyle = '#23352b'; c.g.fillRect(0, 0, 1024, 400); c.g.strokeStyle = '#8c6b45'; c.g.lineWidth = 18; c.g.strokeRect(0, 0, 1024, 400);
    c.g.fillStyle = 'rgba(240,240,230,.92)'; c.g.font = '64px Georgia, serif'; c.g.fillText(chalk[0], 70, 150);
    c.g.font = '44px Georgia, serif'; chalk.slice(1).forEach((line, i) => c.g.fillText(line, 70, 250 + i * 80));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.86), new THREE.MeshStandardMaterial({ map: c.tex, roughness: 0.9 })); board.position.set(-1.35, 2.05, -1.39); s.add(board);
    // Window on the right wall.
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), new THREE.MeshBasicMaterial({ color: 0xeef5fb })); win.position.set(3.19, 1.9, -0.2); win.rotation.y = -Math.PI / 2; s.add(win);
    // Shelf of physics kit on the back wall: simple, label-free shapes.
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.03, 0.3), this.mat(0x7a5232, 0.6)); shelf.position.set(1.5, 1.75, -1.25); s.add(shelf);
    const kit = [[0x2f5d8a, 0.3, 0.12, 0.18], [0x9a3b2e, 0.18, 0.16, 0.16], [0x4a4f55, 0.4, 0.1, 0.2], [0xc8a23c, 0.12, 0.14, 0.12]];
    let x = 0.85; for (const [col, w, h, d] of kit) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.mat(col, 0.5)); b.position.set(x + w / 2, 1.765 + h / 2, -1.25); s.add(b); x += w + 0.08; }
  }

  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', () => { this.down = true; });
    window.addEventListener('mouseup', this.onUp);
    el.addEventListener('mousemove', (e) => { if (this.down) this.turn(e.movementX, e.movementY); });
    el.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; e.preventDefault(); }, { passive: false });
    el.addEventListener('touchmove', (e) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === this.look.id) { this.turn((t.clientX - this.look.x) * 1.5, (t.clientY - this.look.y) * 1.5); this.look.x = t.clientX; this.look.y = t.clientY; } e.preventDefault(); }, { passive: false });
    el.addEventListener('touchend', () => { this.look.id = -1; });
  }
  private turn(dx: number, dy: number) { this.yaw = Math.max(-0.7, Math.min(0.7, this.yaw - dx * 0.003)); this.pitch = Math.max(-0.6, Math.min(0.3, this.pitch - dy * 0.003)); this.wake(); }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    this.camera.fov = this.view(w / h < 0.8).fov; this.camera.updateProjectionMatrix(); this.wake();
  }
  protected wake(ms = 400) { this.activeUntil = Math.max(this.activeUntil, performance.now() + ms); }

  private loop = (now: number) => {
    if (this.disposed) return;
    const moving = this.animate(now);
    if (moving || now < this.activeUntil) {
      const t0 = performance.now();
      const { target, dist, lift = 0 } = this.view(this.camera.aspect < 0.8);
      this.camera.position.set(target.x + Math.sin(this.yaw) * dist, target.y + 0.05 + lift - Math.sin(this.pitch) * dist * 0.6, target.z + Math.cos(this.yaw) * dist);
      this.camera.lookAt(target);
      this.renderer.render(this.scene, this.camera);
      // Adaptive resolution: if frames are slow, lower the pixel ratio once.
      if (++this.frames > 20 && performance.now() - t0 > 30 && ++this.slow > 10 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(1); this.slow = 0; }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro?.disconnect(); window.removeEventListener('mouseup', this.onUp);
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }); else { (mat as THREE.MeshStandardMaterial | undefined)?.map?.dispose(); mat?.dispose(); } });
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
