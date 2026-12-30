// The authoritative ChemLab experiment engine.
// stepLab(pack, state, action) → { state, events } is a pure function of its
// inputs: the same pack, seed and action list always produce the same state.

import { canonical, hash64, roundTo, seedRng, uniform } from './core.ts';
import { solvePH, mixedColour, type AcidBaseMixture, type Colour, type IndicatorId } from './acidbase.ts';
import type { ApparatusFinding, EngineEvent, EquipmentDef, HazardEvent, Instance, LabAction, LabState, Measurement, SoluteDef, SubstanceDef, VesselState } from './types.ts';
import { GAS, PRECIPITATE_INFO, RATE, THERMAL, adiabaticTemp, boylePressure, carbonateRate, electrodePotential, equilibrate, mixTemperature, molarVolumeL, precipitate, relax, thermalStep } from './physics.ts';

// Stays 0.2.0 until the chemlab-attempt Edge Function is redeployed: the state hash includes this
// string, so a client ahead of the server would fail every verification. The one change since 0.2.0
// (pouring crushed ice is refused) is on a path the UI no longer offers.
export const ENGINE_VERSION = 'chemlab-engine/0.2.0';

export interface Pack {
  version: string;
  solutes: Record<string, SoluteDef>;
  substances: Record<string, SubstanceDef>;
  equipment: Record<string, EquipmentDef>;
  hazards: Record<string, Omit<HazardEvent, 'kind'>>;
  experiments: Record<string, {
    id: string; title?: string; mode: 'guided' | 'explore';
    storage: { id: string; equipment: string; stock?: string; location?: 'storage' | { slot: string } }[];
    dataKeys: { key: string }[];
    reactionsShown: { id: string; equation: string }[];
  }>;
}

export function packHash(pack: Pack): string { return hash64(canonical(pack)); }

// Technique-effect magnitudes are Level 3 educational approximations (labelled in the UI).
const TECH = {
  unrinsedBoatLossFraction: 0.015,
  spillFractionNoFunnel: 0.15,
  beakerSwirlLossFraction: 0.01,
  funnelDrainMl: [0.05, 0.15] as [number, number],
  parallaxMlPerUnit: 0.2,
  unmixedFlaskSkew: 0.03,
  rinseVolumeMl: 5,
  dropMl: 0.05,
  thermometerParallaxC: 1.0,
  syringeParallaxMl: 0.5,
  filterRetainsMl: 1.5,
  spitLossPerS: 0.004,
  gasSyringeMaxMl: 100,
  waterMolarMass: 18.02,
  co2MolarMass: 44.01,
};

const emptyVessel = (): VesselState => ({ volumeMl: 0, solutes: {}, solidsG: {}, indicators: [], film: { with: 'none', volumeMl: 0, solutes: {}, indicators: [] }, mixed: true });

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------
export function createLab(pack: Pack, experimentId: string, seed: number): LabState {
  const exp = pack.experiments[experimentId];
  if (!exp) throw new Error(`Unknown experiment ${experimentId}`);
  const rng = seedRng(seed);
  const hidden: Record<string, number> = {};
  const instances: Record<string, Instance> = {};
  for (const item of exp.storage) {
    const eq = pack.equipment[item.equipment];
    if (!eq) throw new Error(`Unknown equipment ${item.equipment}`);
    let calibration = 0;
    if (eq.volumetric) calibration = uniform(rng, -0.6, 0.6) * eq.volumetric.toleranceMl;
    else if (eq.reading) calibration = uniform(rng, -0.5, 0.5) * eq.reading.tolerance;
    const inst: Instance = { id: item.id, equipment: item.equipment, location: item.location && item.location !== 'storage' ? { kind: 'bench', slot: item.location.slot } : { kind: 'storage' }, calibration };
    if (eq.isVessel) inst.vessel = emptyVessel();
    if (item.equipment === 'boyle-apparatus') {
      const p0 = Number(uniform(rng, 86, 101.3).toFixed(1)); const dead = Number(uniform(rng, 1.5, 3.0).toFixed(2));
      hidden['pressure:atm'] = p0; hidden['volume:dead'] = dead;
      inst.plungerMl = 60; inst.gas = { p0kPa: p0, v0Ml: 60 + dead, t0C: THERMAL.roomC, tC: THERMAL.roomC, deadMl: dead };
    }
    if (item.equipment === 'hotplate') inst.power = 0;
    if (item.equipment === 'gas-syringe-100') inst.gasMl = 0;
    if (item.equipment === 'voltmeter') inst.leads = null;
    if (item.stock) {
      const sub = pack.substances[item.stock];
      if (!sub) throw new Error(`Unknown substance ${item.stock}`);
      inst.stock = item.stock;
      const v = inst.vessel!;
      if (sub.form === 'solution' && sub.solution) {
        if ('hiddenRange' in sub.solution) {
          const conc = Number(uniform(rng, sub.solution.hiddenRange[0], sub.solution.hiddenRange[1]).toFixed(4));
          hidden[`conc:${sub.id}`] = conc;
          v.solutes = { [sub.solution.soluteId]: conc };
        } else if ('hiddenChoice' in sub.solution) {
          const k = Math.min(sub.solution.hiddenChoice.length - 1, Math.floor(uniform(rng, 0, sub.solution.hiddenChoice.length)));
          hidden[`choice:${sub.id}`] = k;
          v.solutes = { [sub.solution.hiddenChoice[k]]: sub.solution.conc };
        } else v.solutes = { [sub.solution.soluteId]: sub.solution.conc };
        v.volumeMl = 1000;
      } else if (sub.form === 'water') { v.volumeMl = 500; }
      else if (sub.form === 'indicator') { v.volumeMl = 30; v.indicators = [sub.indicator!]; }
      else if (sub.form === 'solid' || sub.form === 'ice') {
        v.solidsG = { [sub.id]: 500 };
        if (sub.mixture) hidden[`fraction:${sub.id}`] = Number(uniform(rng, sub.mixture.firstFractionRange[0], sub.mixture.firstFractionRange[1]).toFixed(3));
      }
    }
    instances[item.id] = inst;
  }
  // Learner-hidden ground truth is drawn before any action so it never depends on learner behaviour.
  const state: LabState = {
    experimentId, packHash: packHash(pack), engineVersion: ENGINE_VERSION, seed, seq: 0, clockS: 0, rng, instances, held: null, ppe: [], spills: 0,
    hidden, measurements: [], records: [], observations: [], hazardsSeen: [], log: [],
  };
  return state;
}

// ---------------------------------------------------------------------------
// Chemistry views
// ---------------------------------------------------------------------------
export function mixtureOf(pack: Pack, v: VesselState): AcidBaseMixture | null {
  const L = v.volumeMl / 1000;
  const m: AcidBaseMixture = { strongAcidEq: 0, strongBaseEq: 0, weakAcids: [], weakBases: [] };
  if (L <= 0) return null;
  for (const [id, mol] of Object.entries(v.solutes)) {
    const s = pack.solutes[id];
    if (!s) return null;
    const c = mol / L;
    if (s.acidBase.strongAcidEq) m.strongAcidEq += c * s.acidBase.strongAcidEq;
    if (s.acidBase.strongBaseEq) m.strongBaseEq += c * s.acidBase.strongBaseEq;
    if (s.acidBase.weakAcidPKa) m.weakAcids.push({ conc: c, pKa: s.acidBase.weakAcidPKa });
    if (s.acidBase.weakBasePKaH !== undefined) m.weakBases.push({ conc: c, pKaH: s.acidBase.weakBasePKaH });
  }
  return m;
}

export function vesselPH(pack: Pack, v: VesselState): number | null {
  const m = mixtureOf(pack, v);
  return m ? solvePH(m) : null;
}

export interface VesselView {
  volumeMl: number; capacityMl: number; colour: Colour; solidG: number; solidName?: string;
  observation: string; notModelled?: string; toMark?: boolean;
  /** Ice floating in the liquid (g). */
  iceG: number;
  /** Precipitate suspended in the liquid: mass (g) and colour. */
  precipitate?: { g: number; colour: string; rgb: [number, number, number] };
  boiling: boolean; effervescing: boolean;
}

function hasMarble(v: VesselState) { return Object.keys(v.solidsG).some((k) => k in RATE.surface && v.solidsG[k] > 1e-6); }

/** Everything the presentation layer needs to draw a vessel. The UI never computes chemistry. */
export function vesselView(pack: Pack, state: LabState, id: string): VesselView | null {
  const inst = state.instances[id];
  if (!inst?.vessel) return null;
  const v = inst.vessel; const eq = pack.equipment[inst.equipment];
  const solidG = Object.values(v.solidsG).reduce((a, b) => a + b, 0);
  const solidName = Object.keys(v.solidsG)[0] ? pack.substances[Object.keys(v.solidsG)[0]]?.appearance : undefined;
  const iceG = v.iceG ?? 0;
  const boiling = (v.tempC ?? THERMAL.roomC) >= THERMAL.boilingC - 1e-6 && v.volumeMl > 0 && heaterPower(state, id) > 0;
  const effervescing = hasMarble(v) && (v.solutes['HCl'] ?? 0) > 1e-9 && v.volumeMl > 0;
  const base = { iceG, boiling, effervescing };
  const unknown = Object.keys(v.solutes).filter((s) => !pack.solutes[s]);
  if (unknown.length) return { ...base, volumeMl: v.volumeMl, capacityMl: eq.capacityMl ?? 0, colour: { rgb: [200, 200, 200], alpha: 0.3, name: 'unknown' }, solidG, observation: '', notModelled: 'ChemLab does not model this combination.' };
  const pH = vesselPH(pack, v);
  let colour: Colour = { rgb: [220, 235, 245], alpha: 0.18, name: 'colourless' };
  if (pH !== null && v.indicators.length) colour = mixedColour(v.indicators, pH);
  else if (v.volumeMl > 0) {
    for (const [sid, mol] of Object.entries(v.solutes)) {
      const c = pack.solutes[sid]?.colour; if (!c) continue;
      const a = Math.min(0.85, (mol / (v.volumeMl / 1000)) * c.alphaPerMolar);
      if (a > colour.alpha) colour = { rgb: c.rgb, alpha: a, name: a < 0.25 ? `pale ${c.name}` : c.name };
    }
  }
  let ppt: VesselView['precipitate'];
  const pptEntries = Object.entries(v.precipitates ?? {}).filter(([, mol]) => mol > 1e-9);
  if (pptEntries.length) {
    const [pid, mol] = pptEntries.sort((a, b) => b[1] - a[1])[0];
    const info = PRECIPITATE_INFO[pid];
    ppt = { g: pptEntries.reduce((t, [k, m]) => t + m * PRECIPITATE_INFO[k].molarMass, 0), colour: info.colour, rgb: info.rgb };
    if (v.volumeMl > 0) colour = { rgb: info.rgb, alpha: Math.min(0.9, 0.35 + mol * 400), name: `cloudy ${info.colour}` };
  }
  const parts: string[] = [];
  if (v.volumeMl > 0) parts.push(ppt ? `${ppt.colour} precipitate in the liquid` : `${colour.name === 'unknown' ? 'colourless' : colour.name} liquid`);
  if (iceG > 0) parts.push('ice floating in the water');
  if (solidG > 0 && !(v.volumeMl === 0 && ppt)) parts.push(v.volumeMl > 0 ? `${solidName ?? 'solid'} at the bottom` : `${solidName ?? 'solid'}`);
  if (boiling) parts.push('boiling: bubbles of steam rise from the bottom');
  if (effervescing) parts.push('effervescence: bubbles of gas form on the solid');
  let observation = parts.join('; ') || 'empty';
  if (v.unmixedAddition && v.indicators.includes('phenolphthalein') && pH !== null && pH < 8.2) observation += '; pink appears where the drops land, then fades';
  return { ...base, volumeMl: v.volumeMl, capacityMl: eq.capacityMl ?? 0, colour, solidG, solidName, observation, toMark: v.toMark, precipitate: ppt };
}

