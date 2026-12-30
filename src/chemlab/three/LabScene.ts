// The 3D first-person laboratory. It renders the engine's LabState and turns
// looking/clicking into pick targets. It never decides a scientific outcome:
// colours, volumes and displays all come from engine view functions.

import * as THREE from 'three';
import { labEffects, qualityChoice, stageProfile, type LabEffects, type StageProfile } from '../../science/quality';
import { disposeContactShadow, disposeGeometryCache } from '../../science/stage/geometry';
import { MaterialLibrary } from '../../science/stage/materials';
import { buildLabRoom } from '../../science/stage/room';
import { clearTextureCache } from '../../science/stage/textures';
import { dress } from '../../science/stage/look';
import type { Pack } from '../engine/lab';
import { analogueValue, buretteLevel, instrumentDisplay, vesselView } from '../engine/lab';
import type { Instance, LabState } from '../engine/types';
import type { Target } from '../ui/affordances';
import { BURETTE, GLASS, STAND_BASE, buildHand, buildModel, contactShadow, drawDisplay, heightForVolume, lightPool, liquidGeometry, type ModelInfo } from './models';
import { BenchMirror, MIRROR_LAYER, Pipeline } from './pipeline';

const BENCH_TOP = 0.9;
const BENCH_Z = -0.6;
const EYE = 1.62;
const SLOT_X = (i: number) => -2.1 + i * 0.6;
const CELL: [number, number][] = [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.12], [0.14, 0.12], [0, 0]];
const REACH = 2.4;

