// Write class work: what to read, links (including approved official documents) and questions with reasons.
import { useEffect, useState } from 'react'
import { ArrowLeft, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { blank, letter, local, problem, toDraft, toPayload, type Draft, type Kind, type Topic, type Work, type WorkLink } from './shared'

const KINDS: [Kind, string][] = [['choice', 'Choose an answer'], ['number', 'A number'], ['written', 'A written answer']]
type Found = { version_id: string; title: string; url: string; institution: string; year: number | null }

function QuestionCard({ d, n, onChange, onRemove }: { d: Draft; n: number; onChange: (d: Draft) => void; onRemove: () => void }) {
  const set = (p: Partial<Draft>) => onChange({ ...d, ...p }), opt = (i: number, p: Partial<Draft['options'][number]>) => set({ options: d.options.map((o, k) => (k === i ? { ...o, ...p } : o)) })
  const drop = (i: number) => set({ options: d.options.filter((_, k) => k !== i), correct: d.correct === i ? -1 : d.correct > i ? d.correct - 1 : d.correct })
  return <fieldset className="cw-question"><legend>Question {n}</legend>
    <div className="cw-row"><label>Kind of answer<select value={d.kind} onChange={e => set({ kind: e.target.value as Kind })}>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
      <label className="cw-short">Marks<input inputMode="decimal" value={d.marks} onChange={e => set({ marks: e.target.value })}/></label>
      <button type="button" className="text-button" onClick={onRemove} aria-label={`Remove question ${n}`}><Trash2 size={14}/> Remove</button></div>
    <label>Question<textarea rows={2} maxLength={3000} value={d.prompt} onChange={e => set({ prompt: e.target.value })}/></label>
    {d.kind === 'choice' && <div className="cw-options"><p className="cw-hint">Mark the correct answer. For a wrong answer, you can write the mistake it shows. The learner who chose it sees that note, and you see how many chose it.</p>
      {d.options.map((o, i) => <div key={i} className={'cw-option' + (d.correct === i ? ' right' : '')}>
        <label className="cw-correct"><input type="radio" name={`correct-${n}`} checked={d.correct === i} onChange={() => set({ correct: i })}/><span>{letter(i)}</span><span className="sr-only"> is correct</span></label>
        <input aria-label={`Answer ${letter(i)}`} maxLength={500} value={o.text} onChange={e => opt(i, { text: e.target.value })} placeholder="Answer"/>
        {d.correct !== i && <input aria-label={`What answer ${letter(i)} shows`} maxLength={500} value={o.note} onChange={e => opt(i, { note: e.target.value })} placeholder="The mistake it shows (optional)"/>}
        {d.options.length > 2 && <button type="button" className="text-button" aria-label={`Remove answer ${letter(i)}`} onClick={() => drop(i)}><Trash2 size={14}/></button>}</div>)}
      {d.options.length < 6 && <button type="button" className="text-button" onClick={() => set({ options: [...d.options, { text: '', note: '' }] })}><Plus size={14}/> Add an answer</button>}</div>}
    {d.kind === 'number' && <div className="cw-row"><label>Correct answer<input inputMode="decimal" value={d.answer} onChange={e => set({ answer: e.target.value })}/></label><label>Allowed difference<input inputMode="decimal" value={d.tolerance} onChange={e => set({ tolerance: e.target.value })}/></label></div>}
    <label>{d.kind === 'written' ? 'What a good answer includes' : 'Why this is the answer'}<textarea rows={2} maxLength={3000} value={d.explanation} onChange={e => set({ explanation: e.target.value })} placeholder="Shown to learners after they hand in"/></label>
  </fieldset>
}

function OfficialPicker({ onAdd, full }: { onAdd: (l: WorkLink) => void; full: boolean }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState<Found[] | null>(null), [busy, setBusy] = useState(false), [why, setWhy] = useState('')
  async function find() {
    if (!supabase || q.trim().length < 2) return
    setBusy(true); setWhy('')
    const { data, error } = await supabase.rpc('official_library', { p_filter: { q: q.trim() }, p_limit: 8 })
    setBusy(false)
    if (error) { setWhy('Official documents are not available right now.'); setRows(null); return }
    setRows((data as { rows: Found[] }).rows)
  }
  return <details><summary>Find an official document</summary><p className="cw-hint">Only documents checked and approved by Learnora are listed. The link opens the document on its official site.</p>
    <div className="cw-row"><label>Words in the title<input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void find() } }}/></label><button type="button" className="button button-outline" disabled={busy || q.trim().length < 2} onClick={() => void find()}>{busy ? 'Looking…' : 'Find'}</button></div>
    {why && <p role="alert">{why}</p>}
    {rows && (rows.length === 0 ? <p>No approved document has these words in its title.</p> : <ul className="cw-found">{rows.map(r => { return <li key={r.version_id}><span>{r.title}<small>{[r.institution, r.year].filter(Boolean).join(', ')}</small></span><button type="button" className="text-button" disabled={full || !r.url.startsWith('https://')} onClick={() => onAdd({ title: r.title.slice(0, 200), url: r.url })}>Add</button></li> })}</ul>)}
  </details>
}

