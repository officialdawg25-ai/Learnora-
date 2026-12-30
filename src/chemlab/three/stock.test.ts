// Bottle labels and the cupboard come from the content pack; the stove and its dial agree with the engine.
import { describe, expect, it } from 'vitest';
import { PACK } from '../content/pack';
import { bubbling, createLab, instrumentDisplay, stepLab } from '../engine/lab';
import type { LabAction, LabState } from '../engine/types';
import { affordances } from '../ui/affordances';
import { SHELF_NAME, shelfOf, stockLabel, subscripts } from './stock';

const run = (s: LabState, as: LabAction[]) => { for (const a of as) { const r = stepLab(PACK, s, a); const no = r.events.find((e) => e.kind === 'refused'); if (no) throw new Error(JSON.stringify(a) + JSON.stringify(no)); s = r.state; } return s; };

describe('reagent labels', () => {
  it('keep the name, the concentration, the formula and the hazard', () => {
    const l = stockLabel(PACK.substances['cuso4-1.0']); expect(l.name).toBe('Copper(II) sulfate solution'); expect(l.detail).toContain('1.0 mol/L'); expect(l.detail).toContain('CuSO₄(aq)'); expect(l.hazard).toBe('HARMFUL'); expect(l.ghs).toEqual(['GHS07', 'GHS09']);
  });
  it('never give away what the learner has to find', () => {
    expect(stockLabel(PACK.substances['naoh-unknown']).detail).toBe('NaOH(aq)  ·  concentration to be found');
    expect(stockLabel(PACK.substances['unknown-x'])).toMatchObject({ name: 'Solution X', detail: 'identity to be found' });
  });
  it('only silver nitrate is in brown glass, so every other bottle shows its contents', () => {
    expect(Object.values(PACK.substances).filter((s) => stockLabel(s).amber).map((s) => s.id)).toEqual(['agno3-0.1']);
  });
  it('writes formula numbers as subscripts, not the count of water molecules', () => { expect(subscripts('H2C2O4·2H2O')).toBe('H₂C₂O₄·2H₂O'); expect(subscripts('Ba(NO3)2')).toBe('Ba(NO₃)₂'); });
});

describe('storage', () => {
  it('has a named shelf for every item of every practical', () => {
    for (const [id, e] of Object.entries(PACK.experiments)) for (const i of e.storage) { const k = shelfOf(PACK.equipment[i.equipment], i.stock ? PACK.substances[i.stock] : undefined); expect(SHELF_NAME[k], `${id} ${i.id}`).toBeTruthy(); if (i.stock) expect(['solids', 'solutions', 'indicators']).toContain(k); }
  });
});

describe('the stove follows its dial', () => {
  const heated = (setting: number) => run(createLab(PACK, 'CL-04', 11), [{ type: 'wear', ppe: 'goggles' }, { type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' }, { type: 'take', instance: 'jar-ice' }, { type: 'add-solid', substance: 'jar-ice', to: 'beaker-3', grams: 100 }, { type: 'put', slot: 'B2' }, { type: 'hotplate', instrument: 'hotplate-1', setting }] as LabAction[]);
  /** Seconds until it boils, or null within the time given. */
  const boilsAfter = (setting: number, limit: number) => { let s = heated(setting); for (let t = 30; t <= limit; t += 30) { s = run(s, [{ type: 'wait', seconds: 30 }]); if (bubbling(s, 'beaker-3') > 0) return t; } return null; };
  it('a higher setting always boils the water sooner, and setting 1 never boils it in an hour', () => {
    const times = [2, 3, 4, 5, 6].map((k) => boilsAfter(k, 3600)); for (const t of times) expect(t).not.toBeNull();
    for (let i = 1; i < times.length; i++) expect(times[i]!).toBeLessThan(times[i - 1]!);
    expect(boilsAfter(1, 3600)).toBeNull();
  });
  it('boils only as hard as the heat it is given', () => {
    let s = heated(6); while (bubbling(s, 'beaker-3') === 0) s = run(s, [{ type: 'wait', seconds: 30 }]); expect(bubbling(s, 'beaker-3')).toBeCloseTo(1, 6);
    s = run(s, [{ type: 'hotplate', instrument: 'hotplate-1', setting: 3 }]); expect(bubbling(s, 'beaker-3')).toBeCloseTo(0.5, 6);
    s = run(s, [{ type: 'hotplate', instrument: 'hotplate-1', setting: 0 }]); expect(bubbling(s, 'beaker-3')).toBe(0);
  });
  it('the dialog opens at the setting in use, or the lowest heat when it is off', () => {
    const dial = (s: LabState) => affordances(PACK, s, { kind: 'instance', id: 'hotplate-1' }).find((a) => a.id === 'dial')!.amount!.initial;
    expect(dial(createLab(PACK, 'CL-04', 11))).toBe(1); const s = heated(4); expect(dial(s)).toBe(4); expect(instrumentDisplay(PACK, s, 'hotplate-1')).toBe('HEAT 4');
  });
});
