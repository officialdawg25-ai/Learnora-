import { useMemo } from 'react';
import { replayPendulum, PL_ENGINE_VERSION, type PAction } from '../engine/pendulum';
import { pendulumRubric, PL01 } from '../learning/analysis';
import { replayWith, type AnyLinearExperiment } from '../learning/experiment';
import { skillsFrom, STATUS_TEXT, type ReportResult } from '../learning/skills';
import type { PAttempt } from '../learning/store';

/** Practical skills from the learner's written reports on this device (replayed, never stored). */
export function SkillsSummary({ saved, linear }: { saved: Record<string, PAttempt<unknown> | null | undefined>; linear: Record<string, AnyLinearExperiment> }) {
  const sum = useMemo(() => {
    const reports: ReportResult[] = [];
    for (const a of Object.values(saved)) {
      if (!a?.submittedAt) continue;
      const hintsUsed = Object.values(a.hints ?? {}).reduce((n, v) => n + v, 0);
      try {
        if (a.experimentId === 'PL-01') {
          if (a.engineVersion !== PL_ENGINE_VERSION) continue;
          reports.push({ experimentId: 'PL-01', title: PL01.title, rubric: pendulumRubric(replayPendulum(a.seed, a.actions as PAction[]), a.g), hintsUsed });
        } else {
          const exp = linear[a.experimentId]; if (!exp || a.engineVersion !== exp.engineVersion) continue;
          reports.push({ experimentId: a.experimentId, title: exp.title, rubric: exp.rubric(replayWith(exp, a.seed, a.actions), a.g), hintsUsed });
        }
      } catch { /* an attempt that cannot be replayed is left out */ }
    }
    return skillsFrom(reports);
  }, [saved, linear]);
  return <section className="pl-skills" aria-labelledby="pl-skills-h">
    <h2 id="pl-skills-h">Your practical skills</h2>
    {sum.reports === 0 ? <p className="tiny">Write up a report for any experiment and the technique checks from your reports are summarised here, with what to practise next.</p> : <>
      <p className="tiny">From the technique checks in your {sum.reports} written report{sum.reports === 1 ? '' : 's'} on this device{sum.hintsUsed ? `, with ${sum.hintsUsed} hint${sum.hintsUsed === 1 ? '' : 's'} used` : ', with no hints used'}. Practice only: not sent to your teacher.</p>
      <ul>{sum.areas.map((a) => <li key={a.area} className={`pl-skill ${a.status}`}>
        <div><strong>{a.title}</strong><span className="pl-skill-status">{STATUS_TEXT[a.status]}{a.checked ? ` · ${a.met} of ${a.checked} checks met` : ''}</span></div>
        <p className="tiny">{a.about}</p>
        {a.next.length > 0 && <p className="tiny"><b>Try next:</b> {a.next.slice(0, 2).map((n) => `${n.criterion.charAt(0).toLowerCase()}${n.criterion.slice(1)} (${n.experiment})`).join('; ')}.</p>}
      </li>)}</ul>
    </>}
  </section>;
}
