// PASS authoring and review. Authors write original (or licensed) papers and
// questions; link-only papers hold metadata and a link to the official source.
// A different reviewer verifies rubrics and publishes papers.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { FileText, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Item = { id: string; position: number; item_type: string; prompt: string; marks: number; options: string[]; rubric: { criterion: string; marks: number }[] | null; rubric_status: string; answer: unknown }
type Paper = { id: string; title: string; subject: string; rights_status: string; rights_note: string | null; source_url: string | null; duration_minutes: number | null; status: string
  grade_band: string | null; exam_body: string | null; exam_year: number | null; review_notes: string | null; author: string | null; items: Item[] }
const blankPaper = { title: '', subject: '', grade_band: '', exam_body: '', exam_year: '', rights_status: 'original', rights_note: '', source_url: '', duration_minutes: '60', instructions: '' }
const blankItem = { item_type: 'multiple_choice', prompt: '', marks: '1', options: '', answer: '', tolerance: '', rubric: '' }

export default function ExamAuthoringPanel({ onNotice }: { onNotice: (m: string) => void }) {
  const [papers, setPapers] = useState<Paper[] | null>(null), [denied, setDenied] = useState(false), [busy, setBusy] = useState(false)
  const [paper, setPaper] = useState(blankPaper), [selected, setSelected] = useState(''), [item, setItem] = useState(blankItem)
  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('list_exam_papers_for_authoring')
    if (error) { if ((error as any).code === '42501') setDenied(true); else onNotice(error.message); setPapers([]); return }
    setPapers((data ?? []) as Paper[])
  }
  useEffect(() => { void load() }, [])
  async function call(fn: string, args: Record<string, unknown>, ok: string) {
    if (!supabase) return false
    setBusy(true); const { error } = await supabase.rpc(fn, args); setBusy(false)
    if (error) { onNotice(error.message); return false }
    onNotice(ok); void load(); return true
  }
  async function savePaper(e: FormEvent) {
    e.preventDefault()
    if (await call('upsert_exam_paper', { p_paper: paper }, 'Paper saved as a draft.')) setPaper(blankPaper)
  }
  async function saveItem(e: FormEvent, p: Paper) {
    e.preventDefault()
    const options = item.item_type === 'multiple_choice' ? item.options.split('\n').map(s => s.trim()).filter(Boolean) : []
    const answer = item.answer.trim() === '' ? null : item.item_type === 'numeric' ? Number(item.answer.replace(',', '.')) : item.answer.trim()
    const rubric = item.rubric.trim() ? item.rubric.split('\n').map(l => { const m = l.match(/^(.*?)[|:]\s*(\d+(?:\.\d+)?)\s*$/); return m ? { criterion: m[1].trim(), marks: Number(m[2]) } : { criterion: l.trim(), marks: 1 } }) : null
    if (await call('upsert_exam_item', { p_item: { paper_id: p.id, position: (p.items.at(-1)?.position ?? 0) + 1, item_type: item.item_type, prompt: item.prompt, marks: item.marks, options, answer, tolerance: item.tolerance, rubric } }, 'Question added. The paper is back in draft.'))
      setItem(blankItem)
  }
  if (denied) return null
  return <section className="studio-panel">
    <div className="panel-heading"><div><p className="eyebrow">LEARNORA PASS</p><h3>Exam papers</h3></div><FileText size={20}/></div>
    <p className="form-hint">Store questions only for papers written for Learnora or used under a documented licence. For official past papers without permission, choose "Link only": learners get the details and a link to the official source. A different reviewer publishes each paper and verifies each rubric. Answers without a verified rubric are marked by educators, never automatically.</p>
    <form className="form-stack builder-form" onSubmit={savePaper}>
      <div className="form-row"><label>Title<input required minLength={3} value={paper.title} onChange={e => setPaper({ ...paper, title: e.target.value })}/></label>
        <label>Subject<input required value={paper.subject} onChange={e => setPaper({ ...paper, subject: e.target.value })}/></label></div>
      <div className="form-row"><label>Grade band<input value={paper.grade_band} onChange={e => setPaper({ ...paper, grade_band: e.target.value })}/></label>
        <label>Exam body (if any)<input value={paper.exam_body} onChange={e => setPaper({ ...paper, exam_body: e.target.value })}/></label>
        <label>Year<input type="number" value={paper.exam_year} onChange={e => setPaper({ ...paper, exam_year: e.target.value })}/></label></div>
      <div className="form-row"><label>Rights<select value={paper.rights_status} onChange={e => setPaper({ ...paper, rights_status: e.target.value })}>
          <option value="original">Original (written for Learnora)</option><option value="licensed">Licensed (permission documented)</option><option value="link_only">Link only (official source)</option></select></label>
        {paper.rights_status !== 'link_only' && <label>Duration (minutes)<input type="number" min={5} max={360} value={paper.duration_minutes} onChange={e => setPaper({ ...paper, duration_minutes: e.target.value })}/></label>}</div>
      {paper.rights_status === 'licensed' && <label>Licence reference<input required value={paper.rights_note} onChange={e => setPaper({ ...paper, rights_note: e.target.value })} placeholder="Who granted permission, when, and the reference"/></label>}
      {paper.rights_status === 'link_only' && <label>Official source (https)<input required type="url" pattern="https://.*" value={paper.source_url} onChange={e => setPaper({ ...paper, source_url: e.target.value })}/></label>}
      <button className="button button-dark" disabled={busy}>{busy && <LoaderCircle size={14} className="spin"/>} Save paper</button>
    </form>
    {papers === null ? <p className="form-hint">Loading…</p> : papers.length === 0 ? <p className="form-hint">No papers yet.</p>
    : <div className="adaptive-rows">{papers.map(p => <div className="marking-item" key={p.id}>
        <div className="adaptive-row-head"><strong>{p.title}</strong><span className="sp-muted">{p.subject} · {p.rights_status.replace('_', ' ')} · {p.status.replace('_', ' ')} · {p.items.length} questions{p.author ? ` · by ${p.author}` : ''}</span></div>
        {p.review_notes && <p className="sp-muted">Reviewer: {p.review_notes}</p>}
        <div className="adaptive-controls">
          {p.status === 'draft' && <button className="text-button" onClick={() => void call('submit_exam_paper_for_review', { p_paper: p.id }, 'Sent for review.')}>Send for review</button>}
          {p.status === 'in_review' && <button className="text-button" onClick={() => void call('review_exam_paper', { p_paper: p.id, p_decision: 'approve' }, 'Published.')}>Approve and publish</button>}
          {p.status === 'in_review' && <button className="text-button" onClick={() => { const n = window.prompt('What needs to change?'); if (n) void call('review_exam_paper', { p_paper: p.id, p_decision: 'return', p_notes: n }, 'Returned to the author.') }}>Return</button>}
          {p.status !== 'archived' && <button className="text-button" onClick={() => void call('review_exam_paper', { p_paper: p.id, p_decision: 'archive' }, 'Archived.')}>Archive</button>}
          {p.rights_status !== 'link_only' && <button className="text-button" onClick={() => setSelected(selected === p.id ? '' : p.id)}>{selected === p.id ? 'Hide questions' : 'Questions'}</button>}
        </div>
        {selected === p.id && <>
          <ol>{p.items.map(i => <li key={i.id}>{i.prompt.slice(0, 120)} <span className="sp-muted">· {i.item_type.replace('_', ' ')} · {i.marks} marks{i.rubric ? ` · rubric ${i.rubric_status}` : ''}</span>
            {i.rubric && i.rubric_status !== 'verified' && <button className="text-button" onClick={() => void call('verify_exam_rubric', { p_item: i.id }, 'Rubric verified.')}>Verify rubric</button>}</li>)}</ol>
          <form className="form-stack builder-form" onSubmit={e => void saveItem(e, p)}>
            <div className="form-row"><label>Type<select value={item.item_type} onChange={e => setItem({ ...item, item_type: e.target.value })}>
                <option value="multiple_choice">Multiple choice</option><option value="numeric">Numeric</option><option value="expression">Algebraic expression</option><option value="short_answer">Short answer</option><option value="long_answer">Long answer</option></select></label>
              <label>Marks<input type="number" min={0.5} max={100} step={0.5} required value={item.marks} onChange={e => setItem({ ...item, marks: e.target.value })}/></label></div>
            <label>Question<textarea required rows={3} value={item.prompt} onChange={e => setItem({ ...item, prompt: e.target.value })}/></label>
            {item.item_type === 'multiple_choice' && <label>Options (one per line)<textarea required rows={3} value={item.options} onChange={e => setItem({ ...item, options: e.target.value })}/></label>}
            {['multiple_choice', 'numeric', 'expression'].includes(item.item_type) && <div className="form-row"><label>Answer key<input required value={item.answer} onChange={e => setItem({ ...item, answer: e.target.value })} placeholder={item.item_type === 'multiple_choice' ? 'Exactly as one option' : item.item_type === 'expression' ? 'e.g. 2x+6' : 'e.g. 3.5'}/></label>
              {item.item_type === 'numeric' && <label>Tolerance<input type="number" step="any" min={0} value={item.tolerance} onChange={e => setItem({ ...item, tolerance: e.target.value })}/></label>}</div>}
            {['short_answer', 'long_answer'].includes(item.item_type) && <label>Rubric (one criterion per line, "criterion | marks")<textarea rows={3} value={item.rubric} onChange={e => setItem({ ...item, rubric: e.target.value })}/></label>}
            <button className="button" disabled={busy}>Add question</button>
          </form></>}
      </div>)}</div>}
  </section>
}
