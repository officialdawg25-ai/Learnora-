// Bench apparatus in the shared PhysicsLab room for PL-10 (refraction) and PL-11 (resistor networks).
// Rays and displays come from the engine's state only.

import * as THREE from 'three';
import { BLOCK_R_MM, exitDeg, OFFSET_MM, refractedDeg, type RState } from '../engine/refraction';
import { MARKED, currentRow, networkName, type NWState } from '../engine/networks';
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
    const block = new THREE.Mesh(new THREE.CylinderGeometry(this.Rm, this.Rm, 0.02, 48, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshPhysicalMaterial({ color: 0xcfeee9, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false }));
    block.position.copy(this.C).setY(BENCH + 0.011); s.add(block);
    this.apparatus({ id: 'block', name: 'Semicircular glass block', category: 'Optics', purpose: 'Light bends at its flat face; along the radius it leaves the curved face without bending.', summary: () => 'Flat face towards the ray box.', parts: this.since(a2) });
    const a3 = this.count;
    const rb = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.05, 0.05), this.mat(0x2b2f33, 0.5)); this.box.add(rb); s.add(this.box);
    this.apparatus({ id: 'raybox', name: 'Ray box', category: 'Light source', purpose: 'Sends a narrow ray at the angle you set.', summary: () => this.box.visible ? 'Switched on.' : 'Not yet set.', parts: this.since(a3) });
    for (const [c, o] of [[0xffb000, 1], [0xff6a00, 1], [0xff6a00, 1], [0xffb000, 0.35]] as const) { const l = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o })); s.add(l); this.rays.push(l); }
    const normalLine = new THREE.Mesh(new THREE.BoxGeometry(0.0012, 0.0005, 0.44), new THREE.MeshBasicMaterial({ color: 0x3a5a7a })); normalLine.position.copy(this.C).setY(BENCH + 0.0228); s.add(normalLine);
    this.start();
  }
  protected view(portrait: boolean) { return { target: this.C.clone(), dist: portrait ? 0.85 : 0.7, fov: portrait ? 62 : 46, lift: portrait ? 1.6 : 1.3 }; }
  setState(s: RState) {
    // Rays are drawn just above the block so they stay visible.
    const R = this.Rm; const y = BENCH + 0.0235; const at = (x: number, z: number) => new THREE.Vector3(this.C.x + x, y, this.C.z + z);
    if (s.trueDeg === null) { this.rays.forEach((r) => (r.visible = false)); this.box.visible = false; this.wake(); return; }
    const i = rad(s.trueDeg); const x0 = s.centred ? 0 : (OFFSET_MM / 1000) * 2; const L = 0.22;
    // Flat face along x (z = 0), glass on +z. Incident ray comes from −z at angle i.
    const src = at(x0 - L * Math.sin(i), -L * Math.cos(i)); const hit = at(x0, 0);
    this.box.visible = true; this.box.position.copy(src).setY(BENCH + 0.025); this.box.lookAt(hit.clone().setY(BENCH + 0.025)); this.box.rotateY(Math.PI / 2);
    const r = rad(refractedDeg(s)!); const e = rad(exitDeg(s)!);
    const exitP = at(R * Math.sin(e), R * Math.cos(e));
    // Emergent ray: along the radius when centred; otherwise bent at the curved face (Snell at the exit).
    const dIn = new THREE.Vector3(Math.sin(r), 0, Math.cos(r)); const nrm = new THREE.Vector3(Math.sin(e), 0, Math.cos(e));
    const cosA = dIn.dot(nrm); const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)) * Math.sign(dIn.x * nrm.z - dIn.z * nrm.x || 1); const sinB = Math.max(-1, Math.min(1, s.n * sinA));
    const b = Math.asin(sinB); const out = nrm.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -b);
    const geo = (pts: THREE.Vector3[]) => new THREE.TubeGeometry(new THREE.LineCurve3(pts[0], pts[1]), 1, 0.0013, 6, false);
    const set = (k: number, pts: THREE.Vector3[]) => { this.rays[k].geometry.dispose(); this.rays[k].geometry = geo(pts); this.rays[k].visible = true; };
    set(0, [src, hit]); set(1, [hit, exitP]); set(2, [exitP, exitP.clone().add(out.multiplyScalar(0.12))]); set(3, [hit, at(x0 + L * Math.sin(i), -L * Math.cos(i))]);
    this.wake();
  }
}

