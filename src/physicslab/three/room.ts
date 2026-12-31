// The shared PhysicsLab room for the practicals not yet rebuilt as interactive stages: the Science Labs
// stage's laboratory (src/science/stage/room.ts: oak bench, windows, furniture, daylight with shadows,
// physically based materials), plus look-around input and the on-demand render loop. Each experiment's scene extends it with its apparatus. A scene only draws what
// its engine's state says; readings shown in the panel always come from the engine.
//
// Phone care, as in ChemLab: the view draws only while something moves (a swing, a bounce, a
// look-around) and for a moment after; resolution is capped on touch and low-memory devices and drops if
// frames are slow; losing the GPU context reports back so the action panel carries on alone.

import * as THREE from 'three';
import { stageProfile, type StageProfile } from '../../science/quality';
import { Controls } from '../../science/stage/control';
import { contactShadow, disposeContactShadow, disposeGeometryCache, mesh, rbox } from '../../science/stage/geometry';
import { disposeHandCache, HandRig } from '../../science/stage/hand';
import { cloneLook } from '../../science/stage/look';
import { MaterialLibrary } from '../../science/stage/materials';
import { cell, lampHolder } from '../../science/stage/objects/instruments';
import { lcd, plastic, type Lcd } from '../../science/stage/objects/parts';
import { stand } from '../../science/stage/objects/stands';
import { LabPicture } from '../../science/stage/picture';
import { buildLabRoom, physicsFloor, type LabRoom } from '../../science/stage/room';
import { overhangs, visibleBox, Walker } from '../../science/stage/walker';
import { fillStore, type Stored } from '../../science/stage/stock';
import { clearTextureCache } from '../../science/stage/textures';
import { socketName } from '../engine/circuit';
import type { InteractiveStage, StageAction, StageObjectInfo, StageUi } from '../../science/stage/Stage';

export const BENCH = 0.9;

/** A piece of apparatus the learner can select: the objects that make it up and what its card says. */
export interface Apparatus3d { id: string; name: string; category: string; purpose: string; summary: () => string; parts: THREE.Object3D[];
  /** Actions its card offers: ids of the experiment's own actions. */
  actions?: () => StageAction[];
  /** How it is worked by hand, if it can be. */
  gesture?: string;
  /** What stands in the storage cupboard for it; by default a copy of the piece itself. */
  stored?: () => THREE.Object3D; }

export abstract class PhysicsRoomScene implements InteractiveStage {
  protected renderer: THREE.WebGLRenderer;
  protected scene = new THREE.Scene();
  protected camera: THREE.PerspectiveCamera;
  readonly reducedMotion: boolean;
  private raf = 0; private activeUntil = 0; private disposed = false;
  private yaw = 0; private pitch = -0.12; private look = { id: -1, x: 0, y: 0 };
  private lastT = 0; private stocked = false; private ro: ResizeObserver | null = null;
  protected readonly profile: StageProfile; protected readonly lib: MaterialLibrary; private roomGroup: THREE.Object3D;
  private down = false; private press: { x: number; y: number; moved: boolean } | null = null;
  private leading = false; // a lead is being pulled from a socket
  private onMove = (e: MouseEvent) => { if (this.busy && this.look.id < 0) this.work(e.clientX, e.clientY); };
  private onUp = (e?: MouseEvent) => { if (this.controls && this.busy && e) { this.letGo(e.clientX, e.clientY); return; } this.down = false; const p = this.press; this.press = null; if (p && e && !p.moved && e.target === this.renderer.domElement) this.tap(e.clientX, e.clientY); };
  private parts: Apparatus3d[] = []; protected ui: StageUi | null = null; private picture: LabPicture; private room: LabRoom; private store: Stored[] = [];
  /** Knobs, sliders and buttons on the apparatus. */
  protected readonly walker: Walker;
  protected readonly controls: Controls; protected hands!: HandRig; private selected: Apparatus3d | null = null; private hovered: Apparatus3d | null = null;
  private zoomK = 1; private focusOn: { target: THREE.Vector3; dist: number; az?: number } | null = null; private cam: { target: THREE.Vector3; dist: number; lift: number; az: number } | null = null;
  private tinted = new Map<THREE.MeshStandardMaterial, { color: THREE.Color; intensity: number }>(); private raycaster = new THREE.Raycaster();

