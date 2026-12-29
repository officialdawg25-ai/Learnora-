// PL-03 apparatus in the shared PhysicsLab room: a variable DC power supply, a switch, a 100 Ω resistor
// (brown-black-brown-gold) on a component board, and two digital multimeters (ammeter and voltmeter),
// with leads drawn exactly as the learner wired them. Meter displays and the supply panel show the
// engine's values (meterDisplays); the view computes nothing about the circuit itself.

import * as THREE from 'three';
import { meterDisplays, type OState, type Placement } from '../engine/ohm';
import { BENCH, PhysicsRoomScene } from './room';

const Y = BENCH + 0.022; // terminal height above the bench
const P = {
  pPlus: new THREE.Vector3(-0.4, Y, -0.205), pMinus: new THREE.Vector3(-0.5, Y, -0.205),
  s1: new THREE.Vector3(-0.25, Y, -0.24), s2: new THREE.Vector3(-0.16, Y, -0.24),
  r1: new THREE.Vector3(-0.02, Y, -0.3), r2: new THREE.Vector3(0.1, Y, -0.3),
  a1: new THREE.Vector3(0.27, Y, -0.33), a2: new THREE.Vector3(0.35, Y, -0.33),
  v1: new THREE.Vector3(0.0, Y, -0.1), v2: new THREE.Vector3(0.08, Y, -0.1),
};

type Lcd = { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };

