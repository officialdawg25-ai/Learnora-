// PhysicsLab engine: Newton's second law (PL-05). Model id: trolley-runway.v1
//
// A trolley on a 1.20 m runway is pulled by a string over a pulley to a mass hanger. Two light gates
// 0.50 m apart and a data logger give the trolley's acceleration. The learner:
//  - compensates for friction by raising one end of the runway until a pushed trolley (string
//    unhooked) keeps a steady speed;
//  - moves 20 g slotted masses from the trolley to the hanger, so the accelerating force changes while
//    the total mass being accelerated stays the same;
//  - plots a against F = mg; the gradient is 1/M, where M is the total accelerated mass.
//
// Physics:
//  - Trolley (unknown mass 480–520 g) with ten 20 g masses on it; 20 g hanger; five spare 20 g masses
//    on the bench. Every labelled mass is within ±1 %.
//  - Rolling friction μ·N on the trolley (μ drawn once, 0.008–0.016), N = M_trolley·g·cosθ; a slope
//    of raise h over 1.20 m adds M_trolley·g·sinθ along the runway. A 2.0 mN pulley friction always acts
//    against the motion, and the pulley adds 4 g of equivalent rotating mass.
//  - a = (m_h·g + M_t·g·(sinθ − μcosθ) − f_p) / (M_t + m_h + 0.004). If that is not positive, the
//    trolley does not move.
// The logger shows a to 1 mm/s², with ±0.3 % ± 2 mm/s² light-gate timing scatter.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const NEWTON_ENGINE_VERSION = 'physicslab-newton/0.1.0';
export const G = 9.81;
export const RUNWAY_M = 1.2;
export const PIECE_G = 20;
export const HANGER_G = 20;
export const PIECES_ON_TROLLEY = 10;
export const SPARE_PIECES = 5;
export const NEWTON_ROWS = 12;
export const COMPENSATED_MS2 = 0.015;
const PULLEY_N = 0.002, PULLEY_KG = 0.004;

export type NAction =
  | { type: 'raise'; mm: number }
  | { type: 'hook' } | { type: 'unhook' }
  | { type: 'push' } | { type: 'release' }
  | { type: 'to-hanger' } | { type: 'to-trolley' }
  | { type: 'bench-to-hanger' } | { type: 'hanger-to-bench' }
  /** The learner's prediction (m/s²) for the next release; compared, never marked wrong. */
  | { type: 'predict'; a: number }
  | RecordAction;

export interface NState extends LBase<NAction> {
  experimentId: 'PL-05';
  trolleyKg: number; mu: number; hangerKg: number; pieceKg: number[];
  /** Where each slotted mass is. */ where: ('trolley' | 'hanger' | 'bench')[];
  raiseMm: number; hooked: boolean; predicted?: number | null;
}

export function createNewtonLab(seed: number): NState {
  const rng = seedRng(seed);
  const pieces = Array.from({ length: PIECES_ON_TROLLEY + SPARE_PIECES }, () => (PIECE_G / 1000) * uniform(rng, 0.99, 1.01));
  return { experimentId: 'PL-05', engineVersion: NEWTON_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    trolleyKg: uniform(rng, 0.48, 0.52), mu: uniform(rng, 0.008, 0.016), hangerKg: (HANGER_G / 1000) * uniform(rng, 0.99, 1.01), pieceKg: pieces,
    where: pieces.map((_, i) => (i < PIECES_ON_TROLLEY ? 'trolley' : 'bench')), raiseMm: 0, hooked: true };
}

const count = (s: NState, w: 'trolley' | 'hanger' | 'bench') => s.where.filter((x) => x === w).length;
const massOn = (s: NState, w: 'trolley' | 'hanger' | 'bench') => s.where.reduce((a, x, i) => a + (x === w ? s.pieceKg[i] : 0), 0);
/** Labelled mass on the hanger (g), hanger included. */
export const hangerLabelG = (s: NState) => HANGER_G + PIECE_G * count(s, 'hanger');
export const trolleyTotalKg = (s: NState) => s.trolleyKg + massOn(s, 'trolley');
export const hangerTotalKg = (s: NState) => s.hangerKg + massOn(s, 'hanger');
/** Slope term g(sinθ − μcosθ): zero when friction is exactly compensated. */
export function residualMs2(s: NState) { const th = Math.asin(s.raiseMm / 1000 / RUNWAY_M); return G * (Math.sin(th) - s.mu * Math.cos(th)); }
/** True acceleration when released with the string hooked (m/s²), 0 if it does not move. */
export function trueAccel(s: NState) {
  const Mt = trolleyTotalKg(s), mh = hangerTotalKg(s);
  const net = mh * G + Mt * residualMs2(s) - PULLEY_N;
  return net > 0 ? net / (Mt + mh + PULLEY_KG) : 0;
}
/** Pieces in the moving system (trolley + hanger): constant when masses are only moved between them. */
export const systemPieces = (s: NState) => count(s, 'trolley') + count(s, 'hanger');

