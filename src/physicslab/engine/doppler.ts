// PhysicsLab engine: the Doppler effect for sound (PL-17). Model id: straight-pass.v1
//
// A siren drives along a straight road past a listener who stands still or moves along the path beside it.
// A sound analyser shows the frequency heard long before and long after the pass (to 1 Hz).
//  - Speed of sound in air: v = 331.3 + 0.606·T(°C). T is between 12 and 30 °C, fixed for the attempt.
//  - What is heard at time t left the siren at an earlier time tₑ, with t − tₑ = distance ÷ v. Then
//    f_L = f_s·(v − u_L·n)/(v − u_s·n), n being the direction from where the siren was to the listener.
//    Straight ahead this is f_L = f_s·(v ± v_L)/(v ∓ v_s).
//  - Still air; the siren is always slower than sound.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const DOPPLER_ENGINE_VERSION = 'physicslab-doppler/0.1.0';
export const DOPPLER_ROWS = 14; export const F_MIN = 200; export const F_MAX = 1200; export const VS_MAX = 90; export const VL_MAX = 15; export const HALF_ROAD_M = 170;
export type DAction = { type: 'frequency'; hz: number } | { type: 'source-speed'; ms: number } | { type: 'listener-speed'; ms: number } | { type: 'distance'; m: number } | { type: 'thermometer' } | { type: 'pass' } | RecordAction;
export interface DRun { id: number; fs: number; vs: number; vL: number; off: number; v: number }
export interface DState extends LBase<DAction> { experimentId: 'PL-17'; tempC: number; fs: number; vs: number; vL: number; off: number; run: DRun | null }
export const soundSpeed = (tC: number) => 331.3 + 0.606 * tC;
export function createDopplerLab(seed: number): DState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-17', engineVersion: DOPPLER_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], tempC: uniform(rng, 12, 30), fs: 800, vs: 20, vL: 0, off: 10, run: null };
}
/** Frequency heard dead ahead (approaching) or behind (receding). */
export const heard = (r: { fs: number; vs: number; vL: number; v: number }, approaching: boolean) => (approaching ? (r.fs * (r.v + r.vL)) / (r.v - r.vs) : (r.fs * (r.v - r.vL)) / (r.v + r.vs));
export const passTime = (r: DRun) => (2 * HALF_ROAD_M) / Math.max(20, r.vs + r.vL);
/** Where siren and listener are at time t. The siren drives right; a listener with vL > 0 moves left, to meet it. They pass at x = 0. */
export function places(r: DRun, t: number) { const q = t - passTime(r) / 2; return { xs: r.vs ? r.vs * q : -HALF_ROAD_M / 4, xl: -r.vL * q, y: r.off }; }
/** What the listener hears at time t. */
export function hearing(r: DRun, t: number) {
  const L = places(r, t); let te = t; for (let i = 0; i < 60; i++) { const S = places(r, te), d = Math.hypot(L.xl - S.xs, r.off), n = t - d / r.v; if (Math.abs(n - te) < 1e-10) break; te = n; }
  const S = places(r, te), dx = L.xl - S.xs, d = Math.hypot(dx, r.off), nx = dx / d; return { hz: (r.fs * (r.v + r.vL * nx)) / (r.v - r.vs * nx), d, te };
}
const KEYS = new Set(Array.from({ length: DOPPLER_ROWS }, (_, i) => ['s', 'l', 'f', 'h'].map((k) => `${k}-${i + 1}`)).flat());
export function stepDoppler(prev: DState, action: DAction): { state: DState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason }), say = (text: string) => events.push({ kind: 'observation', text });
    switch (action.type) {
      case 'frequency': if (!(action.hz >= F_MIN && action.hz <= F_MAX)) { refuse(`The siren sounds from ${F_MIN} to ${F_MAX} Hz.`); break; } s.fs = Math.round(action.hz); say(`The siren gives out ${s.fs} Hz.`); break;
      case 'source-speed': if (!(action.ms >= 0 && action.ms <= VS_MAX)) { refuse(`Choose a siren speed from 0 to ${VS_MAX} m/s, below the speed of sound.`); break; } s.vs = action.ms; say(s.vs ? `The siren will pass at ${s.vs} m/s (${fix(s.vs * 3.6, 0)} km/h).` : 'The siren will stand still.'); break;
      case 'listener-speed': if (!(Math.abs(action.ms) <= VL_MAX)) { refuse(`The listener can move at up to ${VL_MAX} m/s.`); break; } s.vL = action.ms; say(s.vL ? `The listener will move at ${Math.abs(s.vL)} m/s, ${s.vL > 0 ? 'to meet the siren' : 'the same way as the siren'}.` : 'The listener stands still.'); break;
      case 'distance': if (!(action.m >= 2 && action.m <= 50)) { refuse('Stand 2 to 50 m from the road.'); break; } s.off = action.m; say(`The listener stands ${s.off} m from the road.`); break;
      case 'thermometer': measure({ instrument: 'thermometer', quantity: 'air temperature', unit: '°C', trueValue: s.tempC, displayedValue: fix(s.tempC, 1), effects: ['Resolution 0.1 °C'] }); break;
      case 'pass': {
        if (s.vL < 0 && s.vs <= -s.vL) { refuse('The siren would never catch up with the listener. Make it faster, or slow the listener down.'); break; }
        const run: DRun = { id: s.seq, fs: s.fs, vs: s.vs, vL: s.vL, off: s.off, v: soundSpeed(s.tempC) }; s.run = run;
        for (const [q, on] of [['frequency heard approaching', true], ['frequency heard receding', false]] as const) { if (s.vs === 0 && s.vL === 0 && !on) continue; const f = heard(run, on); measure({ instrument: 'sound analyser', quantity: q, unit: 'Hz', trueValue: f, displayedValue: Math.round(f + 0.3 * normal(s.rng)), effects: ['Long before or after the pass', 'Resolution 1 Hz'], tags: { fs: s.fs, vs: on ? s.vs : -s.vs, vL: on ? s.vL : -s.vL } }); }
        say(s.vs || s.vL ? 'The pitch is high as they approach, falls quickly as they pass, and stays low as they part.' : 'Neither is moving: the listener hears the siren’s own pitch.'); break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
