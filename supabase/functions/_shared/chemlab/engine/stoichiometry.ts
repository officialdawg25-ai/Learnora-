// Stoichiometry (Level 1, deterministic). Model id: stoich.core.v1
// Relative atomic masses: IUPAC standard atomic weights, abridged/conventional
// values as commonly tabulated for school use. Reviewer must pin the table
// edition before publication (see docs/chemlab/04-science.md §12).

export const ATOMIC_MASS: Record<string, number> = {
  H: 1.008, He: 4.0026, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.990, Mg: 24.305,
  Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Mn: 54.938,
  Fe: 55.845, Cu: 63.546, Zn: 65.38, Br: 79.904, Ag: 107.87, I: 126.90, Ba: 137.33, Pb: 207.2,
};

export type ElementCounts = Record<string, number>;

/**
 * Parse a formula such as "H2C2O4·2H2O", "Ca(OH)2", "CuSO4.5H2O" or "NH4+" into element counts.
 * Charges (trailing +/-, with optional number) are ignored for mass purposes and returned separately.
 */
export function parseFormula(formula: string): { counts: ElementCounts; charge: number } {
  let charge = 0;
  let body = formula.trim();
  // Charge notation: "Na+", "Cl-", or with a caret for multiple charges: "SO4^2-", "Cu^2+".
  const caret = body.match(/\^(\d*)([+-])$/);
  const bare = body.match(/[+-]$/);
  if (caret) {
    const n = caret[1] ? Number(caret[1]) : 1;
    charge = caret[2] === '+' ? n : -n;
    body = body.slice(0, body.length - caret[0].length);
  } else if (bare) {
    charge = bare[0] === '+' ? 1 : -1;
    body = body.slice(0, -1);
  }
  const counts: ElementCounts = {};
  for (const part of body.split(/[·.*]/)) {
    const m = part.match(/^(\d+)(.*)$/);
    const mult = m ? Number(m[1]) : 1;
    const piece = m ? m[2] : part;
    const c = parseGroup(piece);
    for (const [el, n] of Object.entries(c)) counts[el] = (counts[el] ?? 0) + n * mult;
  }
  return { counts, charge };
}

function parseGroup(s: string): ElementCounts {
  const stack: ElementCounts[] = [{}];
  let i = 0;
  const readNum = () => { let j = i; while (j < s.length && /\d/.test(s[j])) j++; const n = j > i ? Number(s.slice(i, j)) : 1; i = j; return n; };
  while (i < s.length) {
    const ch = s[i];
    if (ch === '(' || ch === '[') { stack.push({}); i++; continue; }
    if (ch === ')' || ch === ']') {
      i++; const n = readNum(); const top = stack.pop()!; const under = stack[stack.length - 1];
      for (const [el, k] of Object.entries(top)) under[el] = (under[el] ?? 0) + k * n;
      continue;
    }
    const m = s.slice(i).match(/^[A-Z][a-z]?/);
    if (!m) throw new Error(`Cannot parse formula near "${s.slice(i)}"`);
    const el = m[0];
    if (!(el in ATOMIC_MASS)) throw new Error(`Unknown element ${el}`);
    i += el.length;
    const n = readNum();
    const top = stack[stack.length - 1];
    top[el] = (top[el] ?? 0) + n;
  }
  if (stack.length !== 1) throw new Error('Unbalanced brackets in formula');
  return stack[0];
}

/** Molar mass in g/mol. */
export function molarMass(formula: string): number {
  const { counts } = parseFormula(formula);
  let m = 0;
  for (const [el, n] of Object.entries(counts)) m += ATOMIC_MASS[el] * n;
  return m;
}

export const moles = (massG: number, molarMassGPerMol: number) => massG / molarMassGPerMol;
export const massFromMoles = (mol: number, molarMassGPerMol: number) => mol * molarMassGPerMol;
/** c = n / V, V in litres. */
export const concentration = (mol: number, volumeL: number) => mol / volumeL;
/** c1 V1 = c2 V2 → c2. */
export const dilute = (c1: number, v1: number, v2: number) => (c1 * v1) / v2;

export interface Term { formula: string; coeff: number }

/** Atom and charge balance check for a reaction. Returns the list of imbalances (empty when balanced). */
export function checkBalance(reactants: Term[], products: Term[]): string[] {
  const tally = (terms: Term[]) => {
    const t: ElementCounts = {}; let q = 0;
    for (const { formula, coeff } of terms) {
      const { counts, charge } = parseFormula(formula);
      for (const [el, n] of Object.entries(counts)) t[el] = (t[el] ?? 0) + n * coeff;
      q += charge * coeff;
    }
    return { t, q };
  };
  const L = tally(reactants), R = tally(products);
  const issues: string[] = [];
  for (const el of new Set([...Object.keys(L.t), ...Object.keys(R.t)])) {
    if (Math.abs((L.t[el] ?? 0) - (R.t[el] ?? 0)) > 1e-9) issues.push(`${el}: ${L.t[el] ?? 0} → ${R.t[el] ?? 0}`);
  }
  if (Math.abs(L.q - R.q) > 1e-9) issues.push(`charge: ${L.q} → ${R.q}`);
  return issues;
}

/** Limiting reagent analysis for aA + bB → products. Amounts in mol. */
export function limiting(reactants: { id: string; mol: number; coeff: number }[]) {
  const extent = Math.min(...reactants.map((r) => r.mol / r.coeff));
  const limitingIds = reactants.filter((r) => Math.abs(r.mol / r.coeff - extent) < 1e-12).map((r) => r.id);
  const excess = Object.fromEntries(reactants.map((r) => [r.id, r.mol - r.coeff * extent]));
  return { extent, limiting: limitingIds, excess };
}

export const percentageYield = (actual: number, theoretical: number) => (actual / theoretical) * 100;
