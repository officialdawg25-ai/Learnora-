// What the learner can try with what they are holding and what they are looking at.
// This lists possibilities only; the engine decides what actually happens and
// refuses impossible actions with an explanation (a real bench lets you try).

import type { Pack } from '../engine/lab';
import type { Instance, LabAction, LabState } from '../engine/types';

export interface AmountSpec { label: string; unit: string; min: number; max: number; step: number; initial: number }
export interface Affordance { id: string; label: string; amount?: AmountSpec; build: (amount: number) => LabAction; kind?: 'primary' | 'secondary' }

/** A pick target: an instance, a bench slot, the storage cabinet, or nothing. */
export type Target = { kind: 'instance'; id: string } | { kind: 'slot'; slot: string } | { kind: 'storage' } | null;

const LIQUID_POURERS = new Set(['stock-bottle', 'beaker-100', 'beaker-250', 'conical-flask-250', 'measuring-cylinder-50', 'volumetric-flask-250', 'wash-bottle', 'test-tube', 'evaporating-basin']);
const STIRRABLE = new Set(['beaker-100', 'beaker-250', 'evaporating-basin', 'test-tube']);
const INSERTS = ['funnel', 'ph-meter', 'white-tile', 'burette-clamp', 'thermometer', 'gas-syringe-100', 'filter-funnel', 'zinc-electrode', 'copper-electrode'];
const SWIRLABLE = new Set(['conical-flask-250', 'beaker-100', 'beaker-250']);
const TIMED = new Set(['CL-03', 'CL-04', 'CL-05', 'CL-07']);
const SPATULA_DEFAULT: Record<string, number> = { 'CL-03': 0.3, 'CL-05': 5 };
const PPE: Record<string, 'goggles' | 'gloves' | 'coat'> = { goggles: 'goggles', gloves: 'gloves', 'lab-coat': 'coat' };

export function displayName(pack: Pack, inst: Instance): string {
  const eq = pack.equipment[inst.equipment];
  if (inst.stock) return pack.substances[inst.stock].name;
  const n = inst.id.match(/-(\d+)$/)?.[1];
  return n && Number(n) > 1 ? `${eq.name} (${n})` : eq.name;
}

export function shortName(pack: Pack, inst: Instance): string {
  return displayName(pack, inst).replace(/\s*\(.*?\)\s*/g, ' ').replace(/,.*$/, '').trim();
}

function isAttached(i: Instance) { return ['on-stand', 'in-clamp', 'under', 'in-top', 'on-balance', 'on-hotplate', 'bridge'].includes(i.location.kind); }

