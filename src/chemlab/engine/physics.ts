// Physical and chemical models for ChemLab experiments beyond titration.
// Every function here is pure and deterministic. Each constant is tagged with
// its modelling level: 1 = established law or tabulated constant, 2 = validated
// model, 3 = educational approximation (shown as such in the lab).
// Values marked "candidate" must be confirmed by the scientific reviewer (gate G5).

import { molarMass } from './stoichiometry.ts';

// ---------------------------------------------------------------------------
// Thermal model (CL-04, also used for evaporation in CL-05 and warm acid in CL-03)
// ---------------------------------------------------------------------------
export const THERMAL = {
  cWater: 4.18,            // J g⁻¹ K⁻¹ (level 1, candidate)
  lFusion: 334,            // J g⁻¹ (level 1, candidate)
  lVaporisation: 2257,     // J g⁻¹ at 100 °C (level 1, candidate)
  boilingC: 100,           // °C at 101.3 kPa (level 1). Inland schools boil lower; stated in the background.
  meltingC: 0,             // °C (level 1)
  roomC: 22,               // °C laboratory (level 3)
  hotplateWPerSetting: 40, // W delivered to the vessel per dial step 0–6 (level 3)
  lossWPerK: 0.6,          // W K⁻¹ heat loss to the room from a beaker (level 3)
  vesselJPerK: 80,         // J K⁻¹ heat capacity of a beaker or flask (level 3)
  densityGPerMl: 1.0,      // g mL⁻¹ for dilute aqueous solutions (level 3)
};

export interface ThermalBody { waterG: number; iceG: number; tempC: number }

/**
 * Advance a vessel's water, ice and temperature by dt seconds with heater power P (W).
 * Ice and water are assumed well stirred, so the mixture stays at 0 °C until the ice has melted (level 3).
 * Returns the mass of water boiled away in this step.
 */
export function thermalStep(b: ThermalBody, powerW: number, dt: number): { boiledG: number } {
  equilibrate(b);
  const loss = THERMAL.lossWPerK * (b.tempC - THERMAL.roomC);
  let q = (powerW - loss) * dt; // J
  let boiledG = 0;
  if (b.iceG > 0 && b.tempC <= THERMAL.meltingC + 1e-9) {
    b.tempC = THERMAL.meltingC;
    if (q > 0) { const melt = Math.min(b.iceG, q / THERMAL.lFusion); b.iceG -= melt; b.waterG += melt; q -= melt * THERMAL.lFusion; }
    else return { boiledG }; // freezing is not modelled
    if (q <= 0) return { boiledG };
  }
  const heatCap = b.waterG * THERMAL.cWater + b.iceG * 2.1 + THERMAL.vesselJPerK;
  let t = b.tempC + q / heatCap;
  if (t > THERMAL.boilingC && b.waterG > 0) {
    const excess = (t - THERMAL.boilingC) * heatCap;
    boiledG = Math.min(b.waterG, excess / THERMAL.lVaporisation);
    b.waterG -= boiledG; t = THERMAL.boilingC;
  }
  if (b.waterG <= 1e-9 && b.iceG <= 0) { b.waterG = 0; t = Math.min(t, THERMAL.boilingC); }
  b.tempC = t;
  return { boiledG };
}

/** Warm water in contact with ice melts it until the mixture reaches 0 °C or the ice is gone (heat balance, level 1). */
export function equilibrate(b: ThermalBody): void {
  if (b.iceG <= 0 || b.tempC <= THERMAL.meltingC) return;
  const cap = b.waterG * THERMAL.cWater + THERMAL.vesselJPerK;
  const q = (b.tempC - THERMAL.meltingC) * cap;
  const melt = Math.min(b.iceG, q / THERMAL.lFusion);
  b.iceG -= melt; b.waterG += melt;
  const left = q - melt * THERMAL.lFusion;
  b.tempC = THERMAL.meltingC + left / (b.waterG * THERMAL.cWater + THERMAL.vesselJPerK);
}

