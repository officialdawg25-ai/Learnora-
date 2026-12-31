// PhysicsLab engine: resistors in series and in parallel (PL-11). Model id: resistor-networks.v1
//
// Three resistors marked 47 Ω, 100 Ω and 220 Ω (each ±5 %, rated 0.25 W), a variable supply (0–6 V), an
// ammeter and a voltmeter. The learner plugs in every lead; the engine works out from the leads which
// network has been built (engine/circuit.ts). The older actions toggle and connect lay the same circuits
// with leads, so attempts saved with them replay to the same readings; a new attempt opens by clearing the
// bench. The learner measures each resistor alone, then
// networks of two and three, and tests the series and parallel formulas against their own
// measurements.
//
// Physics: exact circuit solution. Supply internal resistance 0.5 Ω and dial ±2 %; ammeter 1.0 Ω burden,
// 500 mA fuse, fixed calibration within ±0.8 %, auto-ranging (0.01 mA below 20 mA, else 0.1 mA); voltmeter 10 MΩ, ±0.5 %; each display ±1 digit flicker. A resistor
// dissipating more than its 0.25 W rating is flagged (it gets hot) and costs the rating mark.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { across, CUTOUT_A, findFaults, leadsOf, plugged, rewire, solveCircuit, type Fault, type Lead, type Part, type Socket, type WireAction, type Wired } from './circuit';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const NETWORKS_ENGINE_VERSION = 'physicslab-networks/0.1.0';
export const MARKED = [47, 100, 220] as const;
export const RATING_W = 0.25;
export const SUPPLY_MAX_V = 6;
/** The ammeter's fuse. */ export const FUSE_A = 0.5;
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

export type NWAction = WireAction | { type: 'replace-fuse' } | { type: 'toggle'; r: number } | { type: 'connect'; mode: Mode } | { type: 'set-voltage'; volts: number } | { type: 'switch'; on: boolean } | { type: 'read' } | RecordAction;

export interface NWState extends LBase<NWAction>, Wired {
  experimentId: 'PL-11';
  R: number[]; chosen: boolean[]; mode: Mode; dialV: number; supplyGain: number; on: boolean;
  aGain: number; vGain: number; overRated: boolean;
}

export function createNetworksLab(seed: number): NWState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-11', engineVersion: NETWORKS_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    R: MARKED.map((r) => r * uniform(rng, 0.95, 1.05)), chosen: [true, false, false], mode: 'series', dialV: 0, supplyGain: uniform(rng, 0.98, 1.02), on: false,
    aGain: uniform(rng, 0.992, 1.008), vGain: uniform(rng, 0.995, 1.005), overRated: false, leads: presetLeads([0], 'series'), leadNo: 0, tripped: false, fuseOk: true };
}

export const NW_SOCKETS: Socket[] = ['supply.+', 'supply.-', 'ammeter.+', 'ammeter.-', 'R1.a', 'R1.b', 'R2.a', 'R2.b', 'R3.a', 'R3.b', 'voltmeter.+', 'voltmeter.-'];
/** The circuit older attempts chose by name, as leads: the network, the ammeter on its − side, the voltmeter across it. */
export function presetLeads(set: number[], mode: Mode): Lead[] {
  if (!set.length) return []; const l: [Socket, Socket][] = [], a = (i: number) => `R${i + 1}.a`, b = (i: number) => `R${i + 1}.b`, first = set[0], last = set[set.length - 1];
  for (let k = 1; k < set.length; k++) if (mode === 'series') l.push([b(set[k - 1]), a(set[k])]); else l.push([a(set[k - 1]), a(set[k])], [b(set[k - 1]), b(set[k])]);
  return leadsOf([['supply.+', a(first)], ...l, [b(last), 'ammeter.+'], ['ammeter.-', 'supply.-'], ['voltmeter.+', a(first)], ['voltmeter.-', b(last)]]);
}
export function nwParts(s: NWState, test = false): Part[] {
  return [{ id: 'supply', p: 'supply.+', n: 'supply.-', ohms: test || (s.on && !s.tripped) ? R_SUPPLY : Infinity, emf: test ? 1 : s.dialV * s.supplyGain }, { id: 'ammeter', p: 'ammeter.+', n: 'ammeter.-', ohms: test || s.fuseOk ? R_AMMETER : Infinity },
    ...s.R.map((r, i) => ({ id: `R${i + 1}`, p: `R${i + 1}.a`, n: `R${i + 1}.b`, ohms: r })), { id: 'voltmeter', p: 'voltmeter.+', n: 'voltmeter.-', ohms: R_VOLTMETER }];
}
export const nwFaults = (s: NWState): Fault[] => findFaults(nwParts(s, true), s.leads, s);
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-3 * Math.abs(b);

