// Acid–base model (Level 1). Model id: analytical.ph.charge-balance.v1
// Assumptions (shown to learners as "school model"): ideal solution
// (activity = concentration), 25 °C, Kw = 1.0e-14, additive volumes,
// complete mixing, indicator amounts negligible.
// Valid range: total analytical concentrations 1e-5 to 1 mol/L.

import { bisect } from './core.ts';

export const KW = 1.0e-14;

export interface AcidBaseMixture {
  /** Equivalents of fully dissociated strong-acid anion per litre (e.g. Cl- from HCl). */
  strongAcidEq: number;
  /** Equivalents of strong-base cation per litre (e.g. Na+ from NaOH or from sodium salts). */
  strongBaseEq: number;
  /** Weak acids (including the acid form of salts): total concentration and pKa values in order. */
  weakAcids: { conc: number; pKa: number[] }[];
  /** Weak bases: total concentration and the pKa of the conjugate acid. */
  weakBases: { conc: number; pKaH: number }[];
}

/** Average negative charge per molecule of a polyprotic acid at [H+] = h. */
export function acidAnionCharge(h: number, pKa: number[]): number {
  const K = pKa.map((p) => Math.pow(10, -p));
  // Terms: h^n, h^(n-1)K1, h^(n-2)K1K2, ...
  const n = K.length;
  const terms: number[] = [];
  let prodK = 1;
  for (let i = 0; i <= n; i++) {
    if (i > 0) prodK *= K[i - 1];
    terms.push(Math.pow(h, n - i) * prodK);
  }
  const D = terms.reduce((a, b) => a + b, 0);
  let charge = 0;
  for (let i = 1; i <= n; i++) charge += i * terms[i];
  return charge / D;
}

/** Charge balance residual: positive charges minus negative charges (mol/L). Decreasing in pH. */
export function chargeResidual(pH: number, m: AcidBaseMixture): number {
  const h = Math.pow(10, -pH);
  let pos = h + m.strongBaseEq;
  for (const b of m.weakBases) { const Ka = Math.pow(10, -b.pKaH); pos += (b.conc * h) / (h + Ka); }
  let neg = KW / h + m.strongAcidEq;
  for (const a of m.weakAcids) neg += a.conc * acidAnionCharge(h, a.pKa);
  return pos - neg;
}

/** pH by exact charge balance, solved by fixed-iteration bisection over pH −1 … 15. */
export function solvePH(m: AcidBaseMixture): number {
  return bisect((pH) => chargeResidual(pH, m), -1, 15, 120);
}

export function isPureWater(m: AcidBaseMixture): boolean {
  return m.strongAcidEq === 0 && m.strongBaseEq === 0 && m.weakAcids.every((a) => a.conc === 0) && m.weakBases.every((b) => b.conc === 0);
}

// ---------------------------------------------------------------------------
// Indicators. Model id: analytical.indicator.v1
// Transition ranges are widely tabulated school values; the scientific reviewer
// confirms them against the chosen reference before publication.
// ---------------------------------------------------------------------------

export type IndicatorId = 'phenolphthalein' | 'methyl-orange' | 'bromothymol-blue' | 'universal';

interface Stop { pH: number; rgb: [number, number, number]; alpha: number; name: string }

const INDICATORS: Record<IndicatorId, { range: [number, number]; stops: Stop[] }> = {
  phenolphthalein: {
    range: [8.2, 10.0],
    stops: [
      { pH: 8.2, rgb: [255, 255, 255], alpha: 0, name: 'colourless' },
      { pH: 8.6, rgb: [252, 205, 226], alpha: 0.35, name: 'very pale pink' },
      { pH: 9.3, rgb: [246, 150, 196], alpha: 0.6, name: 'pale pink' },
      { pH: 10.0, rgb: [226, 60, 150], alpha: 0.85, name: 'pink' },
      { pH: 12.0, rgb: [200, 20, 130], alpha: 0.95, name: 'deep pink' },
    ],
  },
  'methyl-orange': {
    range: [3.1, 4.4],
    stops: [
      { pH: 3.1, rgb: [214, 40, 40], alpha: 0.85, name: 'red' },
      { pH: 3.8, rgb: [240, 120, 40], alpha: 0.85, name: 'orange' },
      { pH: 4.4, rgb: [245, 200, 40], alpha: 0.85, name: 'yellow' },
    ],
  },
  'bromothymol-blue': {
    range: [6.0, 7.6],
    stops: [
      { pH: 6.0, rgb: [230, 200, 40], alpha: 0.85, name: 'yellow' },
      { pH: 6.8, rgb: [70, 160, 80], alpha: 0.85, name: 'green' },
      { pH: 7.6, rgb: [40, 80, 200], alpha: 0.85, name: 'blue' },
    ],
  },
  universal: {
    range: [3, 11],
    stops: [
      { pH: 2, rgb: [220, 30, 30], alpha: 0.85, name: 'red' },
      { pH: 4, rgb: [245, 130, 30], alpha: 0.85, name: 'orange' },
      { pH: 6, rgb: [235, 215, 40], alpha: 0.85, name: 'yellow' },
      { pH: 7, rgb: [60, 170, 60], alpha: 0.85, name: 'green' },
      { pH: 9, rgb: [40, 90, 200], alpha: 0.85, name: 'blue' },
      { pH: 11, rgb: [110, 40, 160], alpha: 0.85, name: 'purple' },
    ],
  },
};

export interface Colour { rgb: [number, number, number]; alpha: number; name: string }

export function indicatorColour(id: IndicatorId, pH: number): Colour {
  const { stops } = INDICATORS[id];
  if (pH <= stops[0].pH) return { rgb: stops[0].rgb, alpha: stops[0].alpha, name: stops[0].name };
  for (let i = 1; i < stops.length; i++) {
    if (pH <= stops[i].pH) {
      const a = stops[i - 1], b = stops[i];
      const t = (pH - a.pH) / (b.pH - a.pH);
      const rgb = a.rgb.map((v, k) => Math.round(v + (b.rgb[k] - v) * t)) as [number, number, number];
      return { rgb, alpha: a.alpha + (b.alpha - a.alpha) * t, name: t < 0.5 ? a.name : b.name };
    }
  }
  const last = stops[stops.length - 1];
  return { rgb: last.rgb, alpha: last.alpha, name: last.name };
}

export const indicatorRange = (id: IndicatorId) => INDICATORS[id].range;

/** Mix colours of several indicators present (simple alpha compositing over white). */
export function mixedColour(ids: IndicatorId[], pH: number): Colour {
  if (ids.length === 0) return { rgb: [255, 255, 255], alpha: 0, name: 'colourless' };
  if (ids.length === 1) return indicatorColour(ids[0], pH);
  let r = 255, g = 255, b = 255, a = 0; const names: string[] = [];
  for (const id of ids) {
    const c = indicatorColour(id, pH);
    r = r * (1 - c.alpha) + c.rgb[0] * c.alpha; g = g * (1 - c.alpha) + c.rgb[1] * c.alpha; b = b * (1 - c.alpha) + c.rgb[2] * c.alpha;
    a = 1 - (1 - a) * (1 - c.alpha); if (c.alpha > 0.05) names.push(c.name);
  }
  return { rgb: [Math.round(r), Math.round(g), Math.round(b)], alpha: a, name: names.join(' + ') || 'colourless' };
}
