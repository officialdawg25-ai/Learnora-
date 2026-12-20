// The signature controls after an assessment attempt:
//   Why am I wrong?            -> Prerequisite Detective (no AI)
//   Teach me from zero         -> full starting-point check on the topic (no AI)
//   Explain it another way     -> hands the question (only) to Learnora AI
//   Test whether I understand  -> a fresh, unseen question on the topic (no AI)
//   Show me visually           -> an interactive picture, offered only when the
//                                 database returns a specialist-approved widget
//                                 mapped to the topic (no AI)
// Answer keys never reach the browser: the server says right or not yet.
import { lazy, Suspense, useEffect, useState } from 'react'
import { CheckCircle2, CircleDashed, Eye, HelpCircle, LoaderCircle, MessageCircle, Route, Sparkles } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import CheckPanel from './CheckPanel'
import QuestionForm from './QuestionForm'
import type { Question } from './QuestionForm'
import { t } from '../../../lib/i18n'
import './adaptive.css'

// Widget code is fetched only when a learner opens "Show me".
const VisualWidget = lazy(() => import('../../../visual/VisualWidget'))
type Visual = { template_key: string; semver: string; preset: Record<string, number> | null }

type Row = { question_id: string; position: number; prompt: string; type: string; correct: boolean | null; topic: string | null; competency_id: string | null; can_check_prerequisites: boolean }
type Panel = { kind: 'why' | 'zero'; questionId: string; competencyId: string | null } | { kind: 'test'; competencyId: string; topic: string } | { kind: 'show'; questionId: string; visual: Visual } | null

// supabase-js only sends a request once it is awaited or .then() is called;
// a bare `void supabase.rpc(...)` is never sent. Logging is best effort.
function logApproach(supabase: SupabaseClient, type: string, competency: string, source: string) {
  void supabase.rpc('log_intervention', { p_type: type, p_competency: competency, p_source: source }).then(() => undefined, () => undefined)
}

export function openAssistantWith(prompt: string) {
  try { sessionStorage.setItem('learnora.assistant.prefill', prompt) } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent('learnora:navigate', { detail: 'ai' }))
}