/** The network the leads make: its notebook row, and whether both meters measure exactly it. */
export function builtNetwork(s: NWState): { row: number; meters: boolean } | null {
  const parts = nwParts(s, true), x = solveCircuit(parts, s.leads), Is = Math.abs(x.I.supply); if (Is < 1e-5) return null;
  const set = s.R.flatMap((_, i) => (Math.abs(x.I[`R${i + 1}`]) > 1e-3 * Is ? [i] : [])), P = set.map((i) => parts.find((p) => p.id === `R${i + 1}`)!); if (!set.length) return null;
  const inSeries = P.every((p) => near(Math.abs(x.I[p.id]), Is)), inParallel = P.length > 1 && P.every((p) => across(x, p, P[0])) && near(P.reduce((a, p) => a + Math.abs(x.I[p.id]), 0), Is); if (!inSeries && !inParallel) return null;
  const mode: Mode = inParallel ? 'parallel' : 'series', row = NETWORKS.findIndex((n) => n.mode === mode && n.set.join() === set.join()) + 1; if (!row) return null;
  const V = inParallel ? Math.abs(x.V[P[0].id]) : P.reduce((a, p) => a + Math.abs(x.V[p.id]), 0);
  return { row, meters: near(x.I.ammeter, Is) && near(x.V.voltmeter, V) };
}
/** The notebook row (1-based) this circuit measures, or null when it is not one of the networks or a meter is misplaced. */
export function currentRow(s: NWState): number | null { const b = builtNetwork(s); return b?.meters ? b.row : null; }
/** Current through the ammeter (A) and voltage across the voltmeter (V). */
export function solveNet(s: NWState): { I: number; V: number } { const x = solveCircuit(nwParts(s), s.leads); return { I: x.I.ammeter, V: x.V.voltmeter }; }
/** What each meter's display shows at rest, without last-digit flicker; null when it is not plugged in at both ends. */
export function nwDisplays(s: NWState): { mA: number | null; V: number | null } {
  const { I, V } = solveNet(s), mA = I * 1000 * s.aGain;
  return { mA: plugged(s.leads, 'ammeter.+', 'ammeter.-') ? fix(roundStep(mA, Math.abs(mA) < 19.99 ? 0.01 : 0.1), 2) + 0 : null, V: plugged(s.leads, 'voltmeter.+', 'voltmeter.-') ? fix(roundStep(V * s.vGain, 0.01), 2) + 0 : null };
}
/** Power in each resistor (W). */
export function powers(s: NWState): number[] { const x = solveCircuit(nwParts(s), s.leads); return s.R.map((r, i) => x.I[`R${i + 1}`] ** 2 * r); }
const KEYS = new Set(Array.from({ length: NETWORK_ROWS }, (_, i) => [`V-${i + 1}`, `I-${i + 1}`]).flat());

