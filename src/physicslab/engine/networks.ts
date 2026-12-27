// PhysicsLab engine: resistors in series and in parallel (PL-11). Model id: resistor-networks.v1
//
// Three resistors marked 47 Ω, 100 Ω and 220 Ω (each ±5 %, rated 0.25 W) can be chosen and connected in
// series or in parallel between two terminals. A variable supply (0–6 V), an ammeter in series and a
// voltmeter across the network are already wired. The learner measures each resistor alone, then
// networks of two and three, and tests the series and parallel formulas against their own
// measurements.
//
// Physics: exact circuit solution. Supply internal resistance 0.5 Ω and dial ±2 %; ammeter 1.0 Ω burden,
// fixed calibration within ±0.8 %, auto-ranging (0.01 mA below 20 mA, else 0.1 mA); voltmeter 10 MΩ, ±0.5 %; each display ±1 digit flicker. A resistor
// dissipating more than its 0.25 W rating is flagged (it gets hot) and costs the rating mark.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const NETWORKS_ENGINE_VERSION = 'physicslab-networks/0.1.0';
export const MARKED = [47, 100, 220] as const;
export const RATING_W = 0.25;
export const SUPPLY_MAX_V = 6;
const R_SUPPLY = 0.5, R_AMMETER = 1.0, R_VOLTMETER = 10e6;

export type Mode = 'series' | 'parallel';
/** The networks, in notebook row order. */
export const NETWORKS: { set: number[]; mode: Mode }[] = [
  { set: [0], mode: 'series' }, { set: [1], mode: 'series' }, { set: [2], mode: 'series' },
  { set: [0, 1], mode: 'series' }, { set: [0, 2], mode: 'series' }, { set: [1, 2], mode: 'series' }, { set: [0, 1, 2], mode: 'series' },
  { set: [0, 1], mode: 'parallel' }, { set: [0, 2], mode: 'parallel' }, { set: [1, 2], mode: 'parallel' }, { set: [0, 1, 2], mode: 'parallel' },
];
export const NETWORK_ROWS = NETWORKS.length;
export const networkName = (row: number) => { const n = NETWORKS[row - 1]; return n.set.map((i) => `R${i + 1}`).join(n.mode === 'series' ? ' + ' : ' ∥ '); };

export type NWAction = { type: 'toggle'; r: number } | { type: 'connect'; mode: Mode } | { type: 'set-voltage'; volts: number } | { type: 'switch'; on: boolean } | { type: 'read' } | RecordAction;

export interface NWState extends LBase<NWAction> {
  experimentId: 'PL-11';
  R: number[]; chosen: boolean[]; mode: Mode; dialV: number; supplyGain: number; on: boolean;
  aGain: number; vGain: number; overRated: boolean;
}

export function createNetworksLab(seed: number): NWState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-11', engineVersion: NETWORKS_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    R: MARKED.map((r) => r * uniform(rng, 0.95, 1.05)), chosen: [true, false, false], mode: 'series', dialV: 0, supplyGain: uniform(rng, 0.98, 1.02), on: false,
    aGain: uniform(rng, 0.992, 1.008), vGain: uniform(rng, 0.995, 1.005), overRated: false };
}

