// Life Sciences widget models.
import { defineWidget } from '../catalogueTypes.ts';
import { num } from '../format.ts';
import { format, frac } from '../rational.ts';

// ---------- Photosynthesis: limiting factors (illustrative model) ----------
/** Blackman-style limiting-factor model in arbitrary units: the scarcest factor sets the rate. */
export function photosynthesisRate(light: number, co2: number, tempC: number) {
  const lightF = Math.min(1, light / 70), co2F = Math.min(1, co2 / 0.1);
  // enzyme activity: rises to a plateau at 25–35 °C, falls to zero by 45 °C (illustrative shape)
  const tempF = tempC <= 0 || tempC >= 45 ? 0 : tempC < 25 ? tempC / 25 : tempC <= 35 ? 1 : (45 - tempC) / 10;
  const limiting = lightF <= co2F && lightF <= tempF ? 'light intensity' : co2F <= tempF ? 'carbon dioxide concentration' : 'temperature';
  return { rate: 100 * Math.min(lightF, co2F, tempF), lightF, co2F, tempF, limiting };
}
export const photosynthesis = defineWidget({
  key: 'life.photosynthesis_limiting_factors', version: '0.1.0', subject: 'life_sciences', grades: [10, 11], title: 'Photosynthesis: limiting factors', kind: 'widget',
  params: {
    light: { label: 'Light intensity', min: 0, max: 100, step: 5, unit: '% of full sun' }, co2: { label: 'CO₂ concentration', min: 0, max: 0.2, step: 0.01, unit: '%' },
    temp: { label: 'Temperature', min: 0, max: 50, step: 1, unit: '°C' },
  },
  defaults: { light: 30, co2: 0.04, temp: 25 },
  assumptions: ['ILLUSTRATIVE MODEL in arbitrary units, not measured data', 'The factor in shortest supply sets the rate (limiting-factor principle)', 'Saturation points and the temperature curve are simplified shapes'],
  compute: ({ light, co2, temp }) => photosynthesisRate(light, co2, temp),
  describe: (_p, r) => r.rate === 0
    ? `The rate is zero: ${r.limiting} is stopping photosynthesis.`
    : `Rate ${num(r.rate, 0)} out of 100. The limiting factor is ${r.limiting}: increasing it would raise the rate, but increasing the other factors would not.`,
  facts: (_p, r) => [['Rate (arbitrary units)', num(r.rate, 0)], ['Limiting factor', r.limiting], ['Light allows', num(r.lightF * 100, 0)], ['CO₂ allows', num(r.co2F * 100, 0)], ['Temperature allows', num(r.tempF * 100, 0)]],
});

// ---------- Monohybrid cross (Punnett square) ----------
const GENOTYPES = ['TT', 'Tt', 'tt'] as const;
export function cross(p1: number, p2: number) {
  const g1 = GENOTYPES[p1].split(''), g2 = GENOTYPES[p2].split('');
  const grid = g1.map(a => g2.map(b => [a, b].sort().join(''))); // 'T' sorts before 't'
  const counts = { TT: 0, Tt: 0, tt: 0 } as Record<(typeof GENOTYPES)[number], number>;
  grid.flat().forEach(g => { counts[g as keyof typeof counts] += 1; });
  const tall = counts.TT + counts.Tt;
  return { grid, counts, tall, short: counts.tt, gametes: [g1, g2] };
}
export const punnett = defineWidget({
  key: 'life.monohybrid_cross', version: '0.1.0', subject: 'life_sciences', grades: [12, 12], title: 'Monohybrid cross (Punnett square)', kind: 'widget',
  params: {
    p1: { label: 'Parent 1 genotype', min: 0, max: 2, step: 1, format: v => GENOTYPES[v] },
    p2: { label: 'Parent 2 genotype', min: 0, max: 2, step: 1, format: v => GENOTYPES[v] },
  },
  defaults: { p1: 1, p2: 1 },
  assumptions: ['One gene, two alleles, complete dominance: T (tall) is dominant over t (short)', 'Ratios are expected probabilities, not guaranteed counts in a real family'],
  compute: ({ p1, p2 }) => cross(p1, p2),
  describe: ({ p1, p2 }, c) => `${GENOTYPES[p1]} × ${GENOTYPES[p2]}. Expected genotypes: ${(['TT', 'Tt', 'tt'] as const).filter(g => c.counts[g]).map(g => `${c.counts[g]}/4 ${g}`).join(', ')}. Expected phenotypes: ${c.tall}/4 tall and ${c.short}/4 short${c.tall && c.short ? ` (${c.tall}:${c.short})` : ''}.`,
  facts: ({ p1, p2 }, c) => [['Cross', `${GENOTYPES[p1]} × ${GENOTYPES[p2]}`], ['Genotype ratio TT : Tt : tt', `${c.counts.TT} : ${c.counts.Tt} : ${c.counts.tt}`], ['Phenotype ratio tall : short', `${c.tall} : ${c.short}`], ['Chance of short offspring', format(frac(c.short, 4))]],
});