/** How vigorously gas or steam comes off in a vessel, 0 to 1, for drawing it: the heater's share of its full
 *  power while boiling, or the present rate of the carbonate reaction (1 is 2 mL of gas a second or more). */
export function bubbling(state: LabState, vesselId: string): number {
  const v = state.instances[vesselId]?.vessel; if (!v || v.volumeMl <= 0) return 0;
  const T = v.tempC ?? THERMAL.roomC;
  if (T >= THERMAL.boilingC - 1e-6) return Math.min(1, heaterPower(state, vesselId) / (6 * THERMAL.hotplateWPerSetting));
  const cH = (v.solutes['HCl'] ?? 0) / (v.volumeMl / 1000); let rate = 0; for (const form of Object.keys(RATE.surface)) rate += carbonateRate(form, v.solidsG[form] ?? 0, cH, T);
  return Math.min(1, (rate * molarVolumeL(T, 101.3) * 1000) / 2);
}

/** Power (W) delivered to a vessel standing on a hotplate. */
export function heaterPower(state: LabState, vesselId: string): number {
  const v = state.instances[vesselId]; if (!v || v.location.kind !== 'on-hotplate') return 0;
  const hp = state.instances[v.location.hotplate];
  if (!hp || hp.location.kind !== 'bench') return 0;
  return (hp.power ?? 0) * THERMAL.hotplateWPerSetting;
}

/** Burette scale reading (graduations: 0.00 at the top, 50.00 at the bottom). */
export function buretteTrueReading(pack: Pack, inst: Instance): number {
  const eq = pack.equipment[inst.equipment];
  const k = 1 + inst.calibration / eq.volumetric!.nominalMl;
  return 50 - (inst.vessel!.volumeMl / k);
}

// ---------------------------------------------------------------------------
// Step
// ---------------------------------------------------------------------------
export function stepLab(pack: Pack, prev: LabState, action: LabAction): { state: LabState; events: EngineEvent[] } {
  const state: LabState = structuredClone(prev);
  state.seq += 1;
  const events: EngineEvent[] = [];
  const ctx = new Ctx(pack, state, events);
  try { apply(ctx, action); }
  catch (e) { if (e instanceof Refusal) { events.length = 0; events.push({ kind: 'refused', reason: e.message }); } else throw e; }
  if (events.length === 1 && events[0].kind === 'refused') {
    // A refused action changes nothing except the sequence number and the log.
    const kept: LabState = structuredClone(prev);
    kept.seq = state.seq;
    kept.log.push({ seq: kept.seq, action, events });
    return { state: kept, events };
  }
  state.log.push({ seq: state.seq, action, events });
  return { state, events };
}

class Refusal extends Error {}
function refuse(reason: string): never { throw new Refusal(reason); }

class Ctx {
  constructor(public pack: Pack, public s: LabState, public events: EngineEvent[]) {}
  inst(id: string) { return this.s.instances[id] ?? refuse(`There is no item called ${id}.`); }
  eq(i: Instance) { return this.pack.equipment[i.equipment]; }
  name(i: Instance) { return i.stock ? this.pack.substances[i.stock].name : this.eq(i).name; }
  held() { return this.s.held ? this.inst(this.s.held) : refuse('Your hands are empty.'); }
  hazard(id: string) {
    const h = this.pack.hazards[id];
    this.events.push({ kind: 'hazard', ...h });
    if (!this.s.hazardsSeen.includes(id)) this.s.hazardsSeen.push(id);
  }
  observe(text: string) { this.events.push({ kind: 'observation', text }); this.s.observations.push({ seq: this.s.seq, author: 'engine', text }); }
  reachable(i: Instance) {
    if (i.location.kind === 'storage' || i.location.kind === 'broken') refuse(`${this.name(i)} is not on the bench. Collect it first.`);
  }
  hazardsOf(i: Instance) {
    const subs = new Set<string>();
    if (i.stock) subs.add(i.stock);
    return [...subs].flatMap((s) => this.pack.substances[s].hazards);
  }
  solutesHazardous(v: VesselState) {
    return Object.keys(v.solutes).some((sol) => Object.values(this.pack.substances).some((sub) => ((sub.solution && 'soluteId' in sub.solution && sub.solution.soluteId === sol) || sub.solid?.soluteId === sol) && sub.hazards.some((h) => h === 'corrosive' || h === 'harmful')));
  }
  checkPPE(...items: Instance[]) {
    const risky = items.some((i) => this.hazardsOf(i).some((h) => h === 'corrosive' || h === 'harmful' || h === 'irritant') || (i.vessel && this.solutesHazardous(i.vessel)));
    if (risky && !this.s.ppe.includes('goggles')) this.hazard('HZ-PPE-1');
  }
  buretteAbove(flaskId: string) { const l = this.s.instances[flaskId]?.location; return l?.kind === 'under' ? l.burette : null; }
  thingsUnder(buretteId: string) { return Object.values(this.s.instances).filter((i) => i.location.kind === 'under' && i.location.burette === buretteId); }
  instIn(vesselId: string, equipment: string) { return Object.values(this.s.instances).find((i) => i.equipment === equipment && i.location.kind === 'in-top' && i.location.vessel === vesselId); }
  hazardOnce(id: string, seen: Set<string>) { if (!seen.has(id)) { seen.add(id); this.hazard(id); } }
  funnelIn(vesselId: string) { return Object.values(this.s.instances).find((i) => i.equipment === 'funnel' && i.location.kind === 'in-top' && i.location.vessel === vesselId); }
  isClampedBurette(i: Instance) {
    if (i.location.kind !== 'in-clamp') return false;
    const clamp = this.s.instances[i.location.clamp];
    return clamp?.location.kind === 'on-stand';
  }
  spill(volumeMl: number) { if (volumeMl > 0) { this.s.spills += 1; this.hazard('HZ-SPILL-2'); } }
}

interface Portion { volumeMl: number; solutes: Record<string, number>; indicators: IndicatorId[]; tempC?: number; solidsG?: Record<string, number>; precipitates?: Record<string, number> }

/** Take `vol` mL out of a vessel (homogeneous), returning what was removed. Stock bottles are not depleted below a reserve. */
function withdraw(v: VesselState, vol: number, isStock: boolean, carry?: (substanceId: string) => boolean): Portion {
  const frac = v.volumeMl > 0 ? Math.min(1, vol / v.volumeMl) : 0;
  const part: Portion = { volumeMl: vol, solutes: {}, indicators: [...v.indicators], tempC: v.tempC };
  for (const [k, mol] of Object.entries(v.solutes)) { part.solutes[k] = mol * frac; if (!isStock) v.solutes[k] = mol - mol * frac; }
  if (carry && !isStock) {
    // Suspended fine solids and precipitates go with the liquid in proportion (well-stirred suspension, level 3).
    for (const [k, g] of Object.entries(v.solidsG)) if (carry(k)) { (part.solidsG ??= {})[k] = g * frac; v.solidsG[k] = g - g * frac; if (v.solidsG[k] <= 1e-12) delete v.solidsG[k]; }
    for (const [k, mol] of Object.entries(v.precipitates ?? {})) { (part.precipitates ??= {})[k] = mol * frac; v.precipitates![k] = mol - mol * frac; if (v.precipitates![k] <= 1e-15) delete v.precipitates![k]; }
  }
  if (!isStock) v.volumeMl = Math.max(0, v.volumeMl - vol);
  if (!isStock && v.volumeMl <= 1e-9) { v.volumeMl = 0; v.solutes = {}; v.indicators = []; }
  return part;
}

/** Add liquid to a vessel; the first liquid picks up whatever film the vessel was left with. */
function addLiquid(v: VesselState, part: Portion) {
  if (v.film.volumeMl > 0) {
    v.volumeMl += v.film.volumeMl;
    for (const [k, mol] of Object.entries(v.film.solutes)) v.solutes[k] = (v.solutes[k] ?? 0) + mol;
    for (const ind of v.film.indicators) if (!v.indicators.includes(ind)) v.indicators.push(ind);
    v.film = { with: 'none', volumeMl: 0, solutes: {}, indicators: [] };
  }
  if (part.volumeMl > 0 && (v.tempC !== undefined || part.tempC !== undefined)) {
    v.tempC = mixTemperature(v.volumeMl, v.tempC ?? THERMAL.roomC, part.volumeMl, part.tempC ?? THERMAL.roomC);
    if (Math.abs(v.tempC - THERMAL.roomC) < 1e-9 && !v.iceG) delete v.tempC;
  }
  v.volumeMl += part.volumeMl;
  for (const [k, mol] of Object.entries(part.solutes)) v.solutes[k] = (v.solutes[k] ?? 0) + mol;
  for (const ind of part.indicators) if (!v.indicators.includes(ind)) v.indicators.push(ind);
  for (const [k, g] of Object.entries(part.solidsG ?? {})) v.solidsG[k] = (v.solidsG[k] ?? 0) + g;
  for (const [k, mol] of Object.entries(part.precipitates ?? {})) (v.precipitates ??= {})[k] = (v.precipitates[k] ?? 0) + mol;
}

function sourceLabel(src: Instance): string { return src.stock ?? (Object.keys(src.vessel!.solutes).length ? `solution from ${src.id}` : 'water'); }

function emitReactions(c: Ctx, targetId: string, before: Record<string, number>) {
  const v = c.s.instances[targetId].vessel!;
  const has = (k: string) => (v.solutes[k] ?? 0) > 0;
  const had = (k: string) => (before[k] ?? 0) > 0;
  const pairs: [string, string, string][] = [['H2C2O4', 'NaOH', 'H2C2O4 + 2NaOH → Na2C2O4 + 2H2O'], ['HCl', 'NaOH', 'HCl + NaOH → NaCl + H2O'], ['CH3COOH', 'NaOH', 'CH3COOH + NaOH → CH3COONa + H2O']];
  for (const [a, b, eqn] of pairs) if (has(a) && has(b) && !(had(a) && had(b))) c.events.push({ kind: 'reaction', reaction: `${a}+${b}`, vessel: targetId, equation: eqn });
  const ppt = precipitate(v.solutes, v.precipitates ??= {});
  for (const p of ppt.formed) c.events.push({ kind: 'reaction', reaction: p.id, vessel: targetId, equation: p.equation });
  if (ppt.formed.length) c.observe(`A ${ppt.formed.map((p) => p.precipitate.colour).join(' and ')} precipitate formed.`);
  if (!Object.keys(v.precipitates).length) delete v.precipitates;
  if (ppt.notModelled) c.events.push({ kind: 'not-modelled', vessel: targetId, message: 'ChemLab does not model whether silver sulfate precipitates at these concentrations, so no result is shown for that pair.' });
  if (hasMarble(v) && has('HCl') && !had('HCl')) c.events.push({ kind: 'reaction', reaction: 'caco3-hcl', vessel: targetId, equation: 'CaCO3 + 2HCl → CaCl2 + H2O + CO2' });
  const unknown = Object.keys(v.solutes).filter((k) => !c.pack.solutes[k]);
  if (unknown.length) c.events.push({ kind: 'not-modelled', vessel: targetId, message: 'ChemLab does not model this combination, so no result is shown.' });
}