interface ItemNode { inst: Instance; info: ModelInfo; root: THREE.Group; proxy: THREE.Mesh; shadow: THREE.Mesh | null; liquid: THREE.Mesh | null; solid: THREE.Mesh | null; liquidKey: string; ice: THREE.Group | null; bubbles: THREE.Group | null; steam: THREE.Group | null; pool: ReturnType<typeof lightPool> | null; liquidH: number }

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
  private hands: { right: ReturnType<typeof buildHand>; left: ReturnType<typeof buildHand> };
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
  private dprCap: number;
  private slowFrames = 0; private frameSamples = 0;
  private contextLost = false;
  private readonly profile: StageProfile; private readonly lib: MaterialLibrary;
  // Picture effects (see pipeline.ts), and how far Automatic has stepped them down on a slow device.
  private fx: LabEffects | null = null; private pipeline: Pipeline | null = null; private mirror: BenchMirror | null = null;
  private readonly autoQuality = qualityChoice() === 'auto';
  private falling: THREE.Mesh;

  constructor(private host: HTMLElement, private pack: Pack, private cb: SceneCallbacks) {
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // Resolution and antialiasing come from the learner's display-quality choice (Automatic: phones at
    // most 1.5× and no MSAA, 1× on low-memory devices; desktops up to 2× with antialiasing).
    this.profile = stageProfile();
    this.dprCap = this.profile.dprCap;
    this.renderer = new THREE.WebGLRenderer({ antialias: this.profile.antialias, powerPreference: 'default' });
    if (this.profile.shadowMap) { this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; } // PCF honours the light's shadow radius (three's "PCFSoft" ignores it)
    this.lib = new MaterialLibrary(this.profile);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.dprCap));
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; this.cb.onContextLost?.(); });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => { this.contextLost = false; this.wake(); });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Khronos neutral tone mapping keeps the hue of what is drawn; the filmic curve used before shifted and
    // greyed colours, which matters when an indicator colour is the observation.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.domElement.className = 'chemlab-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', '3D laboratory view. Use the action panel or the item list to work without a mouse.');
    host.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.02, 40);
    this.scene.add(this.camera);
    this.scene.background = new THREE.Color(0xd9ddd6);
    this.buildRoom();
    this.captureEnvironment();
    // A computer without a graphics processor draws in software: Automatic leaves the effects out there.
    const gl = this.renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const software = /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    if (Pipeline.supported(this.renderer) && !(this.autoQuality && software)) this.setEffects(labEffects(this.profile.quality));
    this.hands = { right: buildHand(1), left: buildHand(-1) };
    this.hands.right.group.position.set(0.2, -0.24, -0.42); this.hands.right.group.rotation.set(0.15, -0.15, 0);
    this.hands.left.group.position.set(-0.22, -0.27, -0.45); this.hands.left.group.rotation.set(0.15, 0.2, 0);
    this.camera.add(this.hands.right.group, this.hands.left.group);
    const spillMat = new THREE.MeshStandardMaterial({ color: 0xbfd8e8, transparent: true, opacity: 0.55, roughness: 0.05 });
    this.spill = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20), spillMat); this.spill.rotation.x = -Math.PI / 2; this.spill.position.set(-0.3, BENCH_TOP + 0.002, BENCH_Z + 0.15); this.spill.visible = false; this.scene.add(this.spill);
    this.shards = new THREE.Group();
    for (let k = 0; k < 9; k++) { const s = new THREE.Mesh(new THREE.TetrahedronGeometry(0.012 + (k % 3) * 0.006), GLASS); s.position.set(Math.cos(k * 2.1) * 0.09, 0.006, Math.sin(k * 1.7) * 0.07); s.rotation.set(k, k * 2, k * 3); this.shards.add(s); }
    this.shards.position.set(0.3, BENCH_TOP, BENCH_Z + 0.1); this.shards.visible = false; this.scene.add(this.shards);
    this.falling = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), dress(new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.6, roughness: 0.04, clearcoat: 1 }), { depth: true, glass: { edge: 0.8 } })); this.falling.visible = false; this.scene.add(this.falling);
    this.bindInput();
    (this.renderer.domElement as HTMLCanvasElement & { labProbe?: unknown }).labProbe = { screenPoint: (id: string) => this.screenPoint(id), settled: () => this.focus === null, look: () => ({ ao: !!this.fx?.aoTaps, mirror: !!this.mirror, post: !!this.pipeline, blur: this.pipeline?.blur ?? 0, steam: [...this.items.values()].filter((n) => n.steam).length }) };
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------------------------------------------------------------- picture effects
  private setEffects(fx: LabEffects | null) {
    this.pipeline?.dispose(); this.pipeline = null; this.fx = fx;
    const top = this.scene.getObjectByName('bench-top') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    if (fx?.mirror && !this.mirror && top) {
      this.mirror = new BenchMirror(BENCH_TOP, fx.mirror); top.material = top.material.clone(); this.mirror.apply(top.material);
      this.scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(MIRROR_LAYER); });
    } else if (!fx?.mirror && this.mirror) { this.mirror.uniforms.mirrorOn.value = 0; this.mirror.uniforms.tMirror.value = null; this.mirror.dispose(); this.mirror = null; }
    if (fx) this.pipeline = new Pipeline(this.renderer, fx);
    this.resize();
  }
  /** Automatic only: when frames stay slow, drop the costliest effects first. Returns false when none are left. */
  private stepDownEffects(): boolean {
    if (!this.autoQuality || !this.fx) return false;
    this.setEffects(this.fx.aoTaps ? { ...this.fx, aoTaps: 0, motionBlur: false, samples: 0 } : null); return true;
  }
  /** Image-based lighting taken from this room: its windows and light panels, at daylight brightness, are what
   *  the glass, metal and liquids reflect. Rendered once on the device; nothing is downloaded. */
  private captureEnvironment() {
    const out = (this.scene.getObjectByName('outside-view') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material;
    let led: THREE.MeshStandardMaterial | null = null;
    this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name === 'led-panel') led = m; });
    const panel = led as THREE.MeshStandardMaterial | null, was = panel?.emissiveIntensity ?? 0;
    out.color.setScalar(4); if (panel) panel.emissiveIntensity = 9;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    // Twice: the second capture is lit by the first, so light bounced off walls and ceiling is included.
    const at = { position: new THREE.Vector3(-0.3, BENCH_TOP + 0.35, BENCH_Z + 0.25) };
    const first = pmrem.fromScene(this.scene, 0.04, 0.05, 20, { ...at, size: 64 }); this.scene.environment = first.texture;
    this.scene.environment = pmrem.fromScene(this.scene, 0.015, 0.05, 20, { ...at, size: this.profile.quality === 'high' ? 256 : 128 }).texture; first.dispose(); pmrem.dispose();
    out.color.setScalar(1.25); if (panel) panel.emissiveIntensity = was;
    this.scene.environmentIntensity = 0.8; this.renderer.toneMappingExposure = 1.12;
  }

  // ---------------------------------------------------------------- room
  private buildRoom() {
    const s = this.scene;
    const mat = (c: number, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const doorGlass = new THREE.MeshPhysicalMaterial({ color: 0xdfeaf0, transparent: true, opacity: 0.22, roughness: 0.05, clearcoat: 1, depthWrite: false });
    // The shared Science Labs room (src/science/stage/room.ts), fitted out for chemistry: walls, windows
    // and daylight, the oak bench with gas taps and sockets, reagent side bench, furniture, shadows. Its
    // bench front edge is at z = 0, so it is moved back to line up with this lab's bench (front edge at
    // BENCH_Z + 0.425), keeping every slot, item position and pick zone where it was.
    const before = new Set(s.children);
    const room = buildLabRoom(s, this.lib, this.profile, { bench: { x0: -2.6, x1: 2.6 }, board: [], fit: 'chemistry' });
    // Shadows for the whole chemistry bench (it is longer than the physics one), with a soft edge.
    // The key light is slightly cool to balance the warm light bounced off the oak: a white tile must look
    // white, because indicator colours are judged against it.
    room.lights.key.color.set(0xe9f0ff);
    const sc = room.lights.key.shadow; sc.camera.left = -2.9; sc.camera.right = 2.9; sc.camera.updateProjectionMatrix(); sc.radius = this.profile.softShadows ? 3 : 1.8;
    const dz = BENCH_Z + 0.425;
    for (const o of s.children) if (!before.has(o)) o.position.z += dz;
    // Fume cupboard beyond the sink.
    const hood = new THREE.Group();
    const hoodMat = mat(0xeceae4, 0.5);
    const hb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.8), hoodMat); hb.position.set(0, 0.7, 0); hood.add(hb);
    const sash = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.6), doorGlass); sash.position.set(0, 0.62, 0.405); hood.add(sash);
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.62), mat(0x3b4045)); inner.position.set(0, 0.62, 0.401); hood.add(inner);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 16), mat(0xb9bdbf, 0.4)); fan.position.set(0, 1.62, 0); hood.add(fan);
    const hoodBase = new THREE.Mesh(new THREE.BoxGeometry(0.63, BENCH_TOP, 0.44), this.lib.get('cabinet')); hoodBase.position.set(2.78, BENCH_TOP / 2, -2.15); s.add(hoodBase);
    hood.position.set(2.78, BENCH_TOP, -2.15); hood.scale.set(0.7, 0.7, 0.55); s.add(hood);
    // Sink and labelled waste at the right-hand end.
    const sink = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.35), mat(0x9aa0a6, 0.3)); sink.position.set(2.45, BENCH_TOP + 0.002, BENCH_Z); s.add(sink);
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0xb0b6bc, metalness: 0.8, roughness: 0.3 })); tap.position.set(2.45, BENCH_TOP + 0.15, BENCH_Z - 0.2); s.add(tap);
    const waste = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 16), mat(0xe8a33d)); waste.position.set(-2.5, BENCH_TOP + 0.11, BENCH_Z - 0.2); s.add(waste);
    s.add(this.sign('LABELLED WASTE', -2.5, BENCH_TOP + 0.3, BENCH_Z - 0.12, 0.22, 0.06, '#e8a33d'));
    s.add(this.sign('Eyewash station', 3.588, 1.7, 2.3, 0.4, 0.12, '#1b8a4a', -Math.PI / 2));
    s.add(this.sign('Safety equipment', 3.588, 1.7, 0.75, 0.45, 0.1, '#1b8a4a', -Math.PI / 2));
    s.add(this.sign('Reagents and apparatus', -3.588, 2.25, 0.2, 0.6, 0.1, '#2d4a7a', Math.PI / 2));
    // Storage cupboard on the left wall.
    const cup = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.1, 2.8), this.lib.get('cabinet')); frame.position.set(-3.39, 1.05, 0.2); cup.add(frame);
    for (const y of [0.4, 0.85, 1.3, 1.75]) { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.025, 2.75), this.lib.get('oak')); sh.position.set(-3.17, y, 0.2); cup.add(sh); }
    s.add(cup);
    const cupProxy = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.0, 2.8), new THREE.MeshBasicMaterial()); cupProxy.position.set(-3.29, 1.05, 0.2); cupProxy.visible = false; cupProxy.userData.pick = { kind: 'storage' }; s.add(cupProxy); this.pickables.push(cupProxy);
    // PPE rack on the right wall.
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), this.lib.get('aluminium')); rack.position.set(3.55, 1.35, 0.75); s.add(rack);
    // Bench slots (invisible pick zones for putting things down).
    for (let i = 0; i < 8; i++) {
      const zone = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.01, 0.7), new THREE.MeshBasicMaterial()); zone.position.set(SLOT_X(i), BENCH_TOP + 0.005, BENCH_Z + 0.02); zone.visible = false;
      zone.userData.pick = { kind: 'slot', slot: `B${i + 1}` }; s.add(zone); this.pickables.push(zone);
      const tag = this.sign(`B${i + 1}`, SLOT_X(i), BENCH_TOP + 0.001, BENCH_Z + 0.37, 0.06, 0.03, '#3a4048'); tag.rotation.x = -Math.PI / 2; s.add(tag);
    }
  }

  private sign(text: string, x: number, y: number, z: number, w: number, h: number, bg: string, ry = 0) {
    const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w);
    const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff'; g.font = `bold ${Math.round(c.height * 0.5)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height / 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t })); m.position.set(x, y, z); m.rotation.y = ry; return m;
  }

  // ---------------------------------------------------------------- state
  setState(state: LabState) {
    this.state = state; this.wake();
    for (const inst of Object.values(state.instances)) {
      let node = this.items.get(inst.id);
      if (!node) node = this.createItem(inst);
      node.inst = inst;
    }
    this.layout(state);
    this.spill.visible = state.spills > 0;
    this.shards.visible = Object.values(state.instances).some((i) => i.location.kind === 'broken');
    const gloves = state.ppe.includes('gloves'); const coat = state.ppe.includes('coat');
    for (const h of [this.hands.left, this.hands.right]) { h.skin.color.set(gloves ? 0x4a7bd8 : 0xa8775a); h.sleeve.color.set(coat ? 0xf2f2ef : 0x3c4a5d); }
  }

  private createItem(inst: Instance): ItemNode {
    const sub = inst.stock ? this.pack.substances[inst.stock] : undefined;
    const hazard = sub?.hazards.filter((h) => h !== 'none').join(', ').toUpperCase() || undefined;
    const info = buildModel(inst.equipment, sub ? { name: sub.name.replace(/\s*\(.*?\)/g, '').replace(/,.*$/, ''), hazard, solid: ['solid', 'ice'].includes(sub.form) } : undefined);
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
    const node: ItemNode = { inst, info, root, proxy, shadow, liquid: null, solid: null, liquidKey: '', ice: null, bubbles: null, steam: null, pool: null, liquidH: 0 };
    this.items.set(inst.id, node);
    return node;
  }

  /** World placement from engine locations. */
  private layout(state: LabState) {
    const placed = new Map<string, THREE.Vector3>();
    const storageIdx = { n: 0 }; const ppeIdx = { n: 0 };
    const slotCount = new Map<string, number>();
    const all = Object.values(state.instances);
    const resolve = (inst: Instance, depth = 0): THREE.Vector3 => {
      const cached = placed.get(inst.id); if (cached) return cached;
      const L = inst.location; let p = new THREE.Vector3();
      const node = this.items.get(inst.id)!;
      if (depth > 6) return p;
      switch (L.kind) {
        case 'storage': {
          if (this.pack.equipment[inst.equipment].category === 'safety') { const k = ppeIdx.n++; p.set(3.48, 1.1, 0.3 + k * 0.32); }
          else { const k = storageIdx.n++; const shelf = Math.floor(k / 12); const col = k % 12; p.set(-3.11, [0.415, 0.865, 1.315, 1.765][Math.min(shelf, 3)], -1.0 + col * 0.215); }
          break;
        }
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
    for (const inst of all) {
      const node = this.items.get(inst.id)!;
      const L = inst.location;
      if (L.kind === 'hand') {
        if (node.root.parent !== this.hands.right.grip) this.hands.right.grip.add(node.root);
        node.root.position.set(0, -node.info.topY * (inst.equipment === 'burette-50' ? 0.5 : 0.35), 0);
        node.root.rotation.set(0, 0, 0); node.root.visible = true;
      } else {
        if (node.root.parent !== this.scene) this.scene.add(node.root);
        const p = resolve(inst); node.root.position.copy(p); node.root.rotation.set(0, 0, 0);
        if (L.kind === 'bridge' && node.info.span) {
          const a = resolve(state.instances[L.a]), b = resolve(state.instances[L.b]);
          node.info.span(Math.hypot(b.x - a.x, b.z - a.z)); node.root.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
        }
        node.root.visible = L.kind !== 'worn' && L.kind !== 'broken';
      }
      if (node.shadow) node.shadow.visible = L.kind !== 'hand' && L.kind !== 'in-top' && L.kind !== 'in-clamp' && L.kind !== 'on-stand';
      this.updateLiquid(node, state);
      if (node.pool) node.pool.visible = !!node.shadow?.visible;
      node.root.traverse((o) => { if (!o.userData.shadow) o.layers.enable(MIRROR_LAYER); });
      if (node.info.display) { const text = instrumentDisplay(this.pack, state, inst.id); if (text) drawDisplay(node.info.display, text); }
      if (node.info.gauge) { const v = analogueValue(state, inst.id); if (v !== null) node.info.gauge(v); }
    }
    this.updateLeads(state);
    this.hands.right.group.visible = true;
  }

  private leads: THREE.Line[] = [];
  /** Voltmeter leads drawn as wires from the meter terminals to the electrode tops. */
  private updateLeads(state: LabState) {
    for (const l of this.leads) { this.scene.remove(l); l.geometry.dispose(); }
    this.leads = [];
    for (const m of Object.values(state.instances)) {
      if (m.equipment !== 'voltmeter' || !m.leads) continue;
      const mn = this.items.get(m.id); if (!mn) continue;
      for (const [eid, colour, dx] of [[m.leads.red, 0xc0392b, 0.02], [m.leads.black, 0x111111, -0.02]] as [string, number, number][]) {
        const en = this.items.get(eid); if (!en) continue;
        const a = mn.root.position.clone().add(new THREE.Vector3(dx, 0.045, 0.045));
        const b = en.root.position.clone().add(new THREE.Vector3(0, en.info.topY, 0));
        const mid = a.clone().add(b).multiplyScalar(0.5); mid.y = Math.max(a.y, b.y) + 0.08;
        const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(20)), new THREE.LineBasicMaterial({ color: colour }));
        this.scene.add(line); this.leads.push(line);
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
    const key = `${h.toFixed(4)}|${c.rgb.join(',')}|${c.alpha.toFixed(3)}|${solidG.toFixed(3)}|${inst.stock ?? ''}|${view.iceG.toFixed(1)}|${view.boiling || view.effervescing}`;
    node.liquidH = h;
    if (key === node.liquidKey) return;
    node.liquidKey = key;
    if (node.liquid) { node.root.remove(node.liquid); node.liquid.geometry.dispose(); node.liquid = null; }
    const geo = liquidGeometry(info.profile, h);
    if (geo) {
      // A clear solution must look clear (cloudy means a precipitate): almost no body colour, seen by its
      // surface, edges and reflections. A coloured one takes its hue from the engine from the faintest tint on,
      // and its density from the engine's opacity. Narrow or opaque vessels are drawn a little denser to be readable.
      const clear = c.name === 'colourless' || c.alpha < 0.02;
      const ind = new THREE.Color().setRGB(c.rgb[0] / 255, c.rgb[1] / 255, c.rgb[2] / 255, THREE.SRGBColorSpace); // the engine's colours are screen (sRGB) values
      const col = clear ? new THREE.Color(0.5, 0.66, 0.74) : new THREE.Color(0.5, 0.66, 0.74).lerp(ind, Math.min(1, c.alpha * 6));
      const floor = inst.equipment === 'burette-50' || inst.equipment === 'pipette-25' || info.opaque ? 0.45 : view.precipitate ? 0.8 : 0.1;
      const opacity = clear ? floor : Math.min(0.97, Math.max(floor, 0.1 + 0.88 * Math.pow(c.alpha, 0.7)));
      const m = new THREE.Mesh(geo, dress(new THREE.MeshPhysicalMaterial({ color: col, transparent: true, opacity, roughness: 0.04, clearcoat: 0.6, ior: 1.33, envMapIntensity: 1, depthWrite: false }), { depth: true, glass: { edge: clear ? 0.42 : Math.max(0.42, opacity), tint: 0xc4d3da } }));
      m.renderOrder = 2; node.root.add(m); node.liquid = m;
    }
    if (node.shadow && !info.opaque) {
      if (!node.pool) { node.pool = lightPool(); node.root.add(node.pool); }
      // Falls away from the ceiling key light (from the left and front), further the deeper the liquid.
      const r = info.profile[0][0]; node.pool.scale.set(r * 2.6, r * 2.6 + h * 0.8, 1); node.pool.rotation.z = -0.54; node.pool.position.set(r * 0.5 + h * 0.26, 0.0019, -r * 0.8 - h * 0.43);
      node.pool.material.color.setRGB(c.rgb[0] / 255, c.rgb[1] / 255, c.rgb[2] / 255, THREE.SRGBColorSpace); if (c.alpha < 0.2) node.pool.material.color.setRGB(1, 1, 1);
      node.pool.material.opacity = geo ? (c.alpha < 0.2 ? 0.16 : 0.42 * c.alpha) : 0;
    }
    if (node.ice) { node.root.remove(node.ice); node.ice = null; }
    if (view.iceG > 0.5) {
      const ice = new THREE.Group(); const n = Math.min(14, 3 + Math.round(view.iceG / 10));
      const r = info.profile[info.profile.length - 1][0] * 0.6; const top = Math.max(h, info.profile[0][1] + 0.01);
      const mat = dress(new THREE.MeshPhysicalMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.8, roughness: 0.24, clearcoat: 1, ior: 1.31, envMapIntensity: 1.3 }), { glass: { edge: 0.95, tint: 0xd6e6ee }, scatter: { colour: 0xe4f4ff, strength: 1 }, grain: { size: 0.002, bump: 0.0003, rough: 0.12 } });
      for (let k = 0; k < n; k++) { const cube = new THREE.Mesh(new THREE.DodecahedronGeometry(0.0072 + (k % 3) * 0.0012, 0), mat); cube.position.set(Math.cos(k * 2.4) * r * ((k % 3) / 3 + 0.3), Math.max(0.008, top - 0.004 - (k % 4) * 0.009), Math.sin(k * 2.4) * r * ((k % 3) / 3 + 0.3)); cube.rotation.set(k, k * 0.7, k * 1.3); ice.add(cube); }
      node.root.add(ice); node.ice = ice;
    }
    if (node.bubbles) { node.root.remove(node.bubbles); node.bubbles = null; }
    if ((view.boiling || view.effervescing) && h > 0.006) {
      const b = new THREE.Group(); const r = info.profile[0][0] * 0.7;
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.6 });
      for (let k = 0; k < 10; k++) { const s = new THREE.Mesh(new THREE.SphereGeometry(view.boiling ? 0.0028 : 0.0018, 6, 5), mat); s.position.set(Math.cos(k * 1.9) * r * (k % 2 ? 0.4 : 0.9), (k / 10) * h, Math.sin(k * 1.9) * r * (k % 2 ? 0.4 : 0.9)); b.add(s); }
      node.root.add(b); node.bubbles = b;
    }
    // Boiling water: the vapour condenses to a visible mist above the mouth. Drawn only when the engine says it boils.
    if (view.boiling && !node.steam) { node.steam = this.buildSteam(info); node.root.add(node.steam); }
    else if (!view.boiling && node.steam) { node.root.remove(node.steam); for (const c2 of node.steam.children) (c2 as THREE.Sprite).material.dispose(); node.steam = null; }
    const isSolidJar = inst.stock && ['solid', 'ice'].includes(this.pack.substances[inst.stock].form);
    if (node.solid) { node.root.remove(node.solid); node.solid = null; }
    if (solidG > 0.001 || isSolidJar) {
      const r = isSolidJar ? 0.03 : Math.min(0.02, 0.006 + Math.cbrt(solidG) * 0.008);
      const sandy = Object.keys(inst.vessel.solidsG).includes('sand') || inst.stock === 'sand-salt-mixture';
      const mound = new THREE.Mesh(new THREE.ConeGeometry(r, isSolidJar ? 0.05 : r * 0.8, 14), new THREE.MeshStandardMaterial({ color: sandy ? 0xcdb68a : inst.stock === 'crushed-ice' ? 0xeef8ff : 0xf7f7f7, roughness: 0.95 }));
      mound.position.y = (info.profile[0][1] + (isSolidJar ? 0.025 : r * 0.4)); node.root.add(mound); node.solid = mound;
    }
  }

  private steamTex: THREE.CanvasTexture | null = null;
  private buildSteam(info: ModelInfo): THREE.Group {
    if (!this.steamTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
      for (let k = 0; k < 9; k++) { const x = 32 + Math.cos(k * 2.4) * k * 1.6, y = 32 + Math.sin(k * 2.4) * k * 1.6, q = g.createRadialGradient(x, y, 0, x, y, 16); q.addColorStop(0, 'rgba(255,255,255,0.3)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }
      this.steamTex = new THREE.CanvasTexture(c);
    }
    const s = new THREE.Group(); s.userData = { top: info.topY, r: info.profile?.[info.profile.length - 1][0] ?? 0.02 };
    for (let k = 0; k < 12; k++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.steamTex, transparent: true, depthWrite: false, rotation: k * 1.3 })); p.renderOrder = 4; p.userData.shadow = true; p.userData.p = k / 12; s.add(p); }
    this.moveSteam(s, 0); return s;
  }
  private moveSteam(s: THREE.Group, dt: number) {
    const { top, r } = s.userData as { top: number; r: number };
    s.children.forEach((o, k) => {
      const m = o as THREE.Sprite; const p = m.userData.p = (m.userData.p + dt / 2.6) % 1;
      m.position.set(Math.sin(k * 2.1 + p * 3) * r * (0.35 + p * 0.7), top - 0.012 + p * 0.17, Math.cos(k * 2.1 + p * 2) * r * (0.35 + p * 0.5));
      m.scale.setScalar(r * (1 + p * 2.2)); m.material.opacity = Math.sin(Math.min(1, p * 4) * Math.PI / 2) * (1 - p) * 0.34;
    });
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
    if (flat > stand + 0.1) { const k = (flat - stand) / flat; this.pos.x += d.x * k; this.pos.z += d.z * k; this.clampPos(); }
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
      if (this.drag) { this.moveDrag(this.mouse.x, this.mouse.y); return; }
      if (this.mouse.down) { this.mouse.dragged += Math.abs(e.movementX) + Math.abs(e.movementY); this.look(e.movementX, e.movementY); }
    });
    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const r = el.getBoundingClientRect();
      if (document.pointerLockElement !== el && this.beginDrag(e.clientX - r.left, e.clientY - r.top, -1)) return;
      this.mouse.down = true; this.mouse.dragged = 0;
    });
    const mouseUp = () => { this.mouse.down = false; if (this.drag && this.drag.touch === -1) { if (this.endDrag()) this.mouse.dragged = -1; } };
    window.addEventListener('mouseup', mouseUp);
    el.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    el.addEventListener('touchstart', (e) => {
      const r = el.getBoundingClientRect(); this.wake();
      for (const t of Array.from(e.changedTouches)) {
        const x = t.clientX - r.left;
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
        if (this.drag && t.identifier === this.drag.touch) { this.moveDrag(t.clientX - r.left, t.clientY - r.top); continue; }
        if (t.identifier === this.touchMove.id) { this.touchMove.dx = t.clientX - this.touchMove.x0; this.touchMove.dy = t.clientY - this.touchMove.y0; }
        if (t.identifier === this.touchLook.id) { const dx = t.clientX - this.touchLook.x, dy = t.clientY - this.touchLook.y; this.touchLook.moved += Math.abs(dx) + Math.abs(dy); this.look(dx * 1.6, dy * 1.6); this.touchLook.x = t.clientX; this.touchLook.y = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      const r = el.getBoundingClientRect();
      for (const t of Array.from(e.changedTouches)) {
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
    this.unbind = () => { window.removeEventListener('mouseup', mouseUp); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); document.removeEventListener('pointerlockchange', lockChange); ro.disconnect(); };
  }
  private unbind: () => void = () => {};

  private look(dx: number, dy: number) {
    this.focus = null;
    this.yaw -= dx * 0.0028; this.pitch -= dy * 0.0028;
    this.pitch = Math.max(-1.35, Math.min(1.2, this.pitch));
  }

  private clampPos() { this.pos.x = Math.max(-2.55, Math.min(2.9, this.pos.x)); this.pos.z = Math.max(-0.05, Math.min(2.9, this.pos.z)); }

  private resize() {
    const w = this.host.clientWidth || 1, h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false); const px = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.pipeline?.setSize(px.x, px.y); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.wake();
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
    const moving = this.keys.size > 0 || this.touchMove.id >= 0 || this.touchLook.id >= 0 || this.mouse.down || this.focus !== null || this.gestures.length > 0
      || (!this.reducedMotion && [...this.items.values()].some((n) => n.bubbles && n.bubbles.visible !== false && n.bubbles.children.length > 0));
    // While the view moves under the learner's control (keys, touch, mouse-look), re-pick under the pointer.
    // Not during a turn started by "Go to item": that choice must not be replaced by whatever passes under
    // a resting mouse. Hover picking resumes as soon as the mouse moves.
    if (moving) { this.wake(400); if (this.focus === null) this.mouseMoved = true; }
    if (!document.hidden && !this.contextLost && now < this.activeUntil) {
      // Adaptive resolution: if frames stay slow (under ~40 fps), step the pixel ratio down.
      if (rawDt > 0 && rawDt < 0.5) { this.frameSamples++; if (rawDt > 0.025) this.slowFrames++; }
      if (this.frameSamples >= 90) {
        if (this.slowFrames > 45 && this.stepDownEffects()) { /* effects went first; resolution next time */ }
        else if (this.slowFrames > 45 && this.renderer.getPixelRatio() > 1) { this.dprCap = Math.max(1, this.renderer.getPixelRatio() - 0.25); this.renderer.setPixelRatio(this.dprCap); this.resize(); }
        this.frameSamples = 0; this.slowFrames = 0;
      }
      const speed = 1.6 * dt;
      let fx = 0, fz = 0;
      if (this.keys.has('w') || this.keys.has('arrowup')) fz -= 1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) fz += 1;
      if (this.keys.has('a')) fx -= 1;
      if (this.keys.has('d')) fx += 1;
      if (this.keys.has('arrowleft') || this.keys.has('q')) this.look(-260 * dt, 0);
      if (this.keys.has('arrowright') || this.keys.has('e')) this.look(260 * dt, 0);
      if (this.touchMove.id >= 0) { fx += Math.max(-1, Math.min(1, this.touchMove.dx / 60)); fz += Math.max(-1, Math.min(1, this.touchMove.dy / 60)); }
      if (fx || fz) {
        const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
        this.pos.x += (fx * cos + fz * sin) * speed; this.pos.z += (-fx * sin + fz * cos) * speed; this.clampPos();
      }
      if (this.focus) {
        const k = this.reducedMotion ? 1 : Math.min(1, dt * 6);
        let dy = this.focus.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        this.yaw += dy * k; this.pitch += (this.focus.pitch - this.pitch) * k;
        if (Math.abs(dy) < 0.002 && Math.abs(this.focus.pitch - this.pitch) < 0.002) this.focus = null;
      }
      this.camera.position.copy(this.pos);
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
      // Aim: crosshair when pointer-locked, mouse when hovering.
      if (document.pointerLockElement === this.renderer.domElement) { this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera); this.applyPick(); }
      else if (this.mouse.inside && !this.mouse.down && !this.drag && this.mouseMoved) { this.pickAt(this.mouse.x, this.mouse.y); this.mouseMoved = false; }
      this.animateGestures(dt);
      if (!this.reducedMotion) for (const n of this.items.values()) if (n.bubbles) for (const b of n.bubbles.children) { b.position.y += dt * 0.05; if (b.position.y > n.liquidH) b.position.y = n.info.profile?.[0][1] ?? 0; }
      if (!this.reducedMotion) for (const n of this.items.values()) if (n.steam) this.moveSteam(n.steam, dt);
      if (this.highlight) this.highlight.update();
      this.camera.updateMatrixWorld();
      if (this.mirror) this.mirror.render(this.renderer, this.scene, this.camera);
      if (this.pipeline) this.pipeline.render(this.scene, this.camera, rawDt, this.reducedMotion || this.drag !== null);
      else this.renderer.render(this.scene, this.camera);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  private animateGestures(dt: number) {
    const bob = this.reducedMotion ? 0 : Math.sin(performance.now() / 700) * 0.004;
    this.hands.right.group.position.y = -0.24 + bob; this.hands.left.group.position.y = -0.27 + bob * 0.8;
    this.hands.right.group.rotation.z = 0;
    this.gestures = this.gestures.filter((g) => {
      g.t += dt; const node = this.items.get(g.id); const p = Math.min(1, g.t / 0.9);
      const wave = Math.sin(p * Math.PI);
      if (g.kind === 'pour') this.hands.right.group.rotation.z = wave * 1.1;
      if (g.kind === 'swirl' && node) { node.root.rotation.x = Math.sin(g.t * 18) * 0.06 * (1 - p); node.root.rotation.z = Math.cos(g.t * 18) * 0.06 * (1 - p); }
      if (g.kind === 'drop' || g.kind === 'run') { this.hands.left.group.rotation.z = wave * 0.4; this.showFalling(g.id, g.kind, g.t, p); }
      if (p >= 1 && node) node.root.rotation.set(0, 0, 0);
      return p < 1;
    });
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
    this.disposed = true; cancelAnimationFrame(this.raf); this.unbind();
    if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose(); });
    disposeGeometryCache(); disposeContactShadow(); this.lib.dispose(); clearTextureCache();
    this.pipeline?.dispose(); this.mirror?.dispose(); this.steamTex?.dispose(); this.scene.environment?.dispose();
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
