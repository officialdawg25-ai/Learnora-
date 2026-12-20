// Golden reference cases from docs/chemlab/04-science.md §12.3, computed by an
// independent charge-balance solver (scripts/chemlab/reference/ph_reference.py).
import { describe, expect, it } from 'vitest';
import { solvePH, indicatorColour, acidAnionCharge, type AcidBaseMixture } from './acidbase.ts';
import { molarMass, parseFormula, checkBalance, limiting, dilute } from './stoichiometry.ts';
import { canonical, hash64, roundTo, seedRng, nextUint32 } from './core.ts';

const mix = (p: Partial<AcidBaseMixture>): AcidBaseMixture => ({ strongAcidEq: 0, strongBaseEq: 0, weakAcids: [], weakBases: [], ...p });

/** Titration point: Va mL of acid solution plus Vb mL of NaOH. */
function titrationPH(acid: { conc: number; pKa?: number[]; strong?: boolean }, va: number, cb: number, vb: number) {
  const V = va + vb;
  const ca = (acid.conc * va) / V, na = (cb * vb) / V;
  return solvePH(acid.strong ? mix({ strongAcidEq: ca, strongBaseEq: na }) : mix({ weakAcids: [{ conc: ca, pKa: acid.pKa! }], strongBaseEq: na }));
}

describe('T-AB-1 strong acid – strong base (25.00 mL 0.100 M HCl vs 0.100 M NaOH)', () => {
  const cases: [number, number][] = [[0, 1.0], [12.5, 1.48], [24.0, 2.69], [24.9, 3.7], [25.0, 7.0], [25.1, 10.3], [26.0, 11.29], [35.0, 12.22]];
  for (const [vb, pH] of cases) it(`${vb} mL → pH ${pH}`, () => expect(titrationPH({ conc: 0.1, strong: true }, 25, 0.1, vb)).toBeCloseTo(pH, 2));
});

describe('T-AB-2 weak acid – strong base (acetic acid, Ka 1.8e-5)', () => {
  const pKa = [-Math.log10(1.8e-5)];
  const cases: [number, number][] = [[0, 2.88], [12.5, 4.75], [25.0, 8.72], [26.0, 11.29]];
  for (const [vb, pH] of cases) it(`${vb} mL → pH ${pH}`, () => expect(titrationPH({ conc: 0.1, pKa }, 25, 0.1, vb)).toBeCloseTo(pH, 2));
});

describe('T-AB-3 diprotic standard (0.0400 M oxalic acid, pKa 1.25 / 4.27)', () => {
  const pKa = [1.25, 4.27];
  const cases: [number, number][] = [[0, 1.57], [10.0, 3.01], [19.0, 5.23], [20.0, 8.31], [21.0, 11.34]];
  for (const [vb, pH] of cases) it(`${vb} mL → pH ${pH}`, () => expect(titrationPH({ conc: 0.04, pKa }, 25, 0.1, vb)).toBeCloseTo(pH, 2));

  it('second equivalence lies inside the phenolphthalein range, so the endpoint is visible within one drop', () => {
    const before = titrationPH({ conc: 0.04, pKa }, 25, 0.1, 19.95);
    const after = titrationPH({ conc: 0.04, pKa }, 25, 0.1, 20.05);
    expect(indicatorColour('phenolphthalein', before).name).toBe('colourless');
    expect(indicatorColour('phenolphthalein', after).alpha).toBeGreaterThan(0.3);
  });

  it('methyl orange changes far too early (diagnosable error)', () => {
    // At 17.00 mL (3 mL before equivalence) methyl orange is already yellow while phenolphthalein is still colourless.
    const at17 = titrationPH({ conc: 0.04, pKa }, 25, 0.1, 17.0);
    expect(indicatorColour('methyl-orange', at17).name).toBe('yellow');
    expect(indicatorColour('phenolphthalein', at17).name).toBe('colourless');
  });
});

