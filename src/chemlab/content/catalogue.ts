// ChemLab content pack (school laboratory). Review status: DRAFT.
// Numeric values marked "candidate" must be confirmed by the scientific
// reviewer against the cited reference before the pack is published
// (docs/chemlab/04-science.md §8.3 and §12.4, gate G5).

import type { EquipmentDef, SoluteDef, SubstanceDef, HazardEvent } from '../engine/types.ts';
import { molarMass } from '../engine/stoichiometry.ts';

export const PACK_VERSION = '0.1.0-draft';
export const REVIEW_STATUS = 'draft' as const;

// ---------- solutes (acid–base behaviour per mole) ----------
export const SOLUTES: Record<string, SoluteDef> = {
  H2C2O4: { id: 'H2C2O4', name: 'oxalic acid', formula: 'H2C2O4', acidBase: { weakAcidPKa: [1.25, 4.27] } },        // candidate pKa values
  NaOH: { id: 'NaOH', name: 'sodium hydroxide', formula: 'NaOH', acidBase: { strongBaseEq: 1 } },
  HCl: { id: 'HCl', name: 'hydrochloric acid', formula: 'HCl', acidBase: { strongAcidEq: 1 } },
  CH3COOH: { id: 'CH3COOH', name: 'ethanoic acid', formula: 'CH3COOH', acidBase: { weakAcidPKa: [4.74] } },          // candidate (Ka 1.8e-5)
  NH3: { id: 'NH3', name: 'ammonia', formula: 'NH3', acidBase: { weakBasePKaH: 9.25 } },                       // candidate
  Na2CO3: { id: 'Na2CO3', name: 'sodium carbonate', formula: 'Na2CO3', acidBase: { strongBaseEq: 2, weakAcidPKa: [6.35, 10.33] } }, // candidate; carbonic acid system closed (no CO2 loss)
};

// ---------- substances ----------
export const SUBSTANCES: Record<string, SubstanceDef> = {
  'oxalic-acid-dihydrate': {
    id: 'oxalic-acid-dihydrate', name: 'Oxalic acid dihydrate (solid)', formula: 'H2C2O4·2H2O', form: 'solid',
    solid: { soluteId: 'H2C2O4', molarMass: molarMass('H2C2O4·2H2O'), molesSolutePerMole: 1 },
    hazards: ['harmful'], ghs: ['GHS07'], storage: 'toxic', appearance: 'white crystals',
    safetyNote: 'Harmful if swallowed or in contact with skin. Wear goggles and gloves; wash hands after use.',
  },
  'naoh-unknown': {
    id: 'naoh-unknown', name: 'Sodium hydroxide solution (concentration to be determined)', formula: 'NaOH(aq)', form: 'solution',
    solution: { soluteId: 'NaOH', hiddenRange: [0.09, 0.11] },
    hazards: ['corrosive'], ghs: ['GHS05'], storage: 'base', appearance: 'colourless solution',
    safetyNote: 'Causes serious eye damage even when dilute. Goggles are required.',
  },
  'naoh-0.100': {
    id: 'naoh-0.100', name: 'Sodium hydroxide solution, 0.100 mol/L (standard)', formula: 'NaOH(aq)', form: 'solution',
    solution: { soluteId: 'NaOH', conc: 0.1 },
    hazards: ['corrosive'], ghs: ['GHS05'], storage: 'base', appearance: 'colourless solution',
    safetyNote: 'Causes serious eye damage even when dilute. Goggles are required.',
  },
  'hcl-0.100': {
    id: 'hcl-0.100', name: 'Hydrochloric acid, 0.100 mol/L', formula: 'HCl(aq)', form: 'solution',
    solution: { soluteId: 'HCl', conc: 0.1 },
    hazards: ['irritant'], ghs: ['GHS07'], storage: 'acid', appearance: 'colourless solution',
    safetyNote: 'Irritating to eyes and skin. Wear goggles.',
  },
  'vinegar-diluted': {
    id: 'vinegar-diluted', name: 'Vinegar, diluted 1 in 10 (ethanoic acid, concentration to be determined)', formula: 'CH3COOH(aq)', form: 'solution',
    solution: { soluteId: 'CH3COOH', hiddenRange: [0.07, 0.09] },
    hazards: ['none'], ghs: [], storage: 'general', appearance: 'colourless solution with a vinegar smell',
    safetyNote: 'Low hazard at this dilution. Wear goggles as standard laboratory practice.',
  },
  'distilled-water': {
    id: 'distilled-water', name: 'Distilled water (wash bottle)', formula: 'H2O', form: 'water',
    hazards: ['none'], ghs: [], storage: 'general', appearance: 'colourless', safetyNote: 'No hazard.',
  },
  phenolphthalein: {
    id: 'phenolphthalein', name: 'Phenolphthalein indicator', formula: 'C20H14O4 (in ethanol)', form: 'indicator', indicator: 'phenolphthalein',
    hazards: ['flammable'], ghs: ['GHS02'], storage: 'flammable', appearance: 'colourless',
    safetyNote: 'Solution in ethanol is flammable; keep away from flames. Use 2–3 drops.',
  },
  'methyl-orange': {
    id: 'methyl-orange', name: 'Methyl orange indicator', formula: 'C14H14N3NaO3S (aq)', form: 'indicator', indicator: 'methyl-orange',
    hazards: ['harmful'], ghs: ['GHS07'], storage: 'general', appearance: 'orange', safetyNote: 'Harmful if swallowed. Use 2–3 drops.',
  },
  'bromothymol-blue': {
    id: 'bromothymol-blue', name: 'Bromothymol blue indicator', formula: 'C27H28Br2O5S (aq)', form: 'indicator', indicator: 'bromothymol-blue',
    hazards: ['irritant'], ghs: ['GHS07'], storage: 'general', appearance: 'blue-green', safetyNote: 'Irritant. Use 2–3 drops.',
  },
};

