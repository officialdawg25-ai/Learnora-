// What is printed on a reagent bottle, and where each item of apparatus lives in the storage cupboard. Both
// come from the content pack: nothing here is invented.
import type { EquipmentDef, SubstanceDef } from '../engine/types';

export interface StockLabel {
  name: string; detail?: string; hazard?: string; ghs: string[];
  form: SubstanceDef['form']; id: string;
  /** Kept in brown glass because light decomposes it. Everything else is in clear glass, so its contents can be seen. */
  amber: boolean;
  /** Colour of the contents where the pack describes one that the engine's mixture colours do not cover (indicators in their bottles). */
  tint?: number;
}
/** Numbers in a formula as subscripts (H2C2O4·2H2O → H₂C₂O₄·2H₂O); the count before a water of crystallisation stays full size. */
export const subscripts = (f: string) => f.replace(/([A-Za-z)])(\d+)/g, (_, a: string, n: string) => a + [...n].map((d) => '₀₁₂₃₄₅₆₇₈₉'[Number(d)]).join(''));

export function stockLabel(s: SubstanceDef): StockLabel {
  const unknown = /to be determined/.test(s.name), bare = s.name.replace(/\s+\(.*?\)/g, ''), [name, ...rest] = bare.split(/,\s*/);
  const about = unknown && !rest.length ? (s.formula === '?' ? 'identity to be found' : 'concentration to be found') : rest.join(', ');
  const formula = s.formula && s.formula !== '?' ? subscripts(s.formula) : '';
  // Harm to water life is shown by its own diamond (GHS09), so the word is kept for the hazard to the learner.
  const hazard = s.hazards.filter((h) => h !== 'none' && h !== 'toxic-environment').join(', ').toUpperCase();
  return { id: s.id, form: s.form, name: s.form === 'indicator' ? name.replace(/ indicator$/i, '') : name, detail: [s.form === 'indicator' ? 'Indicator' : formula, about].filter(Boolean).join('  ·  ') || undefined, hazard: hazard || undefined, ghs: s.ghs,
    amber: s.solution !== undefined && 'soluteId' in s.solution && s.solution.soluteId === 'AgNO3',
    tint: s.form !== 'indicator' ? undefined : ({ orange: 0xf08a1d, 'blue-green': 0x1c8a86 } as Record<string, number>)[s.appearance] };
}

export type Shelf = 'stands' | 'solids' | 'solutions' | 'indicators' | 'glassware' | 'measuring' | 'instruments' | 'tools' | 'safety';
/** Every item has one home. The shelves carry these names, and so does the item list. */
export const SHELF_NAME: Record<Shelf, string> = { stands: 'Stands and burettes', solids: 'Solids', solutions: 'Solutions', indicators: 'Indicators and water', glassware: 'Glassware', measuring: 'Measuring', instruments: 'Instruments', tools: 'Tools', safety: 'Safety equipment' };
export function shelfOf(eq: EquipmentDef, stock?: SubstanceDef): Shelf {
  if (stock) return stock.form === 'solid' || stock.form === 'ice' ? 'solids' : stock.form === 'indicator' || stock.form === 'water' ? 'indicators' : 'solutions';
  if (eq.category === 'safety') return 'safety';
  if (eq.id === 'retort-stand' || eq.id === 'burette-50' || eq.id === 'burette-clamp' || eq.id === 'pipette-25') return 'stands';
  return eq.category === 'glassware' ? 'glassware' : eq.category === 'measuring' ? 'measuring' : eq.category === 'instrument' ? 'instruments' : 'tools';
}
