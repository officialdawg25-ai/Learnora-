import { describe, expect, it } from 'vitest';
import type { Lead, Part } from '../engine/circuit';
import { drawCircuit } from './schematic';

const part = (id: string, a: string, b: string): Part => ({ id, p: `${id}.${a}`, n: `${id}.${b}`, ohms: 1 });
const OHM = [part('supply', '+', '-'), part('switch', 'a', 'b'), part('ammeter', '+', '-'), part('R', 'a', 'b'), part('voltmeter', '+', '-')];
const NET = [part('supply', '+', '-'), part('ammeter', '+', '-'), part('R1', 'a', 'b'), part('R2', 'a', 'b'), part('R3', 'a', 'b'), part('voltmeter', '+', '-')];
const leads = (t: string): Lead[] => t.split(',').filter(Boolean).map((p, i) => { const [a, b] = p.trim().split('>'); return { id: i + 1, a, b }; });
const GOOD = 'supply.+>switch.a,switch.b>ammeter.+,ammeter.->R.a,R.b>supply.-,voltmeter.+>R.a,voltmeter.->R.b';

describe('Circuit diagram', () => {
  it('draws the Ohm circuit in order with the voltmeter beneath the resistor', () => {
    const d = drawCircuit(OHM, leads(GOOD)); expect(d.words).toBe('From supply +: switch, then ammeter, then (resistor in parallel with voltmeter), then supply −.');
    const at = Object.fromEntries(d.syms.map((s) => [s.id, s])); expect(at.switch.x).toBeLessThan(at.ammeter.x); expect(at.ammeter.x).toBeLessThan(at.R.x); expect(at.voltmeter.x).toBe(at.R.x); expect(at.voltmeter.y).toBeGreaterThan(at.R.y); expect(d.syms.every((s) => !s.flip)).toBe(true); expect(d.loose).toEqual([]); expect(d.gap).toBeNull(); expect(d.dots).toHaveLength(2);
  });
  it('shows a meter the wrong way round, and does not mind which way leads were plugged in', () => {
    const d = drawCircuit(OHM, leads('switch.a>supply.+,ammeter.->switch.b,R.a>ammeter.+,supply.->R.b')); expect(d.syms.find((s) => s.id === 'ammeter')!.flip).toBe(true); expect(d.loose).toEqual([{ id: 'voltmeter', ends: 0 }]);
  });
  it('draws an unfinished loop with a gap where it stops', () => {
    expect(drawCircuit(OHM, []).words).toMatch(/^Nothing joins/); const d = drawCircuit(OHM, leads('supply.+>switch.a,switch.b>ammeter.+,R.b>supply.-')); expect(d.gap).not.toBeNull(); expect(d.words).toBe('Not a complete loop. From supply +: switch, then ammeter, then a gap, then resistor, then supply −. Not in the circuit: voltmeter.');
  });
  it('names a short circuit and a meter with only one lead', () => { expect(drawCircuit(OHM, leads(GOOD + ',supply.+>supply.-')).short).toBe(true); expect(drawCircuit(OHM, leads('supply.+>switch.a,switch.b>R.a,R.b>supply.-,voltmeter.+>R.a')).loose).toEqual([{ id: 'ammeter', ends: 0 }, { id: 'voltmeter', ends: 1 }]); });
  it('leaves out parts that a lead has bypassed', () => { const d = drawCircuit(OHM, leads(GOOD + ',switch.b>supply.-')); expect(d.words).toBe('From supply +: switch, then supply −. Not in the circuit: ammeter, resistor, voltmeter.'); expect(d.loose.every((l) => l.ends === 2)).toBe(true); });
  it('draws nested networks', () => {
    expect(drawCircuit(NET, leads('supply.+>ammeter.+,ammeter.->R1.a,R1.b>R2.a,R2.a>R3.a,R2.b>R3.b,R3.b>supply.-,voltmeter.+>R1.a,voltmeter.->R3.b')).words).toBe('From supply +: ammeter, then ((R1, then (R2 in parallel with R3)) in parallel with voltmeter), then supply −.');
    expect(drawCircuit(NET, leads('supply.+>ammeter.+,ammeter.->R3.b,R3.a>R1.a,R1.b>R2.a,R2.b>supply.-,voltmeter.+>R3.b,voltmeter.->R2.b')).words).toMatch(/R3, then R1, then R2/);
  });
  it('falls back to rails for a bridge, and always draws or lists every part, for random wiring', () => {
    const bridge = drawCircuit(NET, leads('supply.+>R1.a,R1.a>R2.a,R1.b>voltmeter.+,R2.b>voltmeter.-,R1.b>R3.a,R2.b>ammeter.+,R3.b>supply.-,ammeter.->supply.-')); expect(bridge.words).toMatch(/neither series nor parallel/); expect(bridge.syms).toHaveLength(5); expect(bridge.syms.every((s) => s.vertical)).toBe(true);
    let seed = 3; const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32, sk = NET.flatMap((p) => [p.p, p.n]);
    for (let k = 0; k < 3000; k++) {
      const ls: Lead[] = Array.from({ length: Math.floor(r() * 10) }, (_, i) => ({ id: i, a: sk[Math.floor(r() * 12)], b: sk[Math.floor(r() * 12)] })).filter((l) => l.a !== l.b), d = drawCircuit(NET, ls);
      expect([...d.syms.map((s) => s.id), ...d.loose.map((l) => l.id)].sort()).toEqual(['R1', 'R2', 'R3', 'ammeter', 'voltmeter']);
      for (const p of [...d.wires.flat(), ...d.syms.map((s) => [s.x, s.y]), ...d.dots]) { expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true); expect(p[0]).toBeGreaterThanOrEqual(0); expect(p[0]).toBeLessThanOrEqual(d.w); expect(p[1]).toBeLessThanOrEqual(d.h); }
      if (!d.syms.some((s) => s.vertical)) for (const a of d.syms) for (const b of d.syms) if (a !== b) expect(Math.abs(a.x - b.x) > 60 || Math.abs(a.y - b.y) > 50).toBe(true);
    }
  });
});