function overflow(c: Ctx, target: Instance) {
  const cap = c.eq(target).capacityMl ?? Infinity;
  const v = target.vessel!;
  if (v.volumeMl > cap) { const extra = v.volumeMl - cap; withdraw(v, extra, false); c.hazard('HZ-OVERFLOW-1'); c.spill(extra); }
}

function apply(c: Ctx, a: LabAction): void {
  const s = c.s;
  switch (a.type) {
    case 'take': {
      if (s.held) refuse('Your hand is full. Put down what you are holding first.');
      const i = c.inst(a.instance);
      if (i.location.kind === 'broken') refuse(`${c.name(i)} is broken.`);
      if (i.location.kind === 'worn') refuse('You are wearing that.');
      if (i.equipment === 'balance') refuse('The balance stays on the bench.');
      if (i.equipment === 'boyle-apparatus') refuse('The Boyle\'s law apparatus stays clamped on the bench.');
      const dependants = Object.values(s.instances).filter((o) => (o.location.kind === 'on-stand' && o.location.stand === i.id) || (o.location.kind === 'in-clamp' && o.location.clamp === i.id) || (o.location.kind === 'under' && o.location.burette === i.id) || (o.location.kind === 'on-hotplate' && o.location.hotplate === i.id) || (o.location.kind === 'bridge' && (o.location.a === i.id || o.location.b === i.id)));
      if (dependants.some((d) => d.location.kind !== 'under')) refuse(`Detach what is attached to the ${c.eq(i).name.toLowerCase()} first.`);
      if ((i.vessel?.tempC ?? THERMAL.roomC) > 50) c.hazard('HZ-HOT-1');
      for (const d of dependants) d.location = { kind: 'bench', slot: 'B4' };
      i.location = { kind: 'hand' }; s.held = i.id; return;
    }
    case 'put': {
      const i = c.held();
      const count = Object.values(s.instances).filter((o) => o.location.kind === 'bench' && o.location.slot === a.slot).length;
      if (count >= 4) refuse('That part of the bench is full.');
      i.location = { kind: 'bench', slot: a.slot }; s.held = null; return;
    }
    case 'return': { const i = c.held(); i.location = { kind: 'storage' }; s.held = null; return; }
    case 'attach': {
      const h = c.held(); const t = c.inst(a.target); c.reachable(t);
      const he = h.equipment, te = t.equipment;
      const benchVessel = h.vessel && !h.stock && c.eq(h).freeStanding;
      if (te === 'balance') {
        if (!benchVessel) refuse('Only a weighing boat or a container that stands on its own goes on the balance pan.');
        h.location = { kind: 'on-balance', balance: t.id };
      } else if (te === 'hotplate') {
        if (!benchVessel || he === 'weighing-boat' || he === 'test-tube') refuse('Heat liquids on the hotplate in a beaker, conical flask or evaporating basin.');
        if (Object.values(s.instances).some((o) => o.location.kind === 'on-hotplate' && o.location.hotplate === t.id)) refuse('Something is already on the hotplate.');
        h.location = { kind: 'on-hotplate', hotplate: t.id };
      } else if (he === 'thermometer') {
        if (!t.vessel || t.stock) refuse('Put the thermometer into the vessel you are heating or measuring.');
        if (c.instIn(t.id, 'thermometer')) refuse('There is already a thermometer in it.');
        h.location = { kind: 'in-top', vessel: t.id };
      } else if (he === 'gas-syringe-100') {
        if (te !== 'conical-flask-250') refuse('The gas syringe connects through a bung and delivery tube to a conical flask.');
        if (c.instIn(t.id, 'gas-syringe-100')) refuse('A gas syringe is already connected.');
        h.location = { kind: 'in-top', vessel: t.id };
      } else if (he === 'filter-funnel') {
        if (!['conical-flask-250', 'beaker-100', 'beaker-250', 'evaporating-basin'].includes(te)) refuse('Rest the filter funnel in a conical flask, beaker or evaporating basin to collect the filtrate.');
        if (c.instIn(t.id, 'filter-funnel') || c.funnelIn(t.id)) refuse('There is already a funnel there.');
        h.location = { kind: 'in-top', vessel: t.id };
      } else if (he === 'zinc-electrode' || he === 'copper-electrode') {
        if (!t.vessel || t.stock || !['beaker-100', 'beaker-250'].includes(te)) refuse('Stand the electrode in a beaker of electrolyte.');
        if (Object.values(s.instances).some((o) => o.location.kind === 'in-top' && o.location.vessel === t.id && (o.equipment === 'zinc-electrode' || o.equipment === 'copper-electrode'))) refuse('This beaker already has an electrode. A half-cell has one electrode.');
        h.location = { kind: 'in-top', vessel: t.id };
        if (he === 'zinc-electrode' && (t.vessel.solutes['CuSO4'] ?? 0) > 0) c.events.push({ kind: 'not-modelled', vessel: t.id, message: 'Zinc in copper(II) sulfate reacts directly (copper deposits on the zinc). ChemLab does not model this displacement yet; set up each metal in a solution of its own ions.' });
      } else if (he === 'salt-bridge') {
        refuse('Choose the two beakers the salt bridge should connect.');
      } else if (he === 'burette-clamp') {
        if (te !== 'retort-stand') refuse('A burette clamp fixes onto the rod of a retort stand.');
        if (Object.values(s.instances).some((o) => o.location.kind === 'on-stand' && o.location.stand === t.id)) refuse('This stand already has a clamp.');
        h.location = { kind: 'on-stand', stand: t.id };
      } else if (he === 'burette-50') {
        if (te === 'retort-stand') refuse('A burette cannot be fixed straight onto the rod. It needs a burette clamp.');
        if (te !== 'burette-clamp') refuse('A burette is held upright by a burette clamp.');
        if (t.location.kind !== 'on-stand') refuse('Fix the clamp to the retort stand first.');
        if (Object.values(s.instances).some((o) => o.location.kind === 'in-clamp' && o.location.clamp === t.id)) refuse('The clamp is already holding a burette.');
        h.location = { kind: 'in-clamp', clamp: t.id };
      } else if (he === 'funnel') {
        if (!['burette-50', 'volumetric-flask-250', 'conical-flask-250'].includes(te)) refuse('The funnel rests in a narrow opening such as a burette or a flask neck.');
        if (c.funnelIn(t.id)) refuse('There is already a funnel there.');
        h.location = { kind: 'in-top', vessel: t.id };
      } else if (['conical-flask-250', 'beaker-100', 'beaker-250', 'white-tile'].includes(he)) {
        let burette: Instance | undefined;
        if (te === 'burette-50') burette = t;
        else if (te === 'retort-stand' || te === 'burette-clamp') {
          const clamp = te === 'burette-clamp' ? t : Object.values(s.instances).find((o) => o.location.kind === 'on-stand' && o.location.stand === t.id);
          burette = clamp && Object.values(s.instances).find((o) => o.location.kind === 'in-clamp' && o.location.clamp === clamp.id);
        }
        if (!burette || !c.isClampedBurette(burette)) refuse('Place this under a burette that is clamped to a stand.');
        if (he !== 'white-tile' && c.thingsUnder(burette!.id).some((o) => o.equipment !== 'white-tile')) refuse('Something is already under the burette.');
        h.location = { kind: 'under', burette: burette!.id };
      } else if (he === 'ph-meter') {
        if (!t.vessel) refuse('Put the pH probe into a vessel containing liquid.');
        h.location = { kind: 'in-top', vessel: t.id };
      } else if (he === 'weighing-boat') {
        if (te !== 'balance') refuse('Put the weighing boat on the balance pan.');
        h.location = { kind: 'on-balance', balance: t.id };
      } else if (he === 'pipette-25') {
        refuse('A pipette is not attached to anything. Use it to fill from or deliver into a vessel.');
      } else refuse(`The ${c.eq(h).name.toLowerCase()} does not attach to the ${c.eq(t).name.toLowerCase()}.`);
      s.held = null; return;
    }
    case 'detach': {
      if (s.held) refuse('Your hand is full.');
      const i = c.inst(a.instance);
      if (!['on-stand', 'in-clamp', 'under', 'in-top', 'on-balance', 'on-hotplate', 'bridge'].includes(i.location.kind)) refuse('That is not attached to anything.');
      if ((i.vessel?.tempC ?? THERMAL.roomC) > 50) c.hazard('HZ-HOT-1');
      if (Object.values(s.instances).some((o) => o.location.kind === 'bridge' && (o.location.a === i.id || o.location.b === i.id))) refuse('Lift out the salt bridge first.');
      for (const m of Object.values(s.instances)) if (m.leads && (m.leads.red === i.id || m.leads.black === i.id) && i.location.kind === 'in-top') m.leads = null;
      if (i.equipment === 'gas-syringe-100' && (i.gasMl ?? 0) > 0) { i.gasMl = 0; c.observe('Disconnected the gas syringe and pushed the plunger back to zero.'); }
      if (Object.values(s.instances).some((o) => o.location.kind === 'in-clamp' && o.location.clamp === i.id)) refuse('Remove the burette from the clamp first.');
      i.location = { kind: 'hand' }; s.held = i.id; return;
    }
    case 'pour': {
      const src = c.held(); const dst = c.inst(a.to); c.reachable(dst);
      if (!src.vessel || src.equipment === 'pipette-25' || src.equipment === 'burette-50') refuse('You can only pour from a bottle, beaker, flask or cylinder.');
      if (!dst.vessel) refuse(`You cannot pour into the ${c.eq(dst).name.toLowerCase()}.`);
      if (a.volumeMl <= 0 || a.volumeMl > 500) refuse('Choose a volume between 0 and 500 mL.');
      if (src.vessel.volumeMl + 1e-9 < a.volumeMl && !src.stock) refuse('There is not that much liquid to pour.');
      if (src.stock && c.pack.substances[src.stock].form === 'solid') refuse('Solids are transferred with a spatula, not poured.');
      // Crushed ice is a solid too: pouring it must not turn into room-temperature liquid water.
      if (src.stock && c.pack.substances[src.stock].form === 'ice') refuse('Crushed ice is a solid: scoop it into the beaker instead of pouring it.');
      if (src.stock && c.pack.substances[src.stock].form === 'metal') refuse('A metal is a solid and cannot be poured.');
      if (src.stock && c.pack.substances[src.stock].form === 'indicator') refuse('Indicators are added drop by drop.');
      c.checkPPE(src, dst);
      if (dst.equipment === 'burette-50' && !c.isClampedBurette(dst)) {
        c.hazard('HZ-GLASS-1');
        dst.location = { kind: 'broken' }; if (s.held === dst.id) s.held = null;
        withdraw(src.vessel, Math.min(a.volumeMl, src.vessel.volumeMl), !!src.stock); c.spill(a.volumeMl); return;
      }
      const part = withdraw(src.vessel, a.volumeMl, !!src.stock, (k) => !!c.pack.substances[k]?.suspends);
      if (dst.equipment === 'filter-funnel' && dst.location.kind === 'in-top') { filterInto(c, dst, c.inst(dst.location.vessel), part); return; }
      const filter = c.instIn(dst.id, 'filter-funnel');
      if (filter) { filterInto(c, filter, dst, part); return; }
      const narrow = ['burette-50', 'volumetric-flask-250'].includes(dst.equipment);
      if (narrow && !c.funnelIn(dst.id)) {
        c.hazard('HZ-SPILL-1');
        const lost = part.volumeMl * TECH.spillFractionNoFunnel;
        const f = 1 - TECH.spillFractionNoFunnel;
        part.volumeMl *= f; for (const k of Object.keys(part.solutes)) part.solutes[k] *= f;
        c.spill(lost);
      }
      const before = { ...dst.vessel.solutes };
      addLiquid(dst.vessel, part);
      dst.vessel.mixed = dst.equipment === 'beaker-100' || dst.equipment === 'beaker-250';
      if (dst.equipment === 'volumetric-flask-250') dst.vessel.toMark = false;
      emitReactions(c, dst.id, before); overflow(c, dst); return;
    }
    case 'rinse': {
      const v = c.inst(a.vessel); const src = c.inst(a.with); c.reachable(v); c.reachable(src);
      if (!v.vessel || !src.vessel) refuse('Rinse a vessel using liquid from a bottle, wash bottle or beaker.');
      if (src.vessel.volumeMl < TECH.rinseVolumeMl && !src.stock) refuse('There is not enough liquid to rinse with.');
      if (src.stock && c.pack.substances[src.stock].form !== 'solution' && c.pack.substances[src.stock].form !== 'water') refuse('Rinse with water or with a solution.');
      if (v.location.kind === 'in-clamp' && c.funnelIn(v.id) === undefined && v.equipment === 'burette-50') { /* rinsing a clamped burette needs a funnel or careful pouring; allowed */ }
      c.checkPPE(src, v);
      const film = c.eq(v).volumetric?.residualFilmMl ?? 0.3;
      const part = withdraw(src.vessel, TECH.rinseVolumeMl, !!src.stock);
      const frac = film / TECH.rinseVolumeMl;
      v.vessel.volumeMl = 0; v.vessel.solutes = {}; v.vessel.indicators = []; v.vessel.solidsG = {}; v.vessel.toMark = false;
      delete v.vessel.tempC; delete v.vessel.iceG; delete v.vessel.precipitates;
      v.vessel.film = { with: sourceLabel(src), volumeMl: film, solutes: Object.fromEntries(Object.entries(part.solutes).map(([k, m]) => [k, m * frac])), indicators: part.indicators };
      v.vessel.mixed = true;
      c.observe(`Rinsed the ${c.eq(v).name.toLowerCase()} with ${src.stock ? c.pack.substances[src.stock].name.toLowerCase() : 'the liquid in ' + c.eq(src).name.toLowerCase()}; rinsings discarded.`);
      return;
    }
    case 'pipette-fill': {
      const p = c.held(); if (p.equipment !== 'pipette-25') refuse('You need to be holding the pipette.');
      const src = c.inst(a.from); c.reachable(src);
      if (!src.vessel) refuse('Fill the pipette from a vessel containing liquid.');
      if (src.equipment === 'burette-50') refuse('Fill the pipette from a beaker, flask or bottle.');
      if (p.pipetteLoaded) refuse('The pipette is already filled. Deliver it first.');
      const eq = c.eq(p); const V = eq.volumetric!.nominalMl + p.calibration;
      if (!src.stock && src.vessel.volumeMl < V + 2) refuse('There is not enough liquid to fill the pipette to the mark.');
      c.checkPPE(src);
      const film = p.vessel!.film;
      const drawn = withdraw(src.vessel, V - film.volumeMl, !!src.stock);
      if (src.equipment === 'volumetric-flask-250' && !src.vessel.mixed) {
        const skew = 1 + uniform(s.rng, -TECH.unmixedFlaskSkew, TECH.unmixedFlaskSkew);
        for (const k of Object.keys(drawn.solutes)) drawn.solutes[k] *= skew;
      }
      p.vessel = { ...emptyVessel(), film: { with: 'none', volumeMl: 0, solutes: {}, indicators: [] } };
      p.vessel.volumeMl = V;
      for (const [k, m] of Object.entries(drawn.solutes)) p.vessel.solutes[k] = m + (film.solutes[k] ?? 0);
      for (const [k, m] of Object.entries(film.solutes)) if (!(k in p.vessel.solutes)) p.vessel.solutes[k] = m;
      p.vessel.indicators = [...new Set([...drawn.indicators, ...film.indicators])];
      p.pipetteLoaded = true; return;
    }
    case 'pipette-deliver': {
      const p = c.held(); if (p.equipment !== 'pipette-25' || !p.pipetteLoaded) refuse('Fill the pipette to the mark first.');
      const dst = c.inst(a.to); c.reachable(dst);
      if (!dst.vessel) refuse('Deliver into a vessel.');
      const eq = c.eq(p); const residual = eq.volumetric!.residualFilmMl;
      const part = { volumeMl: p.vessel!.volumeMl, solutes: { ...p.vessel!.solutes }, indicators: [...p.vessel!.indicators] };
      const frac = residual / Math.max(part.volumeMl, 1e-9);
      const before = { ...dst.vessel.solutes };
      addLiquid(dst.vessel, part);
      dst.vessel.mixed = false;
      p.vessel = emptyVessel();
      p.vessel.film = { with: 'aliquot', volumeMl: residual, solutes: Object.fromEntries(Object.entries(part.solutes).map(([k, m]) => [k, m * frac])), indicators: part.indicators };
      p.pipetteLoaded = false;
      emitReactions(c, dst.id, before); overflow(c, dst); return;
    }
    case 'add-indicator': {
      const bottle = c.inst(a.indicator); const dst = c.inst(a.to); c.reachable(bottle); c.reachable(dst);
      const sub = bottle.stock ? c.pack.substances[bottle.stock] : undefined;
      if (!sub || sub.form !== 'indicator') refuse('Choose an indicator bottle.');
      if (!dst.vessel) refuse('Add indicator to a vessel containing liquid.');
      if (a.drops < 1 || a.drops > 10) refuse('Add between 1 and 10 drops.');
      if (dst.equipment === 'burette-50') refuse('Indicator goes in the flask, not in the burette.');
      if (dst.vessel.volumeMl === 0) c.observe('The indicator was added to an empty vessel; it will mix in when liquid is added.');
      dst.vessel.volumeMl += a.drops * TECH.dropMl;
      if (!dst.vessel.indicators.includes(sub.indicator!)) dst.vessel.indicators.push(sub.indicator!);
      return;
    }
    case 'burette-run':
    case 'burette-drop': {
      const b = c.inst(a.burette);
      if (b.equipment !== 'burette-50') refuse('That is not a burette.');
      if (!c.isClampedBurette(b)) refuse('The burette must be clamped upright before the tap is used.');
      const eq = c.eq(b); const k = 1 + b.calibration / eq.volumetric!.nominalMl;
      const scaleMl = a.type === 'burette-drop' ? TECH.dropMl : a.volumeMl;
      if (scaleMl <= 0 || scaleMl > 50) refuse('Choose a volume between 0 and 50 mL.');
      const deliverMl = Math.min(scaleMl * k, b.vessel!.volumeMl);
      if (deliverMl <= 0) refuse('The burette is empty.');
      if (c.funnelIn(b.id)) { /* liquid in the funnel keeps draining: handled at reading time */ }
      const part = withdraw(b.vessel!, deliverMl, false);
      const target = c.thingsUnder(b.id).find((o) => o.vessel);
      if (!target) { c.hazard('HZ-NOTARGET-1'); c.spill(deliverMl); return; }
      c.checkPPE(b);
      const before = { ...target.vessel!.solutes };
      addLiquid(target.vessel!, part);
      target.vessel!.mixed = false; target.vessel!.unmixedAddition = true;
      emitReactions(c, target.id, before); overflow(c, target); return;
    }
    case 'swirl': {
      const v = c.inst(a.vessel); c.reachable(v);
      if (!v.vessel) refuse('Only vessels can be swirled.');
      if (v.equipment === 'volumetric-flask-250') refuse('Stopper the volumetric flask and invert it to mix.');
      if (v.location.kind === 'on-hotplate' || v.equipment === 'evaporating-basin') {
        c.observe('Stirred with a glass rod.');
        v.vessel.mixed = true; v.vessel.unmixedAddition = false; dissolve(c, v); return;
      }
      if ((v.equipment === 'beaker-100' || v.equipment === 'beaker-250') && v.vessel.volumeMl > 0) {
        const lost = v.vessel.volumeMl * TECH.beakerSwirlLossFraction; withdraw(v.vessel, lost, false);
        c.observe('Some liquid splashed out of the beaker while swirling.');
      }
      v.vessel.mixed = true; v.vessel.unmixedAddition = false; dissolve(c, v); return;
    }
    case 'stir': {
      const v = c.inst(a.vessel); c.reachable(v);
      if (!v.vessel || v.stock) refuse('Stir the contents of a beaker, basin or test tube.');
      if (['burette-50', 'pipette-25', 'volumetric-flask-250'].includes(v.equipment)) refuse('A glass rod does not fit; this vessel is mixed in another way.');
      v.vessel.mixed = true; v.vessel.unmixedAddition = false; dissolve(c, v); equilibrateIce(v.vessel);
      return;
    }
    case 'tare': {
      const bal = c.inst(a.balance); if (bal.equipment !== 'balance') refuse('Only the balance can be tared.');
      bal.tareG = panMass(c.pack, c.s, bal.id); return;
    }
    case 'add-solid': {
      const jar = c.inst(a.substance); const to = c.inst(a.to); c.reachable(jar); c.reachable(to);
      const sub = jar.stock ? c.pack.substances[jar.stock] : undefined;
      if (!sub || (sub.form !== 'solid' && sub.form !== 'ice')) refuse('Use the spatula with a solid reagent jar.');
      if (!to.vessel || to.stock) refuse('Put the solid into a weighing boat or vessel.');
      if (sub.form === 'ice') {
        if (a.grams <= 0 || a.grams > 200) refuse('Scoop between 1 g and 200 g of ice at a time.');
        if (to.vessel.volumeMl === 0 && !to.vessel.iceG) to.vessel.tempC = THERMAL.meltingC;
        to.vessel.iceG = (to.vessel.iceG ?? 0) + a.grams;
        equilibrateIce(to.vessel);
        return;
      }
      if (a.grams <= 0 || a.grams > 20) refuse('Add between 0.01 g and 20 g at a time.');
      c.checkPPE(jar);
      const parts: [string, number][] = sub.mixture
        ? [[sub.mixture.first, a.grams * s.hidden[`fraction:${sub.id}`]], [sub.mixture.second, a.grams * (1 - s.hidden[`fraction:${sub.id}`])]]
        : [[sub.id, a.grams]];
      const hadMarble = hasMarble(to.vessel);
      for (const [id, g] of parts) to.vessel.solidsG[id] = (to.vessel.solidsG[id] ?? 0) + g;
      if (!hadMarble && hasMarble(to.vessel) && (to.vessel.solutes['HCl'] ?? 0) > 0) c.events.push({ kind: 'reaction', reaction: 'caco3-hcl', vessel: to.id, equation: 'CaCO3 + 2HCl → CaCl2 + H2O + CO2' });
      return;
    }
    case 'transfer-solid': {
      const from = c.inst(a.from); const to = c.inst(a.to); c.reachable(to);
      if (!from.vessel || !to.vessel) refuse('Transfer solid between vessels.');
      const total = Object.values(from.vessel.solidsG).reduce((x, y) => x + y, 0);
      if (total <= 0) refuse('There is no solid to transfer.');
      if (['volumetric-flask-250', 'burette-50'].includes(to.equipment) && !c.funnelIn(to.id)) refuse('Use a funnel to transfer solid into a narrow neck.');
      for (const [id, g] of Object.entries(from.vessel.solidsG)) {
        const moved = a.rinseIn ? g : g * (1 - TECH.unrinsedBoatLossFraction);
        to.vessel.solidsG[id] = (to.vessel.solidsG[id] ?? 0) + moved;
        if (a.rinseIn) delete from.vessel.solidsG[id]; else from.vessel.solidsG[id] = g - moved;
      }
      if (a.rinseIn) { to.vessel.volumeMl += 10; c.observe('Rinsed the weighing boat and funnel into the flask with distilled water.'); }
      else c.observe('Some solid was left behind in the weighing boat.');
      dissolve(c, to); to.vessel.mixed = false; return;
    }
    case 'make-up': {
      const f = c.inst(a.flask); c.reachable(f);
      if (f.equipment !== 'volumetric-flask-250') refuse('Only a volumetric flask is made up to a calibration mark.');
      if (c.funnelIn(f.id)) refuse('Remove the funnel before making up to the mark.');
      const target = 250 + f.calibration;
      const v = f.vessel!;
      if (v.volumeMl + v.film.volumeMl > target) refuse('The flask is already above the mark.');
      if (v.film.volumeMl > 0) addLiquid(v, { volumeMl: 0, solutes: {}, indicators: [] });
      v.volumeMl = target; dissolve(c, f);
      v.toMark = true; v.mixed = false;
      c.observe('Distilled water added until the bottom of the meniscus sits on the mark.');
      return;
    }
    case 'invert': {
      const f = c.inst(a.flask); c.reachable(f);
      if (f.equipment !== 'volumetric-flask-250') refuse('Only a stoppered volumetric flask is inverted to mix.');
      f.vessel!.mixed = true; f.vessel!.unmixedAddition = false; c.observe('Stoppered and inverted the flask several times to mix.'); return;
    }
    case 'read': {
      const i = c.inst(a.instrument); c.reachable(i);
      const eq = c.eq(i);
      if (!eq.reading) refuse('That item has no scale to read.');
      if (a.eyeOffset < -1 || a.eyeOffset > 1) refuse('Eye position out of range.');
      let trueValue = 0; const effects: Measurement['effects'] = [];
      if (i.equipment === 'burette-50') {
        trueValue = buretteTrueReading(c.pack, i);
        const parallax = a.eyeOffset * TECH.parallaxMlPerUnit;
        if (Math.abs(parallax) > 1e-9) effects.push({ source: 'parallax', delta: parallax, note: a.eyeOffset > 0 ? 'eye above the meniscus: reading too high' : 'eye below the meniscus: reading too low' });
        const funnel = c.funnelIn(i.id);
        if (funnel) {
          c.hazard('HZ-FILL-1');
          const drain = uniform(c.s.rng, TECH.funnelDrainMl[0], TECH.funnelDrainMl[1]);
          addLiquid(i.vessel!, { volumeMl: drain, solutes: scaledSolutes(i.vessel!, drain), indicators: [] });
          effects.push({ source: 'technique', delta: 0, note: `funnel left in: about ${drain.toFixed(2)} mL drained in after this reading` });
        }
        const displayed = roundTo(trueValue + parallax, eq.reading.resolution);
        effects.unshift({ source: 'resolution', delta: displayed - (trueValue + parallax), note: `scale read to ${eq.reading.resolution} mL` });
        pushMeasurement(c, i.id, 'burette reading', 'mL', trueValue, displayed, effects);
      } else if (i.equipment === 'balance') {
        const gross = panMass(c.pack, c.s, i.id);
        if (gross > (eq.maxG ?? Infinity)) refuse(`The balance shows "Err": the load is over its ${eq.maxG} g capacity.`);
        const net = gross - (i.tareG ?? 0);
        trueValue = net;
        const withCal = net + i.calibration;
        const displayed = roundTo(withCal, eq.reading.resolution);
        effects.push({ source: 'calibration', delta: i.calibration, note: 'balance calibration within tolerance' }, { source: 'resolution', delta: displayed - withCal, note: 'display to 0.01 g' });
        pushMeasurement(c, i.id, 'mass', 'g', trueValue, displayed, effects);
      } else if (i.equipment === 'ph-meter') {
        if (i.location.kind !== 'in-top') refuse('Put the pH probe into the solution first.');
        const v = c.inst(i.location.vessel).vessel!;
        const pH = vesselPH(c.pack, v);
        if (pH === null) refuse('The probe is not in any liquid.');
        if (!v.mixed) c.observe('The reading is drifting: swirl the solution first for a steady value.');
        const withCal = pH! + i.calibration;
        const displayed = roundTo(withCal, eq.reading.resolution);
        effects.push({ source: 'calibration', delta: i.calibration, note: 'meter calibration within ±0.02' }, { source: 'resolution', delta: displayed - withCal, note: 'display to 0.01' });
        pushMeasurement(c, i.id, 'pH', 'pH', pH!, displayed, effects);
      } else readOther(c, i, eq, a.eyeOffset);
      return;
    }
    case 'record': {
      const exp = c.pack.experiments[s.experimentId];
      if (!exp.dataKeys.some((d) => d.key === a.key)) refuse('That is not a field in the results table.');
      if (!Number.isFinite(a.value)) refuse('Enter a number.');
      if (a.corrects !== undefined && !s.records.some((r) => r.seq === a.corrects && r.key === a.key)) refuse('The value being corrected was not found.');
      if (a.corrects === undefined && s.records.some((r) => r.key === a.key)) refuse('That value is already recorded. Record a correction instead; the original is kept.');
      s.records.push({ key: a.key, value: a.value, seq: s.seq, corrects: a.corrects }); return;
    }
    case 'wear': {
      const id = a.ppe === 'coat' ? 'lab-coat' : a.ppe;
      const item = Object.values(s.instances).find((i) => i.equipment === id && i.location.kind !== 'worn' && i.location.kind !== 'broken');
      if (!item) refuse('There is none available.');
      if (s.held === item!.id) s.held = null;
      item!.location = { kind: 'worn' };
      if (!s.ppe.includes(a.ppe)) s.ppe.push(a.ppe); return;
    }
    case 'dispose': {
      const v = c.inst(a.vessel); c.reachable(v);
      if (!v.vessel || v.stock) refuse('Choose a vessel you have used.');
      const vol = v.vessel.volumeMl;
      const residue = { ...v.vessel.solutes };
      v.vessel.film = { with: 'used', volumeMl: Math.min(vol, c.eq(v).volumetric?.residualFilmMl ?? 0.3), solutes: Object.fromEntries(Object.entries(residue).map(([k, m]) => [k, vol > 0 ? m * Math.min(1, (c.eq(v).volumetric?.residualFilmMl ?? 0.3) / vol) : 0])), indicators: [...v.vessel.indicators] };
      v.vessel.volumeMl = 0; v.vessel.solutes = {}; v.vessel.indicators = []; v.vessel.solidsG = {}; v.vessel.toMark = false; v.vessel.mixed = true; v.vessel.unmixedAddition = false;
      delete v.vessel.tempC; delete v.vessel.iceG; delete v.vessel.precipitates;
      if (v.gasMl !== undefined) v.gasMl = 0;
      c.observe(a.route === 'sink-with-water' ? 'Dilute solution poured down the sink with plenty of running water.' : 'Contents poured into the labelled waste container.');
      return;
    }
    case 'clean-spill': { if (s.spills === 0) refuse('There is no spill to clean.'); s.spills = 0; c.observe('Spill cleaned with the spill kit and the bench wiped down.'); return; }
    case 'observe': {
      const text = a.text.trim(); if (!text || text.length > 1000) refuse('Write an observation of up to 1000 characters.');
      s.observations.push({ seq: s.seq, author: 'learner', text }); return;
    }
    case 'check-apparatus': { c.events.push({ kind: 'apparatus', findings: validateSetup(c.pack, s) }); return; }
    case 'wait': {
      if (!(a.seconds >= 1 && a.seconds <= 1800)) refuse('Wait between 1 second and 30 minutes.');
      advance(c, Math.round(a.seconds)); return;
    }
    case 'hotplate': {
      const hp = c.inst(a.instrument); c.reachable(hp);
      if (hp.equipment !== 'hotplate') refuse('That is not a hotplate.');
      if (hp.location.kind !== 'bench') refuse('Put the hotplate on the bench first.');
      if (!Number.isInteger(a.setting) || a.setting < 0 || a.setting > 6) refuse('The dial goes from 0 (off) to 6.');
      hp.power = a.setting; return;
    }
    case 'start-timer': {
      const t = c.inst(a.instrument); c.reachable(t);
      if (t.equipment !== 'stopwatch') refuse('That is not a stopwatch.');
      t.timerStartS = s.clockS; return;
    }
    case 'set-syringe': {
      const b = c.inst(a.instrument); c.reachable(b);
      if (b.equipment !== 'boyle-apparatus' || !b.gas) refuse('Only the Boyle\'s law apparatus has a plunger to set.');
      if (!(a.volumeMl >= 20 && a.volumeMl <= 60)) refuse('The plunger moves between the 20 mL and 60 mL marks.');
      const g = b.gas!;
      g.tC = adiabaticTemp(g.tC, b.plungerMl! + g.deadMl, a.volumeMl + g.deadMl);
      b.plungerMl = a.volumeMl; return;
    }
    case 'bridge': {
      const sb = c.held(); if (sb.equipment !== 'salt-bridge') refuse('You need to be holding the salt bridge.');
      const va = c.inst(a.a), vb = c.inst(a.b); c.reachable(va); c.reachable(vb);
      if (va.id === vb.id) refuse('A salt bridge connects two different beakers.');
      if (!va.vessel || !vb.vessel || va.vessel.volumeMl < 10 || vb.vessel.volumeMl < 10) refuse('Both ends of the salt bridge must dip into a solution.');
      const slotOf = (i: Instance) => (i.location.kind === 'bench' ? i.location.slot : null);
      if (!slotOf(va) || slotOf(va) !== slotOf(vb)) refuse('Stand the two beakers side by side in the same bench area first; the salt bridge is short.');
      sb.location = { kind: 'bridge', a: va.id, b: vb.id }; s.held = null; return;
    }
    case 'connect': {
      const m = c.inst(a.meter); c.reachable(m);
      if (m.equipment !== 'voltmeter') refuse('Leads connect to the voltmeter.');
      const r = c.inst(a.red), k = c.inst(a.black);
      for (const e of [r, k]) if (e.equipment !== 'zinc-electrode' && e.equipment !== 'copper-electrode') refuse('Clip the leads to the metal electrodes.');
      if (r.id === k.id) refuse('Each lead goes to a different electrode.');
      m.leads = { red: r.id, black: k.id }; return;
    }
    case 'disconnect': {
      const m = c.inst(a.meter); if (m.equipment !== 'voltmeter' || !m.leads) refuse('Nothing is connected.');
      m.leads = null; return;
    }
    case 'dry': {
      const v = c.inst(a.vessel); c.reachable(v);
      if (!v.vessel || v.stock) refuse('Choose a vessel or filter paper with a wet residue.');
      if (v.vessel.volumeMl <= 0 && !v.vessel.iceG) refuse('It is already dry.');
      v.vessel.volumeMl = 0; delete v.vessel.iceG; delete v.vessel.tempC;
      crystallise(c, v.vessel, true);
      c.observe(`The ${c.eq(v).name.toLowerCase()} was left in the drying oven until completely dry (simulated; clock not advanced).`);
      return;
    }
  }
}

