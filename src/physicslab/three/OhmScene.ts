// PL-03 apparatus in the shared PhysicsLab room: a variable d.c. supply with a voltage knob, a knife
// switch, a 100 Ω resistor (brown-black-brown-gold) on a component board, and two digital multimeters (an
// ammeter and a voltmeter), with plugged leads drawn exactly as the learner wired them. The knob and the
// switch can be worked by hand; both ask for the experiment's own actions. Displays show the engine's
// values (meterDisplays); the view computes nothing about the circuit itself.

import * as THREE from 'three';
import { meterDisplays, SUPPLY_MAX_V, type OState, type Placement } from '../engine/ohm';
import { mesh, rbox } from '../../science/stage/geometry';
import { knifeSwitch, multimeter, resistor, socket, supply, type Multimeter } from '../../science/stage/objects/instruments';
import { disposeTree, lead, printed } from '../../science/stage/objects/parts';
import { BENCH, PhysicsRoomScene } from './room';

const RED = 0xc62a20, BLACK = 0x17191b;

export class OhmScene extends PhysicsRoomScene {
  private wires = new THREE.Group(); private sw = knifeSwitch(); private psu = supply(SUPPLY_MAX_V); private A: Multimeter = multimeter('A'); private V: Multimeter = multimeter('V');
  private P: Record<string, THREE.Vector3>; private wiring = ''; private s: OState | null = null;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['V = I · R', 'R = gradient of V against I', 'P = V² / R']);
    const s = this.scene; s.add(this.wires); const volts = { id: 'volts', label: 'Set the voltage…' }, toggle = () => [this.s?.on ? { id: 'off', label: 'Open the switch' } : { id: 'on', label: 'Close the switch', primary: true }];
    this.psu.group.position.set(-0.41, BENCH, -0.3); this.psu.group.rotation.y = 0.12; s.add(this.psu.group);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides an adjustable d.c. voltage.', summary: () => `Set to ${(this.s?.dialV ?? 0).toFixed(1)} V.`, actions: () => [volts], gesture: 'Drag the VOLTS knob right for more, left for less', parts: [this.psu.group] });
    this.sw.group.position.set(-0.17, BENCH, -0.13); s.add(this.sw.group);
    this.apparatus({ id: 'switch', name: 'Switch', category: 'Electrical', purpose: 'Opens and closes the circuit.', summary: () => (this.s?.on ? 'Closed.' : 'Open.'), actions: toggle, gesture: 'Click or tap the handle', parts: [this.sw.group] });
    const board = new THREE.Group(); board.position.set(0.055, BENCH, -0.16); s.add(board);
    board.add(mesh(rbox(0.19, 0.012, 0.085, 0.004, 3), this.lib.get('plywood'), [0, 0.006, 0])); const R = resistor(100, 1.55, 0.13); R.position.set(0, 0.026, 0); board.add(R);
    for (const x of [-0.065, 0.065]) { const t = socket(0x2a2e32, 0.0075); t.position.set(x, 0.012, 0); board.add(t); board.add(mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.014, 10), this.lib.get('brass'), [x, 0.021, 0])); }
    const tag = printed(0.075, 0.017, 512, (c, W, H) => { c.fillStyle = '#f7f5ec'; c.fillRect(0, 0, W, H); c.fillStyle = '#1b2329'; c.font = 'bold 78px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('R   100 Ω', W / 2, H * 0.54); }); tag.rotation.x = -Math.PI / 2; tag.position.set(0, 0.0126, 0.03); board.add(tag);
    this.apparatus({ id: 'resistor', name: 'Resistor', category: 'Component', purpose: 'The component under test. Its colour bands give its marked value.', summary: () => 'Brown, black, brown, gold: 100 Ω, within 5 %. Mounted on a small board.', parts: [board] });
    this.A.group.position.set(0.3, BENCH, -0.17); this.A.group.rotation.y = -0.14; this.V.group.position.set(0.045, BENCH, -0.33); s.add(this.A.group, this.V.group);
    this.apparatus({ id: 'ammeter', name: 'Ammeter', category: 'Measuring', purpose: 'Measures the current. It goes in series, so the same current passes through it.', summary: () => this.s?.fuseOk === false ? 'Its fuse has blown.' : `Connected in ${this.s?.ammeter === 'none' ? 'no branch yet' : this.s?.ammeter}.`, parts: [this.A.group] });
    this.apparatus({ id: 'voltmeter', name: 'Voltmeter', category: 'Measuring', purpose: 'Measures the voltage across a component. It goes in parallel with it.', summary: () => `Connected in ${this.s?.voltmeter === 'none' ? 'no branch yet' : this.s?.voltmeter}.`, parts: [this.V.group] });
    s.updateMatrixWorld(true); const w = (o: THREE.Object3D, v: THREE.Vector3) => o.localToWorld(v.clone()), n = (x: number) => w(this.sw.group, new THREE.Vector3(x, 0.022, 0)), r = (x: number) => w(board, new THREE.Vector3(x, 0.026, 0));
    this.P = { pPlus: w(this.psu.group, this.psu.plus).add(new THREE.Vector3(0, 0.005, 0)), pMinus: w(this.psu.group, this.psu.minus).add(new THREE.Vector3(0, 0.005, 0)), s1: n(-0.045), s2: n(0.045), r1: r(-0.065), r2: r(0.065), a1: w(this.A.group, this.A.sockets.red), a2: w(this.A.group, this.A.sockets.black), v1: w(this.V.group, this.V.sockets.red), v2: w(this.V.group, this.V.sockets.black) };
    this.controls.add(
      { id: 'volts', kind: 'turn', label: 'Supply', size: 0.022, min: 0, max: SUPPLY_MAX_V, step: 0.5, at: () => this.psu.knob.localToWorld(new THREE.Vector3(0, 0, 0.017)), value: () => this.s?.dialV ?? 0, show: (v) => this.psu.turn(v), format: (v) => `${v.toFixed(1)} V`, commit: (v) => this.ui?.act('volts', v) },
      { id: 'switch', kind: 'press', label: 'Switch', size: 0.03, min: 0, max: 1, step: 1, at: () => this.sw.lever.localToWorld(new THREE.Vector3(0.05, 0.004, 0)), value: () => (this.s?.on ? 1 : 0), commit: () => this.ui?.act(this.s?.on ? 'off' : 'on') },
    );
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.07, BENCH + 0.03, -0.25), dist: portrait ? 1.02 : 0.98, fov: portrait ? 64 : 46, lift: portrait ? 0.62 : 0.46 }; }
  protected footprints(): [number, number, number, number][] { return [[-0.41, -0.39, 0.34, 0.27], [-0.17, -0.13, 0.17, 0.08], [0.055, -0.16, 0.25, 0.13], [0.31, -0.24, 0.15, 0.22], [0.045, -0.4, 0.15, 0.22]]; }

  setState(s: OState) {
    this.s = s; const key = `${s.ammeter}|${s.voltmeter}`; if (key !== this.wiring) { this.wiring = key; this.drawWires(s.ammeter, s.voltmeter); }
    this.sw.set(s.on); this.psu.set(s.dialV, true); const d = meterDisplays(s);
    this.A.lcd.show(d.mA === null ? '- - -' : `${d.mA.toFixed(1)} mA`, d.mA === null && s.on && !s.fuseOk ? 'FUSE' : ''); this.V.lcd.show(d.V === null ? '- - -' : `${d.V.toFixed(2)} V`);
    this.refreshSelection(); this.wake();
  }

  private drawWires(a: Placement, v: Placement) {
    for (const c of [...this.wires.children]) disposeTree(c); const P = this.P;
    const segs: [THREE.Vector3, THREE.Vector3, number][] = [[P.pPlus, P.s1, RED]];
    if (a === 'series') segs.push([P.s2, P.a1, RED], [P.a2, P.r1, RED]); else segs.push([P.s2, P.r1, RED]);
    if (a === 'parallel') segs.push([P.a1, P.r1, RED], [P.a2, P.r2, BLACK]);
    if (v === 'series') segs.push([P.r2, P.v1, BLACK], [P.v2, P.pMinus, BLACK]); else segs.push([P.r2, P.pMinus, BLACK]);
    if (v === 'parallel') segs.push([P.v1, P.r1, RED], [P.v2, P.r2, BLACK]);
    for (const [from, to, colour] of segs) this.wires.add(lead(from, to, colour, { sag: 0.012 + from.distanceTo(to) * 0.07 }));
  }
}