// PL-11: a resistor board with three resistors, links drawn for the chosen network, the supply and two
// meters.
type Lcd = { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };
const BANDS: Record<number, number[]> = { 47: [0xd6b21c, 0x6b2fa0, 0x111111, 0xc8a23c], 100: [0x6b3e1f, 0x111111, 0x6b3e1f, 0xc8a23c], 220: [0xc0392b, 0xc0392b, 0x6b3e1f, 0xc8a23c] };
export class NetworksScene extends PhysicsRoomScene {
  private links = new THREE.Group(); private resistors: THREE.Group[] = []; private aLcd: Lcd; private vLcd: Lcd; private panel: Lcd; private Y = BENCH + 0.02; private key = '';
  constructor(host: HTMLElement, lost: () => void) {
    super(host, lost, ['Series: R = R1 + R2 + …', 'Parallel: 1/R = 1/R1 + 1/R2 + …', 'P = V² / R']);
    const s = this.scene; s.add(this.links);
    const b1 = this.count;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.2), this.mat(0xe8dfc8, 0.8)); board.position.set(0.02, BENCH + 0.005, -0.3); s.add(board);
    this.apparatus({ id: 'board', name: 'Resistor board', category: 'Electrical', purpose: 'Holds the three resistors and the links between them.', summary: () => 'Links are drawn for the network you choose.', parts: this.since(b1) });
    const b2 = this.count;
    MARKED.forEach((m, i) => {
      const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 16), this.mat(0xd7c39a, 0.6)); body.rotation.z = Math.PI / 2; g.add(body);
      BANDS[m].forEach((c, k) => { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0063, 0.0063, 0.003, 16), this.mat(c, 0.5, k === 3 ? 0.7 : 0)); band.rotation.z = Math.PI / 2; band.position.x = -0.011 + k * 0.006 + (k === 3 ? 0.004 : 0); g.add(band); });
      const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.09, 6), this.steel()); lead.rotation.z = Math.PI / 2; g.add(lead);
      const tag = this.canvas(256, 64); tag.g.fillStyle = '#1b2430'; tag.g.font = 'bold 40px Arial'; tag.g.fillText(`R${i + 1}  ${m} Ω`, 14, 46);
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.0175), new THREE.MeshBasicMaterial({ map: tag.tex, transparent: true })); t.rotation.x = -Math.PI / 2; t.position.set(0, -0.009, 0.022); g.add(t);
      g.position.set(0.02, this.Y, -0.36 + i * 0.06); s.add(g); this.resistors.push(g);
    });
    this.apparatus({ id: 'resistors', name: 'Resistors R1, R2 and R3', category: 'Component', purpose: 'The resistors you connect in series or in parallel. Each is labelled with its marked value.', summary: () => 'Chosen resistors are raised.', parts: this.since(b2) });
    const b3 = this.count;
    const psu = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.16), this.mat(0xd9dcd6, 0.6)); psu.position.set(-0.36, BENCH + 0.055, -0.3); s.add(psu);
    this.panel = this.canvas(512, 256); const front = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ map: this.panel.tex })); front.position.set(-0.36, BENCH + 0.06, -0.219); s.add(front);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides the d.c. voltage.', summary: () => 'Its panel shows the dial setting and the chosen network.', parts: this.since(b3) });
    const b4 = this.count;
    const meter = (x: number, z: number, label: string): Lcd => {
      const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.15), this.mat(0xe0b52a, 0.6)));
      const lcd = this.canvas(256, 128); const face = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshBasicMaterial({ map: lcd.tex })); face.rotation.x = -Math.PI / 2; face.position.set(0, 0.0128, -0.03); g.add(face);
      const tag = this.canvas(256, 64); tag.g.fillStyle = '#1b1b1b'; tag.g.fillRect(0, 0, 256, 64); tag.g.fillStyle = '#f2f2f2'; tag.g.font = 'bold 34px Arial'; tag.g.textAlign = 'center'; tag.g.fillText(label, 128, 44);
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.015), new THREE.MeshBasicMaterial({ map: tag.tex })); t.rotation.x = -Math.PI / 2; t.position.set(0, 0.0128, 0.02); g.add(t);
      g.position.set(x, BENCH + 0.0125, z); s.add(g); return lcd;
    };
    this.aLcd = meter(0.3, -0.42, 'AMMETER mA'); this.vLcd = meter(0.3, -0.16, 'VOLTMETER V');
    this.apparatus({ id: 'meters', name: 'Ammeter and voltmeter', category: 'Measuring', purpose: 'Measure the total current and the voltage across the network.', summary: () => 'Two multimeters. Read their displays.', parts: this.since(b4) });
    this.start();
  }
  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.04, BENCH + 0.02, -0.29), dist: portrait ? 0.95 : 1.05, fov: portrait ? 64 : 46, lift: portrait ? 0.75 : 0.6 }; }
  private lcd(l: Lcd, text: string) { l.g.fillStyle = '#b9c4a6'; l.g.fillRect(0, 0, 256, 128); l.g.fillStyle = '#1b2016'; l.g.font = 'bold 72px "Courier New", monospace'; l.g.textAlign = 'center'; l.g.fillText(text, 128, 92); l.tex.needsUpdate = true; }
  setState(s: NWState) {
    const key = `${s.chosen.join()}|${s.mode}`; if (key !== this.key) { this.key = key; this.drawLinks(s); }
    const last = (inst: string) => [...s.measurements].reverse().find((m) => m.instrument === inst);
    const a = s.on ? last('ammeter') : undefined, v = s.on ? last('voltmeter') : undefined;
    this.lcd(this.aLcd, a ? (a.displayedValue < 20 ? a.displayedValue.toFixed(2) : a.displayedValue.toFixed(1)) : s.on ? '- - -' : 'OFF'); this.lcd(this.vLcd, v ? v.displayedValue.toFixed(2) : s.on ? '- - -' : 'OFF');
    const g = this.panel.g; g.fillStyle = '#2b2f33'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#e8ecef'; g.font = 'bold 30px Arial'; g.fillText('DC SUPPLY 0–6 V', 24, 48);
    g.fillStyle = '#10161a'; g.fillRect(24, 74, 250, 110); g.fillStyle = '#ff8a3d'; g.font = 'bold 76px "Courier New", monospace'; g.fillText(s.dialV.toFixed(1), 40, 158);
    g.fillStyle = '#e8ecef'; g.font = 'bold 26px Arial'; const row = currentRow(s); g.fillText(row ? networkName(row) : 'no network', 290, 150);
    g.fillStyle = s.on ? '#3ddc5a' : '#3a3f44'; g.beginPath(); g.arc(450, 70, 22, 0, Math.PI * 2); g.fill(); this.panel.tex.needsUpdate = true;
    this.resistors.forEach((r, i) => { r.position.y = this.Y + (s.chosen[i] ? 0.004 : 0); });
    this.refreshSelection(); this.wake();
  }
  private drawLinks(s: NWState) {
    for (const c of [...this.links.children]) { const m = c as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.links.remove(c); }
    const set = s.chosen.flatMap((c, i) => (c ? [i] : [])); if (!set.length) return;
    const zOf = (i: number) => -0.36 + i * 0.06; const L = new THREE.Vector3(-0.025, this.Y, 0), R = new THREE.Vector3(0.065, this.Y, 0);
    const seg = (a: THREE.Vector3, b: THREE.Vector3, color: number) => { const mid = a.clone().lerp(b, 0.5); mid.y += 0.015; this.links.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 16, 0.0018, 6, false), this.mat(color, 0.55))); };
    const left = (i: number) => L.clone().setZ(zOf(i)), right = (i: number) => R.clone().setZ(zOf(i));
    const inT = new THREE.Vector3(-0.12, this.Y, -0.3), outT = new THREE.Vector3(0.16, this.Y, -0.3);
    if (set.length === 1 || s.mode === 'parallel') { for (const i of set) { seg(inT, left(i), 0xc0392b); seg(right(i), outT, 0x222222); } }
    else { seg(inT, left(set[0]), 0xc0392b); for (let k = 0; k < set.length - 1; k++) seg(right(set[k]), left(set[k + 1]), 0x3a6fb0); seg(right(set[set.length - 1]), outT, 0x222222); }
    seg(new THREE.Vector3(-0.25, this.Y, -0.3), inT, 0xc0392b); seg(outT, new THREE.Vector3(0.3, this.Y, -0.36), 0x222222); seg(inT, new THREE.Vector3(0.28, this.Y, -0.17), 0xc0392b); seg(outT, new THREE.Vector3(0.32, this.Y, -0.17), 0x222222);
  }
}
