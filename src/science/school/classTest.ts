// A short written test on up to five practicals, for before and after teaching. Forms A, B and C ask the same things
// in a different order, so a class can be compared with itself; a comparison class is still needed to say why it
// changed. Every choice comes from the practicals' definitions. The four written questions have a marking guide.
import { definitionOf } from '../../physicslab/learning/definitions';
import { LINEAR } from '../../physicslab/learning/registry';
import { questionsFor, type Question } from '../../physicslab/learning/revision';
import type { NotebookDoc } from '../notebookDoc';

export type Form = 'A' | 'B' | 'C'; export const FORMS: { id: Form; text: string }[] = [{ id: 'A', text: 'A: before teaching' }, { id: 'B', text: 'B: after teaching' }, { id: 'C', text: 'C: some weeks later' }];
const KINDS = ['change', 'measure', 'idea0', 'fair', 'error'], turn = <T,>(l: T[], n: number) => l.map((_, i) => l[(i + n) % l.length]);
/** The same questions with the same choices on every form; only the order of questions and choices moves. */
export function testQuestions(ids: string[], form: Form): Question[] {
  const k = FORMS.findIndex((f) => f.id === form), all = ids.flatMap((id) => { const e = LINEAR[id], d = e && definitionOf(e); if (!d) return []; const qs = questionsFor(id, d, 7); return KINDS.flatMap((kind) => qs.filter((q) => q.id === `${id}:${kind}`)); });
  return turn(all, k * 3).map((q, i) => { const o = q.options, by = (k + i * k) % o.length, options = turn(o, by); return { ...q, options, answer: options.indexOf(o[q.answer]) }; });
}
const L = 'ABCD';
export function classTest(ids: string[], form: Form): { paper: NotebookDoc; answers: NotebookDoc } | null {
  const qs = testQuestions(ids, form), first = LINEAR[ids[0]], d = first && definitionOf(first); if (!qs.length || !d) return null; const titles = ids.map((id) => LINEAR[id]?.title).filter(Boolean) as string[], total = qs.length + 8;
  const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1), name = (q: Question) => LINEAR[q.id.split(':')[0]].title;
  const meta = [`Form ${form}`, `${total} marks`, titles.join('; ')], note = 'Made by Learnora from the practicals’ own content. Not an official assessment, and not approved by the Department of Basic Education. Check it before you use it.', written = [
    `Write a hypothesis for this question: how does the ${low(d.dependent)} depend on the ${low(d.independent)}? Give a reason. (2)`, 'Name the independent variable, the dependent variable and one variable you would keep the same. (2)', 'Describe how you would take the readings so that the result can be trusted. (2)', 'One point lies far from the line of all the others. What do you do, and what do you write in your report? (2)'];
  const guide = [['Hypothesis', '1: says which way the result will change. 1: gives a reason from science.'], ['Variables', `Changed: ${low(d.independent)}. Measured: ${low(d.dependent)}. Kept the same, for example: ${d.controlled[0] ?? 'the apparatus'}. 2: all three right. 1: two right.`], ['Method', '1: a sensible range with at least five values. 1: repeats, or another step that makes the readings more reliable.'], ['Odd point', '1: checks and measures it again. 1: reports it openly; does not simply leave it out.']];
  return {
    paper: { id: `Test-${form}`, title: `Practical science test, form ${form}`, meta, note, sections: [{ h: 'Instructions', list: ['Write your code, not your name, on your answer sheet.', 'Choose one answer, A to D, for each question in the first part.', 'There is no penalty for a wrong answer. If you do not know, leave it out.'] },
      ...qs.map((q, i) => ({ h: `Question ${i + 1}`, text: [`${name(q)}. ${q.ask} (1)`, ...q.options.map((o, j) => `${L[j]}.  ${o}`)] })), { h: `Written questions: ${titles[0]}`, text: written.map((t, i) => `${qs.length + i + 1}. ${t}`) }] },
    answers: { id: `Answers-${form}`, title: `Answers and marking guide, form ${form}`, meta, note, sections: [{ h: 'Choices', table: { head: ['Question', 'Answer', 'Why'], rows: qs.map((q, i) => [String(i + 1), `${L[q.answer]}. ${q.options[q.answer]}`, q.why]) } }, { h: 'Written questions', table: { head: [ 'Question', 'Marks' ], rows: guide.map(([a, b], i) => [`${qs.length + i + 1}. ${a}`, b]) } },
      { h: 'Recording marks', list: ['Give each learner a code, and keep the list of names and codes separately and safely.', 'Write down absent learners as absent, not as 0.', 'Do not tell learners the answers until every form has been written.'] }] },
  };
}