// ---------- Population growth ----------
export function population(N0: number, r: number, K: number, t: number) {
  return { exponential: N0 * Math.exp(r * t), logistic: K / (1 + ((K - N0) / N0) * Math.exp(-r * t)) };
}
export const populationGrowth = defineWidget({
  key: 'life.population_growth', version: '0.1.0', subject: 'life_sciences', grades: [12, 12], title: 'Population growth: geometric and logistic', kind: 'simulation',
  params: {
    N0: { label: 'Starting population', min: 10, max: 200, step: 10 }, r: { label: 'Growth rate r', min: 0.1, max: 1, step: 0.05, unit: 'per year' },
    K: { label: 'Carrying capacity', min: 300, max: 2000, step: 100 }, t: { label: 'Time', min: 0, max: 20, step: 0.5, unit: 'years' },
  },
  defaults: { N0: 20, r: 0.5, K: 1000, t: 6 },
  time: 't',
  assumptions: ['Continuous-growth equations: N = N₀e^(rt) without limits, and the logistic curve with carrying capacity K', 'No migration; constant environment'],
  validate: ({ N0, K }) => (N0 >= K ? ['The starting population must be smaller than the carrying capacity.'] : []),
  compute: ({ N0, r, K, t }) => population(N0, r, K, t),
  describe: ({ K, t }, p) => `After ${num(t, 1)} years: unlimited (geometric) growth gives ${num(p.exponential, 0)}; with limited resources (logistic) the population is ${num(p.logistic, 0)} and levels off towards the carrying capacity of ${K}.${p.logistic > K / 2 ? ' Growth is now slowing.' : ' Growth is still speeding up.'}`,
  facts: ({ K }, p) => [['Geometric (no limits)', num(p.exponential, 0)], ['Logistic (limited)', num(p.logistic, 0)], ['Carrying capacity', String(K)], ['Logistic as % of K', `${num((p.logistic / K) * 100, 0)}%`]],
});

// ---------- Surface area to volume ratio ----------
export const surfaceVolume = defineWidget({
  key: 'life.surface_area_volume', version: '0.1.0', subject: 'life_sciences', grades: [10, 10], title: 'Surface area to volume ratio', kind: 'widget',
  params: { s: { label: 'Side of cube-shaped cell', min: 1, max: 10, step: 1, unit: 'µm' } },
  defaults: { s: 2 },
  assumptions: ['A cell modelled as a cube; real cells are not cubes'],
  compute: ({ s }) => ({ sa: 6 * s * s, v: s * s * s, ratio: frac(6, s) }),
  describe: ({ s }, c) => `A cube of side ${s} µm has surface area ${c.sa} µm² and volume ${c.v} µm³, so the ratio is ${format(c.ratio)} : 1. Bigger cells have less surface for each unit of volume, so substances diffuse in and out less effectively.`,
  facts: ({ s }, c) => [['Surface area 6s²', `${c.sa} µm²`], ['Volume s³', `${c.v} µm³`], ['SA : V', `${format(c.ratio)} : 1`], ['Side', `${s} µm`]],
});

export const LIFE_SCIENCES = [photosynthesis, punnett, populationGrowth, surfaceVolume] as const;
