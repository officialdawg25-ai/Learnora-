// Shared pieces for defining a practical: notebook columns, the graph with its calculated line, and the
// check of the learner's value against what their own data gives.

import type { GraphPoint, GraphSpec } from '../../chemlab/learning/graphs';
import { num, type Frame, type Trace } from '../engine/motion';
import { fitLine, type PCheck } from './analysis';
import type { LColumn } from './experiment';
import { within1 } from './table';

export const NOT_MAPPED = 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.';
export const rec = <A>(key: string, value: number, corrects?: number) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }) as unknown as A;
export const col = (key: string, head: string, unit: string, name: string): LColumn => ({ key, head: unit ? `${head} (${unit})` : head, unit: unit || 'number', fieldLabel: (i) => `${name} ${i}` });
export const point = (r: { row: number; corrected: boolean }, x: number, y: number, dp = 5): GraphPoint => ({ x: Number(x.toFixed(dp)), y: Number(y.toFixed(dp)), key: `row-${r.row}`, corrected: r.corrected });

export interface Fit { slope: number; intercept: number }
export function graphOf(o: { title: string; x: [string, string]; y: [string, string]; series: { name: string; points: GraphPoint[] }[]; note: string; fit: Fit | null; fitLabel: (f: Fit) => string }): GraphSpec {
  return { title: o.title, x: { label: o.x[0], unit: o.x[1] }, y: { label: o.y[0], unit: o.y[1] }, series: o.series, scatter: true, note: o.note, ...(o.fit ? { fit: { ...o.fit, label: o.fitLabel(o.fit) } } : {}) };
}
export const throughOrigin = (p: { x: number; y: number }[]): Fit | null => { const sxx = p.reduce((a, q) => a + q.x * q.x, 0); return p.length < 2 || sxx === 0 ? null : { slope: p.reduce((a, q) => a + q.x * q.y, 0) / sxx, intercept: 0 }; };
export const straight = (p: { x: number; y: number }[]): Fit | null => (p.length < 2 ? null : fitLine(p));
export function checkValue(field: string, v: number | null, expected: number | null, need: string, working: (k: number) => string): PCheck {
  return expected === null || !Number.isFinite(expected) ? { field, expected: null, learner: v, ok: null, working: need } : { field, expected, learner: v, ok: within1(v, expected), working: working(expected) };
}
/** Four hints: a question, a pointer, the idea, and exactly what to do. */
export const hints = (a: string, b: string, c: string, d: string): [string, string, string, string] => [a, b, c, d];
export const facts = (...f: [string, number, string, number?][]): Frame['facts'] => f.map(([k, v, u, dp]) => [k, `${num(v, dp ?? 2)}${u ? ` ${u}` : ''}`]);
export const trace = (label: string, unit: string, at: Trace['at']): Trace => ({ label, unit, at });
