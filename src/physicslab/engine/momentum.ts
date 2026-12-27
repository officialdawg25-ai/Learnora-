// PhysicsLab engine: conservation of momentum in a collision (PL-07). Model id: air-track.v1
//
// Two gliders on a linear air track. Glider A carries a 10.0 cm card and is launched by an elastic band
// towards glider B, which is at rest. Velcro pads make them stick together. Light gate 1 (before the
// collision) times A's card; light gate 2 (after) times the card as A and B move off together. The timer
// shows milliseconds to 0.1 ms. Gliders are weighed on an electronic balance (0.1 g).
//
// Physics:
//  - Glider bodies 195–205 g each (unknown); 50 g add-on masses within ±0.5 %; up to four on each.
//  - Perfectly inelastic collision: (mA + mB)·v = mA·u. Between the gates the air film and air drag take
//    a little speed away: about 0.6 % (±0.3 %) between the collision and gate 2.
//  - Without the air supply the gliders rub on the track: A stops before reaching the gates.
//  - Launch strength 1–5 sets u ≈ 0.12–0.6 m/s (±5 %).

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const MOMENTUM_ENGINE_VERSION = 'physicslab-momentum/0.1.0';
export const CARD_M = 0.1;
export const ADDON_G = 50;
export const MAX_ADDONS = 4;
export const MOMENTUM_ROWS = 10;

export type MAction =
  | { type: 'air'; on: boolean } | { type: 'add'; glider: 'A' | 'B' } | { type: 'remove'; glider: 'A' | 'B' }
  | { type: 'weigh'; glider: 'A' | 'B' } | { type: 'launch'; strength: number } | RecordAction;

export interface MState extends LBase<MAction> {
  experimentId: 'PL-07';
  bodyKg: { A: number; B: number }; addonKg: number[]; addons: { A: number; B: number }; air: boolean;
}

export function createMomentumLab(seed: number): MState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-07', engineVersion: MOMENTUM_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    bodyKg: { A: uniform(rng, 0.195, 0.205), B: uniform(rng, 0.195, 0.205) }, addonKg: Array.from({ length: 2 * MAX_ADDONS }, () => (ADDON_G / 1000) * uniform(rng, 0.995, 1.005)), addons: { A: 0, B: 0 }, air: false };
}

export function gliderKg(s: MState, g: 'A' | 'B') {
  const base = g === 'A' ? 0 : MAX_ADDONS; let m = s.bodyKg[g];
  for (let i = 0; i < s.addons[g]; i++) m += s.addonKg[base + i];
  return m;
}
const KEYS = new Set(Array.from({ length: MOMENTUM_ROWS }, (_, i) => ['mA', 'mB', 't1', 't2'].map((k) => `${k}-${i + 1}`)).flat());

export function stepMomentum(prev: MState, action: MAction): { state: MState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'air': if (s.air === action.on) { refuse(`The air supply is already ${s.air ? 'on' : 'off'}.`); break; } s.air = action.on; events.push({ kind: 'observation', text: action.on ? 'The blower starts; the gliders float on a film of air.' : 'The blower stops; the gliders settle onto the track.' }); break;
      case 'add': if (s.addons[action.glider] >= MAX_ADDONS) { refuse(`Glider ${action.glider} already carries four masses.`); break; } s.addons[action.glider]++; events.push({ kind: 'observation', text: `You fit a 50 g mass to glider ${action.glider} (${s.addons[action.glider]} on it).` }); break;
      case 'remove': if (s.addons[action.glider] === 0) { refuse(`Glider ${action.glider} has no added mass.`); break; } s.addons[action.glider]--; events.push({ kind: 'observation', text: `You take a 50 g mass off glider ${action.glider}.` }); break;
      case 'weigh': {
        const m = gliderKg(s, action.glider) * 1000;
        measure({ instrument: 'balance', quantity: `mass of glider ${action.glider}`, unit: 'g', trueValue: m, displayedValue: fix(roundStep(m, 0.1), 1), effects: ['Resolution 0.1 g'], tags: { glider: action.glider, addons: s.addons[action.glider] } }); break;
      }
      case 'launch': {
        if (!(action.strength >= 1 && action.strength <= 5)) { refuse('Choose a launch strength from 1 to 5.'); break; }
        if (!s.air) { events.push({ kind: 'observation', text: 'Without the air supply, glider A scrapes along the track and stops before it reaches the first gate.' }); break; }
        const mA = gliderKg(s, 'A'), mB = gliderKg(s, 'B');
        const u = 0.12 * Math.round(action.strength) * (1 + 0.05 * normal(s.rng));
        const v = ((mA * u) / (mA + mB)) * (1 - Math.max(0, 0.006 + 0.003 * normal(s.rng)));
        const t1 = (CARD_M / u) * 1000, t2 = (CARD_M / v) * 1000;
        const tags = { air: true, addA: s.addons.A, addB: s.addons.B };
        measure({ instrument: 'timer', quantity: 'gate 1 time', unit: 'ms', trueValue: t1, displayedValue: fix(roundStep(t1, 0.1), 1), effects: ['Light gate 1, before the collision', 'Resolution 0.1 ms'], tags });
        measure({ instrument: 'timer', quantity: 'gate 2 time', unit: 'ms', trueValue: t2, displayedValue: fix(roundStep(t2, 0.1), 1), effects: ['Light gate 2, after the collision', 'Resolution 0.1 ms'], tags });
        events.push({ kind: 'observation', text: 'Glider A passes gate 1, hits glider B and they move off together through gate 2. You catch them at the end of the track.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
