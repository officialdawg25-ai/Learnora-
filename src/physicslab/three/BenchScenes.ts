// Bench apparatus in the shared PhysicsLab room for PL-10 (refraction) and PL-11 (resistor networks).
// Rays and displays come from the engine's state only.

import * as THREE from 'three';
import { BLOCK_R_MM, exitDeg, OFFSET_MM, refractedDeg, type RState } from '../engine/refraction';
import { MARKED, SUPPLY_MAX_V, currentRow, networkName, type NWState } from '../engine/networks';
import { mesh, rbox } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { multimeter, resistor, socket, supply } from '../../science/stage/objects/instruments';
import { disposeTree, lead, printed } from '../../science/stage/objects/parts';
import { lampCase } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';

const rad = (d: number) => (d * Math.PI) / 180;

// PL-10: polar paper, a semicircular glass block, a ray box and the incident, refracted, emergent and
// faint reflected rays.
export class RefractionScene extends PhysicsRoomScene {
  private rays: THREE.Mesh[] = []; private box = new THREE.Group(); private C = new THREE.Vector3(0, BENCH + 0.004, -0.25); private Rm = BLOCK_R_MM / 1000 * 2; // drawn at 2× scale
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['n₁ sin i = n₂ sin r', 'n = gradient of sin i against sin r', 'sin c = 1 / n']);
    const s = this.scene;
    const a1 = this.count;
    const paper = this.canvas(1024, 1024); const g = paper.g; g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = '#9db6cf'; g.lineWidth = 2;
    for (let r = 100; r <= 480; r += 95) { g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2); g.stroke(); }
    for (let d = 0; d < 360; d += 10) { const a = rad(d); g.lineWidth = d % 90 === 0 ? 4 : 1.5; g.beginPath(); g.moveTo(512, 512); g.lineTo(512 + 480 * Math.sin(a), 512 - 480 * Math.cos(a)); g.stroke();
      if (d % 30 === 0) { g.fillStyle = '#3a5a7a'; g.font = 'bold 26px Arial'; const v = d <= 90 ? d : d <= 180 ? 180 - d : d <= 270 ? d - 180 : 360 - d; g.fillText(`${v}°`, 512 + 500 * Math.sin(a) - 18, 512 - 500 * Math.cos(a) + 9); } }
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshStandardMaterial({ map: paper.tex, roughness: 0.9 })); pm.rotation.x = -Math.PI / 2; pm.position.copy(this.C).setY(BENCH + 0.001); s.add(pm);
    this.apparatus({ id: 'paper', name: 'Polar paper', category: 'Measuring', purpose: 'Angles are read from it, measured from the normal.', summary: () => 'The block is centred on it.', parts: this.since(a1) });
    const a2 = this.count;
    // Polished glass: clear, with green-tinted edges where the eye looks through its length.
    const clear = dress(new THREE.MeshPhysicalMaterial({ color: 0xd9efe9, roughness: 0.03, transparent: true, opacity: 0.26, depthWrite: false, clearcoat: 1 }), { glass: { edge: 0.8, tint: 0x7fb3a2 } });
    const half = new THREE.Shape(); half.absarc(0, 0, this.Rm, Math.PI, Math.PI * 2, false); half.closePath(); const bg = new THREE.ExtrudeGeometry(half, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.0008, bevelSegments: 2, curveSegments: 64 }); bg.rotateX(-Math.PI / 2);
    const block = new THREE.Mesh(bg, clear); block.position.copy(this.C).setY(BENCH + 0.002); s.add(block);
    this.apparatus({ id: 'block', name: 'Semicircular glass block', category: 'Optics', purpose: 'Light bends at its flat face; along the radius it leaves the curved face without bending.', summary: () => 'Flat face towards the ray box.', parts: this.since(a2) });
    const a3 = this.count;
    const rb = lampCase(this.lib, 0.1, 0.05, 0.056); rb.rotation.y = -Math.PI / 2; this.box.add(rb); // its slit faces +z, the way lookAt points it
    this.box.add(mesh(new THREE.PlaneGeometry(0.0035, 0.03), new THREE.MeshBasicMaterial({ color: 0xfff0b8 }), [0, 0, 0.0503], { cast: false })); this.box.add(mesh(rbox(0.026, 0.04, 0.003, 0.001, 1), this.lib.get('plasticDark'), [0, 0, 0.0488])); s.add(this.box);
    this.apparatus({ id: 'raybox', name: 'Ray box', category: 'Light source', purpose: 'Sends a narrow ray at the angle you set.', summary: () => this.box.visible ? 'Switched on.' : 'Not yet set.', actions: () => [{ id: 'angle', label: 'Set the angle…' }], gesture: 'Drag the ray box round the paper', parts: this.since(a3) });
    this.controls.add({ id: 'angle', kind: 'slide', label: 'Angle of incidence', size: 0.045, min: 0, max: 80, step: 1, ready: () => this.box.visible, at: () => this.box.position.clone(), value: () => this.st?.setDeg ?? 0, format: (v) => `${v}°`,
      along: (ray) => { const p = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BENCH + 0.025)), new THREE.Vector3()); return p ? (Math.atan2(this.C.x - p.x, Math.max(1e-3, this.C.z - p.z)) * 180) / Math.PI : null; },
      show: (v) => { const i = rad(v), hit = new THREE.Vector3(this.C.x + (this.st?.centred === false ? (OFFSET_MM / 1000) * 2 : 0), BENCH + 0.027, this.C.z); this.box.position.set(hit.x - 0.22 * Math.sin(i), hit.y, hit.z - 0.22 * Math.cos(i)); this.box.lookAt(hit); if (v !== this.st?.setDeg) this.rays.forEach((r) => (r.visible = false)); else if (this.st) this.setState(this.st); }, commit: (v) => this.ui?.act('angle', v) });
    for (const [c, o] of [[0xffb000, 1], [0xff6a00, 1], [0xff6a00, 1], [0xffb000, 0.35]] as const) { const l = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o })); s.add(l); this.rays.push(l); }
    const normalLine = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.0005, 0.44), new THREE.MeshBasicMaterial({ color: 0x3a5a7a })); normalLine.position.copy(this.C).setY(BENCH + 0.0228); s.add(normalLine);
    this.start();
  }
  protected view(portrait: boolean) { return { target: this.C.clone(), dist: portrait ? 0.72 : 0.55, fov: portrait ? 62 : 46, lift: portrait ? 1.2 : 0.8 }; }
  private st: RState | null = null;
  setState(s: RState) {
    this.st = s;
    // Rays are drawn just above the block so they stay visible.
    const R = this.Rm; const y = BENCH + 0.0235; const at = (x: number, z: number) => new THREE.Vector3(this.C.x + x, y, this.C.z + z);
    if (s.trueDeg === null) { this.rays.forEach((r) => (r.visible = false)); this.box.visible = false; this.wake(); return; }
    const i = rad(s.trueDeg); const x0 = s.centred ? 0 : (OFFSET_MM / 1000) * 2; const L = 0.22;
    // Flat face along x (z = 0), glass on +z. Incident ray comes from −z at angle i.
    const src = at(x0 - L * Math.sin(i), -L * Math.cos(i)); const hit = at(x0, 0);
    this.box.visible = true; this.box.position.copy(src).setY(BENCH + 0.027); this.box.lookAt(hit.clone().setY(BENCH + 0.027));
    const r = rad(refractedDeg(s)!); const e = rad(exitDeg(s)!);
    const exitP = at(R * Math.sin(e), R * Math.cos(e));
    // Emergent ray: along the radius when centred; otherwise bent at the curved face (Snell at the exit).
    const dIn = new THREE.Vector3(Math.sin(r), 0, Math.cos(r)); const nrm = new THREE.Vector3(Math.sin(e), 0, Math.cos(e));
    const cosA = dIn.dot(nrm); const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)) * Math.sign(dIn.x * nrm.z - dIn.z * nrm.x || 1); const sinB = Math.max(-1, Math.min(1, s.n * sinA));
    const b = Math.asin(sinB); const out = nrm.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -b);
    const geo = (pts: THREE.Vector3[]) => new THREE.TubeGeometry(new THREE.LineCurve3(pts[0], pts[1]), 1, 0.0012, 8, false);
    const set = (k: number, pts: THREE.Vector3[]) => { this.rays[k].geometry.dispose(); this.rays[k].geometry = geo(pts); this.rays[k].visible = true; };
    set(0, [src, hit]); set(1, [hit, exitP]); set(2, [exitP, exitP.clone().add(out.multiplyScalar(0.12))]); set(3, [hit, at(x0 + L * Math.sin(i), -L * Math.cos(i))]);
    this.wake();
  }
}

