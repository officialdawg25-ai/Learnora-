// Shared pieces of the PhysicsLab engines after the pendulum (PL-02 onwards). Each engine is a pure,
// deterministic, seeded reducer, like ChemLab's: an attempt is its seed and action list, and the state
// is rebuilt by replay. Readings keep the true value, the displayed value and the effects that apply.

import { canonical, hash64, type RngState } from '../../chemlab/engine/core.ts';

export interface LMeasurement {
  seq: number; instrument: string; quantity: string; unit: string;
  trueValue: number; displayedValue: number; effects: string[];
  /** Conditions at the moment of the reading (for the rubric), e.g. whether the hanger had settled. */
  tags?: Record<string, number | string | boolean>;
}
export interface LRecord { seq: number; key: string; value: number; corrects?: number }
export type LEvent =
  | { kind: 'refused'; reason: string }
  | { kind: 'measurement'; measurement: LMeasurement }
  | { kind: 'observation'; text: string }
  | { kind: 'notice'; text: string };
export type RecordAction = { type: 'record'; key: string; value: number; corrects?: number };

export interface LBase<A> {
  experimentId: string; engineVersion: string; seed: number; rng: RngState; seq: number;
  measurements: LMeasurement[]; records: LRecord[];
  log: { seq: number; action: A; ok: boolean }[];
}

export const roundStep = (v: number, step: number) => Math.round(v / step) * step;
export const fix = (v: number, dp: number) => Number(v.toFixed(dp));

/** A learner's notebook entry. Raw records are permanent; a correction must name an earlier record of the same key. */
export function applyRecord(s: LBase<unknown>, a: RecordAction, validKey: (k: string) => boolean, events: LEvent[]) {
  if (!validKey(a.key)) { events.push({ kind: 'refused', reason: 'That is not a field in this notebook.' }); return; }
  if (!Number.isFinite(a.value)) { events.push({ kind: 'refused', reason: 'Enter a number.' }); return; }
  if (a.corrects !== undefined && !s.records.some((r) => r.seq === a.corrects && r.key === a.key)) { events.push({ kind: 'refused', reason: 'A correction must refer to an earlier reading in the same field.' }); return; }
  s.records.push({ seq: s.seq, key: a.key, value: a.value, ...(a.corrects !== undefined ? { corrects: a.corrects } : {}) });
}

/** The latest value recorded for each key, and whether it replaced an earlier one. */
export function latestOf(s: { records: LRecord[] }): Map<string, { value: number; corrected: boolean }> {
  const m = new Map<string, { value: number; corrected: boolean }>();
  for (const r of s.records) m.set(r.key, { value: r.value, corrected: m.has(r.key) || r.corrects !== undefined });
  return m;
}

/** Wraps a step body: clones the state, numbers the step, logs it and reports whether it was refused. */
export function runStep<S extends LBase<A>, A>(prev: S, action: A, body: (s: S, events: LEvent[], measure: (m: Omit<LMeasurement, 'seq'>) => void) => void): { state: S; events: LEvent[] } {
  const s: S = structuredClone(prev); const events: LEvent[] = [];
  s.seq += 1;
  const measure = (m: Omit<LMeasurement, 'seq'>) => { const mm = { ...m, seq: s.seq }; s.measurements.push(mm); events.push({ kind: 'measurement', measurement: mm }); };
  body(s, events, measure);
  s.log.push({ seq: s.seq, action, ok: !events.some((e) => e.kind === 'refused') });
  return { state: s, events };
}

export function stateHash(s: LBase<unknown>): string { const { log: _log, ...rest } = s; return hash64(canonical(rest, 10)); }
