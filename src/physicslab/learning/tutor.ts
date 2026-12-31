// Learnora Science Intelligence, the part that works on this device with no connection. It looks at what the
// learner has really done (the replayed engine state) and says what to think about next. It never works out a
// reading and never invents one: every number it mentions is in the learner's notebook or on an instrument.
import type { LMeasurement } from '../engine/common';
import { latestOf } from '../engine/common';
import type { AnyLinearExperiment } from './experiment';
import type { FullDef } from './definitions';
import { IDEAS } from './ideas';
import { patternOf, type Relationship } from './investigate';

export type Depth = 'simple' | 'standard' | 'advanced';
export interface TutorCard { kind: 'think' | 'check' | 'idea' | 'explain'; title: string; text: string[] }
export interface TutorInput { exp: Pick<AnyLinearExperiment, 'graph' | 'rubric' | 'steps' | 'columns' | 'result' | 'check' | 'rows'>; id: string; def: FullDef; state: unknown; value: number | null; hintsUsed: number; /** In a challenge or a test the tutor asks, and never says what is wrong. */ quiet?: boolean; tries?: number }

const PATTERN: Record<Relationship, string> = { origin: 'your points lie close to a straight line through the origin, so the two quantities are proportional', line: 'your points lie close to a straight line that does not pass through the origin', curve: 'your points follow a curve, not a straight line', inverse: 'the product of the two stays nearly the same: when one doubles, the other halves', level: 'your points rise and then stay level', none: 'your points show no clear pattern yet' };
export const seriesPoints = (exp: TutorInput['exp'], state: unknown) => exp.graph(state as never).series.map((s) => s.points.map((p) => ({ x: p.x, y: p.y })));

