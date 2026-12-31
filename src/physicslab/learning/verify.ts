// What the server runs on a practical set by a teacher. The learner's actions are replayed with the same engine the
// device used, and only what the replay shows is stored: the technique checks, whether the answer fits the
// learner's own data, and the readings. This file is bundled for the Edge Function by scripts/science/bundle.mjs.
import { canonical, hash64 } from '../../chemlab/engine/core.ts';
import { LINEAR } from './registry';

export const SCIENCE_IDS = Object.keys(LINEAR);
export const engineOf = (id: string): string | null => LINEAR[id]?.engineVersion ?? null;
export const MAX_ACTIONS = 6000;

/** A short fingerprint of what the learner saw and wrote, so the device and the server can tell whether they ran the same
 *  experiment. Only shown values are used: the last digits of a browser's own sine or power can differ, a reading does not. */
export const benchHash = (s: { measurements: { instrument: string; quantity: string; displayedValue: number }[]; records: { key: string; value: number }[] }): string =>
  hash64(canonical({ m: s.measurements.map((m) => [m.instrument, m.quantity, m.displayedValue]), r: s.records.map((r) => [r.key, r.value]) }));

export interface ScienceInput { experimentId: string; seed: number; actions: unknown[]; answer: number | null; hash: string | null }
export interface ScienceRubric { id: string; description: string; marks: number; awarded: number; evidence: string }
export type ScienceOutcome = { ok: true; rubric: ScienceRubric[]; awarded: number; max: number; answerOk: boolean | null; readings: number; hash: string } | { ok: false; reason: string };

export function checkScience(i: ScienceInput): ScienceOutcome {
  const exp = LINEAR[i.experimentId]; if (!exp) return { ok: false, reason: 'This practical is not known to the server.' };
  if (i.actions.length > MAX_ACTIONS) return { ok: false, reason: 'There are too many steps to check.' };
  let s; try { s = exp.create(i.seed); } catch { return { ok: false, reason: 'The practical could not be set up on the server.' }; }
  for (let n = 0; n < i.actions.length; n++) {
    const a = i.actions[n] as { type?: unknown } | null; if (!a || typeof a !== 'object' || typeof a.type !== 'string') return { ok: false, reason: `Step ${n + 1} is not a laboratory action.` };
    try { s = exp.step(s, a).state; } catch { return { ok: false, reason: `Step ${n + 1} could not be repeated on the server.` }; }
  }
  try {
    const hash = benchHash(s); if (i.hash !== null && i.hash !== hash) return { ok: false, reason: 'The server’s bench does not match the one on the device. The app may have been an older version, or the saved work was changed.' };
    const rubric = exp.rubric(s, i.answer).map((r) => ({ id: r.id, description: r.description, marks: r.marks, awarded: Math.max(0, Math.min(r.marks, Number(r.awarded) || 0)), evidence: String(r.evidence).slice(0, 600) }));
    return { ok: true, rubric, awarded: rubric.reduce((n, r) => n + r.awarded, 0), max: rubric.reduce((n, r) => n + r.marks, 0), answerOk: exp.check(s, i.answer).ok, readings: s.measurements.length, hash };
  } catch { return { ok: false, reason: 'The server could not mark this work.' }; }
}
