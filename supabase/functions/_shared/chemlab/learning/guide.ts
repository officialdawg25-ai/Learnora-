// Guided procedure, hint ladder and assessment for ChemLab experiments.
// Educational intelligence: it reads engine state and the learner's own records;
// it never changes scientific results. Step completion is detected from state.

import type { Pack } from '../engine/lab.ts';
import { validateTitration } from '../engine/lab.ts';
import type { LabState } from '../engine/types.ts';

export interface Step {
  id: string; title: string;
  /** Hint ladder: nudge → where to look → principle → exact action. Each level is revealed only on request. */
  hints: [string, string, string, string];
  done: (s: LabState, pack: Pack) => boolean;
}

const inst = (s: LabState, prefix: string) => Object.values(s.instances).filter((i) => i.id.startsWith(prefix));
const logHas = (s: LabState, pred: (a: LabState['log'][number]['action']) => boolean) => s.log.some((e) => !e.events.some((x) => x.kind === 'refused') && pred(e.action));
const clampedBurette = (s: LabState) => inst(s, 'burette-').find((b) => b.location.kind === 'in-clamp');
const titres = (s: LabState) => titresFromRecords(s).filter((t) => t.titre !== null);

const commonTitration = (standardSource: string, standardName: string): Step[] => [
  { id: 'burette-rinse', title: 'Rinse the burette with the sodium hydroxide solution',
    hints: ['Water left inside the burette would change something about the solution.', 'Look at the NaOH bottle and the burette together.', 'Rinsing with the solution it will hold means any film left behind has the same concentration.', 'Hold the NaOH bottle, aim at the burette and choose "Rinse burette with …".'],
    done: (s) => logHas(s, (a) => a.type === 'rinse' && a.vessel.startsWith('burette-') && a.with === 'bottle-naoh') },
  { id: 'burette-fill', title: 'Fill the burette using a funnel, then remove the funnel',
    hints: ['A burette has a very narrow opening.', 'The small funnel helps with filling, but something should happen to it afterwards.', 'Drops left in a funnel can drain in after you read the burette, so it must come out before reading.', 'Fit the funnel to the burette, pour about 48 mL of NaOH, then remove the funnel.'],
    done: (s) => { const b = clampedBurette(s); return !!b && (b.vessel?.volumeMl ?? 0) > 5 && !Object.values(s.instances).some((i) => i.equipment === 'funnel' && i.location.kind === 'in-top' && i.location.vessel === b.id); } },
  { id: 'pipette-rinse', title: `Rinse the pipette with the ${standardName}`,
    hints: ['The pipette will carry a fixed volume of solution into the flask.', `Think about the pipette and the ${standardName}.`, 'A film of water would dilute the aliquot; a film of the same solution does not.', `Hold the pipette, aim at the ${standardName} and choose "Rinse pipette with …".`],
    done: (s) => logHas(s, (a) => a.type === 'rinse' && a.vessel.startsWith('pipette-') && a.with === standardSource) },
  { id: 'aliquot', title: 'Pipette 25.00 mL into a conical flask and add 2–3 drops of phenolphthalein',
    hints: ['You need an accurately known volume of the solution being titrated.', 'The volumetric pipette is the item with a single mark.', 'The equivalence point here is slightly basic, so choose an indicator that changes colour between pH 8 and 10.', 'Fill the pipette from the solution, let it drain into a conical flask, then add 2 drops of phenolphthalein.'],
    done: (s) => inst(s, 'flask-').some((f) => (f.vessel?.volumeMl ?? 0) > 20 && f.vessel!.indicators.length > 0) },
  { id: 'under', title: 'Place the flask on a white tile under the burette tip',
    hints: ['The titrant must land in the flask, and you must see a faint colour change.', 'What is under the burette right now?', 'A white background makes a very pale pink visible at the first permanent change.', 'Fit the white tile under the burette, then place the conical flask under it.'],
    done: (s) => { const b = clampedBurette(s); return !!b && inst(s, 'flask-').some((f) => f.location.kind === 'under' && f.location.burette === b.id) && inst(s, 'tile-').some((t) => t.location.kind === 'under'); } },
  { id: 'titrate', title: 'Read the burette, titrate to the first permanent pale pink, read again and record both readings',
    hints: ['Record the starting reading before you open the tap.', 'Near the end point add one drop at a time and swirl after each.', 'The end point is the first pale pink that lasts after swirling; read the bottom of the meniscus at eye level to 0.05 mL.', 'Read, record "Titration 1: initial", run in most of the titrant, add drops with swirling until pale pink stays, read and record "Titration 1: final".'],
    done: (s) => titres(s).length >= 1 },
  { id: 'concordant', title: 'Repeat until two titres agree within 0.10 mL',
    hints: ['One titration can be off by more than you think.', 'Compare your titres in the notebook.', 'Concordant titres (within 0.10 mL) show your technique is repeatable; average only those.', 'Empty and rinse the flask, pipette another 25.00 mL, refill the burette if needed and titrate again.'],
    done: (s) => concordantPair(titres(s).map((t) => t.titre!)) !== null },
];

