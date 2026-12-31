import { describe, expect, it } from 'vitest';
import { leadColour, solveCircuit, type Lead, type Part } from './circuit';
import { createOhmLab, live, meterDisplays, ohmFaults, solve, stepOhm, wiringCorrect, type OAction } from './ohm';
import { builtNetwork, createNetworksLab, currentRow, NETWORKS, networkName, nwFaults, solveNet, stepNetworks, type NWAction } from './networks';
import { stateHash, type LEvent } from './common';

const plug = (a: string, b: string) => ({ type: 'plug' as const, a, b });
const wires = (...p: [string, string][]): Lead[] => p.map(([a, b], i) => ({ id: i + 1, a, b }));
const R = (id: string, p: string, n: string, ohms: number): Part => ({ id, p, n, ohms });
const cell = (emf: number, ohms: number): Part => ({ id: 'E', p: 'E.+', n: 'E.-', ohms, emf });

function ohm(pairs: [string, string][], then: OAction[] = [], seed = 4) { let s = createOhmLab(seed); const ev: LEvent[] = []; for (const a of [{ type: 'clear-leads' }, ...pairs.map(([a, b]) => plug(a, b)), ...then] as OAction[]) { const r = stepOhm(s, a); s = r.state; ev.push(...r.events); } return { s, ev, faults: ohmFaults(s).map((f) => f.id) }; }
function net(pairs: [string, string][], then: NWAction[] = [], seed = 4) { let s = createNetworksLab(seed); const ev: LEvent[] = []; for (const a of [{ type: 'clear-leads' }, ...pairs.map(([a, b]) => plug(a, b)), ...then] as NWAction[]) { const r = stepNetworks(s, a); s = r.state; ev.push(...r.events); } return { s, ev, faults: nwFaults(s).map((f) => f.id) }; }
const LOOP: [string, string][] = [['supply.+', 'switch.a'], ['switch.b', 'ammeter.+'], ['ammeter.-', 'R.a'], ['R.b', 'supply.-']];
const GOOD: [string, string][] = [...LOOP, ['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']];
const ON: OAction[] = [{ type: 'set-voltage', volts: 5 }, { type: 'switch', on: true }];