function scaledSolutes(v: VesselState, addMl: number) {
  if (v.volumeMl <= 0) return {};
  return Object.fromEntries(Object.entries(v.solutes).map(([k, m]) => [k, (m / v.volumeMl) * addMl]));
}

function dissolve(c: Ctx, inst: Instance) {
  const v = inst.vessel!;
  if (v.volumeMl <= 0) return;
  for (const [id, g] of Object.entries(v.solidsG)) {
    const sub = c.pack.substances[id];
    if (!sub?.solid) continue;
    const sol = c.pack.solutes[sub.solid.soluteId];
    let dg = g;
    if (sol?.crystal) {
      // Dissolves only up to the solubility limit (level 1 data, candidate).
      const present = (v.solutes[sol.id] ?? 0) * (sol.molarMass ?? sub.solid.molarMass);
      const cap = v.volumeMl * THERMAL.densityGPerMl * sol.crystal.solubilityG100 / 100;
      dg = Math.max(0, Math.min(g, cap - present));
    }
    if (dg <= 0) continue;
    v.solutes[sub.solid.soluteId] = (v.solutes[sub.solid.soluteId] ?? 0) + (dg / sub.solid.molarMass) * sub.solid.molesSolutePerMole;
    v.solidsG[id] = g - dg; if (v.solidsG[id] <= 1e-12) delete v.solidsG[id];
  }
}

