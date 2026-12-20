// "Find my starting point": the adaptive diagnostic, the recovery path and the
// learner's evidence profile with certainty labels. All marking and decisions
// happen in the database (diagnostic_start / diagnostic_answer); this screen
// only shows them. Wording describes what to learn next, never the learner.
import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, BookOpen, CheckCircle2, CircleDashed, Compass, LoaderCircle, RefreshCw, Route, WifiOff } from 'lucide-react'
import { supabase as client } from '../../lib/supabase'
import './starting-point.css'

type Target = { framework_id: string; framework: string; subject: string | null; education_level: string | null; competency_id: string; code: string; topic: string }
type Option = string | { id: string; text: string }
type Step = { session_id: string; status: 'in_progress' | 'completed' | 'abandoned'; items_asked: number; max_items: number; topic?: string; question?: { id: string; type: 'multiple_choice' | 'numeric'; prompt: string; options: Option[] } }
type PathStep = { competency_id: string; code: string; topic: string; is_break_point: boolean; misconceptions: { title: string; hint: string | null }[]; lessons: { lesson_id: string | null; lesson: string | null; course: string }[]; practice_available: number }
type Result = { session_id: string; status: string; target: string; items_asked: number; budget_exhausted: boolean; summary: string; checked: { topic: string; result: 'pass' | 'fail' | 'no_items' }[]; steps: PathStep[]; note: string }
type Mastery = { competency_id: string; topic: string; framework: string; state: string; certainty: 'enough_evidence' | 'provisional' | 'not_enough_evidence' | null; confidence: number | null; evidence_count: number; rationale: string | null }
type Profile = { mastery: Mastery[]; misconceptions: { topic: string; title: string; hint: string | null; times_seen: number }[]; diagnostics: { session_id: string; topic: string; status: string; started_at: string; break_points: number }[] }

const CERTAINTY: Record<string, string> = { enough_evidence: 'Enough evidence', provisional: 'Provisional estimate', not_enough_evidence: 'Not enough evidence yet' }
const STATE: Record<string, string> = { introduced: 'Introduced', developing: 'Developing', demonstrated: 'Demonstrated', mastered: 'Mastered' }
const RESULT: Record<string, string> = { pass: 'Answered correctly', fail: 'Start here or revisit', no_items: 'No question yet' }
const optId = (o: Option) => (typeof o === 'string' ? o : o.id)
const optText = (o: Option) => (typeof o === 'string' ? o : o.text)

export default function StartingPointWorkspace({ onNotice }: { onNotice: (m: string) => void }) {
  if (!client) return <div className="learner-empty" role="alert">Learnora is not connected to its service, so the starting-point check is unavailable.</div>
  return <StartingPoint onNotice={onNotice} supabase={client}/>
}

