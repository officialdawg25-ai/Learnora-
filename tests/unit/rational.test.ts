import { test } from 'node:test';
import assert from 'node:assert/strict';
import { add, div, exactSqrt, format, frac, fromDecimal, mul, sub } from '../../src/visual/rational.ts';

test('fractions are reduced with a positive denominator', () => {
  assert.deepEqual(frac(6, -8), { n: -3, d: 4 });
  assert.deepEqual(frac(0, -5), { n: 0, d: 1 });
});

test('arithmetic is exact (no 0.1 + 0.2 drift)', () => {
  assert.equal(format(add(fromDecimal(0.1), fromDecimal(0.2))), '3/10');
  assert.equal(format(sub(frac(1, 2), frac(1, 3))), '1/6');
  assert.equal(format(mul(frac(-2, 3), frac(9, 4))), '-3/2');
  assert.equal(format(div(frac(3), frac(-6))), '-1/2');
});

test('division by zero and overflow are refused', () => {
  assert.throws(() => div(frac(1), frac(0)), RangeError);
  assert.throws(() => frac(1, 0), RangeError);
  assert.throws(() => mul(frac(2 ** 40), frac(2 ** 40)), RangeError);
  assert.throws(() => fromDecimal(0.1234567), RangeError);
});

test('exactSqrt only returns rational roots', () => {
  assert.deepEqual(exactSqrt(frac(9, 4)), frac(3, 2));
  assert.equal(exactSqrt(frac(2)), null);
  assert.equal(exactSqrt(frac(-4)), null);
});

test('parses learner input', async () => {
  const { parseFraction } = await import('../../src/visual/rational.ts');
  assert.equal(format(parseFraction(' 3 ')!), '3');
  assert.equal(format(parseFraction('−2')!), '-2');
  assert.equal(format(parseFraction('2/-4')!), '-1/2');
  assert.equal(format(parseFraction('0.25')!), '1/4');
  for (const bad of ['', 'x', '1/0', '1e3', '2/3/4', '0.1234567']) assert.equal(parseFraction(bad), null, bad);
});