// PL-11: a resistor board with three resistors, links drawn for the chosen network, the supply and two
// meters.
const RED = 0xc62a20, BLACK = 0x17191b;
export class NetworksScene extends PhysicsRoomScene {
  private links = new THREE.Group(); private resistors: THREE.Group[] = []; private psu = supply(SUPPLY_MAX_V, { width: 0.22 }); private A = multimeter('A'); private V = multimeter('V'); private Y = BENCH + 0.028; private key = ''; private s: NWState | null = null; private B = new THREE.Vector3(0.0, BENCH, -0.24);
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['Series: R = R1 + R2 + …', 'Parallel: 1/R = 1/R1 + 1/R2 + …', 'P = V² / R']);
    const s = this.scene; s.add(this.links); const board = new THREE.Group(); board.position.copy(this.B); s.add(board);
    board.add(mesh(rbox(0.34, 0.012, 0.23, 0.004, 3), this.lib.get('plywood'), [0, 0.006, 0])); for (const [x, c] of [[-0.15, RED], [0.15, BLACK]] as const) { const t = socket(c, 0.0078); t.position.set(x, 0.012, 0); board.add(t); board.add(mesh(new THREE.CylinderGeometry(0.0019, 0.0019, 0.015, 10), this.lib.get('brass'), [x, 0.022, 0])); }
    this.apparatus({ id: 'board', name: 'Resistor board', category: 'Electrical', purpose: 'Holds the three resistors and the links between them.', summary: () => 'Links are drawn for the network you choose.', parts: [board] });
    MARKED.forEach((m, i) => {
      const g = new THREE.Group(); g.add(resistor(m, 1.35, 0.1)); for (const x of [-0.05, 0.05]) g.add(mesh(new THREE.CylinderGeometry(0.0024, 0.003, 0.018, 12), this.lib.get('brass'), [x, -0.0075, 0]));
      const tag = printed(0.078, 0.0165, 512, (c, W, H) => { c.fillStyle = '#f7f5ec'; c.fillRect(0, 0, W, H); c.fillStyle = '#1b2430'; c.font = 'bold 74px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`R${i + 1}   ${m} Ω`, W / 2, H * 0.54); }); tag.rotation.x = -Math.PI / 2; tag.position.set(0, -0.0153, 0.0265); g.add(tag);
      g.position.set(this.B.x, this.Y, this.zOf(i)); s.add(g); this.resistors.push(g);
    });
    this.apparatus({ id: 'resistors', name: 'Resistors R1, R2 and R3', category: 'Component', purpose: 'The resistors you connect in series or in parallel. Each is labelled with its marked value.', summary: () => 'Chosen resistors are raised and linked.', parts: [...this.resistors] });
    this.psu.group.position.set(-0.33, BENCH, -0.27); this.psu.group.rotation.y = 0.1; s.add(this.psu.group);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides the d.c. voltage.', summary: () => `Set to ${(this.s?.dialV ?? 0).toFixed(1)} V, ${this.s?.on ? 'switched on' : 'switched off'}.`, actions: () => [{ id: 'volts', label: 'Set the voltage…' }, this.s?.on ? { id: 'off', label: 'Switch off' } : { id: 'on', label: 'Switch on', primary: true }], gesture: 'Drag the VOLTS knob right for more, left for less; click the green switch', parts: [this.psu.group] });
    this.A.group.position.set(0.27, BENCH, -0.18); this.V.group.position.set(0.38, BENCH, -0.18); this.V.group.rotation.y = this.A.group.rotation.y = -0.12; s.add(this.A.group, this.V.group);
    this.apparatus({ id: 'ammeter', name: 'Ammeter', category: 'Measuring', purpose: 'Measures the total current from the supply.', summary: () => 'In series with the whole network.', parts: [this.A.group] });
    this.apparatus({ id: 'voltmeter', name: 'Voltmeter', category: 'Measuring', purpose: 'Measures the voltage across the network.', summary: () => 'In parallel with the network.', parts: [this.V.group] });
    this.controls.add(
      { id: 'volts', kind: 'turn', label: 'Supply', size: 0.022, min: 0, max: SUPPLY_MAX_V, step: 0.1, at: () => this.psu.knob.localToWorld(new THREE.Vector3(0, 0, 0.017)), value: () => this.s?.dialV ?? 0, show: (v) => this.psu.turn(v), format: (v) => `${v.toFixed(1)} V`, commit: (v) => this.ui?.act('volts', v) },
      { id: 'switch', kind: 'press', label: 'On/off switch', size: 0.014, min: 0, max: 1, step: 1, at: () => this.psu.rocker.getWorldPosition(new THREE.Vector3()), value: () => (this.s?.on ? 1 : 0), commit: () => this.ui?.act(this.s?.on ? 'off' : 'on') },
    );
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(0.0, BENCH + 0.03, -0.26), dist: portrait ? 1.12 : 0.98, fov: portrait ? 64 : 46, lift: portrait ? 0.78 : 0.52 }; }
  protected footprints(): [number, number, number, number][] { return [[-0.33, -0.36, 0.3, 0.26], [0, -0.24, 0.42, 0.3], [0.28, -0.25, 0.14, 0.22], [0.39, -0.25, 0.14, 0.22]]; }
  private zOf(i: number) { return this.B.z - 0.075 + i * 0.068; }
  setState(s: NWState) {
    this.s = s; const key = `${s.chosen.join()}|${s.mode}`; if (key !== this.key) { this.key = key; this.drawLinks(s); }
    const last = (inst: string) => [...s.measurements].reverse().find((m) => m.instrument === inst);
    const a = s.on ? last('ammeter') : undefined, v = s.on ? last('voltmeter') : undefined;
    this.A.lcd.show(a ? `${a.displayedValue < 20 ? a.displayedValue.toFixed(2) : a.displayedValue.toFixed(1)} mA` : s.on ? '- - -' : 'OFF'); this.V.lcd.show(v ? `${v.displayedValue.toFixed(2)} V` : s.on ? '- - -' : 'OFF');
    const row = currentRow(s); this.psu.set(s.dialV, s.on, row ? networkName(row) : 'no network');
    this.resistors.forEach((r, i) => { r.position.y = this.Y + (s.chosen[i] ? 0.004 : 0); });
    this.refreshSelection(); this.wake();
  }
  private drawLinks(s: NWState) {
    for (const c of [...this.links.children]) disposeTree(c); this.scene.updateMatrixWorld(true);
    const { x, z } = this.B, inT = new THREE.Vector3(x - 0.15, this.Y, z), outT = new THREE.Vector3(x + 0.15, this.Y, z), at = (i: number, side: 1 | -1) => new THREE.Vector3(x + side * 0.05, this.Y + 0.004, this.zOf(i));
    const seg = (a: THREE.Vector3, b: THREE.Vector3, c: number, sag = 0.006) => { this.links.add(lead(a, b, c, { sag })); }, w = (m: typeof this.A, k: 'red' | 'black') => m.group.localToWorld(m.sockets[k].clone()), up = new THREE.Vector3(0, 0.005, 0);
    const set = s.chosen.flatMap((c, i) => (c ? [i] : [])); if (!set.length) return;
    if (set.length === 1 || s.mode === 'parallel') for (const i of set) { seg(inT, at(i, -1), RED); seg(at(i, 1), outT, BLACK); }
    else { seg(inT, at(set[0], -1), RED); for (let k = 0; k < set.length - 1; k++) seg(at(set[k], 1), at(set[k + 1], -1), 0x2f63ad, 0.02); seg(at(set[set.length - 1], 1), outT, BLACK); }
    seg(this.psu.group.localToWorld(this.psu.plus.clone()).add(up), inT, RED, 0.02); seg(outT, w(this.A, 'red'), BLACK, 0.02); seg(w(this.A, 'black'), this.psu.group.localToWorld(this.psu.minus.clone()).add(up), BLACK, 0.06); seg(inT, w(this.V, 'red'), RED, 0.05); seg(outT, w(this.V, 'black'), BLACK, 0.03);
  }
}