/** Solutes beyond their solubility come out as crystals; `all` = the vessel is dry. */
function crystallise(c: Ctx, v: VesselState, all: boolean) {
  const waterG = v.volumeMl * THERMAL.densityGPerMl;
  let leftover = false;
  for (const [id, mol] of Object.entries(v.solutes)) {
    const sol = c.pack.solutes[id];
    if (!sol?.crystal) { if (all && mol > 0) leftover = true; continue; }
    const M = sol.molarMass ?? 0; const g = mol * M;
    const cap = all ? 0 : waterG * sol.crystal.solubilityG100 / 100;
    if (g <= cap) continue;
    const out = g - cap;
    v.solidsG[sol.crystal.substance] = (v.solidsG[sol.crystal.substance] ?? 0) + out;
    v.solutes[id] = mol - out / M; if (v.solutes[id] <= 1e-15) delete v.solutes[id];
  }
  if (all && leftover) c.events.push({ kind: 'not-modelled', vessel: '', message: 'Some dissolved substances in this vessel have no crystallisation data, so ChemLab does not show their solid residue.' });
}

function equilibrateIce(v: VesselState) {
  if (!v.iceG) return;
  const b = { waterG: v.volumeMl * THERMAL.densityGPerMl, iceG: v.iceG, tempC: v.tempC ?? THERMAL.roomC };
  equilibrate(b);
  v.volumeMl = b.waterG / THERMAL.densityGPerMl; v.iceG = b.iceG; v.tempC = b.tempC;
  if (v.iceG <= 1e-9) delete v.iceG;
}

