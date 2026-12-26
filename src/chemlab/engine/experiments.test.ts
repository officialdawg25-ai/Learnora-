// Tests for experiments CL-03 to CL-08: each model is checked against the law
// it implements (hand-calculated values), and technique errors are checked to
// move results in the physically expected direction.
import { describe, expect, it } from 'vitest';
import { PACK } from '../content/pack.ts';
import { cellVoltage, createLab, idealResults, replay, stateHash, stepLab, vesselView } from './lab.ts';
import { THERMAL, boylePressure, electrodePotential, molarVolumeL, thermalStep } from './physics.ts';
import type { EngineEvent, LabAction, LabState } from './types.ts';

function run(state: LabState, actions: LabAction[], allowRefusal = false) {
  const events: EngineEvent[][] = [];
  for (const a of actions) {
    const r = stepLab(PACK, state, a);
    const refused = r.events.find((e) => e.kind === 'refused');
    if (refused && !allowRefusal) throw new Error(`Refused ${JSON.stringify(a)}: ${(refused as { reason: string }).reason}`);
    state = r.state; events.push(r.events);
  }
  return { state, events, all: events.flat() };
}
const last = (s: LabState) => s.measurements[s.measurements.length - 1];
const read = (s: LabState, instrument: string, eyeOffset = 0) => run(s, [{ type: 'read', instrument, eyeOffset }]).state;

describe('physics models against hand calculations', () => {
  it('ice melts at 334 J/g and the mixture stays at 0 °C', () => {
    const b = { waterG: 0, iceG: 20, tempC: 0 };
    // Net power 100 W into ice at 0 °C (loss term is negative: the room warms it slightly).
    const net = 100 + THERMAL.lossWPerK * (THERMAL.roomC - 0);
    for (let t = 0; t < 30; t++) thermalStep(b, 100, 1);
    expect(b.tempC).toBe(0);
    expect(b.iceG).toBeCloseTo(20 - (net * 30) / 334, 6);
  });
  it('warm water melts ice to a heat balance', () => {
    const b = { waterG: 100, iceG: 5, tempC: 40 };
    thermalStep(b, THERMAL.lossWPerK * (40 - THERMAL.roomC), 1e-9); // no net heat
    // 100 g at 40 °C + 80 J/K vessel: Q = 40*(418+80) = 19920 J melts all 5 g (1670 J); rest warms 105 g water.
    expect(b.iceG).toBe(0);
    expect(b.tempC).toBeCloseTo((19920 - 5 * 334) / (105 * 4.18 + 80), 3);
  });
  it('ideal gas molar volume and Boyle pressure', () => {
    expect(molarVolumeL(25, 101.3)).toBeCloseTo(24.47, 2);
    expect(boylePressure(100, 60, 22, 30, 22)).toBeCloseTo(200, 9);
  });
  it('Nernst: Zn–Cu cell is 1.10 V at 1 mol/L and 1.07 V with 0.10 mol/L Cu²⁺', () => {
    expect(electrodePotential('Cu', 1) - electrodePotential('Zn', 1)).toBeCloseTo(1.10, 9);
    expect(electrodePotential('Cu', 0.1) - electrodePotential('Zn', 1)).toBeCloseTo(1.10 - 0.02958, 4);
  });
});