export class OhmScene extends PhysicsRoomScene {
  private wires = new THREE.Group(); private lever: THREE.Mesh;
  private ammeterLcd: Lcd; private voltmeterLcd: Lcd; private panel: Lcd;
  private wiring = ''; private on = false;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['V = I · R', 'R = gradient of V against I', 'P = V² / R']);
    const s = this.scene; s.add(this.wires);
    const a1 = this.count;
    // Power supply with its front panel (dial setting and power light).
    const psu = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.18), this.mat(0xd9dcd6, 0.6)); psu.position.set(-0.45, BENCH + 0.06, -0.3); s.add(psu);
    this.panel = this.canvas(512, 256);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), new THREE.MeshBasicMaterial({ map: this.panel.tex })); front.position.set(-0.45, BENCH + 0.065, -0.209); s.add(front);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides an adjustable d.c. voltage.', summary: () => 'Its front panel shows the dial setting and whether it is on.', parts: this.since(a1) });
    const a2 = this.count;
    // Switch: a base with a lever.
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.015, 0.05), this.mat(0x2b2f33, 0.5)); sw.position.set(-0.205, BENCH + 0.0075, -0.24); s.add(sw);
    this.lever = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.004, 0.012), this.mat(0xb8bec4, 0.3, 0.8)); this.lever.position.set(-0.205, BENCH + 0.02, -0.24); s.add(this.lever);
    this.apparatus({ id: 'switch', name: 'Switch', category: 'Electrical', purpose: 'Opens and closes the circuit.', summary: () => this.on ? 'Closed.' : 'Open.', parts: this.since(a2) });
    const a3 = this.count;
    // Component board with the resistor and its colour bands.
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.01, 0.09), this.mat(0xe8dfc8, 0.8)); board.position.set(0.04, BENCH + 0.005, -0.3); s.add(board);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 16), this.mat(0xd7c39a, 0.6)); body.rotation.z = Math.PI / 2; body.position.set(0.04, BENCH + 0.018, -0.3); s.add(body);
    [0x6b3e1f, 0x111111, 0x6b3e1f, 0xc8a23c].forEach((c, i) => { const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0063, 0.0063, 0.003, 16), this.mat(c, 0.5, i === 3 ? 0.7 : 0)); band.rotation.z = Math.PI / 2; band.position.set(0.029 + i * 0.006 + (i === 3 ? 0.004 : 0), BENCH + 0.018, -0.3); s.add(band); });
    const lead = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.12, 6), this.steel()); lead.rotation.z = Math.PI / 2; lead.position.set(0.04, BENCH + 0.018, -0.3); s.add(lead);
    this.apparatus({ id: 'resistor', name: 'Resistor', category: 'Component', purpose: 'The component under test. Its colour bands give its marked value.', summary: () => 'Mounted on a small board.', parts: this.since(a3) });
    // Terminal posts.
    for (const [k, v] of Object.entries(P)) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.012, 12), this.mat(k === 'pPlus' ? 0xb3261e : k === 'pMinus' ? 0x1b1b1b : 0x9a8a5a, 0.4, 0.6)); post.position.copy(v).add(new THREE.Vector3(0, -0.006, 0)); s.add(post); }
    // Two yellow multimeters with LCDs.
    const meter = (x: number, z: number, label: string): Lcd => {
      const g = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.15), this.mat(0xe0b52a, 0.6)); g.add(box);
      const lcd = this.canvas(256, 128); const face = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.035), new THREE.MeshBasicMaterial({ map: lcd.tex })); face.rotation.x = -Math.PI / 2; face.position.set(0, 0.0128, -0.03); g.add(face);
      const tag = this.canvas(256, 64); tag.g.fillStyle = '#1b1b1b'; tag.g.fillRect(0, 0, 256, 64); tag.g.fillStyle = '#f2f2f2'; tag.g.font = 'bold 34px Arial'; tag.g.textAlign = 'center'; tag.g.fillText(label, 128, 44);
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.015), new THREE.MeshBasicMaterial({ map: tag.tex })); t.rotation.x = -Math.PI / 2; t.position.set(0, 0.0128, 0.02); g.add(t);
      g.position.set(x, BENCH + 0.0125, z); s.add(g); return lcd;
    };
    const a4 = this.count;
    this.ammeterLcd = meter(0.31, -0.44, 'AMMETER mA'); this.voltmeterLcd = meter(0.04, -0.02, 'VOLTMETER V');
    this.apparatus({ id: 'meters', name: 'Ammeter and voltmeter', category: 'Measuring', purpose: 'The ammeter measures current; the voltmeter measures voltage.', summary: () => 'Two multimeters. Read their displays.', parts: this.since(a4) });
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.08, BENCH + 0.02, -0.25), dist: portrait ? 0.95 : 1.12, fov: portrait ? 64 : 46, lift: portrait ? 0.6 : 0.52 }; }

  setState(s: OState) {
    const key = `${s.ammeter}|${s.voltmeter}`;
    if (key !== this.wiring) { this.wiring = key; this.drawWires(s.ammeter, s.voltmeter); }
    this.lever.rotation.y = s.on ? 0 : 0.5; this.on = s.on;
    const d = meterDisplays(s);
    this.lcd(this.ammeterLcd, d.mA === null ? '- - -' : d.mA.toFixed(1));
    this.lcd(this.voltmeterLcd, d.V === null ? '- - -' : d.V.toFixed(2));
    const g = this.panel.g; g.fillStyle = '#2b2f33'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#e8ecef'; g.font = 'bold 30px Arial'; g.fillText('DC POWER SUPPLY 0–12 V', 24, 48);
    g.fillStyle = '#10161a'; g.fillRect(24, 74, 250, 110); g.fillStyle = '#ff8a3d'; g.font = 'bold 76px "Courier New", monospace'; g.fillText(s.dialV.toFixed(1), 40, 158); g.fillStyle = '#e8ecef'; g.font = 'bold 30px Arial'; g.fillText('V (dial)', 290, 150);
    g.fillStyle = s.on ? '#3ddc5a' : '#3a3f44'; g.beginPath(); g.arc(440, 130, 24, 0, Math.PI * 2); g.fill();
    this.panel.tex.needsUpdate = true; this.refreshSelection(); this.wake();
  }

  private lcd(l: Lcd, text: string) {
    l.g.fillStyle = '#b9c4a6'; l.g.fillRect(0, 0, 256, 128); l.g.fillStyle = '#1b2016'; l.g.font = 'bold 72px "Courier New", monospace'; l.g.textAlign = 'center'; l.g.fillText(text, 128, 92); l.tex.needsUpdate = true;
  }

  private drawWires(a: Placement, v: Placement) {
    for (const c of [...this.wires.children]) { const m = c as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); this.wires.remove(c); }
    const segs: [THREE.Vector3, THREE.Vector3, number][] = [[P.pPlus, P.s1, 0xc0392b]];
    if (a === 'series') segs.push([P.s2, P.a1, 0xc0392b], [P.a2, P.r1, 0xc0392b]); else segs.push([P.s2, P.r1, 0xc0392b]);
    if (a === 'parallel') segs.push([P.a1, P.r1, 0xc0392b], [P.a2, P.r2, 0x222222]);
    if (v === 'series') segs.push([P.r2, P.v1, 0x222222], [P.v2, P.pMinus, 0x222222]); else segs.push([P.r2, P.pMinus, 0x222222]);
    if (v === 'parallel') segs.push([P.v1, P.r1, 0xc0392b], [P.v2, P.r2, 0x222222]);
    for (const [from, to, color] of segs) {
      const mid = from.clone().lerp(to, 0.5); mid.y += 0.04 + from.distanceTo(to) * 0.12;
      const curve = new THREE.CatmullRomCurve3([from, from.clone().lerp(mid, 0.5).setY(mid.y * 0.6 + from.y * 0.4), mid, to.clone().lerp(mid, 0.5).setY(mid.y * 0.6 + to.y * 0.4), to]);
      this.wires.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0022, 6, false), this.mat(color, 0.55)));
    }
  }
}