/** Pour through a filter funnel: insoluble solids and precipitates stay on the paper; the filtrate runs into the vessel below. */
function filterInto(c: Ctx, filter: Instance, dst: Instance, part: Portion) {
  const fv = filter.vessel!;
  addLiquid(fv, part);
  const through = withdraw(fv, Math.max(0, fv.volumeMl - TECH.filterRetainsMl), false);
  const before = { ...dst.vessel!.solutes };
  addLiquid(dst.vessel!, through);
  dst.vessel!.mixed = false;
  const residue = Object.keys(fv.solidsG).length || Object.keys(fv.precipitates ?? {}).length;
  c.observe(residue ? 'The filtrate ran through the filter paper; the solid residue stayed on the paper.' : 'The liquid ran through the filter paper.');
  emitReactions(c, dst.id, before); overflow(c, dst);
}

/** Advance simulated time second by second: heating and cooling, melting, boiling, evaporation, reaction, gas relaxation. */
function advance(c: Ctx, seconds: number) {
  const s = c.s; const seen = new Set<string>();
  const rho = THERMAL.densityGPerMl;
  for (let t = 0; t < seconds; t++) {
    for (const i of Object.values(s.instances)) {
      if (i.gas) i.gas.tC = relax(i.gas.tC, THERMAL.roomC, 1, GAS.relaxS);
      if (!i.vessel || i.stock || i.location.kind === 'broken') continue;
      const v = i.vessel;
      const P = heaterPower(s, i.id);
      const warm = v.tempC !== undefined && Math.abs(v.tempC - THERMAL.roomC) > 0.01;
      if (P > 0 || v.iceG || warm) {
        if (v.volumeMl <= 0 && !v.iceG) {
          if (P > 0) c.hazardOnce('HZ-BOILDRY-1', seen);
        } else {
          const b = { waterG: v.volumeMl * rho, iceG: v.iceG ?? 0, tempC: v.tempC ?? THERMAL.roomC };
          const { boiledG } = thermalStep(b, P, 1);
          v.volumeMl = b.waterG / rho; v.tempC = b.tempC;
          if (b.iceG > 1e-9) v.iceG = b.iceG; else delete v.iceG;
          if (boiledG > 0) {
            if (v.volumeMl <= 1e-6) v.volumeMl = 0;
            crystallise(c, v, v.volumeMl === 0);
            const crystals = Object.keys(v.solidsG).filter((k) => Object.values(c.pack.solutes).some((so) => so.crystal?.substance === k));
            if (P >= 4 * THERMAL.hotplateWPerSetting && crystals.length && v.volumeMl > 0) {
              // Near dryness, strong heating makes the crystals spit out of the basin (level 3).
              for (const k of crystals) v.solidsG[k] *= 1 - TECH.spitLossPerS;
              c.hazardOnce('HZ-SPIT-1', seen);
            }
            if (v.volumeMl === 0 && P > 0) c.hazardOnce('HZ-BOILDRY-1', seen);
          }
        }
      }
      if (hasMarble(v) && (v.solutes['HCl'] ?? 0) > 1e-12 && v.volumeMl > 0) reactCarbonate(c, i, seen);
    }
    s.clockS += 1;
  }
}

function reactCarbonate(c: Ctx, i: Instance, seen: Set<string>) {
  const v = i.vessel!;
  const cH = v.solutes['HCl'] / (v.volumeMl / 1000); const T = v.tempC ?? THERMAL.roomC;
  const rates = Object.keys(RATE.surface).map((form) => [form, carbonateRate(form, v.solidsG[form] ?? 0, cH, T)] as [string, number]);
  const total = rates.reduce((a, [, r]) => a + r, 0);
  if (total <= 0) return;
  const solidMol = rates.reduce((a, [form]) => a + (v.solidsG[form] ?? 0) / RATE.molarMassCaCO3, 0);
  const n = Math.min(total, v.solutes['HCl'] / 2, solidMol);
  const scale = n / total;
  for (const [form, r] of rates) {
    if (!(form in v.solidsG)) continue;
    v.solidsG[form] -= r * scale * RATE.molarMassCaCO3;
    if (v.solidsG[form] <= 1e-9) delete v.solidsG[form];
  }
  v.solutes['HCl'] -= 2 * n; if (v.solutes['HCl'] <= 1e-15) delete v.solutes['HCl'];
  v.solutes['CaCl2'] = (v.solutes['CaCl2'] ?? 0) + n;
  v.volumeMl += (n * TECH.waterMolarMass) / THERMAL.densityGPerMl;
  const syringe = c.instIn(i.id, 'gas-syringe-100');
  if (syringe) {
    // CO2 collected at room temperature and 101.3 kPa (ideal gas, level 1); dissolving in the water is neglected (level 3).
    syringe.gasMl = (syringe.gasMl ?? 0) + n * molarVolumeL(THERMAL.roomC, GAS.standardKPa) * 1000;
    if (syringe.gasMl > TECH.gasSyringeMaxMl) { syringe.gasMl = TECH.gasSyringeMaxMl; c.hazardOnce('HZ-SYRINGE-1', seen); }
  }
}

/** Mass of an item and everything in it (g). Liquid: volume × 1.00 g/mL plus dissolved solute (level 3). */
function itemMass(pack: Pack, i: Instance): number {
  let m = pack.equipment[i.equipment].emptyMassG ?? 0;
  const v = i.vessel;
  if (v) {
    m += v.volumeMl * THERMAL.densityGPerMl + (v.iceG ?? 0);
    for (const [id, mol] of Object.entries(v.solutes)) m += mol * (pack.solutes[id]?.molarMass ?? 0);
    for (const g of Object.values(v.solidsG)) m += g;
    for (const [id, mol] of Object.entries(v.precipitates ?? {})) m += mol * (PRECIPITATE_INFO[id]?.molarMass ?? 0);
  }
  return m;
}

function panMass(pack: Pack, state: LabState, balanceId: string): number {
  let m = 0;
  for (const i of Object.values(state.instances)) if (i.location.kind === 'on-balance' && i.location.balance === balanceId) m += itemMass(pack, i);
  return m;
}

