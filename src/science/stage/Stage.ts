// The Science Labs stage: the reusable base for every detailed 3D experiment (PhysicsLab first, then
// ChemLab and the biology bench). It owns the renderer, the laboratory room, materials, light, the
// camera rig, object picking and dragging, and an on-demand render loop. Experiments subclass it, build
// their apparatus from the object library, and register each piece the learner can work with.
//
// Rules every subclass keeps:
//  - The picture follows the engine. setState(engineState) is the only source of what is shown;
//    readings on displays come from the engine's measurements, never from the animation.
//  - Interaction never changes the science directly: a click or drop asks the UI to run one of the
//    experiment's own actions (StageUi.act), which goes through the engine like a button press.
//  - Phones first: the loop draws only while something moves; resolution drops if frames are slow;
//    losing the GPU context hands over to the action panel.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { stageProfile, type StageProfile } from '../quality';
import { contactShadow, disposeContactShadow, disposeGeometryCache } from './geometry';
import { MaterialLibrary } from './materials';
import { CameraRig, type RigLimits, type View } from './rig';
import { buildLabRoom, type LabRoom, type LabRoomOptions } from './room';
import { clearTextureCache } from './textures';

export interface StageAction { id: string; label: string; primary?: boolean }
export interface StageObjectInfo {
  id: string; name: string; category: string;
  /** One line: what it is, with its current state (from the engine). */
  summary: string;
  /** What it does in this experiment. */
  purpose: string;
  /** Actions the learner can take on it now: ids of the experiment's own actions. */
  actions: StageAction[];
  /** Short hint for direct manipulation, if the object can be dragged. */
  gesture?: string;
}
export type RunPhase = 'idle' | 'running' | 'paused';
export interface StageUi {
  select(info: StageObjectInfo | null): void;
  hover(h: { name: string; hint: string; x: number; y: number } | null): void;
  /** Run one of the experiment's actions by id (an amount for actions that take one). */
  act(actionId: string, value?: number): void;
  run(phase: RunPhase): void;
  /** A short message about a gesture that could not be done. */
  say(text: string): void;
  /** The instrument on the bench now shows the latest reading (the screen may then announce it). */
  revealed?(): void;
}
/** What the lab screen needs from an interactive stage scene. */
export interface InteractiveStage {
  bindUi(ui: StageUi): void;
  objectList(): { id: string; name: string }[];
  select(id: string | null): void;
  inspect(id: string): void;
  resetView(): void; zoom(f: number): void; orbit(dAz: number, dEl: number): void;
  pause(): void; resume(): void; resetRun(): void;
  /** True when a new reading is first shown on the bench instrument at the right moment of an animated
   *  run, so the screen should hold its own announcement of the reading until revealed() is called. */
  holdsReadings?(): boolean;
}
export const isInteractiveStage = (s: unknown): s is InteractiveStage => !!s && typeof (s as InteractiveStage).bindUi === 'function';

export interface Pickable {
  id: string; root: THREE.Object3D;
  info(): StageObjectInfo;
  /** Where the camera looks, and how far back it stands, to inspect this object. */
  focus(): { target: THREE.Vector3; dist: number };
  /** Direct manipulation: return true to take the gesture (otherwise the camera orbits). */
  drag?: { begin(hit: THREE.Intersection): boolean; move(ray: THREE.Ray): void; end(): void; hint: string };
  /** Set false while the object cannot be used (e.g. during a run). */
  enabled?(): boolean;
}

export interface StageOptions extends LabRoomOptions { view(portrait: boolean): View; limits: RigLimits }

export abstract class Stage {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera = new THREE.PerspectiveCamera(42, 1, 0.02, 40);
  protected profile: StageProfile;
  protected lib: MaterialLibrary;
  protected room: LabRoom;
  protected rig: CameraRig;
  protected ui: StageUi | null = null;
  readonly reducedMotion: boolean;
  private pickables: Pickable[] = [];
  private highlight = new Map<THREE.Material, { color: THREE.Color; intensity: number }>();
  private hovered: Pickable | null = null; protected selected: Pickable | null = null;
  private marker: THREE.Mesh;
  private raf = 0; private last = 0; private activeUntil = 0; private disposed = false;
  private ro: ResizeObserver | null = null; private frames = 0; private slow = 0;
  private ptr = new Map<number, { x: number; y: number }>(); private press: { x: number; y: number; t: number; pick: Pickable | null; dragging: boolean; orbiting: boolean } | null = null;
  private pinch = 0; private raycaster = new THREE.Raycaster(); private portrait = false;

