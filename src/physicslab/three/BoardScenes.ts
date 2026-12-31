// Benches for the breadboard practicals (PL-18, PL-19) and the oscilloscope (PL-20). The breadboard is a large
// demonstration board, its holes 11 mm apart, so that it can be seen and worked by hand: choose a part in the
// panel or on the bench, then tap two holes. The view draws what the engine says is there and computes nothing.

import * as THREE from 'three';
import { MODES, display, flowing, solveBoard, type BState, type Hole, type Kind } from '../engine/board';
import { ALL_HOLES, BOARD_H, BOARD_W, holeAt } from '../engine/boardmap';
import { TIME_DIV, VOLT_DIV, type SState } from '../engine/scope';
import { hand } from '../learning/hand';
import { tracePoints } from '../ui/ScopePanel';
import { mesh, rbox } from '../../science/stage/geometry';
import { cell, knob, knobAngle, lampHolder, multimeter, resistor, socket, type Multimeter } from '../../science/stage/objects/instruments';
import { disposeTree, lcd, lead, metal, plastic, printed } from '../../science/stage/objects/parts';
import { BENCH, PhysicsRoomScene } from './room';

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const P = 0.011, BW = BOARD_W * P, BD = BOARD_H * P, TH = 0.014, AT = V3(0.0, BENCH, -0.2);

