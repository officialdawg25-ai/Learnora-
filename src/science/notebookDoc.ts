// The full laboratory notebook of one attempt, as a document: experiment, objective, hypothesis, apparatus, method,
// variables, observations, measurements, graph, calculations, conclusion and evaluation. It is put together from
// the replayed attempt, so it holds only what the learner did and wrote. The screen, the PDF and a teacher's view
// all use it.
import { EXPERIMENTS } from '../chemlab/content/catalogue';
import { PACK } from '../chemlab/content/pack';
import { CALC_FIELDS, PROCEDURES, autoRubric, checkCalculations } from '../chemlab/learning/guide';
import { graphFor, type GraphSpec } from '../chemlab/learning/graphs';
import type { SavedAttempt } from '../chemlab/learning/store';
import { latestOf } from '../physicslab/engine/common';
import { replayPendulum, type PAction } from '../physicslab/engine/pendulum';
import { PL01, PL01_STEPS, checkG, pairs, pendulumGraph, pendulumRubric } from '../physicslab/learning/analysis';
import { definitionOf, type FullDef } from '../physicslab/learning/definitions';
import { replayWith } from '../physicslab/learning/experiment';
import { RELATIONSHIPS } from '../physicslab/learning/investigate';
import { LINEAR } from '../physicslab/learning/registry';
import type { PAttempt } from '../physicslab/learning/store';
import { chemState } from './chemReports';

export interface DocTable { head: string[]; rows: string[][] }
export interface DocSection { h: string; text?: string[]; list?: string[]; table?: DocTable; graph?: GraphSpec }
export interface NotebookDoc { id: string; title: string; meta: string[]; sections: DocSection[]; note: string }
const NONE = 'Not written yet.', when = (iso?: string) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '–'), said = (s?: string) => (s?.trim() ? s.trim() : NONE);
const NOTE = 'Made with Learnora. Readings come from a simulated experiment with realistic scatter. They are not from a real bench.';
const vars = (d: FullDef | null): DocSection[] => (d ? [{ h: 'Variables', table: { head: ['Variable', 'In this practical'], rows: [['Independent (changed)', d.independent], ['Dependent (measured)', d.dependent], ['Controlled (kept the same)', d.controlled.join('; ')]] } }] : []);
const technique = (r: { description: string; marks: number; awarded: number | null; evidence: string }[]): DocSection => ({ h: 'Technique', table: { head: ['Check', 'Marks', 'What was seen'], rows: r.map((q) => [q.description, q.awarded === null ? `– / ${q.marks}` : `${q.awarded} / ${q.marks}`, q.evidence]) } });

