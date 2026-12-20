import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberWords, fractions, hypotenuse, exactTrig, linearFunction, placeValue } from '../../src/visual/models/mathematics.ts';
import { cart, circuit, G, verticalProjectile, density, waves } from '../../src/visual/models/physicalSciences.ts';
import { photosynthesisRate, cross, population, surfaceVolume } from '../../src/visual/models/lifeSciences.ts';
import { localTime, mapScale, gradient, sunAt, declination, dateText } from '../../src/visual/models/geography.ts';
import { num } from '../../src/visual/format.ts';
import { format } from '../../src/visual/rational.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('number formatting', () => {
  assert.equal(num(1234567.456), '1 234 567.46'); assert.equal(num(-0.001), '0'); assert.equal(num(2.5, 0), '3'); assert.equal(num(1000), '1000'); assert.equal(num(12000), '12 000');
});

test('mathematics: place value, words, fractions, Pythagoras, trig, lines', () => {
  assert.equal(numberWords(0), 'zero'); assert.equal(numberWords(15), 'fifteen'); assert.equal(numberWords(40), 'forty');
  assert.equal(numberWords(305), 'three hundred and five'); assert.equal(numberWords(999), 'nine hundred and ninety-nine');
  const pv = placeValue.compute({ n: 507 }); assert.deepEqual(pv, { h: 5, t: 0, o: 7 });
  assert.match(placeValue.describe({ n: 507 }, pv), /500 \+ 7\./);
  const fr = fractions.compute({ a: 2, b: 4, c: 1, d: 2 }); assert.equal(fr.compare, '='); assert.equal(format(fr.sum), '1');
  const fr2 = fractions.compute({ a: 2, b: 3, c: 3, d: 4 }); assert.equal(fr2.compare, '<'); assert.equal(format(fr2.sum), '17/12');
  assert.equal(hypotenuse(3, 4).exact, '5'); assert.equal(hypotenuse(1, 1).exact, '√2'); close(hypotenuse(1, 1).value, Math.SQRT2);
  assert.deepEqual(exactTrig(30), { sin: '1/2', cos: '√3/2', tan: '√3/3' });
  assert.deepEqual(exactTrig(150), { sin: '1/2', cos: '-√3/2', tan: '-√3/3' });
  assert.deepEqual(exactTrig(225), { sin: '-√2/2', cos: '-√2/2', tan: '1' });
  assert.deepEqual(exactTrig(270), { sin: '-1', cos: '0', tan: 'undefined' });
  assert.equal(exactTrig(20), null);
  assert.equal(linearFunction.compute({ m: 2, c: -3 }).xIntercept, 1.5); assert.equal(linearFunction.compute({ m: 0, c: 2 }).xIntercept, null);
});

test("physics: Newton's First Law cart", () => {
  // frictionless: constant velocity after the push, exactly F·t/m
  for (const t of [1.5, 4, 10]) { const s = cart(2, 10, 1, 0, t); close(s.v, 5); assert.equal(s.netForce, 0); assert.equal(s.phase, 'coasting'); }
  close(cart(2, 10, 1, 0, 4).x, 0.5 * 5 * 1 + 5 * 3);
  // friction: decelerates at μg, stops, never reverses, and stays stopped
  const s1 = cart(2, 10, 1, 0.1, 1); close(s1.a, (10 - 0.1 * 2 * G) / 2); const v1 = s1.v;
  const stop = 1 + v1 / (0.1 * G);
  close(cart(2, 10, 1, 0.1, stop - 0.01).a, -0.1 * G);
  for (const t of [stop + 0.01, 10]) { const s = cart(2, 10, 1, 0.1, t); assert.equal(s.v, 0); assert.equal(s.phase, 'stopped'); }
  // a push weaker than friction does not move the cart
  const weak = cart(5, 2, 1, 0.5, 0.5); assert.equal(weak.v, 0); assert.equal(weak.phase, 'at rest');
});

test('physics: circuits obey Ohm and Kirchhoff', () => {
  const s = circuit(12, 0, 4, 2, false); close(s.Rext, 6); close(s.I, 2); close(s.branch[0].V + s.branch[1].V, 12);
  const p = circuit(12, 0, 4, 4, true); close(p.Rext, 2); close(p.I, 6); close(p.branch[0].I + p.branch[1].I, p.I); close(p.branch[0].V, 12);
  const r = circuit(12, 1, 3, 2, false); close(r.I, 2); close(r.terminalV, 10); close(r.lostV, 2); close(r.terminalV + r.lostV, 12);
});

