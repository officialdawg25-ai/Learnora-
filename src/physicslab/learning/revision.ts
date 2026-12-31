// Revision questions for any practical, made from its scientific definition and the common wrong ideas about it.
// Nothing is made up when a question is asked: every option is written in the definitions. The same seed gives the
// same questions, so a class can take the same test before and after.
import type { FullDef } from './definitions';
import { IDEAS } from './ideas';

export interface Question { id: string; ask: string; options: string[]; answer: number; why: string }
const shuffle = <T>(list: T[], next: () => number) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export function questionsFor(id: string, d: FullDef, seed: number): Question[] {
  let h = (seed ^ [...id].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 5381)) >>> 0; const next = () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const q = (key: string, ask: string, right: string, wrong: string[], why: string): Question => { const options = shuffle([right, ...[...new Set(wrong)].filter((w) => w !== right).slice(0, 3)], next); return { id: `${id}:${key}`, ask, options, answer: options.indexOf(right), why }; };
  const out: Question[] = [], ideas = IDEAS[id] ?? [];
  out.push(q('change', 'What do you change on purpose in this practical?', d.independent, [d.dependent, ...d.controlled], `You change: ${d.independent}. You measure: ${d.dependent}.`));
  out.push(q('measure', 'What do you measure as the result?', d.dependent, [d.independent, ...d.controlled], `The result that responds to your change is: ${d.dependent}.`));
  ideas.forEach(([wrong, right], i) => out.push(q(`idea${i}`, 'Which statement is correct?', right, [wrong, ...ideas.filter((_, j) => j !== i).map(([w]) => w)], right)));
  if (d.controlled.length) out.push(q('fair', 'Which of these must stay the same for a fair test?', d.controlled[Math.floor(next() * d.controlled.length)], [d.independent, d.dependent], `For a fair test keep the same: ${d.controlled.join('; ')}.`));
  out.push(q('error', 'Which of these would make the result less accurate?', d.errors[Math.floor(next() * d.errors.length)], ['Repeating a reading and taking the mean', 'Changing only one thing at a time', 'Writing every reading down at once'], `Watch out for: ${d.errors.join('; ')}.`));
  return shuffle(out, next);
}