export function physicsDoc(a: PAttempt<unknown>): NotebookDoc | null {
  const plan = a.plan, def = definitionOf(LINEAR[a.experimentId] ?? { id: a.experimentId }), kind = a.mode === 'challenge' ? 'Challenge' : a.mode === 'investigate' ? 'Independent investigation' : 'Guided practical', meta = [`${kind} · ${a.experimentId}`, `Started ${when(a.startedAt)}`, a.submittedAt ? `Finished ${when(a.submittedAt)}` : 'Not finished'];
  const front = (aim: string, objectives: readonly string[], steps: readonly { title: string }[]): DocSection[] => [
    { h: 'Objective', text: [aim], list: [...objectives] }, ...(plan ? [{ h: 'Question', text: [said(plan.question)] }] : []), { h: 'Hypothesis', text: [plan ? said(plan.hypothesis) : 'A guided practical: no hypothesis was asked for.'] },
    { h: 'Apparatus', text: [plan ? `Chosen by the learner: ${plan.equipment.join(', ')}.` : `${def?.instruments.join(', ') ?? ''}.`] }, { h: 'Method', ...(plan ? { text: [said(plan.method)] } : { list: steps.map((s) => s.title) }) },
    ...(plan ? [{ h: 'Variables', table: { head: ['Variable', 'Chosen by the learner'], rows: [['Independent (changed)', plan.independent], ['Dependent (measured)', plan.dependent], ['Controlled (kept the same)', plan.controlled.join('; ')]] } }] : vars(def))];
  const back = (working: string, label: string, unit: string, ok: boolean | null): DocSection[] => [{ h: 'Calculations', text: [a.g === null ? NONE : `${label} = ${a.g}${unit ? ` ${unit}` : ''} (${ok ? 'agrees with these readings' : ok === false ? 'does not agree with these readings' : 'not checked'})`, ...(a.g !== null || a.submittedAt ? [working] : [])] }, { h: 'Conclusion', text: [said(a.conclusion)] },
    { h: 'Evaluation', ...(plan ? { list: [`Relationship: ${RELATIONSHIPS.find((r) => r.id === plan.relationship)?.text ?? NONE}`, `Sources of error: ${said(plan.errors)}`, `Evaluation: ${said(plan.evaluation)}`] } : { text: ['Sources of error known for this practical:'], list: def?.errors ?? [] }) }];
  if (a.experimentId === 'PL-01') {
    const s = replayPendulum(a.seed, a.actions as PAction[]), c = checkG(s, a.g), num = (v: number | null, d: number) => (v === null ? '–' : v.toFixed(d));
    return { id: a.experimentId, title: PL01.title, meta, note: NOTE, sections: [...front(PL01.aim, PL01.objectives, PL01_STEPS), { h: 'Observations', list: s.measurements.slice(-14).map((m) => `${m.instrument}: ${m.displayedValue}`) }, { h: 'Measurements', table: { head: ['#', 'L (m)', '10 swings (s)', 'T (s)', 'T² (s²)'], rows: pairs(s).filter((p) => p.L !== null || p.t !== null).map((p) => [String(p.pair), num(p.L, 3), num(p.t, 2), num(p.T, 3), num(p.T2, 3)]) } }, { h: 'Graph', graph: pendulumGraph(s) }, ...back(c.working, 'g', 'm/s²', c.ok), ...(a.submittedAt ? [technique(pendulumRubric(s, a.g))] : [])] };
  }
  const exp = LINEAR[a.experimentId]; if (!exp) return null; const s = replayWith(exp, a.seed, a.actions), rec = latestOf(s), c = exp.check(s, a.g), rows = Array.from({ length: exp.rows }, (_, i) => i + 1).filter((r) => exp.columns.some((q) => rec.has(`${q.key}-${r}`)));
  return { id: a.experimentId, title: exp.title, meta, note: NOTE, sections: [...front(exp.aim, exp.objectives, exp.steps), { h: 'Observations', list: (s.measurements as never[]).slice(-14).map((m) => exp.describe(m)) },
    { h: 'Measurements', table: { head: ['#', ...exp.columns.map((q) => q.head), ...exp.calcs.map((q) => q.head)], rows: rows.map((r) => [exp.rowLabel?.(r) ?? String(r), ...exp.columns.map((q) => { const v = rec.get(`${q.key}-${r}`); return v ? `${v.value}${v.corrected ? '*' : ''}` : '–'; }), ...exp.calcs.map((q) => String(q.value(s, r)))]) }, ...(rows.some((r) => exp.columns.some((q) => rec.get(`${q.key}-${r}`)?.corrected)) ? { text: ['* corrected by the learner; the first value is kept in the notebook'] } : {}) },
    { h: 'Graph', graph: exp.graph(s) }, ...back(c.working, exp.result.label, exp.result.unit, c.ok), ...(a.submittedAt ? [technique(exp.rubric(s, a.g))] : [])] };
}
export function chemDoc(a: SavedAttempt): NotebookDoc | null {
  const s = chemState(a), e = EXPERIMENTS[a.experimentId]; if (!s || !e) return null; const def = definitionOf({ id: a.experimentId }), checks = checkCalculations(a.experimentId, s, a.calcs), g = graphFor(a.experimentId, s), last = new Map(s.records.map((r) => [r.key, r.value]));
  return { id: a.experimentId, title: e.title, note: NOTE, meta: [`${a.assignmentId ? 'Set by a teacher' : 'Guided practical'} · ${a.experimentId}`, `Started ${when(a.startedAt)}`, a.submittedAt ? `Handed in ${when(a.submittedAt)}` : 'Not handed in'], sections: [
    { h: 'Objective', text: [e.aim], list: e.objectives }, { h: 'Hypothesis', text: ['A guided practical: no hypothesis was asked for.'] }, { h: 'Apparatus', text: [`${def?.instruments.join(', ') ?? 'See the bench'}.`] }, { h: 'Method', list: (PROCEDURES[a.experimentId] ?? []).map((q) => q.title) }, ...vars(def),
    { h: 'Observations', list: s.observations.slice(-16).map((o) => `${o.author === 'learner' ? 'Learner: ' : ''}${o.text}`) },
    { h: 'Measurements', table: { head: ['Quantity', 'Recorded'], rows: e.dataKeys.filter((d) => last.has(d.key)).map((d) => [d.label, `${last.get(d.key)} ${d.unit}`]) } }, ...(g ? [{ h: 'Graph', graph: g }] : []),
    { h: 'Calculations', list: (CALC_FIELDS[a.experimentId] ?? []).map((f) => { const c = checks.find((q) => q.field === f.key); return `${f.label}: ${c?.learner ?? 'not answered'}${c?.learner != null ? ` ${f.unit}` : ''}${a.submittedAt && c ? ` (${c.ok === null ? 'not checked' : c.ok ? 'agrees with these readings' : 'does not agree with these readings'}). ${c.working}` : ''}`; }) },
    { h: 'Conclusion', text: [said(a.conclusion)] }, { h: 'Evaluation', text: ['Sources of error known for this practical:'], list: def?.errors ?? [] }, ...(a.submittedAt && e.rubric.length ? [technique(autoRubric(PACK, s, e.rubric, checks))] : [])] };
}