function StartingPoint({ onNotice, supabase }: { onNotice: (m: string) => void; supabase: NonNullable<typeof client> }) {
  const [targets, setTargets] = useState<Target[]>([]), [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true), [loadError, setLoadError] = useState(''), [online, setOnline] = useState(navigator.onLine)
  const [targetId, setTargetId] = useState(''), [step, setStep] = useState<Step | null>(null), [answer, setAnswer] = useState('')
  const [result, setResult] = useState<Result | null>(null), [busy, setBusy] = useState(false)

  async function load() {
    setLoading(true); setLoadError('')
    const [t, p] = await Promise.all([supabase.rpc('list_diagnostic_targets'), supabase.rpc('my_learning_profile')])
    if (t.error || p.error) setLoadError((t.error ?? p.error)!.message)
    else { setTargets((t.data ?? []) as Target[]); setProfile(p.data as Profile) }
    setLoading(false)
  }
  useEffect(() => {
    void load()
    const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off) }
  }, [])

  const grouped = useMemo(() => {
    const g = new Map<string, Target[]>()
    for (const t of targets) g.set(t.framework, [...(g.get(t.framework) ?? []), t])
    return [...g.entries()]
  }, [targets])

  async function showResult(sessionId: string) {
    const { data, error } = await supabase.rpc('diagnostic_result', { p_session: sessionId })
    if (error) { onNotice(error.message); return }
    setResult(data as Result); setStep(null); void load()
  }
  async function start(e: FormEvent) {
    e.preventDefault()
    if (!targetId) return
    setBusy(true); setResult(null)
    const { data, error } = await supabase.rpc('diagnostic_start', { p_target_competency: targetId })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    const s = data as Step
    setAnswer('')
    if (s.status === 'in_progress') setStep(s); else void showResult(s.session_id)
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!step?.question || answer === '') return
    const value = step.question.type === 'numeric' ? Number(answer) : answer
    if (step.question.type === 'numeric' && !Number.isFinite(value)) { onNotice('Enter a number.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('diagnostic_answer', { p_session: step.session_id, p_answer: value })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    const s = data as Step
    setAnswer('')
    if (s.status === 'in_progress') setStep(s); else void showResult(s.session_id)
  }

  return <div className="learner-portal starting-point">
    <div className="learner-portal-head"><div><p className="eyebrow">FIND MY STARTING POINT</p><h1>Start where learning <em>will stick.</em></h1>
      <p>Pick a topic. Learnora asks a few short questions, working back through the topics it builds on, to find the best place to begin. It is not a test and it is not marked.</p></div></div>

    {!online && <div className="sp-banner" role="status"><WifiOff size={18}/> You are offline. The starting-point check needs a connection; your earlier results are shown when you reconnect.</div>}

    {loading ? <div className="learner-empty" role="status"><LoaderCircle size={20} className="spin"/> Loading your starting points…</div>
    : loadError ? <div className="learner-empty" role="alert"><p>We could not load this page: {loadError}</p><button className="secondary-button" onClick={() => void load()}><RefreshCw size={16}/> Try again</button></div>
    : <>
      {step?.question ? <section className="learner-panel sp-question" aria-live="polite">
        <div className="learner-panel-head"><div><p className="eyebrow">CHECKING · {step.topic}</p><h2>Question {step.items_asked + 1} <span className="sp-muted">of up to {step.max_items}</span></h2></div></div>
        <div className="sp-progress" aria-hidden="true"><span style={{ width: `${Math.min(100, (step.items_asked / step.max_items) * 100)}%` }}/></div>
        <form onSubmit={submit}>
          <p className="sp-prompt">{step.question.prompt}</p>
          {step.question.type === 'multiple_choice'
            ? <fieldset className="sp-options"><legend className="sr-only">Choose one answer</legend>{step.question.options.map(o =>
                <label key={optId(o)} className={answer === optId(o) ? 'selected' : ''}><input type="radio" name="sp-answer" value={optId(o)} checked={answer === optId(o)} onChange={() => setAnswer(optId(o))}/> {optText(o)}</label>)}</fieldset>
            : <label className="sp-numeric">Your answer<input id="sp-numeric" inputMode="decimal" value={answer} onChange={e => setAnswer(e.target.value)} autoComplete="off"/></label>}
          <div className="sp-actions"><button className="primary-button" type="submit" disabled={busy || answer === '' || !online}>{busy ? <LoaderCircle size={16} className="spin"/> : <ArrowRight size={16}/>} Next</button>
            <span className="sp-muted">Not sure? Choose your best guess. It helps find where to start.</span></div>
        </form>
      </section>
      : <section className="learner-panel">
        <div className="learner-panel-head"><div><p className="eyebrow">CHOOSE A TOPIC</p><h2>What do you want to be able to do?</h2></div><Compass size={22}/></div>
        {targets.length === 0
          ? <div className="learner-empty-inline"><p>No starting-point checks are available yet. They appear once a reviewed curriculum and its questions are published.</p></div>
          : <form className="sp-start" onSubmit={start}>
              <label htmlFor="sp-target">Topic</label>
              <select id="sp-target" value={targetId} onChange={e => setTargetId(e.target.value)}>
                <option value="">Choose a topic…</option>
                {grouped.map(([fw, list]) => <optgroup key={fw} label={fw}>{list.map(t => <option key={t.competency_id} value={t.competency_id}>{t.topic}</option>)}</optgroup>)}
              </select>
              <button className="primary-button" type="submit" disabled={!targetId || busy || !online}>{busy ? <LoaderCircle size={16} className="spin"/> : <Route size={16}/>} Find my starting point</button>
            </form>}
      </section>}

      {result && <section className="learner-panel sp-result" aria-live="polite">
        <div className="learner-panel-head"><div><p className="eyebrow">YOUR STARTING POINT · {result.target}</p><h2>{result.summary}</h2></div></div>
        {result.budget_exhausted && <p className="sp-muted">We stopped after {result.items_asked} questions to keep this short, so some earlier topics were not checked.</p>}
        {result.steps.length > 0 && <ol className="sp-path">{result.steps.map((s, i) => <li key={s.competency_id}>
          <span className="sp-step-no">{i + 1}</span>
          <div><h3>{s.topic}{s.is_break_point && <span className="sp-chip">Start here</span>}</h3>
            {s.misconceptions.map(m => <p key={m.title} className="sp-mis"><strong>Common mix-up:</strong> {m.title}{m.hint ? ` · ${m.hint}` : ''}</p>)}
            {s.lessons.length > 0
              ? <ul className="sp-lessons">{s.lessons.map(l => <li key={(l.lesson_id ?? '') + l.course}><BookOpen size={14}/> {l.lesson ?? 'Course objective'} <span className="sp-muted">· {l.course}</span></li>)}</ul>
              : <p className="sp-muted">No lesson is linked to this topic yet. Ask your teacher, or use Learnora AI's "teach me from zero".</p>}
            {s.practice_available > 0 && <p className="sp-muted">{s.practice_available} practice question{s.practice_available === 1 ? '' : 's'} available.</p>}
          </div></li>)}</ol>}
        {result.checked.length > 0 && <details className="sp-checked"><summary>What was checked ({result.checked.length})</summary><ul>{result.checked.map(c => <li key={c.topic}>{c.result === 'pass' ? <CheckCircle2 size={14}/> : <CircleDashed size={14}/>} {c.topic}: {RESULT[c.result]}</li>)}</ul></details>}
        <p className="sp-note">{result.note}</p>
        <button className="secondary-button" onClick={() => setResult(null)}>Check another topic</button>
      </section>}

      <section className="learner-panel">
        <div className="learner-panel-head"><div><p className="eyebrow">WHAT YOUR EVIDENCE SHOWS</p><h2>Your learning profile</h2></div></div>
        {!profile || profile.mastery.length === 0
          ? <div className="learner-empty-inline"><p>Nothing here yet. Topics appear as you complete starting-point checks, practice and assessments.</p></div>
          : <div className="scroll"><table className="sp-table"><thead><tr><th>Topic</th><th>Where you are</th><th>How sure</th><th>Why</th></tr></thead><tbody>
              {profile.mastery.map(m => <tr key={m.competency_id}><td>{m.topic}<span className="sp-muted"> · {m.framework}</span></td><td>{STATE[m.state] ?? m.state}</td>
                <td><span className={`sp-cert ${m.certainty ?? 'not_enough_evidence'}`}>{CERTAINTY[m.certainty ?? 'not_enough_evidence']}</span></td><td className="sp-why">{m.rationale}</td></tr>)}
            </tbody></table></div>}
        {profile && profile.misconceptions.length > 0 && <><h3 className="sp-sub">Mix-ups to work on</h3><ul className="sp-lessons">{profile.misconceptions.map(m => <li key={m.topic + m.title}>{m.title} <span className="sp-muted">· {m.topic}{m.hint ? ` · ${m.hint}` : ''}</span></li>)}</ul></>}
        {profile && profile.diagnostics.length > 0 && <><h3 className="sp-sub">Earlier checks</h3><ul className="sp-lessons">{profile.diagnostics.map(d => <li key={d.session_id}>
          <button className="link-button" onClick={() => void showResult(d.session_id)} disabled={d.status !== 'completed'}>{d.topic}</button>
          <span className="sp-muted"> · {new Date(d.started_at).toLocaleDateString()} · {d.status === 'completed' ? `${d.break_points} starting point${d.break_points === 1 ? '' : 's'}` : 'not finished'}</span></li>)}</ul></>}
      </section>
    </>}
  </div>
}
