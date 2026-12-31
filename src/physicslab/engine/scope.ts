// PhysicsLab engine: the oscilloscope (PL-20). Model id: scope-trace.v1
//
// A signal generator drives an oscilloscope. The learner sets the shape, frequency and peak voltage, then the
// time base and the vertical scale, and reads the trace in divisions.
//  - The generator's display is within ±1 % of its true frequency (fixed); its peak voltage within ±2 %.
//  - The screen is 10 divisions wide and 8 high. The trace is triggered as it rises through zero.
//  - A length on the screen is read to 0.1 division. The reading is taken over as many whole waves as fit.
//  - Root-mean-square voltage of a sine wave: V_rms = V_peak ÷ √2.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const SCOPE_ENGINE_VERSION = 'physicslab-scope/0.1.0';
export const TIME_DIV = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20]; /** ms per division */
export const VOLT_DIV = [0.1, 0.2, 0.5, 1, 2, 5]; export const SCOPE_ROWS = 10; export const HZ = { min: 20, max: 5000 };
export type Shape = 'sine' | 'square' | 'triangle';
export type SAction = { type: 'shape'; shape: Shape } | { type: 'frequency'; hz: number } | { type: 'peak'; volts: number } | { type: 'time-div'; i: number } | { type: 'volt-div'; i: number } | { type: 'read-time' } | { type: 'read-height' } | RecordAction;
export interface SState extends LBase<SAction> { experimentId: 'PL-20'; fGain: number; vGain: number; shape: Shape; hz: number; peak: number; t: number; v: number }
export function createScopeLab(seed: number): SState { const rng = seedRng(seed); return { experimentId: 'PL-20', engineVersion: SCOPE_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], fGain: uniform(rng, 0.99, 1.01), vGain: uniform(rng, 0.98, 1.02), shape: 'sine', hz: 200, peak: 2, t: 7, v: 3 }; }
export const trueHz = (s: SState) => s.hz * s.fGain; export const truePeak = (s: SState) => s.peak * s.vGain;
/** The voltage at time t (s) after the trigger. */
export function volts(s: SState, t: number) { const p = (((t * trueHz(s)) % 1) + 1) % 1, A = truePeak(s); return s.shape === 'sine' ? A * Math.sin(2 * Math.PI * p) : s.shape === 'square' ? (p < 0.5 ? A : -A) : A * (p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4); }
/** Divisions taken by one wave across, and by the whole wave from trough to crest. */
export const waveDivs = (s: SState) => 1000 / trueHz(s) / TIME_DIV[s.t]; export const heightDivs = (s: SState) => (2 * truePeak(s)) / VOLT_DIV[s.v];
const KEYS = new Set(Array.from({ length: SCOPE_ROWS }, (_, i) => ['f', 'd', 'b', 'n'].map((k) => `${k}-${i + 1}`)).flat());
export function stepScope(prev: SState, action: SAction): { state: SState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text }), pick = (i: number, n: number) => Number.isInteger(i) && i >= 0 && i < n;
    switch (action.type) {
      case 'shape': s.shape = action.shape; say(`The generator gives a ${action.shape} wave.`); break;
      case 'frequency': if (!(action.hz >= HZ.min && action.hz <= HZ.max)) { refuse(`Set the generator from ${HZ.min} to ${HZ.max} Hz.`); break; } s.hz = Math.round(action.hz); say(`Generator: ${s.hz} Hz.`); break;
      case 'peak': if (!(action.volts >= 0.2 && action.volts <= 10)) { refuse('Set the peak voltage from 0.2 to 10 V.'); break; } s.peak = action.volts; say(`Generator: ${s.peak} V peak.`); break;
      case 'time-div': if (!pick(action.i, TIME_DIV.length)) { refuse('The time base has no such setting.'); break; } s.t = action.i; say(`Time base: ${TIME_DIV[s.t]} ms for each division.`); break;
      case 'volt-div': if (!pick(action.i, VOLT_DIV.length)) { refuse('The vertical scale has no such setting.'); break; } s.v = action.i; say(`Vertical scale: ${VOLT_DIV[s.v]} V for each division.`); break;
      case 'read-time': { const d = waveDivs(s); if (d > 10) { refuse('One whole wave does not fit on the screen. Choose more milliseconds for each division.'); break; } if (d < 0.4) { refuse('The waves are too close together to count. Choose fewer milliseconds for each division.'); break; } const n = Math.min(10, Math.floor(10 / d)), shown = fix(roundStep(n * d + 0.03 * normal(s.rng), 0.1), 1);
        measure({ instrument: 'oscilloscope', quantity: 'width of whole waves', unit: 'div', trueValue: n * d, displayedValue: shown, effects: ['Read to 0.1 division'], tags: { n, hz: s.hz, msDiv: TIME_DIV[s.t] } }); break; }
      case 'read-height': { const h = heightDivs(s); if (h > 8) { refuse('The trace runs off the top and bottom of the screen. Choose more volts for each division.'); break; } measure({ instrument: 'oscilloscope', quantity: 'height of the wave', unit: 'div', trueValue: h, displayedValue: fix(roundStep(h + 0.03 * normal(s.rng), 0.1), 1), effects: ['Trough to crest, read to 0.1 division'], tags: { vDiv: VOLT_DIV[s.v], peak: s.peak, shape: s.shape } }); break; }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
