// Class work from the learner's teacher: read, answer, hand in, and then see the reason behind each answer.
// Answers are kept on the device while working. Work finished without a connection is handed in when it returns.
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { isNetworkFailure, readDraft, removeDraft, saveDraft, uuid } from '../../lib/offline'
import { missing, NOT_ON, when, type Kind, type Option, type WorkLink } from '../educator/classroom/shared'
import '../educator/classroom/classroom.css'

type Row = { id: string; class_name: string; title: string; topic: string | null; opens_at: string; closes_at: string; questions: number; status: 'to_mark' | 'marked' | null; handed_in_at: string | null; awarded: number | null; out_of: number | null }
type Q = { id: string; kind: Kind; prompt: string; options: Option[]; marks: number; answer?: string | null; explanation?: string; note?: string | null; awarded?: number | null }
type Open = { id: string; title: string; notes: string; links: WorkLink[]; closes_at: string; show_answers: 'handed_in' | 'closed'; answers_shown: boolean; topic: { id: string; title: string } | null; questions: Q[]; mine: { status: 'to_mark' | 'marked'; answers: Record<string, string>; handed_in_at: string; feedback: string | null; awarded: number | null; out_of: number } | null }
const slot = (id: string) => 'class:' + id, WAITING = 'waiting'

/** Sends one finished piece of work. 'kept' means there is no connection and it stays on this device. */
async function handIn(userId: string, id: string): Promise<{ open?: Open; kept?: boolean; error?: string }> {
  const d = await readDraft(userId, slot(id)); if (!supabase || !d) return {}
  const { data, error, status } = await supabase.rpc('class_work_hand_in', { p_work: id, p_answers: d.answers, p_client: d.submission_id })
  if (!error) { await removeDraft(userId, slot(id)); return { open: data as Open } }
  if (isNetworkFailure(error, status)) { await saveDraft({ ...d, error: WAITING }); return { kept: true } }
  await saveDraft({ user: d.user, assessment_id: d.assessment_id, submission_id: d.submission_id, answers: d.answers }); return { error: error.message }
}

function Reply({ q, given }: { q: Q; given: string }) {
  const text = q.kind === 'choice' ? q.options.find(o => o.id === given)?.text ?? '' : given, right = q.options.find(o => o.id === q.answer)?.text ?? q.answer, wait = q.awarded === null || q.awarded === undefined, full = !wait && Number(q.awarded) >= q.marks
  return <div className={'cw-reply ' + (wait ? 'wait' : full ? 'right' : '')}><p><strong>{wait ? 'Your teacher will mark this' : `${q.awarded} of ${q.marks}`}</strong></p><p className="cw-body">You answered: {text || 'nothing'}</p>
    {!full && q.note && <p>{q.note}</p>}{!full && q.kind !== 'written' && <p>The answer is <strong>{right}</strong>.</p>}{q.explanation && <p>{q.kind === 'written' ? 'A good answer includes: ' : ''}{q.explanation}</p>}</div>
}

