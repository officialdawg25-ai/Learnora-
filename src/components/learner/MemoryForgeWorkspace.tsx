// Memory Forge: spaced retrieval practice on topics the learner has already
// answered correctly. The schedule and marking live in the database
// (memory_forge_due / practice_answer). Offline answers are queued on the
// device and marked when the learner reconnects (see lib/offline).
import { useEffect, useState } from 'react'
import { CheckCircle2, CircleDashed, Flame, LoaderCircle, RefreshCw, WifiOff } from 'lucide-react'
import { supabase as client } from '../../lib/supabase'
import type { SupabaseClient } from '@supabase/supabase-js'
import QuestionForm from './adaptive/QuestionForm'
import ConfidencePicker from './adaptive/ConfidencePicker'
import type { Confidence } from './adaptive/ConfidencePicker'
import type { Question } from './adaptive/QuestionForm'
import { t } from '../../lib/i18n'
import { cacheForgeDue, isNetworkFailure, readForgeDue, queueEvent } from '../../lib/offline'
import './adaptive/adaptive.css'

type Due = { competency_id: string; topic: string; due_on: string; repetitions: number; question: Question | null }
type Forge = { due: Due[]; due_count: number; scheduled_count: number; next_due_on: string | null }
type Outcome = { correct?: boolean; queued?: boolean; next_review_on?: string | null; misconception?: { title: string; hint: string | null } | null; calibration?: string | null }
type Term = { term: string; language_code: string; definition: string | null }