export const PROCEDURES: Record<string, Step[]> = {
  'CL-01': [
    { id: 'ppe', title: 'Put on safety goggles (and gloves)',
      hints: ['What protects you before you touch any chemical?', 'Look at the safety equipment rack on the right-hand wall.', 'Sodium hydroxide damages the eyes even when dilute; eye protection comes first.', 'Aim at the goggles on the rack and choose "Put on safety goggles".'],
      done: (s) => s.ppe.includes('goggles') },
    { id: 'assemble', title: 'Assemble the retort stand, burette clamp and burette',
      hints: ['A burette cannot stand on its own.', 'The stand, the clamp and the burette are in the cupboard on the left.', 'Tall, narrow glassware must be secured before it is filled.', 'Put the stand on the bench, fit the clamp to the stand, then fit the burette into the clamp.'],
      done: (s) => !!clampedBurette(s) },
    { id: 'weigh', title: 'Weigh about 1.26 g of oxalic acid dihydrate',
      hints: ['How much solid do you need for 250 mL of a 0.0400 mol/L solution?', 'Use n = c × V and then m = n × M, with M for the dihydrate.', 'Weigh into a tared weighing boat; record the actual mass, not the target.', 'Put the weighing boat on the balance, press TARE, spatula about 1.26 g of oxalic acid into the boat, then read the balance.'],
      done: (s) => s.measurements.some((m) => m.quantity === 'mass' && m.displayedValue > 0.5) },
    { id: 'transfer', title: 'Transfer the solid to the volumetric flask and rinse the boat in',
      hints: ['All the weighed solid must end up in the flask.', 'Use the funnel in the neck of the volumetric flask.', 'Any solid left in the boat is not in the solution, so the concentration you calculate would be too high.', 'Fit a funnel to the volumetric flask, hold the boat and choose "Tip solid into … and rinse the boat in".'],
      done: (s) => inst(s, 'vflask-').some((f) => (f.vessel?.solutes['H2C2O4'] ?? 0) > 0 || Object.keys(f.vessel?.solidsG ?? {}).length > 0) },
    { id: 'make-up', title: 'Make up to the mark and invert to mix',
      hints: ['The volume must be exactly 250.0 mL.', 'Remove the funnel first and look at the mark on the neck.', 'The bottom of the meniscus sits on the mark; the solution must then be mixed thoroughly before use.', 'Remove the funnel, choose "Make up to the mark", then "Stopper and invert to mix".'],
      done: (s) => inst(s, 'vflask-').some((f) => !!f.vessel?.toMark && f.vessel.mixed) },
    ...commonTitration('vflask-1', 'standard oxalic acid solution'),
  ],
  'CL-02': [
    { id: 'ppe', title: 'Put on safety goggles',
      hints: ['What protects you before you touch any chemical?', 'Look at the safety equipment rack on the right-hand wall.', 'Sodium hydroxide damages the eyes even when dilute.', 'Aim at the goggles on the rack and choose "Put on safety goggles".'],
      done: (s) => s.ppe.includes('goggles') },
    { id: 'assemble', title: 'Assemble the retort stand, burette clamp and burette',
      hints: ['A burette cannot stand on its own.', 'The stand, the clamp and the burette are in the cupboard on the left.', 'Tall, narrow glassware must be secured before it is filled.', 'Put the stand on the bench, fit the clamp to the stand, then fit the burette into the clamp.'],
      done: (s) => !!clampedBurette(s) },
    ...commonTitration('bottle-vin', 'diluted vinegar'),
  ],
};

// ---------------------------------------------------------------------------
// Records → results (from the learner's own raw data; corrections supersede)
// ---------------------------------------------------------------------------
export function latestRecords(s: LabState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of s.records) out[r.key] = r.value; // later entries (corrections) supersede
  return out;
}

export interface TitreRow { n: number; initial: number | null; final: number | null; titre: number | null }