export function affordances(pack: Pack, s: LabState, target: Target): Affordance[] {
  const out: Affordance[] = [];
  const held = s.held ? s.instances[s.held] : null;
  const heldEq = held ? pack.equipment[held.equipment] : null;
  const heldSub = held?.stock ? pack.substances[held.stock] : null;

  if (target?.kind === 'slot') {
    if (held) out.push({ id: 'put', label: `Put ${shortName(pack, held)} down here`, build: () => ({ type: 'put', slot: target.slot }), kind: 'primary' });
    return out;
  }
  if (target?.kind === 'storage') {
    if (held) out.push({ id: 'return', label: `Return ${shortName(pack, held)} to the cupboard`, build: () => ({ type: 'return' }), kind: 'primary' });
    return out;
  }
  if (target?.kind === 'instance') {
    const t = s.instances[target.id];
    if (!t || t.location.kind === 'broken' || t.location.kind === 'worn') return out;
    const te = pack.equipment[t.equipment];
    const tName = shortName(pack, t);
    const tSub = t.stock ? pack.substances[t.stock] : null;

    if (!held) {
      if (PPE[t.equipment]) out.push({ id: 'wear', label: `Put on ${te.name.toLowerCase()}`, build: () => ({ type: 'wear', ppe: PPE[t.equipment] }), kind: 'primary' });
      else if (isAttached(t)) out.push({ id: 'detach', label: `Remove ${tName}`, build: () => ({ type: 'detach', instance: t.id }), kind: 'primary' });
      else if (t.equipment !== 'balance' && t.equipment !== 'boyle-apparatus') out.push({ id: 'take', label: `Pick up ${tName}`, build: () => ({ type: 'take', instance: t.id }), kind: 'primary' });
    }

    if (held && held.id !== t.id) {
      const hName = shortName(pack, held);
      // Liquids
      if (heldEq && LIQUID_POURERS.has(held.equipment) && te.isVessel && heldSub?.form !== 'solid' && heldSub?.form !== 'ice' && heldSub?.form !== 'metal' && heldSub?.form !== 'indicator' && held.equipment !== 'wash-bottle') {
        out.push({ id: 'pour', label: `Pour ${hName} into ${tName}`, amount: { label: 'Volume to pour', unit: 'mL', min: 1, max: 250, step: 1, initial: t.equipment === 'burette-50' ? 48 : 30 }, build: (v) => ({ type: 'pour', to: t.id, volumeMl: v }), kind: 'primary' });
      }
      if (held.equipment === 'wash-bottle' && te.isVessel) {
        out.push({ id: 'pour-water', label: `Add distilled water to ${tName}`, amount: { label: 'Volume of water', unit: 'mL', min: 1, max: 250, step: 1, initial: 20 }, build: (v) => ({ type: 'pour', to: t.id, volumeMl: v }) });
      }
      if (te.isVessel && held.vessel && (heldSub?.form === 'solution' || heldSub?.form === 'water' || (!heldSub && held.vessel.volumeMl >= 5)) && held.equipment !== 'pipette-25') {
        out.push({ id: 'rinse', label: `Rinse ${tName} with ${hName}`, build: () => ({ type: 'rinse', vessel: t.id, with: held.id }) });
      }
      if (held.equipment === 'pipette-25') {
        if (held.pipetteLoaded) out.push({ id: 'deliver', label: `Let the pipette drain into ${tName}`, build: () => ({ type: 'pipette-deliver', to: t.id }), kind: 'primary' });
        else if (te.isVessel) {
          out.push({ id: 'fill', label: `Fill pipette to the mark from ${tName}`, build: () => ({ type: 'pipette-fill', from: t.id }), kind: 'primary' });
          out.push({ id: 'rinse-pipette', label: `Rinse pipette with ${tName}`, build: () => ({ type: 'rinse', vessel: held.id, with: t.id }) });
        }
      }
      if (heldSub?.form === 'indicator' && te.isVessel) {
        out.push({ id: 'indicator', label: `Add ${heldSub.name.toLowerCase()} to ${tName}`, amount: { label: 'Drops', unit: 'drops', min: 1, max: 10, step: 1, initial: 2 }, build: (n) => ({ type: 'add-indicator', indicator: held.id, to: t.id, drops: n }), kind: 'primary' });
      }
      // Solids
      if (heldSub?.form === 'ice' && te.isVessel && !t.stock) {
        out.push({ id: 'ice', label: `Scoop crushed ice into ${tName}`, amount: { label: 'Mass of ice', unit: 'g', min: 1, max: 200, step: 1, initial: 100 }, build: (g) => ({ type: 'add-solid', substance: held.id, to: t.id, grams: g }), kind: 'primary' });
      }
      if (held.equipment === 'salt-bridge' && te.isVessel && !t.stock && (t.vessel?.volumeMl ?? 0) >= 10) {
        for (const o of Object.values(s.instances)) if (o.id !== t.id && o.vessel && !o.stock && o.vessel.volumeMl >= 10 && !['storage', 'broken', 'hand'].includes(o.location.kind) && pack.equipment[o.equipment].freeStanding)
          out.push({ id: `bridge-${o.id}`, label: `Connect ${tName} to ${shortName(pack, o)} with the salt bridge`, build: () => ({ type: 'bridge', a: t.id, b: o.id }), kind: 'primary' });
      }
      if (heldSub?.form === 'solid' && te.isVessel) {
        out.push({ id: 'spatula', label: `Spatula ${heldSub.name.replace(/\s*\(solid\)/, '').toLowerCase()} into ${tName}`, amount: { label: 'Mass to add', unit: 'g', min: 0.01, max: 20, step: 0.01, initial: SPATULA_DEFAULT[s.experimentId] ?? 1.26 }, build: (g) => ({ type: 'add-solid', substance: held.id, to: t.id, grams: g }), kind: 'primary' });
      }
      if (tSub?.form === 'solid' && held.vessel) {
        out.push({ id: 'spatula-from', label: `Spatula ${tSub.name.replace(/\s*\(solid\)/, '').toLowerCase()} into ${hName}`, amount: { label: 'Mass to add', unit: 'g', min: 0.01, max: 20, step: 0.01, initial: 1.26 }, build: (g) => ({ type: 'add-solid', substance: t.id, to: held.id, grams: g }) });
      }
      if (held.vessel && Object.keys(held.vessel.solidsG).length && te.isVessel && !held.stock) {
        out.push({ id: 'transfer-rinse', label: `Tip solid into ${tName} and rinse the boat in`, build: () => ({ type: 'transfer-solid', from: held.id, to: t.id, rinseIn: true }), kind: 'primary' });
        out.push({ id: 'transfer', label: `Tip solid into ${tName} (no rinsing)`, build: () => ({ type: 'transfer-solid', from: held.id, to: t.id, rinseIn: false }) });
      }
      // Assembly: always offered; the engine explains when it does not fit.
      if (held.equipment !== 'salt-bridge' && (!heldEq?.isVessel || ['conical-flask-250', 'beaker-100', 'beaker-250', 'burette-50', 'weighing-boat', 'evaporating-basin', 'test-tube'].includes(held.equipment) || INSERTS.includes(held.equipment))) {
        const verb = t.equipment === 'burette-50' && ['conical-flask-250', 'beaker-100', 'beaker-250', 'white-tile'].includes(held.equipment) ? `Place ${hName} under the burette`
          : t.equipment === 'balance' ? `Put ${hName} on the balance pan`
          : t.equipment === 'hotplate' ? `Stand ${hName} on the hotplate`
          : ['thermometer', 'zinc-electrode', 'copper-electrode'].includes(held.equipment) ? `Put ${hName} into ${tName}`
          : held.equipment === 'gas-syringe-100' ? `Connect the gas syringe to ${tName}` : `Fit ${hName} to ${tName}`;
        out.push({ id: 'attach', label: verb, build: () => ({ type: 'attach', target: t.id }) });
      }
    }

    // Things you do to the target regardless of what you hold
    if (t.equipment === 'burette-50' && t.location.kind === 'in-clamp') {
      out.push({ id: 'run', label: 'Open the tap', amount: { label: 'Volume to run out (burette scale)', unit: 'mL', min: 0.1, max: 50, step: 0.1, initial: 10 }, build: (v) => ({ type: 'burette-run', burette: t.id, volumeMl: v }) });
      out.push({ id: 'drop', label: 'Add one drop', build: () => ({ type: 'burette-drop', burette: t.id }) });
      out.push({ id: 'read', label: 'Read the burette (eye level)', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    }
    if (SWIRLABLE.has(t.equipment) && t.vessel && t.vessel.volumeMl > 0 && t.location.kind !== 'on-hotplate') out.push({ id: 'swirl', label: `Swirl ${tName}`, build: () => ({ type: 'swirl', vessel: t.id }) });
    if (STIRRABLE.has(t.equipment) && t.vessel && !t.stock && (t.vessel.volumeMl > 0 || t.vessel.iceG)) out.push({ id: 'stir', label: `Stir ${tName} with a glass rod`, build: () => ({ type: 'stir', vessel: t.id }) });
    if (t.equipment === 'hotplate') out.push({ id: 'dial', label: `Set the hotplate dial (now ${t.power ?? 0})`, amount: { label: 'Dial setting (0 = off)', unit: '', min: 0, max: 6, step: 1, initial: t.power ? 0 : 6 }, build: (v) => ({ type: 'hotplate', instrument: t.id, setting: Math.round(v) }), kind: 'primary' });
    if (t.equipment === 'stopwatch') {
      out.push({ id: 'timer', label: t.timerStartS === undefined ? 'Start the stopwatch' : 'Restart the stopwatch from zero', build: () => ({ type: 'start-timer', instrument: t.id }) });
      if (t.timerStartS !== undefined) out.push({ id: 'read-timer', label: 'Read the stopwatch', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    }
    if (t.equipment === 'thermometer' && t.location.kind === 'in-top') out.push({ id: 'read-thermo', label: 'Read the thermometer (eye level)', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }), kind: 'primary' });
    if (t.equipment === 'gas-syringe-100') out.push({ id: 'read-syringe', label: 'Read the gas syringe (eye level)', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }), kind: 'primary' });
    if (t.equipment === 'boyle-apparatus') {
      out.push({ id: 'plunger', label: `Move the plunger (now at ${t.plungerMl} mL)`, amount: { label: 'Plunger position', unit: 'mL', min: 20, max: 60, step: 0.5, initial: Math.max(20, (t.plungerMl ?? 60) - 5) }, build: (v) => ({ type: 'set-syringe', instrument: t.id, volumeMl: v }), kind: 'primary' });
      out.push({ id: 'read-boyle', label: 'Read the volume scale and the pressure gauge', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    }
    if (t.equipment === 'voltmeter') {
      const elec = Object.values(s.instances).filter((e) => (e.equipment === 'zinc-electrode' || e.equipment === 'copper-electrode') && e.location.kind === 'in-top');
      for (const r of elec) for (const k of elec) if (r.id !== k.id) out.push({ id: `leads-${r.id}-${k.id}`, label: `Red lead to ${shortName(pack, r).toLowerCase()}, black lead to ${shortName(pack, k).toLowerCase()}`, build: () => ({ type: 'connect', meter: t.id, red: r.id, black: k.id }) });
      if (t.leads) { out.push({ id: 'read-volts', label: 'Read the voltmeter', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }), kind: 'primary' }); out.push({ id: 'unclip', label: 'Unclip the leads', build: () => ({ type: 'disconnect', meter: t.id }) }); }
    }
    if (te.isVessel && !t.stock && t.vessel && t.vessel.volumeMl > 0 && ['evaporating-basin', 'filter-funnel', 'beaker-100', 'beaker-250'].includes(t.equipment) && t.location.kind !== 'on-hotplate') out.push({ id: 'dry', label: `Dry ${tName} in the drying oven`, build: () => ({ type: 'dry', vessel: t.id }) });
    if (t.equipment === 'balance') {
      out.push({ id: 'tare', label: 'Press TARE (zero)', build: () => ({ type: 'tare', balance: t.id }) });
      out.push({ id: 'read-balance', label: 'Read the balance', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    }
    if (t.equipment === 'ph-meter' && t.location.kind === 'in-top') out.push({ id: 'read-ph', label: 'Read the pH meter', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    if (t.equipment === 'volumetric-flask-250') {
      out.push({ id: 'make-up', label: 'Make up to the mark with distilled water', build: () => ({ type: 'make-up', flask: t.id }) });
      out.push({ id: 'invert', label: 'Stopper and invert to mix', build: () => ({ type: 'invert', flask: t.id }) });
    }
    if (te.isVessel && !t.stock && t.vessel && (t.vessel.volumeMl > 0 || Object.keys(t.vessel.solidsG).length) && t.equipment !== 'wash-bottle') {
      out.push({ id: 'waste', label: `Empty ${tName} into the labelled waste`, build: () => ({ type: 'dispose', vessel: t.id, route: 'labelled-waste' }) });
    }
  }
  return out;
}

/** Actions available at any time from the bench menu. */
export function globalAffordances(s: LabState): Affordance[] {
  const out: Affordance[] = [{ id: 'check', label: 'Check my apparatus', build: () => ({ type: 'check-apparatus' }) }];
  if (TIMED.has(s.experimentId)) out.push({ id: 'wait', label: 'Wait (time passes)', amount: { label: 'Time to wait', unit: 's', min: 1, max: 1800, step: 1, initial: 30 }, build: (v) => ({ type: 'wait', seconds: Math.round(v) }), kind: 'primary' });
  // One tap for the usual 30 s reading interval.
  if (TIMED.has(s.experimentId)) out.push({ id: 'wait-30', label: 'Wait 30 s', build: () => ({ type: 'wait', seconds: 30 }) });
  if (s.spills > 0) out.push({ id: 'spill', label: 'Clean up the spill (spill kit)', build: () => ({ type: 'clean-spill' }), kind: 'primary' });
  return out;
}
