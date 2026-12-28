// ChemLab report results for the practical skills summary, rebuilt on this device by replaying a saved
// attempt (nothing new is stored). Only automatically checked criteria count; see physicslab/learning/skills.ts.

import { PACK } from '../chemlab/content/pack';
import { EXPERIMENTS } from '../chemlab/content/catalogue';
import { replay } from '../chemlab/engine/lab';
import type { LabState } from '../chemlab/engine/types';
import { autoRubric, checkCalculations } from '../chemlab/learning/guide';
import type { SavedAttempt } from '../chemlab/learning/store';
import type { ReportResult } from '../physicslab/learning/skills';

export function chemState(a: SavedAttempt): LabState | null {
  if (!EXPERIMENTS[a.experimentId] || a.packVersion !== PACK.version) return null;
  try { return replay(PACK, a.experimentId, a.seed, a.actions).state; } catch { return null; }
}

export function chemReport(a: SavedAttempt, state = chemState(a)): ReportResult | null {
  const exp = EXPERIMENTS[a.experimentId];
  if (!a.submittedAt || !state || !exp || exp.rubric.length === 0) return null;
  const rubric = autoRubric(PACK, state, exp.rubric, checkCalculations(a.experimentId, state, a.calcs));
  return { experimentId: a.experimentId, title: exp.title, rubric, hintsUsed: Object.values(a.hints ?? {}).reduce((n, v) => n + v, 0) };
}
