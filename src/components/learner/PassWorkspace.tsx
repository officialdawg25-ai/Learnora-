// Learnora PASS: exam papers, the timed simulator, estimated marking with
// disputes, readiness and the sprint planner. Marking, deadlines and the AI
// lock are decided on the server; this screen only shows them. Every result is
// labelled as an estimate, never an official mark.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlarmClock, CalendarRange, ExternalLink, FileCheck2, Flag, Gauge, LoaderCircle, RefreshCw, Send, Timer, WifiOff } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase as client } from '../../lib/supabase'
import './adaptive/adaptive.css'

type Attempt = { simulation_id: string; mode: 'timed' | 'practice'; status: string; started_at: string; estimated_marks: number | null; marked_out_of: number | null; deadline_at: string | null }
type Paper = { id: string; title: string; subject: string; grade_band: string | null; exam_body: string | null; exam_year: number | null; exam_session: string | null; paper_number: string | null
  rights_status: 'original' | 'licensed' | 'link_only'; source_url: string | null; duration_minutes: number | null; items: number; total_marks: number | null; attempts: Attempt[] }
type Result = { result_id: string; awarded: number | null; method: string; feedback: string | null; dispute: string | null }
type Item = { id: string; position: number; section: string | null; type: string; prompt: string; options: string[]; marks: number; topic: string | null; result: Result | null }
type Sim = { simulation_id: string; paper_id: string; title: string; mode: 'timed' | 'practice'; status: string; deadline_at: string | null; server_now: string; submitted_late: boolean
  instructions: string | null; answers: Record<string, string | number>; total_marks: number | null; estimated_marks: number | null; marked_out_of: number | null; label: string; items: Item[] }
type Readiness = { level: string; confidence: string; headline: string; label: string; topics: { topic: string; marks: number; state: string; certainty: string | null }[]
  components: Record<string, { value: number | null; explanation: string; topics?: number; covered?: number }> }
type Plan = { days: number; minutes_per_day: number; note: string; plan: { date: string; tasks: { kind: string; minutes: number; title: string }[] }[] }
type Term = { term: string; definition: string | null }

const METHOD: Record<string, string> = { auto_exact: 'Marked automatically', auto_cas: 'Checked by the answer checker', educator: 'Marked by an educator',
  pending_cas: 'Being checked', pending_educator: 'Waiting for an educator', unanswered: 'Not answered' }
const localKey = (sim: string) => 'learnora.exam.' + sim

export default function PassWorkspace({ onNotice }: { onNotice: (m: string) => void }) {
  if (!client) return <div className="learner-empty" role="alert">Learnora is not connected to its service, so exam practice is unavailable.</div>
  return <Pass supabase={client} onNotice={onNotice}/>
}

