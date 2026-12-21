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
  // Salts treated as neutral for pH (hydrolysis of Zn²⁺/Cu²⁺ is neglected; level 3).
  NaCl: { id: 'NaCl', name: 'sodium chloride', formula: 'NaCl', acidBase: {}, crystal: { substance: 'salt-solid', solubilityG100: 36.0 } }, // candidate, 20 °C
  KBr: { id: 'KBr', name: 'potassium bromide', formula: 'KBr', acidBase: {} },
  AgNO3: { id: 'AgNO3', name: 'silver nitrate', formula: 'AgNO3', acidBase: {} },
  BaCl2: { id: 'BaCl2', name: 'barium chloride', formula: 'BaCl2', acidBase: {} },
  Na2SO4: { id: 'Na2SO4', name: 'sodium sulfate', formula: 'Na2SO4', acidBase: {} },
  NaNO3: { id: 'NaNO3', name: 'sodium nitrate', formula: 'NaNO3', acidBase: {} },
  KNO3: { id: 'KNO3', name: 'potassium nitrate', formula: 'KNO3', acidBase: {} },
  'Ba(NO3)2': { id: 'Ba(NO3)2', name: 'barium nitrate', formula: 'Ba(NO3)2', acidBase: {} },
  CaCl2: { id: 'CaCl2', name: 'calcium chloride', formula: 'CaCl2', acidBase: {} },
  ZnSO4: { id: 'ZnSO4', name: 'zinc sulfate', formula: 'ZnSO4', acidBase: {}, metalIon: 'Zn' },
  CuSO4: { id: 'CuSO4', name: 'copper(II) sulfate', formula: 'CuSO4', acidBase: {}, metalIon: 'Cu', colour: { rgb: [18, 92, 214], name: 'blue', alphaPerMolar: 0.9 } },
};
for (const s of Object.values(SOLUTES)) s.molarMass ??= molarMass(s.formula);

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

const solution = (id: string, name: string, formula: string, soluteId: string, conc: number, hazards: SubstanceDef['hazards'], ghs: string[], safetyNote: string, storage: SubstanceDef['storage'] = 'general', appearance = 'colourless solution'): SubstanceDef =>
  ({ id, name, formula, form: 'solution', solution: { soluteId, conc }, hazards, ghs, safetyNote, storage, appearance });