test('physics: projectile, density, waves', () => {
  const top = verticalProjectile.compute({ v0: 19.6, t: 2 }); close(top.v, 0); close(top.y, 19.6); close(top.hMax, 19.6); close(top.tFlight, 4);
  const back = verticalProjectile.compute({ v0: 19.6, t: 4 }); close(back.y, 0, 1e-9); close(back.v, -19.6);
  assert.equal(verticalProjectile.compute({ v0: 19.6, t: 5 }).landed, true);
  const d = density.compute({ mass: 600, vol: 1000, fluid: 0 }); close(d.rho, 600); assert.equal(d.floats, true); close(d.submerged, 0.6);
  assert.equal(density.compute({ mass: 1500, vol: 1000, fluid: 0 }).floats, false);
  close(waves.compute({ A: 0.5, lambda: 2, f: 0.5, t: 0 }).v, 1); close(waves.compute({ A: 0.5, lambda: 2, f: 0.5, t: 0 }).T, 2);
});

test('life sciences: limiting factors, genetics, population, SA:V', () => {
  const low = photosynthesisRate(20, 0.1, 30); assert.equal(low.limiting, 'light intensity');
  // raising a factor that is NOT limiting does not change the rate; raising the limiting one does
  assert.equal(photosynthesisRate(20, 0.2, 30).rate, low.rate);
  assert.ok(photosynthesisRate(40, 0.1, 30).rate > low.rate);
  assert.equal(photosynthesisRate(100, 0.1, 47).rate, 0);
  assert.deepEqual(cross(1, 1).counts, { TT: 1, Tt: 2, tt: 1 }); assert.equal(cross(1, 1).tall, 3);
  assert.deepEqual(cross(0, 2).counts, { TT: 0, Tt: 4, tt: 0 }); assert.deepEqual(cross(1, 2).counts, { TT: 0, Tt: 2, tt: 2 });
  const p0 = population(20, 0.5, 1000, 0); close(p0.exponential, 20); close(p0.logistic, 20);
  const p = population(20, 0.5, 1000, 8); assert.ok(p.logistic < p.exponential && p.logistic < 1000);
  close(population(20, 0.5, 1000, 200).logistic, 1000, 1e-6);
  const sv = surfaceVolume.compute({ s: 3 }); assert.equal(sv.sa, 54); assert.equal(sv.v, 27); assert.equal(format(sv.ratio), '2');
});

test('geography: time, scale, gradient, Sun', () => {
  assert.deepEqual(localTime(30, 720, 0), { diffMinutes: -120, time: '10:00', dayShift: 0 });
  assert.equal(localTime(0, 1380, 45).time, '02:00'); assert.equal(localTime(0, 1380, 45).dayShift, 1);
  assert.equal(localTime(0, 60, -30).dayShift, -1);
  const ms = mapScale.compute({ scale: 2, cm: 4 }); assert.equal(ms.n, 50000); close(ms.km, 2);
  const g = gradient.compute({ vi: 100, he: 2000 }); close(g.ratio, 20); close(g.percent, 5);
  close(declination(172), 23.44, 0.1); close(declination(355), -23.44, 0.1); close(declination(80), 0, 1.0);
  const eq = sunAt(0, 80); close(eq.dayHours, 12, 0.1); close(eq.noonAltitude, 90, 1.0);
  assert.equal(sunAt(80, 172).dayHours, 24); assert.equal(sunAt(-80, 172).dayHours, 0);
  // Johannesburg (about 26°S) in June: short days, low noon Sun
  const jhb = sunAt(-26, 172); assert.ok(jhb.dayHours < 11 && jhb.dayHours > 10); close(jhb.noonAltitude, 40.56, 0.2);
  assert.equal(dateText(1), '1 January'); assert.equal(dateText(172), '21 June'); assert.equal(dateText(365), '31 December');
});

// Regression: num() with 0 decimal places once stripped the zeros of whole
// numbers (600 -> "6", 50 000 -> "5"), so learners saw wrong values.
test('whole numbers keep their zeros in learner-facing text', async () => {
  assert.equal(num(600, 0), '600'); assert.equal(num(50000, 0), '50 000'); assert.equal(num(10, 0), '10');
  assert.equal(num(100, 1), '100'); assert.equal(num(1.5, 2), '1.5'); assert.equal(num(2, 2), '2'); assert.equal(num(0, 0), '0'); assert.equal(num(-20, 0), '-20');
  const { density } = await import('../../src/visual/models/physicalSciences.ts');
  const p = { ...density.defaults, mass: 600, vol: 1000, fluid: 0 };
  const text = density.describe(p, density.compute(p)) + ' ' + density.facts(p, density.compute(p)).flat().join(' ');
  assert.match(text, /600 kg\/m³/); assert.match(text, /1000 kg\/m³/); assert.match(text, /60%/);
  const { mapScale } = await import('../../src/visual/models/geography.ts');
  const q = { ...mapScale.defaults };
  assert.match(mapScale.facts(q, mapScale.compute(q)).flat().join(' '), /1 : 50 000/);
});
