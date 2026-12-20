// One entry point for every widget, used by the reviewer panel and by the
// learner "Show me" control. Each widget's code is its own small chunk, fetched
// only when it is shown. Which widgets a learner may see is decided by the
// database (approved + mapped to a competency), never by this file.
import { lazy, Suspense, type ReactElement } from 'react';
import type { ReviewState } from './widgets/Provenance';
import type { View } from './views/kit';
import type { Params } from './catalogueTypes';

const EquationBalance = lazy(() => import('./widgets/visual-EquationBalance'));
const QuadraticTransformer = lazy(() => import('./widgets/visual-QuadraticTransformer'));

export const VIEWS: Record<string, () => Promise<{ default: View }>> = {
  'math.place_value': () => import('./views/visual-placeValue'),
  'math.number_line': () => import('./views/visual-numberLine'),
  'math.fraction_bars': () => import('./views/visual-fractionBars'),
  'math.area_perimeter': () => import('./views/visual-areaPerimeter'),
  'math.linear_function': () => import('./views/visual-linearFunction'),
  'math.pythagoras': () => import('./views/visual-pythagoras'),
  'math.unit_circle': () => import('./views/visual-unitCircle'),
  'phys.newton_first_law': () => import('./views/visual-newtonFirstLaw'),
  'phys.circuit_series_parallel': () => import('./views/visual-circuits'),
  'phys.transverse_wave': () => import('./views/visual-waves'),
  'phys.vertical_projectile': () => import('./views/visual-verticalProjectile'),
  'phys.density_float_sink': () => import('./views/visual-density'),
  'life.photosynthesis_limiting_factors': () => import('./views/visual-photosynthesis'),
  'life.monohybrid_cross': () => import('./views/visual-punnett'),
  'life.population_growth': () => import('./views/visual-populationGrowth'),
  'life.surface_area_volume': () => import('./views/visual-surfaceVolume'),
  'geo.longitude_time': () => import('./views/visual-timeZones'),
  'geo.map_scale': () => import('./views/visual-mapScale'),
  'geo.gradient': () => import('./views/visual-gradient'),
  'geo.sun_angle_day_length': () => import('./views/visual-sunAngle'),
};

/** Starting values for the two pilot widgets when no preset is given. */
export const CORE_PRESETS: Record<string, Record<string, number>> = {
  'math.equation_balance': { a: 2, b: 3, c: 0, d: 11 },
  'math.quadratic_transformer': { a: 2, p: -1, q: -8 },
};

type HostProps = { status: ReviewState; initial?: Params };
const HOSTS: Record<string, ReturnType<typeof lazy<(p: HostProps) => ReactElement>>> = Object.fromEntries(Object.entries(VIEWS).map(([k, load]) => [k, lazy(async () => {
  const [{ default: view }, { default: Host }] = await Promise.all([load(), import('./widgets/WidgetHost')]);
  return { default: (p: HostProps) => <Host view={view} status={p.status} initial={p.initial} /> };
})]));

export const hasWidget = (key: string) => key in VIEWS || key in CORE_PRESETS;

/** Keeps only finite numbers; the database has already checked the preset against the template's parameters. */
function numbers(preset: unknown): Params {
  if (!preset || typeof preset !== 'object') return {};
  return Object.fromEntries(Object.entries(preset as Record<string, unknown>).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))) as Params;
}

export default function VisualWidget({ templateKey, status, preset }: { templateKey: string; status: ReviewState; preset?: unknown }) {
  const initial = numbers(preset);
  const fallback = <p className="form-hint" role="status">Loading the picture…</p>;
  if (templateKey === 'math.equation_balance') {
    const p = { ...CORE_PRESETS[templateKey], ...initial } as { a: number; b: number; c: number; d: number };
    return <Suspense fallback={fallback}><EquationBalance params={p} status={status} /></Suspense>;
  }
  if (templateKey === 'math.quadratic_transformer') {
    const p = { ...CORE_PRESETS[templateKey], ...initial } as { a: number; p: number; q: number };
    return <Suspense fallback={fallback}><QuadraticTransformer params={p} status={status} /></Suspense>;
  }
  const Host = HOSTS[templateKey];
  if (!Host) return <p className="form-hint">This version of the app cannot show {templateKey} yet. Please update the app.</p>;
  return <Suspense fallback={fallback}><Host status={status} initial={initial} /></Suspense>;
}