  constructor(protected host: HTMLElement, private onContextLost: () => void, private opts: StageOptions) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.profile = stageProfile();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: this.profile.quality === 'high' ? 'high-performance' : 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.profile.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.0;
    if (this.profile.shadowMap) { this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = this.profile.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap; }
    const el = this.renderer.domElement; el.setAttribute('aria-hidden', 'true'); el.style.touchAction = 'none'; el.classList.add('stage-canvas');
    host.appendChild(el);
    el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost(); });
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose();
    this.scene.environmentIntensity = 0.42;
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.lib = new MaterialLibrary(this.profile);
    this.room = buildLabRoom(this.scene, this.lib, this.profile, opts);
    this.rig = new CameraRig(this.camera, opts.view(false), opts.limits, this.reducedMotion);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72), new THREE.MeshBasicMaterial({ color: 0x3d8bfd, transparent: true, opacity: 0.6, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.visible = false; this.marker.renderOrder = 2; this.scene.add(this.marker);
  }

  /** Call at the end of the subclass constructor, once the apparatus exists. */
  protected start() {
    this.bindInput(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
    this.wake(); this.last = performance.now(); this.raf = requestAnimationFrame(this.loop);
    // Browser tests (and only they) can reach the stage to find objects on screen.
    if ((window as unknown as { __LEARNORA_E2E__?: boolean }).__LEARNORA_E2E__) (this.host as unknown as { stage?: unknown }).stage = this;
  }

  // --- Building helpers -----------------------------------------------------------------------
  /** Adds a soft contact shadow on the bench under an object footprint. */
  protected groundShadow(x: number, z: number, w: number, d: number, y = this.room.bench.y, opacity = 0.5) {
    const s = contactShadow(w, d, this.profile.shadowMap ? opacity * 0.7 : opacity); s.position.set(x, y + 0.0008, z); this.scene.add(s); return s;
  }
  protected register(p: Pickable) {
    this.pickables.push(p);
    p.root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.userData.pick = p.id;
      // Each pickable gets its own material copies so highlighting one object never lights another.
      const own = (mat: THREE.Material) => { const c = this.lib.own(mat.clone()); return c; };
      m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
    });
  }

  // --- UI binding ----------------------------------------------------------------------------
  bindUi(ui: StageUi) { this.ui = ui; }
  objectList() { return this.pickables.map((p) => ({ id: p.id, name: p.info().name })); }
  select(id: string | null) {
    const p = id ? this.pickables.find((x) => x.id === id) ?? null : null;
    if (this.selected && this.selected !== p) this.tint(this.selected, null);
    this.selected = p; if (p) this.tint(p, 'selected');
    this.placeMarker(); this.ui?.select(p ? p.info() : null); this.wake();
  }
  /** Refreshes the selected object's card after the engine state changes. */
  protected refreshSelection() { if (this.selected) this.ui?.select(this.selected.info()); this.placeMarker(); }
  inspect(id: string) { const p = this.pickables.find((x) => x.id === id); if (!p) return; this.select(id); const f = p.focus(); this.rig.focus(f.target, f.dist); this.wake(); }
  resetView() { this.rig.setHome(this.opts.view(this.portrait)); this.rig.reset(); this.wake(); }
  zoom(f: number) { this.rig.zoom(f); this.wake(); }
  orbit(dAz: number, dEl: number) { this.rig.orbit(dAz, dEl); this.wake(); }
  pause() { /* subclasses with timed runs override */ }
  resume() { /* subclasses with timed runs override */ }
  resetRun() { /* subclasses with timed runs override */ }

  private tint(p: Pickable, mode: 'hover' | 'selected' | null) {
    p.root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        if (!mat.emissive) continue;
        if (!this.highlight.has(mat)) this.highlight.set(mat, { color: mat.emissive.clone(), intensity: mat.emissiveIntensity });
        const base = this.highlight.get(mat)!;
        if (mode === null) { mat.emissive.copy(base.color); mat.emissiveIntensity = base.intensity; }
        else { mat.emissive.set(0x3d8bfd); mat.emissiveIntensity = mode === 'hover' ? 0.16 : 0.07; }
      }
    });
  }
  private placeMarker() {
    const p = this.selected; if (!p) { this.marker.visible = false; return; }
    const box = new THREE.Box3().setFromObject(p.root); const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
    const r = Math.max(0.025, Math.hypot(s.x, s.z) * 0.55);
    this.marker.scale.set(r, r, r); this.marker.position.set(c.x, Math.max(0.002, box.min.y) + 0.0015, c.z); this.marker.visible = true;
  }

  /** Where a world point appears on the page (CSS pixels). */
  protected screenOf(v: THREE.Vector3) { const p = v.clone().project(this.camera); const r = this.renderer.domElement.getBoundingClientRect(); return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height }; }

  // --- Input -------------------------------------------------------------------------------------
  private ndc(x: number, y: number) { const r = this.renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); }
  protected ray(x: number, y: number) { this.raycaster.setFromCamera(this.ndc(x, y), this.camera); return this.raycaster.ray; }
  private pick(x: number, y: number): { p: Pickable; hit: THREE.Intersection } | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.camera);
    const roots = this.pickables.filter((p) => p.root.visible).map((p) => p.root);
    for (const hit of this.raycaster.intersectObjects(roots, true)) {
      // Walk up to the registered root: objects can be re-parented after registration (a mass moved
      // from the car to the hanger belongs to the hanger from then on).
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) { const p = this.pickables.find((q) => q.root === o); if (p) return { p, hit }; }
    }
    return null;
  }
  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.press = null; return; }
      const hit = this.pick(e.clientX, e.clientY);
      this.press = { x: e.clientX, y: e.clientY, t: performance.now(), pick: hit?.p ?? null, dragging: false, orbiting: false };
      if (hit?.p.drag && (hit.p.enabled?.() ?? true) && hit.p.drag.begin(hit.hit)) { this.press.dragging = true; this.select(hit.p.id); }
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.ptr.get(e.pointerId);
      if (prev && this.ptr.size === 2) {
        this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); const [a, b] = [...this.ptr.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch > 0) this.rig.zoom(this.pinch / d); this.pinch = d; this.wake(); return;
      }
      if (prev && this.press) {
        this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.press.dragging && this.press.pick?.drag) { this.press.pick.drag.move(this.ray(e.clientX, e.clientY)); this.wake(); return; }
        const moved = Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y);
        if (moved > 6) this.press.orbiting = true;
        if (this.press.orbiting) { this.rig.orbit(-(e.clientX - prev.x) * 0.006, (e.clientY - prev.y) * 0.004); this.wake(); }
        return;
      }
      if (e.pointerType === 'mouse') this.hoverAt(e.clientX, e.clientY);
    });
    const end = (e: PointerEvent) => {
      this.ptr.delete(e.pointerId); if (this.ptr.size < 2) this.pinch = 0;
      const pr = this.press; this.press = null; if (!pr) return;
      if (pr.dragging) { pr.pick?.drag?.end(); this.wake(); return; }
      if (!pr.orbiting) {
        const hit = this.pick(e.clientX, e.clientY);
        if (hit) { if (this.selected?.id === hit.p.id && performance.now() - pr.t < 400) this.inspect(hit.p.id); else this.select(hit.p.id); }
        else this.select(null);
      }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { if (this.hovered) { if (this.hovered !== this.selected) this.tint(this.hovered, null); this.hovered = null; this.ui?.hover(null); this.wake(); } });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.rig.zoom(Math.exp(e.deltaY * 0.0012)); this.wake(); }, { passive: false });
    el.addEventListener('dblclick', (e) => { const hit = this.pick(e.clientX, e.clientY); if (hit) this.inspect(hit.p.id); });
  }
  private hoverAt(x: number, y: number) {
    const hit = this.pick(x, y); const p = hit?.p ?? null;
    if (p !== this.hovered) {
      if (this.hovered && this.hovered !== this.selected) this.tint(this.hovered, null);
      this.hovered = p; if (p && p !== this.selected) this.tint(p, 'hover'); this.wake();
      this.renderer.domElement.style.cursor = p ? (p.drag && (p.enabled?.() ?? true) ? 'grab' : 'pointer') : 'default';
    }
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ui?.hover(p ? { name: p.info().name, hint: p.drag && (p.enabled?.() ?? true) ? p.drag.hint : 'Click to select · double-click to inspect', x: x - r.left, y: y - r.top } : null);
  }

  // --- Loop ----------------------------------------------------------------------------------------
  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h; const portrait = w / h < 0.8;
    this.camera.fov = portrait ? 58 : 40; this.camera.updateProjectionMatrix();
    if (portrait !== this.portrait || !this.started) { this.portrait = portrait; this.rig.setHome(this.opts.view(portrait), !this.started); this.started = true; }
    this.wake();
  }
  private started = false;
  protected wake(ms = 500) { this.activeUntil = Math.max(this.activeUntil, performance.now() + ms); }
  /** Per-frame animation; return true while something moves. */
  protected animate(_now: number, _dt: number): boolean { return false; }

  private loop = (now: number) => {
    if (this.disposed) return;
    // Real elapsed time (capped after a long pause such as a hidden tab), so timed motion keeps to the
    // engine's numbers even when frames are slow.
    const dt = Math.min(0.25, (now - this.last) / 1000); this.last = now;
    const moving = this.animate(now, dt);
    const cam = this.rig.update(Math.min(dt, 0.05));
    if (moving || cam || now < this.activeUntil) {
      if (this.selected && (moving)) this.placeMarker();
      const t0 = performance.now(); this.renderer.render(this.scene, this.camera);
      if (++this.frames > 30 && performance.now() - t0 > 28 && ++this.slow > 12 && this.renderer.getPixelRatio() > 1) { this.renderer.setPixelRatio(Math.max(1, this.renderer.getPixelRatio() - 0.5)); this.slow = 0; }
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro?.disconnect();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose(); });
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache();
    (this.scene.environment as THREE.Texture | null)?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
