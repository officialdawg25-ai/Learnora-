// The authoritative ChemLab experiment engine.
// stepLab(pack, state, action) → { state, events } is a pure function of its
// inputs: the same pack, seed and action list always produce the same state.

import { canonical, hash64, roundTo, seedRng, uniform } from './core.ts';
import { solvePH, mixedColour, type AcidBaseMixture, type Colour, type IndicatorId } from './acidbase.ts';
import type { ApparatusFinding, EngineEvent, EquipmentDef, HazardEvent, Instance, LabAction, LabState, Measurement, SoluteDef, SubstanceDef, VesselState } from './types.ts';

export const ENGINE_VERSION = 'chemlab-engine/0.1.0';

export interface Pack {
  version: string;
  solutes: Record<string, SoluteDef>;
  substances: Record<string, SubstanceDef>;
  equipment: Record<string, EquipmentDef>;
  hazards: Record<string, Omit<HazardEvent, 'kind'>>;
  experiments: Record<string, {
    id: string; mode: 'guided' | 'explore';
    storage: { id: string; equipment: string; stock?: string; location?: 'storage' | { slot: string } }[];
    dataKeys: { key: string }[];
    reactionsShown: { id: string; equation: string }[];
  }>;
}

export function packHash(pack: Pack): string { return hash64(canonical(pack)); }

// Technique-effect magnitudes are Level 3 educational approximations (labelled in the UI).
const TECH = {
  boatMassG: 1.85,
  unrinsedBoatLossFraction: 0.015,
  spillFractionNoFunnel: 0.15,
  beakerSwirlLossFraction: 0.01,
  funnelDrainMl: [0.05, 0.15] as [number, number],
  parallaxMlPerUnit: 0.2,
  unmixedFlaskSkew: 0.03,
  rinseVolumeMl: 5,
  dropMl: 0.05,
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
    if (item.stock) {
      const sub = pack.substances[item.stock];
      if (!sub) throw new Error(`Unknown substance ${item.stock}`);
      inst.stock = item.stock;
      const v = inst.vessel!;
      if (sub.form === 'solution' && sub.solution) {
        let conc: number;
        if ('hiddenRange' in sub.solution) {
          conc = Number(uniform(rng, sub.solution.hiddenRange[0], sub.solution.hiddenRange[1]).toFixed(4));
          hidden[`conc:${sub.id}`] = conc;
        } else conc = sub.solution.conc;
        v.volumeMl = 1000; v.solutes = { [sub.solution.soluteId]: conc * 1.0 };
      } else if (sub.form === 'water') { v.volumeMl = 500; }
      else if (sub.form === 'indicator') { v.volumeMl = 30; v.indicators = [sub.indicator!]; }
      else if (sub.form === 'solid') { v.solidsG = { [sub.id]: 100 }; }
    }
    instances[item.id] = inst;
  }
  // Learner-hidden ground truth is drawn before any action so it never depends on learner behaviour.
  const state: LabState = {
    experimentId, packHash: packHash(pack), engineVersion: ENGINE_VERSION, seed, seq: 0, rng, instances, held: null, ppe: [], spills: 0,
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
}

