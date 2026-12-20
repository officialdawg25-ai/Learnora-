// Exact rational arithmetic for visual models.
// Learner-facing maths must never show 0.30000000000000004, so models that
// manipulate equations work in fractions and only convert to floats for drawing.

export type Fraction = { readonly n: number; readonly d: number };

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

function checked(value: number): number {
  if (!Number.isSafeInteger(value)) throw new RangeError('Fraction arithmetic overflowed safe integers');
  return value;
}

/** Builds a reduced fraction with a positive denominator. */
export function frac(n: number, d = 1): Fraction {
  if (!Number.isInteger(n) || !Number.isInteger(d)) throw new TypeError('Fraction parts must be integers');
  if (d === 0) throw new RangeError('Denominator cannot be zero');
  checked(n);
  checked(d);
  if (n === 0) return { n: 0, d: 1 };
  const g = gcd(n, d);
  const sign = d < 0 ? -1 : 1;
  return { n: (sign * n) / g, d: (sign * d) / g };
}

/** Converts a finite decimal such as 0.5 or -2.25 (at most 6 places) to an exact fraction. */
export function fromDecimal(value: number): Fraction {
  if (!Number.isFinite(value)) throw new RangeError('Value must be finite');
  const scale = 1_000_000;
  const scaled = Math.round(value * scale);
  if (Math.abs(scaled / scale - value) > 1e-9) throw new RangeError('At most 6 decimal places are supported');
  return frac(scaled, scale);
}

export const ZERO = frac(0);
export const ONE = frac(1);

export const add = (a: Fraction, b: Fraction): Fraction => frac(checked(a.n * b.d + b.n * a.d), checked(a.d * b.d));
export const neg = (a: Fraction): Fraction => frac(-a.n, a.d);
export const sub = (a: Fraction, b: Fraction): Fraction => add(a, neg(b));
export const mul = (a: Fraction, b: Fraction): Fraction => frac(checked(a.n * b.n), checked(a.d * b.d));
export function div(a: Fraction, b: Fraction): Fraction {
  if (b.n === 0) throw new RangeError('Cannot divide by zero');
  return frac(checked(a.n * b.d), checked(a.d * b.n));
}
export const eq = (a: Fraction, b: Fraction): boolean => a.n === b.n && a.d === b.d;
export const isZero = (a: Fraction): boolean => a.n === 0;
export const sign = (a: Fraction): -1 | 0 | 1 => (a.n === 0 ? 0 : a.n > 0 ? 1 : -1);
export const toNumber = (a: Fraction): number => a.n / a.d;

/** Plain-text form used in labels and screen-reader descriptions: "3", "-1/2". */
export function format(a: Fraction): string {
  return a.d === 1 ? String(a.n) : `${a.n}/${a.d}`;
}

/** Exact square root when the fraction is a perfect square, otherwise null. */
export function exactSqrt(a: Fraction): Fraction | null {
  if (a.n < 0) return null;
  const rn = Math.round(Math.sqrt(a.n));
  const rd = Math.round(Math.sqrt(a.d));
  return rn * rn === a.n && rd * rd === a.d ? frac(rn, rd) : null;
}

/** Parses learner input such as "3", "-2", "1/2" or "0.25". Returns null when it is not a number. */
export function parseFraction(text: string): Fraction | null {
  const t = text.trim().replace(/\u2212/g, '-');
  const m = /^(-?\d{1,9})\s*\/\s*(-?\d{1,9})$/.exec(t);
  try {
    if (m) return frac(Number(m[1]), Number(m[2]));
    if (/^-?\d{1,9}(\.\d{1,6})?$/.test(t)) return fromDecimal(Number(t));
  } catch {
    return null;
  }
  return null;
}
