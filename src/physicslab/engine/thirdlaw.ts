// PhysicsLab engine: Newton's third law (PL-15). Model id: force-pair.v1
//
// Two trolleys face each other, each with its own force sensor. A squeezed spring between them pushes them
// apart, or a stretched elastic band pulls them together. Each sensor shows the greatest force on its own
// trolley; forces to the right are positive.
//  - The spring (τ = 0.06 s) or band (τ = 0.15 s) acts with F(t) = F₀·sin(πt/τ) on both trolleys at once:
//    equal sizes, opposite directions, at every moment. F₀ is about 1.5 N per step (±4 %).
//  - Accelerations differ: a = F/m for each trolley's own mass. Trolleys 0.50 kg (±2 %), blocks 0.25 kg.
//  - Sensors: ±0.5 % calibration each, fixed for the attempt, and 0.01 N on the display.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const THIRD_ENGINE_VERSION = 'physicslab-thirdlaw/0.1.0';
export const THIRD_ROWS = 12; export const PULSE_S: Record<'spring' | 'band', number> = { spring: 0.06, band: 0.15 }; export const MAX_BLOCKS = 4; export const BLOCK_KG = 0.25;
export type Join = 'spring' | 'band';
export type TAction = { type: 'join'; join: Join } | { type: 'add'; on: 'A' | 'B' } | { type: 'remove'; on: 'A' | 'B' } | { type: 'release'; strength: number } | RecordAction;
export interface TState extends LBase<TAction> { experimentId: 'PL-15'; kg: { A: number; B: number }; cal: { A: number; B: number }; blocks: { A: number; B: number }; join: Join; run: { id: number; F0: number; join: Join; mA: number; mB: number } | null }
export function createThirdLab(seed: number): TState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-15', engineVersion: THIRD_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], kg: { A: uniform(rng, 0.49, 0.51), B: uniform(rng, 0.49, 0.51) }, cal: { A: uniform(rng, 0.995, 1.005), B: uniform(rng, 0.995, 1.005) }, blocks: { A: 0, B: 0 }, join: 'spring', run: null };
}
export const massOf = (s: TState, k: 'A' | 'B') => s.kg[k] + BLOCK_KG * s.blocks[k];
/** Force on B (right positive), and each trolley's velocity and displacement, t seconds after release. */
export function pairAt(run: NonNullable<TState['run']>, t: number) {
  const tau = PULSE_S[run.join], sign = run.join === 'spring' ? 1 : -1, q = Math.min(t, tau), w = Math.PI / tau, F = t < tau ? sign * run.F0 * Math.sin(w * q) : 0;
  const J = (sign * run.F0 * (1 - Math.cos(w * q))) / w, S = (sign * run.F0 * (q - Math.sin(w * q) / w)) / w + J * Math.max(0, t - tau);
  return { FB: F, FA: -F, vB: J / run.mB, vA: -J / run.mA, xB: S / run.mB, xA: -S / run.mA };
}
const KEYS = new Set(Array.from({ length: THIRD_ROWS }, (_, i) => [`a-${i + 1}`, `b-${i + 1}`]).flat());
export function stepThird(prev: TState, action: TAction): { state: TState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'join': if (s.join === action.join) { refuse(`The ${s.join === 'spring' ? 'spring' : 'elastic band'} is already between them.`); break; } s.join = action.join; say(action.join === 'spring' ? 'You put the spring between the trolleys: it will push them apart.' : 'You join the trolleys with the elastic band: it will pull them together.'); break;
      case 'add': if (s.blocks[action.on] >= MAX_BLOCKS) { refuse(`Trolley ${action.on} already carries ${MAX_BLOCKS} blocks.`); break; } s.blocks[action.on]++; say(`You put a 250 g block on trolley ${action.on}.`); break;
      case 'remove': if (!s.blocks[action.on]) { refuse(`There is no block on trolley ${action.on}.`); break; } s.blocks[action.on]--; say(`You take a 250 g block off trolley ${action.on}.`); break;
      case 'release': {
        if (!(action.strength >= 1 && action.strength <= 5)) { refuse('Choose a strength from 1 to 5.'); break; }
        const F0 = 1.5 * Math.round(action.strength) * (1 + 0.04 * normal(s.rng)), run = { id: s.seq, F0, join: s.join, mA: massOf(s, 'A'), mB: massOf(s, 'B') }; s.run = run;
        const F = s.join === 'spring' ? F0 : -F0, tags = { join: s.join, unequal: s.blocks.A !== s.blocks.B, strength: Math.round(action.strength) };
        for (const [k, v] of [['A', -F], ['B', F]] as const) measure({ instrument: 'force sensor', quantity: `force on ${k}`, unit: 'N', trueValue: v, displayedValue: fix(roundStep(v * s.cal[k] + 0.005 * normal(s.rng), 0.01), 2), effects: ['Greatest force', 'Right is positive', 'Resolution 0.01 N'], tags });
        say(s.join === 'spring' ? 'You let go: the spring pushes the trolleys apart.' : 'You let go: the band pulls the trolleys together.'); break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