// ---------- equipment ----------
// Tolerances are candidate class values (class B glassware, school balance).
export const EQUIPMENT: Record<string, EquipmentDef> = {
  'retort-stand': { id: 'retort-stand', name: 'Retort stand', category: 'support', freeStanding: true, isVessel: false,
    description: 'Heavy base with a vertical rod.', why: 'Holds apparatus steady and upright.' },
  'burette-clamp': { id: 'burette-clamp', name: 'Burette clamp', category: 'support', freeStanding: false, isVessel: false,
    description: 'Clamp with a boss that fixes to the stand rod.', why: 'Grips the burette vertically without crushing it.' },
  'burette-50': { id: 'burette-50', name: 'Burette, 50 mL', category: 'measuring', capacityMl: 55, freeStanding: false, isVessel: true,
    volumetric: { nominalMl: 50, toleranceMl: 0.1, residualFilmMl: 0.3 },
    reading: { quantity: 'volume', resolution: 0.05, tolerance: 0.1, unit: 'mL' },
    description: 'Graduated 0.00 (top) to 50.00 mL in 0.1 mL divisions, with a tap.', why: 'Delivers a variable volume that is known accurately (read to 0.05 mL).' },
  'pipette-25': { id: 'pipette-25', name: 'Volumetric pipette, 25 mL, with filler', category: 'measuring', capacityMl: 25, freeStanding: false, isVessel: true,
    volumetric: { nominalMl: 25, toleranceMl: 0.06, residualFilmMl: 0.1 },
    description: 'Single calibration mark; use with a pipette filler, never by mouth.', why: 'Transfers one fixed volume accurately.' },
  'conical-flask-250': { id: 'conical-flask-250', name: 'Conical (Erlenmeyer) flask, 250 mL', category: 'glassware', capacityMl: 280, freeStanding: true, isVessel: true,
    description: 'Narrow neck, wide base.', why: 'Can be swirled without splashing the contents.' },
  'beaker-100': { id: 'beaker-100', name: 'Beaker, 100 mL', category: 'glassware', capacityMl: 120, freeStanding: true, isVessel: true,
    description: 'Approximate graduations only.', why: 'Holds and pours liquids; not for accurate volumes.' },
  'beaker-250': { id: 'beaker-250', name: 'Beaker, 250 mL', category: 'glassware', capacityMl: 290, freeStanding: true, isVessel: true,
    description: 'Approximate graduations only.', why: 'Holds and pours liquids; not for accurate volumes.' },
  'volumetric-flask-250': { id: 'volumetric-flask-250', name: 'Volumetric flask, 250 mL, with stopper', category: 'measuring', capacityMl: 280, freeStanding: true, isVessel: true,
    volumetric: { nominalMl: 250, toleranceMl: 0.15, residualFilmMl: 0.5 },
    description: 'One calibration mark on the neck.', why: 'Makes up a solution to an accurately known volume.' },
  'measuring-cylinder-50': { id: 'measuring-cylinder-50', name: 'Measuring cylinder, 50 mL', category: 'measuring', capacityMl: 55, freeStanding: true, isVessel: true,
    volumetric: { nominalMl: 50, toleranceMl: 0.5, residualFilmMl: 0.3 },
    description: 'Graduated in 1 mL divisions.', why: 'Measures volumes roughly (±0.5 mL); too imprecise for titration.' },
  funnel: { id: 'funnel', name: 'Filter funnel (small)', category: 'tool', freeStanding: false, isVessel: false,
    description: 'Small glass funnel.', why: 'Guides liquid into a narrow opening without spilling. Remove it before reading.' },
  'weighing-boat': { id: 'weighing-boat', name: 'Weighing boat', category: 'tool', capacityMl: 10, freeStanding: true, isVessel: true,
    description: 'Light plastic dish.', why: 'Holds solid on the balance.' },
  balance: { id: 'balance', name: 'Electronic balance (0.01 g)', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'mass', resolution: 0.01, tolerance: 0.01, unit: 'g' },
    description: 'Top-pan balance reading to 0.01 g, with tare.', why: 'Measures mass.' },
  'ph-meter': { id: 'ph-meter', name: 'pH meter (calibrated)', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'pH', resolution: 0.01, tolerance: 0.02, unit: 'pH' },
    description: 'Glass electrode, calibrated with buffers.', why: 'Measures pH directly, to plot a titration curve.' },
  'white-tile': { id: 'white-tile', name: 'White tile', category: 'tool', freeStanding: true, isVessel: false,
    description: 'Plain white ceramic tile.', why: 'Makes a faint colour change easy to see.' },
  goggles: { id: 'goggles', name: 'Safety goggles', category: 'safety', freeStanding: true, isVessel: false, description: 'Splash-proof goggles.', why: 'Protect the eyes.' },
  gloves: { id: 'gloves', name: 'Nitrile gloves', category: 'safety', freeStanding: true, isVessel: false, description: 'Disposable gloves.', why: 'Protect the skin.' },
  'lab-coat': { id: 'lab-coat', name: 'Laboratory coat', category: 'safety', freeStanding: true, isVessel: false, description: 'Cotton lab coat.', why: 'Protects skin and clothing.' },
  'stock-bottle': { id: 'stock-bottle', name: 'Reagent bottle', category: 'glassware', capacityMl: 1000, freeStanding: true, isVessel: true, description: 'Labelled stock reagent.', why: 'Stores a reagent.' },
  'wash-bottle': { id: 'wash-bottle', name: 'Wash bottle (distilled water)', category: 'tool', capacityMl: 500, freeStanding: true, isVessel: true, description: 'Squeeze bottle.', why: 'Rinses and makes up solutions with distilled water.' },
  'dropper-bottle': { id: 'dropper-bottle', name: 'Indicator dropper bottle', category: 'glassware', capacityMl: 30, freeStanding: true, isVessel: true, description: 'Dropper bottle.', why: 'Adds indicator drop by drop.' },
};

