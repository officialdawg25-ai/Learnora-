// Learning Lab: the Phase 4 tools that need no AI.
//   * Learning rhythm (L-27): no streak to lose; returning is celebrated.
//   * Daily question (L-28): one review question a day from the learner's own
//     Memory Forge list (cached on the device, so it also works offline).
//   * Maths Workspace (L-11): line-by-line checking on the device.
//   * Knowledge Mapper (L-04): the learner's topic graph with mastery states.
//   * Confidence calibration (L-25).
//   * Printable revision sheet (R-05).
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, CircleDashed, HelpCircle, LoaderCircle, Map as MapIcon, Printer, Sigma, Sun, XCircle } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabase as client } from '../../lib/supabase'
import { readForgeDue, cacheForgeDue, isNetworkFailure, queueEvent, uuid } from '../../lib/offline'
import { checkSteps } from '../../lib/mathsSteps'
import type { StepsReport } from '../../lib/mathsSteps'
import QuestionForm from './adaptive/QuestionForm'
import type { Question } from './adaptive/QuestionForm'
import ConfidencePicker from './adaptive/ConfidencePicker'
import type { Confidence } from './adaptive/ConfidencePicker'
import './adaptive/adaptive.css'
import RevisionSheet from './RevisionSheet'

type Rhythm = { active_days_28: number; active_today: boolean; days_since_previous: number | null; improved_topics: string[]; message: string; note: string }
type Due = { competency_id: string; topic: string; question: Question | null }
type MapNode = { id: string; code: string; title: string; depth: number; state: string; certainty: string | null }
type KMap = { frameworks: { id: string; name: string; subject: string | null }[]; framework_id: string | null; nodes: MapNode[]; edges: { from: string; to: string }[] }
type Calibration = { levels: { confidence: number; label: string; answers: number; correct: number; accuracy: number }[]; insight: string }
type Tab = 'today' | 'maths' | 'map' | 'sheet'

const STATE_LABEL: Record<string, string> = { not_started: 'Not started', introduced: 'Introduced', developing: 'Developing', demonstrated: 'Demonstrated', mastered: 'Mastered' }

