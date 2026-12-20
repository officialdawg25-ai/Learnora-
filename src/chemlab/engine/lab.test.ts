import { describe, expect, it } from 'vitest';
import { PACK } from '../content/pack.ts';
import { createLab, idealResults, replay, stateHash, stepLab, validateTitration, vesselView } from './lab.ts';
import type { EngineEvent, LabAction, LabState } from './types.ts';

type Run = { state: LabState; events: EngineEvent[][] };

function run(state: LabState, actions: LabAction[], allowRefusal = false): Run {
  const events: EngineEvent[][] = [];
  for (const a of actions) {
    const r = stepLab(PACK, state, a);
    if (!allowRefusal) {
      const refused = r.events.find((e) => e.kind === 'refused');
      if (refused) throw new Error(`Refused ${JSON.stringify(a)}: ${(refused as { reason: string }).reason}`);
    }
    state = r.state; events.push(r.events);
  }
  return { state, events };
}

const lastMeasurement = (s: LabState) => s.measurements[s.measurements.length - 1];

const SETUP: LabAction[] = [
  { type: 'wear', ppe: 'goggles' }, { type: 'wear', ppe: 'gloves' },
  { type: 'take', instance: 'stand-1' }, { type: 'put', slot: 'B1' },
  { type: 'take', instance: 'clamp-1' }, { type: 'attach', target: 'stand-1' },
  { type: 'take', instance: 'burette-1' }, { type: 'attach', target: 'clamp-1' },
  { type: 'take', instance: 'funnel-1' }, { type: 'attach', target: 'burette-1' },
  { type: 'take', instance: 'tile-1' }, { type: 'attach', target: 'burette-1' },
];

const STANDARD = (grams: number, rinseIn = true): LabAction[] => [
  { type: 'take', instance: 'jar-ox' }, { type: 'put', slot: 'B7' },
  { type: 'take', instance: 'boat-1' }, { type: 'attach', target: 'balance-1' },
  { type: 'tare', balance: 'balance-1' },
  { type: 'add-solid', substance: 'jar-ox', to: 'boat-1', grams },
  { type: 'read', instrument: 'balance-1', eyeOffset: 0 },
  { type: 'take', instance: 'vflask-1' }, { type: 'put', slot: 'B3' },
  { type: 'take', instance: 'funnel-2' }, { type: 'attach', target: 'vflask-1' },
  { type: 'transfer-solid', from: 'boat-1', to: 'vflask-1', rinseIn },
  { type: 'detach', instance: 'funnel-2' }, { type: 'put', slot: 'B6' },
  { type: 'make-up', flask: 'vflask-1' }, { type: 'invert', flask: 'vflask-1' },
];

const FILL_BURETTE = (rinseWith: string, removeFunnel = true): LabAction[] => [
  { type: 'take', instance: 'bottle-naoh' }, { type: 'put', slot: 'B5' },
  { type: 'take', instance: rinseWith === 'wash-1' ? 'wash-1' : 'beaker-2' }, { type: 'put', slot: 'B5' },
  { type: 'rinse', vessel: 'burette-1', with: rinseWith === 'wash-1' ? 'wash-1' : 'bottle-naoh' },
  { type: 'take', instance: 'bottle-naoh' }, { type: 'pour', to: 'burette-1', volumeMl: 48 }, { type: 'put', slot: 'B5' },
  ...(removeFunnel ? [{ type: 'detach', instance: 'funnel-1' } as LabAction, { type: 'put', slot: 'B6' } as LabAction] : []),
];

const ALIQUOT = (flask: string, rinsePipette = true): LabAction[] => [
  { type: 'take', instance: 'pipette-1' }, { type: 'put', slot: 'B4' },
  ...(rinsePipette ? [{ type: 'rinse', vessel: 'pipette-1', with: 'vflask-1' } as LabAction] : []),
  { type: 'take', instance: flask }, { type: 'put', slot: 'B2' },
  { type: 'take', instance: 'pipette-1' }, { type: 'pipette-fill', from: 'vflask-1' }, { type: 'pipette-deliver', to: flask }, { type: 'put', slot: 'B4' },
  { type: 'take', instance: 'ind-php' }, { type: 'put', slot: 'B2' },
  { type: 'add-indicator', indicator: 'ind-php', to: flask, drops: 2 },
  { type: 'take', instance: flask }, { type: 'attach', target: 'burette-1' },
];