// ---------- hazard scenarios (curated; no hazardous procedures) ----------
export type HazardScenario = Omit<HazardEvent, 'kind'>;
export const HAZARDS: Record<string, HazardScenario> = {
  'HZ-PPE-1': { scenario: 'HZ-PPE-1', severity: 'warning',
    what: 'You handled a corrosive or harmful substance without safety goggles.',
    principle: 'Eye protection is worn before any chemical is handled.',
    why: 'Sodium hydroxide damages the eye even when dilute; a single splash can cause lasting injury.',
    shouldHave: 'Put on goggles from the safety station before opening any reagent.',
    recognise: 'Any substance with the corrosive (GHS05) or harmful (GHS07) pictogram needs goggles.' },
  'HZ-GLASS-1': { scenario: 'HZ-GLASS-1', severity: 'stop',
    what: 'The burette was not clamped. It toppled and broke.',
    principle: 'Tall, narrow glassware must be secured before it is filled or used.',
    why: 'A burette is top-heavy when full and cannot stand on its own.',
    shouldHave: 'Fix the clamp to the retort stand and clamp the burette vertically before filling it.',
    recognise: 'If an item cannot stand safely by itself (burettes, long tubes), it needs a clamp.' },
  'HZ-SPILL-1': { scenario: 'HZ-SPILL-1', severity: 'notice',
    what: 'Liquid spilled while pouring into a narrow opening.',
    principle: 'Use a funnel for narrow openings and pour slowly.',
    why: 'A narrow neck cannot accept a fast stream; the overflow runs down the outside.',
    shouldHave: 'Place a small funnel in the burette (and remove it afterwards).',
    recognise: 'Openings narrower than the pouring lip need a funnel.' },
  'HZ-SPILL-2': { scenario: 'HZ-SPILL-2', severity: 'notice',
    what: 'There is a spill on the bench.',
    principle: 'Spills are cleaned immediately and reported to the teacher.',
    why: 'Spilled reagent can burn skin, damage the bench and contaminate other apparatus.',
    shouldHave: 'Use the spill kit, then wipe the bench with water.',
    recognise: 'Any liquid on the bench outside a container is a spill.' },
  'HZ-FILL-1': { scenario: 'HZ-FILL-1', severity: 'notice',
    what: 'You read the burette with the funnel still in it.',
    principle: 'Remove the filling funnel before taking any reading.',
    why: 'Drops left in the funnel can run into the burette after the reading, changing the volume.',
    shouldHave: 'Remove the funnel after filling, then read the initial volume.',
    recognise: 'Anything resting in a measuring vessel can add liquid after you read it.' },
  'HZ-OVERFLOW-1': { scenario: 'HZ-OVERFLOW-1', severity: 'notice',
    what: 'The vessel overflowed.',
    principle: 'Know the capacity of the vessel before adding liquid.',
    why: 'Liquid beyond the capacity spills onto the bench.',
    shouldHave: 'Use a larger vessel or add less.',
    recognise: 'Watch the liquid level as you pour, especially near the top.' },
  'HZ-NOTARGET-1': { scenario: 'HZ-NOTARGET-1', severity: 'notice',
    what: 'You opened the burette tap with nothing underneath.',
    principle: 'Always have a receiving vessel under a tap before opening it.',
    why: 'The liquid runs onto the bench and is lost from the measurement.',
    shouldHave: 'Place the conical flask (on a white tile) under the burette tip first.',
    recognise: 'Before opening any tap or valve, check where the liquid will go.' },
};