export default function AttemptFeedback({ supabase, attemptId, onNotice }: { supabase: SupabaseClient; attemptId: string; onNotice: (m: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null), [hidden, setHidden] = useState(false), [panel, setPanel] = useState<Panel>(null)
  const [visuals, setVisuals] = useState<Record<string, Visual[]>>({})
  useEffect(() => {
    let active = true
    void supabase.rpc('attempt_question_results', { p_attempt: attemptId }).then(({ data, error }) => {
      if (!active) return
      if (error) { onNotice(error.message); setRows([]); return }
      const list = ((data as any)?.questions ?? []) as Row[]
      setHidden(Boolean((data as any)?.hidden)); setRows(list)
      // Ask once per topic the learner got wrong. No approved picture: no button.
      const topics = [...new Set(list.filter(r => r.correct === false && r.competency_id).map(r => r.competency_id!))]
      for (const c of topics) void supabase.rpc('visuals_for_competency', { p_competency: c }).then(({ data: v }) => {
        if (active && Array.isArray(v) && v.length) setVisuals(old => ({ ...old, [c]: v as Visual[] }))
      })
    })
    return () => { active = false }
  }, [attemptId])

  function showMe(r: Row) {
    const v = r.competency_id ? visuals[r.competency_id]?.[0] : undefined
    if (!v || !r.competency_id) return
    logApproach(supabase, 'show_me_visual', r.competency_id, `visual:${v.template_key}@${v.semver}`)
    setPanel({ kind: 'show', questionId: r.question_id, visual: v })
  }

  async function explainAnotherWay(r: Row) {
    if (r.competency_id) logApproach(supabase, 'explain_another_way', r.competency_id, 'question:' + r.question_id)
    openAssistantWith(`I answered this question incorrectly. Please explain the idea behind it in a different way, step by step, without just giving me the final answer.\n\nQuestion: ${r.prompt}`)
  }
  function teachFromZero(r: Row) {
    if (!r.competency_id) return
    logApproach(supabase, 'teach_from_zero', r.competency_id, 'question:' + r.question_id)
    setPanel({ kind: 'zero', questionId: r.question_id, competencyId: r.competency_id })
  }

  if (rows === null) return <p className="sp-muted" role="status"><LoaderCircle size={14} className="spin"/> {t('common.loading')}</p>
  if (hidden) return <p className="form-hint">{t('adaptive.results.hidden')}</p>
  if (rows.length === 0) return null
  return <div className="adaptive-feedback">
    <h3>{t('adaptive.results.title')}</h3>
    <ol className="adaptive-rows">{rows.map(r => <li key={r.question_id} className={r.correct === false ? 'wrong' : r.correct ? 'right' : 'review'}>
      <div className="adaptive-row-head">
        {r.correct ? <CheckCircle2 size={16} aria-hidden="true"/> : <CircleDashed size={16} aria-hidden="true"/>}
        <span className="adaptive-prompt">{r.prompt}</span>
        <span className="adaptive-status">{r.correct === null ? t('adaptive.results.review') : r.correct ? t('adaptive.results.right') : t('adaptive.results.wrong')}</span>
      </div>
      {r.topic && <span className="sp-muted adaptive-topic">{r.topic}</span>}
      {r.correct === false && <div className="adaptive-controls">
        {r.can_check_prerequisites && <button className="secondary-button" onClick={() => setPanel({ kind: 'why', questionId: r.question_id, competencyId: r.competency_id })}><HelpCircle size={15}/> {t('adaptive.why')}</button>}
        {r.competency_id && <button className="secondary-button" onClick={() => teachFromZero(r)}><Route size={15}/> {t('adaptive.zero')}</button>}
        <button className="secondary-button" onClick={() => void explainAnotherWay(r)} title={t('adaptive.another.note')}><MessageCircle size={15}/> {t('adaptive.another')}</button>
        {r.competency_id && visuals[r.competency_id] && <button className="secondary-button" onClick={() => showMe(r)}><Eye size={15}/> {t('adaptive.show')}</button>}
      </div>}
      {r.correct === false && !r.competency_id && <p className="sp-muted">{t('adaptive.no_topic')}</p>}
      {r.correct === true && r.competency_id && <div className="adaptive-controls">
        <button className="secondary-button" onClick={() => setPanel({ kind: 'test', competencyId: r.competency_id!, topic: r.topic ?? '' })}><Sparkles size={15}/> {t('adaptive.test')}</button></div>}
      {panel && panel.kind === 'show' && panel.questionId === r.question_id && <section className="learner-panel adaptive-check">
        <div className="learner-panel-head"><div><p className="eyebrow">{t('adaptive.show.title')}</p><p className="sp-muted">{t('adaptive.show.note')}</p></div><button className="icon-button" onClick={() => setPanel(null)} aria-label={t('adaptive.check.close')}>×</button></div>
        <Suspense fallback={<p className="sp-muted" role="status"><LoaderCircle size={14} className="spin"/> {t('common.loading')}</p>}>
          <VisualWidget templateKey={panel.visual.template_key} status="approved" preset={panel.visual.preset ?? undefined}/>
        </Suspense>
      </section>}
      {panel && (panel.kind === 'why' || panel.kind === 'zero') && panel.questionId === r.question_id && <CheckPanel supabase={supabase} onNotice={onNotice} onClose={() => setPanel(null)}
        start={() => panel.kind === 'why'
          ? supabase.rpc('prerequisite_check_start', { p_question: r.question_id }) as any
          : supabase.rpc('diagnostic_start', { p_target_competency: panel.competencyId }) as any}/>}
      {panel && panel.kind === 'test' && panel.competencyId === r.competency_id && r.correct === true && <TransferPanel supabase={supabase} competencyId={panel.competencyId} onNotice={onNotice} onClose={() => setPanel(null)}/>}
    </li>)}</ol>
  </div>
}

function TransferPanel({ supabase, competencyId, onNotice, onClose }: { supabase: SupabaseClient; competencyId: string; onNotice: (m: string) => void; onClose: () => void }) {
  const [q, setQ] = useState<{ question: Question | null; message: string | null; topic: string } | null>(null)
  const [busy, setBusy] = useState(false), [outcome, setOutcome] = useState<{ correct: boolean; misconception: { title: string; hint: string | null } | null } | null>(null)
  useEffect(() => { void supabase.rpc('practice_question', { p_competency: competencyId, p_mode: 'transfer' }).then(({ data, error }) => { if (error) { onNotice(error.message); onClose() } else setQ(data as any) }) }, [competencyId])
  async function submit(v: string | number) {
    if (!q?.question) return
    setBusy(true)
    const { data, error } = await supabase.rpc('practice_answer', { p_competency: competencyId, p_question: q.question.id, p_answer: v, p_mode: 'transfer' })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    setOutcome(data as any)
  }
  return <section className="learner-panel adaptive-check" aria-live="polite">
    <div className="learner-panel-head"><div><p className="eyebrow">A NEW QUESTION · {q?.topic ?? ''}</p></div><button className="icon-button" onClick={onClose} aria-label={t('adaptive.check.close')}>×</button></div>
    {!q ? <p className="sp-muted"><LoaderCircle size={14} className="spin"/> {t('common.loading')}</p>
      : !q.question ? <p className="sp-muted">{q.message}</p>
      : outcome ? <div><p><strong>{outcome.correct ? 'Correct on a question you had not seen before. That is good evidence you understand this.' : 'Not yet. Try "Why am I wrong?" on a question from this topic, or ask your teacher.'}</strong></p>
          {outcome.misconception && <p className="sp-mis"><strong>Common mix-up:</strong> {outcome.misconception.title}{outcome.misconception.hint ? ` · ${outcome.misconception.hint}` : ''}</p>}</div>
      : <QuestionForm name={'tr-' + q.question.id} question={q.question} busy={busy} submitLabel={t('common.check')} onSubmit={v => void submit(v)}/>}
  </section>
}
