import { useMemo } from 'react';
import { replayWith, type AnyLinearExperiment } from '../learning/experiment';
import type { ReportResult } from '../learning/skills';
import { SkillsPanel } from '../../science/SkillsPanel';
import type { PAttempt } from '../learning/store';

/** Practical skills from the learner's written reports on this device (replayed, never stored). */
export function SkillsSummary({ saved, linear }: { saved: Record<string, PAttempt<unknown> | null | undefined>; linear: Record<string, AnyLinearExperiment> }) {
  const sum = useMemo(() => {
    const reports: ReportResult[] = [];
    for (const a of Object.values(saved)) {
      if (!a?.submittedAt) continue;
      const hintsUsed = Object.values(a.hints ?? {}).reduce((n, v) => n + v, 0);
      try {
        const exp = linear[a.experimentId]; if (!exp || a.engineVersion !== exp.engineVersion) continue;
        reports.push({ experimentId: a.experimentId, title: exp.title, rubric: exp.rubric(replayWith(exp, a.seed, a.actions), a.g), hintsUsed });
      } catch { /* an attempt that cannot be replayed is left out */ }
    }
    return reports;
  }, [saved, linear]);
  return <SkillsPanel reports={sum} />;
}