export default function MemoryForgeWorkspace({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  if (!client) return <div className="learner-empty" role="alert">Learnora is not connected to its service, so Memory Forge is unavailable.</div>
  return <MemoryForge supabase={client} userId={userId} onNotice={onNotice}/>
}

function MemoryForge({ supabase, userId, onNotice }: { supabase: SupabaseClient; userId: string; onNotice: (m: string) => void }) {
  const [forge, setForge] = useState<Forge | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine), [busy, setBusy] = useState(''), [outcomes, setOutcomes] = useState<Record<string, Outcome>>({})
  const [terms, setTerms] = useState<Record<string, Term[]>>({}), [conf, setConf] = useState<Record<string, Confidence>>({})

  async function load() {
    setLoading(true); setError('')
    if (!navigator.onLine) {
      const cached = await readForgeDue(userId)
      setForge(cached as Forge | null); setLoading(false); return
    }
    const { data, error } = await supabase.rpc('memory_forge_due', { p_limit: 10 })
    if (error) { setError(error.message); setLoading(false); return }
    const f = data as Forge
    setForge(f); setOutcomes({}); setLoading(false)
    void cacheForgeDue(userId, f)
    const { data: prof } = await supabase.from('profiles').select('preferred_language').eq('id', userId).maybeSingle()
    const language = (prof as { preferred_language?: string } | null)?.preferred_language ?? 'en'
    if (language !== 'en' && f.due.length) {
      const { data: g } = await supabase.from('glossary_terms').select('term,language_code,definition,competency_id')
        .in('competency_id', f.due.map(d => d.competency_id)).in('language_code', [language])
      const map: Record<string, Term[]> = {}
      for (const row of (g ?? []) as (Term & { competency_id: string })[]) map[row.competency_id] = [...(map[row.competency_id] ?? []), row]
      setTerms(map)
    }
  }
  useEffect(() => {
    void load()
    const on = () => { setOnline(true); void load() }, off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [userId])

  async function answer(d: Due, value: string | number) {
    if (!d.question) return
    setBusy(d.competency_id)
    const payload = { competency_id: d.competency_id, question_id: d.question.id, answer: value, mode: 'retrieval' }
    if (!navigator.onLine) {
      try { await queueEvent(userId, 'practice_answer', payload) }
      catch (e) { setBusy(''); onNotice('Not saved: this device could not store your answer (' + (e as Error).message + '). Try again when you are connected.'); return }
      setOutcomes(o => ({ ...o, [d.competency_id]: { queued: true } })); setBusy(''); return
    }
    const { data, error, status } = await supabase.rpc('practice_answer', { p_competency: d.competency_id, p_question: d.question.id, p_answer: value, p_mode: 'retrieval', p_confidence: conf[d.competency_id] ?? null })
    setBusy('')
    // Not queued automatically: the server may already have recorded it, and a direct answer is not de-duplicated.
    if (error && isNetworkFailure(error, status)) { onNotice('Your answer was not saved because the connection dropped. Please answer again.'); return }
    if (error) { onNotice(error.message); return }
    setOutcomes(o => ({ ...o, [d.competency_id]: data as Outcome }))
  }

  return <div className="learner-portal starting-point">
    <div className="learner-portal-head"><div><p className="eyebrow">{t('forge.eyebrow')}</p><h1>{t('forge.title')}</h1><p>{t('forge.intro')}</p></div></div>
    {!online && <div className="sp-banner" role="status"><WifiOff size={18}/> {t('common.offline')} {forge ? 'Your answers are kept on this device and marked when you reconnect.' : 'Open Memory Forge once while online to save reviews on this device.'}</div>}
    {loading ? <div className="learner-empty" role="status"><LoaderCircle size={20} className="spin"/> {t('common.loading')}</div>
    : error ? <div className="learner-empty" role="alert"><p>We could not load your reviews: {error}</p><button className="secondary-button" onClick={() => void load()}><RefreshCw size={16}/> {t('common.retry')}</button></div>
    : !forge ? <div className="learner-empty"><p>No reviews are saved on this device yet.</p></div>
    : <>
      <section className="learner-panel"><div className="learner-panel-head"><div><p className="eyebrow">TODAY</p><h2>{forge.due_count === 0 ? 'All caught up' : `${forge.due_count} topic${forge.due_count === 1 ? '' : 's'} to review`}</h2></div><Flame size={22}/></div>
        <div className="forge-meta"><div><span className="sp-muted">Topics in your schedule</span><strong>{forge.scheduled_count}</strong></div>
          {forge.next_due_on && <div><span className="sp-muted">{t('forge.next')}</span><strong>{new Date(forge.next_due_on).toLocaleDateString()}</strong></div>}</div></section>
      {forge.due.length === 0 ? <div className="learner-empty-inline"><p>{t('forge.empty')}</p></div>
      : <div className="forge-list">{forge.due.map(d => { const o = outcomes[d.competency_id]; return <article className="forge-card" key={d.competency_id}>
          <h3>{d.topic}</h3>
          <p className="sp-muted">Review {d.repetitions + 1} · due {new Date(d.due_on).toLocaleDateString()}</p>
          {!d.question ? <p className="sp-muted">{t('forge.no_question')}</p>
          : o ? <p className="forge-outcome" aria-live="polite">{o.queued ? <><CircleDashed size={16}/> {t('forge.offline_saved')}</>
              : o.correct ? <><CheckCircle2 size={16}/> Correct. Next review {o.next_review_on ? new Date(o.next_review_on).toLocaleDateString() : 'later'}.</>
              : <><CircleDashed size={16}/> Not yet. This topic comes back tomorrow so it can settle.</>}</p>
          : <QuestionForm name={'mf-' + d.competency_id} question={d.question} busy={busy === d.competency_id} submitLabel={t('common.check')} onSubmit={v => void answer(d, v)}
            footer={online ? <ConfidencePicker name={'mf-conf-' + d.competency_id} value={conf[d.competency_id] ?? null} onChange={c => setConf(x => ({ ...x, [d.competency_id]: c }))}/> : null}/>}
          {o?.calibration && <p className="lab-calibration-note">{o.calibration}</p>}
          {o?.misconception && <p className="sp-mis"><strong>Common mix-up:</strong> {o.misconception.title}{o.misconception.hint ? ` · ${o.misconception.hint}` : ''}</p>}
          {terms[d.competency_id]?.length ? <div className="glossary-beta"><strong>{t('glossary.beta')}</strong><ul>{terms[d.competency_id].map(x => <li key={x.term}>{x.term}{x.definition ? ` · ${x.definition}` : ''}</li>)}</ul></div> : null}
        </article> })}</div>}
    </>}
  </div>
}