export function stepNetworks(prev: NWState, action: NWAction): { state: NWState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    const settle = () => {
      let x = solveCircuit(nwParts(s), s.leads);
      if (s.fuseOk && Math.abs(x.I.ammeter) > FUSE_A) { s.fuseOk = false; events.push({ kind: 'notice', text: `Snap: about ${Math.abs(x.I.ammeter).toFixed(1)} A tried to pass through the ammeter and its ${FUSE_A * 1000} mA fuse blew. An ammeter has almost no resistance: it goes in series, never across a component or the supply.` }); x = solveCircuit(nwParts(s), s.leads); }
      if (!s.tripped && Math.abs(x.I.supply) > CUTOUT_A) { s.tripped = true; events.push({ kind: 'notice', text: `Short circuit: more than ${CUTOUT_A} A left the supply, so its cut-out opened. The leads join + to − with almost no resistance in between.` }); }
      if (powers(s).some((p) => p > RATING_W)) { s.overRated = true; events.push({ kind: 'notice', text: `A resistor is getting hot: it is above its ${RATING_W} W rating. Turn the voltage down.` }); }
    };
    const preset = () => { s.leads = presetLeads(s.chosen.flatMap((c, i) => (c ? [i] : [])), s.mode); };
    switch (action.type) {
      case 'plug': case 'unplug': case 'clear-leads': case 'reset-supply': if (rewire(s, action, NW_SOCKETS, s.on, events)) settle(); break;
      case 'replace-fuse': if (s.on) { refuse('Switch off before you open the meter.'); break; } if (s.fuseOk) { refuse('The ammeter fuse is fine.'); break; } s.fuseOk = true; events.push({ kind: 'observation', text: `You fit a new ${FUSE_A * 1000} mA fuse in the ammeter.` }); break;
      case 'toggle': {
        if (s.on) { refuse('Switch off before changing the network.'); break; }
        if (!(action.r >= 0 && action.r <= 2)) { refuse('There are three resistors.'); break; }
        s.chosen[action.r] = !s.chosen[action.r]; preset();
        events.push({ kind: 'observation', text: `${s.chosen[action.r] ? 'You include' : 'You take out'} R${action.r + 1} (marked ${MARKED[action.r]} Ω).` }); break;
      }
      case 'connect': if (s.on) { refuse('Switch off before changing the network.'); break; } s.mode = action.mode; preset(); events.push({ kind: 'observation', text: `You connect the chosen resistors in ${action.mode}.` }); break;
      case 'set-voltage': if (!(action.volts >= 0 && action.volts <= SUPPLY_MAX_V)) { refuse(`Set the supply between 0 and ${SUPPLY_MAX_V} V.`); break; } s.dialV = action.volts; events.push({ kind: 'observation', text: `You set the supply dial to ${action.volts.toFixed(1)} V.` }); settle(); break;
      case 'switch': {
        if (s.on === action.on) { refuse(`The supply is already ${s.on ? 'on' : 'off'}.`); break; }
        if (action.on && !s.leads.length) { refuse('Plug in some leads first.'); break; }
        s.on = action.on; events.push({ kind: 'observation', text: action.on ? 'You switch the supply on.' : 'You switch the supply off.' }); if (action.on) settle(); break;
      }
      case 'read': {
        if (!s.on) { refuse('Switch the supply on first.'); break; }
        const hasV = plugged(s.leads, 'voltmeter.+', 'voltmeter.-'), hasA = plugged(s.leads, 'ammeter.+', 'ammeter.-'); if (!hasV && !hasA) { refuse('Connect a meter first.'); break; }
        const { I, V } = solveNet(s), row = currentRow(s), sg = (v: number) => (v < -1e-6 ? -1 : 1);
        const flick = (v: number, step: number) => fix(sg(v) * Math.max(0, roundStep(Math.abs(v) + step * Math.round(normal(s.rng) * 0.6), step)), 2) + 0;
        const tags = { row: row ?? 0, overRated: powers(s).some((p) => p > RATING_W) };
        if (hasV) measure({ instrument: 'voltmeter', quantity: 'voltage', unit: 'V', trueValue: V, displayedValue: flick(V * s.vGain, 0.01), effects: ['Display 0.01 V', '±1 digit'], tags });
        const fine = Math.abs(I) * 1000 * s.aGain < 19.99; // auto-ranging: the 20 mA range resolves 0.01 mA
        if (hasA) measure({ instrument: 'ammeter', quantity: 'current', unit: 'mA', trueValue: I * 1000, displayedValue: flick(I * 1000 * s.aGain, fine ? 0.01 : 0.1), effects: [fine ? '20 mA range: display 0.01 mA' : '200 mA range: display 0.1 mA', '±1 digit'], tags });
        if (I < -1e-6 || V < -1e-3) events.push({ kind: 'observation', text: 'A minus sign means that meter is connected the wrong way round.' });
        else if (row === null) events.push({ kind: 'observation', text: 'These readings do not belong to a notebook row: check the circuit against the diagram.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