export function coach(t: TutorInput): TutorCard[] {
  const s = t.state as { measurements: LMeasurement[]; records: { key: string }[] }, out: TutorCard[] = [], g = t.exp.graph(t.state as never), pts = seriesPoints(t.exp, t.state), n = pts.reduce((a, p) => a + p.length, 0), rec = latestOf(t.state as never), full = Array.from({ length: t.exp.rows }, (_, i) => i + 1).filter((r) => t.exp.columns.every((c) => rec.has(`${c.key}-${r}`))).length;
  const change = t.def.independent.charAt(0).toLowerCase() + t.def.independent.slice(1), measure = t.def.dependent.charAt(0).toLowerCase() + t.def.dependent.slice(1);
  if (!s.measurements.length) out.push({ kind: 'think', title: 'Before you start', text: [`What will you change, and what will you measure?`, 'What do you expect to happen? Say it before you look.'] });
  else if (!s.records.length) out.push({ kind: 'think', title: 'You have a reading', text: ['An instrument has shown you something, but your notebook is still empty. What should you write down, and with which unit?'] });
  else if (n < 3) out.push({ kind: 'think', title: 'One point is not a pattern', text: [`You have ${full} complete row${full === 1 ? '' : 's'}. How many different settings would convince you that there is a pattern?`, 'How far apart should they be?'] });
  else { const p = pts.map(patternOf), one = p.find((q): q is Relationship => !!q); out.push({ kind: 'think', title: 'Look at your graph', text: [one && !t.quiet ? `So far ${PATTERN[one]}.` : `You have ${n} points on the graph. What shape do they make?`, `What does that tell you about ${measure} when ${change} changes?`, ...(g.fit && !t.quiet ? ['What does the gradient of the line stand for? Look at its unit: the unit on the y axis divided by the unit on the x axis.'] : [])] }); }
  const odd = oddOne(pts.flat()); if (odd && !t.quiet) out.push({ kind: 'check', title: 'One reading stands out', text: [`The point at ${g.x.label} ${fmt(odd.x)} ${g.x.unit} lies away from the others. Was something different that time? You can measure it again and record a correction.`] });
  if (!t.quiet && s.records.length) {
    const weak = t.exp.rubric(t.state as never, t.value).filter((r) => r.awarded < r.marks && full >= 2).slice(0, 2); if (weak.length) out.push({ kind: 'check', title: 'Check your technique', text: weak.map((r) => `${r.description}. ${r.evidence}`) });
    if (t.value !== null) { const c = t.exp.check(t.state as never, t.value); if (c.ok === false) out.push({ kind: 'check', title: 'Your calculated answer', text: ['It does not agree with your own readings. Check the units first, then which quantity is on top in the fraction.'] }); if (c.ok) out.push({ kind: 'think', title: 'Your answer agrees with your data', text: ['How sure are you of it? Which instrument limits you most?'] }); }
    if (t.hintsUsed >= 6) out.push({ kind: 'think', title: 'Try the next step alone', text: ['You have used several hints. Say the next step to yourself first, then open the hint only to check.'] });
    if ((t.tries ?? 0) > 1) out.push({ kind: 'think', title: 'You have done this before', text: ['Before you start: what went wrong or took long last time? Change one thing about how you work.'] });
  }
  return out;
}
const fmt = (v: number) => String(Number(v.toPrecision(3)));
/** A point far from the line through all the others, if the others make a good line. */
export function oddOne(p: { x: number; y: number }[]): { x: number; y: number } | null {
  if (p.length < 5) return null; let worst: { x: number; y: number } | null = null, best = 0;
  p.forEach((q, i) => { const o = p.filter((_, j) => j !== i), n = o.length, mx = o.reduce((a, b) => a + b.x, 0) / n, my = o.reduce((a, b) => a + b.y, 0) / n, sxx = o.reduce((a, b) => a + (b.x - mx) ** 2, 0), syy = o.reduce((a, b) => a + (b.y - my) ** 2, 0), sxy = o.reduce((a, b) => a + (b.x - mx) * (b.y - my), 0); if (sxx < 1e-12 || syy < 1e-12 || sxy ** 2 / (sxx * syy) < 0.98) return; const m = sxy / sxx, sd = Math.sqrt(Math.max(1e-18, (syy - (sxy * sxy) / sxx) / Math.max(1, n - 2))), off = Math.abs(q.y - (my + m * (q.x - mx))), k = off / Math.max(sd, 0.01 * (Math.max(...o.map((b) => Math.abs(b.y))) || 1)); if (k > 6 && k > best) { best = k; worst = q; } });
  return worst;
}
/** The same science at three depths. Everything here is written in the practical's definition. */
export function explain(id: string, d: FullDef, depth: Depth): TutorCard[] {
  const out: TutorCard[] = [{ kind: 'explain', title: 'The idea', text: [d.principle] }];
  if (depth === 'simple') { out.push({ kind: 'explain', title: 'What to do with it', text: [`Change this: ${d.independent}.`, `Watch this: ${d.dependent}.`, `Leave these alone: ${d.controlled.join('; ')}.`] }); return out; }
  out.push({ kind: 'explain', title: 'As an equation', text: d.equations }, { kind: 'explain', title: 'What the graph should show', text: [d.expected] });
  if (depth === 'advanced') out.push({ kind: 'explain', title: 'Where it holds', text: [`Range: ${d.valid}.`, ...d.assumptions] }, { kind: 'explain', title: 'How good the readings are', text: [`${d.tolerance}.`, ...d.errors.map((e) => `Watch for: ${e}.`)] });
  void id; return out;
}
export const ideasFor = (id: string): TutorCard[] => (IDEAS[id] ?? []).map(([w, r]) => ({ kind: 'idea', title: `Some people think: “${w}”`, text: [r] }));
/** What is sent to the online tutor: the experiment and the learner's own numbers. No name, school or class. */
export function scienceSheet(a: { id: string; title: string; aim: string; level: string; def: FullDef; exp: Pick<AnyLinearExperiment, 'columns' | 'rows' | 'describe' | 'check' | 'rubric' | 'result'>; state: unknown; value: number | null; submitted: boolean; limit?: number }): string {
  const s = a.state as { measurements: LMeasurement[] }, rec = latestOf(a.state as never), L: string[] = [`Experiment: ${a.title} (${a.id}, written for ${a.level}).`, `Aim: ${a.aim}`, `Principle: ${a.def.principle}`, `Equations: ${a.def.equations.join('; ')}.`, `Changed: ${a.def.independent}. Measured: ${a.def.dependent}. Kept the same: ${a.def.controlled.join('; ')}.`, `Model limits: ${a.def.assumptions.join('; ')}.`];
  const rows = Array.from({ length: a.exp.rows }, (_, i) => i + 1).filter((r) => a.exp.columns.some((c) => rec.has(`${c.key}-${r}`))); L.push(rows.length ? 'Values the learner recorded:' : 'The learner has not recorded any values yet.'); for (const r of rows) L.push(`- row ${r}: ${a.exp.columns.filter((c) => rec.has(`${c.key}-${r}`)).map((c) => `${c.fieldLabel(r)} ${rec.get(`${c.key}-${r}`)!.value} ${c.unit}`).join(', ')}`);
  const last = s.measurements.slice(-8); if (last.length) { L.push('Latest instrument readings from the engine:'); for (const m of last) L.push(`- ${a.exp.describe(m)}`); }
  const c = a.exp.check(a.state as never, a.value); if (a.value !== null) L.push(`Learner's result: ${a.exp.result.label} = ${a.value} ${a.exp.result.unit}; ${c.ok ? 'agrees' : 'does not agree'} with their own data.`); if (a.submitted) for (const r of a.exp.rubric(a.state as never, a.value)) L.push(`Technique: ${r.description}: ${r.awarded}/${r.marks}. ${r.evidence}`);
  const text = L.join('\n'), max = a.limit ?? 4800; return text.length > max ? `${text.slice(0, max - 20)}\n[fact sheet cut]` : text;
}
