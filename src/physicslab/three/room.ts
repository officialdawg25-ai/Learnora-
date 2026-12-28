// The shared PhysicsLab room for the practicals not yet rebuilt as interactive stages: the Science Labs
// stage's laboratory (src/science/stage/room.ts: oak bench, windows, furniture, daylight with shadows,
// physically based materials), plus look-around input and the on-demand render loop. Each experiment's scene extends it with its apparatus. A scene only draws what
// its engine's state says; readings shown in the panel always come from the engine.
//
// Phone care, as in ChemLab: the view draws only while something moves (a swing, a bounce, a
// look-around) and for a moment after; resolution is capped on touch and low-memory devices and drops if
// frames are slow; losing the GPU context reports back so the action panel carries on alone.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { stageProfile, type StageProfile } from '../../science/quality';
import { contactShadow, disposeContactShadow, disposeGeometryCache } from '../../science/stage/geometry';
import { MaterialLibrary } from '../../science/stage/materials';
import { buildLabRoom } from '../../science/stage/room';
import { clearTextureCache } from '../../science/stage/textures';

export const BENCH = 0.9;

export abstract class PhysicsRoomScene {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera: THREE.PerspectiveCamera;
  readonly reducedMotion: boolean;
  private raf = 0; private activeUntil = 0; private disposed = false;
  private yaw = 0; private pitch = -0.12; private look = { id: -1, x: 0, y: 0 };
  private frames = 0; private slow = 0; private ro: ResizeObserver | null = null;
  protected readonly profile: StageProfile; protected readonly lib: MaterialLibrary; private roomGroup: THREE.Object3D;
  private onUp = () => { this.down = false; }; private down = false;

  constructor(protected host: HTMLElement, private onContextLost: () => void, chalk: [string, ...string[]]) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.profile = stageProfile(); // the learner's display-quality choice on this device
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.profile.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    if (this.profile.shadowMap) { this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = this.profile.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; }
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost(); });
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 30);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    this.scene.environmentIntensity = 0.42;
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.lib = new MaterialLibrary(this.profile);
    buildLabRoom(this.scene, this.lib, this.profile, { bench: { x0: -1.9, x1: 1.9 }, board: chalk });
    this.roomGroup = this.scene.getObjectByName('lab-room')!;
  }

  /** Call at the end of the subclass constructor, once its apparatus exists. */
  protected start() {
    // Apparatus cast and receive shadows (when the quality profile has them) and sits on a soft
    // contact shadow, so nothing appears to float.
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || this.isRoom(m)) return;
      m.castShadow = !!this.profile.shadowMap; m.receiveShadow = !!this.profile.shadowMap;
    });
    for (const [x, z, w, d] of this.footprints()) { const c = contactShadow(w, d, this.profile.shadowMap ? 0.35 : 0.5); c.position.set(x, BENCH + 0.0008, z); this.scene.add(c); }
    this.bindInput(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
    this.wake(); this.raf = requestAnimationFrame(this.loop);
  }

  /** Where the camera looks and how far back it stands (a portrait phone stands further back). */
  protected abstract view(portrait: boolean): { target: THREE.Vector3; dist: number; fov: number; lift?: number };
  /** Per-frame animation; return true while something is moving (keeps the loop drawing). */
  protected animate(_now: number): boolean { return false; }

  /** Where apparatus stands on the bench ([x, z, width, depth] in metres), for contact shadows. */
  protected footprints(): [number, number, number, number][] { return []; }
  private isRoom(o: THREE.Object3D) { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === this.roomGroup) return true; return false; }

  protected mat(color: number, roughness = 0.8, metalness = 0) { return new THREE.MeshStandardMaterial({ color, roughness, metalness }); }
  protected steel() { return this.lib.get('stainless'); }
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
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