describe('Circuit solver', () => {
  it('gives the textbook answers in series and in parallel', () => {
    const s = solveCircuit([cell(12, 1), R('a', 'a.1', 'a.2', 3), R('b', 'b.1', 'b.2', 8)], wires(['E.+', 'a.1'], ['a.2', 'b.1'], ['b.2', 'E.-'])); expect(s.I.a).toBeCloseTo(1, 12); expect(s.V.b).toBeCloseTo(8, 12); expect(s.I.E).toBeCloseTo(1, 12); expect(s.V.E).toBeCloseTo(11, 12);
    const p = solveCircuit([cell(12, 1), R('a', 'a.1', 'a.2', 6), R('b', 'b.1', 'b.2', 3)], wires(['E.+', 'a.1'], ['a.1', 'b.1'], ['a.2', 'b.2'], ['b.2', 'E.-'])); expect(p.I.E).toBeCloseTo(4, 12); expect(p.I.a).toBeCloseTo(8 / 6, 12); expect(p.I.b).toBeCloseTo(8 / 3, 12);
  });
  it('solves an unbalanced bridge, which no series or parallel rule can', () => {
    // 10 V; arms 1, 2 / 3, 4 with 5 across. Kirchhoff: node x between 1 and 2, y between 3 and 4.
    const s = solveCircuit([cell(10, 1e-9), R('a', 'a.1', 'a.2', 1), R('b', 'b.1', 'b.2', 2), R('c', 'c.1', 'c.2', 3), R('d', 'd.1', 'd.2', 4), R('e', 'e.1', 'e.2', 5)],
      wires(['E.+', 'a.1'], ['a.1', 'c.1'], ['a.2', 'b.1'], ['c.2', 'd.1'], ['b.1', 'e.1'], ['d.1', 'e.2'], ['b.2', 'd.2'], ['d.2', 'E.-']));
    expect(s.I.a).toBeCloseTo(s.I.b + s.I.e, 9); expect(s.I.d).toBeCloseTo(s.I.c + s.I.e, 9); expect(s.V.a + s.V.b).toBeCloseTo(10, 6); expect(s.V.a + s.V.e).toBeCloseTo(s.V.c, 9);
    // The same from the two node equations, solved by hand.
    expect(s.V.e).toBeCloseTo((() => { const A = 1 + 1 / 2 + 1 / 5, B = 1 / 3 + 1 / 4 + 1 / 5, d = A * B - 1 / 25; return (10 * B + (10 / 3) / 5) / d - ((10 / 3) * A + 10 / 5) / d; })(), 6);
  });
  it('keeps charge and energy: current in equals current out, and the supply’s power is what the parts dissipate, for random wiring', () => {
    let seed = 9; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32; let flowing = 0;
    for (let k = 0; k < 400; k++) {
      const parts = [cell(1 + rnd() * 11, 0.5), ...['a', 'b', 'c', 'd'].map((n) => R(n, `${n}.1`, `${n}.2`, 1 + rnd() * 300))], sk = parts.flatMap((p) => [p.p, p.n]);
      const leads: Lead[] = []; for (let i = 0; i < 7; i++) { const a = sk[Math.floor(rnd() * sk.length)], b = sk[Math.floor(rnd() * sk.length)]; if (a !== b) leads.push({ id: i, a, b }); }
      const s = solveCircuit(parts, leads), sum: Record<number, number> = {}; for (const p of parts) { const out = p.emf ? -s.I[p.id] : s.I[p.id]; sum[s.node[p.p]] = (sum[s.node[p.p]] ?? 0) + out; sum[s.node[p.n]] = (sum[s.node[p.n]] ?? 0) - out; }
      for (const v of Object.values(sum)) expect(Math.abs(v)).toBeLessThan(1e-9);
      const [E, ...rs] = parts; expect(E.emf! * s.I.E).toBeCloseTo(s.I.E ** 2 * E.ohms + rs.reduce((t, p) => t + s.I[p.id] ** 2 * p.ohms, 0), 7); if (Math.abs(s.I.E) > 1e-6) flowing++;
    }
    expect(flowing).toBeGreaterThan(50);
  });
  it('drives no current without a loop, and only near a socket is not connected', () => { const s = solveCircuit([cell(12, 1), R('a', 'a.1', 'a.2', 3)], wires(['E.+', 'a.1'])); expect(s.I.a).toBe(0); expect(s.I.E).toBe(0); expect(s.V.a).toBe(0); });
  it('colours leads by the side they are on', () => { expect(leadColour({ a: 'switch.a', b: 'supply.+' })).toBe('red'); expect(leadColour({ a: 'R.b', b: 'supply.-' })).toBe('black'); expect(leadColour({ a: 'R.b', b: 'voltmeter.-' })).toBe('black'); expect(leadColour({ a: 'switch.b', b: 'ammeter.+' })).toBe('blue'); });
});