describe('pH model properties', () => {
  it('pure water is pH 7.00', () => expect(solvePH(mix({}))).toBeCloseTo(7, 6));
  it('pH never decreases as base is added', () => {
    let last = -Infinity;
    for (let v = 0; v <= 40; v += 0.25) { const p = titrationPH({ conc: 0.04, pKa: [1.25, 4.27] }, 25, 0.1, v); expect(p).toBeGreaterThanOrEqual(last - 1e-9); last = p; }
  });
  it('anion charge of a diprotic acid goes 0 → 2', () => {
    expect(acidAnionCharge(1, [1.25, 4.27])).toBeLessThan(0.1);
    expect(acidAnionCharge(1e-12, [1.25, 4.27])).toBeCloseTo(2, 6);
  });
});

describe('T-ST stoichiometry', () => {
  it('T-ST-1 molar mass of oxalic acid dihydrate', () => expect(molarMass('H2C2O4·2H2O')).toBeCloseTo(126.07, 1));
  it('T-ST-5 NaOH and HCl', () => { expect(molarMass('NaOH')).toBeCloseTo(39.997, 3); expect(molarMass('HCl')).toBeCloseTo(36.46, 2); });
  it('T-ST-2 mass for 250.0 mL of 0.0400 M standard', () => expect(0.04 * 0.25 * molarMass('H2C2O4·2H2O')).toBeCloseTo(1.261, 3));
  it('T-ST-3 c(NaOH) from a 20.00 mL titre', () => expect((2 * 0.04 * 25.0) / 20.0).toBeCloseTo(0.1, 10));
  it('T-ST-4 dilution', () => expect(dilute(0.5, 10, 250)).toBeCloseTo(0.02, 10));
  it('T-ST-6 limiting reagent Mg + 2HCl', () => {
    const r = limiting([{ id: 'Mg', mol: 0.05, coeff: 1 }, { id: 'HCl', mol: 0.08, coeff: 2 }]);
    expect(r.limiting).toEqual(['HCl']); expect(r.excess.Mg).toBeCloseTo(0.01, 10); expect(r.extent).toBeCloseTo(0.04, 10);
  });
  it('parses brackets, hydrates and charges', () => {
    expect(parseFormula('Ca(OH)2').counts).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(parseFormula('CuSO4.5H2O').counts).toEqual({ Cu: 1, S: 1, O: 9, H: 10 });
    expect(parseFormula('SO4^2-').charge).toBe(-2);
    expect(parseFormula('Na+').charge).toBe(1);
  });
  it('balance checker accepts balanced and rejects unbalanced equations', () => {
    expect(checkBalance([{ formula: 'H2C2O4', coeff: 1 }, { formula: 'NaOH', coeff: 2 }], [{ formula: 'Na2C2O4', coeff: 1 }, { formula: 'H2O', coeff: 2 }])).toEqual([]);
    expect(checkBalance([{ formula: 'H2C2O4', coeff: 1 }, { formula: 'NaOH', coeff: 1 }], [{ formula: 'Na2C2O4', coeff: 1 }, { formula: 'H2O', coeff: 2 }]).length).toBeGreaterThan(0);
    expect(checkBalance([{ formula: 'Ag+', coeff: 1 }, { formula: 'Cl-', coeff: 1 }], [{ formula: 'AgCl', coeff: 1 }])).toEqual([]);
  });
});

describe('determinism utilities', () => {
  it('canonical JSON sorts keys', () => expect(canonical({ b: 1, a: [2, { d: 1, c: 0 }] })).toBe('{"a":[2,{"c":0,"d":1}],"b":1}'));
  it('hash is stable and sensitive', () => { expect(hash64('abc')).toBe(hash64('abc')); expect(hash64('abc')).not.toBe(hash64('abd')); expect(hash64('')).toBe('cbf29ce484222325'); });
  it('rounding avoids binary artefacts', () => { expect(roundTo(18.3500000001, 0.05)).toBe(18.35); expect(roundTo(18.37, 0.05)).toBe(18.35); });
  it('PRNG is reproducible', () => { const a = seedRng(42), b = seedRng(42); for (let i = 0; i < 100; i++) expect(nextUint32(a)).toBe(nextUint32(b)); });
});
