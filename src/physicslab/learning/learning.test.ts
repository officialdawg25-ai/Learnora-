import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../../chemlab/content/catalogue';
import { PACK } from '../../chemlab/content/pack';
import { createLab } from '../../chemlab/engine/lab';
import { chemCoach } from '../../chemlab/learning/coach';
import { physicsDoc } from '../../science/notebookDoc';
import { pdfOf } from '../../science/reportPdf';
import { projectDoc, newProject, TOPICS } from '../../science/projects';
import { spoken } from '../../science/speech';
import { leadsOf, nextLead, type Socket } from '../engine/circuit';
import { definitionOf } from './definitions';
import { replayWith } from './experiment';
import { IDEAS } from './ideas';
import { emptyPlan, equipmentChoices, patternOf, planGaps, reviewPlan, variableChoices } from './investigate';
import { LINEAR, LINEAR_LIST } from './registry';
import { questionsFor } from './revision';
import { coach, explain, ideasFor, oddOne, scienceSheet } from './tutor';
import type { PAttempt } from './store';

const CHEM = Object.keys(EXPERIMENTS).filter((id) => id !== 'EXPLORE'), ALL = [...LINEAR_LIST.map((e) => e.id as string), ...CHEM];
const def = (id: string) => definitionOf(LINEAR[id] ?? { id })!;
describe('every practical has its learning layer', () => {
  it('has a definition, wrong ideas and an explanation at each depth', () => { for (const id of ALL) { expect(def(id), id).toBeTruthy(); expect(IDEAS[id]?.length, id).toBeGreaterThanOrEqual(2); expect(ideasFor(id).length).toBe(IDEAS[id].length); for (const d of ['simple', 'standard', 'advanced'] as const) for (const c of explain(id, def(id), d)) { expect(c.text.length, id).toBeGreaterThan(0); expect(c.text.join(''), id).not.toMatch(/undefined|\.\.$/); } } });
  it('has no wrong ideas for a practical that does not exist', () => { expect(Object.keys(IDEAS).filter((id) => !ALL.includes(id))).toEqual([]); });
  it('asks revision questions with one right answer among different options, the same for the same seed', () => { for (const id of ALL) for (const seed of [1, 2, 9]) { const qs = questionsFor(id, def(id), seed); expect(qs.length, id).toBeGreaterThanOrEqual(5); expect(qs).toEqual(questionsFor(id, def(id), seed)); for (const q of qs) { expect(new Set(q.options).size, q.id).toBe(q.options.length); expect(q.options.length, q.id).toBeGreaterThanOrEqual(2); expect(q.answer, q.id).toBeGreaterThanOrEqual(0); } } expect(new Set([1, 2, 3, 4, 5, 6].map((s) => questionsFor('PL-01', def('PL-01'), s)[0].id)).size).toBeGreaterThan(1); });
  it('never gives the plan away by its order, and accepts the right plan', () => { for (const id of LINEAR_LIST.map((e) => e.id)) { const d = def(id), v = variableChoices(d), p = { ...emptyPlan(), question: 'How does it change here?', hypothesis: 'It will grow with it.', independent: d.independent, dependent: d.dependent, controlled: d.controlled, equipment: d.instruments, method: 'Take six readings over the range and repeat each one again.' }; expect(v).toContain(d.independent); expect(equipmentChoices(d).length, id).toBeGreaterThan(d.instruments.length); expect(planGaps(p)).toEqual([]); expect(reviewPlan(d, p).every((n) => n.ok), id).toBe(true); expect(reviewPlan(d, { ...p, independent: d.dependent, dependent: d.independent, method: 'x' }).filter((n) => !n.ok).length).toBeGreaterThanOrEqual(3); } expect(new Set(LINEAR_LIST.map((e) => variableChoices(def(e.id)).indexOf(def(e.id).independent))).size).toBeGreaterThan(1); });
});
describe('patterns come from the points', () => {
  const at = (f: (x: number) => number, x = [1, 2, 3, 4, 5, 6]) => x.map((v) => ({ x: v, y: f(v) }));
  it('tells the shapes apart', () => { expect(patternOf(at((x) => 3 * x))).toBe('origin'); expect(patternOf(at((x) => 3 * x + 8))).toBe('line'); expect(patternOf(at((x) => 12 / x))).toBe('inverse'); expect(patternOf(at((x) => x * x))).toBe('curve'); expect(patternOf(at((x) => Math.min(10, 4 * x), [1, 2, 3, 4, 5, 6, 7]))).toBe('level'); expect(patternOf(at((x) => x, [1, 2, 3]))).toBeNull(); expect(patternOf([])).toBeNull(); });
  it('points out only a reading that really stands apart', () => { const p = at((x) => 2 * x + (x % 2 ? 0.03 : -0.03)); expect(oddOne(p)).toBeNull(); p[3].y = 14; expect(oddOne(p)?.x).toBe(4); });
});
describe('the tutor', () => {
  it('starts with questions, invents no reading, and stays quiet about mistakes in an investigation', () => { for (const e of LINEAR_LIST) { const s = replayWith(e, 7, e.opening ?? []), t = { exp: e, id: e.id, def: def(e.id), state: s, value: null, hintsUsed: 0 }; const c = coach(t); expect(c[0].kind, e.id).toBe('think'); expect(c.flatMap((q) => q.text).join(' '), e.id).not.toMatch(/\d+\.\d/); expect(coach({ ...t, quiet: true }).every((q) => q.kind === 'think')).toBe(true); const sheet = scienceSheet({ id: e.id, title: e.title, aim: e.aim, level: 'x', def: def(e.id), exp: e, state: s, value: null, submitted: false }); expect(sheet).toMatch(/not recorded any values yet/); expect(sheet.length).toBeLessThanOrEqual(4800); } });
  it('works for ChemLab practicals too', () => { for (const id of CHEM) { const c = chemCoach(id, createLab(PACK, id, 5)); expect(c[0].title).toBe('Before you start'); } });
  it('leads a circuit step by step to a correct one, and takes out a wrong lead first', () => {
    for (const id of ['PL-03', 'PL-11']) { const e = LINEAR[id], s = replayWith(e, 3, e.opening ?? []), target = e.wiring!.target!(s)!; expect(target.length).toBeGreaterThan(3); const pairs: [Socket, Socket][] = []; for (let i = 0; i < 20; i++) { const n = nextLead(target, leadsOf(pairs)); if (!n) break; expect(n.do).toBe('plug'); pairs.push([n.a, n.b]); } expect(nextLead(target, leadsOf(pairs))).toBeNull(); let t = s; for (const [a, b] of pairs) t = e.step(t, { type: 'plug', a, b }).state; expect(e.wiring!.faults(t), id).toEqual([]); const wrong = nextLead(target, leadsOf([['supply.+', 'supply.-']])); expect(wrong).toEqual({ do: 'unplug', a: 'supply.+', b: 'supply.-' }); }
  });
  it('reads symbols as words', () => { expect(spoken('v = 3 m/s, T² = 4π²')).toBe('v equals 3 metres per second, T squared equals 4 pi squared'); });
});
describe('the notebook document', () => {
  const attempt = (id: string): PAttempt<unknown> => ({ experimentId: id as PAttempt['experimentId'], seed: 5, actions: [...(LINEAR[id].opening ?? [])], engineVersion: LINEAR[id].engineVersion, g: null, conclusion: '', hints: {}, startedAt: '2026-01-01T08:00:00Z', savedAt: '2026-01-01T08:00:00Z' });
  it('has all twelve parts for every practical, and says what was not written', () => { for (const e of LINEAR_LIST) { const d = physicsDoc(attempt(e.id))!, h = d.sections.map((s) => s.h); for (const part of ['Objective', 'Hypothesis', 'Apparatus', 'Method', 'Variables', 'Observations', 'Measurements', 'Graph', 'Calculations', 'Conclusion', 'Evaluation']) expect(h, `${e.id} ${part}`).toContain(part); expect(d.sections.find((s) => s.h === 'Conclusion')!.text).toEqual(['Not written yet.']); expect(JSON.stringify(d)).not.toMatch(/undefined|NaN/); } });
  it('puts pages into a well-formed PDF', () => { const b = pdfOf([{ jpeg: new Uint8Array([255, 216, 255, 217]), w: 100, h: 140, words: [{ x: 5, y: 10, size: 10, text: 'T² (s²) − \\ok)' }] }], 'A (test)'), t = Array.from(b, (c) => String.fromCharCode(c)).join(''); expect(t.startsWith('%PDF-1.4')).toBe(true); expect(t).toContain('T\xb2 (s\xb2) - \\\\ok\\)'.replace('(s\xb2)', '\\(s\xb2\\)')); const start = Number(t.match(/startxref\n(\d+)/)![1]); expect(t.slice(start, start + 4)).toBe('xref'); for (const m of t.slice(start).matchAll(/^(\d{10}) 00000 n/gm)) expect(t.slice(Number(m[1]))).toMatch(/^\d+ 0 obj/); });
  it('builds a project only from what was written', () => { for (const t of TOPICS) { expect(t.practicals.every((id) => ALL.includes(id)), t.id).toBe(true); const d = projectDoc(newProject(t.id), [physicsDoc(attempt('PL-05'))!]); expect(d.sections.length).toBe(7); expect(d.sections[0].text).toEqual(['Not written yet.']); } });
});
