// Shapes and small helpers shared by the educator's classroom and the learner's class work.
export type Kind = 'choice' | 'number' | 'written'
export type Option = { id: string; text: string }
export type WorkLink = { title: string; url: string }
export type Question = { id: string; kind: Kind; prompt: string; options: Option[]; marks: number; answer: string | null; tolerance: number; explanation: string; option_notes: Record<string, string> }
export type Work = { id: string; class_id: string; competency_id: string | null; follows_id: string | null; title: string; notes: string; links: WorkLink[]; show_answers: 'handed_in' | 'closed'; status: 'draft' | 'set'; opens_at: string | null; closes_at: string | null; questions: Question[] }
export type WorkRow = { id: string; title: string; status: 'draft' | 'set'; opens_at: string | null; closes_at: string | null; topic: string | null; follows_id: string | null; questions: number; handed_in: number; to_mark: number; average: number | null }
export type Topic = { id: string; title: string; framework: string; framework_id: string }
export type ClassRow = { id: string; name: string; grade_or_level: string | null }

export const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export const missing = (e: { code?: string } | null | undefined) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code ?? '')
export const NOT_ON = 'Class work is not switched on yet on the Learnora server.'
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

// ---- The editor's own shape: the correct answer is an index, so options can be added and removed freely ----
export type Draft = { kind: Kind; prompt: string; marks: string; options: { text: string; note: string }[]; correct: number; answer: string; tolerance: string; explanation: string }
export const blank = (kind: Kind = 'choice'): Draft => ({ kind, prompt: '', marks: kind === 'written' ? '4' : '1', options: [0, 1, 2, 3].map(() => ({ text: '', note: '' })), correct: -1, answer: '', tolerance: '0', explanation: '' })
export const toDraft = (q: Question): Draft => ({ kind: q.kind, prompt: q.prompt, marks: String(q.marks), options: q.kind === 'choice' ? q.options.map(o => ({ text: o.text, note: q.option_notes[o.id] ?? '' })) : blank().options,
  correct: q.kind === 'choice' ? q.options.findIndex(o => o.id === q.answer) : -1, answer: q.kind === 'number' ? q.answer ?? '' : '', tolerance: String(q.tolerance ?? 0), explanation: q.explanation })
const number = (s: string) => { const v = s.trim().replace(',', '.'); return v !== '' && Number.isFinite(Number(v)) ? Number(v) : null }
/** What is missing from a question, in words, or null when it is ready. */
export function problem(d: Draft): string | null {
  if (d.prompt.trim().length < 3) return 'write the question'
  const m = number(d.marks)
  if (m === null || m < 0.5 || m > 50) return 'give it between half a mark and 50 marks'
  if (d.kind === 'choice') {
    if (d.options.length < 2 || d.options.some(o => !o.text.trim())) return 'fill in every answer, or remove the empty ones'
    if (new Set(d.options.map(o => o.text.trim().toLowerCase())).size < d.options.length) return 'two answers are the same'
    if (!d.options[d.correct]) return 'mark the correct answer'
  }
  if (d.kind === 'number') {
    if (number(d.answer) === null) return 'the correct answer must be a number'
    const t = number(d.tolerance || '0')
    if (t === null || t < 0) return 'the allowed difference must be 0 or more'
  }
  return null
}
export const letter = (i: number) => String.fromCharCode(65 + i)
export const toPayload = (d: Draft) => ({ kind: d.kind, prompt: d.prompt.trim(), marks: number(d.marks), explanation: d.explanation.trim(),
  ...(d.kind === 'choice' ? { options: d.options.map(o => o.text.trim()), answer: letter(d.correct), option_notes: Object.fromEntries(d.options.flatMap((o, i) => (i !== d.correct && o.note.trim() ? [[letter(i), o.note.trim()]] : []))) } : {}),
  ...(d.kind === 'number' ? { answer: String(number(d.answer)), tolerance: number(d.tolerance || '0') } : {}) })

// ---- Reading the results ----
export type Item = { question_id: string; answered: number; full: number; chosen: Record<string, number> | null }
/** The wrong answer most learners chose, when at least two did. One learner is a slip, not a pattern. */
export function commonWrong(q: Question, item: Item): { option: Option; count: number; note: string } | null {
  if (q.kind !== 'choice' || !item.chosen) return null
  const top = q.options.filter(o => o.id !== q.answer).map(o => ({ option: o, count: item.chosen![o.id] ?? 0, note: q.option_notes[o.id] ?? '' })).sort((a, b) => b.count - a.count)[0]
  return top && top.count >= 2 ? top : null
}
/** Questions to teach again: under half of those marked got full marks. Hardest first. */
export const reteach = (questions: Question[], items: Item[]) => questions.map((q, i) => ({ q, n: i + 1, item: items.find(x => x.question_id === q.id) }))
  .filter((x): x is { q: Question; n: number; item: Item } => !!x.item && x.item.answered > 0 && x.item.full / x.item.answered < 0.5).sort((a, b) => a.item.full / a.item.answered - b.item.full / b.item.answered)
