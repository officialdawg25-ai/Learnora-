// Model for the "equation balance" widget (linear equations, ax + b = cx + d).
// Pure and deterministic: no DOM, no randomness, no network.
//
// Invariants (tested in tests/unit/equationBalance.test.ts):
//  1. Every operation is applied to BOTH sides; the API has no way to change one side.
//  2. Multiplying or dividing by zero is refused, so the solution set never changes.
//  3. The solution set is identical before and after every accepted step.

import { add, div, eq, format, frac, isZero, mul, ONE, sub, ZERO, type Fraction } from '../rational.ts';

/** One side of the equation: xCoeff·x + constant. */
export type Side = { readonly x: Fraction; readonly c: Fraction };
export type Equation = { readonly left: Side; readonly right: Side };

export type Operation =
  | { readonly kind: 'add' | 'subtract'; readonly term: 'x' | 'constant'; readonly value: Fraction }
  | { readonly kind: 'multiply' | 'divide'; readonly value: Fraction };

export type Solution =
  | { readonly type: 'unique'; readonly x: Fraction }
  | { readonly type: 'all' } // identity, e.g. 2x + 2 = 2(x + 1)
  | { readonly type: 'none' }; // contradiction, e.g. x + 1 = x + 2

export type StepResult = { readonly ok: true; readonly equation: Equation } | { readonly ok: false; readonly reason: string };

export function equation(a: Fraction, b: Fraction, c: Fraction, d: Fraction): Equation {
  return { left: { x: a, c: b }, right: { x: c, c: d } };
}

function applyToSide(side: Side, op: Operation): Side {
  switch (op.kind) {
    case 'add':
      return op.term === 'x' ? { x: add(side.x, op.value), c: side.c } : { x: side.x, c: add(side.c, op.value) };
    case 'subtract':
      return op.term === 'x' ? { x: sub(side.x, op.value), c: side.c } : { x: side.x, c: sub(side.c, op.value) };
    case 'multiply':
      return { x: mul(side.x, op.value), c: mul(side.c, op.value) };
    case 'divide':
      return { x: div(side.x, op.value), c: div(side.c, op.value) };
  }
}

/** Applies an operation to both sides. Refuses operations that would change the solution set. */
export function applyOperation(e: Equation, op: Operation): StepResult {
  if ((op.kind === 'multiply' || op.kind === 'divide') && isZero(op.value)) {
    return {
      ok: false,
      reason:
        op.kind === 'multiply'
          ? 'Multiplying both sides by 0 makes every equation 0 = 0, so the answer is lost.'
          : 'You cannot divide by 0.',
    };
  }
  if ((op.kind === 'add' || op.kind === 'subtract') && isZero(op.value)) {
    return { ok: false, reason: 'Adding or subtracting 0 does not change the equation.' };
  }
  try {
    return { ok: true, equation: { left: applyToSide(e.left, op), right: applyToSide(e.right, op) } };
  } catch {
    return { ok: false, reason: 'Those numbers are too large for this tool.' };
  }
}

export function solve(e: Equation): Solution {
  const xCoeff = sub(e.left.x, e.right.x);
  const constant = sub(e.right.c, e.left.c);
  if (isZero(xCoeff)) return isZero(constant) ? { type: 'all' } : { type: 'none' };
  return { type: 'unique', x: div(constant, xCoeff) };
}

export function sameSolution(a: Solution, b: Solution): boolean {
  if (a.type !== b.type) return false;
  return a.type !== 'unique' || (b.type === 'unique' && eq(a.x, b.x));
}

/** True when the learner's claimed next line has the same solution set as the line before it. */
export function isEquivalentStep(before: Equation, claimed: Equation): boolean {
  return sameSolution(solve(before), solve(claimed));
}

/** Solved means one side is exactly "x" and the other side is a number. */
export function isSolved(e: Equation): boolean {
  const isX = (s: Side) => eq(s.x, ONE) && isZero(s.c);
  const isNumber = (s: Side) => isZero(s.x);
  return (isX(e.left) && isNumber(e.right)) || (isX(e.right) && isNumber(e.left));
}

/** Values of both pans for a trial value of x. The widget tilts toward the heavier side. */
export function evaluateSides(e: Equation, x: Fraction): { left: Fraction; right: Fraction; tilt: -1 | 0 | 1 } {
  const left = add(mul(e.left.x, x), e.left.c);
  const right = add(mul(e.right.x, x), e.right.c);
  const diff = sub(left, right);
  return { left, right, tilt: diff.n === 0 ? 0 : diff.n > 0 ? -1 : 1 }; // -1 = tilts left (left heavier)
}

function formatCoefficient(k: Fraction): string {
  if (eq(k, ONE)) return 'x';
  if (eq(k, frac(-1))) return '-x';
  return k.d === 1 ? `${k.n}x` : `(${format(k)})x`;
}

export function formatSide(s: Side): string {
  if (isZero(s.x)) return format(s.c);
  const xPart = formatCoefficient(s.x);
  if (isZero(s.c)) return xPart;
  return s.c.n > 0 ? `${xPart} + ${format(s.c)}` : `${xPart} - ${format(frac(-s.c.n, s.c.d))}`;
}

export function formatEquation(e: Equation): string {
  return `${formatSide(e.left)} = ${formatSide(e.right)}`;
}

export function formatOperation(op: Operation): string {
  const v = format(op.value);
  switch (op.kind) {
    case 'add':
      return `Add ${op.term === 'x' ? formatCoefficient(op.value) : v} to both sides`;
    case 'subtract':
      return `Subtract ${op.term === 'x' ? formatCoefficient(op.value) : v} from both sides`;
    case 'multiply':
      return `Multiply both sides by ${v}`;
    case 'divide':
      return `Divide both sides by ${v}`;
  }
}

/** Screen-reader and text-mode description of the current state. */
export function describe(e: Equation): string {
  const s = solve(e);
  const base = `The scale shows ${formatEquation(e)}. Left pan: ${formatSide(e.left)}. Right pan: ${formatSide(e.right)}.`;
  if (isSolved(e) && s.type === 'unique') return `${base} Solved: x = ${format(s.x)}.`;
  if (s.type === 'all') return `${base} Both sides are always equal, so every value of x works.`;
  if (s.type === 'none') return `${base} The sides can never be equal, so there is no solution.`;
  return `${base} Not solved yet. Do the same thing to both sides.`;
}

export const EXAMPLE = equation(frac(2), frac(3), ZERO, frac(11)); // 2x + 3 = 11