/** Titrate: run in quickly to 1.5 mL before the expected end, then add drop by drop with swirling until persistent pink. */
function titrate(state: LabState, flask: string, approxMl: number): { state: LabState; initial: number; final: number; drops: number } {
  let r = run(state, [{ type: 'read', instrument: 'burette-1', eyeOffset: 0 }]);
  const initial = lastMeasurement(r.state).displayedValue;
  r = run(r.state, [{ type: 'burette-run', burette: 'burette-1', volumeMl: approxMl - 1.5 }, { type: 'swirl', vessel: flask }]);
  let drops = 0;
  while (vesselView(PACK, r.state, flask)!.colour.alpha < 0.05) {
    r = run(r.state, [{ type: 'burette-drop', burette: 'burette-1' }, { type: 'swirl', vessel: flask }]);
    if (++drops > 200) throw new Error('No endpoint');
  }
  r = run(r.state, [{ type: 'read', instrument: 'burette-1', eyeOffset: 0 }]);
  return { state: r.state, initial, final: lastMeasurement(r.state).displayedValue, drops };
}

function goodCL01(seed: number, grams = 1.2606) {
  let s = createLab(PACK, 'CL-01', seed);
  s = run(s, [...SETUP, ...STANDARD(grams), ...FILL_BURETTE('bottle-naoh'), ...ALIQUOT('flask-1')]).state;
  const ideal = idealResults(PACK, s).values['ideal titre for 25.00 mL / mL'];
  const t = titrate(s, 'flask-1', ideal);
  return { ...t, ideal, cNaOH: s.hidden['conc:naoh-unknown'] };
}

describe('CL-01 standardisation, correct technique', () => {
  it('reproduces the theoretical titre within the combined glassware tolerance', () => {
    for (const seed of [1, 42, 2026, 99991]) {
      const r = goodCL01(seed);
      const titre = r.final - r.initial;
      // Class B burette ±0.10 mL, pipette ±0.06 mL (relative), reading resolution 0.05 mL, endpoint one drop.
      expect(Math.abs(titre - r.ideal)).toBeLessThan(0.25);
      // And the learner's concentration, computed the CAPS way, is close to the hidden truth.
      const cOx = (1.2606 / 126.07) / 0.25;
      const cNaOH = (2 * cOx * 25.0) / titre;
      expect(Math.abs(cNaOH - r.cNaOH) / r.cNaOH).toBeLessThan(0.012);
    }
  });

  it('records the balance mass to 0.01 g and keeps the true value separately', () => {
    let s = createLab(PACK, 'CL-01', 7);
    s = run(s, [...SETUP, ...STANDARD(1.2606)]).state;
    const m = s.measurements.find((x) => x.quantity === 'mass')!;
    expect(Math.abs(m.trueValue - 1.2606)).toBeLessThan(1e-9);
    expect(Math.round(m.displayedValue * 100)).toBeCloseTo(m.displayedValue * 100, 6);
    expect(Math.abs(m.displayedValue - 1.26)).toBeLessThanOrEqual(0.011);
  });

  it('shows colourless before and pink after the endpoint', () => {
    let s = createLab(PACK, 'CL-01', 3);
    s = run(s, [...SETUP, ...STANDARD(1.2606), ...FILL_BURETTE('bottle-naoh'), ...ALIQUOT('flask-1')]).state;
    expect(vesselView(PACK, s, 'flask-1')!.colour.name).toBe('colourless');
    const ideal = idealResults(PACK, s).values['ideal titre for 25.00 mL / mL'];
    const t = titrate(s, 'flask-1', ideal);
    expect(vesselView(PACK, t.state, 'flask-1')!.colour.alpha).toBeGreaterThan(0.05);
  });

  it('emits the balanced reaction once', () => {
    let s = createLab(PACK, 'CL-01', 3);
    const r = run(s, [...SETUP, ...STANDARD(1.2606), ...FILL_BURETTE('bottle-naoh'), ...ALIQUOT('flask-1'), { type: 'burette-run', burette: 'burette-1', volumeMl: 5 }, { type: 'burette-run', burette: 'burette-1', volumeMl: 5 }]);
    s = r.state;
    const reactions = r.events.flat().filter((e) => e.kind === 'reaction');
    expect(reactions).toHaveLength(1);
  });
});

