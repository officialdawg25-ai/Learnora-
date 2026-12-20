// Physical Sciences (and Natural Sciences) simulation models. Closed-form
// solutions, not step-by-step integration, so every value can be checked.
// g = 9.8 m/s² downward, as used in South African school physics.
import { defineWidget } from '../catalogueTypes.ts';
import { num } from '../format.ts';

export const G = 9.8;

// ---------- Newton's First Law: a cart pushed, then left alone ----------
export type CartState = { v: number; x: number; a: number; netForce: number; friction: number; phase: 'push' | 'coasting' | 'stopped' | 'at rest'; stopTime: number | null };
/** A constant push F acts for pushTime seconds; kinetic friction μ·m·g opposes motion only while the cart moves. */
export function cart(m: number, F: number, pushTime: number, mu: number, t: number): CartState {
  const fr = mu * m * G;
  const a1 = F > fr ? (F - fr) / m : 0; // a push weaker than friction does not start the cart (μs taken equal to μk)
  const tp = Math.min(t, pushTime);
  const v1 = a1 * tp, x1 = 0.5 * a1 * tp * tp;
  if (t <= pushTime) return { v: v1, x: x1, a: a1, netForce: a1 ? F - fr : 0, friction: a1 ? fr : Math.min(F, fr), phase: a1 ? 'push' : 'at rest', stopTime: null };
  const vEnd = a1 * pushTime, xEnd = 0.5 * a1 * pushTime * pushTime;
  if (vEnd === 0) return { v: 0, x: 0, a: 0, netForce: 0, friction: 0, phase: 'at rest', stopTime: null };
  if (mu === 0) return { v: vEnd, x: xEnd + vEnd * (t - pushTime), a: 0, netForce: 0, friction: 0, phase: 'coasting', stopTime: null };
  const d = mu * G, ts = vEnd / d, dt = Math.min(t - pushTime, ts);
  const v = vEnd - d * dt, x = xEnd + vEnd * dt - 0.5 * d * dt * dt;
  const moving = t - pushTime < ts;
  return { v: moving ? v : 0, x, a: moving ? -d : 0, netForce: moving ? -fr : 0, friction: moving ? fr : 0, phase: moving ? 'coasting' : 'stopped', stopTime: pushTime + ts };
}
export const newtonFirstLaw = defineWidget({
  key: 'phys.newton_first_law', version: '0.1.0', subject: 'physical_sciences', grades: [10, 11], title: "Newton's First Law: push a cart", kind: 'simulation',
  params: {
    m: { label: 'Mass', min: 1, max: 10, step: 0.5, unit: 'kg' }, F: { label: 'Push force (first 1 s)', min: 0, max: 30, step: 1, unit: 'N' },
    mu: { label: 'Friction coefficient μ', min: 0, max: 0.5, step: 0.05 }, t: { label: 'Time', min: 0, max: 10, step: 0.1, unit: 's' },
  },
  defaults: { m: 2, F: 10, mu: 0, t: 0 },
  time: 't',
  assumptions: ['The push lasts exactly 1 s', 'Static friction is taken equal to kinetic friction', 'No air resistance; surface is level'],
  compute: ({ m, F, mu, t }) => cart(m, F, 1, mu, t),
  describe: ({ t, mu }, s) => s.phase === 'at rest'
    ? `At t = ${num(t, 1)} s the cart is at rest: the push is not larger than friction, so the net force is zero.`
    : s.phase === 'push'
      ? `At t = ${num(t, 1)} s the push is acting. Net force ${num(s.netForce)} N, so the cart speeds up at ${num(s.a)} m/s²; velocity ${num(s.v)} m/s.`
      : s.phase === 'coasting' && mu === 0
        ? `At t = ${num(t, 1)} s nothing pushes the cart and there is no friction. The net force is zero, so it keeps moving at a constant ${num(s.v)} m/s (Newton's First Law).`
        : s.phase === 'coasting'
          ? `At t = ${num(t, 1)} s only friction (${num(s.friction)} N) acts, so the cart slows at ${num(-s.a)} m/s²; velocity ${num(s.v)} m/s.`
          : `The cart stopped at t = ${num(s.stopTime ?? 0)} s after ${num(s.x)} m. Friction stops; it does not push the cart backwards.`,
  facts: (_p, s) => [['Velocity', `${num(s.v)} m/s`], ['Displacement', `${num(s.x)} m`], ['Acceleration', `${num(s.a)} m/s²`], ['Net force', `${num(s.netForce)} N`], ['Friction', `${num(s.friction)} N`]],
});

