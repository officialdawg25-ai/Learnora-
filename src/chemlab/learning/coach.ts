// What the tutor asks about a ChemLab practical, from what the learner has really done. It never gives a reading.
import type { TutorCard } from '../../physicslab/learning/tutor';
import type { LabState } from '../engine/types';
import { CALC_FIELDS, PROCEDURES, latestRecords, titresFromRecords, concordantPair } from './guide';
import { graphFor } from './graphs';
import { PACK } from '../content/pack';

export function chemCoach(id: string, s: LabState): TutorCard[] {
  const out: TutorCard[] = [], rec = Object.keys(latestRecords(s)).length, steps = PROCEDURES[id] ?? [], next = steps.find((q) => !q.done(s, PACK)), titres = titresFromRecords(s).map((t) => t.titre).filter((t): t is number => t !== null), g = graphFor(id, s), n = g?.series.reduce((a, q) => a + q.points.length, 0) ?? 0;
  if (!s.log.length) out.push({ kind: 'think', title: 'Before you start', text: ['What are you trying to find out?', 'What will you see or measure that answers it?'] });
  else if (next) out.push({ kind: 'think', title: 'Where you are', text: [`You are at this step: ${next.title.charAt(0).toLowerCase()}${next.title.slice(1)}. Why does this step matter for the result?`] });
  else out.push({ kind: 'think', title: 'Every step is done', text: ['Which of your readings do you trust least, and why?'] });
  if (s.measurements.length && !rec) out.push({ kind: 'check', title: 'Your notebook is still empty', text: ['An instrument has shown you something. Write it down with its unit before you go on.'] });
  if (titres.length === 1) out.push({ kind: 'think', title: 'One titre', text: ['How could you show that this titre was not a lucky one?'] });
  if (titres.length > 1) out.push(concordantPair(titres) ? { kind: 'think', title: 'Your titres agree', text: ['Which titres will you use for the mean, and why leave out the rough one?'] } : { kind: 'check', title: 'Your titres do not agree yet', text: ['What could be different between them? Think of the drop rate near the end, the colour you stopped at, and air in the tip.'] });
  if (g && n >= 3) out.push({ kind: 'think', title: 'Look at your graph', text: [`You have ${n} points of ${g.y.label.toLowerCase()} against ${g.x.label.toLowerCase()}. Where is the graph steep, and where is it flat? What is happening to the particles there?`] });
  if (s.spills) out.push({ kind: 'check', title: 'Something was spilled', text: ['What does a spill do to the amount that is left, and so to your result?'] });
  if (s.hazardsSeen.length) out.push({ kind: 'check', title: 'A safety warning came up', text: ['In a real laboratory you would stop here. What would you do first?'] });
  if (rec && !next && CALC_FIELDS[id]?.length) out.push({ kind: 'think', title: 'Before you calculate', text: ['Write down the balanced equation and the units of each value first.'] });
  return out;
}
