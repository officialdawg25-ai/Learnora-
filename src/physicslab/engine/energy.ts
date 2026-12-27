// PhysicsLab engine: conversion of gravitational potential energy to kinetic energy (PL-08).
// Model id: ramp-trolley.v1
//
// A trolley is released from a line marked 1.00 m up a ramp; a light gate at the foot times a 5.0 cm
// card (0.1 ms). The learner props the ramp on blocks, measures the vertical height h of the release
// line above the gate with a metre rule (1 mm), releases the trolley from rest and reads the gate time.
// Per kilogram: ½v² = η·g·h − (friction work per kilogram), a straight line whose gradient is the
// fraction of each extra joule of potential energy that becomes kinetic energy, with a small negative
// intercept for the energy that friction always takes.
//
// Physics:
//  - The wheels' rotation stores a little energy: ½v²(1 + k), k drawn once (0.02–0.05).
//  - Rolling friction μ (0.006–0.012) over the 1.00 m: friction work per kg = μ·g·cosθ·1.00.
//  - "Push off" adds 0.25–0.35 m/s at the release line.
//  - Height read along the ramp (a common error) gives the slope length 1.00 m to the gate, not h.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const ENERGY_ENGINE_VERSION = 'physicslab-energy/0.1.0';
export const G = 9.81;
export const RAMP_M = 1.0;
export const CARD_M = 0.05;
export const ENERGY_ROWS = 10;
export const BLOCK_CM = 5;

export type EAction = { type: 'prop'; blocks: number } | { type: 'measure-height'; how: 'vertical' | 'along' } | { type: 'release'; push: boolean } | RecordAction;

export interface EState extends LBase<EAction> {
  experimentId: 'PL-08';
  k: number; mu: number; blocks: number; blockCm: number[];
}

export function createEnergyLab(seed: number): EState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-08', engineVersion: ENERGY_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    k: uniform(rng, 0.02, 0.05), mu: uniform(rng, 0.006, 0.012), blocks: 0, blockCm: Array.from({ length: 8 }, () => BLOCK_CM * uniform(rng, 0.98, 1.02)) };
}

/** Vertical height of the release line above the gate (m). */
export const heightM = (s: EState) => Math.min(0.95, s.blockCm.slice(0, s.blocks).reduce((a, b) => a + b, 0) / 100);
/** Speed at the gate when released (m/s), 0 if the trolley does not roll. */
export function gateSpeed(s: EState, v0: number) {
  const h = heightM(s); const cos = Math.sqrt(1 - (h / RAMP_M) ** 2);
  const e = G * h - s.mu * G * cos * RAMP_M + 0.5 * v0 * v0 * (1 + s.k);
  return e > 0 ? Math.sqrt((2 * e) / (1 + s.k)) : 0;
}
const KEYS = new Set(Array.from({ length: ENERGY_ROWS }, (_, i) => [`h-${i + 1}`, `t-${i + 1}`]).flat());

export function stepEnergy(prev: EState, action: EAction): { state: EState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'prop': {
        if (!(Number.isInteger(action.blocks) && action.blocks >= 1 && action.blocks <= 8)) { refuse('Use 1 to 8 blocks under the ramp.'); break; }
        s.blocks = action.blocks; events.push({ kind: 'observation', text: `You prop the top of the ramp on ${action.blocks} block${action.blocks > 1 ? 's' : ''}.` }); break;
      }
      case 'measure-height': {
        if (s.blocks === 0) { refuse('Prop the ramp up first.'); break; }
        const vertical = action.how === 'vertical'; const t = vertical ? heightM(s) * 100 : RAMP_M * 100;
        measure({ instrument: 'metre rule', quantity: 'height', unit: 'cm', trueValue: heightM(s) * 100, displayedValue: fix(roundStep(t + 0.07 * normal(s.rng), 0.1), 1), effects: ['Resolution 1 mm', vertical ? 'Held vertically from the release line down to the gate level' : 'Laid along the ramp: this is the slope length, not the height'], tags: { vertical, blocks: s.blocks } });
        break;
      }
      case 'release': {
        if (s.blocks === 0) { refuse('Prop the ramp up first.'); break; }
        const v0 = action.push ? uniform(s.rng, 0.25, 0.35) : 0; const v = gateSpeed(s, v0);
        if (v <= 0) { events.push({ kind: 'observation', text: 'The trolley does not roll: the slope is too gentle.' }); break; }
        const t = (CARD_M / v) * 1000;
        measure({ instrument: 'timer', quantity: 'gate time', unit: 'ms', trueValue: t, displayedValue: fix(roundStep(t * (1 + 0.002 * normal(s.rng)), 0.1), 1), effects: ['5.0 cm card', 'Resolution 0.1 ms'], tags: { fromRest: !action.push, blocks: s.blocks } });
        events.push({ kind: 'observation', text: action.push ? 'You push the trolley off from the line; it rolls down through the gate.' : 'You let go of the trolley at the line; it rolls down through the gate.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