describe('Ohm bench wired by the learner', () => {
  it('a correct circuit has no faults and gives V/I = R, whichever order or direction the leads go in', () => {
    const a = ohm(GOOD, ON), b = ohm([...GOOD].reverse().map(([x, y]) => [y, x] as [string, string]), ON); expect(a.faults).toEqual([]); expect(b.faults).toEqual([]); expect(wiringCorrect(a.s)).toBe(true);
    for (const { s } of [a, b]) { const x = solve(s); expect(x.voltmeterV / x.ammeterA / s.R).toBeCloseTo(1, 4); } expect(meterDisplays(a.s)).toEqual(meterDisplays(b.s));
  });
  it('is the same circuit with the ammeter on the other side of the resistor', () => { const { s, faults } = ohm([['supply.+', 'switch.a'], ['switch.b', 'R.a'], ['R.b', 'ammeter.+'], ['ammeter.-', 'supply.-'], ['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']], ON); expect(faults).toEqual([]); expect(wiringCorrect(s)).toBe(true); });
  it('says there is no loop until there is one, and nothing flows', () => { expect(ohm([]).faults).toEqual(['open']); const { s, faults } = ohm(LOOP.slice(0, 3), ON); expect(faults).toEqual(['open']); expect(live(s)).toBe(false); expect(meterDisplays(s).mA).toBe(0); });
  it('a lead from + to − trips the cut-out, which resets only once the short is gone', () => {
    const pre = ohm([...GOOD, ['switch.b', 'supply.-']], [{ type: 'set-voltage', volts: 5 }]); expect(pre.faults).toContain('short'); expect(pre.s.tripped).toBe(false);
    const on = stepOhm(pre.s, { type: 'switch', on: true }); expect(on.state.tripped).toBe(true); expect(live(on.state)).toBe(false); expect(on.state.fuseOk).toBe(true);
    expect(stepOhm(on.state, { type: 'reset-supply' }).state.tripped).toBe(true); let s = stepOhm(on.state, { type: 'switch', on: false }).state; s = stepOhm(s, { type: 'unplug', id: s.leads.find((l) => l.a === 'switch.b' && l.b === 'supply.-')!.id }).state; s = stepOhm(s, { type: 'reset-supply' }).state; s = stepOhm(s, { type: 'switch', on: true }).state; expect(s.tripped).toBe(false); expect(live(s)).toBe(true); expect(wiringCorrect(s)).toBe(true);
  });
  it('an ammeter across the resistor or the supply is named, and blows its fuse', () => {
    const a = ohm([['supply.+', 'switch.a'], ['switch.b', 'R.a'], ['R.b', 'supply.-'], ['ammeter.+', 'R.a'], ['ammeter.-', 'R.b']]); expect(a.s.ammeter).toBe('parallel'); expect(a.faults).toContain('ammeter-supply'); expect(ohm([['supply.+', 'switch.a'], ['switch.b', 'R.a'], ['R.b', 'supply.-'], ['ammeter.+', 'R.a'], ['ammeter.-', 'R.b']], ON).s.fuseOk).toBe(false);
    const b = ohm([['supply.+', 'ammeter.+'], ['ammeter.-', 'supply.-']], [{ type: 'set-voltage', volts: 2 }]); expect(b.faults).toContain('ammeter-supply'); expect(b.s.fuseOk).toBe(false); expect(b.s.tripped).toBe(false);
  });
  it('a voltmeter in the loop is named, and stops the current', () => { const { s, faults } = ohm([['supply.+', 'switch.a'], ['switch.b', 'ammeter.+'], ['ammeter.-', 'R.a'], ['R.b', 'voltmeter.+'], ['voltmeter.-', 'supply.-']], ON); expect(faults).toEqual(['voltmeter-series']); expect(s.voltmeter).toBe('series'); expect(solve(s).ammeterA).toBeLessThan(1e-6); });
  it('meters the wrong way round read negative and are not correct', () => {
    const { s, faults, ev } = ohm([['supply.+', 'switch.a'], ['switch.b', 'ammeter.-'], ['ammeter.+', 'R.a'], ['R.b', 'supply.-'], ['voltmeter.-', 'R.a'], ['voltmeter.+', 'R.b']], [...ON, { type: 'read' }]);
    expect(faults).toEqual(['ammeter-reversed', 'voltmeter-reversed']); expect(wiringCorrect(s)).toBe(false); expect(s.measurements.every((m) => m.displayedValue < 0 && m.trueValue < 0)).toBe(true); expect(ev.some((e) => e.kind === 'observation' && /wrong way round/.test(e.text))).toBe(true);
  });
  it('knows when the voltmeter also spans the ammeter, and when the switch controls nothing', () => {
    const wide = ohm([...LOOP, ['voltmeter.+', 'ammeter.+'], ['voltmeter.-', 'R.b']], ON); expect(wide.faults).toEqual(['voltmeter-wide']); expect(wiringCorrect(wide.s)).toBe(false); const x = solve(wide.s); expect(x.voltmeterV / x.ammeterA - wide.s.R).toBeCloseTo(1, 2);
    const no = ohm([['supply.+', 'ammeter.+'], ['ammeter.-', 'R.a'], ['R.b', 'supply.-'], ['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']], [{ type: 'set-voltage', volts: 3 }]); expect(no.faults).toEqual(['switch-out']); expect(no.s.on).toBe(false); expect(live(no.s)).toBe(true);
  });
  it('refuses impossible leads and rewiring while switched on, and replays exactly', () => {
    const { s, ev } = ohm(GOOD, [plug('R.a', 'R.a'), plug('R.a', 'ammeter.-'), plug('R.a', 'nowhere'), { type: 'unplug', id: 99 }, ...ON, plug('R.a', 'supply.-'), { type: 'clear-leads' }]); expect(ev.filter((e) => e.kind === 'refused')).toHaveLength(6); expect(s.leads).toHaveLength(6);
    const again = ohm(GOOD, [...ON, { type: 'read' }], 7).s; expect(stateHash(again)).toBe(stateHash(ohm(GOOD, [...ON, { type: 'read' }], 7).s));
    let full = createOhmLab(1); for (const a of [{ type: 'clear-leads' }, ...['switch.a', 'switch.b', 'ammeter.+', 'ammeter.-'].map((b) => plug('R.a', b))] as OAction[]) full = stepOhm(full, a).state; expect(stepOhm(full, plug('R.a', 'voltmeter.+')).events[0].kind).toBe('refused');
  });
});