Object.assign(SUBSTANCES, {
  'crushed-ice': { id: 'crushed-ice', name: 'Crushed ice (solid)', formula: 'H2O(s)', form: 'ice', hazards: ['none'], ghs: [], storage: 'general', appearance: 'crushed ice', safetyNote: 'No chemical hazard. Wipe up meltwater to avoid slipping.' },
  'salt-solid': { id: 'salt-solid', name: 'Sodium chloride (solid)', formula: 'NaCl', form: 'solid', solid: { soluteId: 'NaCl', molarMass: molarMass('NaCl'), molesSolutePerMole: 1 }, hazards: ['none'], ghs: [], storage: 'general', appearance: 'white salt crystals', safetyNote: 'Low hazard.' },
  sand: { id: 'sand', name: 'Sand (solid)', formula: 'SiO2', form: 'solid', suspends: true, hazards: ['none'], ghs: [], storage: 'general', appearance: 'sand', safetyNote: 'Low hazard. Do not pour down the sink.' },
  'sand-salt-mixture': { id: 'sand-salt-mixture', name: 'Mixture of sand and salt (solid)', formula: 'SiO2 + NaCl', form: 'solid', mixture: { first: 'salt-solid', second: 'sand', firstFractionRange: [0.25, 0.45] }, hazards: ['none'], ghs: [], storage: 'general', appearance: 'grey mixture of sand and salt', safetyNote: 'Low hazard. Sand goes in the solid waste, not the sink.' },
  'marble-chips': { id: 'marble-chips', name: 'Marble chips, calcium carbonate (solid)', formula: 'CaCO3', form: 'solid', hazards: ['none'], ghs: [], storage: 'general', appearance: 'white marble chips', safetyNote: 'Low hazard.' },
  'marble-powder': { id: 'marble-powder', name: 'Powdered calcium carbonate (solid)', formula: 'CaCO3', form: 'solid', hazards: ['irritant'], ghs: [], storage: 'general', appearance: 'fine white powder', safetyNote: 'Dust may irritate the eyes. Wear goggles.' },
  'hcl-1.0': solution('hcl-1.0', 'Hydrochloric acid, 1.0 mol/L', 'HCl(aq)', 'HCl', 1.0, ['irritant'], ['GHS07'], 'Irritating to eyes and skin. Wear goggles.', 'acid'),
  'hcl-0.5': solution('hcl-0.5', 'Hydrochloric acid, 0.50 mol/L', 'HCl(aq)', 'HCl', 0.5, ['irritant'], ['GHS07'], 'Irritating to eyes and skin. Wear goggles.', 'acid'),
  'agno3-0.1': solution('agno3-0.1', 'Silver nitrate solution, 0.10 mol/L', 'AgNO3(aq)', 'AgNO3', 0.1, ['irritant', 'toxic-environment'], ['GHS07', 'GHS09'], 'Stains skin and clothing dark. Wear goggles and gloves. Collect waste; never pour down the sink.', 'oxidiser'),
  'nacl-0.1': solution('nacl-0.1', 'Sodium chloride solution, 0.10 mol/L', 'NaCl(aq)', 'NaCl', 0.1, ['none'], [], 'Low hazard.'),
  'kbr-0.1': solution('kbr-0.1', 'Potassium bromide solution, 0.10 mol/L', 'KBr(aq)', 'KBr', 0.1, ['none'], [], 'Low hazard.'),
  'bacl2-0.1': solution('bacl2-0.1', 'Barium chloride solution, 0.10 mol/L', 'BaCl2(aq)', 'BaCl2', 0.1, ['harmful'], ['GHS07'], 'Harmful if swallowed. Wear goggles and gloves; wash hands afterwards.', 'toxic'),
  'na2so4-0.1': solution('na2so4-0.1', 'Sodium sulfate solution, 0.10 mol/L', 'Na2SO4(aq)', 'Na2SO4', 0.1, ['none'], [], 'Low hazard.'),
  'unknown-x': { id: 'unknown-x', name: 'Solution X (identity to be determined)', formula: '?', form: 'solution', solution: { hiddenChoice: ['NaCl', 'KBr', 'Na2SO4'], conc: 0.1 }, hazards: ['none'], ghs: [], storage: 'general', appearance: 'colourless solution', safetyNote: 'Treat an unknown as hazardous: goggles and gloves.' },
  'znso4-1.0': solution('znso4-1.0', 'Zinc sulfate solution, 1.0 mol/L', 'ZnSO4(aq)', 'ZnSO4', 1.0, ['harmful', 'toxic-environment'], ['GHS07', 'GHS09'], 'Harmful if swallowed; toxic to aquatic life. Collect waste.'),
  'cuso4-1.0': solution('cuso4-1.0', 'Copper(II) sulfate solution, 1.0 mol/L', 'CuSO4(aq)', 'CuSO4', 1.0, ['harmful', 'toxic-environment'], ['GHS07', 'GHS09'], 'Harmful if swallowed; irritates eyes; toxic to aquatic life. Collect waste.', 'general', 'blue solution'),
  'cuso4-0.10': solution('cuso4-0.10', 'Copper(II) sulfate solution, 0.10 mol/L', 'CuSO4(aq)', 'CuSO4', 0.1, ['harmful', 'toxic-environment'], ['GHS07', 'GHS09'], 'Harmful if swallowed; toxic to aquatic life. Collect waste.', 'general', 'pale blue solution'),
} satisfies Record<string, SubstanceDef>);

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
  'conical-flask-250': { id: 'conical-flask-250', name: 'Conical (Erlenmeyer) flask, 250 mL', category: 'glassware', capacityMl: 280, freeStanding: true, isVessel: true, emptyMassG: 110,
    description: 'Narrow neck, wide base.', why: 'Can be swirled without splashing the contents.' },
  'beaker-100': { id: 'beaker-100', name: 'Beaker, 100 mL', category: 'glassware', capacityMl: 120, freeStanding: true, isVessel: true, emptyMassG: 48,
    description: 'Approximate graduations only.', why: 'Holds and pours liquids; not for accurate volumes.' },
  'beaker-250': { id: 'beaker-250', name: 'Beaker, 250 mL', category: 'glassware', capacityMl: 290, freeStanding: true, isVessel: true, emptyMassG: 75,
    description: 'Approximate graduations only.', why: 'Holds and pours liquids; not for accurate volumes.' },
  'volumetric-flask-250': { id: 'volumetric-flask-250', name: 'Volumetric flask, 250 mL, with stopper', category: 'measuring', capacityMl: 280, freeStanding: true, isVessel: true,
    volumetric: { nominalMl: 250, toleranceMl: 0.15, residualFilmMl: 0.5 },
    description: 'One calibration mark on the neck.', why: 'Makes up a solution to an accurately known volume.' },
  'measuring-cylinder-50': { id: 'measuring-cylinder-50', name: 'Measuring cylinder, 50 mL', category: 'measuring', capacityMl: 55, freeStanding: true, isVessel: true,
    volumetric: { nominalMl: 50, toleranceMl: 0.5, residualFilmMl: 0.3 },
    description: 'Graduated in 1 mL divisions.', why: 'Measures volumes roughly (±0.5 mL); too imprecise for titration.' },
  funnel: { id: 'funnel', name: 'Filter funnel (small)', category: 'tool', freeStanding: false, isVessel: false,
    description: 'Small glass funnel.', why: 'Guides liquid into a narrow opening without spilling. Remove it before reading.' },
  'weighing-boat': { id: 'weighing-boat', name: 'Weighing boat', category: 'tool', capacityMl: 10, freeStanding: true, isVessel: true, emptyMassG: 1.85,
    description: 'Light plastic dish.', why: 'Holds solid on the balance.' },
  balance: { id: 'balance', name: 'Electronic balance (0.01 g)', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'mass', resolution: 0.01, tolerance: 0.01, unit: 'g' }, maxG: 400,
    description: 'Top-pan balance reading to 0.01 g (maximum 400 g), with tare.', why: 'Measures mass.' },
  'ph-meter': { id: 'ph-meter', name: 'pH meter (calibrated)', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'pH', resolution: 0.01, tolerance: 0.02, unit: 'pH' },
    description: 'Glass electrode, calibrated with buffers.', why: 'Measures pH directly, to plot a titration curve.' },
  'white-tile': { id: 'white-tile', name: 'White tile', category: 'tool', freeStanding: true, isVessel: false,
    description: 'Plain white ceramic tile.', why: 'Makes a faint colour change easy to see.' },
  goggles: { id: 'goggles', name: 'Safety goggles', category: 'safety', freeStanding: true, isVessel: false, description: 'Splash-proof goggles.', why: 'Protect the eyes.' },
  gloves: { id: 'gloves', name: 'Nitrile gloves', category: 'safety', freeStanding: true, isVessel: false, description: 'Disposable gloves.', why: 'Protect the skin.' },
  'lab-coat': { id: 'lab-coat', name: 'Laboratory coat', category: 'safety', freeStanding: true, isVessel: false, description: 'Cotton lab coat.', why: 'Protects skin and clothing.' },
  hotplate: { id: 'hotplate', name: 'Hotplate', category: 'instrument', freeStanding: true, isVessel: false,
    description: 'Electric hotplate with a dial from 0 (off) to 6.', why: 'Heats at a steady rate without a flame.' },
  thermometer: { id: 'thermometer', name: 'Thermometer, −10 to 110 °C', category: 'measuring', freeStanding: false, isVessel: false,
    reading: { quantity: 'temperature', resolution: 0.5, tolerance: 0.5, unit: '°C' },
    description: 'Liquid-in-glass thermometer graduated in 1 °C, read to 0.5 °C.', why: 'Measures temperature; the bulb must be in the liquid, not touching the glass.' },
  stopwatch: { id: 'stopwatch', name: 'Stopwatch', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'time', resolution: 1, tolerance: 0, unit: 's' },
    description: 'Digital stopwatch.', why: 'Times readings at equal intervals.' },
  'test-tube': { id: 'test-tube', name: 'Test tube (in a rack)', category: 'glassware', capacityMl: 20, freeStanding: true, isVessel: true, emptyMassG: 12,
    description: 'Small tube standing in a test-tube rack.', why: 'Small-scale tests with a few millilitres.' },
  'evaporating-basin': { id: 'evaporating-basin', name: 'Evaporating basin', category: 'glassware', capacityMl: 100, freeStanding: true, isVessel: true, emptyMassG: 60,
    description: 'Shallow porcelain dish.', why: 'A large surface lets water evaporate quickly, leaving the dissolved solid.' },
  'filter-funnel': { id: 'filter-funnel', name: 'Filter funnel with filter paper', category: 'tool', capacityMl: 60, freeStanding: false, isVessel: true,
    description: 'Glass funnel lined with folded filter paper.', why: 'Lets the solution through and keeps insoluble solid back as a residue.' },
  'gas-syringe-100': { id: 'gas-syringe-100', name: 'Gas syringe, 100 mL, with bung and delivery tube', category: 'measuring', freeStanding: false, isVessel: false,
    reading: { quantity: 'volume', resolution: 1, tolerance: 1, unit: 'mL' },
    description: 'Glass syringe graduated in 1 mL; the plunger moves out as gas enters.', why: 'Measures the volume of gas produced over time.' },
  'boyle-apparatus': { id: 'boyle-apparatus', name: "Boyle's law apparatus", category: 'measuring', freeStanding: true, isVessel: false,
    reading: { quantity: 'pressure', resolution: 1, tolerance: 1, unit: 'kPa' },
    description: 'Sealed syringe of air (20–60 mL scale) joined by short tubing to an absolute pressure gauge.', why: 'Changes the volume of a fixed mass of gas at constant temperature and measures its pressure.' },
  voltmeter: { id: 'voltmeter', name: 'Digital voltmeter with leads', category: 'instrument', freeStanding: true, isVessel: false,
    reading: { quantity: 'voltage', resolution: 0.01, tolerance: 0.01, unit: 'V' },
    description: 'High-resistance digital voltmeter; red (+) and black (COM) leads with crocodile clips.', why: 'Measures the potential difference of a cell without drawing current.' },
  'zinc-electrode': { id: 'zinc-electrode', name: 'Zinc electrode (strip)', category: 'tool', freeStanding: false, isVessel: false,
    description: 'Clean strip of zinc metal.', why: 'The metal of the Zn²⁺/Zn half-cell.' },
  'copper-electrode': { id: 'copper-electrode', name: 'Copper electrode (strip)', category: 'tool', freeStanding: false, isVessel: false,
    description: 'Clean strip of copper metal.', why: 'The metal of the Cu²⁺/Cu half-cell.' },
  'salt-bridge': { id: 'salt-bridge', name: 'Salt bridge (KNO₃)', category: 'tool', freeStanding: false, isVessel: false,
    description: 'U-tube (or filter-paper strip) filled with potassium nitrate solution.', why: 'Lets ions move between the half-cells to complete the circuit without mixing the solutions.' },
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
  'HZ-HOT-1': { scenario: 'HZ-HOT-1', severity: 'warning',
    what: 'You picked up hot glassware with bare hands.',
    principle: 'Hot glass looks exactly like cold glass; handle it with tongs or heat-resistant gloves.',
    why: 'Glass above about 50 °C can burn skin, and a dropped hot beaker shatters and splashes.',
    shouldHave: 'Switch off the heat, let it cool, or use beaker tongs.',
    recognise: 'Anything that has been on a hotplate is hot until shown otherwise.' },
  'HZ-BOILDRY-1': { scenario: 'HZ-BOILDRY-1', severity: 'warning',
    what: 'The vessel boiled dry on the hotplate.',
    principle: 'Never leave a heated vessel unattended, and stop heating before it is dry.',
    why: 'An empty vessel heats far above 100 °C; glass can crack and residues can decompose or spit.',
    shouldHave: 'Turn the hotplate down or off while some liquid remains; finish drying in the oven.',
    recognise: 'Watch the level: when crystals appear or little liquid is left, reduce the heat.' },
  'HZ-SPIT-1': { scenario: 'HZ-SPIT-1', severity: 'notice',
    what: 'Hot crystals spat out of the evaporating basin.',
    principle: 'Near dryness, heat gently or stop heating.',
    why: 'Pockets of steam trapped under the crust burst and throw out solid, which is lost and can burn.',
    shouldHave: 'Reduce the hotplate to a low setting once crystals start to form.',
    recognise: 'A crust of crystals on a boiling liquid means it is time to turn the heat down.' },
  'HZ-SYRINGE-1': { scenario: 'HZ-SYRINGE-1', severity: 'notice',
    what: 'The gas syringe reached the end of its scale and gas escaped.',
    principle: 'Plan amounts so the gas produced fits the collecting apparatus.',
    why: 'A plunger pushed to the end can be forced out and break; the extra gas is not measured.',
    shouldHave: 'Use less solid (work out the maximum gas volume first).',
    recognise: 'Calculate n(gas) × molar volume before you start.' },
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

