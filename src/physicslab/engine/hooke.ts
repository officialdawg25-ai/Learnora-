// PhysicsLab engine: Hooke's law (PL-02). Model id: spring.v1
//
// A steel extension spring hangs from a clamp; a pointer at its lower end moves against a vertical
// metre rule. The learner hangs a mass hanger and adds slotted masses, waits for the hanger to settle,
// reads the pointer, and finds the spring constant from a graph of force against extension.
//
// Physics:
//  - Within the elastic limit the spring obeys Hooke's law, F = k·x. Each spring in the batch has its
//    own k, drawn once per attempt between 22 and 28 N/m (so the answer comes from the learner's data).
//  - Beyond the elastic limit (4.0 N here) this simplified model uses linear hardening: the spring takes a
//    permanent set p, growing while F > F_E + H·p with H = 0.5·k, and it unloads elastically with the
//    same k. Total extension x = F/k + p. Real springs vary; the point taught is that a spring loaded past
//    its elastic limit no longer returns to its original length and stops obeying F = k·x.
//  - Weight F = m·g with g = 9.81 m/s² (this laboratory's stated value, as in PL-01).
//  - The hanger and each slotted mass are labelled 50 g; their true masses are within ±1 % of the label
//    (fixed per piece for the attempt), as for school slotted masses.
//  - The spring's own mass is ignored (the pointer reading at no load is the zero of extension).
// Measurement:
//  - Metre rule read at the pointer: 1 mm resolution; by eye, σ = 0.5 mm once the hanger has settled.
//    Read while the hanger is still bouncing: σ = 4 mm, and the learner is told it was moving.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { G_LOCAL } from './pendulum';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const HOOKE_ENGINE_VERSION = 'physicslab-hooke/0.1.0';
export const PIECE_LABEL_G = 50;
export const MAX_SLOTS = 9; // hanger + 9 slotted masses = 500 g
export const ELASTIC_LIMIT_N = 4.0;
export const HARDENING = 0.5;
export const K_RANGE = { min: 22, max: 28 } as const;
export const HOOKE_ROWS = 10;

export type HAction =
  | { type: 'hang' } | { type: 'unhook' }
  | { type: 'add-mass' } | { type: 'remove-mass' }
  | { type: 'wait' } | { type: 'read' }
  | RecordAction;

export interface HState extends LBase<HAction> {
  experimentId: 'PL-02';
  /** True spring constant (N/m). */ k: number;
  /** True pointer position on the rule with no load (m). */ zeroM: number;
  /** True masses (kg): [hanger, slot 1 … slot 9]. */ pieces: number[];
  hanger: boolean; slots: number; settled: boolean;
  /** Permanent set (m), 0 while the spring has stayed elastic. */ setM: number;
}

export function createHookeLab(seed: number): HState {
  const rng = seedRng(seed);
  const k = uniform(rng, K_RANGE.min, K_RANGE.max);
  const zeroM = uniform(rng, 0.15, 0.17);
  const pieces = Array.from({ length: MAX_SLOTS + 1 }, () => (PIECE_LABEL_G / 1000) * (1 + uniform(rng, -0.01, 0.01)));
  return { experimentId: 'PL-02', engineVersion: HOOKE_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    k, zeroM, pieces, hanger: false, slots: 0, settled: true, setM: 0 };
}

/** Labelled load on the spring (g), as the learner reads it from the masses. */
export const labelLoadG = (s: HState) => (s.hanger ? PIECE_LABEL_G * (1 + s.slots) : 0);
/** True weight on the spring (N). */
export const trueForce = (s: HState) => (s.hanger ? s.pieces.slice(0, 1 + s.slots).reduce((a, m) => a + m, 0) * G_LOCAL : 0);
/** True pointer position on the rule (m), from the model. */
export const pointerM = (s: HState) => s.zeroM + trueForce(s) / s.k + s.setM;

/** Apply the current load to the spring: grow the permanent set if the load passes the hardening limit. */
function load(s: HState, events: LEvent[]) {
  const F = trueForce(s); const H = HARDENING * s.k;
  if (F > ELASTIC_LIMIT_N + H * s.setM) {
    const first = s.setM === 0;
    s.setM = (F - ELASTIC_LIMIT_N) / H;
    if (first) events.push({ kind: 'notice', text: 'The coils have opened up: the spring has been stretched past its elastic limit. It will not return to its original length, and it no longer obeys F = kx.' });
  }
  s.settled = false;
}

const KEYS = new Set(Array.from({ length: HOOKE_ROWS }, (_, i) => [`m-${i + 1}`, `r-${i + 1}`]).flat());

export function stepHooke(prev: HState, action: HAction): { state: HState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'hang': if (s.hanger) { refuse('The mass hanger is already on the spring.'); break; }
        s.hanger = true; load(s, events); events.push({ kind: 'observation', text: 'You hook the 50 g mass hanger onto the spring. It bounces up and down.' }); break;
      case 'unhook': if (!s.hanger) { refuse('There is no hanger on the spring.'); break; }
        if (s.slots > 0) { refuse('Take the slotted masses off the hanger first.'); break; }
        s.hanger = false; s.settled = false; events.push({ kind: 'observation', text: 'You lift the hanger off. The spring springs back.' }); break;
      case 'add-mass': if (!s.hanger) { refuse('Hang the mass hanger on the spring first.'); break; }
        if (s.slots >= MAX_SLOTS) { refuse(`There are no more slotted masses: the hanger holds ${labelLoadG(s)} g.`); break; }
        s.slots += 1; load(s, events); events.push({ kind: 'observation', text: `You add a 50 g slotted mass. The load is now ${labelLoadG(s)} g and the hanger bounces.` }); break;
      case 'remove-mass': if (s.slots === 0) { refuse('There are no slotted masses on the hanger.'); break; }
        s.slots -= 1; s.settled = false; events.push({ kind: 'observation', text: `You lift off a 50 g slotted mass. The load is now ${labelLoadG(s)} g.` }); break;
      case 'wait': s.settled = true; events.push({ kind: 'observation', text: 'You steady the hanger and wait. The pointer comes to rest.' }); break;
      case 'read': {
        const shown = fix(roundStep(pointerM(s) + (s.settled ? 0.0005 : 0.004) * normal(s.rng), 0.001), 3);
        measure({ instrument: 'metre-rule', quantity: 'pointer reading', unit: 'm', trueValue: pointerM(s), displayedValue: shown,
          effects: ['Resolution 1 mm', s.settled ? 'Read by eye with the pointer at rest' : 'Read while the hanger was still bouncing'], tags: { loadG: labelLoadG(s), settled: s.settled } });
        if (!s.settled) events.push({ kind: 'notice', text: 'The pointer was still moving, so this reading is unreliable. Let the hanger settle first.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
