// PhysicsLab engine: Ohm's law (PL-03). Model id: dc-circuit.v1
//
// A variable DC power supply, a switch, a 100 Ω ±5 % metal-film resistor (0.5 W rating) on a component
// board, and two digital multimeters: one used as an ammeter (200 mA range), one as a voltmeter (20 V
// range). The learner wires each meter in series or in parallel with the resistor, sets the supply,
// switches on, reads the meters and finds the resistance from a graph of V against I.
//
// Circuit model (solved exactly for whatever the learner wired):
//  - Series chain: supply internal resistance R_S = 0.5 Ω, plus each meter wired in series.
//  - Group in parallel with the resistor R: each meter wired in parallel.
//  - I_total = E / (Σ series + R_group); the voltage across the group is I_total·R_group; each element
//    of the group carries V_group / R_element.
//  - Ammeter burden (shunt) resistance R_A = 1.0 Ω on its 200 mA range; voltmeter input 10 MΩ.
//  - The ammeter's fuse blows if more than 200 mA passes through it (as when an ammeter is wired across
//    a component). The meter then reads 0.0 mA and its circuit is open until the fuse is replaced.
//  - The supply's output is its dial setting within ±2 % (fixed for the attempt): the dial is a guide,
//    the voltmeter is the measurement.
//  - The resistor's true value is drawn once per attempt within its ±5 % tolerance. Metal-film resistance
//    changes by only about 50 ppm/K, so self-heating is not modelled; dissipating more than the 0.5 W
//    rating (above about 7 V) is flagged as unsafe practice, and the resistor is not destroyed.
// Meters (calibration error fixed per meter for the attempt, plus last-digit flicker at each reading):
//  - Ammeter: 0.1 mA display, gain within ±0.8 %, ±1 digit.
//  - Voltmeter: 0.01 V display, gain within ±0.5 %, ±1 digit.

import { nextFloat, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const OHM_ENGINE_VERSION = 'physicslab-ohm/0.1.0';
export const NOMINAL_R = 100; export const TOLERANCE = 0.05; export const RATING_W = 0.5;
export const R_SUPPLY = 0.5; export const R_AMMETER = 1.0; export const R_VOLTMETER = 10e6;
export const FUSE_A = 0.2; export const SUPPLY_MAX_V = 12;
export const OHM_ROWS = 10;

export type Placement = 'none' | 'series' | 'parallel';
export type OAction =
  | { type: 'wire-ammeter'; placement: Placement }
  | { type: 'wire-voltmeter'; placement: Placement }
  | { type: 'set-voltage'; volts: number }
  | { type: 'switch'; on: boolean }
  | { type: 'read' }
  | { type: 'replace-fuse' }
  | RecordAction;

export interface OState extends LBase<OAction> {
  experimentId: 'PL-03';
  R: number; supplyGain: number; ammeterGain: number; voltmeterGain: number;
  ammeter: Placement; voltmeter: Placement; dialV: number; on: boolean; fuseOk: boolean;
  /** True once the resistor has been run above its power rating. */ overRated: boolean;
}

export function createOhmLab(seed: number): OState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-03', engineVersion: OHM_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    R: NOMINAL_R * (1 + uniform(rng, -TOLERANCE, TOLERANCE)), supplyGain: 1 + uniform(rng, -0.02, 0.02),
    ammeterGain: 1 + uniform(rng, -0.008, 0.008), voltmeterGain: 1 + uniform(rng, -0.005, 0.005),
    ammeter: 'none', voltmeter: 'none', dialV: 0, on: false, fuseOk: true, overRated: false };
}

export interface Solution { emf: number; ammeterA: number; voltmeterV: number; resistorV: number; resistorA: number }

/** The circuit solved for the present wiring (true values, before meter calibration). */
export function solve(s: OState): Solution {
  const emf = s.on ? s.dialV * s.supplyGain : 0;
  const aWorks = s.ammeter !== 'none' && s.fuseOk;
  // An ammeter in series with a blown fuse opens the circuit; one not connected is replaced by a wire.
  if (s.ammeter === 'series' && !aWorks) return { emf, ammeterA: 0, voltmeterV: 0, resistorV: 0, resistorA: 0 };
  let series = R_SUPPLY; if (s.ammeter === 'series') series += R_AMMETER; if (s.voltmeter === 'series') series += R_VOLTMETER;
  let g = 1 / s.R; if (s.ammeter === 'parallel' && aWorks) g += 1 / R_AMMETER; if (s.voltmeter === 'parallel') g += 1 / R_VOLTMETER;
  const group = 1 / g; const I = emf / (series + group); const Vg = I * group;
  return { emf, resistorV: Vg, resistorA: Vg / s.R,
    ammeterA: s.ammeter === 'series' ? I : s.ammeter === 'parallel' && aWorks ? Vg / R_AMMETER : 0,
    voltmeterV: s.voltmeter === 'parallel' ? Vg : s.voltmeter === 'series' ? I * R_VOLTMETER : 0 };
}

