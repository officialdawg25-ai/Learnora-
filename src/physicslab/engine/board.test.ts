import { describe, expect, it } from 'vitest';
import { batteryOf, boardFaults, createBoardLab, display, holesOf, solveBoard, stepBoard, stripOf, SUSPECTS, type BAction, type BState } from './board';
import { createScopeLab, stepScope, TIME_DIV, trueHz, truePeak, volts, waveDivs } from './scope';

const go = (s: BState, ...a: BAction[]) => a.reduce((q, x) => { const r = stepBoard(q, x); const no = r.events.find((e) => e.kind === 'refused'); if (no) throw new Error(JSON.stringify([x, no])); return r.state; }, s);
const put = (part: 'battery' | 'R1' | 'R2' | 'lamp' | 'switch' | 'M1' | 'M2' | 'wire' | 'rheostat', a: string, b: string): BAction => ({ type: 'place', part, a, b });
const LOOP: BAction[] = [put('battery', 'T+1', 'T-1'), put('wire', 'T+3', 'c3a'), put('switch', 'c3b', 'c5b'), put('R1', 'c5a', 'c8a'), put('M2', 'c8b', 'c10b'), put('wire', 'c10a', 'T-10'), put('M1', 'c5e', 'c8e'), { type: 'select', meter: 'M1', mode: 'V' }, { type: 'select', meter: 'M2', mode: 'mA' }, { type: 'switch', on: true }];