// ---------- Electric circuits ----------
export type CircuitResult = { Rext: number; I: number; terminalV: number; lostV: number; branch: Array<{ R: number; I: number; V: number }> };
export function circuit(emf: number, r: number, R1: number, R2: number, parallel: boolean): CircuitResult {
  const Rext = parallel ? (R1 * R2) / (R1 + R2) : R1 + R2;
  const I = emf / (Rext + r), terminalV = I * Rext;
  const branch = parallel ? [R1, R2].map(R => ({ R, V: terminalV, I: terminalV / R })) : [R1, R2].map(R => ({ R, I, V: I * R }));
  return { Rext, I, terminalV, lostV: I * r, branch };
}
export const circuits = defineWidget({
  key: 'phys.circuit_series_parallel', version: '0.1.0', subject: 'physical_sciences', grades: [9, 12], title: 'Series and parallel circuits', kind: 'widget',
  params: {
    parallel: { label: 'Connection', min: 0, max: 1, step: 1, format: v => (v ? 'parallel' : 'series') },
    emf: { label: 'Battery emf', min: 1, max: 24, step: 1, unit: 'V' }, r: { label: 'Internal resistance', min: 0, max: 2, step: 0.5, unit: 'Ω' },
    R1: { label: 'Resistor R1', min: 1, max: 20, step: 1, unit: 'Ω' }, R2: { label: 'Resistor R2', min: 1, max: 20, step: 1, unit: 'Ω' },
  },
  defaults: { parallel: 0, emf: 12, r: 0, R1: 4, R2: 2 },
  assumptions: ['Ohmic resistors; ideal connecting wires and meters', 'Set internal resistance to 0 for an ideal battery (earlier grades)'],
  compute: ({ parallel, emf, r, R1, R2 }) => circuit(emf, r, R1, R2, parallel === 1),
  describe: ({ parallel, emf, r }, c) => `${parallel ? 'Parallel' : 'Series'} circuit: external resistance ${num(c.Rext)} Ω. Current from the battery ${num(c.I)} A. ${parallel ? `Each resistor gets ${num(c.terminalV)} V; currents ${num(c.branch[0].I)} A and ${num(c.branch[1].I)} A add up to ${num(c.I)} A.` : `The same ${num(c.I)} A flows through both; voltages ${num(c.branch[0].V)} V and ${num(c.branch[1].V)} V add up to ${num(c.terminalV)} V.`}${r > 0 ? ` ${num(c.lostV)} V of the ${emf} V emf is lost inside the battery.` : ''}`,
  facts: (_p, c) => [['External resistance', `${num(c.Rext)} Ω`], ['Total current', `${num(c.I)} A`], ['Terminal voltage', `${num(c.terminalV)} V`], ['Lost volts', `${num(c.lostV)} V`],
    ['R1', `${num(c.branch[0].V)} V, ${num(c.branch[0].I)} A`], ['R2', `${num(c.branch[1].V)} V, ${num(c.branch[1].I)} A`]],
});

// ---------- Transverse waves ----------
export const waves = defineWidget({
  key: 'phys.transverse_wave', version: '0.1.0', subject: 'physical_sciences', grades: [10, 10], title: 'Transverse waves: v = fλ', kind: 'simulation',
  params: {
    A: { label: 'Amplitude', min: 0.1, max: 1, step: 0.1, unit: 'm' }, lambda: { label: 'Wavelength λ', min: 0.5, max: 4, step: 0.5, unit: 'm' },
    f: { label: 'Frequency f', min: 0.25, max: 2, step: 0.25, unit: 'Hz' }, t: { label: 'Time', min: 0, max: 8, step: 0.05, unit: 's' },
  },
  defaults: { A: 0.5, lambda: 2, f: 0.5, t: 0 },
  time: 't',
  assumptions: ['A single continuous sine wave moving to the right in an ideal medium (no energy loss)'],
  compute: ({ A, lambda, f, t }) => ({ v: f * lambda, T: 1 / f, y0: A * Math.sin(-2 * Math.PI * f * t) }),
  describe: ({ A, lambda, f, t }, w) => `Wave speed v = fλ = ${num(f)} × ${num(lambda)} = ${num(w.v)} m/s. Period T = 1/f = ${num(w.T)} s. Amplitude ${num(A)} m. At t = ${num(t)} s the particle at x = 0 is at ${num(w.y0)} m; particles move up and down while the wave moves right.`,
  facts: ({ A, lambda, f }, w) => [['Speed v = fλ', `${num(w.v)} m/s`], ['Period T', `${num(w.T)} s`], ['Amplitude', `${num(A)} m`], ['Wavelength', `${num(lambda)} m`], ['Frequency', `${num(f)} Hz`]],
});