describe('technique effects', () => {
  it('rinsing the burette with water instead of NaOH gives a larger titre', () => {
    const seed = 11;
    const good = goodCL01(seed);
    let s = createLab(PACK, 'CL-01', seed);
    s = run(s, [...SETUP, ...STANDARD(1.2606), ...FILL_BURETTE('wash-1'), ...ALIQUOT('flask-1')]).state;
    const bad = titrate(s, 'flask-1', good.ideal);
    expect(bad.final - bad.initial).toBeGreaterThan(good.final - good.initial);
  });

  it('not rinsing the weighing boat in leaves solid behind: lower standard concentration, smaller titre', () => {
    let s = createLab(PACK, 'CL-01', 5);
    s = run(s, [...SETUP, ...STANDARD(1.2606, false)]).state;
    const ox = s.instances['vflask-1'].vessel!.solutes['H2C2O4'];
    expect(ox).toBeLessThan((1.2606 / 126.07) * 0.99);
  });

  it('parallax: eye above the meniscus reads high, below reads low', () => {
    let s = createLab(PACK, 'CL-01', 5);
    s = run(s, [...SETUP, ...FILL_BURETTE('bottle-naoh'), { type: 'read', instrument: 'burette-1', eyeOffset: 0 }, { type: 'read', instrument: 'burette-1', eyeOffset: 1 }, { type: 'read', instrument: 'burette-1', eyeOffset: -1 }]).state;
    const [level, high, low] = s.measurements.slice(-3).map((m) => m.displayedValue);
    expect(high).toBeGreaterThan(level);
    expect(low).toBeLessThan(level);
  });

  it('reading with the funnel left in raises a notice and drains extra liquid in', () => {
    let s = createLab(PACK, 'CL-01', 5);
    const r = run(s, [...SETUP, ...FILL_BURETTE('bottle-naoh', false)]);
    s = r.state;
    const before = s.instances['burette-1'].vessel!.volumeMl;
    const r2 = run(s, [{ type: 'read', instrument: 'burette-1', eyeOffset: 0 }]);
    expect(r2.events[0].some((e) => e.kind === 'hazard' && e.scenario === 'HZ-FILL-1')).toBe(true);
    expect(r2.state.instances['burette-1'].vessel!.volumeMl).toBeGreaterThan(before);
  });
});

describe('hazards and apparatus rules', () => {
  it('handling sodium hydroxide without goggles raises HZ-PPE-1', () => {
    const s = createLab(PACK, 'CL-01', 1);
    const r = run(s, [
      { type: 'take', instance: 'beaker-1' }, { type: 'put', slot: 'B2' },
      { type: 'take', instance: 'bottle-naoh' }, { type: 'pour', to: 'beaker-1', volumeMl: 20 },
    ]);
    expect(r.events.flat().some((e) => e.kind === 'hazard' && e.scenario === 'HZ-PPE-1')).toBe(true);
  });

  it('a burette cannot be attached straight to the stand rod', () => {
    const s = createLab(PACK, 'CL-01', 1);
    const r = run(s, [{ type: 'take', instance: 'stand-1' }, { type: 'put', slot: 'B1' }, { type: 'take', instance: 'burette-1' }, { type: 'attach', target: 'stand-1' }], true);
    const last = r.events[r.events.length - 1][0];
    expect(last.kind).toBe('refused');
  });

  it('pouring into an unclamped burette breaks it (HZ-GLASS-1)', () => {
    const s = createLab(PACK, 'CL-01', 1);
    const r = run(s, [{ type: 'wear', ppe: 'goggles' }, { type: 'take', instance: 'burette-1' }, { type: 'put', slot: 'B1' }, { type: 'take', instance: 'bottle-naoh' }, { type: 'pour', to: 'burette-1', volumeMl: 40 }]);
    expect(r.events.flat().some((e) => e.kind === 'hazard' && e.scenario === 'HZ-GLASS-1')).toBe(true);
    expect(r.state.instances['burette-1'].location.kind).toBe('broken');
  });

  it('opening the tap with nothing below raises HZ-NOTARGET-1 and loses the liquid', () => {
    let s = createLab(PACK, 'CL-01', 1);
    s = run(s, [...SETUP, ...FILL_BURETTE('bottle-naoh')]).state;
    const tile = run(s, [{ type: 'burette-run', burette: 'burette-1', volumeMl: 2 }]);
    expect(tile.events[0].some((e) => e.kind === 'hazard' && e.scenario === 'HZ-NOTARGET-1')).toBe(true);
    expect(tile.state.spills).toBe(1);
  });

  it('the apparatus validator reports missing parts with graded help, and a complete setup has no errors', () => {
    const empty = validateTitration(PACK, createLab(PACK, 'CL-01', 1));
    const codes = empty.map((f) => f.code);
    expect(codes).toContain('missing-support');
    expect(codes).toContain('no-goggles');
    for (const f of empty) { expect(f.message).not.toBe(''); expect(f.hint).not.toBe(''); expect(f.reveal).not.toBe(''); }
    let s = createLab(PACK, 'CL-01', 1);
    s = run(s, [...SETUP, ...STANDARD(1.2606), ...FILL_BURETTE('bottle-naoh'), ...ALIQUOT('flask-1')]).state;
    expect(validateTitration(PACK, s).filter((f) => f.severity !== 'info')).toEqual([]);
  });

  it('raw records are immutable: a second value for a key must be a correction', () => {
    const s = createLab(PACK, 'CL-01', 1);
    const r = run(s, [{ type: 'record', key: 'mass-oxalic', value: 1.26 }, { type: 'record', key: 'mass-oxalic', value: 1.27 }], true);
    expect(r.events[1][0].kind).toBe('refused');
    const seq = r.state.records[0].seq;
    const r2 = run(r.state, [{ type: 'record', key: 'mass-oxalic', value: 1.27, corrects: seq }]);
    expect(r2.state.records).toHaveLength(2);
    expect(r2.state.records[0].value).toBe(1.26);
  });

  it('a refused action changes nothing but the sequence and log', () => {
    const s = createLab(PACK, 'CL-01', 1);
    const r = stepLab(PACK, s, { type: 'take', instance: 'balance-1' });
    expect(r.events[0].kind).toBe('refused');
    expect({ ...r.state, seq: 0, log: [] }).toEqual({ ...s, seq: 0, log: [] });
  });
});

