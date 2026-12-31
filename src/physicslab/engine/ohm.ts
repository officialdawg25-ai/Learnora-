// PhysicsLab engine: Ohm's law (PL-03). Model id: dc-circuit.v1
//
// A variable DC power supply, a switch, a 100 Ω ±5 % metal-film resistor (0.5 W rating) on a component
// board, and two digital multimeters: one used as an ammeter (200 mA range), one as a voltmeter (20 V
// range). The learner plugs in every lead, sets the supply, closes the switch, reads the meters and finds
// the resistance from a graph of V against I.
//
// Circuit model (engine/circuit.ts: solved exactly for whatever leads are plugged in):
//  - Supply: its dial voltage behind R_S = 0.5 Ω; its cut-out opens above 2 A.
//  - Leads and the closed switch have no resistance; the open switch is a gap.
//  - Attempts saved before learners placed the leads used the actions wire-ammeter and wire-voltmeter. Those
//    now lay the same circuit with leads (presetLeads), so an old attempt replays to the same readings. A
//    new attempt opens by clearing the bench.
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
import { across, CUTOUT_A, findFaults, leadsOf, plugged, rewire, solveCircuit, type Fault, type Lead, type Part, type Socket, type WireAction, type Wired } from './circuit';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const OHM_ENGINE_VERSION = 'physicslab-ohm/0.1.0';
export const NOMINAL_R = 100; export const TOLERANCE = 0.05; export const RATING_W = 0.5;
export const R_SUPPLY = 0.5; export const R_AMMETER = 1.0; export const R_VOLTMETER = 10e6;
export const FUSE_A = 0.2; export const SUPPLY_MAX_V = 12;
export const OHM_ROWS = 10;

export type Placement = 'none' | 'series' | 'parallel' | 'elsewhere';
export type OAction =
  | WireAction
  | { type: 'wire-ammeter'; placement: Placement }
  | { type: 'wire-voltmeter'; placement: Placement }
  | { type: 'set-voltage'; volts: number }
  | { type: 'switch'; on: boolean }
  | { type: 'read' }
  | { type: 'replace-fuse' }
  | RecordAction;

export interface OState extends LBase<OAction>, Wired {
  experimentId: 'PL-03';
  R: number; supplyGain: number; ammeterGain: number; voltmeterGain: number;
  ammeter: Placement; voltmeter: Placement; dialV: number; on: boolean;
  /** True once the resistor has been run above its power rating. */ overRated: boolean;
}

export function createOhmLab(seed: number): OState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-03', engineVersion: OHM_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    R: NOMINAL_R * (1 + uniform(rng, -TOLERANCE, TOLERANCE)), supplyGain: 1 + uniform(rng, -0.02, 0.02),
    ammeterGain: 1 + uniform(rng, -0.008, 0.008), voltmeterGain: 1 + uniform(rng, -0.005, 0.005),
    ammeter: 'none', voltmeter: 'none', dialV: 0, on: false, fuseOk: true, overRated: false, leads: presetLeads('none', 'none'), leadNo: 0, tripped: false };
}

export const OHM_SOCKETS: Socket[] = ['supply.+', 'supply.-', 'switch.a', 'switch.b', 'ammeter.+', 'ammeter.-', 'R.a', 'R.b', 'voltmeter.+', 'voltmeter.-'];
/** The circuit older attempts described in words, as leads. */
function presetLeads(a: Placement, v: Placement): Lead[] {
  const l: [Socket, Socket][] = [['supply.+', 'switch.a']];
  if (a === 'series') l.push(['switch.b', 'ammeter.+'], ['ammeter.-', 'R.a']); else l.push(['switch.b', 'R.a']);
  if (v === 'series') l.push(['R.b', 'voltmeter.+'], ['voltmeter.-', 'supply.-']); else l.push(['R.b', 'supply.-']);
  if (a === 'parallel') l.push(['ammeter.+', 'R.a'], ['ammeter.-', 'R.b']); if (v === 'parallel') l.push(['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']);
  return leadsOf(l);
}
/** The bench as parts; `test` supposes the switch closed (or open), 1 V, a whole fuse and no trip. */
export function ohmParts(s: OState, test?: 'closed' | 'open'): Part[] {
  return [{ id: 'supply', p: 'supply.+', n: 'supply.-', ohms: s.tripped && !test ? Infinity : R_SUPPLY, emf: test ? 1 : s.dialV * s.supplyGain }, { id: 'switch', p: 'switch.a', n: 'switch.b', ohms: (test ? test === 'closed' : s.on) ? 0 : Infinity },
    { id: 'ammeter', p: 'ammeter.+', n: 'ammeter.-', ohms: s.fuseOk || test ? R_AMMETER : Infinity }, { id: 'R', p: 'R.a', n: 'R.b', ohms: s.R }, { id: 'voltmeter', p: 'voltmeter.+', n: 'voltmeter.-', ohms: R_VOLTMETER }];
}
export const ohmFaults = (s: OState): Fault[] => findFaults(ohmParts(s, 'closed'), s.leads, s, ohmParts(s, 'open'));
/** Where each meter now sits, judged from the leads. */
function placeMeters(s: OState) {
  const parts = ohmParts(s, 'closed'), x = solveCircuit(parts, s.leads), [, , A, R, V] = parts, same = (a: number, b: number) => Math.abs(b) > 0 && Math.abs(Math.abs(a / b) - 1) < 1e-3;
  const at = (m: Part): Placement => !plugged(s.leads, m.p, m.n) ? 'none' : across(x, m, R) ? 'parallel' : same(x.I[m.id], x.I.R) ? 'series' : 'elsewhere';
  s.ammeter = at(A); s.voltmeter = at(V);
}

