// PhysicsLab engine: Newton's first law (PL-14). Model id: coasting-glider.v1
//
// A glider is pushed and let go on an air track; nothing pushes it afterwards. Two gates 0.60 m apart show its
// speed. The blower has settings 0 (off) to 5: the more air, the less the glider rubs.
//  - After the push the only horizontal force is friction, f = μ·m·g, so v₂² = v₁² − 2μg·d.
//  - μ falls from 0.22 with no air to about 0.0002 at full air (each ±10 %, fixed for the attempt).
//  - Five pushes, about 0.25 to 0.85 m/s (±4 %). Gate speeds are shown to 0.001 m/s with 0.15 % scatter.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';
import { G_LOCAL } from './pendulum';

export const FIRST_ENGINE_VERSION = 'physicslab-firstlaw/0.1.0';
export const GATE_GAP_M = 0.6; export const FIRST_ROWS = 12; export const FULL_AIR = 5; export const RUN_IN_M = 0.15;
const MU = [0.22, 0.03, 0.01, 0.003, 0.0009, 0.0002];
export type FirstAction = { type: 'air'; setting: number } | { type: 'push'; strength: number } | RecordAction;
export interface FirstState extends LBase<FirstAction> { experimentId: 'PL-14'; kg: number; mu: number[]; air: number; run: { id: number; v0: number; mu: number } | null }
export function createFirstLab(seed: number): FirstState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-14', engineVersion: FIRST_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], kg: uniform(rng, 0.29, 0.31), mu: MU.map((m) => m * uniform(rng, 0.9, 1.1)), air: 0, run: null };
}
/** The coast: speed and position (from the hand) at time t. */
export function coast(run: { v0: number; mu: number }, t: number) { const a = run.mu * G_LOCAL, ts = a > 0 ? run.v0 / a : Infinity, q = Math.min(t, ts); return { x: run.v0 * q - 0.5 * a * q * q, v: t < ts ? run.v0 - a * q : 0, a: t < ts ? -a : 0, stops: ts }; }
const speedAt = (run: { v0: number; mu: number }, x: number) => { const q = run.v0 ** 2 - 2 * run.mu * G_LOCAL * x; return q > 0 ? Math.sqrt(q) : null; };
const KEYS = new Set(Array.from({ length: FIRST_ROWS }, (_, i) => ['s', 'u', 'w'].map((k) => `${k}-${i + 1}`)).flat());
export function stepFirst(prev: FirstState, action: FirstAction): { state: FirstState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'air': if (!(action.setting >= 0 && action.setting <= FULL_AIR)) { refuse(`Set the blower from 0 to ${FULL_AIR}.`); break; } s.air = Math.round(action.setting); say(s.air === 0 ? 'The blower is off: the glider sits on the track.' : `Blower setting ${s.air}: ${s.air === FULL_AIR ? 'the glider floats freely.' : 'the glider half floats and still rubs a little.'}`); break;
      case 'push': {
        if (!(action.strength >= 1 && action.strength <= 5)) { refuse('Choose a push from 1 to 5.'); break; }
        const v0 = (0.1 + 0.15 * Math.round(action.strength)) * (1 + 0.04 * normal(s.rng)), run = { id: s.seq, v0, mu: s.mu[s.air] }; s.run = run;
        const v1 = speedAt(run, RUN_IN_M), v2 = speedAt(run, RUN_IN_M + GATE_GAP_M), tags = { air: s.air, full: s.air === FULL_AIR };
        const m = (quantity: string, v: number, n: number) => measure({ instrument: 'light gate', quantity, unit: 'm/s', trueValue: v, displayedValue: fix(roundStep(v * (1 + 0.0015 * normal(s.rng)), 0.001), 3), effects: [`Gate ${n}`, 'Resolution 0.001 m/s'], tags });
        if (v1 !== null) m('speed at gate 1', v1, 1); if (v2 !== null) m('speed at gate 2', v2, 2);
        say(v1 === null ? 'You push and let go. The glider scrapes to a stop before the first gate.' : v2 === null ? 'You push and let go. The glider slows and stops between the gates.' : 'You push and let go. Nothing pushes the glider now, and it passes both gates.'); break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