/** Voltmeter reading for the cell its leads are connected to. */
export function cellVoltage(pack: Pack, s: LabState, meterId: string): { volts: number | null; note: string } {
  const m = s.instances[meterId];
  if (!m?.leads) return { volts: null, note: 'The leads are not connected.' };
  const half = (id: string) => {
    const e = s.instances[id]; if (!e || e.location.kind !== 'in-top') return null;
    const ves = s.instances[e.location.vessel]; if (!ves?.vessel || ves.vessel.volumeMl <= 0) return null;
    const metal = e.equipment === 'zinc-electrode' ? 'Zn' : 'Cu';
    const L = ves.vessel.volumeMl / 1000;
    let own = 0, foreign = false;
    for (const [sid, mol] of Object.entries(ves.vessel.solutes)) { const ion = pack.solutes[sid]?.metalIon; if (ion === metal) own += mol / L; else if (ion) foreign = true; }
    return { vessel: ves.id, metal, conc: own, foreign };
  };
  const r = half(m.leads.red), k = half(m.leads.black);
  if (!r || !k) return { volts: 0, note: 'An electrode is not standing in a solution, so the circuit is open.' };
  if (r.vessel === k.vessel) return { volts: null, note: 'Both electrodes are in the same beaker. ChemLab does not model this arrangement.' };
  if (r.conc <= 0 || k.conc <= 0 || r.foreign || k.foreign) return { volts: null, note: 'Each metal must stand in a solution of its own ions. ChemLab does not model this arrangement.' };
  const bridged = Object.values(s.instances).some((b) => b.location.kind === 'bridge' && ((b.location.a === r.vessel && b.location.b === k.vessel) || (b.location.a === k.vessel && b.location.b === r.vessel)));
  if (!bridged) return { volts: 0, note: 'There is no salt bridge, so the circuit is not complete and no potential difference is measured.' };
  return { volts: electrodePotential(r.metal, r.conc) - electrodePotential(k.metal, k.conc), note: 'High-resistance voltmeter: almost no current flows, so the electrodes do not visibly change.' };
}

/** Readings from instruments added for CL-03 to CL-08. */
function readOther(c: Ctx, i: Instance, eq: EquipmentDef, eye: number) {
  const res = eq.reading!.resolution;
  if (i.equipment === 'thermometer') {
    if (i.location.kind !== 'in-top') refuse('Put the thermometer into the liquid first.');
    const v = c.inst(i.location.vessel).vessel!;
    if (v.volumeMl <= 0 && !v.iceG) refuse('The thermometer bulb is not in any liquid.');
    const T = v.tempC ?? THERMAL.roomC; const par = eye * TECH.thermometerParallaxC;
    const shown = roundTo(T + i.calibration + par, res);
    const effects: Measurement['effects'] = [{ source: 'calibration', delta: i.calibration, note: 'thermometer within ±0.5 °C' }];
    if (Math.abs(par) > 1e-9) effects.push({ source: 'parallax', delta: par, note: eye > 0 ? 'eye above the liquid thread: reading too high' : 'eye below the liquid thread: reading too low' });
    if (!v.mixed && v.iceG) effects.push({ source: 'technique', delta: 0, note: 'not stirred: the bulb may not show the average temperature' });
    effects.push({ source: 'resolution', delta: shown - (T + i.calibration + par), note: `scale read to ${res} °C` });
    pushMeasurement(c, i.id, 'temperature', '°C', T, shown, effects);
  } else if (i.equipment === 'stopwatch') {
    if (i.timerStartS === undefined) refuse('Start the stopwatch first.');
    const t = c.s.clockS - i.timerStartS!;
    pushMeasurement(c, i.id, 'time', 's', t, t, [{ source: 'resolution', delta: 0, note: 'display to 1 s' }]);
  } else if (i.equipment === 'gas-syringe-100') {
    const V = i.gasMl ?? 0; const par = eye * TECH.syringeParallaxMl;
    const shown = Math.max(0, roundTo(V + i.calibration + par, res));
    const effects: Measurement['effects'] = [{ source: 'calibration', delta: i.calibration, note: 'syringe scale within ±1 mL' }];
    if (Math.abs(par) > 1e-9) effects.push({ source: 'parallax', delta: par, note: 'eye not level with the plunger edge' });
    pushMeasurement(c, i.id, 'gas volume', 'mL', V, shown, effects);
  } else if (i.equipment === 'boyle-apparatus') {
    const g = i.gas!; const V = i.plungerMl!;
    const P = boylePressure(g.p0kPa, g.v0Ml, g.t0C, V + g.deadMl, g.tC);
    pushMeasurement(c, i.id, 'syringe volume', 'mL', V, roundTo(V + eye * TECH.syringeParallaxMl, 0.5), [{ source: 'resolution', delta: 0, note: 'scale read to 0.5 mL' }]);
    const shown = roundTo(P + i.calibration, res);
    const effects: Measurement['effects'] = [{ source: 'calibration', delta: i.calibration, note: 'gauge within ±1 kPa' }, { source: 'resolution', delta: shown - (P + i.calibration), note: 'gauge read to 1 kPa' }];
    if (Math.abs(g.tC - THERMAL.roomC) > 0.2) effects.push({ source: 'technique', delta: 0, note: `the air was compressed or expanded moments ago and is at about ${g.tC.toFixed(1)} °C; wait for it to return to room temperature` });
    pushMeasurement(c, i.id, 'pressure', 'kPa', P, shown, effects);
  } else if (i.equipment === 'voltmeter') {
    const cell = cellVoltage(c.pack, c.s, i.id);
    if (!i.leads) refuse('Connect the red and black leads to the electrodes first.');
    if (cell.volts === null) { c.events.push({ kind: 'not-modelled', vessel: '', message: cell.note }); return; }
    const shown = roundTo(cell.volts + i.calibration, res);
    c.observe(cell.note);
    pushMeasurement(c, i.id, 'potential difference', 'V', cell.volts, shown, [{ source: 'calibration', delta: i.calibration, note: 'meter within ±0.01 V' }, { source: 'resolution', delta: shown - (cell.volts + i.calibration), note: 'display to 0.01 V' }]);
  } else refuse('That item has no scale to read.');
}

function pushMeasurement(c: Ctx, instrument: string, quantity: string, unit: string, trueValue: number, displayedValue: number, effects: Measurement['effects']) {
  const m: Measurement = { id: `m${c.s.measurements.length + 1}`, seq: c.s.seq, instrument, quantity, unit, trueValue, displayedValue, effects };
  c.s.measurements.push(m); c.events.push({ kind: 'measurement', measurement: m });
}

// ---------------------------------------------------------------------------
// Apparatus validation (template: acid–base titration)
// ---------------------------------------------------------------------------
export function validateTitration(_pack: Pack, s: LabState): ApparatusFinding[] {
  const all = Object.values(s.instances);
  const onBench = (i: Instance) => !['storage', 'broken'].includes(i.location.kind);
  const f: ApparatusFinding[] = [];
  const stand = all.find((i) => i.equipment === 'retort-stand' && onBench(i));
  const clamp = all.find((i) => i.equipment === 'burette-clamp' && i.location.kind === 'on-stand');
  const burette = all.find((i) => i.equipment === 'burette-50' && i.location.kind === 'in-clamp');
  const under = burette ? all.filter((i) => i.location.kind === 'under' && i.location.burette === burette.id) : [];
  if (!stand) f.push({ code: 'missing-support', severity: 'error', message: 'The setup cannot yet hold the titrant steady and upright.', hint: 'What holds tall apparatus steady on the bench?', reveal: 'Collect a retort stand and put it on the bench.' });
  if (stand && !clamp) f.push({ code: 'not-connected-clamp', severity: 'error', message: 'Nothing on the stand can hold the measuring tube yet.', hint: 'The stand needs something that grips a burette.', reveal: 'Attach the burette clamp to the stand rod.' });
  if (!burette) {
    const cyl = all.find((i) => i.equipment === 'measuring-cylinder-50' && i.vessel && Object.keys(i.vessel.solutes).length > 0);
    if (cyl) f.push({ code: 'unsuitable-titrant-vessel', severity: 'error', message: 'The volume of titrant must be known to 0.05 mL, and variable.', hint: 'Which item delivers a variable volume read to 0.05 mL?', reveal: 'Use a 50 mL burette, not a measuring cylinder (±0.5 mL).' });
    else f.push({ code: 'missing-titrant-delivery', severity: 'error', message: 'There is no way yet to deliver an accurately known, variable volume.', hint: 'Which item has a tap and a fine scale?', reveal: 'Clamp a 50 mL burette in the burette clamp.' });
  }
  if (burette) {
    const flask = under.find((i) => i.equipment !== 'white-tile');
    if (!flask) f.push({ code: 'missing-analyte-vessel', severity: 'error', message: 'Nothing is ready to receive the titrant.', hint: 'Which vessel can be swirled without splashing?', reveal: 'Place a conical flask under the burette tip.' });
    else if (flask.equipment !== 'conical-flask-250') f.push({ code: 'unsuitable-analyte-vessel', severity: 'error', message: 'This vessel will splash when swirled.', hint: 'A narrower neck keeps liquid in while swirling.', reveal: 'Use a conical flask instead of a beaker.' });
    if (!under.some((i) => i.equipment === 'white-tile')) f.push({ code: 'missing-contrast', severity: 'info', message: 'A faint colour change may be hard to see.', hint: 'What would make a pale pink easier to notice?', reveal: 'Put a white tile under the flask.' });
    const funnel = all.find((i) => i.equipment === 'funnel' && i.location.kind === 'in-top' && i.location.vessel === burette.id);
    if (funnel && burette.vessel!.volumeMl > 0) f.push({ code: 'funnel-left-in', severity: 'unsafe', message: 'Something left in the burette top can change the volume after you read it.', hint: 'What should be removed after filling?', reveal: 'Remove the funnel before reading the burette.' });
  }
  if (!s.ppe.includes('goggles')) f.push({ code: 'no-goggles', severity: 'unsafe', message: 'Your eyes are not protected.', hint: 'Check the safety station.', reveal: 'Put on safety goggles.' });
  return f;
}