describe('determinism and replay', () => {
  it('the same seed and actions give byte-identical states', () => {
    const actions = [...SETUP, ...STANDARD(1.2606), ...FILL_BURETTE('bottle-naoh'), ...ALIQUOT('flask-1'), { type: 'burette-run', burette: 'burette-1', volumeMl: 15 } as LabAction];
    const a = replay(PACK, 'CL-01', 1234, actions);
    const b = replay(PACK, 'CL-01', 1234, actions);
    expect(a.hashes).toEqual(b.hashes);
    expect(stateHash(a.state)).toBe(stateHash(b.state));
    const c = replay(PACK, 'CL-01', 1235, actions);
    expect(stateHash(c.state)).not.toBe(stateHash(a.state));
  });

  it('the hidden concentration lies inside its declared range', () => {
    for (let seed = 0; seed < 50; seed++) {
      const c = createLab(PACK, 'CL-01', seed).hidden['conc:naoh-unknown'];
      expect(c).toBeGreaterThanOrEqual(0.09); expect(c).toBeLessThanOrEqual(0.11);
    }
  });
});

describe('CL-02 vinegar', () => {
  it('gives the ethanoic acid concentration within 1.5 %', () => {
    let s = createLab(PACK, 'CL-02', 77);
    s = run(s, [
      ...SETUP,
      { type: 'take', instance: 'bottle-naoh' }, { type: 'put', slot: 'B5' },
      { type: 'rinse', vessel: 'burette-1', with: 'bottle-naoh' },
      { type: 'take', instance: 'bottle-naoh' }, { type: 'pour', to: 'burette-1', volumeMl: 48 }, { type: 'put', slot: 'B5' },
      { type: 'detach', instance: 'funnel-1' }, { type: 'put', slot: 'B6' },
      { type: 'take', instance: 'bottle-vin' }, { type: 'put', slot: 'B3' },
      { type: 'take', instance: 'pipette-1' }, { type: 'put', slot: 'B4' },
      { type: 'rinse', vessel: 'pipette-1', with: 'bottle-vin' },
      { type: 'take', instance: 'flask-1' }, { type: 'put', slot: 'B2' },
      { type: 'take', instance: 'pipette-1' }, { type: 'pipette-fill', from: 'bottle-vin' }, { type: 'pipette-deliver', to: 'flask-1' }, { type: 'put', slot: 'B4' },
      { type: 'take', instance: 'ind-php' }, { type: 'put', slot: 'B2' },
      { type: 'add-indicator', indicator: 'ind-php', to: 'flask-1', drops: 2 },
      { type: 'take', instance: 'flask-1' }, { type: 'attach', target: 'burette-1' },
    ]).state;
    const ideal = idealResults(PACK, s).values['ideal titre for 25.00 mL / mL'];
    const t = titrate(s, 'flask-1', ideal);
    const c = (0.1 * (t.final - t.initial)) / 25.0;
    expect(Math.abs(c - s.hidden['conc:vinegar-diluted']) / s.hidden['conc:vinegar-diluted']).toBeLessThan(0.015);
  });
});