export default function WorkEditor({ classId, className, work, follows, topics, onBack, onSaved, onNotice }: {
  classId: string; className: string; work: Work | null; follows: { id: string; title: string } | null; topics: Topic[]; onBack: () => void; onSaved: () => void; onNotice: (m: string) => void
}) {
  const [id, setId] = useState(follows ? null : work?.id ?? null)
  const [f, setF] = useState({ title: follows ? `${follows.title}: follow-up`.slice(0, 140) : work?.title ?? '', notes: follows ? '' : work?.notes ?? '', topic: work?.competency_id ?? '', show: work?.show_answers ?? 'handed_in' as Work['show_answers'] })
  const [links, setLinks] = useState<WorkLink[]>(follows ? [] : work?.links ?? []), [qs, setQs] = useState<Draft[]>(work?.questions.map(toDraft) ?? []), [link, setLink] = useState<WorkLink>({ title: '', url: '' })
  const [opens, setOpens] = useState(local(new Date())), [closes, setCloses] = useState(local(new Date(Date.now() + 3 * 864e5))), [busy, setBusy] = useState(false), [why, setWhy] = useState('')
  useEffect(() => setWhy(''), [f, qs, links, opens, closes])
  const followsId = follows?.id ?? work?.follows_id ?? null
  function check() {
    if (f.title.trim().length < 2) return 'Give the work a title.'
    for (let i = 0; i < qs.length; i++) { const p = problem(qs[i]); if (p) return `Question ${i + 1}: ${p}.` }
    return ''
  }
  async function save(): Promise<string | null> {
    const wrong = check(); setWhy(wrong)
    if (wrong || !supabase) return null
    const { data, error } = await supabase.rpc('class_work_save', { p_class: classId, p_work: id, p: { title: f.title.trim(), notes: f.notes, competency_id: f.topic || null, follows_id: followsId, show_answers: f.show, links, questions: qs.map(toPayload) } })
    if (error) { setWhy('Not saved. ' + error.message); return null }
    setId(data as string); return data as string
  }
  async function draft() { setBusy(true); const ok = await save(); setBusy(false); if (ok) { onNotice('Saved as a draft. Learners cannot see it yet.'); onSaved() } }
  async function give() {
    if (!supabase) return
    const wrong = check(); if (wrong) { setWhy(wrong); return }
    if (!f.notes.trim() && !links.length && !qs.length) { setWhy('Add something to read, a link or a question first.'); return }
    if (!(Date.parse(closes) > Date.parse(opens)) || Date.parse(closes) <= Date.now()) { setWhy('The closing time must be later than the opening time, and not in the past.'); return }
    setBusy(true); const ok = await save()
    if (ok) {
      const { error } = await supabase.rpc('class_work_set', { p_work: ok, p_opens: new Date(opens).toISOString(), p_closes: new Date(closes).toISOString() })
      if (error) setWhy('Saved as a draft, but not set. ' + error.message); else { onNotice(`Set for ${className}. Each learner has been told.`); onSaved() }
    }
    setBusy(false)
  }
  const addLink = () => { let u: URL | null = null; try { u = new URL(link.url.trim()) } catch { /* not an address */ } if (!u || u.protocol !== 'https:' || !link.title.trim()) { setWhy('Give the link a title and an address that starts with https.'); return } setWhy(''); setLinks([...links, { title: link.title.trim(), url: u.href }]); setLink({ title: '', url: '' }) }
  const total = qs.reduce((s, q) => s + (Number(q.marks.replace(',', '.')) || 0), 0)
  return <div className="cw-editor"><button className="text-button" onClick={onBack}><ArrowLeft size={14}/> Back to class work</button>
    <h2>{follows ? 'Follow-up check' : id ? 'Change this draft' : 'New class work'}</h2>
    {follows && <p className="cw-note">This starts with the questions from “{follows.title}”. Change the numbers and the wording, so that learners show they understand and not that they remember. Afterwards you can compare the two for the same learners.</p>}
    <label>Title<input maxLength={140} value={f.title} onChange={e => setF({ ...f, title: e.target.value })}/></label>
    <label>Topic<select value={f.topic} onChange={e => setF({ ...f, topic: e.target.value })}><option value="">No topic</option>{[...new Map(topics.map(t => [t.framework_id, t.framework])).entries()].map(([fw, name]) => <optgroup key={fw} label={name}>{topics.filter(t => t.framework_id === fw).map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}</select></label>
    <p className="cw-hint">{topics.length ? 'With a topic, the marks also count towards what each learner has shown on it, and in Class insights.' : 'No curriculum topics are published yet. You can still set work.'}</p>
    <label>What to read or do first<textarea rows={6} maxLength={20000} value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} placeholder="Notes, a worked example, or instructions"/></label>
    <h3>Links</h3>{links.length > 0 && <ul className="cw-found">{links.map((l, i) => <li key={i}><span>{l.title}<small>{l.url}</small></span><button type="button" className="text-button" aria-label={`Remove the link ${l.title}`} onClick={() => setLinks(links.filter((_, k) => k !== i))}>Remove</button></li>)}</ul>}
    {links.length < 6 && <div className="cw-row"><label>Link title<input maxLength={200} value={link.title} onChange={e => setLink({ ...link, title: e.target.value })}/></label><label>Address<input type="url" maxLength={2000} value={link.url} placeholder="https://" onChange={e => setLink({ ...link, url: e.target.value })}/></label><button type="button" className="button button-outline" onClick={addLink}>Add link</button></div>}
    <OfficialPicker full={links.length >= 6} onAdd={l => setLinks(x => (x.length < 6 && !x.some(y => y.url === l.url) ? [...x, l] : x))}/>
    <h3>Questions</h3>{qs.map((d, i) => <QuestionCard key={i} d={d} n={i + 1} onChange={x => setQs(qs.map((y, k) => (k === i ? x : y)))} onRemove={() => setQs(qs.filter((_, k) => k !== i))}/>)}
    {qs.length < 30 && <button type="button" className="button button-outline" onClick={() => setQs([...qs, blank(qs.at(-1)?.kind)])}><Plus size={15}/> Add a question</button>}
    {qs.length > 0 && <p className="cw-hint">{qs.length} of 30 questions, {total} marks. Choices and numbers are marked at once. You mark written answers.</p>}
    <h3>When</h3><div className="cw-row"><label>Opens<input type="datetime-local" value={opens} onChange={e => setOpens(e.target.value)}/></label><label>Hand in by<input type="datetime-local" value={closes} onChange={e => setCloses(e.target.value)}/></label>
      <label>Show answers and reasons<select value={f.show} onChange={e => setF({ ...f, show: e.target.value as Work['show_answers'] })}><option value="handed_in">As soon as each learner hands in</option><option value="closed">After it closes for everyone</option></select></label></div>
    {why && <p className="cw-alert" role="alert">{why}</p>}
    <div className="cw-actions"><button className="button button-dark" disabled={busy} onClick={() => void give()}>{busy ? 'Saving…' : `Set for ${className}`}</button><button className="button button-outline" disabled={busy} onClick={() => void draft()}>Save as a draft</button></div>
    <p className="cw-hint">Once set, the questions cannot be changed, because learners may have answered them.</p>
  </div>
}