/** Temperature of two portions of water mixed together (heat balance, vessel neglected; level 1). */
export function mixTemperature(m1: number, t1: number, m2: number, t2: number): number {
  return m1 + m2 > 0 ? (m1 * t1 + m2 * t2) / (m1 + m2) : THERMAL.roomC;
}

// ---------------------------------------------------------------------------
// Gas laws (CL-07 Boyle, CL-03 gas volume)
// ---------------------------------------------------------------------------
export const GAS = {
  R: 8.314,             // J mol⁻¹ K⁻¹ (level 1)
  gamma: 1.4,           // heat-capacity ratio of air (level 1)
  relaxS: 8,            // s, time constant for compressed air to return to room temperature (level 3)
  standardKPa: 101.3,   // kPa (level 1)
};

/** Molar volume (L/mol) of an ideal gas at T (°C) and P (kPa). */
export function molarVolumeL(tempC: number, kPa: number): number {
  return (GAS.R * (tempC + 273.15)) / kPa;
}

/** Pressure (kPa) of a fixed amount of trapped gas: P = nRT/V, written via the sealed reference state. */
export function boylePressure(p0kPa: number, v0Ml: number, t0C: number, vMl: number, tC: number): number {
  return p0kPa * (v0Ml / vMl) * ((tC + 273.15) / (t0C + 273.15));
}

/** Temperature rise for a sudden (adiabatic) change from V1 to V2 (level 2). */
export function adiabaticTemp(tC: number, v1Ml: number, v2Ml: number): number {
  const T = tC + 273.15;
  return T * Math.pow(v1Ml / v2Ml, GAS.gamma - 1) - 273.15;
}

/** Relax a temperature towards the room for dt seconds (Newton cooling, level 3). */
export function relax(tC: number, roomC: number, dt: number, tau: number): number {
  return roomC + (tC - roomC) * Math.exp(-dt / tau);
}

// ---------------------------------------------------------------------------
// Electrochemistry (CL-08)
// ---------------------------------------------------------------------------
/** Standard reduction potentials at 25 °C (V), values as on the CAPS data sheet (level 1, candidate). */
export const E_STANDARD: Record<string, { ion: string; n: number; e0: number; metal: string }> = {
  Zn: { ion: 'Zn2+', n: 2, e0: -0.76, metal: 'zinc' },
  Cu: { ion: 'Cu2+', n: 2, e0: 0.34, metal: 'copper' },
};

/** Electrode potential from the Nernst equation, activities taken as concentrations (level 2). */
export function electrodePotential(metal: string, ionConc: number, tempC = 25): number {
  const e = E_STANDARD[metal];
  const k = (GAS.R * (tempC + 273.15)) / (e.n * 96485);
  return e.e0 + k * Math.log(Math.max(ionConc, 1e-12));
}

// ---------------------------------------------------------------------------
// Reaction rate: CaCO3(s) + 2HCl(aq) → CaCl2(aq) + H2O(l) + CO2(g)  (CL-03)
// ---------------------------------------------------------------------------
/** Level 3 educational rate law, awaiting validation against referenced data (docs/chemlab/08 §validation). */
export const RATE = {
  kRef: 5.6e-5,        // mol s⁻¹ g^(-2/3) (mol/L)⁻¹ at 25 °C, chips
  eaJPerMol: 50000,    // activation energy (level 3, candidate)
  refC: 25,
  surface: { 'marble-chips': 1, 'marble-powder': 6 } as Record<string, number>,
  molarMassCaCO3: 100.09,
};

/** Rate of CaCO3 consumption (mol/s) for one solid form. */
export function carbonateRate(form: string, massG: number, cH: number, tempC: number): number {
  if (massG <= 0 || cH <= 0) return 0;
  const arr = Math.exp((RATE.eaJPerMol / GAS.R) * (1 / (RATE.refC + 273.15) - 1 / (tempC + 273.15)));
  return RATE.kRef * (RATE.surface[form] ?? 1) * Math.pow(massG, 2 / 3) * cH * arr;
}

// ---------------------------------------------------------------------------
// Precipitation (CL-06): curated reaction records, taken to completion (level 2)
// ---------------------------------------------------------------------------
export interface Precipitation {
  id: string; reactants: [string, number][]; products: [string, number][];
  precipitate: { id: string; formula: string; molarMass: number; colour: string; rgb: [number, number, number] }; equation: string;
}

