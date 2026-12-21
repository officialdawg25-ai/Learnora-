// Guided procedure, hint ladder and assessment for ChemLab experiments.
// Educational intelligence: it reads engine state and the learner's own records;
// it never changes scientific results. Step completion is detected from state.

import type { Pack } from '../engine/lab.ts';
import { validateSetup, validateTitration } from '../engine/lab.ts';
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
  if (!TITRATIONS.has(experimentId)) return practicalChecks(experimentId, s, learner);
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
  if (!TITRATIONS.has(s.experimentId)) return practicalRubric(pack, s, rubric, calcs);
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

// ---------------------------------------------------------------------------
// Experiments CL-03 to CL-08
// ---------------------------------------------------------------------------
const TITRATIONS = new Set(['CL-01', 'CL-02', 'EXPLORE']);
const ok = (s: LabState) => (a: LabState['log'][number]) => !a.events.some((x) => x.kind === 'refused') && !!s;
const did = (s: LabState, type: string, pred: (a: Record<string, unknown>) => boolean = () => true) => s.log.some((e) => ok(s)(e) && e.action.type === type && pred(e.action as unknown as Record<string, unknown>));
const ppeStep = (why: string): Step => ({ id: 'ppe', title: 'Put on safety goggles',
  hints: ['What protects you before you start?', 'Look at the safety equipment rack on the right-hand wall.', why, 'Aim at the goggles on the rack and choose "Put on safety goggles".'],
  done: (s) => s.ppe.includes('goggles') });
const recordsWith = (s: LabState, prefix: string) => Object.entries(latestRecords(s)).filter(([k]) => k.startsWith(prefix));
const tubes = (s: LabState) => Object.values(s.instances).filter((i) => i.equipment === 'test-tube' && i.vessel).map((i) => i.vessel!);
const inVessel = (s: LabState, eq: string) => Object.values(s.instances).find((i) => i.equipment === eq && i.location.kind === 'in-top');