const KEYS = new Set(Array.from({ length: NEWTON_ROWS }, (_, i) => [`m-${i + 1}`, `a-${i + 1}`]).flat());

export function stepNewton(prev: NState, action: NAction): { state: NState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    const move = (from: 'trolley' | 'hanger' | 'bench', to: 'trolley' | 'hanger' | 'bench', what: string) => {
      const i = s.where.lastIndexOf(from); if (i < 0) { refuse(`There is no 20 g mass ${from === 'bench' ? 'left on the bench' : `on the ${from}`}.`); return; }
      s.where[i] = to; events.push({ kind: 'observation', text: `${what} The hanger now carries ${hangerLabelG(s)} g (hanger included).` });
    };
    switch (action.type) {
      case 'raise': {
        if (!(action.mm >= 0 && action.mm <= 40)) { refuse('Raise the end of the runway by 0 to 40 mm.'); break; }
        s.raiseMm = action.mm + (action.mm > 0 ? uniform(s.rng, -0.3, 0.3) : 0);
        events.push({ kind: 'observation', text: `You pack the end of the runway up by about ${action.mm} mm.` }); break;
      }
      case 'hook': if (s.hooked) { refuse('The string is already hooked on.'); break; } s.hooked = true; events.push({ kind: 'observation', text: 'You hook the string to the trolley.' }); break;
      case 'unhook': if (!s.hooked) { refuse('The string is already unhooked.'); break; } s.hooked = false; events.push({ kind: 'observation', text: 'You unhook the string, so only the slope and friction act on the trolley.' }); break;
      case 'push': {
        if (s.hooked) { refuse('Unhook the string first, so that only the slope and friction act on the trolley.'); break; }
        const a = residualMs2(s);
        const shown = fix(roundStep(a + 0.002 * normal(s.rng), 0.001), 3);
        measure({ instrument: 'data logger', quantity: 'acceleration (pushed, no string)', unit: 'm/s²', trueValue: a, displayedValue: shown, effects: ['Two light gates 0.50 m apart', 'Display 0.001 m/s²'], tags: { compensated: Math.abs(a) < COMPENSATED_MS2 } });
        events.push({ kind: 'observation', text: Math.abs(a) < COMPENSATED_MS2 ? 'The trolley runs between the gates at a steady speed: friction is compensated.' : a < 0 ? 'The trolley slows down between the gates: raise the runway a little more.' : 'The trolley speeds up between the gates: the runway is too steep. Lower it a little.' });
        break;
      }
      case 'predict': if (!(action.a >= 0 && action.a <= 10)) { refuse('Predict an acceleration from 0 to 10 m/s².'); break; } s.predicted = action.a; events.push({ kind: 'observation', text: `Prediction noted: ${action.a} m/s².` }); break;
      case 'release': {
        if (!s.hooked) { refuse('Hook the string to the trolley first.'); break; }
        const a = trueAccel(s);
        if (a <= 0) { events.push({ kind: 'observation', text: 'The trolley does not move: the pull is too small to overcome friction.' }); break; }
        const shown = fix(roundStep(a * (1 + 0.003 * normal(s.rng)) + 0.002 * normal(s.rng), 0.001), 3);
        measure({ instrument: 'data logger', quantity: 'acceleration', unit: 'm/s²', trueValue: a, displayedValue: shown, effects: ['Two light gates 0.50 m apart', 'Display 0.001 m/s²'],
          tags: { compensated: Math.abs(residualMs2(s)) < COMPENSATED_MS2, hangerG: hangerLabelG(s), system: systemPieces(s) } });
        events.push({ kind: 'observation', text: 'You release the trolley; it accelerates through both gates and you stop it before the pulley.' });
        if (typeof s.predicted === 'number') { events.push({ kind: 'observation', text: `You predicted ${s.predicted} m/s². The logger shows ${shown.toFixed(3)} m/s².` }); s.predicted = null; }
        break;
      }
      case 'to-hanger': move('trolley', 'hanger', 'You move a 20 g mass from the trolley to the hanger.'); break;
      case 'to-trolley': move('hanger', 'trolley', 'You move a 20 g mass from the hanger back onto the trolley.'); break;
      case 'bench-to-hanger': move('bench', 'hanger', 'You add a 20 g mass from the bench to the hanger.'); break;
      case 'hanger-to-bench': move('hanger', 'bench', 'You put a 20 g mass from the hanger back on the bench.'); break;
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
