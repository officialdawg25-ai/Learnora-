// PhysicsLab engine: work and power of an electric motor (PL-09). Model id: motor-winch.v1
//
// A small electric motor winds a thread on its axle and lifts a load past two marks 80.0 cm apart. The
// learner times the load between the marks with a hand stopwatch, for different loads. The work done on
// the load between the marks is W = mgh; at constant output power P, W = P·t, so a graph of W against t
// is a line through the origin with gradient P.
//
// Physics (stated model): the motor's useful output power is constant over these loads, drawn once
// (0.9–1.5 W), with ±1.5 % variation from run to run. It takes about 0.4 s and a few centimetres to
// reach steady speed, so the load is already moving steadily when it passes the lower mark. Timing from
// switch-on includes that start-up. Hand stopwatch: 0.01 s display, reaction time σ ≈ 0.07 s per
// timing.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const POWER_ENGINE_VERSION = 'physicslab-power/0.1.0';
export const G = 9.81;
export const MARKS_M = 0.8;
export const HANGER_G = 100;
export const PIECE_G = 100;
export const MAX_PIECES = 7;
export const POWER_ROWS = 10;

export type WAction = { type: 'add' } | { type: 'remove' } | { type: 'time'; from: 'marks' | 'switch-on' } | RecordAction;

export interface WState extends LBase<WAction> { experimentId: 'PL-09'; P: number; pieces: number; pieceKg: number[]; hangerKg: number }

export function createPowerLab(seed: number): WState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-09', engineVersion: POWER_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    P: uniform(rng, 0.9, 1.5), pieces: 1, pieceKg: Array.from({ length: MAX_PIECES }, () => (PIECE_G / 1000) * uniform(rng, 0.99, 1.01)), hangerKg: (HANGER_G / 1000) * uniform(rng, 0.99, 1.01) };
}

export const loadLabelG = (s: WState) => HANGER_G + PIECE_G * s.pieces;
export const loadKg = (s: WState) => s.hangerKg + s.pieceKg.slice(0, s.pieces).reduce((a, m) => a + m, 0);
const KEYS = new Set(Array.from({ length: POWER_ROWS }, (_, i) => [`m-${i + 1}`, `t-${i + 1}`]).flat());

export function stepPower(prev: WState, action: WAction): { state: WState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'add': if (s.pieces >= MAX_PIECES) { refuse('There are no more 100 g masses.'); break; } s.pieces++; events.push({ kind: 'observation', text: `The load is now ${loadLabelG(s)} g (hanger included).` }); break;
      case 'remove': if (s.pieces === 0) { refuse('Only the hanger is left.'); break; } s.pieces--; events.push({ kind: 'observation', text: `The load is now ${loadLabelG(s)} g (hanger included).` }); break;
      case 'time': {
        const P = s.P * (1 + 0.015 * normal(s.rng));
        const steady = (loadKg(s) * G * MARKS_M) / P;
        const t = action.from === 'marks' ? steady : steady + uniform(s.rng, 0.35, 0.5) + (loadKg(s) * G * 0.05) / P;
        measure({ instrument: 'stopwatch', quantity: 'time', unit: 's', trueValue: t, displayedValue: fix(roundStep(t + 0.07 * normal(s.rng), 0.01), 2), effects: ['Display 0.01 s', 'Human reaction time at start and stop (about ±0.07 s)', action.from === 'marks' ? 'Timed between the two marks' : 'Timed from switch-on, including the start-up'], tags: { fromMarks: action.from === 'marks', loadG: loadLabelG(s) } });
        events.push({ kind: 'observation', text: action.from === 'marks' ? 'You switch the motor on and time the load from the lower mark to the upper mark, then switch off.' : 'You start the stopwatch as you switch the motor on and stop it as the load passes the upper mark.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
