// Visual Spec v2: the single contract for every visual (lesson block, tutor
// response, PASS hint). See docs/dvie/02-engine-architecture.md §1.2 and the
// v2 changes in docs/dvie/07-blueprint-alignment.md (competency_id replaces
// concept_key; modes are the blueprint's 'visual' and 'interactive').
//
// validateSpec() is the gate for any spec that did not come from reviewed
// code, including AI-filled parameters. It rejects unknown fields, unknown
// templates, wrong versions, impossible provenance and invalid parameters.

import { fromDecimal, type Fraction } from './rational.ts';
import { validateParams as validateQuadratic } from './models/quadratic.ts';

export const SPEC_VERSION = '2';
export const MAX_SPEC_BYTES = 4096;

export type TeachingMode = 'visual' | 'interactive';
// 'official_source' is deliberately absent: Learnora widgets are never DBE material.
export type Provenance = 'programmatic_diagram' | 'interactive_simulation' | 'educator_reviewed';

export type VisualSpec = {
  spec_version: typeof SPEC_VERSION;
  template_key: string;
  template_version: string;
  competency_id: string | null;
  mode: TeachingMode;
  params: Record<string, number>;
  language: string;
  provenance: Provenance;
  checks?: string[];
};

export type TemplateDefinition = {
  version: string;
  modes: readonly TeachingMode[];
  provenance: Provenance;
  /** Allowed numeric parameters with inclusive bounds and a step the slider uses. */
  params: Readonly<Record<string, { min: number; max: number; step: number }>>;
  /** Extra checks that need more than one parameter. */
  validate?: (params: Record<string, number>) => string[];
};

export type ValidationResult = { ok: true; spec: VisualSpec } | { ok: false; errors: string[] };

const SPEC_KEYS = new Set(['spec_version', 'template_key', 'template_version', 'competency_id', 'mode', 'params', 'language', 'provenance', 'checks']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LANG = /^[a-z]{2,3}(-[A-Z]{2})?$/;
const CHECK_KEY = /^[a-z0-9_.]{1,64}$/;

const toFraction = (v: number): Fraction => fromDecimal(v);

export const TEMPLATES: Readonly<Record<string, TemplateDefinition>> = {
  'math.equation_balance': {
    version: '0.1.0',
    modes: ['visual', 'interactive'],
    provenance: 'interactive_simulation',
    params: {
      a: { min: -12, max: 12, step: 1 },
      b: { min: -50, max: 50, step: 1 },
      c: { min: -12, max: 12, step: 1 },
      d: { min: -50, max: 50, step: 1 },
    },
    validate: p => (p.a === p.c ? ['a and c must differ so the equation has exactly one solution.'] : []),
  },
  'math.quadratic_transformer': {
    version: '0.1.0',
    modes: ['visual', 'interactive'],
    provenance: 'interactive_simulation',
    params: {
      a: { min: -5, max: 5, step: 0.5 },
      p: { min: -8, max: 8, step: 0.5 },
      q: { min: -12, max: 12, step: 0.5 },
    },
    validate: p => validateQuadratic({ a: toFraction(p.a), p: toFraction(p.p), q: toFraction(p.q) }),
  },
};

function onStep(value: number, min: number, step: number): boolean {
  const n = (value - min) / step;
  return Math.abs(n - Math.round(n)) < 1e-9;
}

export function validateSpec(input: unknown, templates: Readonly<Record<string, TemplateDefinition>> = TEMPLATES): ValidationResult {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return { ok: false, errors: ['Spec must be an object.'] };
  let size: number;
  try {
    size = new TextEncoder().encode(JSON.stringify(input)).length;
  } catch {
    return { ok: false, errors: ['Spec must be plain JSON.'] };
  }
  if (size > MAX_SPEC_BYTES) return { ok: false, errors: [`Spec is ${size} bytes; the limit is ${MAX_SPEC_BYTES}.`] };

  const s = input as Record<string, unknown>;
  for (const key of Object.keys(s)) if (!SPEC_KEYS.has(key)) errors.push(`Unknown field "${key}".`);
  if (s.spec_version !== SPEC_VERSION) errors.push(`spec_version must be "${SPEC_VERSION}".`);

  const template = typeof s.template_key === 'string' && Object.hasOwn(templates, s.template_key) ? templates[s.template_key] : undefined;
  if (!template) errors.push('template_key does not name a registered template.');
  else {
    if (s.template_version !== template.version) errors.push(`template_version must be "${template.version}".`);
    if (!template.modes.includes(s.mode as TeachingMode)) errors.push(`mode must be one of: ${template.modes.join(', ')}.`);
    if (s.provenance !== template.provenance) errors.push(`provenance must be "${template.provenance}".`);

    const params = s.params;
    if (typeof params !== 'object' || params === null || Array.isArray(params)) errors.push('params must be an object.');
    else {
      const p = params as Record<string, unknown>;
      for (const key of Object.keys(p)) if (!Object.hasOwn(template.params, key)) errors.push(`Unknown parameter "${key}".`);
      for (const [key, rule] of Object.entries(template.params)) {
        const v = p[key];
        if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`Parameter "${key}" must be a number.`);
        else if (v < rule.min || v > rule.max) errors.push(`Parameter "${key}" must be between ${rule.min} and ${rule.max}.`);
        else if (!onStep(v, rule.min, rule.step)) errors.push(`Parameter "${key}" must be a multiple of ${rule.step}.`);
      }
      if (!errors.length && template.validate) errors.push(...template.validate(p as Record<string, number>));
    }
  }

  if (!(s.competency_id === null || (typeof s.competency_id === 'string' && UUID.test(s.competency_id)))) errors.push('competency_id must be a UUID or null.');
  if (typeof s.language !== 'string' || !LANG.test(s.language)) errors.push('language must be a language code such as "en" or "ts".');
  if (s.checks !== undefined && !(Array.isArray(s.checks) && s.checks.length <= 10 && s.checks.every(c => typeof c === 'string' && CHECK_KEY.test(c)))) {
    errors.push('checks must be a list of up to 10 check keys.');
  }

  return errors.length ? { ok: false, errors } : { ok: true, spec: s as unknown as VisualSpec };
}