// ---------- Vertical projectile motion ----------
export const verticalProjectile = defineWidget({
  key: 'phys.vertical_projectile', version: '0.1.0', subject: 'physical_sciences', grades: [12, 12], title: 'Vertical projectile motion', kind: 'simulation',
  params: { v0: { label: 'Launch velocity (up)', min: 0, max: 30, step: 1, unit: 'm/s' }, t: { label: 'Time', min: 0, max: 6, step: 0.05, unit: 's' } },
  defaults: { v0: 15, t: 0 },
  time: 't',
  assumptions: ['Upward is positive; g = 9.8 m/s² downward', 'No air resistance; the ball is caught at its launch height'],
  compute: ({ v0, t }) => {
    const tFlight = (2 * v0) / G, tc = Math.min(t, tFlight);
    return { y: v0 * tc - 0.5 * G * tc * tc, v: t <= tFlight ? v0 - G * tc : 0, tTop: v0 / G, hMax: (v0 * v0) / (2 * G), tFlight, landed: t > tFlight };
  },
  describe: ({ t }, s) => s.landed
    ? `The ball was caught after ${num(s.tFlight)} s. It reached ${num(s.hMax)} m at t = ${num(s.tTop)} s.`
    : `At t = ${num(t)} s: height ${num(s.y)} m, velocity ${num(s.v)} m/s (${s.v > 0 ? 'moving up' : s.v < 0 ? 'moving down' : 'momentarily at rest at the top'}). Acceleration is always -9.8 m/s², even at the top.`,
  facts: (_p, s) => [['Height', `${num(s.y)} m`], ['Velocity', `${num(s.v)} m/s`], ['Acceleration', '-9.8 m/s²'], ['Time to top', `${num(s.tTop)} s`], ['Maximum height', `${num(s.hMax)} m`], ['Time of flight', `${num(s.tFlight)} s`]],
});

// ---------- Density: float or sink ----------
const FLUIDS = [['fresh water', 1000], ['sea water (about)', 1025], ['cooking oil (about)', 920]] as const;
export const density = defineWidget({
  key: 'phys.density_float_sink', version: '0.1.0', subject: 'physical_sciences', grades: [7, 9], title: 'Density: will it float?', kind: 'widget',
  params: {
    mass: { label: 'Mass of block', min: 50, max: 2000, step: 50, unit: 'g' }, vol: { label: 'Volume of block', min: 100, max: 2000, step: 50, unit: 'cm³' },
    fluid: { label: 'Liquid', min: 0, max: 2, step: 1, format: v => FLUIDS[v][0] },
  },
  defaults: { mass: 600, vol: 1000, fluid: 0 },
  assumptions: ['Solid block of one material; still liquid', 'Sea water and oil densities are typical values, not exact'],
  compute: ({ mass, vol, fluid }) => {
    const rho = (mass / vol) * 1000, rhoF = FLUIDS[fluid][1];
    return { rho, rhoF, floats: rho < rhoF, submerged: Math.min(1, rho / rhoF) };
  },
  describe: ({ mass, vol, fluid }, d) => `Density = mass ÷ volume = ${mass} g ÷ ${vol} cm³ = ${num(d.rho / 1000, 3)} g/cm³ (${num(d.rho, 0)} kg/m³). ${FLUIDS[fluid][0][0].toUpperCase() + FLUIDS[fluid][0].slice(1)} is ${num(d.rhoF, 0)} kg/m³, so the block ${d.floats ? `floats with ${num(d.submerged * 100, 0)}% of it under the surface` : d.rho === d.rhoF ? 'stays wherever it is put (same density)' : 'sinks'}.`,
  facts: (_p, d) => [['Block density', `${num(d.rho, 0)} kg/m³`], ['Liquid density', `${num(d.rhoF, 0)} kg/m³`], ['Result', d.floats ? 'Floats' : d.rho === d.rhoF ? 'Neither floats nor sinks' : 'Sinks'], ['Part under the surface', `${num(d.submerged * 100, 0)}%`]],
});

export const PHYSICAL_SCIENCES = [newtonFirstLaw, circuits, waves, verticalProjectile, density] as const;
