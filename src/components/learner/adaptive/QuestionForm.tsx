// One auto-marked question (multiple choice or numeric). Shared by the
// prerequisite check, Memory Forge and transfer practice. Marking happens on
// the server; this form only collects the answer.
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import '../starting-point.css'

export type Option = string | { id: string; text: string }
export type Question = { id: string; type: 'multiple_choice' | 'numeric'; prompt: string; options: Option[] | null }
const optId = (o: Option) => (typeof o === 'string' ? o : o.id)
const optText = (o: Option) => (typeof o === 'string' ? o : o.text)

export default function QuestionForm({ question, busy, disabled, submitLabel, onSubmit, footer, name }: {
  question: Question; busy: boolean; disabled?: boolean; submitLabel: string; name: string
  onSubmit: (value: string | number) => void; footer?: ReactNode
}) {
  const [answer, setAnswer] = useState(''), [error, setError] = useState('')
  function submit(e: FormEvent) {
    e.preventDefault()
    if (answer === '') return
    if (question.type === 'numeric') {
      const n = Number(answer.replace(',', '.'))
      if (!Number.isFinite(n)) { setError('Enter a number, for example 12 or -3.5.'); return }
      setError(''); onSubmit(n)
    } else { setError(''); onSubmit(answer) }
    setAnswer('')
  }
  return <form onSubmit={submit}>
    <p className="sp-prompt">{question.prompt}</p>
    {question.type === 'multiple_choice'
      ? <fieldset className="sp-options"><legend className="sr-only">Choose one answer</legend>{(question.options ?? []).map(o =>
          <label key={optId(o)} className={answer === optId(o) ? 'selected' : ''}><input type="radio" name={name} value={optId(o)} checked={answer === optId(o)} onChange={() => setAnswer(optId(o))}/> {optText(o)}</label>)}</fieldset>
      : <label className="sp-numeric">Your answer<input inputMode="decimal" value={answer} onChange={e => setAnswer(e.target.value)} autoComplete="off" aria-invalid={Boolean(error)}/></label>}
    {error && <p className="sp-muted" role="alert">{error}</p>}
    <div className="sp-actions"><button className="primary-button" type="submit" disabled={busy || disabled || answer === ''}>{busy ? <LoaderCircle size={16} className="spin"/> : <ArrowRight size={16}/>} {submitLabel}</button>{footer}</div>
  </form>
}