describe('Attempts saved before learners placed the leads', () => {
  // Readings the previous engines gave for these seeds and actions; a saved attempt must replay to the same ones.
  it('replay to exactly the same readings', () => {
    let s = createOhmLab(2024); for (const a of [{ type: 'switch', on: true }, { type: 'switch', on: false }, { type: 'wire-ammeter', placement: 'series' }, { type: 'wire-voltmeter', placement: 'parallel' }, { type: 'set-voltage', volts: 3 }, { type: 'switch', on: true }, { type: 'read' }, { type: 'set-voltage', volts: 6.5 }, { type: 'read' }, { type: 'switch', on: false }, { type: 'wire-ammeter', placement: 'parallel' }, { type: 'switch', on: true }, { type: 'read' }] as OAction[]) s = stepOhm(s, a).state;
    expect(s.measurements.map((m) => m.displayedValue)).toEqual([28.7, 3, 62.3, 6.48, 0, 6.55]); expect(s.fuseOk).toBe(false);
    let n = createNetworksLab(2024); for (const a of [{ type: 'set-voltage', volts: 2 }, { type: 'switch', on: true }, { type: 'read' }, { type: 'switch', on: false }, { type: 'toggle', r: 2 }, { type: 'switch', on: true }, { type: 'read' }, { type: 'switch', on: false }, { type: 'connect', mode: 'parallel' }, { type: 'toggle', r: 1 }, { type: 'switch', on: true }, { type: 'read' }] as NWAction[]) n = stepNetworks(n, a).state;
    expect(n.measurements.map((m) => m.displayedValue)).toEqual([1.97, 40, 2.02, 7.34, 1.93, 66.4]); expect(n.measurements.map((m) => m.tags?.row)).toEqual([1, 1, 5, 5, 11, 11]);
  });
});