/** Everything the presentation layer needs to draw a vessel. The UI never computes chemistry. */
export function vesselView(pack: Pack, state: LabState, id: string): VesselView | null {
  const inst = state.instances[id];
  if (!inst?.vessel) return null;
  const v = inst.vessel; const eq = pack.equipment[inst.equipment];
  const solidG = Object.values(v.solidsG).reduce((a, b) => a + b, 0);
  const solidName = Object.keys(v.solidsG)[0] ? pack.substances[Object.keys(v.solidsG)[0]]?.appearance : undefined;
  const unknown = Object.keys(v.solutes).filter((s) => !pack.solutes[s]);
  if (unknown.length) return { volumeMl: v.volumeMl, capacityMl: eq.capacityMl ?? 0, colour: { rgb: [200, 200, 200], alpha: 0.3, name: 'unknown' }, solidG, observation: '', notModelled: 'ChemLab does not model this combination.' };
  const pH = vesselPH(pack, v);
  let colour: Colour = { rgb: [220, 235, 245], alpha: 0.18, name: 'colourless' };
  if (pH !== null && v.indicators.length) colour = mixedColour(v.indicators, pH);
  let observation = v.volumeMl > 0 ? `${colour.name === 'unknown' ? 'colourless' : colour.name} liquid` : solidG > 0 ? `${solidName ?? 'solid'}` : 'empty';
  if (v.unmixedAddition && v.indicators.includes('phenolphthalein') && pH !== null && pH < 8.2) observation += '; pink appears where the drops land, then fades';
  return { volumeMl: v.volumeMl, capacityMl: eq.capacityMl ?? 0, colour, solidG, solidName, observation, toMark: v.toMark };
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
    return Object.keys(v.solutes).some((sol) => Object.values(this.pack.substances).some((sub) => (sub.solution?.soluteId === sol || sub.solid?.soluteId === sol) && sub.hazards.some((h) => h === 'corrosive' || h === 'harmful')));
  }
  checkPPE(...items: Instance[]) {
    const risky = items.some((i) => this.hazardsOf(i).some((h) => h === 'corrosive' || h === 'harmful' || h === 'irritant') || (i.vessel && this.solutesHazardous(i.vessel)));
    if (risky && !this.s.ppe.includes('goggles')) this.hazard('HZ-PPE-1');
  }
  buretteAbove(flaskId: string) { const l = this.s.instances[flaskId]?.location; return l?.kind === 'under' ? l.burette : null; }
  thingsUnder(buretteId: string) { return Object.values(this.s.instances).filter((i) => i.location.kind === 'under' && i.location.burette === buretteId); }
  funnelIn(vesselId: string) { return Object.values(this.s.instances).find((i) => i.equipment === 'funnel' && i.location.kind === 'in-top' && i.location.vessel === vesselId); }
  isClampedBurette(i: Instance) {
    if (i.location.kind !== 'in-clamp') return false;
    const clamp = this.s.instances[i.location.clamp];
    return clamp?.location.kind === 'on-stand';
  }
  spill(volumeMl: number) { if (volumeMl > 0) { this.s.spills += 1; this.hazard('HZ-SPILL-2'); } }
}

/** Take `vol` mL out of a vessel (homogeneous), returning what was removed. Stock bottles are not depleted below a reserve. */
function withdraw(v: VesselState, vol: number, isStock: boolean) {
  const frac = v.volumeMl > 0 ? Math.min(1, vol / v.volumeMl) : 0;
  const part = { volumeMl: vol, solutes: {} as Record<string, number>, indicators: [...v.indicators] as IndicatorId[] };
  for (const [k, mol] of Object.entries(v.solutes)) { part.solutes[k] = mol * frac; if (!isStock) v.solutes[k] = mol - mol * frac; }
  if (!isStock) v.volumeMl = Math.max(0, v.volumeMl - vol);
  if (!isStock && v.volumeMl <= 1e-9) { v.volumeMl = 0; v.solutes = {}; v.indicators = []; }
  return part;
}

/** Add liquid to a vessel; the first liquid picks up whatever film the vessel was left with. */
function addLiquid(v: VesselState, part: { volumeMl: number; solutes: Record<string, number>; indicators: IndicatorId[] }) {
  if (v.film.volumeMl > 0) {
    v.volumeMl += v.film.volumeMl;
    for (const [k, mol] of Object.entries(v.film.solutes)) v.solutes[k] = (v.solutes[k] ?? 0) + mol;
    for (const ind of v.film.indicators) if (!v.indicators.includes(ind)) v.indicators.push(ind);
    v.film = { with: 'none', volumeMl: 0, solutes: {}, indicators: [] };
  }
  v.volumeMl += part.volumeMl;
  for (const [k, mol] of Object.entries(part.solutes)) v.solutes[k] = (v.solutes[k] ?? 0) + mol;
  for (const ind of part.indicators) if (!v.indicators.includes(ind)) v.indicators.push(ind);
}

function sourceLabel(src: Instance): string { return src.stock ?? (Object.keys(src.vessel!.solutes).length ? `solution from ${src.id}` : 'water'); }

