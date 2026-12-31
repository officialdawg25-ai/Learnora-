// The 3D first-person laboratory. It renders the engine's LabState and turns
// looking/clicking into pick targets. It never decides a scientific outcome:
// colours, volumes and displays all come from engine view functions.

import * as THREE from 'three';
import { stageProfile, type StageProfile } from '../../science/quality';
import { disposeContactShadow, disposeGeometryCache } from '../../science/stage/geometry';
import { MaterialLibrary } from '../../science/stage/materials';
import { buildLabRoom } from '../../science/stage/room';
import { clearTextureCache } from '../../science/stage/textures';
import { dress } from '../../science/stage/look';
import type { Pack } from '../engine/lab';
import { analogueValue, bubbling, buretteLevel, instrumentDisplay, vesselView } from '../engine/lab';
import type { Instance, LabAction, LabState } from '../engine/types';
import type { Target } from '../ui/affordances';
import { cupboard, fumeCupboard, safetyRack, sign, sink, stockCupboard, wasteCan, type Home } from './fittings';
import { grains, lumps } from './grains';
import { Bubbles, Flecks, Steam } from './liquids';
import { shelfOf, stockLabel } from './stock';
import { ahead, BENCH_FRONT, BENCH_X, BLOCKS, free, SLOT_STEP, SLOT_X, step } from './walk';
import { Controls, type Control } from '../../science/stage/control';
import { disposeTree, lead } from '../../science/stage/objects/parts';
import type { ShelfUnit } from '../../science/stage/store';
import { BURETTE, GLASS, STAND_BASE, SPAN, buildModel, contactShadow, heldLike, heightForVolume, lightPool, liquidGeometry, type ModelInfo } from './models';
import { LabPicture } from '../../science/stage/picture';
import { graspOf, type Grasp } from '../../science/stage/grasp';
import { disposeHandCache, HandRig, outlineOf } from '../../science/stage/hand';

const BENCH_TOP = 0.9;
const BENCH_Z = -0.6;
const EYE = 1.62;
const CELL: [number, number][] = [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.12], [0.14, 0.12], [0, 0]];
const REACH = 2.4;

interface ItemNode { inst: Instance; info: ModelInfo; root: THREE.Group; proxy: THREE.Mesh; shadow: THREE.Mesh | null; liquid: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> | null; solid: THREE.Object3D | null; liquidKey: string; ice: THREE.Object3D | null; bubbles: Bubbles | null; flecks: Flecks | null; steam: Steam | null; pool: ReturnType<typeof lightPool> | null; liquidH: number; box: THREE.Box3;
  /** The liquid on its way from what it was to what the engine now says it is. */ mix: { t: number; h0: number; c0: THREE.Color; o0: number; h1: number; c1: THREE.Color; o1: number } | null }

/** Items that feel the same in the hand: a jar and a bottle are both stock bottles, but not the same shape. */
const gripKey = (n: ItemNode) => `${n.inst.equipment} ${n.info.topY}`;

export type Gesture = 'pour' | 'swirl' | 'drop' | 'run';

export interface SceneCallbacks {
  onTarget: (t: Target, name: string | null) => void;
  onSelect: (t: Target) => void;
  onLockChange: (locked: boolean) => void;
  /** The device took the GPU context away (memory pressure); the item list still works. */
  onContextLost?: () => void;
  /** Whether an item may be picked up by dragging it (the workspace asks the engine's affordances). */
  canDrag?: (id: string) => boolean;
  /** A dragged item was released over a target (or over nothing). The workspace turns this into the
   *  same engine actions the action list offers, so a drag can never do what the menu could not. */
  onDrop?: (id: string, target: Target) => void;
  /** A control was worked by hand (a knob, a tap, a button): the same action the list offers. */
  onControl?: (action: LabAction) => void;
}

