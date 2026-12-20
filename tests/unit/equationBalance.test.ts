import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frac, ZERO, type Fraction } from '../../src/visual/rational.ts';
import {
  applyOperation, describe, equation, evaluateSides, EXAMPLE, formatEquation, isEquivalentStep, isSolved,
  sameSolution, solve, type Equation, type Operation,
} from '../../src/visual/models/equationBalance.ts';

// Small seeded PRNG so the randomised invariant test is repeatable.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}

test('solves 2x + 3 = 11 by legal steps and stays balanced', () => {
  let e: Equation = EXAMPLE;
  assert.equal(formatEquation(e), '2x + 3 = 11');
  const s1 = applyOperation(e, { kind: 'subtract', term: 'constant', value: frac(3) });
  assert.ok(s1.ok);
  e = s1.equation;
  assert.equal(formatEquation(e), '2x = 8');
  const s2 = applyOperation(e, { kind: 'divide', value: frac(2) });
  assert.ok(s2.ok);
  e = s2.equation;
  assert.equal(formatEquation(e), 'x = 4');
  assert.ok(isSolved(e));
  assert.match(describe(e), /Solved: x = 4\./);
});

test('every control changes the model (no decorative controls)', () => {
  const ops: Operation[] = [
    { kind: 'add', term: 'x', value: frac(1) },
    { kind: 'subtract', term: 'x', value: frac(1) },
    { kind: 'add', term: 'constant', value: frac(1) },
    { kind: 'subtract', term: 'constant', value: frac(1) },
    { kind: 'multiply', value: frac(2) },
    { kind: 'divide', value: frac(2) },
  ];
  for (const op of ops) {
    const r = applyOperation(EXAMPLE, op);
    assert.ok(r.ok, op.kind);
    assert.notEqual(formatEquation(r.equation), formatEquation(EXAMPLE), op.kind);
  }
});

test('operations that would lose the answer are refused', () => {
  assert.equal(applyOperation(EXAMPLE, { kind: 'multiply', value: ZERO }).ok, false);
  assert.equal(applyOperation(EXAMPLE, { kind: 'divide', value: ZERO }).ok, false);
  assert.equal(applyOperation(EXAMPLE, { kind: 'add', term: 'constant', value: ZERO }).ok, false);
});

test('invariant: the solution set never changes across 2000 random legal steps', () => {
  const rand = rng(20261220);
  const int = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
  const nonZero = (): Fraction => { let v = 0; while (v === 0) v = int(-6, 6); return frac(v, int(1, 3)); };
  for (let trial = 0; trial < 200; trial += 1) {
    let e = equation(frac(int(-9, 9)), frac(int(-20, 20)), frac(int(-9, 9)), frac(int(-20, 20)));
    const original = solve(e);
    for (let step = 0; step < 10; step += 1) {
      const pick = int(0, 5);
      const op: Operation =
        pick < 4
          ? { kind: pick % 2 ? 'add' : 'subtract', term: pick < 2 ? 'x' : 'constant', value: nonZero() }
          : { kind: pick === 4 ? 'multiply' : 'divide', value: nonZero() };
      const r = applyOperation(e, op);
      if (!r.ok) continue; // refused (e.g. numbers too large): the equation is unchanged
      assert.ok(sameSolution(original, solve(r.equation)), `${formatEquation(e)} then ${op.kind}`);
      e = r.equation;
    }
  }
});

test('identity and contradiction are recognised', () => {
  assert.equal(solve(equation(frac(2), frac(2), frac(2), frac(2))).type, 'all');
  assert.equal(solve(equation(frac(1), frac(1), frac(1), frac(2))).type, 'none');
  assert.match(describe(equation(frac(1), frac(1), frac(1), frac(2))), /no solution/);
});

test('"Why am I wrong?": changing one side only is detected as not equivalent', () => {
  // 2x + 3 = 11  ->  learner writes 2x = 11 (subtracted 3 on the left only)
  const claimed = equation(frac(2), ZERO, ZERO, frac(11));
  assert.equal(isEquivalentStep(EXAMPLE, claimed), false);
  assert.equal(isEquivalentStep(EXAMPLE, equation(frac(2), ZERO, ZERO, frac(8))), true);
});

test('the scale tilts toward the heavier pan for a trial value', () => {
  assert.equal(evaluateSides(EXAMPLE, frac(4)).tilt, 0);
  assert.equal(evaluateSides(EXAMPLE, frac(5)).tilt, -1); // left 13 > right 11
  assert.equal(evaluateSides(EXAMPLE, frac(1)).tilt, 1);
});

test('fractions are shown exactly', () => {
  const r = applyOperation(equation(frac(3), frac(1), ZERO, frac(2)), { kind: 'divide', value: frac(3) });
  assert.ok(r.ok);
  assert.equal(formatEquation(r.equation), 'x + 1/3 = 2/3');
});