export default function LearningLab({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  const [tab, setTab] = useState<Tab>('today')
  return <div className="learner-portal starting-point">
    <div className="learner-portal-head"><div><p className="eyebrow">LEARNING LAB</p><h1>Tools for thinking</h1>
      <p>Check your working line by line, see how your topics connect and answer today’s question. These tools run without AI.</p></div></div>
    <div className="lab-tabs no-print" role="tablist">
      {([['today', 'Today', Sun], ['maths', 'Maths workspace', Sigma], ['map', 'Knowledge map', MapIcon], ['sheet', 'Revision sheet', Printer]] as const).map(([k, label, Icon]) =>
        <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon size={16}/> {label}</button>)}
    </div>
    {tab === 'maths' ? <MathsWorkspace/>
      : !client ? <div className="learner-empty" role="alert">Learnora is not connected to its service, so this part of the Lab is unavailable. The maths workspace still works.</div>
      : tab === 'today' ? <Today supabase={client} userId={userId} onNotice={onNotice}/>
      : tab === 'sheet' ? <RevisionSheet supabase={client} userId={userId} onNotice={onNotice}/>
      : <KnowledgeMap supabase={client} onNotice={onNotice}/>}
  </div>
}

function Today({ supabase, userId, onNotice }: { supabase: SupabaseClient; userId: string; onNotice: (m: string) => void }) {
  const [rhythm, setRhythm] = useState<Rhythm | null>(null), [cal, setCal] = useState<Calibration | null>(null)
  const [daily, setDaily] = useState<Due | null | undefined>(undefined), [confidence, setConfidence] = useState<Confidence>(null)
  const [busy, setBusy] = useState(false), [outcome, setOutcome] = useState<{ correct?: boolean; queued?: boolean; calibration?: string | null } | null>(null)
  useEffect(() => {
    void (async () => {
      let forge: { due: Due[] } | null = null
      if (navigator.onLine) {
        const [r, c, f] = await Promise.all([supabase.rpc('my_learning_rhythm'), supabase.rpc('my_calibration'), supabase.rpc('memory_forge_due', { p_limit: 10 })])
        if (!r.error) setRhythm(r.data as Rhythm)
        if (!c.error) setCal(c.data as Calibration)
        if (!f.error) { forge = f.data as { due: Due[] }; void cacheForgeDue(userId, forge) }
      }
      if (!forge) forge = await readForgeDue(userId) as { due: Due[] } | null
      const withQ = (forge?.due ?? []).filter(d => d.question)
      // the same question all day: pick by the day of the year
      const day = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 0).getTime()) / 86400000)
      setDaily(withQ.length ? withQ[day % withQ.length] : null)
    })()
  }, [userId])

  async function answer(value: string | number) {
    if (!daily?.question) return
    setBusy(true)
    const id = uuid()                                  // the same id either way, so an answer that did arrive is not counted twice
    const queue = async () => {
      try { await queueEvent(userId, 'practice_answer', { competency_id: daily.competency_id, question_id: daily.question!.id, answer: value, mode: 'retrieval' }, id); setOutcome({ queued: true }) }
      catch (e) { onNotice('Not saved: this device could not store your answer (' + (e as Error).message + '). Try again when you are connected.') }
      setBusy(false)
    }
    if (!navigator.onLine) return queue()
    const { data, error, status } = await supabase.rpc('practice_answer', { p_competency: daily.competency_id, p_question: daily.question.id, p_answer: value, p_mode: 'retrieval', p_client_event_id: id, p_confidence: confidence })
    if (error && isNetworkFailure(error, status)) return queue()
    setBusy(false)
    if (error) { onNotice(error.message); return }
    setOutcome(data as typeof outcome)
  }

  return <>
    <section className="learner-panel lab-rhythm" aria-live="polite">
      <div className="learner-panel-head"><div><p className="eyebrow">YOUR RHYTHM</p><h2>{rhythm?.message ?? (navigator.onLine ? 'Loading…' : 'Your rhythm shows when you are online.')}</h2></div><Sun size={22}/></div>
      {rhythm && <>
        <div className="forge-meta"><div><span className="sp-muted">Days you learned in the last 4 weeks</span><strong>{rhythm.active_days_28}</strong></div>
          {rhythm.improved_topics.length > 0 && <div><span className="sp-muted">Improving on</span><strong>{rhythm.improved_topics.join(', ')}</strong></div>}</div>
        <p className="form-hint">{rhythm.note}</p></>}
    </section>
    <section className="learner-panel">
      <div className="learner-panel-head"><div><p className="eyebrow">TODAY’S QUESTION</p><h2>{daily ? daily.topic : 'One question a day'}</h2></div><HelpCircle size={22}/></div>
      {daily === undefined ? <p className="sp-muted"><LoaderCircle size={14} className="spin"/> Loading…</p>
      : daily === null ? <p className="sp-muted">Your daily question comes from topics you have already practised. Try a starting-point check or Memory Forge first.</p>
      : outcome ? <p className="forge-outcome" aria-live="polite">{outcome.queued ? <><CircleDashed size={16}/> Saved on this device. It is marked when you reconnect.</>
          : outcome.correct ? <><CheckCircle2 size={16}/> Correct.</> : <><CircleDashed size={16}/> Not yet. It comes back so it can settle.</>}
          {outcome.calibration && <span className="lab-calibration-note"> {outcome.calibration}</span>}</p>
      : daily.question && <QuestionForm name="lab-daily" question={daily.question} busy={busy} submitLabel="Check" onSubmit={v => void answer(v)}
          footer={navigator.onLine ? <ConfidencePicker name="lab-daily-conf" value={confidence} onChange={setConfidence}/> : null}/>}
    </section>
    {cal && <section className="learner-panel">
      <div className="learner-panel-head"><div><p className="eyebrow">CONFIDENCE CHECK</p><h2>How well your confidence matches your results</h2></div></div>
      <p>{cal.insight}</p>
      {cal.levels.length > 0 && <table className="sp-table"><thead><tr><th>When you said</th><th>Answers</th><th>Right</th></tr></thead>
        <tbody>{cal.levels.map(l => <tr key={l.confidence}><td>{l.label}</td><td>{l.answers}</td><td>{Math.round(l.accuracy * 100)}%</td></tr>)}</tbody></table>}
      <p className="form-hint">Only you see this. It covers the last 90 days of answers where you rated your confidence.</p>
    </section>}
  </>
}

function MathsWorkspace() {
  const [text, setText] = useState('2x + 3 = 11\n2x = 8\nx = 4'), [target, setTarget] = useState('')
  const [report, setReport] = useState<StepsReport | null>(null)
  const icon = (s: string) => s === 'follows' ? <CheckCircle2 size={16} aria-hidden/> : s === 'does_not_follow' ? <XCircle size={16} aria-hidden/> : s === 'start' ? null : <CircleDashed size={16} aria-hidden/>
  const label: Record<string, string> = { start: 'Starting line', follows: 'Follows from the line above', does_not_follow: 'Does not follow from the line above', could_not_check: 'Could not check this line', empty: '' }
  return <section className="learner-panel maths-workspace">
    <div className="learner-panel-head"><div><p className="eyebrow">MATHS WORKSPACE</p><h2>Check your working, line by line</h2></div><Sigma size={22}/></div>
    <p className="form-hint">Write one step per line. Learnora checks that each line follows from the one before and points to the first step that does not. It checks equations and expressions; it does not check words or units. Use ^ for powers, * or a space for multiplication, sqrt( ) for roots and a decimal comma or point.</p>
    <label>Your working<textarea rows={8} value={text} onChange={e => { setText(e.target.value); setReport(null) }} spellCheck={false} className="maths-lines"/></label>
    <label>Expected final answer <span className="sp-muted">(optional)</span><input value={target} onChange={e => { setTarget(e.target.value); setReport(null) }} placeholder="for example x = 4"/></label>
    <button className="button button-dark" onClick={() => setReport(checkSteps(text.split('\n'), target))}>Check my steps</button>
    {report && <div aria-live="polite">
      <p className="lab-summary">{report.firstWrong ? `Line ${report.firstWrong} is the first step that does not follow. Look at what changed from line ${report.firstWrong - 1}.`
        : report.steps.some(s => s.status === 'could_not_check') ? 'No wrong step found, but some lines could not be checked.' : 'Every step follows from the one before.'}
        {report.finalMatchesTarget === true && ' Your final line matches the expected answer.'}
        {report.finalMatchesTarget === false && ' Your final line does not match the expected answer.'}</p>
      <ol className="maths-steps">{report.steps.filter(s => s.status !== 'empty').map(s =>
        <li key={s.line} className={'st-' + s.status + (s.line === report.firstWrong ? ' first-wrong' : '')}>
          <code>{s.text}</code><span>{icon(s.status)} {label[s.status]}{s.status === 'could_not_check' ? ` (${s.reason})` : ''}</span></li>)}</ol>
      <p className="form-hint">The checker compares values; it does not judge whether a step is the neatest method. Two expressions that differ only at a single point (such as a cancelled factor) count as the same.</p>
    </div>}
  </section>
}

