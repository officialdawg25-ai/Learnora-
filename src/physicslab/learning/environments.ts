// The five environments of Learnora Science & Discovery, and who each practical is written for. Bands say who
// the wording suits. They are Learnora's own and are not an official curriculum placement.
import type { Environment } from './experiment';

export const ENVIRONMENTS: { id: Environment; title: string; about: string }[] = [
  { id: 'chemistry', title: 'Chemistry', about: 'Acids, reactions, gases, separation and organic molecules.' },
  { id: 'mechanics', title: 'Physics & Mechanics', about: 'Motion, forces, collisions, energy and power.' },
  { id: 'electricity', title: 'Electrical & Electronics', about: 'Circuits you wire yourself, meters, magnets and signals.' },
  { id: 'waves', title: 'Waves, Light & Sound', about: 'Lenses, refraction, shadows and the Doppler effect.' },
  { id: 'applied', title: 'Environmental & Applied', about: 'Water, soil, plants, solar power, bridges and motors.' },
];
export const BANDS = ['Grades 4–6', 'Grades 7–9', 'Grades 10–12'] as const; export type Band = (typeof BANDS)[number];
const PL_ENV: Record<string, Environment> = { 'PL-03': 'electricity', 'PL-04': 'waves', 'PL-10': 'waves', 'PL-11': 'electricity', 'PL-17': 'waves', 'PL-18': 'electricity', 'PL-19': 'electricity', 'PL-20': 'electricity' };
export const envOf = (e: { id: string; env?: Environment }): Environment => e.env ?? PL_ENV[e.id] ?? 'mechanics';
/** Whether a practical's level ('Grades 7–12') covers a band ('Grades 10–12'). */
export function inBand(level: string | undefined, band: Band): boolean { const n = (s: string) => (s.match(/\d+/g) ?? []).map(Number), [a, b] = n(level ?? 'Grades 10–12'), [c, d] = n(band); return a <= d && b >= c; }
/** Where a practical is shown to belong. */
export const labOf = (id: string): 'ChemLab' | 'PhysicsLab' | 'Discovery' => (id.startsWith('PL') ? 'PhysicsLab' : /^(CH|EN|JR)-/.test(id) ? 'Discovery' : 'ChemLab');