export function titresFromRecords(s: LabState): TitreRow[] {
  const r = latestRecords(s); const rows: TitreRow[] = [];
  for (let n = 1; n <= 4; n++) {
    const i = r[`titre-${n}-initial`], f = r[`titre-${n}-final`];
    if (i === undefined && f === undefined) continue;
    rows.push({ n, initial: i ?? null, final: f ?? null, titre: i !== undefined && f !== undefined && f > i ? Math.round((f - i) * 100) / 100 : null });
  }
  return rows;
}

/** The closest pair of titres within 0.10 mL, or null. */
export function concordantPair(titres: number[]): [number, number] | null {
  let best: [number, number] | null = null; let gap = Infinity;
  for (let i = 0; i < titres.length; i++) for (let j = i + 1; j < titres.length; j++) {
    const d = Math.abs(titres[i] - titres[j]);
    if (d <= 0.1 + 1e-9 && d < gap) { gap = d; best = [titres[i], titres[j]]; }
  }
  return best;
}

export interface CalcCheck { field: string; expected: number | null; learner: number | null; ok: boolean | null; working: string }

/** Recompute the learner's calculation from their own recorded data, so a correct method on imperfect data still scores. */
export function checkCalculations(experimentId: string, s: LabState, learner: Record<string, number | null>): CalcCheck[] {
  const r = latestRecords(s);
  const pair = concordantPair(titresFromRecords(s).filter((t) => t.titre !== null).map((t) => t.titre!));
  const mean = pair ? (pair[0] + pair[1]) / 2 : null;
  const rel = (a: number | null, b: number | null, tol: number) => (a === null || b === null ? null : Math.abs(a - b) <= Math.abs(b) * tol);
  const out: CalcCheck[] = [];
  out.push({ field: 'mean-titre', expected: mean, learner: learner['mean-titre'] ?? null, ok: rel(learner['mean-titre'] ?? null, mean, 0.002), working: pair ? `Mean of concordant titres ${pair[0].toFixed(2)} and ${pair[1].toFixed(2)} mL = ${mean!.toFixed(2)} mL` : 'No two titres agree within 0.10 mL yet.' });
  if (experimentId === 'CL-01') {
    const m = r['mass-oxalic'] ?? null; const M = 126.07;
    const cOx = m !== null ? m / M / 0.25 : null;
    out.push({ field: 'c-oxalic', expected: cOx, learner: learner['c-oxalic'] ?? null, ok: rel(learner['c-oxalic'] ?? null, cOx, 0.005), working: m !== null ? `n = m/M = ${m.toFixed(2)} g ÷ ${M} g/mol = ${(m / M).toFixed(5)} mol; c = n/V = ${(m / M).toFixed(5)} ÷ 0.2500 L = ${cOx!.toFixed(4)} mol/L` : 'Record the mass of oxalic acid first.' });
    const cNa = cOx !== null && mean !== null ? (2 * cOx * 25.0) / mean : null;
    out.push({ field: 'c-naoh', expected: cNa, learner: learner['c-naoh'] ?? null, ok: rel(learner['c-naoh'] ?? null, cNa, 0.005), working: cNa !== null ? `n(H₂C₂O₄) = ${cOx!.toFixed(4)} × 0.02500 = ${(cOx! * 0.025).toFixed(6)} mol; n(NaOH) = 2 × that = ${(2 * cOx! * 0.025).toFixed(6)} mol; c(NaOH) = n ÷ ${(mean! / 1000).toFixed(5)} L = ${cNa.toFixed(4)} mol/L` : 'Needs the oxalic acid concentration and a concordant mean titre.' });
  } else if (experimentId === 'CL-02') {
    const c = mean !== null ? (0.1 * mean) / 25.0 : null;
    out.push({ field: 'c-diluted', expected: c, learner: learner['c-diluted'] ?? null, ok: rel(learner['c-diluted'] ?? null, c, 0.005), working: c !== null ? `n(NaOH) = 0.100 × ${(mean! / 1000).toFixed(5)} = ${(0.1 * mean! / 1000).toFixed(6)} mol = n(CH₃COOH); c = n ÷ 0.02500 L = ${c.toFixed(4)} mol/L` : 'Needs a concordant mean titre.' });
    const c0 = c !== null ? c * 10 : null;
    out.push({ field: 'c-original', expected: c0, learner: learner['c-original'] ?? null, ok: rel(learner['c-original'] ?? null, c0, 0.005), working: c0 !== null ? `Original vinegar = 10 × ${c!.toFixed(4)} = ${c0.toFixed(3)} mol/L` : 'Needs the diluted concentration.' });
  }
  return out;
}