/** The notebook row (1-based) of the network as connected, or null when no resistor is chosen. */
export function currentRow(s: NWState): number | null {
  const set = s.chosen.flatMap((c, i) => (c ? [i] : [])); if (!set.length) return null;
  const mode = set.length === 1 ? 'series' : s.mode;
  const i = NETWORKS.findIndex((n) => n.mode === mode && n.set.join() === set.join()); return i < 0 ? null : i + 1;
}
export function networkR(s: NWState): number | null {
  const rs = s.chosen.flatMap((c, i) => (c ? [s.R[i]] : [])); if (!rs.length) return null;
  return rs.length === 1 || s.mode === 'series' ? rs.reduce((a, r) => a + r, 0) : 1 / rs.reduce((a, r) => a + 1 / r, 0);
}
/** Current (A) and the voltage across the network (V). */
export function solveNet(s: NWState): { I: number; V: number } {
  const Rn = networkR(s); if (!s.on || Rn === null) return { I: 0, V: 0 };
  const Rp = (Rn * R_VOLTMETER) / (Rn + R_VOLTMETER); const emf = s.dialV * s.supplyGain;
  const I = emf / (R_SUPPLY + R_AMMETER + Rp); return { I, V: I * Rp };
}
/** Power in each chosen resistor (W). */
export function powers(s: NWState): number[] {
  const { I, V } = solveNet(s); const set = s.chosen.flatMap((c, i) => (c ? [i] : []));
  return set.map((i) => (set.length === 1 || s.mode === 'series' ? I * I * s.R[i] : (V * V) / s.R[i]));
}
const KEYS = new Set(Array.from({ length: NETWORK_ROWS }, (_, i) => [`V-${i + 1}`, `I-${i + 1}`]).flat());

export function stepNetworks(prev: NWState, action: NWAction): { state: NWState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    const settle = () => { if (powers(s).some((p) => p > RATING_W)) { s.overRated = true; events.push({ kind: 'notice', text: `A resistor is getting hot: it is above its ${RATING_W} W rating. Turn the voltage down.` }); } };
    switch (action.type) {
      case 'toggle': {
        if (s.on) { refuse('Switch off before changing the network.'); break; }
        if (!(action.r >= 0 && action.r <= 2)) { refuse('There are three resistors.'); break; }
        s.chosen[action.r] = !s.chosen[action.r];
        events.push({ kind: 'observation', text: `${s.chosen[action.r] ? 'You include' : 'You take out'} R${action.r + 1} (marked ${MARKED[action.r]} Ω).` }); break;
      }
      case 'connect': if (s.on) { refuse('Switch off before changing the network.'); break; } s.mode = action.mode; events.push({ kind: 'observation', text: `You connect the chosen resistors in ${action.mode}.` }); break;
      case 'set-voltage': if (!(action.volts >= 0 && action.volts <= SUPPLY_MAX_V)) { refuse(`Set the supply between 0 and ${SUPPLY_MAX_V} V.`); break; } s.dialV = action.volts; events.push({ kind: 'observation', text: `You set the supply dial to ${action.volts.toFixed(1)} V.` }); settle(); break;
      case 'switch': {
        if (s.on === action.on) { refuse(`The supply is already ${s.on ? 'on' : 'off'}.`); break; }
        if (action.on && currentRow(s) === null) { refuse('Choose at least one resistor first.'); break; }
        s.on = action.on; events.push({ kind: 'observation', text: action.on ? 'You switch the supply on.' : 'You switch the supply off.' }); if (action.on) settle(); break;
      }
      case 'read': {
        if (!s.on) { refuse('Switch the supply on first.'); break; }
        const { I, V } = solveNet(s); const row = currentRow(s)!;
        const flick = (v: number, step: number) => fix(Math.max(0, roundStep(v + step * Math.round(normal(s.rng) * 0.6), step)), 2);
        const tags = { row, overRated: powers(s).some((p) => p > RATING_W) };
        measure({ instrument: 'voltmeter', quantity: 'voltage', unit: 'V', trueValue: V, displayedValue: flick(V * s.vGain, 0.01), effects: ['Display 0.01 V', '±1 digit'], tags });
        const fine = I * 1000 * s.aGain < 19.99; // auto-ranging: the 20 mA range resolves 0.01 mA
        measure({ instrument: 'ammeter', quantity: 'current', unit: 'mA', trueValue: I * 1000, displayedValue: flick(I * 1000 * s.aGain, fine ? 0.01 : 0.1), effects: [fine ? '20 mA range: display 0.01 mA' : '200 mA range: display 0.1 mA', '±1 digit'], tags });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
