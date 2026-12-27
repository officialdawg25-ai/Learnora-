// PhysicsLab engine: coefficient of kinetic friction (PL-06). Model id: block-on-board.v1
//
// A wooden block on a horizontal board is pulled with a newton meter (0–5 N, 0.1 N divisions, read to
// the nearest 0.05 N). The learner weighs the block on an electronic balance (0.1 g), adds 100 g masses
// on top, and reads the pull while the block slides at a steady speed. The friction force F is then
// equal to the pull, and F = μk·N with N = Mg, so F against N is a line through the origin, gradient μk.
//
// Physics:
//  - Block mass unknown (180–220 g); 100 g masses within ±1 %; μk drawn once (0.25–0.40); the static
//    coefficient is 1.15–1.35 × μk, so the pull needed to start the block moving is larger.
//  - While sliding, stick–slip makes the needle wander: each steady-pull reading has ±3 % (σ) scatter.
//  - A reading taken as the block starts to move gives the static peak, not the kinetic friction.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const FRICTION_ENGINE_VERSION = 'physicslab-friction/0.1.0';
export const G = 9.81;
export const MASS_G = 100;
export const MAX_MASSES = 7;
export const METER_MAX_N = 5;
export const FRICTION_ROWS = 10;

export type FAction = { type: 'weigh' } | { type: 'add-mass' } | { type: 'remove-mass' } | { type: 'pull-steady' } | { type: 'pull-start' } | RecordAction;

export interface FState extends LBase<FAction> {
  experimentId: 'PL-06';
  blockKg: number; massKg: number[]; onTop: number; muK: number; muS: number;
}

export function createFrictionLab(seed: number): FState {
  const rng = seedRng(seed); const muK = uniform(rng, 0.25, 0.4);
  return { experimentId: 'PL-06', engineVersion: FRICTION_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    blockKg: uniform(rng, 0.18, 0.22), massKg: Array.from({ length: MAX_MASSES }, () => (MASS_G / 1000) * uniform(rng, 0.99, 1.01)), onTop: 0, muK, muS: muK * uniform(rng, 1.15, 1.35) };
}

export const totalKg = (s: FState) => s.blockKg + s.massKg.slice(0, s.onTop).reduce((a, m) => a + m, 0);
const KEYS = new Set(Array.from({ length: FRICTION_ROWS }, (_, i) => [`M-${i + 1}`, `F-${i + 1}`]).flat());

export function stepFriction(prev: FState, action: FAction): { state: FState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    const pull = (mu: number, kind: 'kinetic' | 'static') => {
      const F = mu * totalKg(s) * G * (kind === 'kinetic' ? 1 + 0.03 * normal(s.rng) : 1 + 0.01 * normal(s.rng));
      if (F > METER_MAX_N) { refuse('The newton meter only reads up to 5 N: take a mass off.'); return; }
      measure({ instrument: 'newton meter', quantity: 'pull', unit: 'N', trueValue: mu * totalKg(s) * G, displayedValue: fix(roundStep(F, 0.05), 2), effects: ['0.1 N divisions, read to 0.05 N', kind === 'kinetic' ? 'Needle wanders as the block slides (stick–slip)' : 'Peak reading as the block starts to move'], tags: { kind, onTop: s.onTop } });
    };
    switch (action.type) {
      case 'weigh': {
        if (s.onTop > 0) { refuse('Take the masses off first to weigh the block alone.'); break; }
        measure({ instrument: 'balance', quantity: 'block mass', unit: 'g', trueValue: s.blockKg * 1000, displayedValue: fix(roundStep(s.blockKg * 1000, 0.1), 1), effects: ['Resolution 0.1 g'] }); break;
      }
      case 'add-mass': if (s.onTop >= MAX_MASSES) { refuse('There are no more 100 g masses.'); break; } s.onTop++; events.push({ kind: 'observation', text: `You put a 100 g mass on the block (${s.onTop} on it now).` }); break;
      case 'remove-mass': if (s.onTop === 0) { refuse('There is no mass on the block.'); break; } s.onTop--; events.push({ kind: 'observation', text: `You lift a 100 g mass off the block (${s.onTop} on it now).` }); break;
      case 'pull-steady': pull(s.muK, 'kinetic'); events.push({ kind: 'observation', text: 'You pull the block along at a slow, steady speed and read the newton meter.' }); break;
      case 'pull-start': pull(s.muS, 'static'); events.push({ kind: 'observation', text: 'You pull harder and harder; you read the meter at the moment the block starts to move.' }); break;
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
