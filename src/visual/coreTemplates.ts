// The two original pilot widgets' parameter rules. Kept apart from the
// catalogue so their views do not download every other widget's model.
import { fromDecimal, type Fraction } from './rational.ts';
import { validateParams as validateQuadratic } from './models/quadratic.ts';
import type { TemplateDefinition } from './spec.ts';

const toFraction = (v: number): Fraction => fromDecimal(v);

export const CORE_TEMPLATES: Readonly<Record<string, TemplateDefinition>> = {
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