function emitReactions(c: Ctx, targetId: string, before: Record<string, number>) {
  const v = c.s.instances[targetId].vessel!;
  const has = (k: string) => (v.solutes[k] ?? 0) > 0;
  const had = (k: string) => (before[k] ?? 0) > 0;
  const pairs: [string, string, string][] = [['H2C2O4', 'NaOH', 'H2C2O4 + 2NaOH → Na2C2O4 + 2H2O'], ['HCl', 'NaOH', 'HCl + NaOH → NaCl + H2O'], ['CH3COOH', 'NaOH', 'CH3COOH + NaOH → CH3COONa + H2O']];
  for (const [a, b, eqn] of pairs) if (has(a) && has(b) && !(had(a) && had(b))) c.events.push({ kind: 'reaction', reaction: `${a}+${b}`, vessel: targetId, equation: eqn });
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
      const dependants = Object.values(s.instances).filter((o) => (o.location.kind === 'on-stand' && o.location.stand === i.id) || (o.location.kind === 'in-clamp' && o.location.clamp === i.id) || (o.location.kind === 'under' && o.location.burette === i.id));
      if (dependants.some((d) => d.location.kind !== 'under')) refuse(`Detach what is attached to the ${c.eq(i).name.toLowerCase()} first.`);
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
      if (he === 'burette-clamp') {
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
      if (!['on-stand', 'in-clamp', 'under', 'in-top', 'on-balance'].includes(i.location.kind)) refuse('That is not attached to anything.');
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
      if (src.stock && c.pack.substances[src.stock].form === 'indicator') refuse('Indicators are added drop by drop.');
      c.checkPPE(src, dst);
      if (dst.equipment === 'burette-50' && !c.isClampedBurette(dst)) {
        c.hazard('HZ-GLASS-1');
        dst.location = { kind: 'broken' }; if (s.held === dst.id) s.held = null;
        withdraw(src.vessel, Math.min(a.volumeMl, src.vessel.volumeMl), !!src.stock); c.spill(a.volumeMl); return;
      }
      const part = withdraw(src.vessel, a.volumeMl, !!src.stock);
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
      if ((v.equipment === 'beaker-100' || v.equipment === 'beaker-250') && v.vessel.volumeMl > 0) {
        const lost = v.vessel.volumeMl * TECH.beakerSwirlLossFraction; withdraw(v.vessel, lost, false);
        c.observe('Some liquid splashed out of the beaker while swirling.');
      }
      v.vessel.mixed = true; v.vessel.unmixedAddition = false; return;
    }
    case 'tare': {
      const bal = c.inst(a.balance); if (bal.equipment !== 'balance') refuse('Only the balance can be tared.');
      bal.tareG = panMass(c.s, bal.id); return;
    }
    case 'add-solid': {
      const jar = c.inst(a.substance); const to = c.inst(a.to); c.reachable(jar); c.reachable(to);
      const sub = jar.stock ? c.pack.substances[jar.stock] : undefined;
      if (!sub || sub.form !== 'solid') refuse('Use the spatula with a solid reagent jar.');
      if (!to.vessel) refuse('Put the solid into a weighing boat or vessel.');
      if (a.grams <= 0 || a.grams > 20) refuse('Add between 0.01 g and 20 g at a time.');
      c.checkPPE(jar);
      to.vessel.solidsG[sub.id] = Math.max(0, (to.vessel.solidsG[sub.id] ?? 0) + a.grams);
      if (to.vessel.solidsG[sub.id] === 0) delete to.vessel.solidsG[sub.id];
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
        const net = panMass(c.s, i.id) - (i.tareG ?? 0);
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
      } else refuse('That item has no scale to read.');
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
      c.observe(a.route === 'sink-with-water' ? 'Dilute solution poured down the sink with plenty of running water.' : 'Contents poured into the labelled waste container.');
      return;
    }
    case 'clean-spill': { if (s.spills === 0) refuse('There is no spill to clean.'); s.spills = 0; c.observe('Spill cleaned with the spill kit and the bench wiped down.'); return; }
    case 'observe': {
      const text = a.text.trim(); if (!text || text.length > 1000) refuse('Write an observation of up to 1000 characters.');
      s.observations.push({ seq: s.seq, author: 'learner', text }); return;
    }
    case 'check-apparatus': { c.events.push({ kind: 'apparatus', findings: validateTitration(c.pack, s) }); return; }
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
    if (sub?.solid) { v.solutes[sub.solid.soluteId] = (v.solutes[sub.solid.soluteId] ?? 0) + (g / sub.solid.molarMass) * sub.solid.molesSolutePerMole; delete v.solidsG[id]; }
  }
}

function panMass(state: LabState, balanceId: string): number {
  let m = 0;
  for (const i of Object.values(state.instances)) {
    if (i.location.kind === 'on-balance' && i.location.balance === balanceId) {
      m += i.equipment === 'weighing-boat' ? TECH.boatMassG : 0;
      m += Object.values(i.vessel?.solidsG ?? {}).reduce((a, b) => a + b, 0);
    }
  }
  return m;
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
  }
  return { experimentId: s.experimentId, values, notes };
}

export function stateHash(s: LabState): string {
  const { log: _log, ...rest } = s;
  return hash64(canonical(rest));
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
  if (i.equipment === 'balance') return roundTo(panMass(s, id) - (i.tareG ?? 0) + i.calibration, eq.reading!.resolution).toFixed(2) + ' g';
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