export class BoardScene extends PhysicsRoomScene {
  private s: BState | null = null; private board = new THREE.Group(); private live = new THREE.Group(); private drawn = ''; private meters: Record<'M1' | 'M2', Multimeter>; private cells: THREE.Object3D[] = []; private box = new THREE.Group(); private rheo = new THREE.Group(); private slider: THREE.Group; private glow: THREE.Mesh | null = null; private light = new THREE.PointLight(0xffc36b, 0, 0.6, 2); private lever: THREE.Object3D | null = null;
  private rings = new THREE.Group(); private off: () => void; private ends: Record<string, [THREE.Object3D, THREE.Vector3, THREE.Vector3]> = {};

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['V = I · R', 'P = V · I', 'V = ε − I · r']); const s = this.scene, b = this.board;
    b.position.copy(AT); s.add(b); b.add(mesh(rbox(BW, TH, BD, 0.003, 3), plastic(0xf1efe6, 0.55), [0, TH / 2, 0]));
    const face = printed(BW - 0.002, BD - 0.002, 1024, (c, w, h) => { const k = w / BOARD_W; c.fillStyle = '#f3f1ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#d3cfc2'; c.fillRect(0, 8.2 * k - 0.22 * k, w, 0.44 * k);
      for (const r of ['T+', 'T-', 'B+', 'B-']) { const y = holeAt(`${r}1`)[1] * k, red = r[1] === '+'; c.fillStyle = red ? '#c0281e' : '#1f4f8f'; c.fillRect(0.5 * k, y + (red ? -0.5 : 0.44) * k, w - k, 0.06 * k); c.font = `bold ${0.7 * k}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(red ? '+' : '−', 0.4 * k, y); }
      c.fillStyle = '#23282d'; for (const h2 of ALL_HOLES) { const [x, y] = holeAt(h2); c.fillRect((x - 0.17) * k, (y - 0.17) * k, 0.34 * k, 0.34 * k); }
      c.fillStyle = '#4b5560'; c.font = `${0.42 * k}px Arial`; for (const r of 'abcdefghij') c.fillText(r, 0.4 * k, holeAt(`c1${r}`)[1] * k); for (let i = 2; i <= 14; i += 2) c.fillText(String(i), i * k, 8.2 * k); }, 0.5);
    face.rotation.x = -Math.PI / 2; face.position.y = TH + 0.0003; b.add(face); this.live.name = 'placed'; b.add(this.live);
    this.apparatus({ id: 'board', name: 'Breadboard', category: 'Electrical', purpose: 'Joins parts without solder. The five holes of a column are one metal strip, and so is each long rail.', summary: () => (this.s?.placed.length ? `${this.s.placed.length} pieces in place.` : 'Empty.'), actions: () => this.take(), gesture: 'Choose a part, then tap two holes', parts: [b] });

    const dark = plastic(0x1b1f23, 0.6), brass = metal(0xc09a45, 0.32); this.box.position.set(-0.27, BENCH, -0.27); this.box.rotation.y = 0.16; s.add(this.box);
    this.box.add(mesh(rbox(0.16, 0.012, 0.1, 0.004, 3), dark, [0, 0.006, 0])); for (const z of [-0.047, 0.047]) this.box.add(mesh(rbox(0.16, 0.022, 0.005, 0.002, 2), dark, [0, 0.017, z]));
    for (let i = 0; i < 4; i++) { const c = cell(); c.rotation.x = i % 2 ? Math.PI / 2 : -Math.PI / 2; c.position.set(-0.057 + i * 0.038, 0.0295, i % 2 ? -0.029 : 0.029); this.box.add(c); this.cells.push(c); }
    const no = printed(0.1, 0.0095, 512, (c, w, h) => { c.fillStyle = '#f7f5ec'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b2329'; c.font = 'bold 42px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('1.5 V CELLS IN SERIES', w / 2, h / 2); }); no.position.set(0, 0.006, 0.0753); this.box.add(no);
    for (const [x, c] of [[-0.045, 0xc62a20], [0.045, 0x17191b]] as const) { const t = socket(c, 0.006); t.position.set(x, 0.012, 0.062); this.box.add(t); } this.box.add(mesh(rbox(0.13, 0.012, 0.03, 0.003, 2), dark, [0, 0.006, 0.06]));
    this.apparatus({ id: 'battery', name: 'Battery box', category: 'Electrical', purpose: 'Holds one to four 1.5 V cells in series, with a cut-out that opens if too much current is drawn.', summary: () => `${this.s?.cells ?? 3} cells in use.${this.s?.tripped ? ' Its cut-out has opened.' : ''}`, actions: () => [this.pickUp('battery', 'Connect its leads'), { id: 'cells', label: 'Change the number of cells…' }, ...(this.s?.tripped ? [{ id: 'reset-box', label: 'Reset the cut-out' }] : [])], parts: [this.box] });

    // A sliding rheostat: wire wound on a ceramic tube, a rod above it and a slider that touches the turns.
    this.rheo.position.set(-0.01, BENCH, -0.39); s.add(this.rheo); const RL = 0.17, tube = mesh(new THREE.CylinderGeometry(0.0165, 0.0165, RL, 40), new THREE.MeshStandardMaterial({ color: 0xb79a6a, roughness: 0.45, metalness: 0.55, bumpMap: turns(), bumpScale: 0.6 }), [0, 0.034, 0]); tube.rotation.z = Math.PI / 2; this.rheo.add(tube);
    for (const x of [-1, 1]) { this.rheo.add(mesh(rbox(0.008, 0.075, 0.044, 0.003, 2), dark, [x * (RL / 2 + 0.004), 0.0375, 0])); const t = socket(x < 0 ? 0xc62a20 : 0x17191b, 0.0055); t.position.set(x * (RL / 2 + 0.018), 0.006, 0.012); this.rheo.add(t, mesh(rbox(0.022, 0.006, 0.04, 0.002, 2), dark, [x * (RL / 2 + 0.018), 0.003, 0])); }
    const rod = mesh(new THREE.CylinderGeometry(0.003, 0.003, RL, 16), brass, [0, 0.066, 0]); rod.rotation.z = Math.PI / 2; this.rheo.add(rod); this.slider = new THREE.Group(); this.slider.add(mesh(rbox(0.016, 0.014, 0.018, 0.003, 2), dark, [0, 0.066, 0]), mesh(rbox(0.004, 0.014, 0.006, 0.001, 1), brass, [0, 0.055, 0]), mesh(new THREE.CylinderGeometry(0.007, 0.0085, 0.013, 24), plastic(0xb3201a, 0.45), [0, 0.079, 0])); this.rheo.add(this.slider);
    this.apparatus({ id: 'rheostat', name: 'Rheostat', category: 'Electrical', purpose: 'A resistance you can change: the slider sets how much of the wire the current passes through.', summary: () => `About ${this.s?.rheo ?? 50} Ω in use.`, actions: () => [this.pickUp('rheostat', 'Connect its leads'), ...(this.has('rheostat') ? [{ id: 'rheostat', label: 'Slide it…' }] : [])], gesture: 'Drag the red knob along the rod', parts: [this.rheo] });

    const ranges = ['OFF', 'V⎓', 'mA⎓', '10A⎓', 'Ω', '•)))']; this.meters = { M1: multimeter('1', { ranges }), M2: multimeter('2', { ranges }) };
    for (const [k, x, z, r] of [['M1', 0.2, -0.13, -0.16], ['M2', 0.325, -0.16, -0.22]] as const) { const g = this.meters[k].group; g.position.set(x, BENCH, z); g.rotation.y = r; s.add(g); const n = k === 'M1' ? 'Meter 1' : 'Meter 2'; this.apparatus({ id: k, name: n, category: 'Measuring', purpose: 'A multimeter. Its selector decides what it measures, and so where its probes must go.', summary: () => `Set to ${MODES.find((m) => m.id === (this.s?.mode[k] ?? 'off'))!.name.toLowerCase()}.${this.s?.fuseOk[k] === false ? ' Its fuse has blown.' : ''}`, actions: () => [this.pickUp(k, 'Connect its probes'), ...(this.s?.fuseOk[k] === false ? [{ id: `fuse-${k}`, label: 'Fit a new fuse' }] : [])], parts: [g] }); this.ends[k] = [g, this.meters[k].sockets.red, this.meters[k].sockets.black]; }
    this.ends.battery = [this.box, V3(-0.045, 0.018, 0.062), V3(0.045, 0.018, 0.062)]; this.ends.rheostat = [this.rheo, V3(-RL / 2 - 0.018, 0.012, 0.012), V3(RL / 2 + 0.018, 0.012, 0.012)];
    s.add(this.light, this.rings);
    this.controls.add({ id: 'rheostat', kind: 'slide', label: 'Rheostat', size: 0.02, min: 0, max: 100, step: 5, at: () => this.slider.localToWorld(V3(0, 0.079, 0)), value: () => this.s?.rheo ?? 50, show: (v) => this.slide(v), format: (v) => `${v} Ω`, commit: (v) => { if (this.has('rheostat')) this.ui?.act('rheostat', v); else { this.slide(this.s?.rheo ?? 50); this.ui?.say('Connect the rheostat’s leads first.'); } }, along: (r) => { const p = r.intersectPlane(new THREE.Plane(V3(0, 1, 0), -(BENCH + 0.079)), new THREE.Vector3()); return p ? ((p.x - this.rheo.position.x + 0.07) / 0.14) * 100 : null; } });
    this.start(); this.off = hand.on(() => this.mark()); this.slide(50);
  }
  override dispose() { this.off(); super.dispose(); }
  private slide(v: number) { this.slider.position.x = -0.07 + (v / 100) * 0.14; }
  private has(id: string) { return !!this.s?.placed.some((p) => p.id === id); }
  private pickUp(id: Kind, label: string) { return { id: `tap:take-${id}`, label: hand.get().part === id ? 'Put it down' : label }; }
  private take() { return ([['wire', 'Pick up a jumper wire'], ['switch', 'Pick up the switch'], ['R1', 'Pick up R1, 100 Ω'], ['R2', 'Pick up R2, 220 Ω'], ['R3', 'Pick up R3, 330 Ω'], ['lamp', 'Pick up the lamp']] as [Kind, string][]).map(([k, l]) => this.pickUp(k, l)); }
  protected view(portrait: boolean) { return { target: V3(0.0, BENCH + 0.01, -0.23), dist: portrait ? 0.78 : 0.72, fov: portrait ? 60 : 46, lift: portrait ? 0.62 : 0.5 }; }
  protected footprints(): [number, number, number, number][] { return [[AT.x, AT.z, BW + 0.04, BD + 0.04], [-0.27, -0.26, 0.2, 0.15], [-0.01, -0.39, 0.25, 0.08], [0.2, -0.2, 0.13, 0.2], [0.325, -0.23, 0.13, 0.2]]; }

  /** A hole's mouth, on the board or in the room. */
  private hole(h: Hole, world = false) { const [x, y] = holeAt(h), p = V3((x - BOARD_W / 2) * P, TH, (y - BOARD_H / 2) * P); return world ? p.add(this.board.position) : p; }
  private build(s: BState) {
    for (const c of [...this.live.children]) disposeTree(c); this.glow = null; this.lever = null; const steel = () => metal(0xd4d6d8, 0.25);
    const legs = (g: THREE.Group, a: THREE.Vector3, b: THREE.Vector3, half: number, up: number) => { const m = a.clone().lerp(b, 0.5), d = b.clone().sub(a).setY(0), L = d.length(), u = d.clone().normalize(); g.position.copy(m); g.rotation.y = Math.atan2(-u.z, u.x); for (const k of [-1, 1]) { const e = (k * L) / 2, i = k * Math.min(half, L / 2 - 0.0015); const c = new THREE.CatmullRomCurve3([V3(e, -0.002, 0), V3(e, up * 0.7, 0), V3(e * 0.96 + i * 0.04, up, 0), V3(i, up, 0)], false, 'centripetal'); g.add(mesh(new THREE.TubeGeometry(c, 20, 0.0007, 6), steel())); } return g; };
    for (const q of s.placed) {
      const a = this.hole(q.a), b = this.hole(q.b), g = new THREE.Group(); g.name = `piece-${q.id}`;
      if (this.ends[q.id]) { const [o, p1, p2] = this.ends[q.id]; o.updateMatrixWorld(true); for (const [from, to, c] of [[p1, a, 0xc62a20], [p2, b, 0x17191b]] as const) { const w = this.board.worldToLocal(o.localToWorld(from.clone())); g.add(lead(w, to.clone().add(V3(0, 0.001, 0)), q.id === 'rheostat' ? 0x4b3f8f : c, { sag: 0.012 })); } this.live.add(g); continue; }
      if (q.id[0] === 'W') { const d = a.distanceTo(b), mid = a.clone().lerp(b, 0.5).setY(TH + 0.009 + d * 0.16), c = new THREE.CatmullRomCurve3([a.clone().setY(TH - 0.002), a.clone().setY(TH + 0.007), mid, b.clone().setY(TH + 0.007), b.clone().setY(TH - 0.002)], false, 'centripetal'); g.add(mesh(new THREE.TubeGeometry(c, 40, 0.0016, 10), plastic([0x2f8a3c, 0xd9a21c, 0x2a63b0, 0xe07b1e][Number(q.id.slice(1)) % 4], 0.45))); }
      else if (q.id === 'lamp') { const k = lampHolder(); k.scale.setScalar(0.46); k.position.y = 0.004; g.add(k); const m = new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }); this.glow = mesh(new THREE.SphereGeometry(0.0078, 24, 16), m, [0, 0.031, 0], { cast: false }); g.add(this.glow); legs(g, a, b, 0.016, 0.0055); }
      else if (q.id === 'switch') { g.add(mesh(rbox(0.026, 0.009, 0.014, 0.002, 3), plastic(0x23282d, 0.5), [0, 0.0065, 0])); const l = new THREE.Group(); l.position.y = 0.011; l.add(mesh(rbox(0.013, 0.004, 0.009, 0.0015, 2), plastic(0xc62a20, 0.4), [0, 0.0015, 0])); g.add(l); this.lever = l; legs(g, a, b, 0.013, 0.004); }
      else { const ohms = { R1: 100, R2: 220, R3: 330 }[q.id as 'R1'] ?? 100, r = resistor(ohms, 0.62, 0.021); r.position.y = 0.0085; g.add(r); legs(g, a, b, 0.0105, 0.0085); }
      this.live.add(g);
    }
    this.live.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.castShadow = m.receiveShadow = !!this.profile.shadowMap && m !== this.glow; });
  }
  /** Rings on the hole in hand and the strip it belongs to. */
  private mark() { for (const c of [...this.rings.children]) disposeTree(c); const h = hand.get(); if (h.first) { const r = mesh(new THREE.TorusGeometry(0.0052, 0.0011, 10, 28), new THREE.MeshBasicMaterial({ color: 0xffb020, toneMapped: false }), undefined, { cast: false }); r.rotation.x = Math.PI / 2; r.position.copy(this.hole(h.first, true)).y += 0.001; this.rings.add(r); } this.refreshSelection(); this.wake(); }

  // --- Tapping holes on the bench ---
  private screen(h: Hole) { const p = this.hole(h, true).project(this.camera), r = this.renderer.domElement.getBoundingClientRect(); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }; }
  /** Where a hole is on the page (used by the browser tests). */
  holePoint(h: Hole) { this.camera.updateMatrixWorld(); return this.screen(h); }
  protected override lead(x: number, y: number, touch: boolean) { if (!hand.get().part) return null; let best: { d: number; id: string } | null = null; for (const h of ALL_HOLES) { const q = this.screen(h), d = Math.hypot(q.x - x, q.y - y); if (d < (touch ? 16 : 10) && (!best || d < best.d)) best = { d, id: h }; } return best; }
  protected override leadDown(id: string) { const p = this.hole(id, true); if (!this.walker.near(p)) { this.ui?.say('Walk closer to work on the board by hand.'); return false; } this.hands.reach(p, 'pinch', 600); this.ui?.act(`tap:${id}`); return true; }

  setState(s: BState) {
    this.s = s; const key = JSON.stringify([s.placed]); if (key !== this.drawn) { this.drawn = key; this.build(s); } this.cells.forEach((c, i) => { c.visible = i < s.cells; }); this.slide(s.rheo); if (this.lever) this.lever.position.x = s.on ? 0.005 : -0.005;
    const x = solveBoard(s), g = Math.min(1, x.lampW / 0.36); if (this.glow) { (this.glow.material as THREE.MeshBasicMaterial).opacity = g * 0.9; this.glow.getWorldPosition(this.light.position); } this.light.intensity = this.glow && flowing(x) ? g * 0.035 : 0;
    for (const k of ['M1', 'M2'] as const) { const m = this.meters[k], mode = s.mode[k], d = display(s, k); m.select(MODES.findIndex((q) => q.id === mode)); m.lcd.show(mode === 'off' ? '' : `${d.text}${d.unit && d.value !== null ? ` ${d.unit}` : ''}`, s.fuseOk[k] ? '' : 'FUSE'); }
    this.mark();
  }
}
function turns() { const c = document.createElement('canvas'); c.width = 8; c.height = 512; const g = c.getContext('2d')!; for (let y = 0; y < 512; y += 4) { g.fillStyle = '#fff'; g.fillRect(0, y, 8, 2); g.fillStyle = '#222'; g.fillRect(0, y + 2, 8, 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

export class ScopeScene extends PhysicsRoomScene {
  private s: SState | null = null; private scr: ReturnType<PhysicsRoomScene['canvas']>; private kT: THREE.Group; private kV: THREE.Group; private kF: THREE.Group; private kA: THREE.Group; private read = lcd(0.09, 0.03);
  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['f = 1 / T', 'V_rms = V_peak / √2']); const s = this.scene, scope = new THREE.Group(), gen = new THREE.Group(), grey = plastic(0xd9dcd6, 0.5), dark = plastic(0x1d2226, 0.5), W = 0.34, H = 0.19, D = 0.16;
    scope.position.set(0.1, BENCH, -0.3); scope.rotation.y = -0.08; s.add(scope); scope.add(mesh(rbox(W, H, D, 0.01, 4), grey, [0, H / 2 + 0.01, -D / 2])); for (const x of [-1, 1]) scope.add(mesh(rbox(0.04, 0.012, 0.1, 0.003, 2), dark, [x * 0.12, 0.006, -D / 2]));
    const f = new THREE.Group(); f.position.set(0, H / 2 + 0.01, 0.001); scope.add(f); f.add(mesh(rbox(0.205, 0.168, 0.006, 0.004, 3), dark, [-0.055, 0, 0.001])); this.scr = this.canvas(1000, 800); const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.152), new THREE.MeshBasicMaterial({ map: this.scr.tex, toneMapped: false })); glass.position.set(-0.055, 0, 0.0045); f.add(glass);
    const words = (g: THREE.Group, t: string, x: number, y: number, w = 0.05) => { const p = printed(w, 0.011, Math.round(5200 * w), (c, a, b) => { c.fillStyle = '#d9dcd6'; c.fillRect(0, 0, a, b); c.fillStyle = '#1b2329'; c.font = 'bold 36px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, a / 2, b / 2); }); p.position.set(x, y, 0.0015); g.add(p); };
    const dial = (g: THREE.Group, t: string, x: number, y: number) => { const k = knob(0.016, 0.014); k.position.set(x, y, 0.001); g.add(k); words(g, t, x, y - 0.026); return k; };
    this.kT = dial(f, 'ms/DIV', 0.112, 0.055); this.kV = dial(f, 'V/DIV', 0.112, -0.005); const inp = socket(0xc62a20, 0.007); inp.rotation.x = Math.PI / 2; inp.position.set(0.112, -0.062, 0.001); f.add(inp); words(f, 'INPUT', 0.112, -0.081);
    gen.position.set(-0.25, BENCH, -0.27); gen.rotation.y = 0.2; s.add(gen); gen.add(mesh(rbox(0.22, 0.12, 0.13, 0.008, 4), grey, [0, 0.066, -0.065])); const q = new THREE.Group(); q.position.set(0, 0.066, 0.001); gen.add(q); this.read.mesh.position.set(-0.045, 0.027, 0.002); q.add(mesh(rbox(0.1, 0.038, 0.003, 0.002, 2), dark, [-0.045, 0.027, 0]), this.read.mesh); words(q, 'SIGNAL GENERATOR', -0.045, 0.053, 0.09); this.kF = dial(q, 'FREQUENCY', -0.07, -0.02); this.kA = dial(q, 'PEAK V', 0.0, -0.02);
    const out = socket(0xc62a20, 0.007); out.rotation.x = Math.PI / 2; out.position.set(0.075, -0.02, 0.001); q.add(out); words(q, 'OUTPUT', 0.075, -0.041);
    s.updateMatrixWorld(true); const a = q.localToWorld(V3(0.075, -0.02, 0.006)), b = f.localToWorld(V3(0.112, -0.062, 0.006)), c = new THREE.CatmullRomCurve3([a, a.clone().add(V3(0.004, -0.004, 0.03)), V3(a.x + 0.03, BENCH + 0.004, a.z + 0.075), V3((a.x + b.x) / 2, BENCH + 0.003, b.z + 0.11), V3(b.x - 0.02, BENCH + 0.004, b.z + 0.08), b.clone().add(V3(0, -0.004, 0.03)), b], false, 'centripetal'); const cable = mesh(new THREE.TubeGeometry(c, 90, 0.0027, 10), plastic(0x1b1f23, 0.6)); s.add(cable); for (const e of [a, b]) { const k = mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.02, 20), metal(0xc3c6c9, 0.3), [e.x, e.y, e.z + 0.007]); k.rotation.x = Math.PI / 2; s.add(k); }
    this.apparatus({ id: 'scope', name: 'Oscilloscope', category: 'Measuring', purpose: 'Draws voltage against time.', summary: () => (this.s ? `${TIME_DIV[this.s.t]} ms and ${VOLT_DIV[this.s.v]} V for each division.` : ''), actions: () => [{ id: 'read-time', label: 'Measure across the whole waves', primary: true }, { id: 'read-height', label: 'Measure the wave’s height' }, { id: 'time-div-down', label: 'Time base down' }, { id: 'time-div-up', label: 'Time base up' }, { id: 'volt-div-down', label: 'Vertical scale down' }, { id: 'volt-div-up', label: 'Vertical scale up' }], parts: [scope] });
    this.apparatus({ id: 'generator', name: 'Signal generator', category: 'Electrical', purpose: 'Gives an alternating voltage of the shape, frequency and size you choose.', summary: () => (this.s ? `${this.s.shape[0].toUpperCase()}${this.s.shape.slice(1)} wave, ${this.s.hz} Hz, ${this.s.peak} V peak.` : ''), actions: () => [{ id: 'frequency', label: 'Set the frequency…' }, { id: 'peak', label: 'Set the peak voltage…' }], parts: [gen, cable] });
    this.start();
  }
  protected view(portrait: boolean) { return { target: V3(-0.03, BENCH + 0.08, -0.28), dist: portrait ? 0.88 : 0.8, fov: portrait ? 60 : 44, lift: portrait ? 0.34 : 0.2 }; }
  protected footprints(): [number, number, number, number][] { return [[0.1, -0.38, 0.38, 0.2], [-0.25, -0.33, 0.26, 0.17]]; }
  setState(s: SState) {
    this.s = s; const { g, tex } = this.scr; g.fillStyle = '#06231c'; g.fillRect(0, 0, 1000, 800); g.strokeStyle = '#2f6a57'; g.lineWidth = 2; for (let i = 0; i <= 10; i++) { g.beginPath(); g.moveTo(i * 100, 0); g.lineTo(i * 100, 800); g.stroke(); } for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(0, i * 100); g.lineTo(1000, i * 100); g.stroke(); } g.strokeStyle = '#5fa58d'; g.lineWidth = 3; g.beginPath(); g.moveTo(500, 0); g.lineTo(500, 800); g.moveTo(0, 400); g.lineTo(1000, 400); g.stroke();
    g.strokeStyle = '#7dffb0'; g.lineWidth = 9; g.lineJoin = 'round'; g.beginPath(); tracePoints(s, 900).forEach(([x, y], i) => (i ? g.lineTo(x * 100, 400 - y * 100) : g.moveTo(0, 400 - y * 100))); g.stroke(); tex.needsUpdate = true;
    this.kT.rotation.z = knobAngle(s.t, TIME_DIV.length - 1); this.kV.rotation.z = knobAngle(s.v, VOLT_DIV.length - 1); this.kF.rotation.z = knobAngle(Math.log(s.hz / 20), Math.log(250)); this.kA.rotation.z = knobAngle(s.peak, 10); this.read.show(`${s.hz} Hz`, ''); this.refreshSelection(); this.wake();
  }
}