// ---------- experiments CL-03 to CL-08 ----------
const SAFETY_STORAGE: [string, string, string?][] = [['goggles-1', 'goggles'], ['gloves-1', 'gloves'], ['coat-1', 'lab-coat'], ['wash-1', 'wash-bottle', 'distilled-water']];
const timeKeys = (prefix: string, label: string, times: number[], unit: string, group: string) => times.map((t) => ({ key: `${prefix}-${t}`, label: `${label} at ${t} s`, unit, group }));
const T30 = Array.from({ length: 11 }, (_, i) => i * 30);

Object.assign(EXPERIMENTS, {
  'CL-04': {
    id: 'CL-04', mode: 'guided', level: 'school_g10',
    title: 'Heating curve of water',
    curriculum: { framework: 'CAPS', grade: 10, term: 1, topic: 'Matter and materials: states of matter', verification: 'awaiting_verification', note: 'Candidate CAPS Grade 10 Term 1 practical. Curriculum link awaiting verification against the official CAPS document.' },
    aim: 'Heat crushed ice steadily, record its temperature every 30 s, and use the heating curve to find the melting and boiling points of water.',
    objectives: ['Set up a beaker of ice on a hotplate with a thermometer in the ice.', 'Record the temperature every 30 s until the water has boiled for a few minutes.', 'Draw the heating curve and identify the two plateaus.', 'Explain why the temperature stays constant while the state changes.'],
    background: ['While ice melts, the energy supplied breaks the forces between the water molecules, so the temperature stays at the melting point (0 °C).', 'While water boils, the energy supplied separates the molecules into a gas, so the temperature stays at the boiling point.', 'The boiling point is 100 °C only at 101.3 kPa; at inland (higher) schools the air pressure is lower and water boils at a lower temperature. ChemLab uses 101.3 kPa.', 'ChemLab starts the ice at 0 °C; ice straight from a freezer is colder.'],
    safety: ['The hotplate surface and the beaker become hot: do not touch them; use tongs.', 'Never let the beaker boil dry.', 'Keep the thermometer bulb in the water, not touching the glass.', 'Wear goggles: boiling water can spit.'],
    storage: [...storage(SAFETY_STORAGE), ...storage([['beaker-1', 'beaker-100'], ['beaker-3', 'beaker-250'], ['jar-ice', 'stock-bottle', 'crushed-ice'], ['thermo-1', 'thermometer'], ['cylinder-1', 'measuring-cylinder-50']]),
      { id: 'hotplate-1', equipment: 'hotplate', location: { slot: 'B4' } }, { id: 'watch-1', equipment: 'stopwatch', location: { slot: 'B6' } }],
    dataKeys: timeKeys('temp', 'Temperature', Array.from({ length: 25 }, (_, i) => i * 30), '°C', 'Heating curve'),
    rubric: [
      { id: 'R1', description: 'Apparatus set up safely: beaker on hotplate, thermometer bulb in the contents', marks: 3 },
      { id: 'R2', description: 'Temperatures recorded at regular 30 s intervals to 0.5 °C', marks: 3 },
      { id: 'R3', description: 'Melting and boiling plateaus identified from the data', marks: 4 },
      { id: 'R4', description: 'Heating curve drawn with labelled axes and phases', marks: 4 },
      { id: 'R5', description: 'Explanation of constant temperature during changes of state (kinetic molecular theory)', marks: 4 },
    ],
    models: ['thermal.heat-balance.v1', 'thermal.latent-heat.v1'],
    reactionsShown: [],
  },
  'CL-06': {
    id: 'CL-06', mode: 'guided', level: 'school_g10',
    title: 'Precipitation reactions, ion tests and conservation of mass',
    curriculum: { framework: 'CAPS', grade: 10, topic: 'Reactions in aqueous solution', verification: 'awaiting_verification', note: 'Informal practical in CAPS-aligned sources (to verify).' },
    aim: 'Use precipitation reactions to identify the anion in solution X, and show that mass is conserved when a precipitate forms.',
    objectives: ['Test samples of solution X with silver nitrate and with barium chloride.', 'Identify the anion in X from the colour of any precipitate.', 'Weigh two reacting solutions together before and after mixing.'],
    background: ['Ag⁺(aq) + Cl⁻(aq) → AgCl(s): white precipitate.', 'Ag⁺(aq) + Br⁻(aq) → AgBr(s): cream precipitate.', 'Ba²⁺(aq) + SO₄²⁻(aq) → BaSO₄(s): white precipitate.', 'In school practice, dilute nitric acid is added first to remove carbonate; the solutions here contain no carbonate, so that step is not modelled.', 'Conservation of mass: in a closed system the total mass of reactants equals the total mass of products.'],
    safety: ['Silver nitrate stains skin and is harmful to aquatic life: gloves and goggles; collect all waste.', 'Barium chloride is harmful if swallowed: gloves; wash hands afterwards.', 'Precipitate waste goes into the labelled waste container, never the sink.'],
    storage: [...storage(SAFETY_STORAGE), ...storage([
      ['tube-1', 'test-tube'], ['tube-2', 'test-tube'], ['tube-3', 'test-tube'], ['tube-4', 'test-tube'], ['tube-5', 'test-tube'], ['tube-6', 'test-tube'],
      ['beaker-1', 'beaker-100'], ['flask-1', 'conical-flask-250'], ['cylinder-1', 'measuring-cylinder-50'],
      ['bottle-ag', 'stock-bottle', 'agno3-0.1'], ['bottle-nacl', 'stock-bottle', 'nacl-0.1'], ['bottle-kbr', 'stock-bottle', 'kbr-0.1'], ['bottle-ba', 'stock-bottle', 'bacl2-0.1'], ['bottle-so4', 'stock-bottle', 'na2so4-0.1'], ['bottle-x', 'stock-bottle', 'unknown-x']]),
      { id: 'balance-1', equipment: 'balance', location: { slot: 'B8' } }],
    dataKeys: [{ key: 'mass-before', label: 'Total mass before mixing', unit: 'g', group: 'Conservation of mass' }, { key: 'mass-after', label: 'Total mass after mixing', unit: 'g', group: 'Conservation of mass' }],
    rubric: [
      { id: 'R1', description: 'Each test done on a fresh sample in a clean test tube', marks: 2 },
      { id: 'R2', description: 'Precipitate colours observed and recorded', marks: 3 },
      { id: 'R3', description: 'Anion in X identified with reasoning and an ionic equation', marks: 4 },
      { id: 'R4', description: 'Masses before and after mixing recorded with everything on the pan', marks: 3 },
      { id: 'R5', description: 'Mass change calculated and conclusion about conservation of mass', marks: 3 },
    ],
    models: ['precipitation.curated.v1', 'mass-balance.v1'],
    reactionsShown: [{ id: 'agcl', equation: 'AgNO3 + NaCl → AgCl + NaNO3' }, { id: 'agbr', equation: 'AgNO3 + KBr → AgBr + KNO3' }, { id: 'baso4', equation: 'BaCl2 + Na2SO4 → BaSO4 + 2NaCl' }],
  },
  'CL-07': {
    id: 'CL-07', mode: 'guided', level: 'school_g11',
    title: "Boyle's law: pressure and volume of a gas",
    curriculum: { framework: 'CAPS', grade: 11, topic: 'Ideal gases', verification: 'awaiting_verification', note: 'Prescribed or recommended practical (sources conflict); awaiting verification.' },
    aim: 'Investigate how the pressure of a fixed mass of air changes with its volume at constant temperature.',
    objectives: ['Record pressure at six volumes between 60 mL and 25 mL.', 'Wait for the reading to settle after each change.', 'Plot p against V and p against 1/V.', 'Calculate p × V for each reading and comment.'],
    background: ['For a fixed mass of gas at constant temperature, p ∝ 1/V, so p × V is constant (Boyle\'s law).', 'Compressing a gas quickly warms it slightly; the pressure settles as it cools back to room temperature.', 'The tubing to the gauge holds a little air that is not on the syringe scale.'],
    safety: ['Move the plunger slowly; do not force it past the 20 mL mark.', 'Keep fingers clear of the plunger when releasing it.'],
    storage: [...storage(SAFETY_STORAGE), { id: 'boyle-1', equipment: 'boyle-apparatus', location: { slot: 'B4' } }, { id: 'watch-1', equipment: 'stopwatch', location: { slot: 'B6' } }],
    dataKeys: [1, 2, 3, 4, 5, 6].flatMap((n) => [{ key: `v-${n}`, label: `Reading ${n}: volume`, unit: 'mL', group: `Reading ${n}` }, { key: `p-${n}`, label: `Reading ${n}: pressure`, unit: 'kPa', group: `Reading ${n}` }]),
    rubric: [
      { id: 'R1', description: 'At least six readings over the full range', marks: 2 },
      { id: 'R2', description: 'Readings taken after the pressure had settled', marks: 2 },
      { id: 'R3', description: 'p × V calculated for each reading', marks: 3 },
      { id: 'R4', description: 'Graphs of p against V and p against 1/V', marks: 4 },
      { id: 'R5', description: 'Conclusion stating Boyle\'s law, with a source of error', marks: 4 },
    ],
    models: ['gas.ideal.v1', 'gas.adiabatic-relaxation.v1'],
    reactionsShown: [],
  },
  'CL-08': {
    id: 'CL-08', mode: 'guided', level: 'school_g12',
    title: 'Galvanic cell: zinc and copper',
    curriculum: { framework: 'CAPS', grade: 12, topic: 'Electrochemical reactions', verification: 'awaiting_verification', note: 'Recommended/informal practical (to verify).' },
    aim: 'Build a Zn–Cu galvanic cell, measure its emf, and compare it with the value calculated from standard reduction potentials.',
    objectives: ['Set up Zn²⁺/Zn and Cu²⁺/Cu half-cells joined by a salt bridge.', 'Measure the cell potential with the voltmeter correctly connected.', 'Calculate E°cell from the table of standard reduction potentials.', 'Measure the effect of a lower Cu²⁺ concentration.'],
    background: ['E°cell = E°cathode − E°anode = 0.34 − (−0.76) = 1.10 V under standard conditions (1 mol/L, 25 °C).', 'Zinc is oxidised at the anode (negative); copper(II) ions are reduced at the cathode (positive).', 'The salt bridge completes the circuit and keeps each solution electrically neutral.', 'Reversing the leads makes the voltmeter show a negative value.'],
    safety: ['Copper(II) sulfate and zinc sulfate are harmful and toxic to aquatic life: goggles and gloves; collect waste.', 'Never put zinc directly into copper(II) sulfate for this experiment.'],
    storage: [...storage(SAFETY_STORAGE), ...storage([['beaker-1', 'beaker-100'], ['beaker-2', 'beaker-100'], ['beaker-3', 'beaker-250'], ['bottle-zn', 'stock-bottle', 'znso4-1.0'], ['bottle-cu', 'stock-bottle', 'cuso4-1.0'], ['bottle-cu-dil', 'stock-bottle', 'cuso4-0.10'], ['zn-1', 'zinc-electrode'], ['cu-1', 'copper-electrode'], ['bridge-1', 'salt-bridge']]),
      { id: 'meter-1', equipment: 'voltmeter', location: { slot: 'B6' } }],
    dataKeys: [{ key: 'emf-standard', label: 'Cell potential, 1.0 mol/L CuSO₄', unit: 'V', group: 'Measurements' }, { key: 'emf-dilute', label: 'Cell potential, 0.10 mol/L CuSO₄', unit: 'V', group: 'Measurements' }],
    rubric: [
      { id: 'R1', description: 'Half-cells and salt bridge set up correctly', marks: 3 },
      { id: 'R2', description: 'Voltmeter connected with correct polarity (positive reading)', marks: 2 },
      { id: 'R3', description: 'E°cell calculated from the table', marks: 3 },
      { id: 'R4', description: 'Measured value compared with the calculated value (percentage difference)', marks: 3 },
      { id: 'R5', description: 'Effect of concentration explained', marks: 3 },
    ],
    models: ['electrochem.standard-potentials.v1', 'electrochem.nernst.v1'],
    reactionsShown: [{ id: 'zn-cu-cell', equation: 'Zn + Cu²⁺ → Zn²⁺ + Cu' }],
  },
  'CL-03': {
    id: 'CL-03', mode: 'guided', level: 'school_g12',
    title: 'Rate of reaction: surface area (marble and hydrochloric acid)',
    curriculum: { framework: 'CAPS', grade: 12, topic: 'Rates of reaction', verification: 'awaiting_verification', note: 'Recommended/informal practical (to verify).' },
    aim: 'Measure the volume of carbon dioxide produced over time when marble chips and powdered calcium carbonate react with hydrochloric acid, and compare the rates.',
    objectives: ['Collect the gas in a gas syringe and read it every 30 s for 5 minutes.', 'Repeat with the same mass of powder and the same acid.', 'Plot volume against time and compare the initial rates.', 'Explain the difference using collision theory.'],
    background: ['CaCO₃(s) + 2HCl(aq) → CaCl₂(aq) + H₂O(l) + CO₂(g)', 'Average rate = change in volume ÷ time taken.', 'A larger surface area gives more frequent effective collisions.', 'The rate constants in ChemLab are educational approximations still awaiting validation; the total gas volume follows from stoichiometry.'],
    safety: ['Hydrochloric acid irritates the eyes and skin: goggles.', 'Check the maximum gas volume before starting so the syringe is not overfilled.'],
    storage: [...storage(SAFETY_STORAGE), ...storage([['flask-1', 'conical-flask-250'], ['flask-2', 'conical-flask-250'], ['cylinder-1', 'measuring-cylinder-50'], ['syringe-1', 'gas-syringe-100'], ['boat-1', 'weighing-boat'], ['bottle-hcl', 'stock-bottle', 'hcl-1.0'], ['bottle-hcl-dil', 'stock-bottle', 'hcl-0.5'], ['jar-chips', 'stock-bottle', 'marble-chips'], ['jar-powder', 'stock-bottle', 'marble-powder']]),
      { id: 'balance-1', equipment: 'balance', location: { slot: 'B8' } }, { id: 'watch-1', equipment: 'stopwatch', location: { slot: 'B6' } }],
    dataKeys: [...timeKeys('chips', 'Chips: gas volume', T30, 'mL', 'Run 1: chips'), ...timeKeys('powder', 'Powder: gas volume', T30, 'mL', 'Run 2: powder')],
    rubric: [
      { id: 'R1', description: 'Fair test: same mass of solid, same acid volume and concentration', marks: 3 },
      { id: 'R2', description: 'Gas volumes recorded every 30 s for both runs', marks: 3 },
      { id: 'R3', description: 'Initial rates calculated from the data', marks: 3 },
      { id: 'R4', description: 'Graph of volume against time for both runs', marks: 3 },
      { id: 'R5', description: 'Explanation using collision theory', marks: 3 },
    ],
    models: ['kinetics.carbonate-acid.educational.v1', 'gas.ideal.v1', 'stoich.core.v1'],
    reactionsShown: [{ id: 'caco3-hcl', equation: 'CaCO3 + 2HCl → CaCl2 + H2O + CO2' }],
  },
  'CL-05': {
    id: 'CL-05', mode: 'guided', level: 'school_g10',
    title: 'Separating a mixture of sand and salt',
    curriculum: { framework: 'CAPS', grade: 10, topic: 'Matter and materials: mixtures', verification: 'awaiting_verification', note: 'Informal practical (to verify). Paper chromatography is not included: no reviewed Rf data are available yet.' },
    aim: 'Separate a sand and salt mixture by dissolving, filtering and evaporating, and find the percentage of salt in the mixture.',
    objectives: ['Weigh about 5 g of the mixture.', 'Dissolve the salt in water and filter off the sand.', 'Evaporate the filtrate to recover the salt, then dry it.', 'Calculate the percentage of salt and evaluate losses.'],
    background: ['Salt dissolves in water; sand does not.', 'Filtration separates an insoluble solid (residue) from a solution (filtrate).', 'Evaporation removes the water, leaving the dissolved solid.', 'Percentage of salt = mass of salt ÷ mass of mixture × 100.'],
    safety: ['The hotplate and the basin become hot: use tongs.', 'Turn the heat down as crystals appear, so the salt does not spit.', 'Sand goes into the solid waste, not the sink.'],
    storage: [...storage(SAFETY_STORAGE), ...storage([['beaker-3', 'beaker-250'], ['beaker-1', 'beaker-100'], ['flask-1', 'conical-flask-250'], ['cylinder-1', 'measuring-cylinder-50'], ['boat-1', 'weighing-boat'], ['filter-1', 'filter-funnel'], ['basin-1', 'evaporating-basin'], ['jar-mix', 'stock-bottle', 'sand-salt-mixture']]),
      { id: 'balance-1', equipment: 'balance', location: { slot: 'B8' } }, { id: 'hotplate-1', equipment: 'hotplate', location: { slot: 'B4' } }],
    dataKeys: [{ key: 'mass-mixture', label: 'Mass of mixture', unit: 'g', group: 'Masses' }, { key: 'mass-basin', label: 'Mass of empty evaporating basin', unit: 'g', group: 'Masses' }, { key: 'mass-basin-salt', label: 'Mass of basin + dry salt', unit: 'g', group: 'Masses' }],
    rubric: [
      { id: 'R1', description: 'Mixture weighed and recorded', marks: 2 },
      { id: 'R2', description: 'Salt dissolved and sand filtered off; residue washed', marks: 3 },
      { id: 'R3', description: 'Filtrate evaporated safely (heat reduced near dryness) and dried', marks: 3 },
      { id: 'R4', description: 'Mass of salt and percentage calculated correctly', marks: 4 },
      { id: 'R5', description: 'Sources of loss identified', marks: 3 },
    ],
    models: ['solubility.curated.v1', 'thermal.heat-balance.v1', 'mass-balance.v1'],
    reactionsShown: [],
  },
} satisfies Record<string, ExperimentDef>);
