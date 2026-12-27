// Small shared helpers for the PhysicsLab experiment definitions: the learner's notebook as rows of
// latest values, and whether a recorded value matches an instrument reading taken under a condition.

import { latestOf, type LBase, type LMeasurement } from '../engine/common';

export interface TableRow { row: number; v: Record<string, number | null>; complete: boolean; corrected: boolean }

export function tableRows(s: { records: LBase<unknown>['records'] }, rows: number, keys: string[]): TableRow[] {
  const rec = latestOf(s);
  return Array.from({ length: rows }, (_, i) => {
    const v: Record<string, number | null> = {}; let corrected = false;
    for (const k of keys) { const r = rec.get(`${k}-${i + 1}`); v[k] = r?.value ?? null; corrected ||= !!r?.corrected; }
    return { row: i + 1, v, complete: keys.every((k) => v[k] !== null), corrected };
  });
}

/** True if some reading of this quantity, satisfying `ok`, displayed exactly this value. */
export function matchesReading(s: { measurements: LMeasurement[] }, quantity: string, value: number | null, ok: (m: LMeasurement) => boolean = () => true) {
  return value !== null && s.measurements.some((m) => m.quantity === quantity && m.displayedValue === value && ok(m));
}

export const fmt = (v: number | null | undefined, dp: number) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toFixed(dp));
export const firstEmptyRow = (rows: TableRow[]) => rows.find((r) => Object.values(r.v).every((x) => x === null));
/** The learner's value is within 1 % of what their own data gives. */
export const within1 = (value: number | null, expected: number) => (value === null ? null : Math.abs(value - expected) <= Math.abs(expected) * 0.01);
