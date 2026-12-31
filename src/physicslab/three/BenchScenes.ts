// Bench apparatus in the shared PhysicsLab room for PL-10 (refraction) and PL-11 (resistor networks).
// Rays and displays come from the engine's state only.

import * as THREE from 'three';
import { BLOCK_R_MM, exitDeg, OFFSET_MM, refractedDeg, type RState } from '../engine/refraction';
import { MARKED, SUPPLY_MAX_V, builtNetwork, networkName, nwDisplays, type NWState } from '../engine/networks';
import { mesh, rbox } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { multimeter, supply } from '../../science/stage/objects/instruments';
import { lampCase } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';
import { WiredScene } from './WiredScene';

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

// PL-11: three resistors on their own boards, a supply and two meters, which the learner wires.
export class NetworksScene extends WiredScene {
  private psu = supply(SUPPLY_MAX_V, { width: 0.22 }); private A = multimeter('A'); private V = multimeter('V'); private s: NWState | null = null;
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['Series: R = R1 + R2 + …', 'Parallel: 1/R = 1/R1 + 1/R2 + …', 'P = V² / R']);
    const s = this.scene, V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), front = V3(0, 0, 1), up = V3(0, 1, 0);
    const boards = MARKED.map((ohms, i) => {
      const id = `R${i + 1}`, b = this.resistorBoard(ohms, `${id}   ${ohms} Ω`); b.position.set(0.035, BENCH, -0.36 + i * 0.115); s.add(b);
      this.apparatus({ id, name: `Resistor ${id}`, category: 'Component', purpose: `Marked ${ohms} Ω, within 5 %, rated 0.25 W. Join it to the others in series or in parallel.`, summary: () => { const n = (this.s?.leads ?? []).filter((l) => l.a.startsWith(id) || l.b.startsWith(id)).length; return n ? `${n} lead${n > 1 ? 's' : ''} plugged in.` : 'Not connected yet.'; }, actions: () => this.ends(`${id}.a`, `${id}.b`), parts: [b] }); return b;
    });
    this.psu.group.position.set(-0.43, BENCH, -0.33); this.psu.group.rotation.y = 0.1; s.add(this.psu.group);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides the d.c. voltage. Current leaves at + and returns at −.', summary: () => `Set to ${(this.s?.dialV ?? 0).toFixed(1)} V, ${this.s?.on ? 'switched on' : 'switched off'}${this.s?.tripped ? '. Its cut-out has opened' : ''}.`, actions: () => [{ id: 'volts', label: 'Set the voltage…' }, this.s?.on ? { id: 'off', label: 'Switch off' } : { id: 'on', label: 'Switch on', primary: true }, ...this.ends('supply.+', 'supply.-')], gesture: 'Drag the VOLTS knob right for more, left for less; click the green switch', parts: [this.psu.group] });
    this.A.group.position.set(-0.2, BENCH, -0.27); this.A.group.rotation.y = 0.06; this.V.group.position.set(0.285, BENCH, -0.24); this.V.group.rotation.y = -0.12; s.add(this.A.group, this.V.group);
    this.apparatus({ id: 'ammeter', name: 'Ammeter', category: 'Measuring', purpose: 'Measures the current through it. It goes in series with the whole network.', summary: () => (this.s?.fuseOk === false ? 'Its fuse has blown.' : 'Current should go in at + and come out at − (COM).'), actions: () => [...(this.s?.fuseOk === false && !this.s.on ? [{ id: 'fuse', label: 'Replace the fuse' }] : []), ...this.ends('ammeter.+', 'ammeter.-')], parts: [this.A.group] });
    this.apparatus({ id: 'voltmeter', name: 'Voltmeter', category: 'Measuring', purpose: 'Measures the voltage between its two leads. It goes in parallel with the whole network.', summary: () => 'Its + goes to the side nearer the supply’s +.', actions: () => this.ends('voltmeter.+', 'voltmeter.-'), parts: [this.V.group] });
    const m = (id: string, q: typeof this.A) => [{ id: `${id}.+`, on: q.group, at: q.sockets.red, dir: q.out, side: front }, { id: `${id}.-`, on: q.group, at: q.sockets.black, dir: q.out, side: front }];
    this.socketsAt([this.psu.group, this.A.group, this.V.group, ...boards], [{ id: 'supply.+', on: this.psu.group, at: this.psu.plus, dir: front, side: front }, { id: 'supply.-', on: this.psu.group, at: this.psu.minus, dir: front, side: front }, ...m('ammeter', this.A), ...m('voltmeter', this.V),
      ...boards.flatMap((b, i) => [{ id: `R${i + 1}.a`, on: b, at: V3(-0.065, 0.0175, -0.006), dir: up, side: V3(-1, 0, 0) }, { id: `R${i + 1}.b`, on: b, at: V3(0.065, 0.0175, -0.006), dir: up, side: V3(1, 0, 0) }])]);
    this.controls.add(
      { id: 'volts', kind: 'turn', label: 'Supply', size: 0.022, min: 0, max: SUPPLY_MAX_V, step: 0.1, at: () => this.psu.knob.localToWorld(new THREE.Vector3(0, 0, 0.017)), value: () => this.s?.dialV ?? 0, show: (v) => this.psu.turn(v), format: (v) => `${v.toFixed(1)} V`, commit: (v) => this.ui?.act('volts', v) },
      { id: 'switch', kind: 'press', label: 'On/off switch', size: 0.014, min: 0, max: 1, step: 1, at: () => this.psu.rocker.getWorldPosition(new THREE.Vector3()), value: () => (this.s?.on ? 1 : 0), commit: () => this.ui?.act(this.s?.on ? 'off' : 'on') },
    );
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.07, BENCH + 0.03, -0.24), dist: portrait ? 1.06 : 0.98, fov: portrait ? 64 : 46, lift: portrait ? 0.74 : 0.52 }; }
  protected footprints(): [number, number, number, number][] { return [[-0.43, -0.42, 0.3, 0.26], [-0.2, -0.34, 0.14, 0.22], [0.29, -0.31, 0.14, 0.22], ...[0, 1, 2].map((i) => [0.035, -0.36 + i * 0.115, 0.24, 0.11] as [number, number, number, number])]; }
  setState(s: NWState) {
    this.s = s; this.showLeads(s.leads, !s.on);
    const d = nwDisplays(s); this.A.lcd.show(d.mA === null ? '- - -' : `${d.mA.toFixed(Math.abs(d.mA) < 20 ? 2 : 1)} mA`, s.fuseOk ? '' : 'FUSE'); this.V.lcd.show(d.V === null ? '- - -' : `${d.V.toFixed(2)} V`);
    const b = builtNetwork(s); this.psu.set(s.dialV, s.on && !s.tripped, s.tripped ? 'CUT-OUT OPEN' : b ? networkName(b.row) : '');
    this.refreshSelection(); this.wake();
  }
}