Object.assign(PROCEDURES, {
  'CL-04': [
    ppeStep('Boiling water can spit; goggles protect your eyes.'),
    { id: 'ice', title: 'Half-fill the 250 mL beaker with crushed ice (about 100 g) and stand it on the hotplate',
      hints: ['You will heat ice until it has melted and the water boils.', 'The ice tub is in the cupboard; the hotplate is on the bench.', 'Heating on a hotplate gives a steady rate of heating, so equal time intervals mean equal energy.', 'Put the 250 mL beaker on the hotplate, then hold the ice tub and spatula about 100 g of ice into the beaker.'],
      done: (s) => Object.values(s.instances).some((i) => i.location.kind === 'on-hotplate' && ((i.vessel?.iceG ?? 0) > 20 || (i.vessel?.volumeMl ?? 0) > 20)) },
    { id: 'thermometer', title: 'Put the thermometer into the ice',
      hints: ['How will you know the temperature of the contents?', 'The thermometer is in the cupboard.', 'The bulb must be surrounded by the ice and water, not touching the hot glass.', 'Hold the thermometer, aim at the beaker on the hotplate and choose "Fit thermometer to beaker".'],
      done: (s) => !!inVessel(s, 'thermometer') },
    { id: 'start', title: 'Record the starting temperature, start the stopwatch and switch the hotplate on',
      hints: ['A heating curve needs a reading at time zero.', 'Read the thermometer, then use the stopwatch and the hotplate dial.', 'Keep the heating setting the same for the whole experiment so the energy supplied per minute is constant.', 'Read the thermometer and record "Temperature at 0 s", start the stopwatch, then set the hotplate to 5 or 6.'],
      done: (s) => recordsWith(s, 'temp-').length >= 1 && did(s, 'start-timer') && Object.values(s.instances).some((i) => (i.power ?? 0) > 0) },
    { id: 'readings', title: 'Every 30 s: stir, read the thermometer and record the temperature',
      hints: ['Keep going until the water has boiled for at least two minutes.', 'Use "Wait 30 s", then stir and read.', 'Stirring makes sure the thermometer shows the temperature of the whole mixture.', 'Repeat: wait 30 s → stir → read → record the next time slot, until you have readings across both plateaus.'],
      done: (s) => recordsWith(s, 'temp-').length >= 15 },
    { id: 'off', title: 'Switch off the hotplate before it boils dry',
      hints: ['The experiment is over once the boiling plateau is clear.', 'Look at the hotplate dial.', 'An unattended beaker can boil dry and crack.', 'Set the hotplate to 0.'],
      done: (s) => recordsWith(s, 'temp-').length >= 15 && Object.values(s.instances).every((i) => !i.power) },
  ],
  'CL-06': [
    ppeStep('Silver nitrate stains skin and barium chloride is harmful; eye protection comes first.'),
    { id: 'samples', title: 'Pour about 2 mL of solution X into two clean test tubes',
      hints: ['Each test needs its own fresh sample.', 'The test tubes and solution X are in the cupboard.', 'Testing a fresh sample each time means one test cannot interfere with another.', 'Put two test tubes on the bench, hold solution X and pour 2 mL into each.'],
      done: (s) => Object.values(s.instances).filter((i) => i.equipment === 'test-tube' && (i.vessel?.volumeMl ?? 0) > 0).length >= 2 },
    { id: 'silver', title: 'Add silver nitrate to one sample and observe',
      hints: ['Which ions give a precipitate with silver ions?', 'Silver nitrate is in a brown bottle.', 'Silver chloride is white and silver bromide is cream.', 'Hold the silver nitrate, pour 2 mL into the first test tube and look closely at the colour.'],
      done: (s) => tubes(s).some((v) => (v.solutes['AgNO3'] ?? 0) > 0 || Object.keys(v.precipitates ?? {}).some((k) => k.startsWith('Ag')) || (v.solutes['NaNO3'] ?? 0) > 0 || (v.solutes['KNO3'] ?? 0) > 0) },
    { id: 'barium', title: 'Add barium chloride to the other sample and observe',
      hints: ['Which ion gives a white precipitate with barium ions?', 'Barium chloride is in the cupboard.', 'Barium sulfate is a white precipitate; chlorides and bromides of barium dissolve.', 'Pour 2 mL of barium chloride into the second test tube and look for a precipitate.'],
      done: (s) => tubes(s).some((v) => (v.solutes['BaCl2'] ?? 0) > 0 || (v.precipitates?.['BaSO4'] ?? 0) > 0) },
    { id: 'note', title: 'Write down what you saw in the notebook',
      hints: ['A result is only useful if it is recorded.', 'Open the notebook (N).', 'Record colour and whether a solid formed, for each test.', 'Write an observation such as "X + AgNO₃: white precipitate; X + BaCl₂: no change".'],
      done: (s) => s.observations.some((o) => o.author === 'learner') },
    { id: 'mass-before', title: 'Weigh 20 mL sodium chloride in a flask and 10 mL silver nitrate in a beaker together',
      hints: ['To test conservation of mass, weigh everything that will react, together.', 'Both containers go on the balance pan at the same time.', 'Mass is conserved only if nothing enters or leaves: weigh the empty beaker too after pouring.', 'Put the flask and the beaker on the balance, pour 20 mL NaCl into the flask and 10 mL AgNO₃ into the beaker, read and record "Total mass before mixing".'],
      done: (s) => 'mass-before' in latestRecords(s) },
    { id: 'mass-after', title: 'Pour the silver nitrate into the flask, put the beaker back on the pan and weigh again',
      hints: ['Everything must be on the pan again.', 'Including the empty beaker.', 'If the beaker is left off, the mass seems to decrease.', 'Remove the beaker, pour it into the flask, fit it back on the balance, read and record "Total mass after mixing".'],
      done: (s) => 'mass-after' in latestRecords(s) },
  ],
  'CL-07': [
    ppeStep('Standard laboratory practice: goggles whenever apparatus is under pressure.'),
    { id: 'first', title: 'Read the volume and pressure at 60 mL and record them',
      hints: ['Start with the plunger fully out.', 'The apparatus is on the bench.', 'Read the scale at the plunger edge and the gauge with your eye level with the needle.', 'Read the apparatus and record "Reading 1: volume" and "Reading 1: pressure".'],
      done: (s) => 'p-1' in latestRecords(s) },
    { id: 'compress', title: 'Push the plunger in 5–10 mL at a time; wait 30 s before each reading',
      hints: ['You need at least six readings across the scale.', 'Set the plunger, then use "Wait 30 s".', 'Compressing a gas quickly warms it; the pressure falls a little as it cools back to room temperature.', 'Set 50 mL, wait 30 s, read and record; repeat for 45, 40, 35, 30 and 25 mL.'],
      done: (s) => recordsWith(s, 'p-').length >= 6 },
  ],
  'CL-08': [
    ppeStep('Copper(II) sulfate and zinc sulfate are harmful; goggles and gloves.'),
    { id: 'zn', title: 'Make the zinc half-cell: zinc sulfate in a beaker with the zinc electrode',
      hints: ['Each metal stands in a solution of its own ions.', 'Zinc sulfate and the zinc strip are in the cupboard.', 'Zinc in Zn²⁺(aq) forms the Zn²⁺/Zn half-cell.', 'Put a 100 mL beaker on the bench, pour 50 mL zinc sulfate, then fit the zinc electrode into it.'],
      done: (s) => Object.values(s.instances).some((i) => i.equipment === 'zinc-electrode' && i.location.kind === 'in-top' && (s.instances[i.location.vessel].vessel?.solutes['ZnSO4'] ?? 0) > 0) },
    { id: 'cu', title: 'Make the copper half-cell: 1.0 mol/L copper(II) sulfate with the copper electrode',
      hints: ['The second half-cell uses the other metal.', 'Use a second, clean beaker.', 'Copper in Cu²⁺(aq) forms the Cu²⁺/Cu half-cell.', 'Pour 50 mL of 1.0 mol/L copper(II) sulfate into another beaker and fit the copper electrode.'],
      done: (s) => Object.values(s.instances).some((i) => i.equipment === 'copper-electrode' && i.location.kind === 'in-top' && (s.instances[i.location.vessel].vessel?.solutes['CuSO4'] ?? 0) > 0) },
    { id: 'bridge', title: 'Join the half-cells with the salt bridge',
      hints: ['Two separate beakers do not make a circuit yet.', 'Something must let ions move between them.', 'The salt bridge keeps each solution neutral as the cell works.', 'Stand both beakers in the same bench area, hold the salt bridge, aim at one beaker and choose to connect it to the other.'],
      done: (s) => Object.values(s.instances).some((i) => i.location.kind === 'bridge') },
    { id: 'measure', title: 'Connect the voltmeter (red to copper, black to zinc), read and record',
      hints: ['Which electrode is positive?', 'The cathode is where reduction happens.', 'Copper is the cathode (positive), zinc the anode (negative); red (+) goes to the positive terminal.', 'Aim at the voltmeter, choose "Red lead to copper, black lead to zinc", read it and record "Cell potential, 1.0 mol/L CuSO₄".'],
      done: (s) => 'emf-standard' in latestRecords(s) },
    { id: 'dilute', title: 'Repeat with 0.10 mol/L copper(II) sulfate and record',
      hints: ['What happens to the emf when [Cu²⁺] is lower?', 'Change only the copper half-cell.', 'Lowering the concentration at the cathode makes reduction less favourable.', 'Lift out the bridge and copper electrode, empty the copper beaker, refill with 0.10 mol/L CuSO₄, rebuild the cell, read and record "Cell potential, 0.10 mol/L CuSO₄".'],
      done: (s) => 'emf-dilute' in latestRecords(s) },
  ],
  'CL-03': [
    ppeStep('Hydrochloric acid irritates the eyes.'),
    { id: 'plan', title: 'Work out the maximum volume of CO₂ from 0.30 g of calcium carbonate',
      hints: ['Will the gas fit in a 100 mL syringe?', 'Use n = m/M, then the mole ratio and the molar volume.', 'n(CaCO₃) = n(CO₂); V = n × 24.5 L/mol at about 25 °C.', '0.30 g ÷ 100.09 g/mol = 0.0030 mol; × 24.5 L/mol ≈ 73 mL, so 0.30 g fits.'],
      done: (s) => did(s, 'add-solid') },
    { id: 'chips', title: 'Run 1: 25 mL of 1.0 mol/L HCl in a flask, add 0.30 g marble chips, connect the gas syringe at once',
      hints: ['Gas lost before the syringe is connected is not measured.', 'Measure the acid with the measuring cylinder or pour 25 mL.', 'Connect the syringe straight after adding the solid, then start the stopwatch.', 'Pour 25 mL HCl into flask 1, spatula 0.30 g chips in, connect the gas syringe, start the stopwatch.'],
      done: (s) => recordsWith(s, 'chips-').length >= 1 },
    { id: 'chips-readings', title: 'Record the gas volume every 30 s for 5 minutes',
      hints: ['Read the syringe at the same intervals.', 'Use "Wait 30 s" between readings.', 'Read the plunger edge against the scale with your eye level.', 'Wait 30 s → read the syringe → record the next "Chips" time slot, up to 300 s.'],
      done: (s) => recordsWith(s, 'chips-').length >= 8 },
    { id: 'powder', title: 'Run 2: repeat with 0.30 g powder and fresh acid',
      hints: ['Change only one variable.', 'Use the second flask and reset the syringe.', 'Same mass, same acid volume and concentration: only the surface area changes.', 'Disconnect the syringe (it resets), pour 25 mL HCl into flask 2, add 0.30 g powder, connect, start the stopwatch, record every 30 s.'],
      done: (s) => recordsWith(s, 'powder-').length >= 8 },
  ],
  'CL-05': [
    ppeStep('The basin and hotplate become hot, and salt can spit; goggles.'),
    { id: 'weigh', title: 'Weigh about 5 g of the mixture in a weighing boat',
      hints: ['You need the starting mass to work out a percentage.', 'Tare the balance with the empty boat.', 'Record the actual mass shown, not the target.', 'Put the boat on the balance, press TARE, spatula about 5 g of mixture in, read and record "Mass of mixture".'],
      done: (s) => 'mass-mixture' in latestRecords(s) },
    { id: 'dissolve', title: 'Tip the mixture into the 250 mL beaker, add about 40 mL water and stir',
      hints: ['Which part of the mixture dissolves?', 'Use the wash bottle and the glass rod.', 'Salt dissolves; sand does not. Stirring speeds up dissolving.', 'Tip the boat into the beaker and rinse it in, add 40 mL distilled water, then stir.'],
      done: (s) => Object.values(s.instances).some((i) => i.equipment === 'beaker-250' && (i.vessel?.solutes['NaCl'] ?? 0) > 0) },
    { id: 'basin', title: 'Weigh the empty evaporating basin and record it',
      hints: ['You will weigh the salt in the basin later.', 'Put the clean, dry basin on the balance.', 'Weighing the container first lets you subtract it.', 'Put the basin on the balance (after zeroing it empty), read and record "Mass of empty evaporating basin".'],
      done: (s) => 'mass-basin' in latestRecords(s) },
    { id: 'filter', title: 'Filter into the basin, then wash the residue with a little water',
      hints: ['Separate the sand from the salt solution.', 'The filter funnel rests in the basin.', 'The wet filter paper holds some salt solution; a little fresh water washes it through.', 'Fit the filter funnel to the basin, pour all the mixture in, then pour 10 mL of distilled water through twice.'],
      done: (s) => Object.values(s.instances).some((i) => i.equipment === 'filter-funnel' && (i.vessel?.solidsG['sand'] ?? 0) > 0) },
    { id: 'evaporate', title: 'Evaporate on the hotplate; turn the heat down when crystals appear, then dry',
      hints: ['How do you get the salt back from the solution?', 'Remove the filter funnel and put the basin on the hotplate.', 'Near dryness the crust traps steam and the salt spits; heat gently, then finish in the drying oven.', 'Put the basin on the hotplate at 5–6, wait, turn it to 0 when little liquid is left, then "Dry in the oven".'],
      done: (s) => Object.values(s.instances).some((i) => i.equipment === 'evaporating-basin' && (i.vessel?.solidsG['salt-solid'] ?? 0) > 0 && i.vessel?.volumeMl === 0) },
    { id: 'reweigh', title: 'Weigh the basin with the dry salt and record it',
      hints: ['The difference gives the mass of salt.', 'Back on the balance.', 'Weigh only once it is cool and dry.', 'Put the basin on the balance, read and record "Mass of basin + dry salt".'],
      done: (s) => 'mass-basin-salt' in latestRecords(s) },
  ],
} satisfies Record<string, Step[]>);

