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
import { stageProfile, type StageProfile } from '../quality';
import { contactShadow, disposeContactShadow, disposeGeometryCache } from './geometry';
import { disposeHandCache, HandRig } from './hand';
import { cloneLook } from './look';
import { MaterialLibrary } from './materials';
import { LabPicture } from './picture';
import { CameraRig, type RigLimits, type View } from './rig';
import { buildLabRoom, physicsFloor, type LabRoom, type LabRoomOptions } from './room';
import { overhangs, visibleBox, Walker } from './walker';
import { fillStore, type Stored } from './stock';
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
  /** The learner has stepped away from the bench view to walk about, or is back at it. */
  walk?(on: boolean): void;
}
/** What the lab screen needs from an interactive stage scene. */
export interface InteractiveStage {
  bindUi(ui: StageUi): void;
  objectList(): { id: string; name: string }[];
  select(id: string | null): void;
  inspect(id: string): void;
  /** Everything kept in the storage cupboard for this practical, and a view of it. */
  storeList?(): { id: string; name: string }[]; showStore?(): void;
  resetView(): void; zoom(f: number): void; orbit(dAz: number, dEl: number): void;
  pause(): void; resume(): void; resetRun(): void;
  /** Walks: x to the right, y forwards, each −1 to 1; (0, 0) stops. */
  walk?(x: number, y: number): void; readonly walking?: boolean;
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
  /** What stands in the storage cupboard for it (by default a copy); null keeps it out. */
  stored?: (() => THREE.Object3D) | null;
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
  protected room: LabRoom; private roomGroup: THREE.Object3D;
  protected rig: CameraRig; protected walker: Walker;
  protected ui: StageUi | null = null;
  readonly reducedMotion: boolean;
  private pickables: Pickable[] = [];
  private highlight = new Map<THREE.Material, { color: THREE.Color; intensity: number }>();
  private hovered: Pickable | null = null; protected selected: Pickable | null = null;
  private marker: THREE.Mesh;
  private raf = 0; private last = 0; private activeUntil = 0; private disposed = false;
  private ro: ResizeObserver | null = null; private picture: LabPicture; protected hands!: HandRig; private store: Stored[] = []; private stocked = false;
  private ptr = new Map<number, { x: number; y: number }>(); private press: { x: number; y: number; t: number; pick: Pickable | null; dragging: boolean; orbiting: boolean; far?: boolean } | null = null;
  private pinch = 0; private raycaster = new THREE.Raycaster(); private portrait = false;

