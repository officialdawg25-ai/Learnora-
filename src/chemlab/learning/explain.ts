// AI explanations of ChemLab results, grounded in engine output.
//
// The AI never computes or invents results. The browser builds a fact sheet
// from the replayed engine state (the learner's recorded values, the engine's
// own observations, the calculation checks and the model's ideal values) and
// sends it with the learner's question. The server's 'chemlab' mode tells the
// model to explain only from that sheet. Nothing identifying is included: no
// name, email, class or school, only the experiment and its numbers.

import { supabase } from '../../lib/supabase';
import { EXPERIMENTS, HAZARDS } from '../content/catalogue';
import { PACK } from '../content/pack';
import { idealResults } from '../engine/lab';
import type { LabState } from '../engine/types';
import type { CalcCheck } from './guide';

export const FACT_SHEET_LIMIT = 4800;
export const QUESTION_LIMIT = 600;

export function factSheet(s: LabState, checks: CalcCheck[], submitted: boolean): string {
  const exp = EXPERIMENTS[s.experimentId];
  const lines: string[] = [];
  lines.push(`Experiment: ${exp.title} (${exp.id}, ${exp.curriculum.framework} Grade ${exp.curriculum.grade}, curriculum link ${exp.curriculum.verification}).`);
  lines.push(`Aim: ${exp.aim}`);
  lines.push(`Simulation models used: ${exp.models.join(', ')}.`);
  if (exp.reactionsShown.length) lines.push(`Reactions this practical models: ${exp.reactionsShown.map((r) => r.equation).join('; ')}.`);
  else lines.push('This practical models no chemical reaction.');
  lines.push('Background given to the learner:'); for (const b of exp.background) lines.push(`- ${b}`);

  const latest = new Map<string, number>();
  for (const r of s.records) latest.set(r.key, r.value);
  if (latest.size) {
    lines.push('Values the learner recorded:');
    for (const d of exp.dataKeys) if (latest.has(d.key)) lines.push(`- ${d.label}: ${latest.get(d.key)} ${d.unit}`);
  } else lines.push('The learner has not recorded any values yet.');

  const readings = s.measurements.slice(-12);
  if (readings.length) { lines.push('Recent instrument readings shown by the engine:'); for (const m of readings) lines.push(`- ${m.quantity}: ${m.displayedValue} ${m.unit}`); }

  const obs = s.observations.filter((o) => o.author === 'engine').slice(-12);
  if (obs.length) { lines.push('Observations reported by the engine:'); for (const o of obs) lines.push(`- ${o.text}`); }

  const notModelled = s.log.flatMap((l) => l.events).filter((e) => e.kind === 'not-modelled');
  if (notModelled.length) lines.push(`The learner tried ${notModelled.length} combination(s) that the engine does not model; no result was shown for them.`);
  if (s.hazardsSeen.length) lines.push(`Safety warnings raised during the attempt: ${s.hazardsSeen.map((h) => HAZARDS[h]?.what ?? h).join(' | ')}`);

  if (checks.length) {
    lines.push('Calculation checks (from the learner\'s own data):');
    for (const c of checks) lines.push(`- ${c.field}: learner ${c.learner ?? 'not answered'}; ${c.ok === null ? 'not checked' : c.ok ? 'consistent' : 'not consistent'}; working: ${c.working}`);
  }
  if (submitted) {
    const ideal = idealResults(PACK, s);
    const entries = Object.entries(ideal.values);
    if (entries.length) { lines.push('Model values for this attempt (shown to the learner after submission):'); for (const [k, v] of entries) lines.push(`- ${k}: ${Number(v.toPrecision(5))}`); }
    for (const n of ideal.notes) lines.push(`Note: ${n}`);
  }
  let text = lines.join('\n');
  if (text.length > FACT_SHEET_LIMIT) text = text.slice(0, FACT_SHEET_LIMIT - 20) + '\n[fact sheet cut]';
  return text;
}

export type ExplainMode = 'chemlab' | 'science';
export function explainMessage(sheet: string, question: string, mode: ExplainMode = 'chemlab'): string {
  return `${mode === 'science' ? 'FACT SHEET' : 'CHEMLAB FACT SHEET'} (produced by the simulation engine)\n${sheet}\nEND OF FACT SHEET\n\nLearner's question: ${question.trim().slice(0, QUESTION_LIMIT)}`;
}

export type ExplainOutcome = { ok: true; answer: string; disclaimer: string } | { ok: false; message: string };

export async function askExplain(sheet: string, question: string, mode: ExplainMode = 'chemlab'): Promise<ExplainOutcome> {
  if (!supabase) return { ok: false, message: 'AI explanations need an internet connection.' };
  const { data, error } = await supabase.functions.invoke('learnora-ai', { body: { mode, message: explainMessage(sheet, question, mode) } });
  if (error) {
    let message = 'The AI explanation is not available right now. Your results and feedback above do not depend on it.';
    const ctx = (error as { context?: Response }).context;
    try { const j = ctx ? await ctx.clone().json() : null; if (j?.error) message = String(j.error); } catch { /* not JSON */ }
    return { ok: false, message };
  }
  const d = data as { answer?: string; disclaimer?: string };
  if (!d?.answer) return { ok: false, message: 'The AI returned no explanation.' };
  return { ok: true, answer: d.answer, disclaimer: d.disclaimer ?? 'AI-generated explanation. It may contain errors; check it against your results and ask your educator.' };
}