function KnowledgeMap({ supabase, onNotice }: { supabase: SupabaseClient; onNotice: (m: string) => void }) {
  const [map, setMap] = useState<KMap | null>(null), [loading, setLoading] = useState(true), [fw, setFw] = useState<string | null>(null)
  useEffect(() => {
    setLoading(true)
    void supabase.rpc('my_knowledge_map', { p_framework: fw }).then(({ data, error }) => {
      setLoading(false)
      if (error) { onNotice('The knowledge map could not load: ' + error.message); return }
      setMap(data as KMap)
    })
  }, [fw])
  const layout = useMemo(() => {
    if (!map) return null
    const cols = new Map<number, MapNode[]>()
    for (const n of map.nodes) cols.set(n.depth, [...(cols.get(n.depth) ?? []), n])
    const W = 190, H = 64, pos: Record<string, { x: number; y: number }> = {}
    const depths = [...cols.keys()].sort((a, b) => a - b)
    depths.forEach((d, ci) => cols.get(d)!.forEach((n, ri) => { pos[n.id] = { x: 20 + ci * (W + 50), y: 20 + ri * (H + 20) } }))
    const width = 40 + depths.length * (W + 50), height = 40 + Math.max(1, ...[...cols.values()].map(c => c.length)) * (H + 20)
    return { pos, W, H, width, height }
  }, [map])
  if (loading) return <div className="learner-empty" role="status"><LoaderCircle size={20} className="spin"/> Loading your map…</div>
  if (!map || !layout) return null
  return <section className="learner-panel">
    <div className="learner-panel-head"><div><p className="eyebrow">KNOWLEDGE MAP</p><h2>How your topics connect</h2></div><MapIcon size={22}/></div>
    {map.frameworks.length > 1 && <label>Curriculum<select value={map.framework_id ?? ''} onChange={e => setFw(e.target.value || null)}>
      {map.frameworks.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
    {!map.framework_id || map.nodes.length === 0 ? <p className="sp-muted">Your map appears once you have practised topics in a published curriculum.</p> : <>
      <p className="form-hint">Earlier topics are on the left. Arrows point from a topic to the ones that build on it. Colours show what your evidence says so far, not a fixed level.</p>
      <div className="insights-legend">{Object.entries(STATE_LABEL).map(([k, v]) => <span key={k}><i className={'s-' + k}/>{v}</span>)}</div>
      <div className="kmap-scroll"><svg className="kmap" width={layout.width} height={layout.height} role="img" aria-label="Topic map. A list version follows.">
        <defs><marker id="kmap-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#94a3b8"/></marker></defs>
        {map.edges.map(e => { const a = layout.pos[e.from], b = layout.pos[e.to]; if (!a || !b) return null
          return <line key={e.from + e.to} x1={a.x + layout.W} y1={a.y + layout.H / 2} x2={b.x} y2={b.y + layout.H / 2} stroke="#94a3b8" strokeWidth={1.5} markerEnd="url(#kmap-arrow)"/> })}
        {map.nodes.map(n => { const p = layout.pos[n.id]; return <g key={n.id} transform={`translate(${p.x},${p.y})`}>
          <rect width={layout.W} height={layout.H} rx={10} className={'kmap-node s-' + n.state}/>
          <text x={10} y={24} className="kmap-title">{n.title.length > 24 ? n.title.slice(0, 23) + '…' : n.title}</text>
          <text x={10} y={46} className="kmap-state">{STATE_LABEL[n.state] ?? n.state}{n.certainty === 'not_enough_evidence' ? ' · more evidence needed' : ''}</text></g> })}
      </svg></div>
      <ul className="sp-lessons kmap-list">{map.nodes.map(n => <li key={n.id}><strong>{n.title}</strong> <span className="sp-muted">· {STATE_LABEL[n.state] ?? n.state}
        {map.edges.filter(e => e.to === n.id).length ? ` · builds on ${map.edges.filter(e => e.to === n.id).map(e => map.nodes.find(x => x.id === e.from)?.title).filter(Boolean).join(', ')}` : ''}</span></li>)}</ul>
    </>}
  </section>
}
