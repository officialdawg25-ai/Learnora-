import { describe, expect, it } from 'vitest';
import { LINEAR_LIST } from '../physicslab/learning/registry';
import { FRAMEWORKS, MAP, frameworkOf, placeOf } from './curriculum';
import { lineFit, rounded } from './uncertainty';
import { sayIn, usable } from './languages';
import { classTest, testQuestions, FORMS } from './school/classTest';

describe('curriculum map', () => {
  it('names only real practicals and real areas, and stays a draft until a reviewer is named', () => { const ids = new Set(LINEAR_LIST.map((e) => e.id as string)); for (const [id, ps] of Object.entries(MAP.places)) { expect(ids.has(id), id).toBe(true); for (const [f, a] of ps) expect(frameworkOf(f).areas, id).toContain(a); } expect(MAP.status === 'reviewed').toBe(!!MAP.reviewedBy && !!MAP.reviewedOn); expect(FRAMEWORKS.length).toBe(3); });
  it('puts a practical only in a phase its level covers', () => { for (const e of LINEAR_LIST) for (const [f] of MAP.places[e.id] ?? []) { const n = (s: string) => s.match(/\d+/g)!.map(Number), [a, b] = n(e.level ?? 'Grades 10–12'), [c, d] = n(frameworkOf(f).grades); expect(a <= d && b >= c, `${e.id} ${f}`).toBe(true); } expect(placeOf('PL-10')).toBe('Physical Sciences, Grades 10–12: Waves, Sound and Light'); expect(placeOf('PL-20')).toBeNull(); });
});
describe('uncertainty of a gradient', () => {
  it('matches a worked regression', () => { // x 1..5, y 2.1 3.9 6.2 7.8 10.1: slope 1.99, residual sum of squares 0.107
    const f = lineFit([2.1, 3.9, 6.2, 7.8, 10.1].map((y, i) => ({ x: i + 1, y })), false)!; expect(f.slope).toBeCloseTo(1.99, 10); expect(f.intercept).toBeCloseTo(0.05, 10); expect(f.seSlope).toBeCloseTo(Math.sqrt(0.107 / 3 / 10), 10); expect(f.seIntercept).toBeCloseTo(Math.sqrt((0.107 / 3) * (1 / 5 + 9 / 10)), 10); expect(f.t95).toBe(3.182); });
  it('covers the true gradient about 95 times in 100', () => { let h = 5; const u = () => (h = (h * 48271) % 2147483647) / 2147483647, g = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); let hit = 0; for (let k = 0; k < 2000; k++) { const f = lineFit([1, 2, 3, 4, 5, 6].map((x) => ({ x, y: 3 * x + 0.2 * g() })), k % 2 === 0)!; if (Math.abs(f.slope - 3) <= f.t95 * f.seSlope) hit++; } expect(hit / 2000).toBeGreaterThan(0.935); expect(hit / 2000).toBeLessThan(0.965); });
  it('writes a value to match its uncertainty', () => { expect(rounded(9.8137, 0.0432)).toEqual({ value: '9.81', plus: '0.04' }); expect(rounded(9.8137, 0.0132)).toEqual({ value: '9.814', plus: '0.013' }); expect(rounded(9.8137, 0.0196)).toEqual({ value: '9.81', plus: '0.02' }); expect(rounded(12345, 96)).toEqual({ value: '12350', plus: '100' }); expect(rounded(1234, 260)).toEqual({ value: '1200', plus: '300' }); expect(rounded(5, 0).plus).toBe('0'); expect(lineFit([{ x: 1, y: 1 }, { x: 2, y: 2 }], false)).toBeNull(); });
});
describe('languages', () => { it('uses only packs with a named reviewer and a date, and falls back to English', () => { const p = { code: 'af', name: 'Afrikaans', reviewedBy: '', reviewedOn: '', text: { Hello: 'x' } }; expect(usable([p])).toHaveLength(0); const ok = { ...p, reviewedBy: 'Test reviewer', reviewedOn: '2027-01-05' }; expect(usable([ok])).toHaveLength(1); expect(sayIn('af', [ok])('Hello')).toBe('x'); expect(sayIn('af', [ok])('Other')).toBe('Other'); expect(sayIn('en', [ok])('Hello')).toBe('Hello'); }); });
describe('class tests', () => {
  it('has the same questions and choices on every form, in another order, with the right answers', () => { for (const e of LINEAR_LIST) { const by = FORMS.map((f) => new Map(testQuestions([e.id, 'PL-10'], f.id).map((q) => [q.id, q]))); expect(by[0].size).toBeGreaterThan(3); for (const [id, q] of by[0]) for (const m of by.slice(1)) { const o = m.get(id)!; expect([...o.options].sort(), id).toEqual([...q.options].sort()); expect(o.options[o.answer]).toBe(q.options[q.answer]); } const t = classTest([e.id], 'B')!; expect(JSON.stringify(t)).not.toMatch(/undefined|NaN/); } const order = (f: 'A' | 'B') => testQuestions(['PL-10', 'PL-03'], f).map((q) => q.id).join(); expect(order('A')).not.toBe(order('B')); });
  it('keeps the answers off the question paper', () => { const t = classTest(['PL-10'], 'A')!; expect(JSON.stringify(t.paper)).not.toMatch(/Answer:/); expect(t.answers.sections[0].table!.rows.length).toBe(5); });
});
