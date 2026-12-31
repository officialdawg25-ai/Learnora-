// PL-03 apparatus in the shared PhysicsLab room: a variable d.c. supply with a voltage knob, a knife
// switch, a 100 Ω resistor (brown-black-brown-gold) on a component board, and two digital multimeters (an
// ammeter and a voltmeter). The learner plugs in every lead (WiredScene). The knob and the
// switch can be worked by hand; both ask for the experiment's own actions. Displays show the engine's
// values (meterDisplays); the view computes nothing about the circuit itself.

import * as THREE from 'three';
import { meterDisplays, SUPPLY_MAX_V, type OState } from '../engine/ohm';
import { knifeSwitch, multimeter, supply, type Multimeter } from '../../science/stage/objects/instruments';
import { BENCH } from './room';
import { WiredScene } from './WiredScene';

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class OhmScene extends WiredScene {
  private sw = knifeSwitch(); private psu = supply(SUPPLY_MAX_V); private A: Multimeter = multimeter('A'); private V: Multimeter = multimeter('V');
  private s: OState | null = null;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['V = I · R', 'R = gradient of V against I', 'P = V² / R']);
    const s = this.scene; const volts = { id: 'volts', label: 'Set the voltage…' }, toggle = () => [this.s?.on ? { id: 'off', label: 'Open the switch' } : { id: 'on', label: 'Close the switch', primary: true }];
    this.psu.group.position.set(-0.41, BENCH, -0.3); this.psu.group.rotation.y = 0.12; s.add(this.psu.group);
    this.apparatus({ id: 'supply', name: 'Power supply', category: 'Electrical', purpose: 'Provides an adjustable d.c. voltage.', summary: () => `Set to ${(this.s?.dialV ?? 0).toFixed(1)} V.`, actions: () => [volts, ...this.ends('supply.+', 'supply.-')], gesture: 'Drag the VOLTS knob right for more, left for less', parts: [this.psu.group] });
    this.sw.group.position.set(-0.17, BENCH, -0.13); s.add(this.sw.group);
    this.apparatus({ id: 'switch', name: 'Switch', category: 'Electrical', purpose: 'Opens and closes the circuit.', summary: () => (this.s?.on ? 'Closed.' : 'Open.'), actions: () => [...toggle(), ...this.ends('switch.a', 'switch.b')], gesture: 'Click or tap the handle', parts: [this.sw.group] });
    const board = this.resistorBoard(100, 'R   100 Ω'); board.position.set(0.055, BENCH, -0.16); s.add(board);
    this.apparatus({ id: 'resistor', name: 'Resistor', category: 'Component', purpose: 'The component under test. Its colour bands give its marked value.', summary: () => 'Brown, black, brown, gold: 100 Ω, within 5 %. Mounted on a small board.', actions: () => this.ends('R.a', 'R.b'), parts: [board] });
    this.A.group.position.set(0.3, BENCH, -0.17); this.A.group.rotation.y = -0.14; this.V.group.position.set(0.045, BENCH, -0.33); s.add(this.A.group, this.V.group);
    this.apparatus({ id: 'ammeter', name: 'Ammeter', category: 'Measuring', purpose: 'Measures the current. It goes in series, so the same current passes through it.', summary: () => this.s?.fuseOk === false ? 'Its fuse has blown.' : where(this.s?.ammeter), actions: () => [...(this.s?.fuseOk === false && !this.s.on ? [{ id: 'fuse', label: 'Replace the fuse' }] : []), ...this.ends('ammeter.+', 'ammeter.-')], parts: [this.A.group] });
    this.apparatus({ id: 'voltmeter', name: 'Voltmeter', category: 'Measuring', purpose: 'Measures the voltage across a component. It goes in parallel with it.', summary: () => where(this.s?.voltmeter), actions: () => this.ends('voltmeter.+', 'voltmeter.-'), parts: [this.V.group] });
    const front = V3(0, 0, 1), up = V3(0, 1, 0), left = V3(-1, 0, 0), right = V3(1, 0, 0), m = (id: string, q: Multimeter) => [{ id: `${id}.+`, on: q.group, at: q.sockets.red, dir: q.out, side: front }, { id: `${id}.-`, on: q.group, at: q.sockets.black, dir: q.out, side: front }];
    this.socketsAt([this.psu.group, this.sw.group, board, this.A.group, this.V.group], [
      { id: 'supply.+', on: this.psu.group, at: this.psu.plus, dir: front, side: front }, { id: 'supply.-', on: this.psu.group, at: this.psu.minus, dir: front, side: front },
      { id: 'switch.a', on: this.sw.group, at: V3(-0.045, 0.024, 0), dir: up, side: left }, { id: 'switch.b', on: this.sw.group, at: V3(0.045, 0.024, 0), dir: up, side: right },
      { id: 'R.a', on: board, at: V3(-0.065, 0.0175, -0.006), dir: up, side: left }, { id: 'R.b', on: board, at: V3(0.065, 0.0175, -0.006), dir: up, side: right }, ...m('ammeter', this.A), ...m('voltmeter', this.V)]);
    this.controls.add(
      { id: 'volts', kind: 'turn', label: 'Supply', size: 0.022, min: 0, max: SUPPLY_MAX_V, step: 0.5, at: () => this.psu.knob.localToWorld(new THREE.Vector3(0, 0, 0.017)), value: () => this.s?.dialV ?? 0, show: (v) => this.psu.turn(v), format: (v) => `${v.toFixed(1)} V`, commit: (v) => this.ui?.act('volts', v) },
      { id: 'switch', kind: 'press', label: 'Switch', size: 0.03, min: 0, max: 1, step: 1, at: () => this.sw.lever.localToWorld(new THREE.Vector3(0.05, 0.004, 0)), value: () => (this.s?.on ? 1 : 0), commit: () => this.ui?.act(this.s?.on ? 'off' : 'on') },
    );
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.07, BENCH + 0.03, -0.25), dist: portrait ? 1.02 : 0.98, fov: portrait ? 64 : 46, lift: portrait ? 0.62 : 0.46 }; }
  protected footprints(): [number, number, number, number][] { return [[-0.41, -0.39, 0.34, 0.27], [-0.17, -0.13, 0.17, 0.08], [0.055, -0.16, 0.25, 0.13], [0.31, -0.24, 0.15, 0.22], [0.045, -0.4, 0.15, 0.22]]; }

  setState(s: OState) {
    this.s = s; this.showLeads(s.leads, !s.on);
    this.sw.set(s.on); this.psu.set(s.dialV, !s.tripped, s.tripped ? 'CUT-OUT OPEN' : ''); const d = meterDisplays(s);
    this.A.lcd.show(d.mA === null ? '- - -' : `${d.mA.toFixed(1)} mA`, d.mA === null && s.on && !s.fuseOk ? 'FUSE' : ''); this.V.lcd.show(d.V === null ? '- - -' : `${d.V.toFixed(2)} V`);
    this.refreshSelection(); this.wake();
  }
}
const where = (p?: string) => (!p || p === 'none' ? 'Not connected yet.' : p === 'elsewhere' ? 'Connected, but neither in series nor in parallel with the resistor.' : `Connected in ${p}.`);
