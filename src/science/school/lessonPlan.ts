// A lesson plan for any practical, put together from its scientific definition, its steps, the known wrong ideas and
// its revision questions. It is a draft for a teacher to change, and says so. The output is a notebook document, so
// it can be read on screen, printed or saved as a PDF.
import { definitionOf } from '../../physicslab/learning/definitions';
import { IDEAS } from '../../physicslab/learning/ideas';
import { LINEAR } from '../../physicslab/learning/registry';
import { questionsFor } from '../../physicslab/learning/revision';
import type { NotebookDoc } from '../notebookDoc';
import { placeOf } from '../curriculum';

export type Sharing = 'each' | 'groups' | 'one';
export const SHARING: { id: Sharing; text: string }[] = [{ id: 'each', text: 'A device for each learner' }, { id: 'groups', text: 'Groups share devices' }, { id: 'one', text: 'One screen for the class' }];
/** Splits a lesson into whole minutes: start, predict, do, share, check. */
export function timings(minutes: number): number[] { const parts = [0.11, 0.13, 0.45, 0.18, 0.13], out = parts.map((p) => Math.max(3, Math.round(p * minutes))); out[2] += minutes - out.reduce((a, b) => a + b, 0); return out; }
const WORK: Record<Sharing, string> = {
  each: 'Learners do the practical at their own pace. Watch the class screen and go first to raised hands.',
  groups: 'Groups of up to four share a device. Give each learner a job and change jobs after every two readings: one controls the bench, one reads the instrument aloud, one writes the reading, one checks the steps. Every learner draws the graph in their own book.',
  one: 'Use “Show the whole class”. Before each reading, ask for hands: higher, lower or the same? A different learner chooses the next setting each time. Everyone writes the readings and draws the graph in their own book.',
};
export function lessonPlan(id: string, minutes: number, sharing: Sharing): NotebookDoc | null {
  const e = LINEAR[id], d = e && definitionOf(e); if (!e || !d) return null; const t = timings(minutes), ideas = IDEAS[id] ?? [], qs = questionsFor(id, d, 1), low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  return { id, title: `Lesson plan: ${e.title}`, meta: [`${e.level ?? 'Grades 10–12'} · ${minutes} minutes`, SHARING.find((s) => s.id === sharing)!.text, ...(placeOf(id) ? [`Suggested curriculum area, not yet verified: ${placeOf(id)}`] : [])], note: 'A draft made by Learnora from this practical’s own content. Check it against your own plan and curriculum before you use it. It has not been approved by the Department of Basic Education.',
    sections: [
      { h: 'By the end, learners can', list: e.objectives },
      { h: 'You need', list: [sharing === 'one' ? 'One device and a projector or large screen' : sharing === 'groups' ? 'One device for each group' : 'One device for each learner', 'The practical opened once on each device while online, so it also works with no connection', 'Exercise books, pencils and rulers', `On the bench in the app: ${d.instruments.map(low).join(', ')}`] },
      { h: 'Plan of the lesson', table: { head: ['Minutes', 'What happens'], rows: [
        [String(t[0]), `Start. Say the aim: ${e.aim.replace(/([^.!?])$/, '$1.')} Ask what learners already know. Do not correct them yet.`],
        [String(t[1]), `Predict. Ask: what will happen to the “${low(d.dependent)}” when we change the “${low(d.independent)}”? Everyone writes an answer and a reason. Take three different answers and leave them on the board.`],
        [String(t[2]), `Do. ${WORK[sharing]}`],
        [String(t[3]), `Share. Compare graphs. Ask: what does the shape say? Which point does not fit, and why might that be? Go back to the predictions. Expected: ${d.expected}`],
        [String(t[4]), 'Check. Use the questions below. Learners answer alone, then explain their answer to a partner.']] } },
      { h: 'Steps on the bench', list: e.steps.map((s) => s.title) },
      { h: 'The science', text: [d.principle], list: d.equations },
      { h: 'Variables', table: { head: ['Variable', 'In this practical'], rows: [['Independent (changed)', d.independent], ['Dependent (measured)', d.dependent], ['Controlled (kept the same)', d.controlled.join('; ')]] } },
      { h: 'Wrong ideas to listen for', table: { head: ['A learner may say', 'What the science says'], rows: ideas.map(([w, r]) => [w, r]) } },
      { h: 'Questions, with answers', list: qs.map((q) => { const a = q.options[q.answer].replace(/\.$/, ''); return `${q.ask} Answer: ${a}.${q.why.includes(a) ? '' : ` ${q.why}`}`; }) },
      { h: 'If learners need more support', list: ['Read the steps in the Guide together and stop after each one.', 'Set the science to “Simple” and use “Read aloud”.', 'Let them take fewer readings, then add more once the table makes sense.'] },
      { h: 'If learners are ready for more', list: ['Ask them to plan it as an independent investigation, with their own question and method.', `Ask how these could change the result: ${d.errors.map((x) => low(x).replace(/\.$/, '')).join('; ')}.`, 'Let them take the challenge, with no guide.'] },
      { h: 'Safety on a real bench', list: e.safety },
    ] };
}