describe('CL-04 heating curve', () => {
  const setup = (grams: number, setting: number): LabAction[] => [
    { type: 'wear', ppe: 'goggles' },
    { type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' },
    { type: 'take', instance: 'jar-ice' }, { type: 'add-solid', substance: 'jar-ice', to: 'beaker-3', grams }, { type: 'put', slot: 'B2' },
    { type: 'take', instance: 'thermo-1' }, { type: 'attach', target: 'beaker-3' },
    { type: 'start-timer', instrument: 'watch-1' }, { type: 'hotplate', instrument: 'hotplate-1', setting },
  ];
  it('shows a plateau at 0 °C, a rise, and a plateau at 100 °C; the beaker loses water while boiling', () => {
    let s = run(createLab(PACK, 'CL-04', 11), setup(100, 6)).state;
    const temps: number[] = [];
    for (let k = 0; k <= 24; k++) { s = read(s, 'thermo-1'); temps.push(last(s).trueValue); s = run(s, [{ type: 'wait', seconds: 30 }]).state; }
    expect(temps[0]).toBe(0); expect(temps[2]).toBe(0);
    const first100 = temps.findIndex((t) => t >= 100 - 1e-9);
    expect(first100).toBeGreaterThan(4);
    expect(temps.slice(first100).every((t) => Math.abs(t - 100) < 1e-6)).toBe(true);
    for (let i = 1; i < temps.length; i++) expect(temps[i]).toBeGreaterThanOrEqual(temps[i - 1] - 1e-9);
    expect(s.instances['beaker-3'].vessel!.volumeMl).toBeLessThan(100);
    expect(vesselView(PACK, s, 'beaker-3')!.boiling).toBe(true);
    expect(s.clockS).toBe(25 * 30);
  });
  it('crushed ice cannot be poured as liquid water (it must be scooped)', () => {
    const s0 = run(createLab(PACK, 'CL-04', 5), [{ type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' }, { type: 'take', instance: 'jar-ice' }]).state;
    const r = run(s0, [{ type: 'pour', to: 'beaker-3', volumeMl: 100 }], true);
    expect(r.all.some((e) => e.kind === 'refused')).toBe(true);
    expect(r.state.instances['beaker-3'].vessel!.volumeMl).toBe(0);
    expect(r.state.instances['beaker-3'].vessel!.iceG ?? 0).toBe(0);
  });
  it('a lower setting takes longer to reach the boiling plateau', () => {
    const time100 = (setting: number) => { let s = run(createLab(PACK, 'CL-04', 11), setup(100, setting)).state; let t = 0; while (t < 1800) { s = run(s, [{ type: 'wait', seconds: 10 }]).state; t += 10; if ((s.instances['beaker-3'].vessel!.tempC ?? 0) >= 100) return t; } return Infinity; };
    expect(time100(3)).toBeGreaterThan(time100(6));
  });
  it('the thermometer reads to 0.5 °C and parallax shifts it', () => {
    let s = run(createLab(PACK, 'CL-04', 3), setup(50, 6)).state;
    s = run(s, [{ type: 'wait', seconds: 200 }]).state;
    s = read(s, 'thermo-1', 0); const level = last(s).displayedValue;
    expect(Math.abs(level * 2 - Math.round(level * 2))).toBeLessThan(1e-9);
    s = read(s, 'thermo-1', 1); expect(last(s).displayedValue).toBeGreaterThan(level - 0.01);
  });
  it('boiling dry raises a hazard and picking up the hot beaker warns', () => {
    let s = run(createLab(PACK, 'CL-04', 3), setup(20, 6)).state;
    const r = run(s, [{ type: 'wait', seconds: 1800 }]);
    expect(r.all.some((e) => e.kind === 'hazard' && e.scenario === 'HZ-BOILDRY-1')).toBe(true);
    s = r.state;
    const t = run(s, [{ type: 'hotplate', instrument: 'hotplate-1', setting: 0 }, { type: 'take', instance: 'thermo-1' }, { type: 'put', slot: 'B5' }, { type: 'detach', instance: 'beaker-3' }]);
    expect(t.all.some((e) => e.kind === 'hazard' && e.scenario === 'HZ-HOT-1')).toBe(true);
  });
});

describe('CL-06 precipitation and conservation of mass', () => {
  it('silver nitrate gives the precipitate expected for the hidden anion', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const s0 = createLab(PACK, 'CL-06', seed);
      const choice = ['NaCl', 'KBr', 'Na2SO4'][s0.hidden['choice:unknown-x']];
      const r = run(s0, [{ type: 'wear', ppe: 'goggles' }, { type: 'take', instance: 'tube-1' }, { type: 'put', slot: 'B1' }, { type: 'take', instance: 'tube-2' }, { type: 'put', slot: 'B1' },
        { type: 'take', instance: 'bottle-x' }, { type: 'pour', to: 'tube-1', volumeMl: 2 }, { type: 'pour', to: 'tube-2', volumeMl: 2 }, { type: 'put', slot: 'B2' },
        { type: 'take', instance: 'bottle-ag' }, { type: 'pour', to: 'tube-1', volumeMl: 2 }, { type: 'put', slot: 'B2' },
        { type: 'take', instance: 'bottle-ba' }, { type: 'pour', to: 'tube-2', volumeMl: 2 }, { type: 'put', slot: 'B2' }]);
      const ag = vesselView(PACK, r.state, 'tube-1')!; const ba = vesselView(PACK, r.state, 'tube-2')!;
      if (choice === 'NaCl') { expect(ag.precipitate?.colour).toBe('white'); expect(ba.precipitate).toBeUndefined(); }
      if (choice === 'KBr') { expect(ag.precipitate?.colour).toBe('cream'); expect(ba.precipitate).toBeUndefined(); }
      if (choice === 'Na2SO4') { expect(ag.notModelled ?? r.all.some((e) => e.kind === 'not-modelled')).toBeTruthy(); expect(ba.precipitate?.colour).toBe('white'); }
    }
  });
  it('precipitate amount follows the limiting reagent', () => {
    const r = run(createLab(PACK, 'CL-06', 1), [{ type: 'take', instance: 'beaker-1' }, { type: 'put', slot: 'B1' },
      { type: 'take', instance: 'bottle-ag' }, { type: 'pour', to: 'beaker-1', volumeMl: 10 }, { type: 'put', slot: 'B2' },
      { type: 'take', instance: 'bottle-nacl' }, { type: 'pour', to: 'beaker-1', volumeMl: 25 }, { type: 'put', slot: 'B2' }]);
    const v = r.state.instances['beaker-1'].vessel!;
    expect(v.precipitates!['AgCl']).toBeCloseTo(0.001, 12);
    expect(v.solutes['NaCl']).toBeCloseTo(0.0015, 12);
    expect(v.solutes['AgNO3']).toBeUndefined();
    expect(r.all.filter((e) => e.kind === 'reaction').length).toBe(1);
  });
  it('total mass on the balance is the same before and after mixing', () => {
    const r = run(createLab(PACK, 'CL-06', 9), [
      { type: 'wear', ppe: 'goggles' },
      { type: 'take', instance: 'flask-1' }, { type: 'attach', target: 'balance-1' },
      { type: 'take', instance: 'bottle-nacl' }, { type: 'pour', to: 'flask-1', volumeMl: 20 }, { type: 'put', slot: 'B2' },
      { type: 'take', instance: 'beaker-1' }, { type: 'attach', target: 'balance-1' },
      { type: 'take', instance: 'bottle-ag' }, { type: 'pour', to: 'beaker-1', volumeMl: 10 }, { type: 'put', slot: 'B2' },
      { type: 'read', instrument: 'balance-1', eyeOffset: 0 },
      { type: 'detach', instance: 'beaker-1' }, { type: 'pour', to: 'flask-1', volumeMl: 10 }, { type: 'attach', target: 'balance-1' },
      { type: 'read', instrument: 'balance-1', eyeOffset: 0 },
    ]);
    const [before, after] = r.state.measurements.slice(-2);
    expect(after.trueValue).toBeCloseTo(before.trueValue, 9);
    expect(after.displayedValue).toBeCloseTo(before.displayedValue, 9);
    expect(before.trueValue).toBeGreaterThan(110 + 48 + 29);
    expect(vesselView(PACK, r.state, 'flask-1')!.precipitate?.colour).toBe('white');
  });
});

describe("CL-07 Boyle's law", () => {
  it('pressure is inversely proportional to the total gas volume once settled', () => {
    let s = createLab(PACK, 'CL-07', 21);
    const p0 = s.hidden['pressure:atm']; const d = s.hidden['volume:dead'];
    for (const V of [60, 50, 40, 30, 25]) {
      s = run(s, [{ type: 'set-syringe', instrument: 'boyle-1', volumeMl: V }, { type: 'wait', seconds: 60 }, { type: 'read', instrument: 'boyle-1', eyeOffset: 0 }]).state;
      const p = last(s); expect(p.quantity).toBe('pressure');
      expect(p.trueValue).toBeCloseTo(p0 * (60 + d) / (V + d), 1);
      expect(Math.abs(p.displayedValue - p.trueValue)).toBeLessThanOrEqual(1.0 + 1e-9);
    }
  });
  it('reading straight after compressing shows a higher, unsettled pressure', () => {
    let s = createLab(PACK, 'CL-07', 5);
    s = run(s, [{ type: 'set-syringe', instrument: 'boyle-1', volumeMl: 30 }, { type: 'read', instrument: 'boyle-1', eyeOffset: 0 }]).state;
    const quick = last(s);
    expect(quick.effects.some((e) => e.source === 'technique')).toBe(true);
    s = run(s, [{ type: 'wait', seconds: 60 }, { type: 'read', instrument: 'boyle-1', eyeOffset: 0 }]).state;
    expect(quick.trueValue).toBeGreaterThan(last(s).trueValue + 5);
  });
  it('the plunger cannot be forced beyond the scale', () => {
    const r = run(createLab(PACK, 'CL-07', 5), [{ type: 'set-syringe', instrument: 'boyle-1', volumeMl: 10 }], true);
    expect(r.all[0].kind).toBe('refused');
  });
});

describe('CL-08 galvanic cell', () => {
  const halfCells = (cu: string): LabAction[] => [
    { type: 'wear', ppe: 'goggles' },
    { type: 'take', instance: 'beaker-1' }, { type: 'put', slot: 'B4' }, { type: 'take', instance: 'beaker-2' }, { type: 'put', slot: 'B4' },
    { type: 'take', instance: 'bottle-zn' }, { type: 'pour', to: 'beaker-1', volumeMl: 50 }, { type: 'put', slot: 'B1' },
    { type: 'take', instance: cu }, { type: 'pour', to: 'beaker-2', volumeMl: 50 }, { type: 'put', slot: 'B5' },
    { type: 'take', instance: 'zn-1' }, { type: 'attach', target: 'beaker-1' },
    { type: 'take', instance: 'cu-1' }, { type: 'attach', target: 'beaker-2' },
  ];
  it('no salt bridge reads 0.00 V; with the bridge 1.10 V; reversed leads read negative', () => {
    let s = run(createLab(PACK, 'CL-08', 4), [...halfCells('bottle-cu'), { type: 'connect', meter: 'meter-1', red: 'cu-1', black: 'zn-1' }]).state;
    expect(cellVoltage(PACK, s, 'meter-1').volts).toBe(0);
    s = run(s, [{ type: 'take', instance: 'bridge-1' }, { type: 'bridge', a: 'beaker-1', b: 'beaker-2' }, { type: 'read', instrument: 'meter-1', eyeOffset: 0 }]).state;
    expect(last(s).trueValue).toBeCloseTo(1.10, 9);
    expect(Math.abs(last(s).displayedValue - 1.10)).toBeLessThanOrEqual(0.011);
    s = run(s, [{ type: 'connect', meter: 'meter-1', red: 'zn-1', black: 'cu-1' }, { type: 'read', instrument: 'meter-1', eyeOffset: 0 }]).state;
    expect(last(s).trueValue).toBeCloseTo(-1.10, 9);
  });
  it('the salt bridge needs the beakers side by side', () => {
    const r = run(createLab(PACK, 'CL-08', 4), [{ type: 'take', instance: 'beaker-1' }, { type: 'put', slot: 'B2' }, { type: 'take', instance: 'beaker-2' }, { type: 'put', slot: 'B5' },
      { type: 'take', instance: 'bottle-zn' }, { type: 'pour', to: 'beaker-1', volumeMl: 50 }, { type: 'pour', to: 'beaker-2', volumeMl: 50 }, { type: 'put', slot: 'B1' },
      { type: 'take', instance: 'bridge-1' }, { type: 'bridge', a: 'beaker-1', b: 'beaker-2' }], true);
    expect(r.all.some((e) => e.kind === 'refused')).toBe(true);
  });
  it('0.10 mol/L copper(II) sulfate lowers the emf as the Nernst equation predicts', () => {
    const s = run(createLab(PACK, 'CL-08', 4), [...halfCells('bottle-cu-dil'), { type: 'take', instance: 'bridge-1' }, { type: 'bridge', a: 'beaker-1', b: 'beaker-2' }, { type: 'connect', meter: 'meter-1', red: 'cu-1', black: 'zn-1' }]).state;
    expect(cellVoltage(PACK, s, 'meter-1').volts!).toBeCloseTo(1.0704, 3);
  });
  it('zinc in copper(II) sulfate is reported as not modelled, not invented', () => {
    const r = run(createLab(PACK, 'CL-08', 4), [{ type: 'take', instance: 'beaker-2' }, { type: 'put', slot: 'B4' }, { type: 'take', instance: 'bottle-cu' }, { type: 'pour', to: 'beaker-2', volumeMl: 50 }, { type: 'put', slot: 'B5' }, { type: 'take', instance: 'zn-1' }, { type: 'attach', target: 'beaker-2' }]);
    expect(r.all.some((e) => e.kind === 'not-modelled')).toBe(true);
    expect(vesselView(PACK, r.state, 'beaker-2')!.colour.name).toBe('blue');
  });
});

describe('CL-03 rate of reaction', () => {
  const runRate = (jar: string, seed = 2, grams = 0.3) => {
    let s = run(createLab(PACK, 'CL-03', seed), [
      { type: 'wear', ppe: 'goggles' },
      { type: 'take', instance: 'flask-1' }, { type: 'put', slot: 'B3' },
      { type: 'take', instance: 'bottle-hcl' }, { type: 'pour', to: 'flask-1', volumeMl: 25 }, { type: 'put', slot: 'B1' },
      { type: 'take', instance: jar }, { type: 'add-solid', substance: jar, to: 'flask-1', grams }, { type: 'put', slot: 'B2' },
      { type: 'take', instance: 'syringe-1' }, { type: 'attach', target: 'flask-1' },
      { type: 'start-timer', instrument: 'watch-1' },
    ]).state;
    const vols: number[] = [];
    for (let k = 0; k <= 10; k++) { s = read(s, 'syringe-1'); vols.push(last(s).trueValue); s = run(s, [{ type: 'wait', seconds: 30 }]).state; }
    return { s, vols };
  };
  it('gas volume rises and levels off at the stoichiometric maximum', () => {
    const { s, vols } = runRate('jar-powder');
    for (let i = 1; i < vols.length; i++) expect(vols[i]).toBeGreaterThanOrEqual(vols[i - 1]);
    const max = (0.3 / 100.09) * molarVolumeL(THERMAL.roomC, 101.3) * 1000;
    const done = run(s, [{ type: 'wait', seconds: 1800 }]).state;
    expect(done.instances['syringe-1'].gasMl!).toBeCloseTo(max, 1);
    expect(idealResults(PACK, done).values[Object.keys(idealResults(PACK, done).values)[0]]).toBeCloseTo(max, 6);
  });
  it('powder reacts faster than chips (larger surface area)', () => {
    const chips = runRate('jar-chips').vols; const powder = runRate('jar-powder').vols;
    expect(powder[1]).toBeGreaterThan(chips[1] * 2);
  });
  it('more concentrated acid reacts faster', () => {
    const dil = (() => { let s = run(createLab(PACK, 'CL-03', 2), [{ type: 'take', instance: 'flask-1' }, { type: 'put', slot: 'B3' }, { type: 'take', instance: 'bottle-hcl-dil' }, { type: 'pour', to: 'flask-1', volumeMl: 25 }, { type: 'put', slot: 'B1' }, { type: 'take', instance: 'jar-chips' }, { type: 'add-solid', substance: 'jar-chips', to: 'flask-1', grams: 0.3 }, { type: 'put', slot: 'B2' }, { type: 'take', instance: 'syringe-1' }, { type: 'attach', target: 'flask-1' }, { type: 'wait', seconds: 30 }]).state; return s.instances['syringe-1'].gasMl!; })();
    expect(runRate('jar-chips').vols[1]).toBeGreaterThan(dil);
  });
  it('too much solid overfills the syringe and raises a notice', () => {
    const r = run(run(createLab(PACK, 'CL-03', 2), [{ type: 'take', instance: 'flask-1' }, { type: 'put', slot: 'B3' }, { type: 'take', instance: 'bottle-hcl' }, { type: 'pour', to: 'flask-1', volumeMl: 25 }, { type: 'put', slot: 'B1' }, { type: 'take', instance: 'jar-powder' }, { type: 'add-solid', substance: 'jar-powder', to: 'flask-1', grams: 1 }, { type: 'put', slot: 'B2' }, { type: 'take', instance: 'syringe-1' }, { type: 'attach', target: 'flask-1' }]).state, [{ type: 'wait', seconds: 900 }]);
    expect(r.all.some((e) => e.kind === 'hazard' && e.scenario === 'HZ-SYRINGE-1')).toBe(true);
    expect(r.state.instances['syringe-1'].gasMl).toBe(100);
  });
  it('an open flask on the balance loses exactly the mass of CO2 produced', () => {
    let s = run(createLab(PACK, 'CL-03', 2), [{ type: 'take', instance: 'flask-1' }, { type: 'attach', target: 'balance-1' }, { type: 'take', instance: 'bottle-hcl' }, { type: 'pour', to: 'flask-1', volumeMl: 25 }, { type: 'put', slot: 'B1' },
      { type: 'take', instance: 'jar-chips' }, { type: 'add-solid', substance: 'jar-chips', to: 'flask-1', grams: 0.3 }, { type: 'put', slot: 'B2' }, { type: 'read', instrument: 'balance-1', eyeOffset: 0 }]).state;
    const before = last(s).trueValue;
    s = run(s, [{ type: 'wait', seconds: 1800 }, { type: 'read', instrument: 'balance-1', eyeOffset: 0 }]).state;
    expect(before - last(s).trueValue).toBeCloseTo((0.3 / 100.09) * 44.01, 3);
  });
});

describe('CL-05 separating sand and salt', () => {
  const separate = (seed: number, washResidue: boolean, gentle: boolean) => {
    const pre: LabAction[] = [
      { type: 'wear', ppe: 'goggles' },
      { type: 'take', instance: 'boat-1' }, { type: 'attach', target: 'balance-1' }, { type: 'tare', balance: 'balance-1' },
      { type: 'take', instance: 'jar-mix' }, { type: 'add-solid', substance: 'jar-mix', to: 'boat-1', grams: 5 }, { type: 'put', slot: 'B1' },
      { type: 'read', instrument: 'balance-1', eyeOffset: 0 },
      { type: 'take', instance: 'beaker-3' }, { type: 'put', slot: 'B2' },
      { type: 'detach', instance: 'boat-1' }, { type: 'transfer-solid', from: 'boat-1', to: 'beaker-3', rinseIn: true }, { type: 'put', slot: 'B7' },
      { type: 'take', instance: 'wash-1' }, { type: 'pour', to: 'beaker-3', volumeMl: 40 }, { type: 'put', slot: 'B7' },
      { type: 'stir', vessel: 'beaker-3' },
      { type: 'take', instance: 'basin-1' }, { type: 'attach', target: 'balance-1' }, { type: 'tare', balance: 'balance-1' }, { type: 'detach', instance: 'basin-1' }, { type: 'put', slot: 'B5' },
      { type: 'take', instance: 'filter-1' }, { type: 'attach', target: 'basin-1' },
      { type: 'take', instance: 'beaker-3' }, { type: 'pour', to: 'basin-1', volumeMl: 50 }, { type: 'put', slot: 'B2' },
    ];
    const wash: LabAction[] = washResidue ? [{ type: 'take', instance: 'wash-1' }, { type: 'pour', to: 'basin-1', volumeMl: 10 }, { type: 'pour', to: 'basin-1', volumeMl: 10 }, { type: 'put', slot: 'B7' }] : [];
    const evap: LabAction[] = [
      { type: 'detach', instance: 'filter-1' }, { type: 'put', slot: 'B6' },
      { type: 'take', instance: 'basin-1' }, { type: 'attach', target: 'hotplate-1' }, { type: 'hotplate', instrument: 'hotplate-1', setting: 6 },
    ];
    let s = run(createLab(PACK, 'CL-05', seed), [...pre, ...wash, ...evap]).state;
    // Boil until about 5 mL is left, then either turn down (gentle) or keep full heat.
    while (s.instances['basin-1'].vessel!.volumeMl > 5) s = run(s, [{ type: 'wait', seconds: 10 }]).state;
    if (gentle) s = run(s, [{ type: 'hotplate', instrument: 'hotplate-1', setting: 0 }]).state;
    else s = run(s, [{ type: 'wait', seconds: 120 }]).state;
    s = run(s, [{ type: 'hotplate', instrument: 'hotplate-1', setting: 0 }, { type: 'wait', seconds: 600 }]).state;
    if (s.instances['basin-1'].vessel!.volumeMl > 0) s = run(s, [{ type: 'dry', vessel: 'basin-1' }]).state;
    const tail = run(s, [{ type: 'detach', instance: 'basin-1' }, { type: 'attach', target: 'balance-1' }, { type: 'read', instrument: 'balance-1', eyeOffset: 0 }]);
    const salt = last(tail.state).trueValue;
    const truth = 5 * tail.state.hidden['fraction:sand-salt-mixture'];
    return { salt, truth, state: tail.state, events: tail.all };
  };
  it('careful separation recovers nearly all the salt; sand stays on the filter paper', () => {
    const { salt, truth, state } = separate(7, true, true);
    expect(salt / truth).toBeGreaterThan(0.98);
    expect(salt / truth).toBeLessThanOrEqual(1 + 1e-9);
    expect(state.instances['filter-1'].vessel!.solidsG['sand']).toBeCloseTo(5 * (1 - state.hidden['fraction:sand-salt-mixture']), 9);
    expect(state.instances['basin-1'].vessel!.solidsG['sand']).toBeUndefined();
  });
  it('not washing the residue loses the salt left in the wet filter paper', () => {
    const washed = separate(7, true, true); const unwashed = separate(7, false, true);
    expect(unwashed.salt).toBeLessThan(washed.salt - 0.03);
  });
  it('full heat near dryness makes the salt spit and lowers the yield', () => {
    const gentle = separate(7, true, true); const harsh = separate(7, true, false);
    expect(harsh.salt).toBeLessThan(gentle.salt);
  });
  it('hidden composition differs between attempts and is revealed only in the ideal results', () => {
    const a = createLab(PACK, 'CL-05', 1).hidden['fraction:sand-salt-mixture'];
    const b = createLab(PACK, 'CL-05', 2).hidden['fraction:sand-salt-mixture'];
    expect(a).not.toBe(b);
    expect(idealResults(PACK, createLab(PACK, 'CL-05', 1)).values['salt in the mixture / %']).toBeCloseTo(a * 100, 9);
  });
});

describe('determinism of the new models', () => {
  it('replay reproduces time-dependent states exactly', () => {
    const actions: LabAction[] = [
      { type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' },
      { type: 'take', instance: 'jar-ice' }, { type: 'add-solid', substance: 'jar-ice', to: 'beaker-3', grams: 80 }, { type: 'put', slot: 'B2' },
      { type: 'hotplate', instrument: 'hotplate-1', setting: 5 }, { type: 'wait', seconds: 400 },
    ];
    const a = replay(PACK, 'CL-04', 99, actions); const b = replay(PACK, 'CL-04', 99, actions);
    expect(stateHash(a.state)).toBe(stateHash(b.state));
    expect(a.hashes).toEqual(b.hashes);
  });
});