  constructor(protected host: HTMLElement, private onContextLost: () => void, private opts: StageOptions) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.profile = stageProfile();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: this.profile.quality === 'high' ? 'high-performance' : 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.profile.dprCap));
    const el = this.renderer.domElement; el.setAttribute('aria-hidden', 'true'); el.style.touchAction = 'none'; el.classList.add('stage-canvas');
    host.appendChild(el);
    el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost(); });
    this.picture = new LabPicture(this.renderer, this.scene, this.profile, { benchY: 0.9, from: new THREE.Vector3(0, 1.25, -0.1) }); this.scene.add(this.camera);
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.lib = new MaterialLibrary(this.profile);
    this.room = buildLabRoom(this.scene, this.lib, this.profile, opts);
    this.room.lights.key.color.set(0xe9f0ff); this.room.lights.key.shadow.radius = this.profile.softShadows ? 3 : 1.8; this.roomGroup = this.scene.getObjectByName('lab-room')!; this.picture.capture();
    this.rig = new CameraRig(this.camera, opts.view(false), opts.limits, this.reducedMotion);
    this.walker = new Walker(this.camera, () => physicsFloor(this.room.bench, this.overhang()), this.reducedMotion, (on) => { this.ui?.walk?.(on); this.wake(); });
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72), new THREE.MeshBasicMaterial({ color: 0x3d8bfd, transparent: true, opacity: 0.6, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.visible = false; this.marker.renderOrder = 2; this.scene.add(this.marker);
  }

  /** Call at the end of the subclass constructor, once the apparatus exists. */
  protected start() {
    for (const o of this.scene.children) if (o !== this.roomGroup && o !== this.camera && o !== this.marker) this.picture.reflect(o);
    this.hands = new HandRig(this.camera, this.reducedMotion, this.profile.quality === 'low' ? 0.0034 : 0.0028); this.picture.effects();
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
      const own = (mat: THREE.Material) => this.lib.own(cloneLook(mat));
      m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
    });
  }

  // --- UI binding ----------------------------------------------------------------------------
  bindUi(ui: StageUi) { this.ui = ui; }
  objectList() { return this.pickables.map((p) => ({ id: p.id, name: p.info().name })); }
  select(id: string | null) {
    const p = id ? this.find(id) : null;
    if (this.selected && this.selected !== p) this.tint(this.selected, null);
    this.selected = p; if (p) this.tint(p, 'selected');
    this.placeMarker(); this.ui?.select(p ? p.info() : null); this.wake();
  }
  /** Refreshes the selected object's card after the engine state changes. */
  protected refreshSelection() { if (this.selected) this.ui?.select(this.selected.info()); this.placeMarker(); }
  inspect(id: string) { const p = this.find(id); if (!p) return; this.select(id); this.leave(true); const f = p.focus(); this.reach(this.store.some((i) => i.key === id)); this.rig.focus(f.target, f.dist, this.store.some((i) => i.key === id) ? { az: -Math.PI / 2, el: 0.12 } : undefined); this.wake(); }
  /** The camera may turn to the side wall only while the store is being looked at. */
  private reach(store: boolean) { this.rig.limits = store ? { ...this.opts.limits, minAz: -Math.PI / 2, minEl: 0.04 } : this.opts.limits; }
  storeList() { return this.store.filter((i) => !i.spare).map((i) => ({ id: i.key, name: i.name })); }
  showStore() { const u = this.room.store; if (!u) return; this.select(null); this.leave(true); this.reach(true); this.rig.focus(new THREE.Vector3(u.x, 1.08, this.portrait ? -0.55 : (u.bays[0].z0 + u.bays[u.bays.length - 1].z1) / 2), this.portrait ? 2.6 : 3.0, { az: -Math.PI / 2, el: 0.1 }); this.wake(900); }
  private find(id: string): Pickable | null {
    const p = this.pickables.find((x) => x.id === id); if (p) return p; const i = this.store.find((x) => x.key === id); if (!i) return null; const of = this.pickables.find((x) => x.id === i.id);
    return { id: i.key, root: i.object, focus: () => { const b = new THREE.Box3().setFromObject(i.object), s = b.getSize(new THREE.Vector3()); return { target: b.getCenter(new THREE.Vector3()), dist: Math.max(0.35, Math.max(s.x, s.y, s.z) * 1.9) }; },
      info: () => ({ id: i.key, name: i.name, category: 'Storage cupboard', purpose: of?.info().purpose ?? 'Kept in the same store. It is not needed for this practical.', summary: `Shelf: ${i.shelf}. A set is already out on the bench.`, actions: of ? [{ id: `stage:${of.id}`, label: 'Show it on the bench', primary: true }] : [] }) };
  }
  // --- Walking about ---
  get walking() { return this.walker.on; }
  walk(x: number, y: number) { this.walker.push(x, y); this.wake(); }
  /** What hangs over the end of the bench has to be walked round. */
  private overhang() { return overhangs(this.pickables.filter((p) => p.root.visible).map((p) => visibleBox(p.root)), this.room.bench); }
  private leave(keep: boolean) { if (this.walker.on) this.rig.jump = true; this.walker.end(keep); }
  spot() { return { ...this.walker.at, yaw: this.walker.yaw, on: this.walker.on }; }
  resetView() { this.leave(false); this.reach(false); this.rig.setHome(this.opts.view(this.portrait)); this.rig.reset(); this.wake(); }
  zoom(f: number) { if (this.walker.on) this.walker.steps(-Math.log(f) * 1.4); else this.rig.zoom(f); this.wake(); }
  look3d() { return { ...this.picture.look(), store: this.store.map((i) => ({ key: i.key, shelf: i.shelf })), resting: this.rig.atRest() && !this.walker.busy }; }
  orbit(dAz: number, dEl: number) { if (this.walker.on) this.walker.look(dAz, -dEl); else this.rig.orbit(dAz, dEl); this.wake(); }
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
    const roots = [...this.pickables.filter((p) => p.root.visible).map((p) => p.root), ...this.store.map((i) => i.object)];
    for (const hit of this.raycaster.intersectObjects(roots, true)) {
      // Walk up to the registered root: objects can be re-parented after registration (a mass moved
      // from the car to the hanger belongs to the hanger from then on).
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) { const p = this.pickables.find((q) => q.root === o); if (p) return { p, hit }; const i = this.store.find((q) => q.object === o); if (i) return { p: this.find(i.key)!, hit }; }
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
      if (hit?.p.drag && (hit.p.enabled?.() ?? true) && !this.walker.near(hit.hit.point)) this.press.far = true;
      else if (hit?.p.drag && (hit.p.enabled?.() ?? true) && hit.p.drag.begin(hit.hit)) { this.press.dragging = true; this.hands.reach(hit.hit.point); this.select(hit.p.id); }
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.ptr.get(e.pointerId);
      if (prev && this.ptr.size === 2) {
        this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); const [a, b] = [...this.ptr.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch > 0) this.zoom(this.pinch / d); this.pinch = d; this.wake(); return;
      }
      if (prev && this.press) {
        this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.press.dragging && this.press.pick?.drag) { this.press.pick.drag.move(this.ray(e.clientX, e.clientY)); this.hands.reach(new THREE.Box3().setFromObject(this.press.pick.root).getCenter(new THREE.Vector3())); this.wake(); return; }
        const moved = Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y);
        if (moved > 6) this.press.orbiting = true;
        if (this.press.orbiting) { if (this.walker.on) this.walker.look((e.clientX - prev.x) * 0.004, (e.clientY - prev.y) * 0.004); else this.rig.orbit(-(e.clientX - prev.x) * 0.006, (e.clientY - prev.y) * 0.004); this.wake(); }
        return;
      }
      if (e.pointerType === 'mouse') this.hoverAt(e.clientX, e.clientY);
    });
    const end = (e: PointerEvent) => {
      this.ptr.delete(e.pointerId); if (this.ptr.size < 2) this.pinch = 0;
      const pr = this.press; this.press = null; if (!pr) return;
      if (pr.dragging) { this.hands.release(); pr.pick?.drag?.end(); this.wake(); return; }
      if (!pr.orbiting) {
        const hit = this.pick(e.clientX, e.clientY);
        if (hit) { if (this.selected?.id === hit.p.id && performance.now() - pr.t < 400) this.inspect(hit.p.id); else { this.select(hit.p.id); if (pr.far) this.ui?.say('Walk closer to work this by hand.'); if (this.pickables.includes(hit.p) && this.walker.near(hit.hit.point)) this.hands.reach(hit.hit.point, 'pinch', 650); } }
        else this.select(null);
      }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', () => { if (this.hovered) { if (this.hovered !== this.selected) this.tint(this.hovered, null); this.hovered = null; this.ui?.hover(null); this.wake(); } });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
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
    this.renderer.setSize(w, h, false); this.picture.resize(); this.camera.aspect = w / h; const portrait = w / h < 0.8;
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
    if (!this.stocked) { this.stocked = true; if (this.room.store) this.store = fillStore(this.room.store, this.roomGroup, this.pickables.filter((p) => p.stored !== null).map((p) => ({ id: p.id, name: p.info().name, category: p.info().category, make: p.stored ?? (() => p.root.clone()) }))); }
    const moving = this.animate(now, dt) || (this.hands.busy && !this.hands.hidden);
    const cam = this.rig.update(dt) || this.walker.busy; this.walker.update(dt);
    if (moving || cam || now < this.activeUntil) {
      if (this.selected && (moving)) this.placeMarker();
      if (this.picture.pace(dt)) this.resize();
      this.hands.hidden = !this.walker.on && !this.rig.home && !this.hands.busy; this.hands.room = this.walker.room; this.hands.update(now, Math.min(dt, 0.05));
      this.picture.render(this.camera, dt, this.reducedMotion || !!this.press?.dragging);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro?.disconnect(); this.walker.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry?.dispose(); });
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache(); disposeHandCache(); this.picture.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