export default function ClassWork({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null), [why, setWhy] = useState(''), [waiting, setWaiting] = useState<string[]>([]), [w, setW] = useState<Open | null>(null), [a, setA] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [sid, setSid] = useState('')
  const load = useCallback(async () => {
    if (!supabase) return
    const ask = async () => supabase!.rpc('my_class_work')
    let { data, error } = await ask()
    if (error) { setWhy(missing(error) ? NOT_ON : 'Your class work could not load. Check your connection.'); return }
    const open = (data as Row[]).filter(r => !r.status), kept: string[] = []; let sent = 0
    for (const r of open) if ((await readDraft(userId, slot(r.id)))?.error === WAITING) { const x = await handIn(userId, r.id); if (x.open) sent++; else if (x.kept) kept.push(r.id); else if (x.error) setSaid(`“${r.title}” could not be handed in. ${x.error}`) }
    if (sent) { ({ data, error } = await ask()); setSaid(sent === 1 ? 'The work you finished without a connection was handed in just now.' : `${sent} pieces of work you finished without a connection were handed in just now.`) }
    if (!error) setRows(data as Row[]); setWaiting(kept); setWhy('')
  }, [userId])
  useEffect(() => { void load(); const on = () => void load(); window.addEventListener('online', on); return () => window.removeEventListener('online', on) }, [load])
  async function open(id: string) {
    if (!supabase) return
    setBusy(true); setSaid(''); const { data, error } = await supabase.rpc('my_class_work_open', { p_work: id }); setBusy(false)
    if (error) { onNotice('This work could not open. ' + (isNetworkFailure(error) ? 'Check your connection.' : error.message)); return }
    const x = data as Open, d = x.mine ? null : await readDraft(userId, slot(id)); setW(x); setA(d?.answers ?? {}); setSid(d?.submission_id ?? uuid()); window.scrollTo(0, 0)
  }
  const put = (q: string, v: string) => { const next = { ...a, [q]: v }; setA(next); if (w) void saveDraft({ user: userId, assessment_id: slot(w.id), submission_id: sid, answers: next }) }
  async function finish() {
    if (!w) return
    const empty = w.questions.filter(q => !(a[q.id] ?? '').trim()).length
    if (empty && !window.confirm(`${empty === 1 ? 'One question has' : `${empty} questions have`} no answer. Hand in anyway?`)) return
    setBusy(true); setSaid(''); await saveDraft({ user: userId, assessment_id: slot(w.id), submission_id: sid, answers: a }); const r = await handIn(userId, w.id); setBusy(false)
    if (r.open) { setW(r.open); window.scrollTo(0, 0) } else setSaid(r.kept ? 'No connection. Your answers are saved on this device and will be handed in when you open Class work with a connection, as long as the work is still open.' : 'Not handed in. ' + (r.error ?? 'Try again.'))
  }
  const back = () => { setW(null); setSaid(''); void load() }
  if (w) { const done = w.mine, closed = Date.parse(w.closes_at) <= Date.now(); return <section className="cw"><button className="text-button" onClick={back}><ArrowLeft size={14}/> Back to class work</button><h1>{w.title}</h1>
    <p className="cw-hint">{[w.topic?.title, done ? `Handed in ${when(done.handed_in_at)}` : closed ? 'Closed' : `Hand in by ${when(w.closes_at)}`].filter(Boolean).join('. ')}</p>
    {done && w.questions.length > 0 && <div className="cw-note" role="status">{done.awarded !== null ? <><strong>{done.awarded} of {done.out_of}</strong>. Read the reason for each answer below, then try the ones you missed again on paper.</> : !w.answers_shown ? 'Handed in. Your marks and the reasons appear after the work closes for everyone.' : 'Handed in. Your teacher still has to mark part of it.'}{done.feedback && <><br/><strong>Your teacher:</strong> {done.feedback}</>}</div>}
    {done && !w.questions.length && <p className="cw-note" role="status">You told your teacher that you have read this.</p>}
    {w.notes && <div className="cw-body">{w.notes}</div>}{w.links.length > 0 && <><h2>Links</h2><ul>{w.links.map(l => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></li>)}</ul></>}
    {w.questions.map((q, i) => <article key={q.id} className="cw-answer"><p className="cw-ask" id={'cwq-' + q.id}>{i + 1}. {q.prompt}</p>
      {done ? w.answers_shown ? <Reply q={q} given={done.answers[q.id] ?? ''}/> : <p className="cw-body">You answered: {(q.kind === 'choice' ? q.options.find(o => o.id === done.answers[q.id])?.text : done.answers[q.id]) || 'nothing'}</p>
        : q.kind === 'choice' ? <fieldset className="cw-choices" aria-labelledby={'cwq-' + q.id}>{q.options.map(o => <label key={o.id}><input type="radio" name={q.id} checked={a[q.id] === o.id} onChange={() => put(q.id, o.id)}/>{o.text}</label>)}</fieldset>
        : q.kind === 'number' ? <input aria-labelledby={'cwq-' + q.id} inputMode="text" autoComplete="off" style={{ maxWidth: 220 }} value={a[q.id] ?? ''} onChange={e => put(q.id, e.target.value)} placeholder="A number"/>
        : <textarea aria-labelledby={'cwq-' + q.id} rows={5} maxLength={8000} value={a[q.id] ?? ''} onChange={e => put(q.id, e.target.value)}/>}
      {!done && <p className="cw-hint">{q.marks} {q.marks === 1 ? 'mark' : 'marks'}</p>}</article>)}
    {said && <p className="cw-alert" role="alert">{said}</p>}
    {!done && (closed ? <p className="cw-alert">This work has closed. Ask your teacher for more time.</p> : <div className="cw-actions"><button className="button button-dark" disabled={busy} onClick={() => void finish()}>{busy ? 'Handing in…' : w.questions.length ? 'Hand in' : 'I have read this'}</button>{w.questions.length > 0 && <span className="cw-hint">You can hand in once.</span>}</div>)}
  </section> }
  const todo = rows?.filter(r => !r.status) ?? [], past = rows?.filter(r => r.status) ?? [], now = Date.now()
  const list = (x: Row[]) => <ul className="cw-list">{x.map(r => <li key={r.id}><div><strong>{r.title}</strong><small>{[r.class_name, r.topic].filter(Boolean).join(', ')}</small></div>
    <p>{waiting.includes(r.id) ? <b className="wait">Finished. Waiting for a connection.</b> : r.status ? r.awarded !== null ? `${r.awarded} of ${r.out_of}` : r.questions ? 'Handed in' : 'Read' : Date.parse(r.closes_at) <= now ? 'Closed, not handed in' : `By ${when(r.closes_at)}`}</p><div className="cw-do"><button className="button button-outline" disabled={busy} aria-label={`Open ${r.title}`} onClick={() => void open(r.id)}>Open</button></div></li>)}</ul>
  return <section className="cw"><p className="eyebrow">FROM YOUR TEACHERS</p><h1>Class work</h1>{said && <p className="cw-note" role="status">{said}</p>}{why && <p className="cw-alert" role="alert">{why}</p>}
    {!rows ? !why && <p role="status">Loading your class work…</p> : rows.length === 0 ? <p>Your teachers have not set any class work. When they do, you will find it here and in your notifications.</p> : <><h2>To do</h2>{todo.length ? list(todo) : <p>You have handed in everything.</p>}{past.length > 0 && <><h2>Handed in</h2>{list(past)}</>}</>}
  </section>
}
