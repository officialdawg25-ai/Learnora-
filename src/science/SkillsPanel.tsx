import { useMemo } from 'react';
import { skillsFrom, STATUS_TEXT, type ReportResult } from '../physicslab/learning/skills';

/** The skills summary for any set of written reports (one laboratory or both). */
export function SkillsPanel({ reports, heading = 'Your practical skills' }: { reports: ReportResult[]; heading?: string }) {
  const sum = useMemo(() => skillsFrom(reports), [reports]);
  return <section className="pl-skills" aria-labelledby="pl-skills-h">
    <h2 id="pl-skills-h">{heading}</h2>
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
