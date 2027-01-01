import { useState } from 'react'
import { ArrowLeft, Download, ExternalLink } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { call, grade, hasArchive, original, pct, SESSIONS, size, STATES, SUBJECTS, subject, TYPES, when, words, type Row } from './api'
import { Load, Tag, useAct, useRpc, type Ctx } from './parts'

const FIELDS = ['document_type', 'subject_code', 'grade_min', 'grade_max', 'academic_year', 'exam_session', 'paper_number', 'language_code', 'curriculum_version']
export default function DocumentView({ id, version, ctx, back }: { id: string; version?: string; ctx: Ctx; back: () => void }) {
  const q = useRpc<Row>('leie_document', { p_document: id, p_version: version ?? null })
  return <div className="sic-doc"><button className="text-button" onClick={back}><ArrowLeft size={15} aria-hidden/> Back to the list</button><Load of={q}>{q.data && <Body key={q.data.version.id + q.data.version.updated_at} d={q.data} ctx={ctx} reload={async () => { await q.load(); ctx.refresh() }}/>}</Load></div>
}
function Body({ d, ctx, reload }: { d: Row; ctx: Ctx; reload: () => Promise<void> }) {
  const v: Row = d.version, doc: Row = d.document, { busy, act } = useAct(ctx.onNotice), prev = (d.versions as Row[]).find(x => x.version_no === v.version_no - 1)
  return <>
    <header className="sic-head"><div><h2>{doc.title}</h2><p>{d.source.authority} · Version {v.version_no}</p></div><Tag value={v.state} text={STATES[v.state] ?? v.state}/></header>
    {v.failure_reason && <div className="sic-note bad"><p>{v.failure_reason}</p></div>}
    <div className="admin-actions"><a className="button button-outline small" href={doc.url} target="_blank" rel="noopener noreferrer">Open at the institution <ExternalLink size={13} aria-hidden/></a>
      {hasArchive && v.original_key && <button className="button button-outline small" disabled={busy} onClick={() => void act(() => original(v.id))}><Download size={13} aria-hidden/> Download the stored original</button>}</div>
    <div className="sic-split"><div>
      <h3>Text, as read from the file</h3><Passages version={v.id} first={d.passages} total={d.passage_count}/>
      {prev && <Compare from={prev.id} to={v.id} label={`version ${prev.version_no}`}/>}{v.replaces_version_id && <Compare from={v.replaces_version_id} to={v.id} label="the previous edition"/>}
    </div><aside>
      <Decide d={d} ctx={ctx} reload={reload}/>
      <h3>Details</h3><Details v={v} ctx={ctx} reload={reload}/>
      <h3>Reading and safety</h3><dl className="sic-facts">
        {([['Reading quality', pct(v.extraction_quality)], ['Topic confidence', pct(v.mapping_confidence)], ['Flags', (v.quality_flags as string[]).map(words).join(', ') || 'None'], ['Safety check', v.safety_scan ? (v.safety_scan.safe ? 'Passed' : 'Failed') : 'Not run yet'], ['Antivirus', v.antivirus ? (v.antivirus.clean ? 'Clean' : 'Found: ' + v.antivirus.signature) : 'Not run yet'], ['Retrieved', when(v.retrieved_at)], ['Size', size(v.byte_size)], ['Pages', v.page_count ?? 'Unknown'], ['Approved', v.approved_at ? `${when(v.approved_at)} by ${v.approved_by_name ?? 'a former reviewer'}` : 'No']] as [string, string][]).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}
        {v.sha256 && <div><dt>Fingerprint (SHA-256)</dt><dd className="sic-id">{v.sha256}</dd></div>}</dl>
      <Pairs d={d} ctx={ctx} reload={reload}/>
    </aside></div>
    <Topics d={d} ctx={ctx} reload={reload}/>
    {d.requirements.length > 0 && <details><summary>Requirements found in the text ({d.requirements.length}{d.requirements.length === 100 ? ' shown' : ''})</summary><ul className="sic-steps">{(d.requirements as Row[]).map((r, i) => <li key={i}>{r.page ? <time>Page {r.page}</time> : null} {r.statement}</li>)}</ul></details>}
    <details><summary>Versions ({d.versions.length})</summary><ul className="sic-steps">{(d.versions as Row[]).map(x => <li key={x.id}><button className="text-button" disabled={x.id === v.id} onClick={() => ctx.open(doc.id, x.id)}>Version {x.version_no}</button> {STATES[x.state]}, retrieved {when(x.retrieved_at)}</li>)}</ul></details>
    <details><summary>History</summary><ol className="sic-steps">{(d.decisions as Row[]).map((x, i) => <li key={'d' + i}><time>{when(x.at)}</time> {x.by ?? 'A reviewer'}: {words(x.decision)}{x.note ? `. ${x.note}` : ''}</li>)}{(d.history as Row[]).map(e => <li key={e.id}><time>{when(e.at)}</time> {e.message ?? words(e.event)}{e.to_state ? ` (${STATES[e.to_state] ?? e.to_state})` : ''}</li>)}</ol></details>
  </>
}
function Passages({ version, first, total }: { version: string; first: Row[]; total: number }) {
  const [list, setList] = useState(first), [error, setError] = useState('')
  if (!total) return <p className="sic-empty">No text has been read from this file.</p>
  return <div className="sic-text">{list.map(p => <section key={p.id}><small>{[p.page_from && (p.page_to > p.page_from ? `Pages ${p.page_from} to ${p.page_to}` : 'Page ' + p.page_from), p.section_path].filter(Boolean).join(' · ')}</small><p>{p.content}</p></section>)}
    {list.length < total && <button className="button button-outline small" onClick={async () => { try { const more = await call<Row[]>('leie_passages', { p_version: version, p_offset: list.length, p_limit: 20 }); setList(l => [...l, ...more]); setError('') } catch (e) { setError((e as Error).message) } }}>Show more ({list.length} of {total})</button>}{error && <p role="alert" className="sic-bad">{error}</p>}</div>
}
function Compare({ from, to, label }: { from: string; to: string; label: string }) {
  const [on, setOn] = useState(false)
  return <><button className="button button-outline small" aria-expanded={on} onClick={() => setOn(!on)}>Compare with {label}</button>{on && <Diff from={from} to={to}/>}</>
}
function Diff({ from, to }: { from: string; to: string }) {
  const q = useRpc<Row>('leie_compare', { p_from: from, p_to: to }), d = q.data, mod = (d?.details?.requirements?.modified ?? []) as Row[]
  const part = (title: string, rows: Row[], cls: string) => <><h4>{title} ({rows.length}{rows.length === 100 ? ' shown' : ''})</h4>{rows.length ? rows.map((r, i) => <p key={i} className={cls}><small>{[r.page && 'Page ' + r.page, r.section].filter(Boolean).join(' · ')}</small>{r.content}</p>) : <p className="form-hint">None.</p>}</>
  return <Load of={q}>{d && <div className="sic-diff">{mod.length > 0 && <><h4>Requirements reworded ({mod.length})</h4>{mod.map((m, i) => <div key={i}><p className="out"><small>Before</small>{m.before}</p><p className="in"><small>Now</small>{m.after}</p></div>)}</>}{part('Text only in this version', d.added, 'in')}{part('Text no longer present', d.removed, 'out')}</div>}</Load>
}
function Decide({ d, ctx, reload }: { d: Row; ctx: Ctx; reload: () => Promise<void> }) {
  const v: Row = d.version, [note, setNote] = useState(''), [ack, setAck] = useState(false), [replace, setReplace] = useState(false), { busy, act } = useAct(ctx.onNotice), cautions = d.cautions as string[]
  const go = (decision: string) => void act(async () => {
    const r = await call<Row>('leie_decide_version', { p_version: v.id, p_decision: decision, p_note: note || null, p_acknowledged: ack, p_replace_previous: replace })
    await reload()
    return r.status === 'needs_acknowledgement' ? 'Not approved yet: read the cautions first. ' + r.cautions.join(' ') : decision === 'approve' ? (r.text_access === 'link_only' ? 'Approved and listed as a link. The recorded terms do not permit using its text.' : 'Approved and published. The AI can now quote it.') : decision === 'withdraw' ? 'Withdrawn. It is no longer shown or quoted.' : 'Your decision was recorded.'
  })
  if (!ctx.verify || !['validation_pending', 'published', 'rejected', 'processing_failed'].includes(v.state)) return null
  const pending = v.state === 'validation_pending', careful = cautions.length > 0
  return <section className="sic-decide" aria-label="Decision"><h3>{pending ? 'Your decision' : 'Change the decision'}</h3>
    {pending && <p className="form-hint">Compare the text with the original before approving. {d.source.ai_grounding === 'permitted' && d.source.internal_processing === 'permitted' ? 'Approving lets the AI quote it.' : 'Approving lists it as a link, because the source\'s terms do not yet permit using its text.'}</p>}
    {pending && careful && <><ul>{cautions.map(c => <li key={c}>{c}</li>)}</ul><label className="sic-check"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)}/> I have read these and checked the original</label></>}
    {pending && v.replaces_version_id && <label className="sic-check"><input type="checkbox" checked={replace} onChange={e => setReplace(e.target.checked)}/> This replaces the previous edition</label>}
    <label>{pending ? (careful ? 'What you checked, or why you reject it' : 'Note (needed to reject)') : 'Reason'}<textarea rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)}/></label>
    <div className="admin-actions">{pending && <button className="button button-dark small" disabled={busy || (careful && (!ack || !note.trim()))} onClick={() => go('approve')}>Approve</button>}
      {['validation_pending', 'processing_failed'].includes(v.state) && <button className="button button-outline small" disabled={busy || !note.trim()} onClick={() => go('reject')}>Reject</button>}
      {v.state === 'published' && <button className="button button-outline small" disabled={busy || !note.trim()} onClick={() => go('withdraw')}>Withdraw</button>}
      {v.state === 'rejected' && <button className="button button-outline small" disabled={busy || !note.trim()} onClick={() => go('reopen')}>Reopen</button>}</div></section>
}
function Details({ v, ctx, reload }: { v: Row; ctx: Ctx; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState(false), [f, setF] = useState<Row>(v), [note, setNote] = useState(''), { busy, act } = useAct(ctx.onNotice), set = (k: string) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const pick = (k: string, label: string, o: [string, string][]) => <label>{label}<select value={f[k] ?? ''} onChange={set(k)}><option value="">Not stated</option>{o.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>, grades = Array.from({ length: 13 }, (_, i): [string, string] => [String(i), i ? 'Grade ' + i : 'Grade R'])
  if (!edit) return <><dl className="sic-facts">{([['Type', TYPES[v.document_type]], ['Subject', subject(v.subject_code)], ['Grade', grade(v)], ['Year', v.academic_year], ['Session', SESSIONS[v.exam_session]], ['Paper', v.paper_number], ['Language', v.language_code], ['Curriculum version', v.curriculum_version]] as [string, unknown][]).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x == null || x === '' ? 'Not stated' : String(x)}</dd></div>)}<div><dt>Set by</dt><dd>{v.classified_by ? 'A reviewer' : `The system, ${pct(v.classification_confidence)} confident`}</dd></div></dl>
    {ctx.verify && v.state === 'validation_pending' && <button className="text-button" onClick={() => setEdit(true)}>Correct the details</button>}</>
  return <form className="sic-form" onSubmit={e => { e.preventDefault(); void act(async () => { await call('leie_correct_classification', { p_version: v.id, p_c: Object.fromEntries(FIELDS.map(k => [k, f[k] == null ? '' : String(f[k])])), p_note: note }); await reload(); return 'The details were corrected.' }) }}>
    {pick('document_type', 'Type', Object.entries(TYPES))}{pick('subject_code', 'Subject', SUBJECTS.map(s => [s.code, s.name]))}{pick('grade_min', 'From grade', grades)}{pick('grade_max', 'To grade', grades)}<label>Year<input type="number" min={1990} max={2100} value={f.academic_year ?? ''} onChange={set('academic_year')}/></label>{pick('exam_session', 'Session', Object.entries(SESSIONS))}{pick('paper_number', 'Paper', ['1', '2', '3', '4'].map(n => [n, n]))}<label>Language code<input pattern="[a-z]{2,3}(-[a-z]{2,3})?" value={f.language_code ?? ''} onChange={set('language_code')}/></label><label>Curriculum version<input maxLength={60} value={f.curriculum_version ?? ''} onChange={set('curriculum_version')}/></label><label>Why<input maxLength={500} value={note} onChange={e => setNote(e.target.value)}/></label>
    <div className="admin-actions"><button className="button button-dark small" disabled={busy}>Save details</button><button type="button" className="text-button" onClick={() => setEdit(false)}>Cancel</button></div></form>
}
function Pairs({ d, ctx, reload }: { d: Row; ctx: Ctx; reload: () => Promise<void> }) {
  const v: Row = d.version, { busy, act } = useAct(ctx.onNotice), [found, setFound] = useState<Row[] | null>(null), memo = v.document_type === 'memorandum'
  if (!memo && v.document_type !== 'question_paper') return null
  const decide = (paper: string, m: string, yes: boolean) => void act(async () => { await call('leie_decide_memo', { p_paper: paper, p_memo: m, p_confirm: yes }); await reload(); return yes ? 'The paper and its memorandum are paired.' : 'This pairing was refused.' }), other = memo ? 'question paper' : 'memorandum'
  return <><h3>{memo ? 'Question paper' : 'Memorandum'}</h3>{d.memos.length === 0 && <p className="form-hint">No matching {other} has been found.</p>}{(d.memos as Row[]).map(m => <div className="sic-pair" key={m.paper_version_id + m.memo_version_id}><strong>{(memo ? m.paper : m.memo)?.title}</strong> <Tag value={m.status} text={m.status === 'confirmed' ? 'Confirmed' : m.status === 'rejected' ? 'Refused' : 'Suggested'}/>{ctx.verify && m.status !== 'confirmed' && <div className="admin-actions"><button className="button button-outline small" disabled={busy} onClick={() => decide(m.paper_version_id, m.memo_version_id, true)}>They belong together</button>{m.status === 'proposed' && <button className="text-button" disabled={busy} onClick={() => decide(m.paper_version_id, m.memo_version_id, false)}>They do not</button>}</div>}</div>)}
    {ctx.verify && d.memos.length === 0 && <button className="text-button" disabled={busy} onClick={() => void act(async () => { const r = await call<Row>('leie_documents', { p_filter: { type: memo ? 'question_paper' : 'memorandum', subject: v.subject_code ?? '', year: v.academic_year ? String(v.academic_year) : '' }, p_limit: 20 }); setFound(r.rows) })}>Look for a {other}</button>}
    {found && (found.length ? <ul className="sic-steps">{found.map(x => <li key={x.id}>{x.title} <button className="text-button" disabled={busy} onClick={() => memo ? decide(x.version_id, v.id, true) : decide(v.id, x.version_id, true)}>Pair</button></li>)}</ul> : <p className="form-hint">None with the same subject and year.</p>)}</>
}
function Topics({ d, ctx, reload }: { d: Row; ctx: Ctx; reload: () => Promise<void> }) {
  const v: Row = d.version, { busy, act } = useAct(ctx.onNotice), [link, setLink] = useState(''), [term, setTerm] = useState(''), [hits, setHits] = useState<Row[]>([])
  if (!d.mappings.length) return null
  const decide = (id: string, yes: boolean, competency: string | null = null) => void act(async () => { await call('leie_decide_mapping', { p_mapping: id, p_confirm: yes, p_competency: competency }); setLink(''); await reload() })
  return <details open={v.state === 'validation_pending'}><summary>Topics ({d.mappings.length}{d.mappings.length === 200 ? ' shown' : ''})</summary><p className="form-hint">Headings and topics the system suggests. Only confirmed topics are used in citations and curriculum drafts.</p>
    {(d.mappings as Row[]).map(m => <div className="sic-line" key={m.id}><div><strong>{m.topic_label}</strong><small>{[m.page && 'Page ' + m.page, m.confidence != null && pct(m.confidence) + ' confident', m.competency && 'Learnora topic: ' + m.competency].filter(Boolean).join(' · ')}</small></div><Tag value={m.status} text={m.status === 'confirmed' ? 'Confirmed' : m.status === 'rejected' ? 'Refused' : 'Suggested'}/>
      {ctx.verify && <div className="admin-actions">{m.status !== 'confirmed' && <button className="button button-outline small" disabled={busy} onClick={() => decide(m.id, true)}>Confirm<span className="sic-hide"> {m.topic_label}</span></button>}{m.status !== 'rejected' && <button className="text-button" disabled={busy} onClick={() => decide(m.id, false)}>Refuse<span className="sic-hide"> {m.topic_label}</span></button>}<button className="text-button" onClick={() => { setLink(link === m.id ? '' : m.id); setTerm(m.topic_label); setHits([]) }}>Link to a Learnora topic</button></div>}
      {link === m.id && <form className="sic-form" onSubmit={e => { e.preventDefault(); void act(async () => { const { data, error } = await supabase!.from('competencies').select('id,title').ilike('title', `%${term.replace(/[%_\\]/g, '\\$&')}%`).limit(10); if (error) throw error; setHits(data ?? []); if (!data?.length) return 'No Learnora topic has that wording.' }) }}><label>Topic name<input required value={term} onChange={e => setTerm(e.target.value)}/></label><button className="button button-outline small" disabled={busy}>Find</button>{hits.map(h => <button type="button" className="text-button" key={h.id} onClick={() => decide(m.id, true, h.id)}>{h.title}</button>)}</form>}
    </div>)}
    {ctx.verify && v.state === 'published' && ['curriculum_statement', 'curriculum_policy', 'curriculum_amendment'].includes(v.document_type) && <button className="button button-outline small" disabled={busy} onClick={() => void act(async () => { const r = await call<Row>('leie_draft_framework', { p_version: v.id }); return `A draft framework with ${r.competencies} topics is waiting under Review queues, in the curriculum section.` })}>Make a draft framework from confirmed topics</button>}
  </details>
}
