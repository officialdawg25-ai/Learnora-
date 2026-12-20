// Runs a diagnostic-engine session (a prerequisite check or a full starting
// point check) inline, then shows its result and recovery steps.
import { useEffect, useState } from 'react'
import { BookOpen, LoaderCircle, X } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import QuestionForm from './QuestionForm'
import type { Question } from './QuestionForm'
import { t } from '../../../lib/i18n'

type Step = { session_id: string; status: string; items_asked: number; max_items: number; topic?: string; question?: Question }
type PathStep = { competency_id: string; topic: string; is_break_point: boolean; misconceptions: { title: string; hint: string | null }[]; lessons: { lesson_id: string | null; lesson: string | null; course: string }[] }
type Result = { summary: string; steps: PathStep[]; note: string; items_asked: number }

export default function CheckPanel({ supabase, start, onClose, onNotice }: {
  supabase: SupabaseClient; start: () => Promise<{ data: unknown; error: { message: string } | null }>
  onClose: () => void; onNotice: (m: string) => void
}) {
  const [step, setStep] = useState<Step | null>(null), [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(true)

  async function finish(id: string) {
    const { data, error } = await supabase.rpc('diagnostic_result', { p_session: id })
    if (error) { onNotice(error.message); onClose(); return }
    setResult(data as Result); setStep(null)
  }
  async function handle(res: { data: unknown; error: { message: string } | null }) {
    setBusy(false)
    if (res.error) { onNotice(res.error.message); onClose(); return }
    const s = res.data as Step
    if (s.status === 'in_progress' && s.question) setStep(s); else await finish(s.session_id)
  }
  useEffect(() => { void start().then(handle) }, [])
  async function answer(v: string | number) {
    if (!step) return
    setBusy(true)
    await handle(await supabase.rpc('diagnostic_answer', { p_session: step.session_id, p_answer: v }))
  }

  return <section className="learner-panel sp-result adaptive-check" aria-live="polite">
    <div className="learner-panel-head"><div><p className="eyebrow">{t('adaptive.check.title').toUpperCase()}</p>
      {step && <h2>{step.topic} <span className="sp-muted">· question {step.items_asked + 1} of up to {step.max_items}</span></h2>}
      {result && <h2>{result.summary}</h2>}</div>
      <button className="icon-button" onClick={onClose} aria-label={t('adaptive.check.close')}><X size={18}/></button></div>
    {busy && !step && !result && <p className="sp-muted" role="status"><LoaderCircle size={16} className="spin"/> {t('common.loading')}</p>}
    {step?.question && <QuestionForm key={step.question.id} name={'chk-' + step.session_id} question={step.question} busy={busy} submitLabel={t('common.next')} onSubmit={v => void answer(v)}
      footer={<span className="sp-muted">Not sure? Choose your best guess.</span>}/>}
    {result && <>
      {result.steps.length > 0 && <ol className="sp-path">{result.steps.map((s, i) => <li key={s.competency_id}>
        <span className="sp-step-no">{i + 1}</span>
        <div><h3>{s.topic}{s.is_break_point && <span className="sp-chip">Start here</span>}</h3>
          {s.misconceptions.map(m => <p key={m.title} className="sp-mis"><strong>Common mix-up:</strong> {m.title}{m.hint ? ` · ${m.hint}` : ''}</p>)}
          {s.lessons.length > 0
            ? <ul className="sp-lessons">{s.lessons.map(l => <li key={(l.lesson_id ?? '') + l.course}><BookOpen size={14}/> {l.lesson ?? 'Course objective'} <span className="sp-muted">· {l.course}</span></li>)}</ul>
            : <p className="sp-muted">No lesson is linked to this topic yet. Ask your teacher.</p>}
        </div></li>)}</ol>}
      <p className="sp-note">{result.note}</p>
    </>}
  </section>
}