export class LabScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private items = new Map<string, ItemNode>();
  private pickables: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();
  private yaw = 0.12; private pitch = -0.5;
  private pos = new THREE.Vector3(-0.42, EYE, 0.42);
  private keys = new Set<string>();
  private touchMove = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
  private touchLook = { id: -1, x: 0, y: 0, moved: 0 };
  private mouse = { x: 0, y: 0, inside: false, down: false, dragged: 0 };
  /** An item being dragged: pending until the pointer moves a few pixels, then it follows the pointer. */
  private drag: { id: string; x0: number; y0: number; touch: number; active: boolean } | null = null;
  private dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BENCH_TOP);
  private hands: HandRig; private controls: Controls; private touchControl = -1;
  private store!: ShelfUnit; private homes: Map<string, Home> | null = null;
  private raf = 0; private last = 0;
  private state: LabState | null = null;
  private target: Target = null; private targetName: string | null = null;
  private gestures: { id: string; kind: Gesture; t: number }[] = [];
  private spill: THREE.Mesh; private shards: THREE.Group;
  private focus: { yaw: number; pitch: number } | null = null;
  private disposed = false;
  private highlight: THREE.BoxHelper | null = null;
  readonly reducedMotion: boolean;
  // Phone care: the scene is drawn only while something changes (input,
  // movement, gestures, bubbles, a new state) and for a moment after, so an
  // idle lab costs almost nothing. Resolution drops if frames are slow.
  private activeUntil = 0;
  private mouseMoved = false;
  private contextLost = false;
  private readonly profile: StageProfile; private readonly lib: MaterialLibrary;
  private picture: LabPicture;
  private falling: THREE.Mesh;

  constructor(private host: HTMLElement, private pack: Pack, private cb: SceneCallbacks) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // Resolution and antialiasing come from the learner's display-quality choice (Automatic: phones at
    // most 1.5× and no MSAA, 1× on low-memory devices; desktops up to 2× with antialiasing).
    this.profile = stageProfile();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: 'default' });
    this.lib = new MaterialLibrary(this.profile);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.profile.dprCap));
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; this.cb.onContextLost?.(); });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => { this.contextLost = false; this.wake(); });
    this.picture = new LabPicture(this.renderer, this.scene, this.profile, { benchY: BENCH_TOP, from: new THREE.Vector3(-0.3, BENCH_TOP + 0.35, BENCH_Z + 0.25) });
    this.renderer.domElement.className = 'chemlab-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', '3D laboratory view. Use the action panel or the item list to work without a mouse.');
    host.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.02, 40);
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.buildRoom();
    this.picture.capture(); this.picture.effects();
    this.hands = new HandRig(this.camera, this.reducedMotion, this.profile.quality === 'low' ? 0.0034 : 0.0026);
    const spillMat = new THREE.MeshStandardMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.55, roughness: 0.05 });
    this.spill = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), spillMat); this.spill.rotation.x = -Math.PI / 2; this.spill.position.set(-0.3, BENCH_TOP + 0.002, BENCH_Z + 0.15); this.spill.visible = false; this.scene.add(this.spill);
    this.shards = new THREE.Group();
    for (let k = 0; k < 9; k++) { const s = new THREE.Mesh(new THREE.TetrahedronGeometry(0.012 + (k % 3) * 0.006), GLASS); s.position.set(Math.cos(k * 2.1) * 0.09, 0.006, Math.sin(k * 1.7) * 0.07); s.rotation.set(k, k * 2, k * 3); this.shards.add(s); }
    this.shards.position.set(0.3, BENCH_TOP, BENCH_Z + 0.1); this.shards.visible = false; this.scene.add(this.shards);
    this.falling = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), dress(new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.6, roughness: 0.04, clearcoat: 1 }), { depth: true, glass: { edge: 0.8 } })); this.falling.visible = false; this.scene.add(this.falling);
    this.controls = new Controls(host, this.renderer.domElement, this.camera);
    this.bindInput();
    (this.renderer.domElement as HTMLCanvasElement & { labProbe?: unknown }).labProbe = { screenPoint: (id: string) => this.screenPoint(id), settled: () => this.focus === null, spot: () => ({ x: this.pos.x, z: this.pos.z, yaw: this.yaw }), held: () => { const gap = this.hands.gap(); return gap === null ? null : { gap }; }, control: (id: string) => { this.camera.updateMatrixWorld(); const c = this.controls.get(id); return c ? this.controls.screen(c) : null; }, shelf: (id: string) => this.homes?.has(id) ?? false, look: () => ({ ...this.picture.look(), steam: [...this.items.values()].filter((n) => n.steam).length }) };
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- room
  private buildRoom() {
    const s = this.scene;
    // The shared Science Labs room (src/science/stage/room.ts), fitted out for chemistry: walls, windows
    // and daylight, the oak bench with gas taps and sockets, reagent side bench, furniture, shadows. Its
    // bench front edge is at z = 0, so it is moved back to line up with this lab's bench (front edge at
    // BENCH_Z + 0.425). It is shorter than the room (walk.ts), so there is a way round it on every side.
    const before = new Set(s.children);
    const room = buildLabRoom(s, this.lib, this.profile, { bench: { x0: -BENCH_X, x1: BENCH_X }, board: [], fit: 'chemistry' });
    // Shadows for the whole chemistry bench (it is longer than the physics one), with a soft edge.
    // The key light is slightly cool to balance the warm light bounced off the oak: a white tile must look
    // white, because indicator colours are judged against it.
    room.lights.key.color.set(0xe9f0ff);
    const sc = room.lights.key.shadow; sc.camera.left = -2.5; sc.camera.right = 2.5; sc.camera.updateProjectionMatrix(); sc.radius = this.profile.softShadows ? 3 : 1.8;
    const dz = BENCH_Z + 0.425;
    for (const o of s.children) if (!before.has(o)) o.position.z += dz;
    // Sink in the counter under the right-hand window with the fume cupboard beside it; waste container at the left end of the bench.
    s.add(fumeCupboard(this.lib, 2.78, BENCH_TOP, -2.15), sink(2.0, BENCH_TOP, -2.02), wasteCan(-2.09, BENCH_TOP, BENCH_Z - 0.2));
    const can = contactShadow(0.27, 0.2, 0.7); can.position.set(-2.09, BENCH_TOP + 0.0015, BENCH_Z - 0.2); s.add(can);
    for (const [text, y, z, w, h] of [['Eyewash station', 1.7, 2.3, 0.4, 0.12], ['Safety equipment', 1.86, 0.75, 0.45, 0.1]] as const) { const m = sign(text, w, h, '#1b6b45'); m.position.set(3.588, y, z); m.rotation.y = -Math.PI / 2; s.add(m); }
    this.store = cupboard(this.lib, -3.6); s.add(this.store.group, safetyRack(this.lib, 3.6, 0.75));
    const cupProxy = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.0, 2.8), new THREE.MeshBasicMaterial()); cupProxy.position.set(-3.57, 1.05, 0.2); cupProxy.visible = false; cupProxy.userData.pick = { kind: 'storage' }; s.add(cupProxy); this.pickables.push(cupProxy);
    // Bench slots (invisible pick zones for putting things down).
    for (let i = 0; i < 8; i++) {
      const zone = new THREE.Mesh(new THREE.BoxGeometry(SLOT_STEP - 0.02, 0.01, 0.7), new THREE.MeshBasicMaterial()); zone.position.set(SLOT_X(i), BENCH_TOP + 0.005, BENCH_Z + 0.02); zone.visible = false;
      zone.userData.pick = { kind: 'slot', slot: `B${i + 1}` }; s.add(zone); this.pickables.push(zone);
      const tag = sign(`B${i + 1}`, 0.06, 0.03, '#3a4048', 256); tag.position.set(SLOT_X(i), BENCH_TOP + 0.001, BENCH_Z + 0.37); tag.rotation.x = -Math.PI / 2; s.add(tag);
    }
  }

  // ---------------------------------------------------------------- state
  setState(state: LabState) {
    this.state = state; this.wake();
    for (const inst of Object.values(state.instances)) {
      let node = this.items.get(inst.id);
      if (!node) node = this.createItem(inst);
      node.inst = inst;
    }
    if (!this.homes) { this.stockUp(state); this.later = window.setTimeout(() => this.getReady(), 1200); }
    this.layout(state);
    this.spill.visible = state.spills > 0;
    this.shards.visible = Object.values(state.instances).some((i) => i.location.kind === 'broken');
    const gloves = state.ppe.includes('gloves'); const coat = state.ppe.includes('coat');
    for (const h of [this.hands.left, this.hands.right]) { h.skin.color.set(gloves ? 0x4a7bd8 : 0xa8775a); h.sleeve.color.set(coat ? 0xf2f2ef : 0x3c4a5d); }
  }

  private createItem(inst: Instance): ItemNode {
    const sub = inst.stock ? this.pack.substances[inst.stock] : undefined;
    const info = buildModel(inst.equipment, sub ? stockLabel(sub) : undefined);
    const root = info.group; root.userData.id = inst.id;
    const box = new THREE.Box3().setFromObject(root); const size = box.getSize(new THREE.Vector3()); const centre = box.getCenter(new THREE.Vector3());
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(Math.max(size.x, 0.05) + 0.02, Math.max(size.y, 0.03) + 0.02, Math.max(size.z, 0.05) + 0.02), new THREE.MeshBasicMaterial());
    proxy.position.copy(centre); proxy.visible = false; proxy.userData.pick = { kind: 'instance', id: inst.id };
    root.add(proxy); this.pickables.push(proxy);
    // Grounding shadow for things that stand on a surface.
    const def = this.pack.equipment[inst.equipment];
    const shadow = def?.freeStanding && size.y > 0.005 ? contactShadow(Math.max(size.x, 0.04) * 1.5, Math.max(size.z, 0.04) * 1.5, info.profile && !info.opaque ? 0.45 : 0.8) : null; // clear glass lets most light through
    if (shadow) root.add(shadow);
    // Opaque parts cast real shadows when the quality profile has them; glass and liquids do not (a
    // transparent surface would cast a solid shadow), they keep the soft contact shadow.
    if (this.profile.shadowMap) root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; const mt = m.material as THREE.Material; m.castShadow = !mt.transparent; m.receiveShadow = true; });
    this.scene.add(root);
    const node: ItemNode = { inst, info, root, proxy, shadow, liquid: null, solid: null, liquidKey: '', ice: null, bubbles: null, flecks: null, steam: null, pool: null, liquidH: 0, box: box.clone(), mix: null };
    this.items.set(inst.id, node); this.addControl(inst, info);
    return node;
  }

  /** Every item of this practical gets one fixed place in the cupboard, so it is always found where it belongs. */
  private stockUp(state: LabState) {
    const all = [...this.items.values()].map((n) => ({ id: n.inst.id, shelf: shelfOf(this.pack.equipment[n.inst.equipment], n.inst.stock ? this.pack.substances[n.inst.stock] : undefined), box: n.box, lay: ['thermometer', 'pipette-25'].includes(n.inst.equipment) }));
    this.homes = stockCupboard(this.store, this.scene, `For this practical: ${this.pack.experiments[state.experimentId]?.title ?? 'apparatus and chemicals'}`, all);
    for (const n of this.items.values()) { const e = n.inst.equipment; if (e === 'goggles' || e === 'gloves' || e === 'lab-coat') this.homes.set(n.inst.id, { at: e === 'lab-coat' ? new THREE.Vector3(3.535, 1.025, 1.17) : new THREE.Vector3(3.5, 1.102, e === 'goggles' ? 0.33 : 0.6), ry: -Math.PI / 2, rz: 0 }); }
  }
  /** What can be worked by hand on this item. The value always comes from the engine, and letting go asks for an action. */
  private addControl(inst: Instance, info: ModelInfo) {
    const part = info.hold; if (!part) return; const id = inst.id, now = () => this.state?.instances[id], act = (a: LabAction) => this.cb.onControl?.(a), benched = () => now()?.location.kind === 'bench';
    const c: Omit<Control, 'kind' | 'label' | 'min' | 'max' | 'step' | 'value' | 'commit'> = { id, at: () => part.getWorldPosition(new THREE.Vector3()), ready: benched, size: 0.018 };
    if (inst.equipment === 'hotplate') this.controls.add({ ...c, kind: 'turn', label: 'Heat', min: 0, max: 6, step: 1, value: () => now()?.power ?? 0, show: info.gauge, format: (v) => (v ? String(v) : '0 (off)'), commit: (v) => act({ type: 'hotplate', instrument: id, setting: v }) });
    if (inst.equipment === 'boyle-apparatus') this.controls.add({ ...c, size: 0.03, kind: 'slide', label: 'Volume', min: 20, max: 60, step: 0.5, value: () => now()?.plungerMl ?? 60, show: info.gauge, along: info.along, format: (v) => `${v.toFixed(1)} mL`, commit: (v) => act({ type: 'set-syringe', instrument: id, volumeMl: v }) });
    if (inst.equipment === 'balance') this.controls.add({ ...c, size: 0.022, kind: 'press', label: 'Tare', min: 0, max: 1, step: 1, value: () => 0, commit: () => act({ type: 'tare', balance: id }) });
    // The red button starts it; once running, the button takes a reading, so a timing is never lost to a stray tap.
    if (inst.equipment === 'stopwatch') this.controls.add({ ...c, size: 0.01, kind: 'press', label: 'Start', min: 0, max: 1, step: 1, value: () => 0, commit: () => act(now()?.timerStartS === undefined ? { type: 'start-timer', instrument: id } : { type: 'read', instrument: id, eyeOffset: 0 }) });
    if (inst.equipment === 'burette-50') this.controls.add({ ...c, size: 0.014, kind: 'turn', label: 'Run in', min: 0, max: 10, step: 0.1, value: () => 0, show: (v) => { part.rotation.x = Math.PI / 2 - Math.min(1, v / 2) * (Math.PI / 2); }, format: (v) => `${v.toFixed(1)} mL`, ready: () => now()?.location.kind === 'in-clamp' && (now()?.vessel?.volumeMl ?? 0) > 0, commit: (v) => { part.rotation.x = Math.PI / 2; act({ type: 'burette-run', burette: id, volumeMl: v }); } });
  }

  /** World placement from engine locations. */
  private layout(state: LabState) {
    const placed = new Map<string, THREE.Vector3>();
    const slotCount = new Map<string, number>();
    const all = Object.values(state.instances);
    const resolve = (inst: Instance, depth = 0): THREE.Vector3 => {
      const cached = placed.get(inst.id); if (cached) return cached;
      const L = inst.location; let p = new THREE.Vector3();
      const node = this.items.get(inst.id)!;
      if (depth > 6) return p;
      switch (L.kind) {
        case 'storage': { p.copy(this.homes!.get(inst.id)?.at ?? new THREE.Vector3(0, -10, 0)); break; }
        case 'bench': {
          const i = Math.max(0, Number(L.slot.slice(1)) - 1);
          const br = all.find((o) => o.location.kind === 'bridge' && (o.location.a === inst.id || o.location.b === inst.id));
          if (br && br.location.kind === 'bridge') { p.set(SLOT_X(i) + (br.location.a === inst.id ? -0.065 : 0.065), BENCH_TOP, BENCH_Z + 0.05); break; }
          const n = slotCount.get(L.slot) ?? 0; slotCount.set(L.slot, n + 1);
          const [dx, dz] = CELL[Math.min(n, CELL.length - 1)]; p.set(SLOT_X(i) + dx, BENCH_TOP, BENCH_Z + dz); break;
        }
        case 'on-stand': { const st = state.instances[L.stand]; p = resolve(st, depth + 1).clone().add(new THREE.Vector3(0, 0.6, -0.06)); break; }
        case 'in-clamp': { const cl = state.instances[L.clamp]; p = resolve(cl, depth + 1).clone().add(new THREE.Vector3(0, -0.42, 0.1)); break; }
        case 'under': {
          const b = state.instances[L.burette]; const bp = resolve(b, depth + 1);
          const tile = all.find((o) => o.location.kind === 'under' && o.location.burette === b.id && o.equipment === 'white-tile');
          const onTile = STAND_BASE + (tile && tile.id !== inst.id ? 0.008 : 0);
          p.set(bp.x, BENCH_TOP + onTile, bp.z); break;
        }
        case 'in-top': {
          const v = state.instances[L.vessel]; const vp = resolve(v, depth + 1); const vn = this.items.get(v.id)!;
          const e = inst.equipment;
          if (e === 'thermometer') p = vp.clone().add(new THREE.Vector3(0.012, 0.008, 0));
          else if (e === 'zinc-electrode' || e === 'copper-electrode') p = vp.clone().add(new THREE.Vector3(-0.008, 0.006, 0));
          else if (e === 'gas-syringe-100') p = vp.clone().add(new THREE.Vector3(0.07, vn.info.topY + 0.07, 0));
          else if (e === 'ph-meter') p = vp.clone().add(new THREE.Vector3(0.12, 0, 0)).setY(BENCH_TOP);
          else p = vp.clone().add(new THREE.Vector3(0, vn.info.topY, 0));
          break;
        }
        case 'on-hotplate': { const hp = state.instances[L.hotplate]; p = resolve(hp, depth + 1).clone().add(new THREE.Vector3(0, 0.08, -0.01)); break; }
        case 'bridge': {
          const a = resolve(state.instances[L.a], depth + 1), b = resolve(state.instances[L.b], depth + 1);
          const ta = this.items.get(L.a)!.info.topY, tb = this.items.get(L.b)!.info.topY;
          p = a.clone().add(b).multiplyScalar(0.5); p.y = Math.max(a.y + ta, b.y + tb) - 0.06; break;
        }
        case 'on-balance': { const bal = state.instances[L.balance]; p = resolve(bal, depth + 1).clone().add(new THREE.Vector3(0, 0.088, -0.02)); break; }
        default: p.set(0, -10, 0);
      }
      placed.set(inst.id, p);
      void node; return p;
    };
    let holding: Grasp | null = null;
    for (const inst of all) {
      const node = this.items.get(inst.id)!;
      const L = inst.location;
      if (L.kind === 'hand') {
        if (node.root.parent !== this.hands.right.grip) this.hands.right.grip.add(node.root);
        node.root.position.set(0, 0, 0); node.root.visible = true; node.info.span?.(SPAN); const g = this.gripOf(node); holding = g; node.root.quaternion.copy(g.turn);
      } else {
        if (node.root.parent !== this.scene) this.scene.add(node.root);
        const p = resolve(inst); node.root.position.copy(p); const home = L.kind === 'storage' ? this.homes!.get(inst.id) : undefined; node.root.rotation.set(0, home?.ry ?? 0, home?.rz ?? 0, 'YXZ');
        node.info.dip?.(L.kind === 'in-top' ? resolve(state.instances[L.vessel]).clone().sub(p).add(new THREE.Vector3(0, 0.012, 0)) : null);
        if (L.kind === 'bridge' && node.info.span) {
          const a = resolve(state.instances[L.a]), b = resolve(state.instances[L.b]);
          node.info.span(Math.hypot(b.x - a.x, b.z - a.z)); node.root.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        }
        else node.info.span?.(SPAN);
        node.root.visible = L.kind !== 'worn' && L.kind !== 'broken';
      }
      if (node.info.rest) node.info.rest.visible = L.kind !== 'hand';
      if (node.shadow) node.shadow.visible = L.kind !== 'hand' && L.kind !== 'in-top' && L.kind !== 'in-clamp' && L.kind !== 'on-stand';
      this.updateLiquid(node, state);
      if (node.pool) node.pool.visible = !!node.shadow?.visible;
      this.picture.reflect(node.root);
      if (node.info.display) { const text = instrumentDisplay(this.pack, state, inst.id); if (text) node.info.display.show(text); }
      if (node.info.gauge && this.controls.held?.id !== inst.id) { const v = analogueValue(state, inst.id); if (v !== null) node.info.gauge(v); }
    }
    this.updateLeads(state);
    this.hands.held = holding;
  }
  private girth(p: [number, number][], y: number) { let r = p[0][0]; for (const [q, h] of p) if (h <= y) r = q; return r + 0.002; }

  private grips = new Map<string, Grasp & { turn: THREE.Quaternion }>();
  /** How this item is held: worked out once from its own glass and plastic, without what is in it. */
  private gripOf(n: ItemNode) {
    const kind = gripKey(n); let g = this.grips.get(kind);
    if (!g) {
      const aside = [n.info.rest, n.shadow, n.pool, n.liquid, n.solid, n.ice, n.bubbles?.mesh, n.flecks?.group, n.steam?.group].filter((o) => !!o) as THREE.Object3D[], was = aside.map((o) => o.visible);
      for (const o of aside) o.visible = false; const how = heldLike(n.inst.equipment); g = { ...graspOf(kind, outlineOf(n.root, how.turn), how), turn: how.turn }; aside.forEach((o, i) => { o.visible = was[i]; }); this.grips.set(kind, g);
    }
    return g;
  }

  /** Works the grips out one by one while nothing else is happening, before the learner needs them. */
  private getReady() {
    const n = [...this.items.values()].find((q) => !this.primed.has(gripKey(q)) && q.inst.location.kind === 'storage' && this.pack.equipment[q.inst.equipment]?.category !== 'safety'); if (this.disposed || !n) return;
    if (this.drag || this.controls.held || this.keys.size || this.mouse.down || this.focus || this.gestures.length) { this.later = window.setTimeout(() => this.getReady(), 600); return; }
    if (!this.grips.has(gripKey(n))) this.gripOf(n); else { this.hands.right.ready(this.gripOf(n)); this.primed.add(gripKey(n)); }
    this.later = window.setTimeout(() => this.getReady(), 250);
  }
  private later = 0; private primed = new Set<string>();

  private leads: THREE.Group[] = [];
  /** Test leads: plugged into the meter's sockets and clipped to the tops of the electrodes. */
  private updateLeads(state: LabState) {
    for (const l of this.leads) disposeTree(l); this.leads = [];
    for (const m of Object.values(state.instances)) {
      const mn = this.items.get(m.id); if (m.equipment !== 'voltmeter' || !m.leads || !mn?.info.sockets) continue;
      mn.root.updateMatrixWorld(true);
      for (const [eid, colour, end] of [[m.leads.red, 0xc62a20, 'red'], [m.leads.black, 0x1a1c1e, 'black']] as const) {
        const en = this.items.get(eid); if (!en) continue; const b = en.root.position.clone().add(new THREE.Vector3(0, en.info.topY - 0.004, 0));
        const from = mn.root.localToWorld(mn.info.sockets[end].clone()), far = from.distanceTo(b) > 0.35; // a long lead lies on the bench, a short one arches over
        const l = lead(from, b, colour, { clip: true, floor: BENCH_TOP, sag: far ? -1 : 0.03, out: new THREE.Vector3(0, 0, far ? (end === 'red' ? 0.16 : 0.11) : 0) }); this.scene.add(l); this.leads.push(l);
      }
    }
  }

  private updateLiquid(node: ItemNode, state: LabState) {
    const { inst, info } = node;
    if (!info.profile || !inst.vessel) return;
    const view = vesselView(this.pack, state, inst.id);
    if (!view) return;
    let h: number;
    if (inst.equipment === 'burette-50') {
      const level = buretteLevel(this.pack, state, inst.id);
      h = level === null || view.volumeMl <= 0 ? 0 : BURETTE.tipToFifty + ((50 - Math.min(Math.max(level, -4), 50)) / 50) * (BURETTE.tipToZero - BURETTE.tipToFifty);
    } else if (info.fixedFill !== undefined && inst.stock) {
      const sub = this.pack.substances[inst.stock];
      h = sub.form === 'solid' ? 0 : info.profile[info.profile.length - 1][1] * info.fixedFill;
    } else h = heightForVolume(info.profile, view.volumeMl);
    const c = view.colour; const solidG = view.solidG;
    const key = `${h.toFixed(4)}|${c.rgb.join(',')}|${c.alpha.toFixed(3)}|${solidG.toFixed(3)}|${inst.stock ?? ''}|${view.iceG.toFixed(1)}|${view.boiling || view.effervescing ? bubbling(state, inst.id).toFixed(1) : ''}|${view.precipitate?.g.toFixed(4) ?? ''}`;
    const from = node.liquid && !this.reducedMotion && node.liquidKey ? { h: node.liquidH, c: node.liquid.material.color.clone(), o: node.liquid.material.opacity } : null;
    node.liquidH = h;
    if (key === node.liquidKey) return;
    node.liquidKey = key;
    if (node.liquid) { node.root.remove(node.liquid); node.liquid.geometry.dispose(); node.liquid.material.dispose(); node.liquid = null; node.mix = null; }
    const geo = liquidGeometry(info.profile, h);
    if (geo) {
      // A clear solution must look clear (cloudy means a precipitate): almost no body colour, seen by its
      // surface, edges and reflections. A coloured one takes its hue from the engine from the faintest tint on,
      // and its density from the engine's opacity. Narrow or opaque vessels are drawn a little denser to be readable.
      const clear = c.name === 'colourless' || c.alpha < 0.02;
      const tint = inst.stock ? stockLabel(this.pack.substances[inst.stock]).tint : undefined; // an indicator in its own bottle
      const ind = new THREE.Color().setRGB(c.rgb[0] / 255, c.rgb[1] / 255, c.rgb[2] / 255, THREE.SRGBColorSpace); // the engine's colours are screen (sRGB) values
      const col = tint !== undefined ? new THREE.Color(tint) : clear ? new THREE.Color(0.5, 0.66, 0.74) : new THREE.Color(0.5, 0.66, 0.74).lerp(ind, Math.min(1, c.alpha * 6));
      const floor = inst.equipment === 'burette-50' || inst.equipment === 'pipette-25' || info.opaque ? 0.45 : view.precipitate ? 0.8 : 0.1;
      const opacity = tint !== undefined ? 0.85 : clear ? floor : Math.min(0.97, Math.max(floor, 0.1 + 0.88 * Math.pow(c.alpha, 0.7)));
      const m = new THREE.Mesh(geo, dress(new THREE.MeshPhysicalMaterial({ color: col, transparent: true, opacity, roughness: 0.04, clearcoat: 0.6, ior: 1.33, envMapIntensity: 1, depthWrite: false }), { depth: true, glass: { edge: clear ? 0.42 : Math.max(0.42, opacity), tint: 0xc4d3da } }));
      m.renderOrder = 2; node.root.add(m); node.liquid = m;
      if (from && (Math.abs(from.h - h) > 0.0004 || Math.abs(from.o - opacity) > 0.01 || from.c.getHex() !== col.getHex())) { node.mix = { t: 0, h0: from.h, c0: from.c, o0: from.o, h1: h, c1: col.clone(), o1: opacity }; this.wake(1400); }
    }
    if (node.shadow && !info.opaque) {
      if (!node.pool) { node.pool = lightPool(); node.root.add(node.pool); }
      // Falls away from the ceiling key light (from the left and front), further the deeper the liquid.
      const r = info.profile[0][0]; node.pool.scale.set(r * 2.6, r * 2.6 + h * 0.8, 1); node.pool.rotation.z = -0.54; node.pool.position.set(r * 0.5 + h * 0.26, 0.0019, -r * 0.8 - h * 0.43);
      node.pool.material.color.setRGB(c.rgb[0] / 255, c.rgb[1] / 255, c.rgb[2] / 255, THREE.SRGBColorSpace); if (c.alpha < 0.2) node.pool.material.color.setRGB(1, 1, 1);
      node.pool.material.opacity = geo ? (c.alpha < 0.2 ? 0.16 : 0.42 * c.alpha) : 0;
    }
    const drop = (o: THREE.Object3D | null) => { if (o) disposeTree(o); return null; };
    node.ice = drop(node.ice);
    const jar = !!inst.stock && ['solid', 'ice'].includes(this.pack.substances[inst.stock].form); // its contents are part of the model
    if (view.iceG > 0.5 && !jar) {
      // Broken ice packs loosely (about half air), so its height is that of twice its volume; in water it floats just proud of the surface.
      const deep = heightForVolume(info.profile, (view.iceG / 0.917) * 1.9), p = info.profile, floats = h > 0.004, top = floats ? h + 0.006 : Math.max(deep, 0.012), low = Math.max(p[0][1], floats ? h - deep * 0.75 : p[0][1]);
      const n = Math.round(Math.min(110, Math.max(3, view.iceG / 1.15))); node.ice = lumps('ice', n, 0.0068, (k, q) => { const y = Math.max(p[0][1] + 0.006, low + (top - low) * ((k + q(8)) / n)), r = Math.max(0.004, this.girth(p, y) - 0.0095); return new THREE.Vector3(Math.cos(k * 2.4) * r * Math.sqrt(q(6)), y - 0.002, Math.sin(k * 2.4) * r * Math.sqrt(q(6))); });
      node.root.add(node.ice);
    }
    // Bubbles, precipitate and vapour appear only when, and as strongly as, the engine says.
    const vigour = view.boiling || view.effervescing ? bubbling(state, inst.id) : 0;
    if (node.bubbles) { node.root.remove(node.bubbles.mesh); node.bubbles.dispose(); node.bubbles = null; }
    if ((view.boiling || view.effervescing) && h > 0.006) { node.bubbles = new Bubbles(info.profile, view.boiling, vigour, h, view.boiling ? 1 : 0.006 + Math.cbrt(solidG) * 0.009); node.root.add(node.bubbles.mesh); }
    if (node.flecks) { node.root.remove(node.flecks.group); node.flecks.dispose(); node.flecks = null; }
    if (view.precipitate && h > 0.004) { node.flecks = new Flecks(info.profile, h, view.precipitate.g, view.precipitate.rgb); node.root.add(node.flecks.group); }
    if (view.boiling && !node.steam) { node.steam = new Steam(info, this.steamTexture()); node.root.add(node.steam.group); }
    else if (!view.boiling && node.steam) { node.root.remove(node.steam.group); node.steam.dispose(); node.steam = null; }
    if (node.steam) node.steam.vigour = vigour;
    node.solid = drop(node.solid);
    const dry = view.precipitate && h <= 0.004 ? view.precipitate.g : 0;
    if (!jar && solidG + dry > 0.001) {
      const id = solidG > 0.001 ? Object.entries(inst.vessel.solidsG).sort((a, b) => b[1] - a[1])[0][0] : 'precipitate', g = solidG + dry, floor = info.profile[0];
      // A heap of the mass the engine gives, at about 1.5 g per mL loose: a low mound, wider the more there is.
      const ml = g / 1.5, r = Math.min(Math.max(0.004, this.girth(info.profile, floor[1] + 0.004) - 0.004), 0.009 * Math.cbrt(Math.max(0.05, ml)) + 0.002), mound = grains(id, r, Math.min(0.03, Math.max(0.0012, (ml * 1e-6 * 2) / (Math.PI * r * r))), 1);
      mound.position.y = floor[1] + 0.0006; node.root.add(mound); node.solid = mound;
    }
  }

  private steamTex: THREE.CanvasTexture | null = null;
  private steamTexture() {
    if (!this.steamTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
      for (let k = 0; k < 9; k++) { const x = 32 + Math.cos(k * 2.4) * k * 1.6, y = 32 + Math.sin(k * 2.4) * k * 1.6, q = g.createRadialGradient(x, y, 0, x, y, 16); q.addColorStop(0, 'rgba(255,255,255,0.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }
      this.steamTex = new THREE.CanvasTexture(c);
    }
    return this.steamTex;
  }
  /** Liquid settling to its new level and colour after something was added: from one engine state to the next, never beyond. */
  private mixStep(n: ItemNode, dt: number) {
    const m = n.mix; if (!m || !n.liquid) return; m.t = Math.min(1, m.t + dt / 0.9); const k = m.t * m.t * (3 - 2 * m.t), geo = n.info.profile && liquidGeometry(n.info.profile, m.h0 + (m.h1 - m.h0) * k);
    if (geo && Math.abs(m.h1 - m.h0) > 0.0002) { n.liquid.geometry.dispose(); n.liquid.geometry = geo; } else geo?.dispose();
    n.liquid.material.color.lerpColors(m.c0, m.c1, k); n.liquid.material.opacity = m.o0 + (m.o1 - m.o0) * k; if (m.t >= 1) n.mix = null;
  }

  /** Brief visual gesture; purely cosmetic. */
  gesture(kind: Gesture, id: string) { if (!this.reducedMotion) this.gestures.push({ id, kind, t: 0 }); this.wake(); }

  /** Keep drawing for a short while (after input or a change in the scene). */
  wake(ms = 1500) { this.activeUntil = Math.max(this.activeUntil, performance.now() + ms); }

  /** Turn the view towards an item (keyboard and screen-reader path). */
  lookAt(id: string) {
    const node = this.items.get(id); if (!node) return;
    this.mouseMoved = false;
    const wp = node.root.getWorldPosition(new THREE.Vector3()); wp.y += node.info.topY * 0.5;
    const d = wp.sub(this.pos);
    const flat = Math.hypot(d.x, d.z);
    // Walk up to the item: about arm's length, so it is large but the neighbouring bench positions stay in
    // view for dragging (a portrait phone has a narrow field of view, so it stands a little further back).
    const stand = this.camera.aspect < 0.8 ? 0.72 : 0.68;
    if (flat > stand + 0.1) { const k = (flat - stand) / flat; const x = this.pos.x + d.x * k, z = this.pos.z + d.z * k, b = BLOCKS[0], over = x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1; const p = free({ x, z: over ? BENCH_FRONT + b.keep : z }); this.pos.x = p.x; this.pos.z = p.z; } // never on top of the bench: in front of it
    const d2 = node.root.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, node.info.topY * 0.5, 0)).sub(this.pos);
    this.focus = { yaw: Math.atan2(-d2.x, -d2.z), pitch: Math.atan2(d2.y, Math.hypot(d2.x, d2.z)) };
    this.setTarget({ kind: 'instance', id }, null);
    this.wake();
  }

  // ---------------------------------------------------------------- input
  private bindInput() {
    const el = this.renderer.domElement;
    const onKey = (e: KeyboardEvent, down: boolean) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
      this.wake();
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'q', 'e'].includes(k)) { if (down) this.keys.add(k); else this.keys.delete(k); }
    };
    const kd = (e: KeyboardEvent) => onKey(e, true), ku = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const blur = () => this.keys.clear(); window.addEventListener('blur', blur);
    el.addEventListener('click', () => {
      if (this.mouse.dragged > 6) return;
      if (this.mouse.dragged < 0) { this.mouse.dragged = 0; return; } // a drag just ended
      if (document.pointerLockElement === el) { this.cb.onSelect(this.target); return; }
      this.pickAt(this.mouse.x, this.mouse.y); this.cb.onSelect(this.target);
    });
    el.addEventListener('dblclick', () => { if (document.pointerLockElement !== el) el.requestPointerLock?.(); });
    const lockChange = () => this.cb.onLockChange(document.pointerLockElement === el);
    document.addEventListener('pointerlockchange', lockChange);
    el.addEventListener('mousemove', (e) => {
      const r = el.getBoundingClientRect(); this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top; this.mouse.inside = true; this.mouseMoved = true; this.wake();
      if (document.pointerLockElement === el) { this.look(e.movementX, e.movementY); return; }
      if (this.controls.held) return;
      el.style.cursor = this.controls.under(e.clientX, e.clientY, false) ? 'grab' : '';
      if (this.drag) { this.moveDrag(this.mouse.x, this.mouse.y); return; }
      if (this.mouse.down) { this.mouse.dragged += Math.abs(e.movementX) + Math.abs(e.movementY); this.look(e.movementX, e.movementY); }
    });
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const r = el.getBoundingClientRect();
      if (document.pointerLockElement !== el && this.grab(e.clientX, e.clientY, false)) return;
      if (document.pointerLockElement !== el && this.beginDrag(e.clientX - r.left, e.clientY - r.top, -1)) return;
      this.mouse.down = true; this.mouse.dragged = 0;
    });
    const slide = (e: MouseEvent) => { if (this.controls.held && this.touchControl < 0) this.work(e.clientX, e.clientY); }; window.addEventListener('mousemove', slide);
    const mouseUp = () => { this.mouse.down = false; if (this.controls.held && this.touchControl < 0) { this.mouse.dragged = this.letGo() ? -1 : 0; return; } if (this.drag && this.drag.touch === -1) { if (this.endDrag()) this.mouse.dragged = -1; } };
    window.addEventListener('mouseup', mouseUp);
    el.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    el.addEventListener('touchstart', (e) => {
      const r = el.getBoundingClientRect(); this.wake();
      for (const t of Array.from(e.changedTouches)) {
        const x = t.clientX - r.left;
        if (this.controls.held) { this.controls.cancel(); this.hands.release(); this.touchControl = -1; } // a second finger: nothing is set
        else if (!this.drag && this.grab(t.clientX, t.clientY, true)) { this.touchControl = t.identifier; continue; }
        if (!this.drag && this.beginDrag(x, t.clientY - r.top, t.identifier)) continue;
        if (x < r.width * 0.4 && this.touchMove.id < 0) this.touchMove = { id: t.identifier, x0: t.clientX, y0: t.clientY, dx: 0, dy: 0 };
        else if (this.touchLook.id < 0) this.touchLook = { id: t.identifier, x: t.clientX, y: t.clientY, moved: 0 };
      }
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      this.wake();
      const r = el.getBoundingClientRect();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchControl) { this.work(t.clientX, t.clientY); continue; }
        if (this.drag && t.identifier === this.drag.touch) { this.moveDrag(t.clientX - r.left, t.clientY - r.top); continue; }
        if (t.identifier === this.touchMove.id) { this.touchMove.dx = t.clientX - this.touchMove.x0; this.touchMove.dy = t.clientY - this.touchMove.y0; }
        if (t.identifier === this.touchLook.id) { const dx = t.clientX - this.touchLook.x, dy = t.clientY - this.touchLook.y; this.touchLook.moved += Math.abs(dx) + Math.abs(dy); this.look(dx * 1.6, dy * 1.6); this.touchLook.x = t.clientX; this.touchLook.y = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      const r = el.getBoundingClientRect();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.touchControl) { this.touchControl = -1; if (e.type === 'touchcancel') { this.controls.cancel(); this.hands.release(); } else if (!this.letGo()) { this.pickAt(t.clientX - r.left, t.clientY - r.top); this.cb.onSelect(this.target); } continue; }
        if (this.drag && t.identifier === this.drag.touch) {
          const wasTap = !this.drag.active;
          if (!this.endDrag() && wasTap) { this.pickAt(t.clientX - r.left, t.clientY - r.top); this.cb.onSelect(this.target); }
          continue;
        }
        if (t.identifier === this.touchMove.id) this.touchMove = { id: -1, x0: 0, y0: 0, dx: 0, dy: 0 };
        if (t.identifier === this.touchLook.id) {
          if (this.touchLook.moved < 10) { this.pickAt(t.clientX - r.left, t.clientY - r.top); this.cb.onSelect(this.target); }
          this.touchLook = { id: -1, x: 0, y: 0, moved: 0 };
        }
      }
    };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    const ro = new ResizeObserver(() => this.resize()); ro.observe(this.host);
    this.unbind = () => { window.removeEventListener('mousemove', slide); window.removeEventListener('mouseup', mouseUp); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); document.removeEventListener('pointerlockchange', lockChange); ro.disconnect(); };
  }
  private unbind: () => void = () => {};

  /** Takes hold of a knob, tap or button under the pointer. */
  private grab(x: number, y: number, touch: boolean): boolean {
    this.camera.updateMatrixWorld(); const c = this.controls.under(x, y, touch); if (!c || !this.cb.onControl || c.at().distanceTo(this.pos) > REACH) return false;
    this.focus = null; this.controls.grab(c, x, y); this.hands.reach(c.at()); this.wake(); return true;
  }
  private work(x: number, y: number) {
    const r = this.renderer.domElement.getBoundingClientRect(), c = this.controls.held; if (!c) return;
    this.controls.drag(x, y, () => { this.raycaster.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.camera); return this.raycaster.ray; });
    this.hands.reach(c.at()); this.hands.turn(this.controls.twist); this.wake();
  }
  /** Lets go. True if the control was worked; false if it was only touched, so the item is selected instead. */
  private letGo(): boolean { this.mouseMoved = false; const c = this.controls.held, used = this.controls.drop(); this.hands.release(); if (used && c) this.setTarget({ kind: 'instance', id: c.id }, null); this.wake(); return used; }

  private look(dx: number, dy: number) {
    this.focus = null;
    this.yaw -= dx * 0.0028; this.pitch -= dy * 0.0028;
    this.pitch = Math.max(-1.35, Math.min(1.2, this.pitch));
  }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); this.picture.resize(); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.wake();
  }

  private pickAt(x: number, y: number) {
    const el = this.renderer.domElement;
    const ndc = new THREE.Vector2((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera); this.applyPick();
  }

  /** The pick target under a screen point, skipping one item (the one being dragged). */
  private targetAt(x: number, y: number, skip: string | null): Target {
    const el = this.renderer.domElement;
    this.raycaster.setFromCamera(new THREE.Vector2((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1), this.camera);
    this.raycaster.far = REACH;
    for (const h of this.raycaster.intersectObjects(this.pickables, false)) {
      const p = h.object.userData.pick as Target | undefined; if (!p) continue;
      if (p.kind === 'instance') {
        if (p.id === skip) continue;
        const inst = this.state?.instances[p.id];
        if (!inst || inst.location.kind === 'hand' || inst.location.kind === 'worn' || inst.location.kind === 'broken') continue;
      }
      return p;
    }
    return null;
  }

  private beginDrag(x: number, y: number, touch: number): boolean {
    if (!this.cb.canDrag || !this.state) return false;
    const t = this.targetAt(x, y, null);
    if (t?.kind !== 'instance' || !this.cb.canDrag(t.id)) return false;
    this.drag = { id: t.id, x0: x, y0: y, touch, active: false }; return true;
  }

  /** Moves the dragged item under the pointer, lifted above the bench, and highlights the drop target. */
  private moveDrag(x: number, y: number) {
    const d = this.drag; if (!d) return;
    if (!d.active && Math.hypot(x - d.x0, y - d.y0) < 8) return;
    d.active = true; this.focus = null;
    const node = this.items.get(d.id); const el = this.renderer.domElement;
    this.raycaster.setFromCamera(new THREE.Vector2((x / el.clientWidth) * 2 - 1, -(y / el.clientHeight) * 2 + 1), this.camera);
    const hit = new THREE.Vector3();
    if (node && this.raycaster.ray.intersectPlane(this.dragPlane, hit) && hit.distanceTo(this.pos) < REACH + 0.5) {
      node.root.position.set(hit.x, BENCH_TOP + 0.05, Math.max(BENCH_Z - 0.38, Math.min(BENCH_Z + 0.38, hit.z)));
      if (node.shadow) node.shadow.visible = false;
    }
    this.setTarget(this.targetAt(x, y, d.id), null); this.wake();
  }

  private endDrag(): boolean {
    const d = this.drag; this.drag = null;
    if (!d || !d.active) return false;
    this.mouseMoved = false;
    const target = this.target;
    if (this.state) this.layout(this.state); // back where the engine says it is until the actions run
    this.cb.onDrop?.(d.id, target); this.wake(); return true;
  }

  /** Where an item appears in the canvas, in CSS pixels (or null if behind the camera). Read-only:
   *  exposed on the canvas element as `labProbe` so automated tests can press and drag on real items. */
  screenPoint(id: string): { x: number; y: number } | null {
    const n = this.items.get(id); if (!n) return null;
    this.camera.updateMatrixWorld(); n.proxy.updateWorldMatrix(true, false);
    const b = new THREE.Box3().setFromObject(n.proxy); const c = b.getCenter(new THREE.Vector3()).project(this.camera);
    if (c.z > 1) return null;
    const el = this.renderer.domElement;
    return { x: (c.x + 1) / 2 * el.clientWidth, y: (1 - c.y) / 2 * el.clientHeight };
  }

  private applyPick() {
    this.raycaster.far = REACH;
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      const p = h.object.userData.pick as Target | undefined; if (!p) continue;
      if (p.kind === 'instance') {
        const inst = this.state?.instances[p.id];
        if (!inst || inst.location.kind === 'hand' || inst.location.kind === 'worn' || inst.location.kind === 'broken') continue;
        this.setTarget(p, null); return;
      }
      this.setTarget(p, null); return;
    }
    this.setTarget(null, null);
  }

  private setTarget(t: Target, _name: string | null) {
    const same = JSON.stringify(t) === JSON.stringify(this.target);
    if (same) return;
    this.target = t;
    if (this.highlight) { this.scene.remove(this.highlight); this.highlight.dispose(); this.highlight = null; }
    if (t?.kind === 'instance') { const n = this.items.get(t.id); if (n) { this.highlight = new THREE.BoxHelper(n.root, 0x2fb37a); this.scene.add(this.highlight); } }
    this.targetName = t ? (t.kind === 'instance' ? t.id : t.kind === 'slot' ? `Bench ${t.slot}` : 'Cupboard') : null;
    this.cb.onTarget(t, this.targetName); this.wake();
  }

  // ---------------------------------------------------------------- loop
  private loop(now: number) {
    if (this.disposed) return;
    const rawDt = (now - (this.last || now)) / 1000;
    const dt = Math.min(0.05, rawDt); this.last = now;
    const nodes = [...this.items.values()], live = !this.reducedMotion && nodes.some((n) => n.bubbles || n.steam || n.flecks);
    const turning = this.keys.size > 0 || this.touchMove.id >= 0 || this.touchLook.id >= 0 || this.mouse.down, moving = turning || this.focus !== null || this.gestures.length > 0 || this.hands.busy || nodes.some((n) => n.mix) || live;
    // While the view moves under the learner's control (keys, touch, mouse-look), re-pick under the pointer.
    // Not during a turn started by "Go to item": that choice must not be replaced by whatever passes under
    // a resting mouse. Hover picking resumes as soon as the mouse moves.
    if (moving) { this.wake(400); if (turning && this.focus === null) this.mouseMoved = true; }
    if (!document.hidden && !this.contextLost && now < this.activeUntil) {
      if (this.picture.pace(rawDt)) this.resize();
      const speed = 1.6 * Math.min(0.12, rawDt); // real elapsed time: a slow phone walks as fast
      let fx = 0, fz = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) fz -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) fz += 1;
      if (this.keys.has('a')) fx -= 1;
      if (this.keys.has('d')) fx += 1;
      if (this.keys.has('arrowleft') || this.keys.has('q')) this.look(-260 * Math.min(0.12, rawDt), 0);
      if (this.keys.has('arrowright') || this.keys.has('e')) this.look(260 * Math.min(0.12, rawDt), 0);
      if (this.touchMove.id >= 0) { fx += Math.max(-1, Math.min(1, this.touchMove.dx / 60)); fz += Math.max(-1, Math.min(1, this.touchMove.dy / 60)); }
      if (fx || fz) {
        const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
        const l = Math.max(1, Math.hypot(fx, fz)), p = step(this.pos, ((fx * cos + fz * sin) * speed) / l, ((-fx * sin + fz * cos) * speed) / l); this.pos.x = p.x; this.pos.z = p.z;
      }
      if (this.focus) {
        const k = this.reducedMotion ? 1 : 1 - Math.exp(-6 * Math.min(0.25, rawDt)); // real elapsed time: a slow device turns as fast, in fewer frames
        let dy = this.focus.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        this.yaw += dy * k; this.pitch += (this.focus.pitch - this.pitch) * k;
        if (Math.abs(dy) < 0.002 && Math.abs(this.focus.pitch - this.pitch) < 0.002) this.focus = null;
      }
      this.camera.position.copy(this.pos);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      // Aim: crosshair when pointer-locked, mouse when hovering.
      if (document.pointerLockElement === this.renderer.domElement) { this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera); this.applyPick(); }
      else if (this.mouse.inside && !this.mouse.down && !this.drag && !this.controls.held && this.mouseMoved) { this.pickAt(this.mouse.x, this.mouse.y); this.mouseMoved = false; }
      this.animateGestures(now, dt);
      for (const n of nodes) { if (n.mix) this.mixStep(n, dt); if (this.reducedMotion || !n.root.visible) continue; n.bubbles?.step(dt); n.flecks?.step(dt); n.steam?.step(dt); }
      if (this.highlight) { this.highlight.visible = !(this.target?.kind === 'instance' && this.state?.instances[this.target.id]?.location.kind === 'hand'); this.highlight.update(); } // no frame round what is already in the hand
      this.picture.render(this.camera, rawDt, this.reducedMotion || this.drag !== null || this.controls.held !== null);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  private animateGestures(now: number, dt: number) {
    this.hands.tilt = 0;
    this.gestures = this.gestures.filter((g) => {
      g.t += dt; const node = this.items.get(g.id); const p = Math.min(1, g.t / 0.9);
      const wave = Math.sin(p * Math.PI);
      if (g.kind === 'pour') this.hands.tilt = wave * 1.1;
      if (g.kind === 'swirl' && node) { if (node.inst.location.kind === 'hand') this.hands.tilt = Math.sin(g.t * 18) * 0.06 * (1 - p); // the hand moves with it
        else { node.root.rotation.x = Math.sin(g.t * 18) * 0.06 * (1 - p); node.root.rotation.z = Math.cos(g.t * 18) * 0.06 * (1 - p); if (p >= 1) node.root.rotation.set(0, 0, 0); } }
      const b = this.items.get(g.id); if (g.kind === 'drop' || g.kind === 'run') { if (b?.info.hold) { if (g.t === dt) this.hands.reach(b.info.hold.getWorldPosition(new THREE.Vector3()), 'pinch', 700); b.info.hold.rotation.x = Math.PI / 2 - wave * (g.kind === 'run' ? 1.4 : 0.35); } this.showFalling(g.id, g.kind, g.t, p); }
      return p < 1;
    });
    this.hands.room = ahead(this.pos, this.yaw) / Math.max(0.3, Math.cos(this.pitch)); this.hands.update(now, dt);
  }

  /** What leaves the burette tip: one drop that swells, detaches and falls freely, or a thin steady stream. */
  private showFalling(id: string, kind: 'drop' | 'run', t: number, p: number) {
    const b = this.items.get(id), under = [...this.items.values()].find((n) => n.inst.location.kind === 'under' && n.inst.location.burette === id && n.info.profile);
    const m = this.falling, tip = b?.root.getWorldPosition(new THREE.Vector3()); if (!tip || p >= 1) { m.visible = false; return; }
    const floor = (under ? under.root.position.y + Math.max(under.liquidH, 0.002) : BENCH_TOP), drop = tip.y - floor;
    const liquid = b?.liquid?.material as THREE.MeshPhysicalMaterial | undefined; if (liquid) (m.material as THREE.MeshPhysicalMaterial).color.copy(liquid.color);
    if (kind === 'run') { const len = Math.min(drop, 4.9 * t * t); m.visible = len > 0.002; m.scale.set(0.0009, len / 2, 0.0009); m.position.set(tip.x, tip.y - len / 2, tip.z); return; }
    const grow = Math.min(1, t / 0.3), fall = Math.max(0, t - 0.3), y = 4.9 * fall * fall, r = 0.0023 * Math.cbrt(grow); // about 0.05 mL
    m.visible = y < drop; m.scale.set(r, r * (fall ? 1.05 : 1.2), r); m.position.set(tip.x, tip.y - r - y, tip.z);
  }

  dispose() {
    this.disposed = true; clearTimeout(this.later); cancelAnimationFrame(this.raf); this.unbind(); this.controls.dispose();
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose(); });
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache();
    this.picture.dispose(); disposeHandCache(); this.steamTex?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
