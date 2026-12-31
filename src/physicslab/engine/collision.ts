// PhysicsLab engine: collisions between two moving gliders (PL-16). Model id: air-track-two.v1
//
// Both gliders can be set moving on the air track. Gates on each side show each glider's velocity before and
// after they meet (right is positive). The pads that meet decide how bouncy the collision is:
//  - spring bumpers, e = 0.97 (±0.01): very nearly elastic; rubber, e = 0.55 (±0.03): partly elastic;
//    Velcro, e = 0: they stay together.
//  - Momentum: mA·uA + mB·uB = mA·vA + mB·vB, with vB − vA = e·(uA − uB).
//  - The air film takes 0.4 % (±0.2 %) of the speed before the second gate.
//  - Gliders 200 g (±5 g) and 50 g add-on masses (±0.5 %). Launch steps of about 0.12 m/s (±3 %).
// The learner may write a prediction first; it is kept with the run and compared, never marked wrong.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const COLLISION_ENGINE_VERSION = 'physicslab-collision/0.1.0';
export const COLLISION_ROWS = 10; export const C_ADDON_G = 50; export const C_MAX = 4; const STEP_V = 0.12;
export type Pads = 'spring' | 'rubber' | 'velcro';
export const PADS: Record<Pads, string> = { spring: 'spring bumpers', rubber: 'rubber pads', velcro: 'Velcro pads' };
export type CAction = { type: 'pads'; pads: Pads } | { type: 'add'; on: 'A' | 'B' } | { type: 'remove'; on: 'A' | 'B' } | { type: 'weigh'; on: 'A' | 'B' } | { type: 'speed-b'; step: number }
  | { type: 'predict'; vA: number; vB: number } | { type: 'launch'; step: number } | RecordAction;
export interface CRun { id: number; mA: number; mB: number; uA: number; uB: number; vA: number; vB: number; pads: Pads; predicted: { vA: number; vB: number } | null }
export interface CState extends LBase<CAction> { experimentId: 'PL-16'; kg: { A: number; B: number }; addKg: number[]; adds: { A: number; B: number }; pads: Pads; stepB: number; predicted: { vA: number; vB: number } | null; run: CRun | null }
export function createCollisionLab(seed: number): CState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-16', engineVersion: COLLISION_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], kg: { A: uniform(rng, 0.195, 0.205), B: uniform(rng, 0.195, 0.205) }, addKg: Array.from({ length: 2 * C_MAX }, () => (C_ADDON_G / 1000) * uniform(rng, 0.995, 1.005)), adds: { A: 0, B: 0 }, pads: 'spring', stepB: 0, predicted: null, run: null };
}
export function glider(s: CState, k: 'A' | 'B') { let m = s.kg[k]; for (let i = 0; i < s.adds[k]; i++) m += s.addKg[(k === 'A' ? 0 : C_MAX) + i]; return m; }
/** Velocities just after a collision with coefficient of restitution e. */
export function collide(mA: number, mB: number, uA: number, uB: number, e: number) { const P = mA * uA + mB * uB, M = mA + mB; return { vA: (P - mB * e * (uA - uB)) / M, vB: (P + mA * e * (uA - uB)) / M }; }
const KEYS = new Set(Array.from({ length: COLLISION_ROWS }, (_, i) => ['mA', 'mB', 'uA', 'uB', 'vA', 'vB'].map((k) => `${k}-${i + 1}`)).flat());
export function stepCollision(prev: CState, action: CAction): { state: CState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'pads': if (s.pads === action.pads) { refuse(`The gliders already have ${PADS[s.pads]}.`); break; } s.pads = action.pads; say(`You fit ${PADS[action.pads]} to both gliders.`); break;
      case 'add': if (s.adds[action.on] >= C_MAX) { refuse(`Glider ${action.on} already carries four masses.`); break; } s.adds[action.on]++; say(`You fit a 50 g mass to glider ${action.on} (${s.adds[action.on]} on it).`); break;
      case 'remove': if (!s.adds[action.on]) { refuse(`Glider ${action.on} has no added mass.`); break; } s.adds[action.on]--; say(`You take a 50 g mass off glider ${action.on}.`); break;
      case 'weigh': { const m = glider(s, action.on) * 1000; measure({ instrument: 'balance', quantity: `mass of glider ${action.on}`, unit: 'g', trueValue: m, displayedValue: fix(roundStep(m, 0.1), 1), effects: ['Resolution 0.1 g'], tags: { on: action.on, adds: s.adds[action.on] } }); break; }
      case 'speed-b': if (!(action.step >= -5 && action.step <= 3)) { refuse('Choose from −5 (fast, towards A) to 3 (slowly away from A).'); break; } s.stepB = Math.round(action.step); say(s.stepB === 0 ? 'Glider B will start at rest.' : `Glider B will be set moving to the ${s.stepB < 0 ? 'left, towards A' : 'right, away from A'}.`); break;
      case 'predict': if (!(Math.abs(action.vA) <= 3 && Math.abs(action.vB) <= 3)) { refuse('Predict velocities between −3 and 3 m/s.'); break; } s.predicted = { vA: action.vA, vB: action.vB }; say(`Prediction noted: A at ${action.vA} m/s and B at ${action.vB} m/s afterwards.`); break;
      case 'launch': {
        const n = Math.round(action.step); if (!(n >= 1 && n <= 5)) { refuse('Choose a launch strength from 1 to 5.'); break; }
        if (s.stepB > 0 && n <= s.stepB) { refuse('B would move away as fast as A follows, so they would never meet. Launch A faster, or slow B down.'); break; }
        const mA = glider(s, 'A'), mB = glider(s, 'B'), uA = STEP_V * n * (1 + 0.03 * normal(s.rng)), uB = s.stepB ? STEP_V * s.stepB * (1 + 0.03 * normal(s.rng)) : 0;
        if (uA <= uB) { refuse('They would never meet. Launch A faster.'); break; }
        const e = s.pads === 'velcro' ? 0 : s.pads === 'spring' ? Math.min(0.995, 0.97 + 0.01 * normal(s.rng)) : 0.55 + 0.03 * normal(s.rng), after = collide(mA, mB, uA, uB, e), drag = 1 - Math.max(0, 0.004 + 0.002 * normal(s.rng));
        const run: CRun = { id: s.seq, mA, mB, uA, uB, vA: after.vA * drag, vB: after.vB * drag, pads: s.pads, predicted: s.predicted }; s.run = run; s.predicted = null;
        const tags = { pads: s.pads, moving: s.stepB !== 0, predicted: run.predicted !== null, addA: s.adds.A, addB: s.adds.B };
        for (const [q, v] of [['velocity of A before', uA], ['velocity of B before', uB], ['velocity of A after', run.vA], ['velocity of B after', run.vB]] as const) measure({ instrument: 'light gate', quantity: q, unit: 'm/s', trueValue: v, displayedValue: fix(roundStep(v * (1 + 0.002 * normal(s.rng)), 0.001), 3), effects: ['Right is positive', 'Resolution 0.001 m/s'], tags });
        say(s.pads === 'velcro' ? 'The gliders meet, stick and move off together.' : 'The gliders meet and spring apart.');
        if (run.predicted) say(`You predicted A ${run.predicted.vA} m/s and B ${run.predicted.vB} m/s. The gates show A ${fix(run.vA, 2)} m/s and B ${fix(run.vB, 2)} m/s.`);
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
