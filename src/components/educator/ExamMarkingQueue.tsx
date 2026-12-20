// Educator marking for PASS: answers that cannot be marked automatically, and
// open disputes. Only educators of the learner's class (or platform markers)
// see an answer; the queue shows a first name only.
import { useEffect, useState } from 'react'
import { ClipboardCheck, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import '../learner/adaptive/adaptive.css'

type QueueItem = { result_id: string; paper: string; position: number; type: string; prompt: string; max_marks: number; answer: string | null; learner: string
  rubric: { criterion: string; marks: number }[] | null; rubric_status: string; key: unknown; marking_notes: string | null; dispute: { id: string; reason: string } | null }

export default function ExamMarkingQueue({ onNotice }: { onNotice: (m: string) => void }) {
  const [items, setItems] = useState<QueueItem[] | null>(null), [marks, setMarks] = useState<Record<string, string>>({}), [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState('')
  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('exam_marking_queue', { p_limit: 50 })
    if (error) { onNotice('Exam marking is unavailable: ' + error.message); setItems([]); return }
    setItems((data ?? []) as QueueItem[])
  }
  useEffect(() => { void load() }, [])
  async function save(i: QueueItem) {
    if (!supabase) return
    const value = Number(marks[i.result_id]); setBusy(i.result_id)
    const { error } = i.dispute
      ? await supabase.rpc('exam_resolve_dispute', { p_dispute: i.dispute.id, p_decision: notes['d' + i.result_id] === 'rejected' ? 'rejected' : 'upheld', p_awarded: value, p_note: notes[i.result_id] ?? '' })
      : await supabase.rpc('exam_mark_item', { p_result: i.result_id, p_awarded: value, p_feedback: notes[i.result_id] ?? null })
    setBusy('')
    if (error) { onNotice(error.message); return }
    onNotice('Saved.'); void load()
  }
  if (items !== null && items.length === 0) return null
  return <section className="studio-panel">
    <div className="panel-heading"><div><p className="eyebrow">EXAM MARKING</p><h3>Answers waiting for you</h3></div><ClipboardCheck size={20}/></div>
    {!items ? <p role="status"><LoaderCircle size={16} className="spin"/> Loading…</p>
    : <div className="adaptive-rows">{items.map(i => <div className="marking-item" key={i.result_id}>
        <div className="adaptive-row-head"><strong>{i.paper} · Q{i.position}</strong><span className="sp-muted">{i.learner} · out of {i.max_marks}</span></div>
        <p className="adaptive-prompt">{i.prompt}</p>
        <p><strong>Answer:</strong> {i.answer || '(none)'}</p>
        {i.rubric && <div><strong>Rubric{i.rubric_status === 'verified' ? ' (verified)' : ' (not yet verified)'}:</strong><ul>{i.rubric.map(c => <li key={c.criterion}>{c.criterion} · {c.marks}</li>)}</ul></div>}
        {i.key !== null && i.key !== undefined && <p className="sp-muted">Expected: {typeof i.key === 'string' ? i.key : JSON.stringify(i.key)}{i.marking_notes ? ` · ${i.marking_notes}` : ''}</p>}
        {i.dispute && <p className="sp-mis"><strong>Learner dispute:</strong> {i.dispute.reason}</p>}
        <div className="adaptive-controls">
          {i.dispute && <label>Decision <select value={notes['d' + i.result_id] ?? 'upheld'} onChange={e => setNotes(n => ({ ...n, ['d' + i.result_id]: e.target.value }))}><option value="upheld">Uphold (change marks)</option><option value="rejected">Keep the mark</option></select></label>}
          <label>Marks <input type="number" min={0} max={i.max_marks} step={0.5} value={marks[i.result_id] ?? ''} onChange={e => setMarks(m => ({ ...m, [i.result_id]: e.target.value }))}/></label>
        </div>
        <textarea rows={2} aria-label="Feedback for the learner" placeholder={i.dispute ? 'Explain your decision to the learner (required)' : 'Feedback for the learner (optional)'} value={notes[i.result_id] ?? ''} onChange={e => setNotes(n => ({ ...n, [i.result_id]: e.target.value }))}/>
        <button className="button" disabled={busy === i.result_id || ((marks[i.result_id] ?? '') === '' && (!i.dispute || (notes['d' + i.result_id] ?? 'upheld') === 'upheld'))} onClick={() => void save(i)}>Save</button>
      </div>)}</div>}
  </section>
}