/** Apparatus check for the current experiment. */
export function validateSetup(pack: Pack, s: LabState): ApparatusFinding[] {
  if (['CL-01', 'CL-02', 'EXPLORE'].includes(s.experimentId)) return validateTitration(pack, s);
  const all = Object.values(s.instances);
  const on = (eq: string) => all.filter((i) => i.equipment === eq && !['storage', 'broken'].includes(i.location.kind));
  const inTop = (eq: string, vessel?: string) => all.find((i) => i.equipment === eq && i.location.kind === 'in-top' && (!vessel || i.location.vessel === vessel));
  const f: ApparatusFinding[] = [];
  const goggles = () => { if (!s.ppe.includes('goggles')) f.push({ code: 'no-goggles', severity: 'unsafe', message: 'Your eyes are not protected.', hint: 'Check the safety station.', reveal: 'Put on safety goggles.' }); };
  switch (s.experimentId) {
    case 'CL-04': {
      const hp = on('hotplate')[0];
      const heated = all.find((i) => i.location.kind === 'on-hotplate');
      if (!hp) f.push({ code: 'missing-heater', severity: 'error', message: 'Nothing can supply heat at a steady rate yet.', hint: 'What heats a beaker without a flame?', reveal: 'Put the hotplate on the bench.' });
      else if (!heated) f.push({ code: 'nothing-heated', severity: 'error', message: 'Nothing is standing on the heater.', hint: 'Where must the beaker of ice be?', reveal: 'Place the beaker of ice on the hotplate.' });
      if (heated && !inTop('thermometer', heated.id)) f.push({ code: 'missing-thermometer', severity: 'error', message: 'You cannot follow the temperature of the contents yet.', hint: 'What measures temperature, and where must its bulb be?', reveal: 'Put the thermometer into the beaker on the hotplate.' });
      if (!on('stopwatch').length) f.push({ code: 'missing-timer', severity: 'error', message: 'Readings must be taken at equal time intervals.', hint: 'What measures time?', reveal: 'Put the stopwatch on the bench.' });
      break;
    }
    case 'CL-03': {
      const flask = all.find((i) => i.equipment === 'conical-flask-250' && hasMarble(i.vessel!));
      if (!inTop('gas-syringe-100')) f.push({ code: 'missing-gas-collection', severity: 'error', message: 'The gas produced is not being collected.', hint: 'Which item measures a volume of gas?', reveal: 'Connect the gas syringe to the conical flask.' });
      else if (flask && !inTop('gas-syringe-100', flask.id)) f.push({ code: 'syringe-on-wrong-flask', severity: 'error', message: 'The gas syringe is not on the flask where the reaction happens.', hint: 'Follow the delivery tube.', reveal: 'Connect the gas syringe to the flask that holds the marble.' });
      if (!on('stopwatch').length) f.push({ code: 'missing-timer', severity: 'error', message: 'The rate needs time measurements.', hint: 'What measures time?', reveal: 'Put the stopwatch on the bench.' });
      break;
    }
    case 'CL-05': {
      if (!inTop('filter-funnel')) f.push({ code: 'missing-filter', severity: 'error', message: 'There is no way yet to separate the insoluble solid from the solution.', hint: 'Which item lets liquid through but keeps sand back?', reveal: 'Put the filter funnel (with paper) into a conical flask or evaporating basin.' });
      if (!on('hotplate').length) f.push({ code: 'missing-heater', severity: 'info', message: 'The dissolved salt still has to be recovered from the filtrate.', hint: 'How can the water be removed?', reveal: 'Evaporate the filtrate in an evaporating basin on the hotplate.' });
      break;
    }
    case 'CL-06': {
      if (!all.some((i) => i.location.kind === 'on-balance')) f.push({ code: 'nothing-weighed', severity: 'info', message: 'To test conservation of mass, everything that reacts must be weighed together, before and after.', hint: 'What should be on the balance pan?', reveal: 'Put both containers of solution on the balance and read the total mass.' });
      break;
    }
    case 'CL-08': {
      const elec = all.filter((i) => (i.equipment === 'zinc-electrode' || i.equipment === 'copper-electrode') && i.location.kind === 'in-top');
      if (elec.length < 2) f.push({ code: 'missing-half-cell', severity: 'error', message: 'A galvanic cell needs two half-cells.', hint: 'Each metal stands in a solution of its own ions.', reveal: 'Put the zinc electrode in the zinc sulfate beaker and the copper electrode in the copper(II) sulfate beaker.' });
      if (!all.some((i) => i.location.kind === 'bridge')) f.push({ code: 'missing-salt-bridge', severity: 'error', message: 'The two solutions are not connected.', hint: 'What lets ions move between the beakers without mixing them?', reveal: 'Hold the salt bridge and connect the two beakers.' });
      if (!all.some((i) => i.equipment === 'voltmeter' && i.leads)) f.push({ code: 'meter-not-connected', severity: 'error', message: 'Nothing is measuring the potential difference.', hint: 'Which instrument measures volts, and how is it joined to the cell?', reveal: 'Connect the voltmeter: red lead to the copper electrode, black lead to the zinc electrode.' });
      break;
    }
    default: break;
  }
  goggles();
  return f;
}

// ---------------------------------------------------------------------------
// Results, hashing, replay
// ---------------------------------------------------------------------------
export interface IdealResults { experimentId: string; values: Record<string, number>; notes: string[] }

/** The theoretical results for this attempt, from the true (hidden) values and the learner's actual preparations. */
export function idealResults(_pack: Pack, s: LabState): IdealResults {
  const notes: string[] = []; const values: Record<string, number> = {};
  if (s.experimentId === 'CL-01') {
    const cNaOH = s.hidden['conc:naoh-unknown'];
    values['c(NaOH) true / mol·L⁻¹'] = cNaOH;
    const vf = Object.values(s.instances).find((i) => i.equipment === 'volumetric-flask-250');
    const ox = vf?.vessel?.solutes['H2C2O4'] ?? 0;
    if (vf?.vessel?.toMark && ox > 0) {
      const cOx = ox / (vf.vessel.volumeMl / 1000);
      values['c(oxalic acid standard) actual / mol·L⁻¹'] = cOx;
      values['ideal titre for 25.00 mL / mL'] = (2 * cOx * 25.0) / cNaOH;
    } else notes.push('No standard solution was made up to the mark, so no ideal titre can be computed.');
  } else if (s.experimentId === 'CL-02') {
    const c = s.hidden['conc:vinegar-diluted'];
    values['c(ethanoic acid, diluted) true / mol·L⁻¹'] = c;
    values['c(ethanoic acid, original vinegar) true / mol·L⁻¹'] = c * 10;
    values['ideal titre for 25.00 mL / mL'] = (c * 25.0) / 0.1;
  } else if (s.experimentId === 'CL-04') {
    values['melting point of ice (101.3 kPa) / °C'] = THERMAL.meltingC;
    values['boiling point of water (101.3 kPa) / °C'] = THERMAL.boilingC;
    notes.push('The heating rate and heat loss are educational approximations; the plateau temperatures are physical constants.');
  } else if (s.experimentId === 'CL-06') {
    const k = s.hidden['choice:unknown-x'];
    const sub = _pack.substances['unknown-x'];
    if (sub?.solution && 'hiddenChoice' in sub.solution && k !== undefined) notes.push(`Solution X was ${_pack.solutes[sub.solution.hiddenChoice[k]].name} (${sub.solution.hiddenChoice[k]}).`);
    notes.push('In a closed system the total mass before and after the reaction is the same (law of conservation of mass).');
  } else if (s.experimentId === 'CL-07') {
    values['atmospheric pressure when sealed / kPa'] = s.hidden['pressure:atm'];
    values['hidden dead volume (tubing and gauge) / mL'] = s.hidden['volume:dead'];
    values['p × (V + dead volume), constant / kPa·mL'] = s.hidden['pressure:atm'] * (60 + s.hidden['volume:dead']);
    notes.push('Because the tubing adds a small hidden volume, p × V read from the scale is not perfectly constant.');
  } else if (s.experimentId === 'CL-08') {
    values['E°cell (Zn–Cu, standard) / V'] = 0.34 - (-0.76);
    notes.push('Measured school cells usually read a little below 1.10 V; the model uses concentrations in place of activities.');
  } else if (s.experimentId === 'CL-03') {
    const used = s.log.filter((e) => e.action.type === 'add-solid' && !e.events.some((x) => x.kind === 'refused')).map((e) => e.action as Extract<LabAction, { type: 'add-solid' }>);
    for (const form of Object.keys(RATE.surface)) {
      const g = used.filter((a) => s.instances[a.substance]?.stock === form).reduce((t, a) => t + a.grams, 0);
      if (g > 0) values[`maximum CO₂ from ${g.toFixed(2)} g ${form.replace('marble-', 'marble ')} / mL`] = (g / RATE.molarMassCaCO3) * molarVolumeL(THERMAL.roomC, GAS.standardKPa) * 1000;
    }
    notes.push('Rate constants are educational approximations awaiting validation; the maximum gas volume follows from stoichiometry and the ideal gas law.');
  } else if (s.experimentId === 'CL-05') {
    const f = s.hidden['fraction:sand-salt-mixture'];
    if (f !== undefined) values['salt in the mixture / %'] = f * 100;
  }
  return { experimentId: s.experimentId, values, notes };
}

export function stateHash(s: LabState): string {
  const { log: _log, ...rest } = s;
  // Numbers are hashed to 10 significant figures so that last-bit differences in Math.exp/pow
  // between JavaScript engines (phone browsers vs the server) do not fail an honest attempt.
  return hash64(canonical(rest, 10));
}

export function replay(pack: Pack, experimentId: string, seed: number, actions: LabAction[]) {
  let state = createLab(pack, experimentId, seed);
  const hashes: string[] = [];
  for (const a of actions) { state = stepLab(pack, state, a).state; hashes.push(stateHash(state)); }
  return { state, hashes };
}

/** What a digital instrument's display shows right now (no measurement is recorded). */
export function instrumentDisplay(pack: Pack, s: LabState, id: string): string | null {
  const i = s.instances[id]; if (!i) return null;
  const eq = pack.equipment[i.equipment];
  if (i.equipment === 'balance') { const m = panMass(pack, s, id); if (m > (eq.maxG ?? Infinity)) return 'Err'; } 
  if (i.equipment === 'balance') return roundTo(panMass(pack, s, id) - (i.tareG ?? 0) + i.calibration, eq.reading!.resolution).toFixed(2) + ' g';
  if (i.equipment === 'voltmeter') { const v = cellVoltage(pack, s, id); return v.volts === null ? (i.leads ? '----' : '0.00 V') : roundTo(v.volts + i.calibration, 0.01).toFixed(2) + ' V'; }
  if (i.equipment === 'stopwatch') { const t = i.timerStartS === undefined ? 0 : s.clockS - i.timerStartS; return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }
  if (i.equipment === 'hotplate') return `HEAT ${i.power ?? 0}`;
  if (i.equipment === 'boyle-apparatus' && i.gas) { const g = i.gas; return Math.round(boylePressure(g.p0kPa, g.v0Ml, g.t0C, i.plungerMl! + g.deadMl, g.tC) + i.calibration) + ' kPa'; }
  if (i.equipment === 'ph-meter') {
    if (i.location.kind !== 'in-top') return '---';
    const v = s.instances[i.location.vessel]?.vessel; const pH = v ? vesselPH(pack, v) : null;
    return pH === null ? '---' : roundTo(pH + i.calibration, eq.reading!.resolution).toFixed(2);
  }
  return null;
}

/** Burette level in scale units, for drawing the meniscus close-up (the learner reads it themselves). */
export function buretteLevel(pack: Pack, s: LabState, id: string): number | null {
  const i = s.instances[id];
  return i?.equipment === 'burette-50' && i.vessel ? buretteTrueReading(pack, i) : null;
}

/** Positions of analogue indicators for drawing (thermometer thread, syringe plunger). The learner still reads them with 'read'. */
export function analogueValue(s: LabState, id: string): number | null {
  const i = s.instances[id]; if (!i) return null;
  if (i.equipment === 'thermometer') {
    if (i.location.kind !== 'in-top') return THERMAL.roomC;
    const v = s.instances[i.location.vessel]?.vessel;
    return v && (v.volumeMl > 0 || v.iceG) ? (v.tempC ?? THERMAL.roomC) + i.calibration : THERMAL.roomC;
  }
  if (i.equipment === 'gas-syringe-100') return i.gasMl ?? 0;
  if (i.equipment === 'boyle-apparatus') return i.plungerMl ?? 60;
  if (i.equipment === 'hotplate') return i.power ?? 0;
  return null;
}
