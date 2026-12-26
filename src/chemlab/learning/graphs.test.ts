import { describe, expect, it } from 'vitest';
import { PACK } from '../content/pack.ts';
import { createLab, stepLab } from '../engine/lab.ts';
import type { LabAction, LabState } from '../engine/types.ts';
import { graphFor, stopwatchSeconds, suggestRecord, timeOf } from './graphs.ts';

const run = (s: LabState, actions: LabAction[]) => { for (const a of actions) s = stepLab(PACK, s, a).state; return s; };
const setup: LabAction[] = [
  { type: 'wear', ppe: 'goggles' },
  { type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' },
  { type: 'take', instance: 'jar-ice' }, { type: 'add-solid', substance: 'jar-ice', to: 'beaker-3', grams: 100 }, { type: 'put', slot: 'B2' },
  { type: 'take', instance: 'thermo-1' }, { type: 'attach', target: 'beaker-3' },
  { type: 'start-timer', instrument: 'watch-1' }, { type: 'hotplate', instrument: 'hotplate-1', setting: 6 },
];
const lastM = (s: LabState) => s.measurements[s.measurements.length - 1];

describe('heating curve graph (only recorded values are plotted)', () => {
  it('is empty until the learner records something', () => {
    const s = run(createLab(PACK, 'CL-04', 5), setup);
    const g = graphFor('CL-04', s)!;
    expect(g.series[0].points).toHaveLength(0);
    expect(g.x.unit).toBe('s'); expect(g.y.unit).toBe('°C');
  });
  it('plots recorded readings at their time, in order, and marks corrections', () => {
    let s = run(createLab(PACK, 'CL-04', 5), setup);
    s = run(s, [{ type: 'record', key: 'temp-60', value: 0 }, { type: 'record', key: 'temp-0', value: 0.5 }, { type: 'record', key: 'temp-30', value: 1 }]);
    const firstSeq = s.records.find((r) => r.key === 'temp-30')!.seq;
    s = run(s, [{ type: 'record', key: 'temp-30', value: 0, corrects: firstSeq }]);
    const pts = graphFor('CL-04', s)!.series[0].points;
    expect(pts.map((p) => p.x)).toEqual([0, 30, 60]);
    expect(pts.map((p) => p.y)).toEqual([0.5, 0, 0]);
    expect(pts.find((p) => p.x === 30)!.corrected).toBe(true);
    expect(pts.find((p) => p.x === 0)!.corrected).toBe(false);
  });
  it('time keys parse', () => { expect(timeOf('temp-690')).toBe(690); expect(timeOf('mass-before')).toBeNull(); });
  it('has no graph for experiments without one', () => { expect(graphFor('CL-08', createLab(PACK, 'CL-08', 1))).toBeNull(); });
});

describe('quick recording proposes the slot, using the real reading', () => {
  it('offers the thermometer reading for the time slot nearest the stopwatch', () => {
    let s = run(createLab(PACK, 'CL-04', 5), setup);
    s = run(s, [{ type: 'read', instrument: 'thermo-1', eyeOffset: 0 }]);
    let sug = suggestRecord('CL-04', s, lastM(s))!;
    expect(sug.key).toBe('temp-0'); expect(sug.value).toBe(lastM(s).displayedValue); expect(sug.unit).toBe('°C');
    s = run(s, [{ type: 'record', key: sug.key, value: sug.value }, { type: 'wait', seconds: 30 }, { type: 'read', instrument: 'thermo-1', eyeOffset: 0 }]);
    expect(stopwatchSeconds(s)).toBe(30);
    sug = suggestRecord('CL-04', s, lastM(s))!;
    expect(sug.key).toBe('temp-30');
    expect(sug.options.some((o) => o.key === 'temp-0')).toBe(false);
  });
  it('a late reading goes to the nearest empty slot', () => {
    let s = run(createLab(PACK, 'CL-04', 5), setup);
    s = run(s, [{ type: 'wait', seconds: 100 }, { type: 'read', instrument: 'thermo-1', eyeOffset: 0 }]);
    expect(suggestRecord('CL-04', s, lastM(s))!.key).toBe('temp-90');
  });
  it('never proposes for experiments without time slots of that unit', () => {
    const s = createLab(PACK, 'CL-08', 1);
    expect(suggestRecord('CL-08', s, { id: 'm', seq: 1, instrument: 'meter-1', quantity: 'voltage', unit: 'V', trueValue: 1, displayedValue: 1, effects: [] })).toBeNull();
  });
});
