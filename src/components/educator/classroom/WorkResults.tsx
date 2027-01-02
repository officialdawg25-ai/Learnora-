// What came back: what to teach again, each question, each learner, and marking.
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { commonWrong, local, plural, reteach, when, type Item, type Question, type Work } from './shared'

type Learner = { learner_user_id: string; name: string; submission_id: string | null; status: 'not_handed_in' | 'to_mark' | 'marked'; handed_in_at: string | null; awarded: number | null; out_of: number | null; answers: Record<string, string> | null; marks: Record<string, number> | null; feedback: string | null }
type Results = Work & { learners: Learner[]; items: Item[]; before: { title: string; learners: number; first: number | null; second: number | null; improved: number } | null }
const SAY = { not_handed_in: 'Not handed in', to_mark: 'To mark', marked: 'Marked' }
const shown = (q: Question, a: string) => (q.kind === 'choice' ? (o => (o ? `${o.id}. ${o.text}` : ''))(q.options.find(o => o.id === a)) : a) || 'No answer'

function Mark({ l, questions, onBack, onSaved, onNotice }: { l: Learner; questions: Question[]; onBack: () => void; onSaved: () => void; onNotice: (m: string) => void }) {
  const [m, setM] = useState<Record<string, string>>(Object.fromEntries(Object.entries(l.marks ?? {}).map(([k, v]) => [k, String(v)]))), [text, setText] = useState(l.feedback ?? ''), [busy, setBusy] = useState(false), [why, setWhy] = useState('')
  async function save() {
    if (!supabase || !l.submission_id) return
    const marks: Record<string, number> = {}
    for (const [i, q] of questions.entries()) { const v = (m[q.id] ?? '').trim().replace(',', '.'); if (v === '') continue; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > q.marks) { setWhy(`Question ${i + 1}: give a mark from 0 to ${q.marks}.`); return } marks[q.id] = n }
    setBusy(true); setWhy('')
    const { data, error } = await supabase.rpc('class_work_mark', { p_submission: l.submission_id, p_marks: marks, p_feedback: text })
    setBusy(false)
    if (error) { setWhy('Not saved. ' + error.message); return }
    const r = data as { left: number; awarded: number | null; out_of: number }
    onNotice(r.left ? `Saved. ${plural(r.left, 'question')} still to mark.` : r.out_of ? `Marked: ${r.awarded} of ${r.out_of}. ${l.name} has been told.` : 'Saved.'); onSaved()
  }
  return <div><button className="text-button" onClick={onBack}><ArrowLeft size={14}/> Back to the results</button><h2>{l.name}</h2>
    {questions.map((q, i) => <article key={q.id} className="cw-answer"><h3>{i + 1}. {q.prompt}</h3><p className="cw-given">{shown(q, l.answers?.[q.id] ?? '')}</p>
      {q.kind !== 'written' && <p className="cw-hint">Correct answer: {shown(q, q.answer ?? '')}</p>}{q.explanation && <p className="cw-hint">{q.kind === 'written' ? 'A good answer includes: ' : ''}{q.explanation}</p>}
      <label className="cw-short">Mark out of {q.marks}<input inputMode="decimal" aria-label={`Mark for question ${i + 1}, out of ${q.marks}`} value={m[q.id] ?? ''} onChange={e => { setM({ ...m, [q.id]: e.target.value }); setWhy('') }}/></label></article>)}
    <label>What was good, and what to do next<textarea rows={3} maxLength={4000} value={text} onChange={e => setText(e.target.value)}/></label>
    {why && <p className="cw-alert" role="alert">{why}</p>}<div className="cw-actions"><button className="button button-dark" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save'}</button></div></div>
}

