// Every catalogue widget, by subject. Used by tests, the spec validator and
// the registry seed. Views are loaded separately (src/visual/views/).
import type { WidgetMeta } from './catalogueTypes.ts';
import { MATHEMATICS } from './models/mathematics.ts';
import { PHYSICAL_SCIENCES } from './models/physicalSciences.ts';
import { LIFE_SCIENCES } from './models/lifeSciences.ts';
import { GEOGRAPHY } from './models/geography.ts';

export const CATALOGUE: readonly WidgetMeta[] = [...MATHEMATICS, ...PHYSICAL_SCIENCES, ...LIFE_SCIENCES, ...GEOGRAPHY] as unknown as WidgetMeta[];

/** The part of a parameter definition that the database fingerprints. */
export function paramSchema(meta: Pick<WidgetMeta, 'params'>): Record<string, { min: number; max: number; step: number }> {
  return Object.fromEntries(Object.entries(meta.params).map(([k, p]) => [k, { min: p.min, max: p.max, step: p.step }]));
}
