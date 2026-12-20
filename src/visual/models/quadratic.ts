// Model for the "quadratic transformer" widget: y = a(x + p)² + q.
// The (x + p) form is the one used in South African Grade 11 materials;
// a subject specialist must confirm the notation before release
// (docs/dvie/07-blueprint-alignment.md §6, alignment UNVERIFIED).
//
// Pure and deterministic. All key features are computed exactly; floats are
// used only for the sampled points that the SVG view draws.

import { add, div, exactSqrt, format, frac, isZero, mul, neg, sign, sub, toNumber, type Fraction } from '../rational.ts';

export type QuadraticParams = { readonly a: Fraction; readonly p: Fraction; readonly q: Fraction };

export type Roots =
  | { readonly count: 0 }
  | { readonly count: 1; readonly x: Fraction }
  // exact when the square root is rational; otherwise surd form p' ± √k with numeric approximations
  | { readonly count: 2; readonly exact: true; readonly x1: Fraction; readonly x2: Fraction }
  | { readonly count: 2; readonly exact: false; readonly centre: Fraction; readonly radicand: Fraction; readonly x1: number; readonly x2: number };

export type Features = {
  readonly opens: 'up' | 'down';
  readonly turningPoint: { readonly x: Fraction; readonly y: Fraction; readonly kind: 'minimum' | 'maximum' };
  readonly axisOfSymmetry: Fraction; // x = value
  readonly yIntercept: Fraction;
  readonly roots: Roots;
  /** Standard form ax² + bx + c */
  readonly standard: { readonly a: Fraction; readonly b: Fraction; readonly c: Fraction };
  readonly range: { readonly bound: Fraction; readonly direction: 'atLeast' | 'atMost' };
};

export function validateParams(params: QuadraticParams): string[] {
  return isZero(params.a) ? ['a cannot be 0: the graph would be a straight line, not a parabola.'] : [];
}

export function features(params: QuadraticParams): Features {
  const errors = validateParams(params);
  if (errors.length) throw new RangeError(errors[0]);
  const { a, p, q } = params;
  const vx = neg(p);
  const opens = sign(a) > 0 ? 'up' : 'down';
  // a(x + p)² + q = a x² + 2ap x + (a p² + q)
  const standard = { a, b: mul(frac(2), mul(a, p)), c: add(mul(a, mul(p, p)), q) };
  // Roots: (x + p)² = -q/a
  const k = div(neg(q), a);
  let roots: Roots;
  if (sign(k) < 0) roots = { count: 0 };
  else if (isZero(k)) roots = { count: 1, x: vx };
  else {
    const r = exactSqrt(k);
    roots = r
      ? { count: 2, exact: true, x1: sub(vx, r), x2: add(vx, r) }
      : { count: 2, exact: false, centre: vx, radicand: k, x1: toNumber(vx) - Math.sqrt(toNumber(k)), x2: toNumber(vx) + Math.sqrt(toNumber(k)) };
  }
  return {
    opens,
    turningPoint: { x: vx, y: q, kind: opens === 'up' ? 'minimum' : 'maximum' },
    axisOfSymmetry: vx,
    yIntercept: standard.c,
    roots,
    standard,
    range: { bound: q, direction: opens === 'up' ? 'atLeast' : 'atMost' },
  };
}

export function evaluate(params: QuadraticParams, x: Fraction): Fraction {
  const t = add(x, params.p);
  return add(mul(params.a, mul(t, t)), params.q);
}

/** Evenly spaced points for drawing. Not used for any learner-facing number. */
export function samplePoints(params: QuadraticParams, xMin: number, xMax: number, count = 81): Array<[number, number]> {
  if (!(xMax > xMin) || count < 2) throw new RangeError('Need xMax > xMin and at least 2 points');
  const a = toNumber(params.a);
  const p = toNumber(params.p);
  const q = toNumber(params.q);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const x = xMin + ((xMax - xMin) * i) / (count - 1);
    pts.push([x, a * (x + p) ** 2 + q]);
  }
  return pts;
}

function signed(v: Fraction): string {
  return v.n >= 0 ? `+ ${format(v)}` : `- ${format(neg(v))}`;
}

export function formatEquation({ a, p, q }: QuadraticParams): string {
  const aText = a.n === 1 && a.d === 1 ? '' : a.n === -1 && a.d === 1 ? '-' : a.d === 1 ? format(a) : `(${format(a)})`;
  const inner = isZero(p) ? 'x²' : `(x ${signed(p)})²`;
  const tail = isZero(q) ? '' : ` ${signed(q)}`;
  return `y = ${aText}${inner}${tail}`;
}

function point(x: Fraction | number, y: Fraction | number): string {
  const f = (v: Fraction | number) => (typeof v === 'number' ? v.toFixed(2) : format(v));
  return `(${f(x)}; ${f(y)})`; // South African convention uses a semicolon between coordinates
}

/** How the graph relates to y = x², in words. */
export function describeTransformation({ a, p, q }: QuadraticParams): string {
  const parts: string[] = [];
  const mag = sign(a) < 0 ? neg(a) : a;
  if (sign(a) < 0) parts.push('reflected in the x-axis');
  if (!(mag.n === 1 && mag.d === 1)) parts.push(`${toNumber(mag) > 1 ? 'stretched' : 'compressed'} vertically by a factor of ${format(mag)}`);
  if (!isZero(p)) parts.push(`shifted ${sign(p) > 0 ? 'left' : 'right'} by ${format(sign(p) > 0 ? p : neg(p))}`);
  if (!isZero(q)) parts.push(`shifted ${sign(q) > 0 ? 'up' : 'down'} by ${format(sign(q) > 0 ? q : neg(q))}`);
  return parts.length ? `Compared with y = x², the graph is ${parts.join(', ')}.` : 'This is the graph of y = x².';
}

/** Screen-reader and text-mode description of the current graph. */
export function describe(params: QuadraticParams): string {
  const f = features(params);
  const tp = f.turningPoint;
  const rootsText =
    f.roots.count === 0
      ? 'It does not cross the x-axis.'
      : f.roots.count === 1
        ? `It touches the x-axis at ${point(f.roots.x, 0)}.`
        : f.roots.exact
          ? `It crosses the x-axis at ${point(f.roots.x1, 0)} and ${point(f.roots.x2, 0)}.`
          : `It crosses the x-axis at x = ${format(f.roots.centre)} ± √(${format(f.roots.radicand)}), about ${point(f.roots.x1, 0)} and ${point(f.roots.x2, 0)}.`;
  return [
    `${formatEquation(params)}.`,
    `The parabola opens ${f.opens === 'up' ? 'upward' : 'downward'}.`,
    `Turning point ${point(tp.x, tp.y)}, a ${tp.kind}.`,
    `Axis of symmetry x = ${format(f.axisOfSymmetry)}.`,
    `y-intercept ${point(0, f.yIntercept)}.`,
    rootsText,
    describeTransformation(params),
  ].join(' ');
}
