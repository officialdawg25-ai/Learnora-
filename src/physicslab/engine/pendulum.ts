// PhysicsLab engine: the simple pendulum (PL-01). Model id: pendulum.v1
//
// Like the ChemLab engine, this is a pure, deterministic, seeded reducer: the same seed and actions
// give the same results in every JavaScript runtime, so an attempt is stored as its seed and action
// list and rebuilt by replay. The 3D view only animates what this engine says; it computes nothing.
//
// Physics:
//  - Period of a simple pendulum at finite amplitude θ0 (radians), series form of the exact elliptic
//    result:  T = 2π √(L/g) · (1 + θ0²/16 + 11θ0⁴/3072 + 173θ0⁶/737280)
//    (Nelson & Olsson, Am. J. Phys. 54, 112 (1986)). At 30° this gives 1.01741 × the small-angle
//    period, the exact value being 1.01741; at 10°, 1.00191.
//  - L is the length from the pivot to the centre of mass of the bob (string length + bob radius).
//    The string is treated as massless and inextensible; the bob as a point mass at its centre
//    (for a 25 mm sphere the physical-pendulum correction, (2/5)r²/L, is 0.31 mm at the shortest
//    length, about 0.15 % in T², and is not applied).
//  - Light air damping: amplitude decays as e^(−t/τ) with τ = 150 s. It changes the period only
//    through the amplitude correction.
//  - g = 9.81 m/s² is this laboratory's stated local value (given in the brief).
// Measurement (each reading keeps its true value, displayed value and the effects that apply):
//  - Metre rule: 1 mm resolution; reading by eye, σ = 0.5 mm.
//  - Vernier calipers: 0.1 mm resolution.
//  - Protractor: 1° resolution; angle set by eye, σ = 0.7°.
//  - Hand-operated stopwatch: 0.01 s display; human reaction time at start and at stop,
//    each σ = 0.05 s (so σ ≈ 0.07 s per timing).

import { canonical, hash64, normal, seedRng, uniform, type RngState } from '../../chemlab/engine/core.ts';

export const PL_ENGINE_VERSION = 'physicslab-engine/0.1.0';
export const G_LOCAL = 9.81;
export const BOB_DIAMETER_M = 0.025;
export const DAMPING_TAU_S = 150;
export const LENGTH_RANGE = { min: 0.2, max: 1.0 } as const; // a metre rule measures the whole string
export const ANGLE_RANGE = { min: 2, max: 40 } as const;
export const SMALL_ANGLE_DEG = 10;
export const MAX_PAIRS = 8;

export type PAction =
  | { type: 'set-length'; lengthM: number }
  | { type: 'measure-length' }
  | { type: 'measure-diameter' }
  | { type: 'pull'; angleDeg: number }
  | { type: 'release' }
  | { type: 'time'; oscillations: number }
  | { type: 'stop' }
  | { type: 'record'; key: string; value: number; corrects?: number };

export interface PMeasurement {
  seq: number; instrument: 'metre-rule' | 'calipers' | 'protractor' | 'stopwatch'; quantity: string; unit: string;
  trueValue: number; displayedValue: number; effects: string[]; oscillations?: number; angleDeg?: number;
}
export interface PRecord { seq: number; key: string; value: number; corrects?: number }
export type PEvent =
  | { kind: 'refused'; reason: string }
  | { kind: 'measurement'; measurement: PMeasurement }
  | { kind: 'observation'; text: string }
  | { kind: 'notice'; text: string };

export interface PState {
  experimentId: 'PL-01'; engineVersion: string; seed: number; rng: RngState; seq: number; clockS: number;
  /** True string length, pivot to the top of the bob (m). */
  stringM: number;
  /** True amplitude the bob is held at or swinging with at release (degrees); 0 when hanging still. */
  angleDeg: number;
  swinging: boolean; releasedAtS: number | null;
  measurements: PMeasurement[]; records: PRecord[];
  log: { seq: number; action: PAction; ok: boolean }[];
}