// ---------- bench layout ----------
export const BENCH_SLOTS = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'] as const;

// ---------- experiments ----------
export interface StorageItem { id: string; equipment: string; stock?: string; location?: 'storage' | { slot: string } }

export interface ExperimentDef {
  id: string; title: string; mode: 'guided' | 'explore';
  level: string;
  curriculum: { framework: 'CAPS'; grade: number; term?: number; topic: string; verification: 'awaiting_verification'; note: string };
  aim: string; objectives: string[]; background: string[]; safety: string[];
  storage: StorageItem[];
  dataKeys: { key: string; label: string; unit: string; group?: string }[];
  rubric: { id: string; description: string; marks: number }[];
  models: string[];
  reactionsShown: { id: string; equation: string }[];
}

const storage = (items: [string, string, string?][]): StorageItem[] => items.map(([id, equipment, stock]) => ({ id, equipment, stock }));

const COMMON_STORAGE: [string, string, string?][] = [
  ['stand-1', 'retort-stand'], ['clamp-1', 'burette-clamp'], ['burette-1', 'burette-50'], ['burette-2', 'burette-50'],
  ['funnel-1', 'funnel'], ['funnel-2', 'funnel'], ['pipette-1', 'pipette-25'], ['flask-1', 'conical-flask-250'], ['flask-2', 'conical-flask-250'],
  ['beaker-1', 'beaker-100'], ['beaker-2', 'beaker-100'], ['beaker-3', 'beaker-250'], ['cylinder-1', 'measuring-cylinder-50'],
  ['tile-1', 'white-tile'], ['goggles-1', 'goggles'], ['gloves-1', 'gloves'], ['coat-1', 'lab-coat'],
  ['wash-1', 'wash-bottle', 'distilled-water'],
  ['ind-php', 'dropper-bottle', 'phenolphthalein'], ['ind-mo', 'dropper-bottle', 'methyl-orange'], ['ind-btb', 'dropper-bottle', 'bromothymol-blue'],
];