describe('Breadboard', () => {
  it('joins five holes of a column and a whole rail, and nothing across the gap', () => { expect(holesOf(stripOf('c4c'))).toEqual(['c4a', 'c4b', 'c4c', 'c4d', 'c4e']); expect(stripOf('c4e')).not.toBe(stripOf('c4f')); expect(stripOf('T+1')).toBe(stripOf('T+14')); expect(stripOf('T+1')).not.toBe(stripOf('B+1')); });
  it('a series loop obeys Ohm’s law with the battery’s internal resistance', () => {
    const s = go(createBoardLab('PL-18', 5), ...LOOP), x = solveBoard(s), B = batteryOf(s), I = B.emf / (B.r + s.ohms.R1 + 1); expect(x.I.R1).toBeCloseTo(I, 6); expect(x.V.battery).toBeCloseTo(B.emf - I * B.r, 5); expect(Math.abs(display(s, 'M2').value! - I * 1000)).toBeLessThan(0.5); expect(boardFaults(s)).toEqual([]);
  });
  it('the lamp’s resistance rises as it heats, and its power balances', () => { const s = go(createBoardLab('PL-18', 5), put('battery', 'T+1', 'T-1'), put('lamp', 'T+4', 'T-4'), { type: 'cells', n: 4 }), x = solveBoard(s), R = x.V.lamp / x.I.lamp; expect(R).toBeGreaterThan(80); expect(R).toBeLessThan(105); expect(R).toBeCloseTo(12 + 88 * Math.sqrt((x.V.lamp * x.I.lamp) / 0.36), 2); });
  it('an ohmmeter reads an isolated resistor, a parallel pair truly, and refuses a live circuit', () => {
    let s = go(createBoardLab('PL-18', 8), put('R1', 'c2a', 'c6a'), put('M1', 'c2b', 'c6b'), { type: 'select', meter: 'M1', mode: 'ohm' }); expect(Math.abs(display(s, 'M1').value! / s.ohms.R1 - 1)).toBeLessThan(0.01);
    s = go(s, put('R2', 'c2c', 'c6c')); const p = 1 / (1 / s.ohms.R1 + 1 / s.ohms.R2); expect(Math.abs(display(s, 'M1').value! / p - 1)).toBeLessThan(0.01);
    s = go(s, put('battery', 'c2d', 'c6d')); expect(display(s, 'M1').text).toBe('Err'); expect(boardFaults(s).some((f) => f.id === 'live-M1')).toBe(true);
  });
  it('continuity beeps on one strip and through a wire, not between columns', () => { let s = go(createBoardLab('PL-18', 8), put('M1', 'c2a', 'c2e'), { type: 'select', meter: 'M1', mode: 'beep' }); expect(display(s, 'M1').text).toBe('BEEP'); s = go(s, put('M1', 'c2a', 'c3a')); expect(display(s, 'M1').text).toBe('OL'); s = go(s, put('wire', 'c2b', 'c3b')); expect(display(s, 'M1').text).toBe('BEEP'); });
  it('mistakes have their real effects: fuse, cut-out, same strip, open loop, voltmeter in series', () => {
    let s = go(createBoardLab('PL-18', 5), ...LOOP, { type: 'select', meter: 'M1', mode: 'mA' }); expect(s.fuseOk.M1).toBe(false); expect(boardFaults(s).some((f) => f.id === 'parallel-M1')).toBe(true);
    s = go(createBoardLab('PL-18', 5), put('battery', 'T+1', 'T-1'), put('M1', 'T+2', 'T-2'), { type: 'select', meter: 'M1', mode: 'mA' }); expect(s.fuseOk.M1).toBe(false);
    s = go(createBoardLab('PL-18', 5), put('battery', 'T+1', 'T-1'), put('wire', 'T+2', 'T-2')); expect(s.tripped).toBe(true); expect(boardFaults(s).some((f) => f.id === 'short')).toBe(true);
    s = go(createBoardLab('PL-18', 5), put('battery', 'T+1', 'T-1'), put('R1', 'c2a', 'c2b')); expect(boardFaults(s).map((f) => f.id)).toEqual(['strip-R1', 'open']);
    s = go(createBoardLab('PL-18', 5), ...LOOP, { type: 'select', meter: 'M2', mode: 'V' }, { type: 'select', meter: 'M1', mode: 'off' }); expect(boardFaults(s).some((f) => f.id === 'series-M2')).toBe(true); expect(stepBoard(s, put('R2', 'c5a', 'c9a')).events[0].kind).toBe('refused');
  });
  it('a hidden break can be found by voltage: nearly all of it is across the broken part', () => {
    const seen = new Set<string>(); for (let seed = 1; seed < 40; seed++) { let s = go(createBoardLab('PL-18', seed), { type: 'faulty' }); const bad = s.broken!; seen.add(bad); expect(solveBoard(s).lampW).toBe(0);
      const at = s.placed.find((p) => p.id === bad)!, free = (h: string) => holesOf(stripOf(h)).find((q) => !s.placed.some((p) => p.a === q || p.b === q))!; s = go(s, put('M1', free(at.a), free(at.b)), { type: 'select', meter: 'M1', mode: 'V' }); expect(display(s, 'M1').value!).toBeGreaterThan(5.5);
      const wrong = SUSPECTS.find((i) => i !== bad)!; s = go(s, { type: 'diagnose', id: wrong }); expect(s.broken).toBe(bad); s = go(s, { type: 'diagnose', id: bad }); expect(s.mended).toBe(1); expect(solveBoard(s).lampW).toBeGreaterThan(0.01); } expect(seen.size).toBe(SUSPECTS.length);
  });
});
describe('Oscilloscope', () => {
  it('draws each shape with its true period, peak and zero crossing', () => { for (const shape of ['sine', 'square', 'triangle'] as const) { const s = { ...createScopeLab(3), shape, hz: 250, peak: 3 }, T = 1 / trueHz(s); expect(volts(s, T * 0.25)).toBeCloseTo(truePeak(s), 6); expect(volts(s, T * 0.75)).toBeCloseTo(-truePeak(s), 6); expect(volts(s, T * 3.1)).toBeCloseTo(volts(s, T * 0.1), 6); } });
  it('reads whole waves, and refuses a trace that does not fit', () => { let s = createScopeLab(3); s = stepScope(s, { type: 'frequency', hz: 50 }).state; s = stepScope(s, { type: 'time-div', i: 5 }).state; expect(TIME_DIV[5]).toBe(2); const r = stepScope(s, { type: 'read-time' }), m = r.events.find((e) => e.kind === 'measurement'); expect(m && m.kind === 'measurement' && Math.abs(m.measurement.displayedValue - 10) < 0.3 || waveDivs(s) > 10).toBeTruthy(); s = stepScope(s, { type: 'time-div', i: 0 }).state; expect(stepScope(s, { type: 'read-time' }).events[0].kind).toBe('refused'); s = stepScope(s, { type: 'volt-div', i: 0 }).state; expect(stepScope(s, { type: 'read-height' }).events[0].kind).toBe('refused'); });
});