describe('Resistor networks wired by the learner', () => {
  const a = (i: number) => `R${i + 1}.a`, b = (i: number) => `R${i + 1}.b`;
  const around = (inner: [string, string][], first: string, last: string): [string, string][] => [['supply.+', 'ammeter.+'], ['ammeter.-', first], ...inner, [last, 'supply.-'], ['voltmeter.+', first], ['voltmeter.-', last]];
  const build = (row: number) => { const n = NETWORKS[row - 1], k = n.set; return n.mode === 'series' ? around(k.slice(1).map((r, i) => [b(k[i]), a(r)] as [string, string]), a(k[0]), b(k[k.length - 1])) : around(k.slice(1).flatMap((r) => [[a(k[0]), a(r)], [b(k[0]), b(r)]] as [string, string][]), a(k[0]), b(k[0])); };
  it('recognises all eleven networks from their leads, with the resistance the formula gives', () => {
    for (let row = 1; row <= NETWORKS.length; row++) { const { s, faults } = net(build(row), [{ type: 'set-voltage', volts: 1 }, { type: 'switch', on: true }]); expect(faults).toEqual([]); expect(currentRow(s)).toBe(row); const n = NETWORKS[row - 1], r = n.set.map((i) => s.R[i]), want = n.mode === 'series' ? r.reduce((p, q) => p + q, 0) : 1 / r.reduce((p, q) => p + 1 / q, 0), x = solveNet(s); expect(x.V / x.I / want).toBeCloseTo(1, 4); }
  });
  it('a resistor turned end for end, or series in another order, is still the same network', () => { const { s } = net(around([['R2.a', 'R1.b']], 'R2.b', 'R1.a')); expect(networkName(currentRow(s)!)).toBe('R1 + R2'); });
  it('does not give a row to a mixed network, or when a meter does not measure exactly the network', () => {
    expect(builtNetwork(net(around([['R1.b', 'R2.a'], ['R2.a', 'R3.a'], ['R2.b', 'R3.b']], 'R1.a', 'R2.b')).s)).toBeNull();
    const part = net([['supply.+', 'ammeter.+'], ['ammeter.-', 'R1.a'], ['R1.b', 'R2.a'], ['R2.b', 'supply.-'], ['voltmeter.+', 'R1.a'], ['voltmeter.-', 'R1.b']], [{ type: 'set-voltage', volts: 2 }, { type: 'switch', on: true }, { type: 'read' }]); expect(builtNetwork(part.s)).toEqual({ row: 4, meters: false }); expect(currentRow(part.s)).toBeNull(); expect(part.s.measurements.every((m) => m.tags?.row === 0)).toBe(true);
    const wide = net([['supply.+', 'ammeter.+'], ['ammeter.-', 'R3.a'], ['R3.b', 'supply.-'], ['voltmeter.+', 'supply.+'], ['voltmeter.-', 'supply.-']]); expect(wide.faults).toEqual(['voltmeter-wide']); expect(currentRow(wide.s)).toBeNull();
  });
  it('protects the ammeter and the supply from short circuits, and a fuse can be replaced', () => {
    const { s } = net([['supply.+', 'ammeter.+'], ['ammeter.-', 'supply.-']], [{ type: 'set-voltage', volts: 3 }, { type: 'switch', on: true }]); expect(s.fuseOk).toBe(false); let t = stepNetworks(s, { type: 'replace-fuse' }).state; expect(t.fuseOk).toBe(false); t = stepNetworks(t, { type: 'switch', on: false }).state; expect(stepNetworks(t, { type: 'replace-fuse' }).state.fuseOk).toBe(true);
    expect(net([['supply.+', 'supply.-']], [{ type: 'set-voltage', volts: 3 }, { type: 'switch', on: true }]).s.tripped).toBe(true); expect(net([], [{ type: 'switch', on: true }]).ev.at(-1)!.kind).toBe('refused');
    expect(net([...build(1), ['R1.a', 'R1.b']]).faults).toContain('ammeter-supply');
  });
});
