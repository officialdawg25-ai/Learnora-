import { test } from 'node:test';
import assert from 'node:assert/strict';
import { format, frac, fromDecimal, ZERO } from '../../src/visual/rational.ts';
import { describe, describeTransformation, evaluate, features, formatEquation, samplePoints } from '../../src/visual/models/quadratic.ts';

const P = (a: number, p: number, q: number) => ({ a: fromDecimal(a), p: fromDecimal(p), q: fromDecimal(q) });

test('y = 2(x - 1)² - 8: exact key features', () => {
  const params = P(2, -1, -8);
  assert.equal(formatEquation(params), 'y = 2(x - 1)² - 8');
  const f = features(params);
  assert.equal(f.opens, 'up');
  assert.deepEqual([format(f.turningPoint.x), format(f.turningPoint.y), f.turningPoint.kind], ['1', '-8', 'minimum']);
  assert.equal(format(f.axisOfSymmetry), '1');
  assert.equal(format(f.yIntercept), '-6');
  assert.deepEqual([format(f.standard.a), format(f.standard.b), format(f.standard.c)], ['2', '-4', '-6']);
  assert.equal(f.roots.count, 2);
  assert.ok(f.roots.count === 2 && f.roots.exact);
  if (f.roots.count === 2 && f.roots.exact) assert.deepEqual([format(f.roots.x1), format(f.roots.x2)], ['-1', '3']);
});

test('roots really are zeros, and the turning point is the extreme value', () => {
  for (const [a, p, q] of [[1, 0, -4], [-0.5, 2, 3], [3, -1.5, 0], [-2, 0.5, -1], [0.5, 4, -2]] as const) {
    const params = P(a, p, q);
    const f = features(params);
    if (f.roots.count === 1) assert.equal(evaluate(params, f.roots.x).n, 0);
    if (f.roots.count === 2 && f.roots.exact) {
      assert.equal(evaluate(params, f.roots.x1).n, 0);
      assert.equal(evaluate(params, f.roots.x2).n, 0);
    }
    if (f.roots.count === 2 && !f.roots.exact) {
      for (const x of [f.roots.x1, f.roots.x2]) assert.ok(Math.abs(a * (x + p) ** 2 + q) < 1e-9);
    }
    // symmetry about the axis and the extreme value at the turning point
    const vx = f.axisOfSymmetry.n / f.axisOfSymmetry.d;
    for (const d of [0.5, 1, 3]) {
      const left = a * (vx - d + p) ** 2 + q;
      const right = a * (vx + d + p) ** 2 + q;
      assert.ok(Math.abs(left - right) < 1e-9);
      assert.ok(a > 0 ? left > q : left < q);
    }
  }
});

test('irrational roots are given in surd form with approximations', () => {
  const f = features(P(1, 0, -2));
  assert.ok(f.roots.count === 2 && !f.roots.exact);
  if (f.roots.count === 2 && !f.roots.exact) {
    assert.equal(format(f.roots.radicand), '2');
    assert.ok(Math.abs(f.roots.x2 - Math.SQRT2) < 1e-12);
  }
  assert.match(describe(P(1, 0, -2)), /x = 0 ± √\(2\)/);
});

test('no roots and one root', () => {
  assert.equal(features(P(1, 0, 3)).roots.count, 0);
  const one = features(P(-1, 2, 0));
  assert.ok(one.roots.count === 1 && format(one.roots.x) === '-2');
  assert.equal(features(P(-1, 2, 0)).range.direction, 'atMost');
});

test('a = 0 is refused because it is not a parabola', () => {
  assert.throws(() => features({ a: ZERO, p: ZERO, q: ZERO }), RangeError);
});

test('every parameter changes the description (no decorative sliders)', () => {
  const base = describe(P(1, 0, 0));
  assert.notEqual(describe(P(2, 0, 0)), base);
  assert.notEqual(describe(P(1, 1, 0)), base);
  assert.notEqual(describe(P(1, 0, 1)), base);
});

test('transformations from y = x² are described in words', () => {
  assert.equal(describeTransformation(P(1, 0, 0)), 'This is the graph of y = x².');
  assert.equal(
    describeTransformation(P(-0.5, 3, -2)),
    'Compared with y = x², the graph is reflected in the x-axis, compressed vertically by a factor of 1/2, shifted left by 3, shifted down by 2.',
  );
  assert.match(describe(P(2, -1, -8)), /Turning point \(1; -8\), a minimum\./);
});

test('sampled points follow the curve', () => {
  const pts = samplePoints(P(1, 0, 0), -2, 2, 5);
  assert.deepEqual(pts, [[-2, 4], [-1, 1], [0, 0], [1, 1], [2, 4]]);
  assert.throws(() => samplePoints(P(1, 0, 0), 2, -2));
  assert.equal(format(evaluate(P(1, 0, 0), frac(3, 2))), '9/4');
});