export interface Solution { emf: number; ammeterA: number; voltmeterV: number; resistorV: number; resistorA: number; supplyA: number }

/** The circuit solved for the present wiring (true values, before meter calibration). */
export function solve(s: OState): Solution {
  const x = solveCircuit(ohmParts(s), s.leads);
  return { emf: s.on ? s.dialV * s.supplyGain : 0, resistorV: x.V.R, resistorA: x.I.R, ammeterA: x.I.ammeter, voltmeterV: x.V.voltmeter, supplyA: x.I.supply };
}

/** What each meter's display shows at rest (calibration included, without last-digit flicker). */
export function meterDisplays(s: OState): { mA: number | null; V: number | null } {
  const x = solve(s);
  return { mA: s.ammeter === 'none' ? null : fix(roundStep(x.ammeterA * 1000 * s.ammeterGain, 0.1), 1), V: s.voltmeter === 'none' ? null : fix(roundStep(x.voltmeterV * s.voltmeterGain, 0.01), 2) };
}

/** Both meters in their right places and the right way round. */
export function wiringCorrect(s: OState): boolean { if (s.ammeter !== 'series' || s.voltmeter !== 'parallel') return false; const x = solveCircuit(ohmParts(s, 'closed'), s.leads); return x.I.ammeter > 0 && x.V.voltmeter > 0; }
/** Whether current is flowing from the supply. */
export const live = (s: OState) => Math.abs(solve(s).supplyA) > 1e-5;
const KEYS = new Set(Array.from({ length: OHM_ROWS }, (_, i) => [`V-${i + 1}`, `I-${i + 1}`]).flat());
/** A display at zero never flickers below it; a meter the wrong way round does read negative. */
const signed = (truth: number, shown: number) => (truth < -1e-6 ? Math.min(0, shown) : Math.max(0, shown)) + 0;
const flicker = (s: OState) => Math.floor(nextFloat(s.rng) * 3) - 1;

/** After any change: blow the fuse if too much current passes through the ammeter; flag over-rating. */
function settle(s: OState, events: LEvent[]) {
  const x = solve(s);
  if (s.ammeter !== 'none' && s.fuseOk && Math.abs(x.ammeterA) > FUSE_A) {
    s.fuseOk = false;
    events.push({ kind: 'notice', text: `Snap: about ${Math.abs(x.ammeterA).toFixed(1)} A tried to pass through the ammeter and its fuse blew. An ammeter has almost no resistance, so wired across a component it short-circuits the supply. Switch off and wire it in series.` });
  }
  if (!s.tripped && Math.abs(solve(s).supplyA) > CUTOUT_A) { s.tripped = true; events.push({ kind: 'notice', text: `Short circuit: more than ${CUTOUT_A} A left the supply, so its cut-out opened. The leads join + to − with almost no resistance in between.` }); }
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
      case 'plug': case 'unplug': case 'clear-leads': case 'reset-supply':
        if (rewire(s, action, OHM_SOCKETS, s.on, events)) { placeMeters(s); settle(s, events); } break;
      case 'wire-ammeter': case 'wire-voltmeter': {
        if (s.on) { refuse('Switch off before you change the wiring.'); break; }
        const which = action.type === 'wire-ammeter' ? 'ammeter' : 'voltmeter';
        s[which] = action.placement; s.leads = presetLeads(s.ammeter, s.voltmeter);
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
          displayedValue: fix(signed(x.ammeterA, roundStep(x.ammeterA * 1000 * s.ammeterGain, 0.1) + 0.1 * flicker(s)), 1), effects: ['Display 0.1 mA', 'Calibration within ±0.8 %', 'Last digit flickers by ±1'], tags });
        if (s.voltmeter !== 'none') measure({ instrument: 'voltmeter', quantity: 'potential difference', unit: 'V', trueValue: x.voltmeterV,
          displayedValue: fix(signed(x.voltmeterV, roundStep(x.voltmeterV * s.voltmeterGain, 0.01) + 0.01 * flicker(s)), 2), effects: ['Display 0.01 V', 'Calibration within ±0.5 %', 'Last digit flickers by ±1'], tags });
        if (x.ammeterA < -1e-6 || x.voltmeterV < -1e-3) events.push({ kind: 'observation', text: 'A minus sign means that meter is connected the wrong way round.' });
        if (!s.on && !live(s)) events.push({ kind: 'observation', text: 'The circuit is switched off, so no current flows.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