export const PRECIPITATIONS: Precipitation[] = [
  { id: 'agcl-from-nacl', reactants: [['AgNO3', 1], ['NaCl', 1]], products: [['NaNO3', 1]], precipitate: { id: 'AgCl', formula: 'AgCl', molarMass: molarMass('AgCl'), colour: 'white', rgb: [245, 245, 242] }, equation: 'AgNO3 + NaCl → AgCl(s) + NaNO3' },
  { id: 'agbr-from-kbr', reactants: [['AgNO3', 1], ['KBr', 1]], products: [['KNO3', 1]], precipitate: { id: 'AgBr', formula: 'AgBr', molarMass: molarMass('AgBr'), colour: 'cream', rgb: [240, 232, 190] }, equation: 'AgNO3 + KBr → AgBr(s) + KNO3' },
  { id: 'agcl-from-bacl2', reactants: [['AgNO3', 2], ['BaCl2', 1]], products: [['Ba(NO3)2', 1]], precipitate: { id: 'AgCl', formula: 'AgCl', molarMass: molarMass('AgCl'), colour: 'white', rgb: [245, 245, 242] }, equation: '2AgNO3 + BaCl2 → 2AgCl(s) + Ba(NO3)2' },
  { id: 'baso4-from-bacl2', reactants: [['BaCl2', 1], ['Na2SO4', 1]], products: [['NaCl', 2]], precipitate: { id: 'BaSO4', formula: 'BaSO4', molarMass: molarMass('BaSO4'), colour: 'white', rgb: [250, 250, 250] }, equation: 'BaCl2 + Na2SO4 → BaSO4(s) + 2NaCl' },
  { id: 'baso4-from-banitrate', reactants: [['Ba(NO3)2', 1], ['Na2SO4', 1]], products: [['NaNO3', 2]], precipitate: { id: 'BaSO4', formula: 'BaSO4', molarMass: molarMass('BaSO4'), colour: 'white', rgb: [250, 250, 250] }, equation: 'Ba(NO3)2 + Na2SO4 → BaSO4(s) + 2NaNO3' },
];

/** Stoichiometric coefficient for precipitate moles per reaction "extent". */
export function precipitateCoefficient(p: Precipitation): number {
  return p.id === 'agcl-from-bacl2' ? 2 : 1;
}

/** Pairs ChemLab deliberately does not model (borderline solubility). */
export const NOT_MODELLED_PAIRS: [string, string][] = [['AgNO3', 'Na2SO4']];

/** Apply every curated precipitation to completion. Mutates `solutes` and `precipitates` (mol). */
export function precipitate(solutes: Record<string, number>, precipitates: Record<string, number>): { formed: Precipitation[]; notModelled: boolean } {
  const formed: Precipitation[] = [];
  for (let guard = 0; guard < 10; guard++) {
    let any = false;
    for (const p of PRECIPITATIONS) {
      const extent = Math.min(...p.reactants.map(([id, k]) => (solutes[id] ?? 0) / k));
      if (extent <= 1e-12) continue;
      for (const [id, k] of p.reactants) { solutes[id] -= extent * k; if (solutes[id] <= 1e-15) delete solutes[id]; }
      for (const [id, k] of p.products) solutes[id] = (solutes[id] ?? 0) + extent * k;
      precipitates[p.precipitate.id] = (precipitates[p.precipitate.id] ?? 0) + extent * precipitateCoefficient(p);
      if (!formed.includes(p)) formed.push(p);
      any = true;
    }
    if (!any) break;
  }
  const notModelled = NOT_MODELLED_PAIRS.some(([a, b]) => (solutes[a] ?? 0) > 1e-12 && (solutes[b] ?? 0) > 1e-12);
  return { formed, notModelled };
}

export const PRECIPITATE_INFO: Record<string, Precipitation['precipitate']> = Object.fromEntries(PRECIPITATIONS.map((p) => [p.precipitate.id, p.precipitate]));
