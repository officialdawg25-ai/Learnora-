// Printable revision sheet (R-05). Built from the learner's own data: topics
// still being built (from the knowledge map) and the questions due in Memory
// Forge. Answers are not printed: the answer keys stay on the server, so the
// learner checks answers in Learnora when they are next online.
import type { Question, Option } from '../components/learner/adaptive/QuestionForm'

export type SheetNode = { title: string; state: string }
export type SheetDue = { topic: string; question: Question | null }
export type SheetQuestion = { n: number; topic: string; prompt: string; kind: 'choice' | 'number'; options: { letter: string; text: string }[] }
export type Sheet = { topics: string[]; questions: SheetQuestion[]; empty: boolean }

const optText = (o: Option) => (typeof o === 'string' ? o : o.text)
const BUILDING = new Set(['introduced', 'developing'])

export function buildSheet(nodes: SheetNode[], due: SheetDue[], maxQuestions = 12): Sheet {
  const topics = [...new Set(nodes.filter(n => BUILDING.has(n.state)).map(n => n.title))]
  const questions: SheetQuestion[] = []
  for (const d of due) {
    if (!d.question || questions.length >= maxQuestions) continue
    const q = d.question
    questions.push({
      n: questions.length + 1, topic: d.topic, prompt: q.prompt,
      kind: q.type === 'multiple_choice' ? 'choice' : 'number',
      options: q.type === 'multiple_choice' ? (q.options ?? []).map((o, i) => ({ letter: String.fromCharCode(65 + i), text: optText(o) })) : [],
    })
  }
  return { topics, questions, empty: topics.length === 0 && questions.length === 0 }
}