export const DATA_KEYS: { key: string; label: string; unit: string; pair: number; kind: 'L' | 't' }[] =
  Array.from({ length: MAX_PAIRS }, (_, i) => [
    { key: `L-${i + 1}`, label: `Length ${i + 1}, pivot to centre of bob`, unit: 'm', pair: i + 1, kind: 'L' as const },
    { key: `t-${i + 1}`, label: `Time for 10 oscillations at length ${i + 1}`, unit: 's', pair: i + 1, kind: 't' as const },
  ]).flat();

/** Period at finite amplitude (s). */
export function period(lengthToCentreM: number, amplitudeDeg: number, g = G_LOCAL): number {
  const th = (amplitudeDeg * Math.PI) / 180, t2 = th * th;
  return 2 * Math.PI * Math.sqrt(lengthToCentreM / g) * (1 + t2 / 16 + (11 * t2 * t2) / 3072 + (173 * t2 * t2 * t2) / 737280);
}

/** True duration of n oscillations starting at time `sinceReleaseS` after release, with damping. */
export function durationOf(n: number, lengthToCentreM: number, amplitudeDeg: number, sinceReleaseS: number): number {
  let t = 0;
  for (let k = 0; k < n; k++) t += period(lengthToCentreM, amplitudeDeg * Math.exp(-(sinceReleaseS + t) / DAMPING_TAU_S));
  return t;
}

export function createPendulumLab(seed: number): PState {
  return { experimentId: 'PL-01', engineVersion: PL_ENGINE_VERSION, seed: seed >>> 0, rng: seedRng(seed), seq: 0, clockS: 0,
    stringM: 0.5, angleDeg: 0, swinging: false, releasedAtS: null, measurements: [], records: [], log: [] };
}

const round = (v: number, step: number) => Math.round(v / step) * step;
const fix = (v: number, dp: number) => Number(v.toFixed(dp));

/** The amplitude now, allowing for damping since release. */
export function currentAmplitude(s: PState): number {
  return s.swinging && s.releasedAtS !== null ? s.angleDeg * Math.exp(-(s.clockS - s.releasedAtS) / DAMPING_TAU_S) : s.angleDeg;
}