/** What each meter's display shows at rest (calibration included, without last-digit flicker). */
export function meterDisplays(s: OState): { mA: number | null; V: number | null } {
  const x = solve(s);
  return { mA: s.ammeter === 'none' ? null : fix(roundStep(x.ammeterA * 1000 * s.ammeterGain, 0.1), 1), V: s.voltmeter === 'none' ? null : fix(roundStep(x.voltmeterV * s.voltmeterGain, 0.01), 2) };
}

export const wiringCorrect = (s: OState) => s.ammeter === 'series' && s.voltmeter === 'parallel';
const KEYS = new Set(Array.from({ length: OHM_ROWS }, (_, i) => [`V-${i + 1}`, `I-${i + 1}`]).flat());
const flicker = (s: OState) => Math.floor(nextFloat(s.rng) * 3) - 1;

/** After any change: blow the fuse if too much current passes through the ammeter; flag over-rating. */
function settle(s: OState, events: LEvent[]) {
  const x = solve(s);
  if (s.ammeter !== 'none' && s.fuseOk && x.ammeterA > FUSE_A) {
    s.fuseOk = false;
    events.push({ kind: 'notice', text: `Snap: about ${(x.ammeterA).toFixed(1)} A tried to pass through the ammeter and its fuse blew. An ammeter has almost no resistance, so wired across a component it short-circuits the supply. Switch off and wire it in series.` });
  }
  const P = (solve(s).resistorV ** 2) / s.R;
  if (P > RATING_W) {
    if (!s.overRated) events.push({ kind: 'notice', text: `The resistor is dissipating about ${P.toFixed(2)} W, above its ${RATING_W} W rating, and is getting hot. Turn the supply down: keep the resistor below about ${Math.sqrt(RATING_W * NOMINAL_R).toFixed(1)} V.` });
    s.overRated = true;
  }
}

export function stepOhm(prev: OState, action: OAction): { state: OState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'wire-ammeter': case 'wire-voltmeter': {
        if (s.on) { refuse('Switch off before you change the wiring.'); break; }
        const which = action.type === 'wire-ammeter' ? 'ammeter' : 'voltmeter';
        s[which] = action.placement;
        events.push({ kind: 'observation', text: action.placement === 'none' ? `You disconnect the ${which}.` : `You connect the ${which} ${action.placement === 'series' ? 'in series with' : 'in parallel across'} the resistor.` });
        break;
      }
      case 'set-voltage':
        if (!(action.volts >= 0 && action.volts <= SUPPLY_MAX_V)) { refuse(`Set the supply between 0 and ${SUPPLY_MAX_V} V.`); break; }
        s.dialV = action.volts; settle(s, events); break;
      case 'switch':
        if (s.on === action.on) { refuse(action.on ? 'The circuit is already switched on.' : 'The circuit is already switched off.'); break; }
        s.on = action.on; if (s.on) settle(s, events); break;
      case 'replace-fuse':
        if (s.on) { refuse('Switch off before you open the meter.'); break; }
        if (s.fuseOk) { refuse('The ammeter fuse is fine.'); break; }
        s.fuseOk = true; events.push({ kind: 'observation', text: 'You fit a new 200 mA fuse in the ammeter.' }); break;
      case 'read': {
        if (s.ammeter === 'none' && s.voltmeter === 'none') { refuse('Connect a meter first.'); break; }
        const x = solve(s); const tags = { ammeter: s.ammeter, voltmeter: s.voltmeter, on: s.on, wiringOk: wiringCorrect(s), fuseOk: s.fuseOk };
        if (s.ammeter !== 'none') measure({ instrument: 'ammeter', quantity: 'current', unit: 'mA', trueValue: x.ammeterA * 1000,
          displayedValue: fix(Math.max(0, roundStep(x.ammeterA * 1000 * s.ammeterGain, 0.1) + 0.1 * flicker(s)), 1), effects: ['Display 0.1 mA', 'Calibration within ±0.8 %', 'Last digit flickers by ±1'], tags });
        if (s.voltmeter !== 'none') measure({ instrument: 'voltmeter', quantity: 'potential difference', unit: 'V', trueValue: x.voltmeterV,
          displayedValue: fix(Math.max(0, roundStep(x.voltmeterV * s.voltmeterGain, 0.01) + 0.01 * flicker(s)), 2), effects: ['Display 0.01 V', 'Calibration within ±0.5 %', 'Last digit flickers by ±1'], tags });
        if (!s.on) events.push({ kind: 'observation', text: 'The circuit is switched off, so no current flows.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