Object.assign(CALC_FIELDS, {
  'CL-04': [{ key: 'mp', label: 'Melting point from your data', unit: '°C' }, { key: 'bp', label: 'Boiling point from your data', unit: '°C' }],
  'CL-06': [{ key: 'mass-change', label: 'Change in mass (after − before)', unit: 'g' }],
  'CL-07': [{ key: 'pv-mean', label: 'Mean of p × V', unit: 'kPa·mL' }],
  'CL-08': [{ key: 'e0-cell', label: 'E°cell from the table', unit: 'V' }, { key: 'percent-diff', label: 'Difference: measured vs E°cell', unit: '%' }],
  'CL-03': [{ key: 'rate-chips', label: 'Average rate, chips, first 60 s', unit: 'mL/s' }, { key: 'rate-powder', label: 'Average rate, powder, first 60 s', unit: 'mL/s' }],
  'CL-05': [{ key: 'mass-salt', label: 'Mass of salt recovered', unit: 'g' }, { key: 'percent-salt', label: 'Percentage of salt in the mixture', unit: '%' }],
});

const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null; };

function practicalChecks(experimentId: string, s: LabState, learner: Record<string, number | null>): CalcCheck[] {
  const r = latestRecords(s); const out: CalcCheck[] = [];
  const L = (k: string) => learner[k] ?? null;
  const abs = (a: number | null, b: number | null, tol: number) => (a === null || b === null ? null : Math.abs(a - b) <= tol);
  const rel = (a: number | null, b: number | null, tol: number) => (a === null || b === null ? null : Math.abs(a - b) <= Math.abs(b) * tol + 1e-12);
  const push = (field: string, expected: number | null, okFn: (a: number | null, b: number | null) => boolean | null, working: string) => out.push({ field, expected, learner: L(field), ok: okFn(L(field), expected), working });
  if (experimentId === 'CL-04') {
    const temps = Object.entries(r).filter(([k]) => k.startsWith('temp-')).map(([, v]) => v);
    const low = temps.filter((t) => t <= 3); const max = temps.length ? Math.max(...temps) : null;
    const high = max === null ? [] : temps.filter((t) => t >= max - 1);
    const mp = low.length >= 2 ? median(low) : null; const bp = high.length >= 2 ? median(high) : null;
    push('mp', mp, (a, b) => abs(a, b, 1), mp !== null ? `Your readings stay near ${mp.toFixed(1)} °C while the ice melts (${low.length} readings).` : 'Record at least two readings on the melting plateau.');
    push('bp', bp, (a, b) => abs(a, b, 1), bp !== null ? `Your readings stay near ${bp.toFixed(1)} °C while the water boils (${high.length} readings).` : 'Record at least two readings on the boiling plateau.');
  } else if (experimentId === 'CL-06') {
    const d = r['mass-before'] !== undefined && r['mass-after'] !== undefined ? r['mass-after'] - r['mass-before'] : null;
    push('mass-change', d, (a, b) => abs(a, b, 0.005), d !== null ? `${r['mass-after'].toFixed(2)} − ${r['mass-before'].toFixed(2)} = ${d.toFixed(2)} g` : 'Record both masses first.');
  } else if (experimentId === 'CL-07') {
    const pv: number[] = [];
    for (let n = 1; n <= 6; n++) if (r[`p-${n}`] !== undefined && r[`v-${n}`] !== undefined) pv.push(r[`p-${n}`] * r[`v-${n}`]);
    const mean = pv.length ? pv.reduce((a, b) => a + b, 0) / pv.length : null;
    push('pv-mean', mean, (a, b) => rel(a, b, 0.01), mean !== null ? `p × V for each reading: ${pv.map((x) => x.toFixed(0)).join(', ')}; mean ${mean.toFixed(0)} kPa·mL` : 'Record volume and pressure pairs first.');
  } else if (experimentId === 'CL-08') {
    push('e0-cell', 1.10, (a, b) => abs(a, b, 0.005), 'E°cell = E°(Cu²⁺/Cu) − E°(Zn²⁺/Zn) = 0.34 − (−0.76) = 1.10 V');
    const m = r['emf-standard']; const pct = m !== undefined ? (Math.abs(m - 1.10) / 1.10) * 100 : null;
    push('percent-diff', pct, (a, b) => abs(a, b, 0.5), pct !== null ? `|${m!.toFixed(2)} − 1.10| ÷ 1.10 × 100 = ${pct.toFixed(1)} %` : 'Record the measured cell potential first.');
  } else if (experimentId === 'CL-03') {
    for (const run of ['chips', 'powder']) {
      const v0 = r[`${run}-0`], v60 = r[`${run}-60`];
      const rate = v0 !== undefined && v60 !== undefined ? (v60 - v0) / 60 : null;
      push(`rate-${run}`, rate, (a, b) => (a === null || b === null ? null : Math.abs(a - b) <= Math.max(0.005, Math.abs(b) * 0.02)), rate !== null ? `(${v60.toFixed(0)} − ${v0.toFixed(0)}) mL ÷ 60 s = ${rate.toFixed(3)} mL/s` : `Record the ${run} volumes at 0 s and 60 s.`);
    }
  } else if (experimentId === 'CL-05') {
    const m = r['mass-basin-salt'] !== undefined && r['mass-basin'] !== undefined ? r['mass-basin-salt'] - r['mass-basin'] : null;
    push('mass-salt', m, (a, b) => abs(a, b, 0.005), m !== null ? `${r['mass-basin-salt'].toFixed(2)} − ${r['mass-basin'].toFixed(2)} = ${m.toFixed(2)} g` : 'Record both basin masses first.');
    const pct = m !== null && r['mass-mixture'] ? (m / r['mass-mixture']) * 100 : null;
    push('percent-salt', pct, (a, b) => rel(a, b, 0.005), pct !== null ? `${m!.toFixed(2)} ÷ ${r['mass-mixture'].toFixed(2)} × 100 = ${pct.toFixed(1)} %` : 'Needs the mass of salt and of the mixture.');
  }
  return out;
}