export function stepPendulum(prev: PState, action: PAction): { state: PState; events: PEvent[] } {
  const s: PState = structuredClone(prev);
  const events: PEvent[] = [];
  s.seq += 1;
  const refuse = (reason: string) => { events.push({ kind: 'refused', reason }); };
  const measure = (m: Omit<PMeasurement, 'seq'>) => { const mm = { ...m, seq: s.seq }; s.measurements.push(mm); events.push({ kind: 'measurement', measurement: mm }); };
  const L = () => s.stringM + BOB_DIAMETER_M / 2;

  switch (action.type) {
    case 'set-length': {
      if (s.swinging) { refuse('Stop the pendulum before you change the length.'); break; }
      if (!(action.lengthM >= LENGTH_RANGE.min && action.lengthM <= LENGTH_RANGE.max)) { refuse(`Choose a string length between ${LENGTH_RANGE.min} m and ${LENGTH_RANGE.max} m.`); break; }
      // Clamping the string between the split-cork jaws: it settles within about ±2 mm of where you aimed.
      s.stringM = action.lengthM + uniform(s.rng, -0.002, 0.002); s.angleDeg = 0; s.clockS += 20;
      events.push({ kind: 'observation', text: `You clamp the string at about ${action.lengthM.toFixed(2)} m. Measure it with the metre rule to know the actual length.` });
      break;
    }
    case 'measure-length': {
      if (s.swinging) { refuse('Stop the pendulum before you measure the string.'); break; }
      const shown = fix(round(s.stringM + 0.0005 * normal(s.rng), 0.001), 3);
      measure({ instrument: 'metre-rule', quantity: 'string length (pivot to top of bob)', unit: 'm', trueValue: s.stringM, displayedValue: shown, effects: ['Resolution 1 mm', 'Read by eye at the pivot and at the top of the bob'] });
      s.clockS += 15; break;
    }
    case 'measure-diameter': {
      const shown = fix(round(BOB_DIAMETER_M * 1000, 0.1), 1);
      measure({ instrument: 'calipers', quantity: 'bob diameter', unit: 'mm', trueValue: BOB_DIAMETER_M * 1000, displayedValue: shown, effects: ['Resolution 0.1 mm'] });
      s.clockS += 15; break;
    }
    case 'pull': {
      if (s.swinging) { refuse('The pendulum is already swinging. Stop it first.'); break; }
      if (!(action.angleDeg >= ANGLE_RANGE.min && action.angleDeg <= ANGLE_RANGE.max)) { refuse(`Pull the bob aside to between ${ANGLE_RANGE.min}° and ${ANGLE_RANGE.max}°.`); break; }
      s.angleDeg = Math.max(0.5, action.angleDeg + 0.7 * normal(s.rng));
      measure({ instrument: 'protractor', quantity: 'release angle', unit: '°', trueValue: s.angleDeg, displayedValue: Math.round(s.angleDeg), effects: ['Resolution 1°', 'Angle judged by eye against the protractor'] });
      if (action.angleDeg > 15) events.push({ kind: 'notice', text: 'At large angles the period is noticeably longer than the small-angle formula T = 2π√(L/g) predicts.' });
      s.clockS += 5; break;
    }
    case 'release': {
      if (s.swinging) { refuse('The pendulum is already swinging.'); break; }
      if (s.angleDeg <= 0) { refuse('Pull the bob aside first.'); break; }
      s.swinging = true; s.releasedAtS = s.clockS;
      events.push({ kind: 'observation', text: 'The bob swings freely. Let it settle into a steady swing before you start timing.' });
      break;
    }
    case 'time': {
      if (!s.swinging || s.releasedAtS === null) { refuse('Release the pendulum before you time it.'); break; }
      if (!(Number.isInteger(action.oscillations) && action.oscillations >= 1 && action.oscillations <= 50)) { refuse('Time between 1 and 50 complete oscillations.'); break; }
      s.clockS += 3; // wait for the bob to pass the fiducial mark, then start
      const since = s.clockS - s.releasedAtS;
      const amp = s.angleDeg * Math.exp(-since / DAMPING_TAU_S);
      const trueT = durationOf(action.oscillations, L(), s.angleDeg, since);
      const shown = fix(round(trueT + 0.05 * normal(s.rng) - 0.05 * normal(s.rng), 0.01), 2);
      measure({ instrument: 'stopwatch', quantity: `time for ${action.oscillations} oscillations`, unit: 's', trueValue: trueT, displayedValue: shown, oscillations: action.oscillations, angleDeg: amp,
        effects: ['Display 0.01 s', 'Human reaction time at start and stop (about ±0.07 s)'] });
      s.clockS += trueT; break;
    }
    case 'stop': {
      if (!s.swinging) { refuse('The pendulum is not swinging.'); break; }
      s.swinging = false; s.angleDeg = 0; s.releasedAtS = null; s.clockS += 3; break;
    }
    case 'record': {
      const def = DATA_KEYS.find((d) => d.key === action.key);
      if (!def) { refuse('That is not a field in this notebook.'); break; }
      if (!Number.isFinite(action.value)) { refuse('Enter a number.'); break; }
      if (action.corrects !== undefined && !s.records.some((r) => r.seq === action.corrects && r.key === action.key)) { refuse('A correction must refer to an earlier reading in the same field.'); break; }
      s.records.push({ seq: s.seq, key: action.key, value: action.value, ...(action.corrects !== undefined ? { corrects: action.corrects } : {}) });
      break;
    }
  }
  s.log.push({ seq: s.seq, action, ok: !events.some((e) => e.kind === 'refused') });
  return { state: s, events };
}

export function replayPendulum(seed: number, actions: PAction[]): PState {
  let s = createPendulumLab(seed);
  for (const a of actions) s = stepPendulum(s, a).state;
  return s;
}

export function pendulumHash(s: PState): string { const { log: _log, ...rest } = s; return hash64(canonical(rest, 10)); }

/** The latest value recorded for each key. */
export function latestRecords(s: PState): Map<string, { value: number; corrected: boolean }> {
  const m = new Map<string, { value: number; corrected: boolean }>();
  for (const r of s.records) m.set(r.key, { value: r.value, corrected: m.has(r.key) || r.corrects !== undefined });
  return m;
}