export default function WorkResults({ id, onBack, onFollow, onNotice }: { id: string; onBack: () => void; onFollow: (w: Work) => void; onNotice: (m: string) => void }) {
  const [r, setR] = useState<Results | null>(null), [failed, setFailed] = useState(false), [open, setOpen] = useState(''), [until, setUntil] = useState('')
  const load = useCallback(async () => {
    if (!supabase) return
    const { data, error } = await supabase.rpc('class_work_results', { p_work: id })
    setFailed(!!error); if (!error) { const x = data as Results; setR(x); if (x.closes_at) setUntil(local(new Date(x.closes_at))) }
  }, [id])
  useEffect(() => { void load() }, [load])
  async function close(at: Date | null) {
    if (!supabase || (!at && !window.confirm('Close this work now? What was handed in is kept.'))) return
    const { error } = await supabase.rpc('class_work_close', { p_work: id, p_closes: (at ?? new Date()).toISOString() })
    onNotice(error ? 'The closing time did not change. ' + error.message : at ? 'The closing time was changed.' : 'Closed.'); void load()
  }
  const back = <button className="text-button" onClick={onBack}><ArrowLeft size={14}/> Back to class work</button>
  if (!r) return <div>{back}<p role="status">{failed ? 'The results could not load. Check your connection and try again.' : 'Loading results…'}</p></div>
  const l = r.learners.find(x => x.submission_id && x.submission_id === open)
  if (l) return <Mark key={l.submission_id} l={l} questions={r.questions} onBack={() => setOpen('')} onNotice={onNotice} onSaved={() => { setOpen(''); void load() }}/>
  const inNow = r.learners.filter(x => x.submission_id), waiting = r.learners.filter(x => x.status === 'to_mark').length, again = reteach(r.questions, r.items), closed = !!r.closes_at && Date.parse(r.closes_at) <= Date.now()
  return <div>{back}<h2>{r.title}</h2>
    <dl className="cw-figures"><div><dt>Handed in</dt><dd>{inNow.length} of {r.learners.length}</dd></div><div><dt>To mark</dt><dd>{waiting}</dd></div><div><dt>{closed ? 'Closed' : 'Hand in by'}</dt><dd className="small">{r.closes_at ? when(r.closes_at) : ''}</dd></div></dl>
    <div className="cw-row"><label>Closing time<input type="datetime-local" value={until} onChange={e => setUntil(e.target.value)}/></label><button className="button button-outline" disabled={!until} onClick={() => void close(new Date(until))}>Change</button>{!closed && <button className="text-button" onClick={() => void close(null)}>Close now</button>}</div>
    {r.questions.length > 0 && <>
      <h3>Teach again</h3>{again.length === 0 ? <p>{inNow.length ? 'No question was missed by more than half of the learners marked so far.' : 'This appears when learners have handed in.'}</p> : <ol className="cw-again">{again.map(({ q, n, item }) => { const w = commonWrong(q, item); return <li key={q.id}><strong>Question {n}: {q.prompt}</strong><span>{item.full} of {item.answered} got full marks.</span>
        {w && <span>{w.count} chose “{w.option.text}”. {w.note}</span>}{q.explanation && <span className="cw-hint">{q.explanation}</span>}</li> })}</ol>}
      {inNow.length > 0 && <p><button className="button button-outline" onClick={() => onFollow(r)}>Set a follow-up check</button></p>}
      {r.before && <div className="cw-note"><strong>Compared with “{r.before.title}”</strong><br/>{r.before.learners === 0 ? 'No learner has both pieces marked yet.' : <>{plural(r.before.learners, 'learner')} did both. Their average went from {r.before.first}% to {r.before.second}%. {r.before.improved} of them did better. The questions were not the same, so read this together with their answers.</>}</div>}
      <h3>Each question</h3><div className="cw-scroll" tabIndex={0} role="region" aria-label="Each question"><table><thead><tr><th scope="col">Question</th><th scope="col">Full marks</th><th scope="col">Answers chosen</th></tr></thead><tbody>{r.questions.map((q, i) => { const item = r.items.find(x => x.question_id === q.id); return <tr key={q.id}><th scope="row">{i + 1}. {q.prompt}</th><td>{item?.answered ? `${item.full} of ${item.answered}` : 'None marked'}</td>
        <td>{item?.chosen ? q.options.map(o => <span key={o.id} className={'cw-chosen' + (o.id === q.answer ? ' right' : '')}>{o.id}: {item.chosen![o.id] ?? 0}{o.id === q.answer && <span className="sr-only"> (correct)</span>}</span>) : q.kind === 'number' ? 'A number' : 'Written'}</td></tr> })}</tbody></table></div></>}
    <h3>Each learner</h3>{r.learners.length === 0 ? <p>No learners have joined this class yet.</p> : <div className="cw-scroll" tabIndex={0} role="region" aria-label="Each learner"><table><thead><tr><th scope="col">Learner</th><th scope="col">Work</th><th scope="col">Mark</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead><tbody>{r.learners.map(x => <tr key={x.learner_user_id}><th scope="row">{x.name}</th>
      <td>{x.submission_id && !r.questions.length ? 'Read' : SAY[x.status]}{x.handed_in_at && <small>{when(x.handed_in_at)}</small>}</td><td>{x.awarded !== null ? `${x.awarded} of ${x.out_of}` : '–'}</td><td>{x.submission_id && r.questions.length > 0 && <button className="text-button" aria-label={`${x.status === 'to_mark' ? 'Mark' : 'Read'} ${x.name}’s work`} onClick={() => setOpen(x.submission_id!)}>{x.status === 'to_mark' ? 'Mark' : 'Read'}</button>}</td></tr>)}</tbody></table></div>}
  </div>
}