function practicalRubric(pack: Pack, s: LabState, rubric: { id: string; description: string; marks: number }[], calcs: CalcCheck[]): RubricResult[] {
  const r = latestRecords(s);
  const calc = (f: string) => calcs.find((c) => c.field === f)?.ok ?? null;
  const both = (a: string, b: string) => { const x = calc(a), y = calc(b); return x === null && y === null ? null : (x ? 1 : 0) + (y ? 1 : 0); };
  const errors = validateSetup(pack, s).filter((f) => f.severity === 'error');
  const educator = (row: { id: string; description: string; marks: number }, note = 'Marked by your educator.'): RubricResult => ({ ...row, awarded: null, evidence: note });
  const scored = (row: { id: string; description: string; marks: number }, awarded: number | null, evidence: string): RubricResult => ({ ...row, awarded: awarded === null ? null : Math.max(0, Math.min(row.marks, awarded)), evidence });
  return rubric.map((row) => {
    switch (`${s.experimentId}:${row.id}`) {
      case 'CL-04:R1': return scored(row, errors.length ? row.marks - errors.length : row.marks, errors.length ? errors.map((e) => e.message).join(' ') : 'Beaker on the hotplate with the thermometer in it.');
      case 'CL-04:R2': { const t = Object.entries(r).filter(([k]) => k.startsWith('temp-')); const half = t.every(([, v]) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6); return scored(row, t.length >= 10 ? (half ? row.marks : row.marks - 1) : Math.floor(t.length / 4), `${t.length} temperatures recorded${half ? ', all to 0.5 °C' : '; some not to 0.5 °C'}.`); }
      case 'CL-04:R3': { const n = both('mp', 'bp'); return scored(row, n === null ? null : n * (row.marks / 2), n === null ? 'No values entered.' : `${n} of 2 plateau temperatures agree with your data.`); }
      case 'CL-06:R2': { const n = s.observations.filter((o) => o.author === 'learner' && /precipitate|white|cream|no change|clear/i.test(o.text)).length; return scored(row, n >= 2 ? row.marks : n, `${n} observation(s) describing the test results.`); }
      case 'CL-06:R4': return scored(row, ('mass-before' in r ? 1.5 : 0) + ('mass-after' in r ? 1.5 : 0), `Before: ${'mass-before' in r ? 'recorded' : 'missing'}; after: ${'mass-after' in r ? 'recorded' : 'missing'}.`);
      case 'CL-06:R5': { const ok = calc('mass-change'); return scored(row, ok === null ? null : ok ? 2 : 0, ok === null ? 'No value entered. The conclusion is marked by your educator.' : ok ? 'Mass change correct from your data (conclusion marked by your educator).' : 'Mass change does not follow from your data.'); }
      case 'CL-07:R1': { const vs = [1, 2, 3, 4, 5, 6].map((n) => r[`v-${n}`]).filter((v) => v !== undefined) as number[]; const span = vs.length ? Math.max(...vs) - Math.min(...vs) : 0; return scored(row, vs.length >= 6 && span >= 25 ? row.marks : vs.length >= 4 ? 1 : 0, `${vs.length} readings spanning ${span} mL.`); }
      case 'CL-07:R2': { const ps = s.measurements.filter((m) => m.quantity === 'pressure'); const unsettled = ps.filter((m) => m.effects.some((e) => e.source === 'technique')).length; return scored(row, ps.length === 0 ? 0 : unsettled === 0 ? row.marks : unsettled <= 1 ? 1 : 0, ps.length ? `${unsettled} of ${ps.length} pressure readings were taken before the air had returned to room temperature.` : 'No pressure readings.'); }
      case 'CL-07:R3': { const ok = calc('pv-mean'); return scored(row, ok === null ? null : ok ? row.marks : 0, ok === null ? 'No value entered.' : ok ? 'Mean p × V correct from your data.' : 'Does not follow from your data.'); }
      case 'CL-08:R1': { const v = s.measurements.filter((m) => m.quantity === 'potential difference' && Math.abs(m.trueValue) > 0.5); return scored(row, v.length ? row.marks : errors.length ? 0 : 1, v.length ? 'A working cell was measured.' : errors.map((e) => e.message).join(' ') || 'No working cell measured.'); }
      case 'CL-08:R2': return scored(row, r['emf-standard'] === undefined ? 0 : r['emf-standard'] > 0 ? row.marks : 0, r['emf-standard'] === undefined ? 'No reading recorded.' : r['emf-standard'] > 0 ? 'Positive reading: red lead on the cathode.' : 'Negative reading: the leads were reversed.');
      case 'CL-08:R3': { const ok = calc('e0-cell'); return scored(row, ok === null ? null : ok ? row.marks : 0, ok === null ? 'No value entered.' : ok ? 'Correct.' : 'Check E°cathode − E°anode.'); }
      case 'CL-08:R4': { const ok = calc('percent-diff'); return scored(row, ok === null ? null : ok ? row.marks : 0, ok === null ? 'No value entered.' : ok ? 'Correct from your measurement.' : 'Does not follow from your measurement.'); }
      case 'CL-03:R1': {
        const solids = s.log.filter((e) => ok(s)(e) && e.action.type === 'add-solid').map((e) => e.action as { grams: number });
        const pours = s.log.filter((e) => ok(s)(e) && e.action.type === 'pour' && String((e.action as { to: string }).to).startsWith('flask-')).map((e) => e.action as { volumeMl: number });
        const fair = solids.length >= 2 && Math.abs(solids[0].grams - solids[1].grams) < 0.011 && pours.length >= 2 && Math.abs(pours[0].volumeMl - pours[1].volumeMl) < 0.5;
        return scored(row, fair ? row.marks : solids.length >= 2 ? 1 : 0, fair ? 'Same mass of solid and same volume of acid in both runs.' : 'The two runs did not use the same amounts.');
      }
      case 'CL-03:R2': { const a = recordsWith(s, 'chips-').length, b = recordsWith(s, 'powder-').length; return scored(row, (a >= 8 ? 1.5 : 0) + (b >= 8 ? 1.5 : 0), `${a} chips and ${b} powder readings.`); }
      case 'CL-03:R3': { const n = both('rate-chips', 'rate-powder'); return scored(row, n === null ? null : n * 1.5, n === null ? 'No values entered.' : `${n} of 2 rates agree with your data.`); }
      case 'CL-05:R1': return scored(row, 'mass-mixture' in r ? row.marks : 0, 'mass-mixture' in r ? 'Recorded.' : 'Not recorded.');
      case 'CL-05:R2': { const filtered = Object.values(s.instances).some((i) => i.equipment === 'filter-funnel' && (i.vessel?.solidsG['sand'] ?? 0) > 0); const washes = s.log.filter((e) => ok(s)(e) && e.action.type === 'pour' && Object.values(s.instances).some((f) => f.equipment === 'filter-funnel' && f.location.kind === 'in-top' && f.location.vessel === (e.action as { to: string }).to)).length; return scored(row, (filtered ? 2 : 0) + (washes >= 2 ? 1 : 0), `Sand filtered off: ${filtered ? 'yes' : 'no'}; residue washed: ${washes >= 2 ? 'yes' : 'not detected'}.`); }
      case 'CL-05:R3': { const bad = ['HZ-SPIT-1', 'HZ-BOILDRY-1'].filter((h) => s.hazardsSeen.includes(h)); return scored(row, row.marks - bad.length, bad.length ? `Safety notices during evaporation: ${bad.join(', ')}.` : 'Evaporated without spitting or boiling dry.'); }
      case 'CL-05:R4': { const n = both('mass-salt', 'percent-salt'); return scored(row, n === null ? null : n * 2, n === null ? 'No values entered.' : `${n} of 2 values agree with your data.`); }
      default: return educator(row);
    }
  });
}