export const CALC_FIELDS: Record<string, { key: string; label: string; unit: string }[]> = {
  'CL-01': [{ key: 'mean-titre', label: 'Mean concordant titre', unit: 'mL' }, { key: 'c-oxalic', label: 'c(oxalic acid standard)', unit: 'mol/L' }, { key: 'c-naoh', label: 'c(NaOH)', unit: 'mol/L' }],
  'CL-02': [{ key: 'mean-titre', label: 'Mean concordant titre', unit: 'mL' }, { key: 'c-diluted', label: 'c(ethanoic acid), diluted', unit: 'mol/L' }, { key: 'c-original', label: 'c(ethanoic acid), original vinegar', unit: 'mol/L' }],
};

// ---------------------------------------------------------------------------
// Rubric: auto-scores only what the evidence shows; the rest goes to the educator.
// ---------------------------------------------------------------------------
export interface RubricResult { id: string; description: string; marks: number; awarded: number | null; evidence: string }

export function autoRubric(pack: Pack, s: LabState, rubric: { id: string; description: string; marks: number }[], calcs: CalcCheck[]): RubricResult[] {
  const rows = titresFromRecords(s);
  const titresList = rows.filter((t) => t.titre !== null).map((t) => t.titre!);
  const findings = validateTitration(pack, s).filter((f) => f.severity === 'error');
  const rinsedBurette = logHas(s, (a) => a.type === 'rinse' && a.vessel.startsWith('burette-') && a.with === 'bottle-naoh');
  const rinsedPipette = logHas(s, (a) => a.type === 'rinse' && a.vessel.startsWith('pipette-') && a.with !== 'wash-1');
  const funnelRead = s.hazardsSeen.includes('HZ-FILL-1');
  const readings = s.records.filter((r) => r.key.startsWith('titre-'));
  const to005 = readings.length > 0 && readings.every((r) => Math.abs(Math.round(r.value / 0.05) * 0.05 - r.value) < 1e-6);
  const pair = concordantPair(titresList);
  const indicator = Object.values(s.instances).some((i) => i.id.startsWith('flask-') && i.vessel?.indicators.includes('phenolphthalein'));
  const calc = (f: string) => calcs.find((c) => c.field === f)?.ok ?? null;
  return rubric.map((r) => {
    switch (r.id) {
      case 'R1': return { ...r, awarded: findings.length === 0 && titresList.length > 0 ? r.marks : Math.max(0, r.marks - findings.length), evidence: findings.length ? findings.map((f) => f.message).join(' ') : 'Burette clamped on a stand, conical flask under the tip.' };
      case 'R2': { const pts = [rinsedBurette, rinsedPipette, !funnelRead].filter(Boolean).length; return { ...r, awarded: Math.min(r.marks, pts), evidence: `Burette rinsed with NaOH: ${rinsedBurette ? 'yes' : 'no'}; pipette rinsed with the solution: ${rinsedPipette ? 'yes' : 'no'}; funnel removed before reading: ${funnelRead ? 'no' : 'yes'}.` }; }
      case 'R3': return { ...r, awarded: readings.length === 0 ? 0 : to005 ? r.marks : 0, evidence: readings.length ? (to005 ? 'All burette readings recorded to 0.05 mL.' : 'Some readings are not to the nearest 0.05 mL.') : 'No burette readings recorded.' };
      case 'R4': return { ...r, awarded: pair ? r.marks : titresList.length >= 2 ? 1 : 0, evidence: pair ? `Concordant titres ${pair[0].toFixed(2)} and ${pair[1].toFixed(2)} mL.` : `Titres: ${titresList.map((t) => t.toFixed(2)).join(', ') || 'none'}.` };
      case 'R5': { const ok = calc('c-oxalic'); return { ...r, awarded: ok === null ? null : ok ? r.marks : 0, evidence: ok === null ? 'No value entered.' : ok ? 'Correct from your recorded mass.' : 'Does not match your recorded mass.' }; }
      case 'R6': { const ok = calc('c-naoh') ?? calc('c-original'); return { ...r, awarded: ok === null ? null : ok ? r.marks : 0, evidence: ok === null ? 'No value entered.' : ok ? 'Correct from your recorded data.' : 'Does not follow from your data; check the mole ratio.' }; }
      case 'R7': return { ...r, awarded: null, evidence: indicator ? 'Phenolphthalein used. Justification is marked by your educator.' : 'No suitable indicator detected; justification is marked by your educator.' };
      default: return { ...r, awarded: null, evidence: 'Marked by your educator.' };
    }
  });
}