export const EXPERIMENTS: Record<string, ExperimentDef> = {
  'CL-01': {
    id: 'CL-01', mode: 'guided', level: 'school_g12',
    title: 'Standardising a sodium hydroxide solution with oxalic acid',
    curriculum: { framework: 'CAPS', grade: 12, term: 2, topic: 'Acids and bases', verification: 'awaiting_verification',
      note: 'Candidate CAPS Grade 12 Term 2 prescribed practical. Curriculum link awaiting verification against the official CAPS document.' },
    aim: 'Prepare a standard solution of oxalic acid and use it to find the concentration of a sodium hydroxide solution by titration.',
    objectives: [
      'Prepare 250.0 mL of an oxalic acid standard solution of known concentration.',
      'Titrate 25.00 mL portions of the standard with the sodium hydroxide solution until three concordant titres are obtained.',
      'Choose a suitable indicator and justify the choice.',
      'Calculate the concentration of the sodium hydroxide solution and evaluate sources of error.',
    ],
    background: [
      'H₂C₂O₄(aq) + 2NaOH(aq) → Na₂C₂O₄(aq) + 2H₂O(l)',
      'Oxalic acid is diprotic: one mole of acid reacts with two moles of sodium hydroxide.',
      'At the equivalence point the solution contains sodium oxalate, which is slightly basic.',
      'A standard solution has an accurately known concentration: c = n / V.',
    ],
    safety: [
      'Sodium hydroxide is corrosive to the eyes and skin: wear goggles throughout.',
      'Oxalic acid is harmful if swallowed or absorbed: wear gloves, wash hands afterwards.',
      'Clamp the burette before filling it; fill it below eye level using a funnel, then remove the funnel.',
      'Know where the eyewash station and spill kit are. Report every spill.',
    ],
    storage: [
      ...storage(COMMON_STORAGE),
      ...storage([['vflask-1', 'volumetric-flask-250'], ['boat-1', 'weighing-boat'], ['jar-ox', 'stock-bottle', 'oxalic-acid-dihydrate'], ['bottle-naoh', 'stock-bottle', 'naoh-unknown']]),
      { id: 'balance-1', equipment: 'balance', location: { slot: 'B8' } },
    ],
    dataKeys: [
      { key: 'mass-oxalic', label: 'Mass of oxalic acid dihydrate', unit: 'g', group: 'Standard solution' },
      ...[1, 2, 3, 4].flatMap((n) => [
        { key: `titre-${n}-initial`, label: `Titration ${n}: initial burette reading`, unit: 'mL', group: `Titration ${n}` },
        { key: `titre-${n}-final`, label: `Titration ${n}: final burette reading`, unit: 'mL', group: `Titration ${n}` },
      ]),
    ],
    rubric: [
      { id: 'R1', description: 'Apparatus correctly selected and assembled (burette clamped, pipette for aliquot, conical flask)', marks: 3 },
      { id: 'R2', description: 'Correct technique: burette rinsed with NaOH, pipette rinsed with standard, funnel removed before reading', marks: 3 },
      { id: 'R3', description: 'Readings recorded to 0.05 mL from the bottom of the meniscus', marks: 2 },
      { id: 'R4', description: 'At least two concordant titres (within 0.10 mL) and an appropriate mean', marks: 2 },
      { id: 'R5', description: 'Concentration of oxalic acid standard calculated correctly', marks: 2 },
      { id: 'R6', description: 'Concentration of NaOH calculated using the 1 : 2 mole ratio', marks: 3 },
      { id: 'R7', description: 'Suitable indicator chosen and justified', marks: 2 },
      { id: 'R8', description: 'Sources of error identified and their effect explained', marks: 3 },
    ],
    models: ['stoich.core.v1', 'analytical.ph.charge-balance.v1', 'analytical.indicator.v1', 'uncertainty.volumetric.v1'],
    reactionsShown: [{ id: 'oxalic-naoh', equation: 'H2C2O4 + 2NaOH → Na2C2O4 + 2H2O' }],
  },
  'CL-02': {
    id: 'CL-02', mode: 'guided', level: 'school_g12',
    title: 'Ethanoic acid content of vinegar',
    curriculum: { framework: 'CAPS', grade: 12, topic: 'Acids and bases', verification: 'awaiting_verification',
      note: 'Listed in CAPS-aligned sources as an alternative/informal titration. Curriculum link awaiting verification.' },
    aim: 'Determine the concentration of ethanoic acid in diluted vinegar by titration with standard sodium hydroxide.',
    objectives: ['Titrate 25.00 mL portions of diluted vinegar with 0.100 mol/L NaOH.', 'Obtain concordant titres.', 'Calculate the ethanoic acid concentration of the diluted and the original vinegar (dilution factor 10).'],
    background: ['CH₃COOH(aq) + NaOH(aq) → CH₃COONa(aq) + H₂O(l)', 'Ethanoic acid is monoprotic and weak: mole ratio 1 : 1.', 'The equivalence point is basic (about pH 8.7), so phenolphthalein is suitable.'],
    safety: ['Sodium hydroxide is corrosive to the eyes: wear goggles.', 'Clamp the burette; use a funnel and remove it before reading.'],
    storage: [...storage(COMMON_STORAGE), ...storage([['bottle-vin', 'stock-bottle', 'vinegar-diluted'], ['bottle-naoh', 'stock-bottle', 'naoh-0.100']])],
    dataKeys: [1, 2, 3, 4].flatMap((n) => [
      { key: `titre-${n}-initial`, label: `Titration ${n}: initial burette reading`, unit: 'mL', group: `Titration ${n}` },
      { key: `titre-${n}-final`, label: `Titration ${n}: final burette reading`, unit: 'mL', group: `Titration ${n}` },
    ]),
    rubric: [
      { id: 'R1', description: 'Apparatus correctly selected and assembled', marks: 3 },
      { id: 'R2', description: 'Correct rinsing and reading technique', marks: 3 },
      { id: 'R4', description: 'Concordant titres and appropriate mean', marks: 2 },
      { id: 'R6', description: 'Concentration calculated with the 1 : 1 ratio and dilution factor', marks: 4 },
      { id: 'R8', description: 'Sources of error', marks: 3 },
    ],
    models: ['stoich.core.v1', 'analytical.ph.charge-balance.v1', 'analytical.indicator.v1', 'uncertainty.volumetric.v1'],
    reactionsShown: [{ id: 'ethanoic-naoh', equation: 'CH3COOH + NaOH → CH3COONa + H2O' }],
  },
  EXPLORE: {
    id: 'EXPLORE', mode: 'explore', level: 'school_g12',
    title: 'Free exploration: acid–base laboratory',
    curriculum: { framework: 'CAPS', grade: 12, topic: 'Acids and bases', verification: 'awaiting_verification', note: 'Open investigation; not a prescribed practical.' },
    aim: 'Investigate how pH changes during titrations of strong and weak acids, and how indicators behave.',
    objectives: ['Use the pH meter to plot a titration curve.', 'Compare strong and weak acids.', 'Find which indicator suits each titration.'],
    background: ['Only the substances on the shelf can be used. ChemLab tells you when it does not model a combination.'],
    safety: ['Wear goggles. Clamp the burette. Clean spills immediately.'],
    storage: [
      ...storage(COMMON_STORAGE),
      ...storage([['bottle-naoh', 'stock-bottle', 'naoh-0.100'], ['bottle-hcl', 'stock-bottle', 'hcl-0.100'], ['bottle-vin', 'stock-bottle', 'vinegar-diluted'], ['vflask-1', 'volumetric-flask-250'], ['boat-1', 'weighing-boat'], ['jar-ox', 'stock-bottle', 'oxalic-acid-dihydrate']]),
      { id: 'balance-1', equipment: 'balance', location: { slot: 'B8' } },
      { id: 'phmeter-1', equipment: 'ph-meter', location: { slot: 'B7' } },
    ],
    dataKeys: Array.from({ length: 30 }, (_, i) => ({ key: `point-${i + 1}`, label: `Data point ${i + 1}`, unit: '' })),
    rubric: [],
    models: ['stoich.core.v1', 'analytical.ph.charge-balance.v1', 'analytical.indicator.v1', 'uncertainty.volumetric.v1'],
    reactionsShown: [],
  },
};