function Pass({ supabase, onNotice }: { supabase: SupabaseClient; onNotice: (m: string) => void }) {
  const [memos, setMemos] = useState<Record<string, string>>({}), [papers, setPapers] = useState<Paper[] | null>(null), [error, setError] = useState(''), [sim, setSim] = useState<Sim | null>(null)
  const [busy, setBusy] = useState(''), [terms, setTerms] = useState<Term[]>([]), [tool, setTool] = useState<{ paper: Paper; kind: 'readiness' | 'plan' } | null>(null)

  async function load() {
    setError('')
    const { data, error } = await supabase.rpc('my_exam_papers')
    if (error) { setError(error.message); return }
    setPapers((data ?? []) as Paper[])
    // Memoranda a reviewer has confirmed for these papers. Without them the papers still open.
    const { data: lib } = await supabase.rpc('official_library', { p_filter: { type: 'question_paper' }, p_limit: 50 })
    setMemos(Object.fromEntries(((lib as { rows?: { url: string; memorandum_url: string | null }[] } | null)?.rows ?? []).filter(r => r.memorandum_url).map(r => [r.url, r.memorandum_url as string])))
    const { data: g } = await supabase.from('glossary_terms').select('term,definition').eq('subject', 'exam_command_word').eq('language_code', 'en')
    setTerms((g ?? []) as Term[])
  }
  useEffect(() => { void load() }, [])

  async function start(p: Paper, mode: 'timed' | 'practice') {
    if (mode === 'timed' && !window.confirm(`Start a timed attempt of ${p.duration_minutes} minutes? AI help is paused until you submit.`)) return
    setBusy(p.id + mode)
    const { data, error } = await supabase.rpc('exam_start', { p_paper: p.id, p_mode: mode })
    setBusy('')
    if (error) { onNotice(error.message); return }
    setSim(data as Sim)
  }
  async function open(a: Attempt) {
    const { data, error } = await supabase.rpc('exam_view', { p_sim: a.simulation_id })
    if (error) { onNotice(error.message); return }
    setSim(data as Sim)
  }

  if (sim) return <Simulator supabase={supabase} sim={sim} terms={terms} onNotice={onNotice} onClose={() => { setSim(null); void load() }} onUpdate={setSim}/>
  return <div className="learner-portal starting-point">
    <div className="learner-portal-head"><div><p className="eyebrow">LEARNORA PASS</p><h1>Exam practice</h1>
      <p>Practise with exam-style papers, sit them under timed conditions, and see what to work on next. Results are estimates to guide your study, not official marks, and no result is guaranteed.</p></div></div>
    {error ? <div className="learner-empty" role="alert"><p>We could not load papers: {error}</p><button className="secondary-button" onClick={() => void load()}><RefreshCw size={16}/> Try again</button></div>
    : !papers ? <div className="learner-empty" role="status"><LoaderCircle size={20} className="spin"/> Loading…</div>
    : papers.length === 0 ? <div className="learner-empty"><p>No exam papers have been published yet. Papers appear here once an educator has written them and a separate reviewer has approved them.</p></div>
    : <div className="forge-list">{papers.map(p => <article className="forge-card pass-paper" key={p.id}>
        <h3>{p.title}</h3>
        <p className="sp-muted">{[p.subject, p.grade_band, p.exam_body, p.exam_year, p.exam_session, p.paper_number && 'Paper ' + p.paper_number].filter(Boolean).join(' · ')}</p>
        {p.rights_status === 'link_only' ? <>
          <p>This paper is available from its official source. Learnora links to it rather than copying it.</p>
          {p.source_url && <a className="secondary-button" href={p.source_url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/> Open the official paper</a>}
          {p.source_url && memos[p.source_url] && <a className="secondary-button" href={memos[p.source_url]} target="_blank" rel="noopener noreferrer"><ExternalLink size={16}/> Open the official memorandum</a>}
        </> : <>
          <p className="sp-muted">{p.items} questions · {p.total_marks ?? 0} marks{p.duration_minutes ? ` · ${p.duration_minutes} minutes` : ''}{p.rights_status === 'licensed' ? ' · used with permission' : ' · written for Learnora'}</p>
          <div className="adaptive-controls">
            <button className="primary-button" disabled={!!busy || !p.duration_minutes} onClick={() => void start(p, 'timed')}><Timer size={16}/> Timed attempt</button>
            <button className="secondary-button" disabled={!!busy} onClick={() => void start(p, 'practice')}><FileCheck2 size={16}/> Practice (untimed)</button>
            <button className="secondary-button" onClick={() => setTool({ paper: p, kind: 'readiness' })}><Gauge size={16}/> Readiness</button>
            <button className="secondary-button" onClick={() => setTool({ paper: p, kind: 'plan' })}><CalendarRange size={16}/> Sprint plan</button>
          </div>
          {p.attempts.length > 0 && <ul className="pass-attempts">{p.attempts.map(a => <li key={a.simulation_id}>
            <button className="link-button" onClick={() => void open(a)}>{a.mode === 'timed' ? 'Timed' : 'Practice'} · {new Date(a.started_at).toLocaleDateString()} · {a.status === 'in_progress' ? 'continue' : a.marked_out_of ? `${a.estimated_marks} / ${a.marked_out_of} marked so far (estimate)` : a.status}</button></li>)}</ul>}
          {tool?.paper.id === p.id && (tool.kind === 'readiness' ? <ReadinessPanel supabase={supabase} paperId={p.id}/> : <SprintPlanPanel supabase={supabase} paperId={p.id}/>)}
        </>}
      </article>)}</div>}
  </div>
}

function Simulator({ supabase, sim, terms, onNotice, onClose, onUpdate }: { supabase: SupabaseClient; sim: Sim; terms: Term[]; onNotice: (m: string) => void; onClose: () => void; onUpdate: (s: Sim) => void }) {
  const offset = useMemo(() => new Date(sim.server_now).getTime() - Date.now(), [sim.server_now])
  const [answers, setAnswers] = useState<Record<string, string | number>>(() => {
    try { return { ...sim.answers, ...JSON.parse(localStorage.getItem(localKey(sim.simulation_id)) || '{}') } } catch { return sim.answers }
  })
  const [now, setNow] = useState(Date.now()), [saving, setSaving] = useState(''), [submitting, setSubmitting] = useState(false), [online, setOnline] = useState(navigator.onLine)
  const dirty = useRef(false), answersRef = useRef(answers), submittedRef = useRef(false)
  const open = sim.status === 'in_progress'
  const remaining = sim.deadline_at ? new Date(sim.deadline_at).getTime() - (now + offset) : null

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); const on = () => setOnline(true), off = () => setOnline(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    return () => { clearInterval(t); window.removeEventListener('online', on); window.removeEventListener('offline', off) } }, [])
  // Every 20 seconds, and at once when the learner leaves the screen or reconnects. The timer never restarts while they type.
  useEffect(() => {
    if (!open) return
    const now = () => void save(), hide = () => { if (document.visibilityState === 'hidden') now() }
    const t = setInterval(now, 20000)
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', now); window.addEventListener('online', now)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', now); window.removeEventListener('online', now) }
  }, [open])
  useEffect(() => { if (open && remaining !== null && remaining <= 0 && !submittedRef.current) void submit(true) }, [remaining, open])

  function setAnswer(id: string, v: string | number) {
    const next = { ...answers, [id]: v }; setAnswers(next); answersRef.current = next; dirty.current = true
    try { localStorage.setItem(localKey(sim.simulation_id), JSON.stringify(next)) } catch { void save() }   // no room on the device: the server copy is the only one
  }
  async function save() {
    if (!dirty.current || !navigator.onLine || submittedRef.current) return
    dirty.current = false; setSaving('Saving…')
    const { error } = await supabase.rpc('exam_save', { p_sim: sim.simulation_id, p_answers: answersRef.current })
    if (error) { dirty.current = true; setSaving(''); onNotice(error.message); return }
    setSaving('Saved')
  }
  async function submit(auto = false) {
    if (!auto && !window.confirm('Submit this paper for marking? You cannot change answers afterwards.')) return
    if (!navigator.onLine) { onNotice('You are offline. Your answers are kept on this device; submit when you reconnect.'); return }
    submittedRef.current = true; setSubmitting(true)
    const { data, error } = await supabase.rpc('exam_submit', { p_sim: sim.simulation_id, p_answers: answersRef.current })
    if (error) { setSubmitting(false); submittedRef.current = false; onNotice(error.message); return }
    localStorage.removeItem(localKey(sim.simulation_id))
    await supabase.functions.invoke('learnora-examiner', { body: { simulation_id: sim.simulation_id } }).catch(() => null)
    const { data: fresh } = await supabase.rpc('exam_view', { p_sim: sim.simulation_id })
    setSubmitting(false); onUpdate((fresh ?? data) as Sim)
    if (auto) onNotice('Time is up. Your paper was submitted for marking.')
  }
  async function dispute(r: Result) {
    const reason = window.prompt('Explain why you think this answer deserves different marks (at least 10 characters).')
    if (!reason) return
    const { error } = await supabase.rpc('exam_dispute', { p_result: r.result_id, p_reason: reason })
    if (error) { onNotice(error.message); return }
    const { data } = await supabase.rpc('exam_view', { p_sim: sim.simulation_id }); if (data) onUpdate(data as Sim)
    onNotice('Your dispute was sent to an educator.')
  }
  const decode = (prompt: string) => terms.filter(t => new RegExp(`\\b${t.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(prompt))
  const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

  return <div className="learner-portal starting-point">
    <div className="learner-portal-head"><div><p className="eyebrow">{sim.mode === 'timed' ? 'TIMED ATTEMPT · NO HINTS' : 'PRACTICE ATTEMPT'}</p><h1>{sim.title}</h1>
      {sim.instructions && <p>{sim.instructions}</p>}</div>
      <button className="secondary-button" onClick={() => { void save(); onClose() }}>Back to papers</button></div>
    {open && sim.mode === 'timed' && remaining !== null && <div className={remaining < 5 * 60000 ? 'sp-banner pass-timer warn' : 'sp-banner pass-timer'} role="timer" aria-live="off">
      <AlarmClock size={18}/> Time left <strong>{mmss(remaining)}</strong> · AI help is paused until you submit. {saving && <span className="sp-muted">{saving}</span>}</div>}
    {!online && open && <div className="sp-banner" role="status"><WifiOff size={18}/> You are offline. Answers are kept on this device. The server deadline still applies.</div>}
    {!open && <section className="learner-panel" aria-live="polite"><div className="learner-panel-head"><div><p className="eyebrow">ESTIMATED RESULT</p>
      <h2>{sim.marked_out_of ? `${sim.estimated_marks} of ${sim.marked_out_of} marks marked so far` : 'Waiting for marking'}{sim.total_marks ? ` (paper total ${sim.total_marks})` : ''}</h2></div></div>
      <p className="pass-label"><strong>{sim.label}</strong></p>
      {sim.status === 'submitted' && <p className="sp-muted">Some answers are still being marked by an educator. Your estimate updates when they are done.</p>}
      {sim.submitted_late && <p className="sp-muted">This paper reached the server after the time limit, so the answers saved before the deadline were marked.</p>}</section>}
    <ol className="pass-items">{sim.items.map(i => { const found = decode(i.prompt); return <li className="forge-card" key={i.id}>
      <div className="adaptive-row-head"><strong>Question {i.position}{i.section ? ` · ${i.section}` : ''}</strong><span className="sp-muted">{i.marks} mark{i.marks === 1 ? '' : 's'}{i.topic ? ` · ${i.topic}` : ''}</span></div>
      <p className="adaptive-prompt">{i.prompt}</p>
      {found.length > 0 && <details className="pass-decoder"><summary>What is this question asking?</summary><ul>{found.map(t => <li key={t.term}><strong>{t.term}</strong>{t.definition ? `: ${t.definition}` : ''}</li>)}</ul>
        <p className="sp-muted">This question is worth {i.marks} mark{i.marks === 1 ? '' : 's'}. Command words come from Learnora's reviewed glossary.</p></details>}
      {open ? (i.type === 'multiple_choice'
        ? <fieldset className="pass-options"><legend className="sr-only">Choose an answer</legend>{i.options.map(o => <label key={o}><input type="radio" name={'q' + i.id} checked={answers[i.id] === o} onChange={() => setAnswer(i.id, o)}/> {o}</label>)}</fieldset>
        : i.type === 'long_answer'
          ? <textarea aria-label={`Answer to question ${i.position}`} rows={6} maxLength={8000} value={String(answers[i.id] ?? '')} onChange={e => setAnswer(i.id, e.target.value)}/>
          : <input aria-label={`Answer to question ${i.position}`} inputMode={i.type === 'numeric' ? 'decimal' : 'text'} maxLength={500} value={String(answers[i.id] ?? '')} onChange={e => setAnswer(i.id, e.target.value)}
              placeholder={i.type === 'expression' ? 'e.g. 2x + 6' : undefined}/>)
      : <>
        <p className="sp-muted">Your answer: {answers[i.id] !== undefined && answers[i.id] !== '' ? String(answers[i.id]) : '(none)'}</p>
        {i.result && <p className="forge-outcome">{i.result.awarded !== null ? <strong>{i.result.awarded} / {i.marks}</strong> : null} {METHOD[i.result.method] ?? i.result.method}
          {i.result.feedback ? ` · ${i.result.feedback}` : ''}</p>}
        {i.result?.dispute ? <p className="sp-muted">Dispute: {i.result.dispute}</p>
          : i.result && i.result.awarded !== null && i.result.method !== 'unanswered' && <button className="link-button" onClick={() => void dispute(i.result!)}><Flag size={14}/> Question this mark</button>}
      </>}
    </li> })}</ol>
    {open && <div className="adaptive-controls"><button className="primary-button" disabled={submitting} onClick={() => void submit()}>{submitting ? <LoaderCircle size={16} className="spin"/> : <Send size={16}/>} Submit for marking</button>
      <button className="secondary-button" onClick={() => void save()} disabled={!online}>Save now</button></div>}
  </div>
}

function ReadinessPanel({ supabase, paperId }: { supabase: SupabaseClient; paperId: string }) {
  const [r, setR] = useState<Readiness | null>(null), [err, setErr] = useState('')
  useEffect(() => { void supabase.rpc('exam_readiness', { p_paper: paperId }).then(({ data, error }) => error ? setErr(error.message) : setR(data as Readiness)) }, [paperId])
  if (err) return <p role="alert">{err}</p>
  if (!r) return <p role="status"><LoaderCircle size={16} className="spin"/> Working out readiness…</p>
  const pct = (v: number | null | undefined) => v === null || v === undefined ? 'no data yet' : Math.round(v * 100) + '%'
  return <div className="pass-readiness" aria-live="polite">
    <h4>{r.headline}</h4><p className="sp-muted">Confidence: {r.confidence}</p>
    <ul>{Object.entries(r.components).map(([k, c]) => <li key={k}><strong>{k[0].toUpperCase() + k.slice(1)}: {pct(c.value)}</strong>{k === 'coverage' && c.topics !== undefined ? ` (${c.covered} of ${c.topics} topics)` : ''} · {c.explanation}</li>)}</ul>
    {r.topics.length > 0 && <table className="pass-topics"><thead><tr><th>Topic</th><th>Marks</th><th>State</th></tr></thead><tbody>{r.topics.map(t => <tr key={t.topic}><td>{t.topic}</td><td>{t.marks}</td><td>{t.state.replace(/_/g, ' ')}</td></tr>)}</tbody></table>}
    <p className="pass-label">{r.label}</p>
  </div>
}

function SprintPlanPanel({ supabase, paperId }: { supabase: SupabaseClient; paperId: string }) {
  const [date, setDate] = useState(''), [minutes, setMinutes] = useState(45), [plan, setPlan] = useState<Plan | null>(null), [err, setErr] = useState('')
  async function make() {
    setErr('')
    const { data, error } = await supabase.rpc('exam_sprint_plan', { p_paper: paperId, p_exam_date: date, p_minutes_per_day: minutes })
    if (error) { setErr(error.message); setPlan(null); return }
    setPlan(data as Plan)
  }
  return <div className="pass-plan">
    <div className="adaptive-controls"><label>Exam date <input type="date" value={date} onChange={e => setDate(e.target.value)}/></label>
      <label>Minutes a day <input type="number" min={15} max={240} value={minutes} onChange={e => setMinutes(Number(e.target.value))}/></label>
      <button className="secondary-button" disabled={!date} onClick={() => void make()}>Make my plan</button></div>
    {err && <p role="alert">{err}</p>}
    {plan && <><p className="sp-muted">{plan.note}</p><ol className="pass-days">{plan.plan.slice(0, 21).map(d => <li key={d.date}><strong>{new Date(d.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>: {d.tasks.map(t => `${t.title} (${t.minutes} min)`).join(' · ')}</li>)}</ol>
      {plan.days > 21 && <p className="sp-muted">Showing the first 3 weeks of {plan.days} days. The plan changes as you practise.</p>}</>}
  </div>
}