  constructor(protected host: HTMLElement, private onContextLost: () => void, chalk: [string, ...string[]], blind = false) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.profile = stageProfile(); // the learner's display-quality choice on this device
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.profile.dprCap));
    this.picture = new LabPicture(this.renderer, this.scene, this.profile, { benchY: BENCH, from: new THREE.Vector3(0, BENCH + 0.35, -0.1) });
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.onContextLost(); });
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 30);
    this.scene.add(this.camera); this.controls = new Controls(host, this.renderer.domElement, this.camera);
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.lib = new MaterialLibrary(this.profile);
    this.room = buildLabRoom(this.scene, this.lib, this.profile, { bench: { x0: -1.9, x1: 1.9 }, board: chalk, blind });
    this.room.lights.key.color.set(0xe9f0ff); this.room.lights.key.shadow.radius = this.profile.softShadows ? 3 : 1.8; // as in ChemLab: white must look white
    this.roomGroup = this.scene.getObjectByName('lab-room')!;
    this.picture.capture();
    this.walker = new Walker(this.camera, () => physicsFloor(this.room.bench, this.overhang()), this.reducedMotion, (on) => { if (on) this.focusOn = null; this.ui?.walk?.(on); this.wake(); });
  }

  /** Call at the end of the subclass constructor, once its apparatus exists. */
  protected start() {
    // Apparatus cast and receive shadows (when the quality profile has them) and sits on a soft
    // contact shadow, so nothing appears to float.
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || this.isRoom(m)) return;
      // Glass and light rays would throw a solid black shadow: clear parts keep only the soft contact shadow.
      const mt = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material;
      m.castShadow = !!this.profile.shadowMap && !mt.transparent && !(mt as THREE.MeshBasicMaterial).isMeshBasicMaterial; m.receiveShadow = !!this.profile.shadowMap;
    });
    for (const [x, z, w, d] of this.footprints()) { const c = contactShadow(w, d, this.profile.shadowMap ? 0.35 : 0.5); c.position.set(x, BENCH + 0.0008, z); this.scene.add(c); }
    // Each selectable piece gets its own material copies, so highlighting one never lights another.
    for (const a of this.parts) for (const root of a.parts) root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map((x) => this.lib.own(cloneLook(x))) : this.lib.own(cloneLook(m.material));
    });
    for (const o of this.scene.children) if (o !== this.roomGroup) this.picture.reflect(o);
    this.hands = new HandRig(this.camera, this.reducedMotion, this.profile.quality === 'low' ? 0.0034 : 0.0028);
    this.picture.effects();
    this.bindInput(); this.resize();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(this.host);
    this.wake(); this.raf = requestAnimationFrame(this.loop);
    if ((window as unknown as { __LEARNORA_E2E__?: boolean }).__LEARNORA_E2E__) (this.host as unknown as { stage?: unknown }).stage = this;
  }

  /** The storage cupboard holds this practical's apparatus, in its place on a labelled shelf. */
  private stockUp() {
    if (this.room.store) this.store = fillStore(this.room.store, this.roomGroup, [...this.parts.map((a) => ({ id: a.id, name: a.name, category: a.category, make: a.stored ?? (() => { const g = new THREE.Group(); for (const o of a.parts) g.add(o.clone()); return g; }) })), ...this.spareKit()]);
  }

  /** Kit kept in the same store that this practical does not use: shown and labelled as such. */
  protected spareKit(): { id: string; name: string; category: string; make: () => THREE.Object3D; spare?: boolean }[] {
    return this.parts.some((a) => a.category === 'Electrical') ? [{ id: 'spare-lamp', name: 'Lamp (bulb) in its holder', category: 'Spare', spare: true, make: lampHolder }, { id: 'spare-lamp-2', name: 'Lamp (bulb) in its holder', category: 'Spare', spare: true, make: lampHolder }, { id: 'spare-cells', name: '1.5 V cells', category: 'Spare', spare: true, make: () => { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const c = cell(); c.position.x = i * 0.045; g.add(c); } return g; } }] : [];
  }

  /** Makes objects already added to the scene selectable as one piece of apparatus. Call before start(). */
  protected apparatus(a: Apparatus3d) { this.parts.push(a); }
  /** The scene's objects added since `from` (a children count taken before building a piece). */
  protected since(from: number) { return this.scene.children.slice(from); }
  protected get count() { return this.scene.children.length; }

  // --- Interactive stage: the same controls as the Newton bench, for selection and looking closely ---
  bindUi(ui: StageUi) { this.ui = ui; }
  objectList() { return this.parts.map((a) => ({ id: a.id, name: a.name })); }
  storeList() { return this.store.filter((i) => !i.spare).map((i) => ({ id: i.key, name: i.name })); }
  /** Turns to the storage cupboard. */
  showStore() { const u = this.room.store; if (!u) return; this.select(null); this.leave(true); this.yaw = 0; this.pitch = -0.12; this.zoomK = 1; const tall = this.camera.aspect < 0.8; this.focusOn = { target: new THREE.Vector3(u.x, 1.08, tall ? -0.55 : (u.bays[0].z0 + u.bays[u.bays.length - 1].z1) / 2), dist: tall ? 2.5 : 2.75, az: -Math.PI / 2 }; this.wake(900); }
  private find(id: string): Apparatus3d | null {
    const a = this.parts.find((x) => x.id === id); if (a) return a; const i = this.store.find((x) => x.key === id); if (!i) return null;
    const of = this.parts.find((x) => x.id === i.id);
    return i.shown ??= { id: i.key, name: i.name, category: 'Storage cupboard', parts: [i.object], purpose: of?.purpose ?? 'Kept in the same store. It is not needed for this practical.', summary: () => of ? `Shelf: ${i.shelf}. A set is already out on the bench.` : 'Spare kit.', actions: () => of ? [{ id: `stage:${of.id}`, label: 'Show it on the bench', primary: true }] : [] };
  }
  select(id: string | null) {
    const a = id ? this.find(id) : null;
    if (this.selected && this.selected !== a) this.tint(this.selected, null);
    this.selected = a; if (a) this.tint(a, 'selected'); this.ui?.select(a ? this.info(a) : null); this.wake();
  }
  /** Refreshes the selected object's card after the engine state changes. */
  protected refreshSelection() { if (this.selected) this.ui?.select(this.info(this.selected)); }
  inspect(id: string) {
    const a = this.find(id); if (!a) return; this.select(id);
    const box = new THREE.Box3(); for (const o of a.parts) if (o.visible) box.expandByObject(o);
    if (box.isEmpty()) return; // Seen closely it keeps its true colours: a resistor's bands are read by them.
    this.tint(a, null); this.leave(true); this.yaw = 0; this.pitch = -0.12;
    const size = box.getSize(new THREE.Vector3()); const home = this.view(this.camera.aspect < 0.8);
    this.focusOn = { target: box.getCenter(new THREE.Vector3()), dist: THREE.MathUtils.clamp(Math.max(size.x, size.y, size.z) * 1.9, 0.28, home.dist), az: this.store.some((i) => i.key === id) ? -Math.PI / 2 : 0 };
    this.zoomK = 1; this.wake(900);
  }
  // --- Walking about ---
  get walking() { return this.walker.on; }
  walk(x: number, y: number) { this.walker.push(x, y); this.wake(); }
  /** What hangs over the end of the bench has to be walked round. */
  private overhang() { return overhangs(this.parts.flatMap((a) => a.parts.filter((o) => o.visible).map((o) => visibleBox(o))), this.room.bench); }
  private leave(keep: boolean) { if (this.walker.on) this.cam = null; this.walker.end(keep); }
  spot() { return { ...this.walker.at, yaw: this.walker.yaw, on: this.walker.on }; }
  resetView() { this.leave(false); this.yaw = 0; this.pitch = -0.12; this.zoomK = 1; this.focusOn = null; this.wake(900); }
  zoom(f: number) { if (this.walker.on) { this.walker.steps(-Math.log(f) * 1.4); this.wake(); return; } this.zoomK = THREE.MathUtils.clamp(this.zoomK * f, 0.45, 1.6); this.wake(900); }
  orbit(dAz: number, dEl: number) { if (this.walker.on) { this.walker.look(dAz, -dEl); this.wake(); return; } this.yaw = THREE.MathUtils.clamp(this.yaw + dAz, -0.7, 0.7); this.pitch = THREE.MathUtils.clamp(this.pitch - dEl, -0.6, 0.3); this.wake(); }
  pause() { /* these scenes have no timed runs */ }
  resume() { /* these scenes have no timed runs */ }
  resetRun() { /* these scenes have no timed runs */ }

  private info(a: Apparatus3d): StageObjectInfo { return { id: a.id, name: a.name, category: a.category, purpose: a.purpose, summary: a.summary(), actions: a.actions?.() ?? [], gesture: a.gesture }; }
  private tint(a: Apparatus3d, mode: 'hover' | 'selected' | null) {
    for (const root of a.parts) root.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      for (const mat of (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[]) {
        if (!mat.emissive) continue;
        if (!this.tinted.has(mat)) this.tinted.set(mat, { color: mat.emissive.clone(), intensity: mat.emissiveIntensity });
        const base = this.tinted.get(mat)!;
        if (mode === null) { mat.emissive.copy(base.color); mat.emissiveIntensity = base.intensity; } else { mat.emissive.set(0x3d8bfd); mat.emissiveIntensity = mode === 'hover' ? 0.16 : 0.07; }
      }
    });
  }
  private pick(x: number, y: number): Apparatus3d | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera);
    const roots = [...this.parts.flatMap((a) => a.parts.filter((o) => o.visible)), ...this.store.map((i) => i.object)];
    for (const hit of this.raycaster.intersectObjects(roots, true)) {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) { const a = this.parts.find((q) => q.parts.includes(o as THREE.Object3D)); if (a) return a; const i = this.store.find((q) => q.object === o); if (i) return this.find(i.key); }
    }
    return null;
  }
  private tap(x: number, y: number) {
    const a = this.pick(x, y); this.select(a?.id ?? null);
    if (a && this.parts.includes(a) && !this.focusOn) { const b = new THREE.Box3(); for (const o of a.parts) if (o.visible) b.expandByObject(o); if (b.isEmpty()) return; const p = this.raycaster.ray.intersectBox(b, new THREE.Vector3()) ?? b.getCenter(new THREE.Vector3()); if (this.walker.near(p)) this.hands.reach(p, 'pinch', 650); }
  }
  // --- Leads (benches the learner wires override these) ---
  /** The socket under a page point. */
  protected lead(_x: number, _y: number, _touch: boolean): { d: number; id: string } | null { return null; }
  protected leadDown(_id: string, _x: number, _y: number): boolean { return false; }
  protected leadMove(_x: number, _y: number, _touch: boolean) { /* no leads here */ }
  protected leadUp(_x: number, _y: number, _touch: boolean) { /* no leads here */ }
  protected get leadHeld() { return false; }
  protected rayAt(x: number, y: number) { const r = this.renderer.domElement.getBoundingClientRect(); this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera); return this.raycaster.ray; }
  private get busy() { return this.leading || this.controls.held !== null; }
  // --- Working a control by hand (mouse, finger or pen) ---
  private grab(x: number, y: number, touch: boolean) {
    const c = this.controls.under(x, y, touch), k = this.lead(x, y, touch), cs = c && this.controls.screen(c); if (k && (!cs || k.d <= Math.hypot(x - cs.x, y - cs.y))) { this.leading = this.leadDown(k.id, x, y); this.touching = touch; this.ui?.hover(null); return this.leading; }
    if (!c) return false; if (!this.walker.near(c.at())) { this.ui?.say('Walk closer to work this by hand.'); return false; } this.controls.grab(c, x, y); this.hands.reach(c.at()); this.ui?.hover(null); this.wake(900); return true; }
  private touching = false;
  private work(x: number, y: number) { if (this.leading) { this.leadMove(x, y, this.touching); return; } const c = this.controls.held; if (!c) return; this.controls.drag(x, y, () => this.rayAt(x, y)); this.hands.reach(c.at()); this.hands.turn(this.controls.twist); this.wake(900); }
  /** Lets go; a tap that moved nothing selects the item instead, and a press also shows what was pressed. */
  private letGo(x: number, y: number) { if (this.leading) { this.leading = false; this.leadUp(x, y, this.touching); return; } const pressed = this.controls.held?.kind === 'press', used = this.controls.drop(); this.hands.release(); this.wake(900); if (!used || pressed) this.tap(x, y); }
  /** Where a control is on the page (used by the browser tests). */
  controlPoint(id: string) { this.camera.updateMatrixWorld(); const c = this.controls.get(id); return c ? this.controls.screen(c) : null; }
  look3d() { return { ...this.picture.look(), store: this.store.map((i) => ({ key: i.key, shelf: i.shelf })), resting: this.cameraAtRest() }; }
  private hoverAt(x: number, y: number) {
    if (this.leadHeld) this.leadMove(x, y, false); const k = this.lead(x, y, false) ? null : this.controls.under(x, y, false), plug = k ? null : this.lead(x, y, false), a = this.pick(x, y);
    if (a !== this.hovered) {
      if (this.hovered && this.hovered !== this.selected) this.tint(this.hovered, null);
      this.hovered = a; if (a && a !== this.selected) this.tint(a, 'hover'); this.wake();
    }
    this.renderer.domElement.style.cursor = plug ? 'crosshair' : k ? (k.kind === 'press' ? 'pointer' : 'grab') : a ? 'pointer' : 'default';
    const r = this.renderer.domElement.getBoundingClientRect();
    this.ui?.hover(plug ? { name: socketName(plug.id), hint: this.leadHeld ? 'Click to plug the other end in here' : 'Click, or drag to another socket, to plug in a lead', x: x - r.left, y: y - r.top } : k ? { name: k.label, hint: k.kind === 'turn' ? 'Drag right to turn it up, left to turn it down' : k.kind === 'slide' ? 'Drag to slide it' : 'Click to press', x: x - r.left, y: y - r.top } : a ? { name: a.name, hint: 'Click to select · double-click to look closely', x: x - r.left, y: y - r.top } : null);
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
    this.scene.add(stand(this.lib, x, y, z, rodX, BENCH));
  }
  /** A small bench display (timer, balance, meter) with a title and a reading, leaning back to be read. */
  protected readout(x: number, z: number, title: string, w = 0.17): Lcd & { box: THREE.Group } {
    const g = new THREE.Group(), h = w * 0.44, d = lcd(w * 0.86, h * 0.76, title); g.position.set(x, BENCH, z); this.scene.add(g);
    const c = new THREE.Group(); c.position.y = h / 2 + 0.004; c.rotation.x = -0.3; g.add(c); c.add(mesh(rbox(w, h, 0.034, 0.008, 4), plastic(0x33404c, 0.5), [0, 0, -0.017])); c.add(mesh(rbox(w * 0.92, h * 0.86, 0.004, 0.002, 2), plastic(0x12171b, 0.35), [0, 0, 0.0003])); d.mesh.position.z = 0.0027; c.add(d.mesh);
    g.add(mesh(rbox(w * 0.7, 0.008, 0.075, 0.003, 2), plastic(0x23292e, 0.7), [0, 0.004, -0.025])); return { ...d, box: g };
  }

  /** A metre rule: `length` m long, its top at (x, yTop, z); its zero mark is at the top, or at the bottom if `up`. */
  protected metreRule(x: number, yTop: number, z: number, length = 1.0, up = false) {
    const { tex, g } = this.canvas(128, 4096); tex.anisotropy = 8; g.scale(2, 2);
    g.fillStyle = '#eed9a0'; g.fillRect(0, 0, 64, 2048); for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(150,110,50,${0.03 + (i % 4) * 0.012})`; g.fillRect((i * 37) % 64, 0, 1 + (i % 3), 2048); } // boxwood grain
    g.fillStyle = '#1d2430'; g.font = 'bold 22px Arial';
    const mmMax = length * 1000, at = (mm: number) => ((up ? mmMax - mm : mm) / mmMax) * 2040 + 4;
    for (let mm = 0; mm <= mmMax; mm++) if (mm % 10) { const y = at(mm); g.fillRect(0, y - 0.35, mm % 5 ? 7 : 11, 0.7); }
    for (let mm = 0; mm <= mmMax; mm += 10) { const y = at(mm); const big = mm % 100 === 0; g.fillRect(0, y - 1, big ? 34 : mm % 50 === 0 ? 24 : 14, 2); if (big) g.fillText(String(mm / 10), 36, y + 8); }
    const face = this.mat(0xe4d3a2);
    const rule = new THREE.Mesh(new THREE.BoxGeometry(0.028, length, 0.005), [face, face, face, face, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), face]);
    rule.position.set(x, yTop - length / 2, z); this.scene.add(rule); return rule;
  }

  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener('mousedown', (e) => { if (e.button === 0 && this.grab(e.clientX, e.clientY, false)) return; this.down = true; this.press = { x: e.clientX, y: e.clientY, moved: false }; });
    window.addEventListener('mouseup', this.onUp); window.addEventListener('mousemove', this.onMove);
    el.addEventListener('mousemove', (e) => {
      if (this.busy) return;
      if (!this.down) { this.hoverAt(e.clientX, e.clientY); return; }
      if (this.press && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 6) this.press.moved = true;
      this.turn(e.movementX, e.movementY);
    });
    el.addEventListener('mouseleave', () => { if (this.hovered && this.hovered !== this.selected) this.tint(this.hovered, null); this.hovered = null; this.ui?.hover(null); this.wake(); });
    el.addEventListener('dblclick', (e) => { if (this.controls.under(e.clientX, e.clientY, false) || this.lead(e.clientX, e.clientY, false)) return; const a = this.pick(e.clientX, e.clientY); if (a) this.inspect(a.id); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
    let tapAt: { x: number; y: number; moved: boolean } | null = null;
    el.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; if (this.look.id >= 0) { this.controls.cancel(); this.leading = false; this.hands.release(); e.preventDefault(); return; } this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; tapAt = null; if (this.grab(t.clientX, t.clientY, true)) { e.preventDefault(); return; } tapAt = { x: t.clientX, y: t.clientY, moved: false }; e.preventDefault(); }, { passive: false });
    el.addEventListener('touchmove', (e) => { for (const t of Array.from(e.changedTouches)) if (t.identifier === this.look.id) { if (this.busy) { this.work(t.clientX, t.clientY); continue; } if (tapAt && Math.hypot(t.clientX - tapAt.x, t.clientY - tapAt.y) > 10) tapAt.moved = true; this.turn((t.clientX - this.look.x) * 1.5, (t.clientY - this.look.y) * 1.5); this.look.x = t.clientX; this.look.y = t.clientY; } e.preventDefault(); }, { passive: false });
    el.addEventListener('touchcancel', () => { this.controls.cancel(); this.leading = false; this.hands.release(); this.look.id = -1; tapAt = null; });
    el.addEventListener('touchend', (e) => { const mine = Array.from(e.changedTouches).find((t) => t.identifier === this.look.id); if (!mine) return; this.look.id = -1; if (this.busy) { this.letGo(mine.clientX, mine.clientY); e.preventDefault(); return; } if (tapAt && !tapAt.moved) this.tap(tapAt.x, tapAt.y); tapAt = null; e.preventDefault(); }, { passive: false });
  }
  private turn(dx: number, dy: number) { if (this.walker.on) { this.walker.look(dx * 0.004, dy * 0.004); this.wake(); return; } this.yaw = Math.max(-0.7, Math.min(0.7, this.yaw - dx * 0.003)); this.pitch = Math.max(-0.6, Math.min(0.3, this.pitch - dy * 0.003)); this.wake(); }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.picture.resize(); this.camera.aspect = w / h;
    this.camera.fov = this.view(w / h < 0.8).fov; this.camera.updateProjectionMatrix(); this.wake();
  }
  protected wake(ms = 400) { this.activeUntil = Math.max(this.activeUntil, performance.now() + ms); }

  private cameraAtRest() {
    if (this.walker.busy) return false; if (!this.cam || this.walker.on) return true;
    const home = this.view(this.camera.aspect < 0.8);
    const target = this.focusOn?.target ?? home.target; const dist = (this.focusOn?.dist ?? home.dist) * this.zoomK;
    return this.cam.target.distanceTo(target) < 1e-4 && Math.abs(this.cam.dist - dist) < 1e-4 && Math.abs(this.cam.az - (this.focusOn?.az ?? 0)) < 1e-4;
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    if (!this.stocked) { this.stocked = true; this.stockUp(); } // once the engine's first state has put everything in place
    const raw = this.lastT ? (now - this.lastT) / 1000 : 0, dt = Math.min(0.05, raw); this.lastT = now;
    const moving = this.animate(now) || (this.hands.busy && !this.hands.hidden);
    // Keep drawing until the camera has arrived: on a slow device a timer alone could stop it part-way.
    if (moving || now < this.activeUntil || !this.cameraAtRest()) {
      if (this.picture.pace(raw)) this.resize();
      // The camera eases towards the home view, or towards the piece being looked at closely.
      const home = this.view(this.camera.aspect < 0.8);
      const want = { target: this.focusOn?.target ?? home.target, dist: (this.focusOn?.dist ?? home.dist) * this.zoomK, lift: this.focusOn ? this.focusOn.dist * (this.focusOn.az && this.focusOn.dist > 1.5 ? 0.14 : 0.28) : home.lift ?? 0, az: this.focusOn?.az ?? 0 }; // look down a little at bench items
      const k = this.reducedMotion || !this.cam ? 1 : 1 - Math.exp(-9 * Math.min(0.25, Math.max(raw, 0.016))) /* real elapsed time: a slow device turns as fast, in fewer frames */;
      this.cam ??= { target: want.target.clone(), dist: want.dist, lift: want.lift, az: want.az };
      this.cam.target.lerp(want.target, k); this.cam.dist += (want.dist - this.cam.dist) * k; this.cam.lift += (want.lift - this.cam.lift) * k; this.cam.az += (want.az - this.cam.az) * k;
      if (Math.abs(want.az - this.cam.az) < 1e-4) this.cam.az = want.az;
      const { target, dist, lift } = this.cam, az = this.cam.az + this.yaw;
      this.camera.position.set(target.x + Math.sin(az) * dist, target.y + 0.05 + lift - Math.sin(this.pitch) * dist * 0.6, target.z + Math.cos(az) * dist);
      this.camera.lookAt(target); this.walker.update(raw);
      this.hands.hidden = !this.walker.on && !!this.focusOn && !this.hands.busy; this.hands.room = this.walker.room; this.hands.update(now, dt);
      this.picture.render(this.camera, raw, this.reducedMotion || this.controls.held !== null);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro?.disconnect(); window.removeEventListener('mouseup', this.onUp); window.removeEventListener('mousemove', this.onMove); this.controls.dispose(); this.walker.dispose();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach((x) => { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }); else { (mat as THREE.MeshStandardMaterial | undefined)?.map?.dispose(); mat?.dispose(); } });
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache(); disposeHandCache(); this.picture.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
