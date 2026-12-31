// Everything the learner has done in the Science Labs on this device, from both laboratories, for the
// Science Labs home (My Laboratory, Laboratory Notebook, practical skills). Attempts are read from each
// laboratory's own store and replayed through its engine; nothing is written, merged or sent anywhere,
// and no separate identity or progress record is created.

import { EXPERIMENTS } from '../chemlab/content/catalogue';
import { listAttempts } from '../chemlab/learning/store';
import { replayWith } from '../physicslab/learning/experiment';
import { LINEAR } from '../physicslab/learning/registry';
import { challengeOutcome } from '../physicslab/learning/challenge';
import { labOf } from '../physicslab/learning/environments';
import { listPAttempts } from '../physicslab/learning/store';
import type { ReportResult } from '../physicslab/learning/skills';
import { chemDoc, physicsDoc, type NotebookDoc } from './notebookDoc';
import { chemReport, chemState } from './chemReports';

export interface NotebookValue { key: string; value: number; seq: number; corrects?: number }
export interface LabEntry {
  lab: 'ChemLab' | 'PhysicsLab' | 'Discovery'; experimentId: string; title: string;
  kind: 'Practice' | 'Challenge' | 'Investigation' | 'Set by your teacher';
  /** The whole notebook, built when it is opened. */ doc: () => NotebookDoc | null;
  startedAt: string; savedAt: string; submittedAt?: string; steps: number;
  /** The learner's notebook entries, in the order they were written (corrections included). */ records: NotebookValue[];
  report: ReportResult | null; challengeMet: boolean | null;
  /** False when the attempt was made with an older version of the laboratory and cannot be replayed. */ replayable: boolean;
}

const hintsOf = (h?: Record<string, number>) => Object.values(h ?? {}).reduce((n, v) => n + v, 0);

export async function loadLabEntries(userId: string): Promise<LabEntry[]> {
  const [chem, phys] = await Promise.all([listAttempts(userId), listPAttempts(userId)]);
  const out: LabEntry[] = [];
  for (const a of chem) {
    const e = EXPERIMENTS[a.experimentId]; if (!e) continue;
    const state = chemState(a);
    out.push({ doc: () => chemDoc(a), lab: 'ChemLab', experimentId: a.experimentId, title: e.title, kind: a.assignmentId ? 'Set by your teacher' : 'Practice', startedAt: a.startedAt, savedAt: a.savedAt, submittedAt: a.submittedAt, steps: a.actions.length,
      records: state ? state.records.map((r) => ({ ...r })) : [], report: chemReport(a, state), challengeMet: null, replayable: !!state });
  }
  for (const a of phys) {
    const base = { lab: labOf(a.experimentId), experimentId: a.experimentId, kind: (a.assignmentId ? 'Set by your teacher' : a.mode === 'challenge' ? 'Challenge' : a.mode === 'investigate' ? 'Investigation' : 'Practice') as LabEntry['kind'], doc: () => physicsDoc(a), startedAt: a.startedAt, savedAt: a.savedAt, submittedAt: a.submittedAt, steps: a.actions.length };
    try {
      const exp = LINEAR[a.experimentId]; if (!exp) continue;
      const ok = a.engineVersion === exp.engineVersion; const s = ok ? replayWith(exp, a.seed, a.actions) : null;
      out.push({ ...base, title: exp.title, records: s ? (s.records as NotebookValue[]).map((r) => ({ ...r })) : [],
        report: s && a.submittedAt && (a.mode !== 'assess' || a.sent) ? { experimentId: a.experimentId, title: exp.title, rubric: exp.rubric(s, a.g), hintsUsed: hintsOf(a.hints) } : null,
        challengeMet: a.mode === 'challenge' && a.submittedAt && ok ? challengeOutcome(exp, a).met : null, replayable: ok });
    } catch { out.push({ ...base, title: LINEAR[a.experimentId]?.title ?? a.experimentId, records: [], report: null, challengeMet: null, replayable: false }); }
  }
  return out.sort((x, y) => y.savedAt.localeCompare(x.savedAt));
}
