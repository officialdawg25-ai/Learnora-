import { expect, it } from 'vitest';
import { createRefractionLab, stepRefraction } from './refraction';
// The refractive index a careful learner finds is right on average; single results scatter by about 0.010.
it('PL-10: careful readings give n with no bias, and a scatter of about 0.010', () => {
  const d: number[] = [], rad = Math.PI / 180;
  for (let k = 1; k <= 3000; k++) { let s = createRefractionLab(k * 7919), a = 0, b = 0; for (const i of [10, 20, 30, 40, 50, 60]) { s = stepRefraction(s, { type: 'set-angle', deg: i }).state; s = stepRefraction(s, { type: 'read' }).state; const x = Math.sin(s.measurements[s.measurements.length - 1].displayedValue * rad); a += x * Math.sin(i * rad); b += x * x; } d.push(a / b - s.n); }
  const m = d.reduce((p, c) => p + c, 0) / d.length, sd = Math.sqrt(d.reduce((p, c) => p + (c - m) ** 2, 0) / d.length);
  expect(Math.abs(m)).toBeLessThan(0.001); expect(sd).toBeGreaterThan(0.008); expect(sd).toBeLessThan(0.0125);
}, 20000);
