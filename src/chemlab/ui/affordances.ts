// What the learner can try with what they are holding and what they are looking at.
// This lists possibilities only; the engine decides what actually happens and
// refuses impossible actions with an explanation (a real bench lets you try).

import type { Pack } from '../engine/lab';
import type { Instance, LabAction, LabState } from '../engine/types';

export interface AmountSpec { label: string; unit: string; min: number; max: number; step: number; initial: number }
export interface Affordance { id: string; label: string; amount?: AmountSpec; build: (amount: number) => LabAction; kind?: 'primary' | 'secondary' }

/** A pick target: an instance, a bench slot, the storage cabinet, or nothing. */
export type Target = { kind: 'instance'; id: string } | { kind: 'slot'; slot: string } | { kind: 'storage' } | null;

const LIQUID_POURERS = new Set(['stock-bottle', 'beaker-100', 'beaker-250', 'conical-flask-250', 'measuring-cylinder-50', 'volumetric-flask-250', 'wash-bottle']);
const SWIRLABLE = new Set(['conical-flask-250', 'beaker-100', 'beaker-250']);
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

function isAttached(i: Instance) { return ['on-stand', 'in-clamp', 'under', 'in-top', 'on-balance'].includes(i.location.kind); }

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
      else if (t.equipment !== 'balance') out.push({ id: 'take', label: `Pick up ${tName}`, build: () => ({ type: 'take', instance: t.id }), kind: 'primary' });
    }

    if (held && held.id !== t.id) {
      const hName = shortName(pack, held);
      // Liquids
      if (heldEq && LIQUID_POURERS.has(held.equipment) && te.isVessel && heldSub?.form !== 'solid' && heldSub?.form !== 'indicator' && held.equipment !== 'wash-bottle') {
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
      if (heldSub?.form === 'solid' && te.isVessel) {
        out.push({ id: 'spatula', label: `Spatula ${heldSub.name.replace(/\s*\(solid\)/, '').toLowerCase()} into ${tName}`, amount: { label: 'Mass to add', unit: 'g', min: 0.01, max: 20, step: 0.01, initial: 1.26 }, build: (g) => ({ type: 'add-solid', substance: held.id, to: t.id, grams: g }), kind: 'primary' });
      }
      if (tSub?.form === 'solid' && held.vessel) {
        out.push({ id: 'spatula-from', label: `Spatula ${tSub.name.replace(/\s*\(solid\)/, '').toLowerCase()} into ${hName}`, amount: { label: 'Mass to add', unit: 'g', min: 0.01, max: 20, step: 0.01, initial: 1.26 }, build: (g) => ({ type: 'add-solid', substance: t.id, to: held.id, grams: g }) });
      }
      if (held.vessel && Object.keys(held.vessel.solidsG).length && te.isVessel && !held.stock) {
        out.push({ id: 'transfer-rinse', label: `Tip solid into ${tName} and rinse the boat in`, build: () => ({ type: 'transfer-solid', from: held.id, to: t.id, rinseIn: true }), kind: 'primary' });
        out.push({ id: 'transfer', label: `Tip solid into ${tName} (no rinsing)`, build: () => ({ type: 'transfer-solid', from: held.id, to: t.id, rinseIn: false }) });
      }
      // Assembly: always offered; the engine explains when it does not fit.
      if (!heldEq?.isVessel || ['conical-flask-250', 'beaker-100', 'beaker-250', 'burette-50', 'weighing-boat'].includes(held.equipment) || ['funnel', 'ph-meter', 'white-tile', 'burette-clamp'].includes(held.equipment)) {
        const verb = t.equipment === 'burette-50' && ['conical-flask-250', 'beaker-100', 'beaker-250', 'white-tile'].includes(held.equipment) ? `Place ${hName} under the burette` : `Fit ${hName} to ${tName}`;
        out.push({ id: 'attach', label: verb, build: () => ({ type: 'attach', target: t.id }) });
      }
    }

    // Things you do to the target regardless of what you hold
    if (t.equipment === 'burette-50' && t.location.kind === 'in-clamp') {
      out.push({ id: 'run', label: 'Open the tap', amount: { label: 'Volume to run out (burette scale)', unit: 'mL', min: 0.1, max: 50, step: 0.1, initial: 10 }, build: (v) => ({ type: 'burette-run', burette: t.id, volumeMl: v }) });
      out.push({ id: 'drop', label: 'Add one drop', build: () => ({ type: 'burette-drop', burette: t.id }) });
      out.push({ id: 'read', label: 'Read the burette (eye level)', build: () => ({ type: 'read', instrument: t.id, eyeOffset: 0 }) });
    }
    if (SWIRLABLE.has(t.equipment) && t.vessel && t.vessel.volumeMl > 0) out.push({ id: 'swirl', label: `Swirl ${tName}`, build: () => ({ type: 'swirl', vessel: t.id }) });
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
  if (s.spills > 0) out.push({ id: 'spill', label: 'Clean up the spill (spill kit)', build: () => ({ type: 'clean-spill' }), kind: 'primary' });
  return out;
}
