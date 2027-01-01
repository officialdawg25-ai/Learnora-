// The Source Intelligence Centre: which official sources are watched, what was found, and who approved it.
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import './sources.css'
import { call, HEALTH, hasArchive, JOB, KINDS, size, span, STATES, SUBJECTS, subject, grade, TYPES, pct, when, words, type Row } from './api'
import { Load, Pager, Tag, useAct, useRpc, type Ctx } from './parts'
import DocumentView from './DocumentView'

const TABS = ['Overview', 'Sources', 'Documents', 'Verification', 'Processing', 'Curriculum changes', 'Activity'] as const
type Tab = (typeof TABS)[number]
export default function SourceCentre({ onNotice }: { onNotice: (m: string) => void }) {
  const over = useRpc<Row>('leie_overview'), [tab, setTab] = useState<Tab>('Overview'), [doc, setDoc] = useState<{ id: string; version?: string } | null>(null)
  if (over.error && ['PGRST202', '42883'].includes(over.error.code)) return <div className="sic"><div className="sic-note"><h2>Not switched on yet</h2><p>The official source system has not been added to this database. No source is being watched, and no document has been retrieved.</p></div></div>
  const ctx: Ctx = { onNotice, manage: !!over.data?.can_manage, verify: !!over.data?.can_verify, open: (id, version) => { setDoc({ id, version }); window.scrollTo({ top: 0 }) }, refresh: () => void over.load() }
  return <div className="sic">
    <Load of={over}>
      <div className="sic-tabs" role="tablist" aria-label="Source Intelligence Centre" onKeyDown={e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const n = TABS[(TABS.indexOf(tab) + d + TABS.length) % TABS.length]; setTab(n); setDoc(null); document.getElementById('sic-tab-' + TABS.indexOf(n))?.focus() }}>
        {TABS.map((t, i) => <button key={t} id={'sic-tab-' + i} role="tab" aria-selected={tab === t} aria-controls="sic-panel" tabIndex={tab === t ? 0 : -1} onClick={() => { setTab(t); setDoc(null) }}>{t}{t === 'Verification' && over.data?.awaiting_verification > 0 ? <b> {over.data!.awaiting_verification}</b> : null}</button>)}
      </div>
      <div id="sic-panel" role="tabpanel" aria-labelledby={'sic-tab-' + TABS.indexOf(tab)}>
        {doc ? <DocumentView key={doc.id + (doc.version ?? '')} id={doc.id} version={doc.version} ctx={ctx} back={() => setDoc(null)}/>
          : tab === 'Overview' ? <Overview o={over.data!} go={setTab}/>
          : tab === 'Sources' ? <Sources ctx={ctx}/>
          : tab === 'Documents' ? <Documents key="all" ctx={ctx}/>
          : tab === 'Verification' ? <Documents key="check" ctx={ctx} checking/>
          : tab === 'Processing' ? <Processing ctx={ctx}/>
          : tab === 'Curriculum changes' ? <Changes ctx={ctx}/> : <Activity/>}
      </div>
    </Load>
  </div>
}

function Overview({ o, go }: { o: Row; go: (t: Tab) => void }) {
  const line = (n: number | string, label: string, tab: Tab) => <li><button onClick={() => go(tab)}><strong>{n}</strong><span>{label}</span></button></li>
  const main = (o.workers as Row[]).find(w => w.name === 'worker'), runner = (o.workers as Row[]).find(w => w.name === 'runner')
  return <>
    {!main ? <div className="sic-note"><h2>The source monitor has never run</h2><p>Sources are registered, but nothing has been checked or retrieved. Checks begin once the monitor is deployed and a source is switched on.</p></div>
      : !main.running && <div className="sic-note bad" role="alert"><h2>The source monitor has stopped</h2><p>It last reported on {when(main.last_seen_at)}. Published documents are not affected, but new ones will not be found.</p></div>}
    <ul className="sic-figures">
      {line(`${o.sources_connected} of ${o.sources_registered}`, 'sources connected in the last two checks', 'Sources')}
      {line(o.documents_published, 'documents published', 'Documents')}
      {line(o.awaiting_verification, 'waiting for a reviewer', 'Verification')}
      {line(o.new_publications_7d, 'new publications found in 7 days', 'Documents')}
      {line(o.changes_open, 'curriculum changes to review', 'Curriculum changes')}
      {line(o.jobs_failed, 'jobs stopped and need attention', 'Processing')}
    </ul>
    <dl className="sic-facts">
      <dt>Last successful check</dt><dd>{when(o.last_success_at)}</dd>
      <dt>Source monitor</dt><dd>{main ? `${main.running ? 'Running' : 'Stopped'}, last seen ${when(main.last_seen_at)}` : 'Never run'}</dd>
      <dt>Scanned pages and antivirus</dt><dd>{runner ? `${runner.running ? 'Running' : 'Late'}, last seen ${when(runner.last_seen_at)}` : 'Never run'}</dd>
      <dt>Queue</dt><dd>{o.jobs_running} running, {o.jobs_waiting} waiting</dd>
      <dt>Sources with problems</dt><dd>{o.connectors_failing}</dd>
    </dl>
  </>
}

const TERMS: [string, string][] = [['automated_access', 'Checking the website automatically'], ['download', 'Keeping a copy of the files'], ['internal_processing', 'Reading and indexing the text'], ['ai_grounding', 'Letting the AI quote the text'], ['learner_text', 'Showing the text to learners']]
const TERM: Record<string, string> = { unknown: 'Not known', permitted: 'Permitted', refused: 'Refused' }
function Sources({ ctx }: { ctx: Ctx }) {
  const q = useRpc<Row[]>('leie_sources')
  return <Load of={q}>{(q.data ?? []).map(s => <Source key={s.id} s={s} ctx={ctx} reload={() => { void q.load(); ctx.refresh() }}/>)}</Load>
}
function Source({ s, ctx, reload }: { s: Row; ctx: Ctx; reload: () => void }) {
  const { busy, act } = useAct(ctx.onNotice), [edit, setEdit] = useState(false), [terms, setTerms] = useState<Row>(s), [add, setAdd] = useState<Row | null>(null)
  return <section className="sic-source" aria-label={s.name}>
    <header><div><h2>{s.name}</h2><p>{s.role_note}</p></div><a href={s.homepage_url} target="_blank" rel="noopener noreferrer">Official website <ExternalLink size={13} aria-hidden/></a></header>
    {(s.connectors as Row[]).map(c => <div className="sic-line" key={c.id}>
      <div><strong>{c.name}</strong><small>{c.enabled ? `Checked every ${c.interval_minutes % 1440 ? Math.round(c.interval_minutes / 60) + ' hours' : c.interval_minutes / 1440 + (c.interval_minutes === 1440 ? ' day' : ' days')}` : 'Switched off'} · Last success: {when(c.last_success_at)} · {c.documents} documents</small>{c.last_error && <small className="sic-bad">{c.last_error}</small>}</div>
      <Tag value={c.health} text={HEALTH[c.health] ?? c.health}/>
      {ctx.manage && <div className="admin-actions">
        {c.kind !== 'manual' && <><button className="button button-outline small" disabled={busy} onClick={() => void act(async () => { await call('leie_save_connector', { p_connector: c.id, p_c: { enabled: !c.enabled } }); reload(); return c.enabled ? `${c.name} is switched off. Published documents stay.` : `${c.name} is switched on and will be checked next time the monitor runs.` })}>{c.enabled ? 'Switch off' : 'Switch on'}<span className="sic-hide"> {c.name}</span></button>
          <button className="button button-outline small" disabled={busy || !c.enabled} onClick={() => void act(async () => { await call('leie_sync_now', { p_connector: c.id }); reload(); return 'A check was added to the queue. Its result will show under Processing.' })}>Check now<span className="sic-hide"> {c.name}</span></button></>}
        <button className="button button-outline small" onClick={() => setAdd(add?.id === c.id ? null : { id: c.id, url: '', title: '' })}>Add a document<span className="sic-hide"> to {c.name}</span></button></div>}
      {add?.id === c.id && <form className="sic-form" onSubmit={e => { e.preventDefault(); void act(async () => { await call('leie_add_document', { p_connector: c.id, p_url: add!.url.trim(), p_title: add!.title }); setAdd(null); reload(); return 'Added. It will be retrieved and checked like any other document.' }) }}>
        <label>Address on {(c.allowed_hosts as string[]).join(' or ')}<input type="url" required value={add!.url} onChange={e => setAdd({ ...add!, url: e.target.value })}/></label><label>Title as published<input required maxLength={400} value={add!.title} onChange={e => setAdd({ ...add!, title: e.target.value })}/></label><button className="button button-dark small" disabled={busy}>Add it</button></form>}
    </div>)}
    <details className="sic-terms"><summary>Terms of use: {s.terms_reviewed_at ? `recorded ${when(s.terms_reviewed_at)} by ${s.terms_reviewer ?? 'a former administrator'}` : 'not reviewed yet'}</summary>
      {!s.terms_reviewed_at && <p className="form-hint">Until someone records what this institution permits, approved documents are listed as links only and the AI does not quote them.</p>}
      {edit ? <form className="sic-form" onSubmit={e => { e.preventDefault(); void act(async () => { const r = await call('leie_save_terms', { p_source: s.id, p_terms: Object.fromEntries([...TERMS.map(t => t[0]), 'needs_licence', 'terms_url', 'terms_note'].map(k => [k, terms[k]])) }); setEdit(false); reload(); return `Terms recorded. ${r.documents_updated} published documents were updated.` }) }}>
        {TERMS.map(([k, l]) => <label key={k}>{l}<select value={terms[k]} onChange={e => setTerms({ ...terms, [k]: e.target.value })}>{Object.entries(TERM).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>)}
        <label>Where the terms are published<input type="url" value={terms.terms_url ?? ''} onChange={e => setTerms({ ...terms, terms_url: e.target.value })}/></label>
        <label>What the terms or the written permission say<textarea required rows={3} maxLength={2000} value={terms.terms_note ?? ''} onChange={e => setTerms({ ...terms, terms_note: e.target.value })}/></label>
        <label className="sic-check"><input type="checkbox" checked={!!terms.needs_licence} onChange={e => setTerms({ ...terms, needs_licence: e.target.checked })}/> A licence agreement is needed</label>
        <div className="admin-actions"><button className="button button-dark small" disabled={busy}>Save terms</button><button type="button" className="text-button" onClick={() => { setEdit(false); setTerms(s) }}>Cancel</button></div></form>
        : <><dl className="sic-facts">{TERMS.map(([k, l]) => <div key={k}><dt>{l}</dt><dd><Tag value={s[k]} text={TERM[s[k]]}/></dd></div>)}</dl>{s.terms_note && <p>{s.terms_note}</p>}{ctx.manage && <button className="text-button" onClick={() => setEdit(true)}>Record terms<span className="sic-hide"> for {s.name}</span></button>}</>}
    </details>
  </section>
}

function Documents({ ctx, checking = false }: { ctx: Ctx; checking?: boolean }) {
  const [f, setF] = useState<Row>(checking ? { state: 'validation_pending' } : {}), [text, setText] = useState(''), [at, setAt] = useState(0), sources = useRpc<Row[]>('leie_sources'), q = useRpc<Row>('leie_documents', { p_filter: f, p_limit: 25, p_offset: at })
  const set = (k: string, v: string) => { setAt(0); setF(o => ({ ...o, [k]: v })) }
  const pick = (k: string, label: string, opts: [string, string][], all = 'All') => <label>{label}<select value={f[k] ?? ''} onChange={e => set(k, e.target.value)}><option value="">{all}</option>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  return <>
    <form className="sic-filters" role="search" onSubmit={e => { e.preventDefault(); set('q', text) }}>
      <label className="wide">Title or address<input type="search" value={text} onChange={e => { setText(e.target.value); if (!e.target.value) set('q', '') }}/></label>
      {pick('source', 'Source', (sources.data ?? []).map(s => [s.id, s.name]))}{pick('type', 'Type', Object.entries(TYPES))}{pick('subject', 'Subject', SUBJECTS.map(s => [s.code, s.name]))}
      {pick('grade', 'Grade', Array.from({ length: 13 }, (_, i) => [String(i), i ? 'Grade ' + i : 'Grade R']))}{pick('year', 'Year', Array.from({ length: new Date().getFullYear() - 2007 }, (_, i) => String(new Date().getFullYear() + 1 - i)).map(y => [y, y]))}
      {checking ? pick('state', 'Show', [['validation_pending', 'Waiting for a reviewer'], ['duplicate', 'Duplicates'], ['processing_failed', 'Processing failed'], ['rejected', 'Rejected']], 'Everything') : pick('state', 'Stage', Object.entries(STATES))}
      <button className="button button-outline small">Search</button>
    </form>
    <Load of={q}>{q.data?.total === 0 ? <p className="sic-empty">{Object.values(f).some(v => v && v !== 'validation_pending') ? 'No document matches these filters.' : checking ? 'Nothing is waiting for a reviewer.' : 'No document has been found yet.'}</p> : <>
      <div className="admin-table-wrap" tabIndex={0} role="region" aria-label="Documents"><table className="admin-table sic-table"><thead><tr><th>Document</th><th>Details</th>{checking ? <><th>Reading quality</th><th>Details confidence</th><th>Topic confidence</th><th>Flags</th></> : <th>Version</th>}<th>Stage</th></tr></thead><tbody>
        {(q.data?.rows as Row[] ?? []).map(d => <tr key={d.id}><td><button className="sic-title" onClick={() => ctx.open(d.id)}>{d.title}</button><small>{d.source}{d.missing_since ? ' · No longer listed by the source' : ''}</small></td>
          <td>{[TYPES[d.document_type], subject(d.subject_code), grade(d), d.academic_year, d.paper_number && 'Paper ' + d.paper_number].filter(Boolean).join(', ') || 'Not classified'}</td>
          {checking ? <><td>{pct(d.extraction_quality)}</td><td>{d.corrected ? 'Set by a person' : pct(d.classification_confidence)}</td><td>{pct(d.mapping_confidence)}</td><td>{[...(d.quality_flags as string[]).map(words), d.duplicate_of && 'duplicate'].filter(Boolean).join(', ') || 'None'}</td></> : <td>{d.version_no}</td>}
          <td><Tag value={d.state} text={STATES[d.state] ?? d.state}/>{d.failure_reason && <small className="sic-bad">{d.failure_reason}</small>}</td></tr>)}
      </tbody></table></div><Pager total={q.data?.total ?? 0} at={at} per={25} go={setAt}/></>}</Load>
  </>
}

function Processing({ ctx }: { ctx: Ctx }) {
  const [f, setF] = useState<Row>({}), [at, setAt] = useState(0), q = useRpc<Row>('leie_jobs', { p_filter: f, p_limit: 25, p_offset: at }), { busy, act } = useAct(ctx.onNotice), [shown, setShown] = useState('')
  const pick = (k: string, label: string, o: Record<string, string>) => <label>{label}<select value={f[k] ?? ''} onChange={e => { setAt(0); setF({ ...f, [k]: e.target.value }) }}><option value="">All</option>{Object.entries(o).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
  return <><div className="sic-filters">{pick('kind', 'Work', KINDS)}{pick('status', 'Status', JOB)}<button className="button button-outline small" onClick={() => void q.load()} disabled={q.loading}>Refresh</button></div>
    <Load of={q}>{q.data?.total === 0 ? <p className="sic-empty">No jobs{f.kind || f.status ? ' match these filters' : ' have run yet'}.</p> : <>{(q.data?.rows as Row[] ?? []).map(j => <article className="sic-line" key={j.id}>
      <div><strong>{KINDS[j.kind]}: {j.document ?? j.connector}</strong><small>{j.source} · {j.stage ? words(j.stage) + ' · ' : ''}Try {j.attempts} of {j.max_attempts} · {span(j.duration_ms)} · {j.finished_at ? 'Finished ' + when(j.finished_at) : j.status === 'failed' ? 'Next try ' + when(j.run_after) : 'Added ' + when(j.created_at)}</small>{j.failure_reason && <small className="sic-bad">{j.failure_reason}</small>}<small className="sic-id">Job {j.id}</small></div>
      <Tag value={j.status} text={JOB[j.status]}/>
      <div className="admin-actions"><button className="text-button" aria-expanded={shown === j.id} onClick={() => setShown(shown === j.id ? '' : j.id)}>Steps</button>{ctx.manage && ['failed', 'dead'].includes(j.status) && <button className="button button-outline small" disabled={busy} onClick={() => void act(async () => { await call('leie_retry_job', { p_job: j.id }); await q.load(); ctx.refresh(); return 'Added to the queue again.' })}>Try again</button>}</div>
      {shown === j.id && <Steps id={j.id}/>}
    </article>)}<Pager total={q.data?.total ?? 0} at={at} per={25} go={setAt}/></>}</Load></>
}
function Steps({ id }: { id: string }) { const q = useRpc<Row[]>('leie_job_history', { p_job: id }); return <div className="sic-form"><Load of={q}>{q.data?.length ? <ol className="sic-steps">{q.data.map(e => <li key={e.id}><time>{when(e.at)}</time> {e.message ?? words(e.event)}{e.to_state ? ` (${STATES[e.to_state] ?? e.to_state})` : ''}</li>)}</ol> : <p className="form-hint">No steps recorded.</p>}</Load></div> }

const EVENT: Record<string, string> = { revised: 'The document was revised', replacement: 'A later edition was published', missing_from_source: 'The source no longer lists it' }, WEIGHT: Record<string, string> = { critical: 'Critical', important: 'Important', notice: 'Notice', info: 'For information' }
function Changes({ ctx }: { ctx: Ctx }) {
  const [status, setStatus] = useState('open'), [at, setAt] = useState(0), q = useRpc<Row>('leie_changes', { p_status: status, p_limit: 25, p_offset: at })
  return <><div className="sic-filters"><label>Show<select value={status} onChange={e => { setAt(0); setStatus(e.target.value) }}><option value="open">To review</option><option value="reviewed">Reviewed</option><option value="dismissed">Dismissed</option></select></label></div>
    <Load of={q}>{q.data?.total === 0 ? <p className="sic-empty">{status === 'open' ? 'No change is waiting for review.' : 'None.'}</p> : <>{(q.data?.rows as Row[] ?? []).map(c => <Change key={c.id} c={c} ctx={ctx} reload={() => { void q.load(); ctx.refresh() }}/>)}<Pager total={q.data?.total ?? 0} at={at} per={25} go={setAt}/></>}</Load></>
}
function Change({ c, ctx, reload }: { c: Row; ctx: Ctx; reload: () => void }) {
  const [note, setNote] = useState(''), { busy, act } = useAct(ctx.onNotice), a = c.affected ?? {}, list = (x: unknown) => Array.isArray(x) && x.length ? x.join(', ') : null
  const facts = [['Subject', a.subject], ['Grades', list(a.grades)], ['Topics', list(a.topics)], ['Learnora material', [[a.lessons, 'lessons'], [a.practice_questions, 'practice questions'], [a.exam_questions, 'exam questions'], [a.frameworks, 'curriculum frameworks'], [a.ai_answers_citing, 'AI answers that used it']].filter(([n]) => Number(n) > 0).map(([n, w]) => `${n} ${w}`).join(', ')]].filter(([, v]) => v)
  const decide = (dismiss: boolean) => void act(async () => { await call('leie_review_change', { p_change: c.id, p_dismiss: dismiss, p_note: note }); reload(); return 'Your decision was recorded.' })
  return <article className="sic-line sic-change"><div><strong>{c.title ?? c.source}</strong><small>{c.source} · {EVENT[c.event_type] ?? words(c.event_type)} · {when(c.created_at)}</small><p>{c.summary}</p>{facts.length > 0 && <dl className="sic-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}{c.review_note && <small>{c.reviewer ?? 'A reviewer'}: {c.review_note}</small>}</div>
    <Tag value={c.severity} text={WEIGHT[c.severity]}/>
    <div className="admin-actions">{c.document_id && <button className="button button-outline small" onClick={() => ctx.open(c.document_id, c.version_id ?? undefined)}>Compare and decide</button>}</div>
    {c.status === 'open' && ctx.verify && <div className="sic-form"><label>What you decided<input value={note} maxLength={2000} onChange={e => setNote(e.target.value)}/></label><div className="admin-actions"><button className="button button-outline small" disabled={busy || !note.trim()} onClick={() => decide(false)}>Mark reviewed</button><button className="text-button" disabled={busy || !note.trim()} onClick={() => decide(true)}>Dismiss</button></div></div>}
  </article>
}

function Activity() {
  const [days, setDays] = useState(30), q = useRpc<Row>('leie_activity', { p_days: days }), a = q.data
  return <><div className="sic-filters"><label>Period<select value={days} onChange={e => setDays(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option><option value={365}>1 year</option></select></label></div>
    <Load of={q}>{a && <><dl className="sic-facts">
      {([['Source checks', a.checks], ['Files retrieved', a.retrievals], ['Documents read and classified', a.processed], ['Files stored now', size(a.bytes_stored)], ['Passages in the search index now', a.passages_indexed], ['Of those, ready for meaning search', a.passages_with_meaning_search], ['Passages prepared by the AI service', a.embeddings_made], ['AI questions that searched official sources', a.ai_lookups], ['Of those, answered with a source', a.ai_lookups_with_sources]] as [string, unknown][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}
      <div><dt>Jobs that stopped</dt><dd>{a.failures.length ? a.failures.map((f: Row) => `${words(f.class) || 'unknown'}: ${f.count}`).join(', ') : 'None'}</dd></div></dl>
      <p className="form-hint">Costs are not shown, because Learnora does not receive the providers' bills. These counts are the usage they charge for.</p>
      <h2 className="sic-h">Decisions and changes</h2>{a.decisions.length ? <ol className="sic-steps">{a.decisions.map((d: Row, i: number) => <li key={i}><time>{when(d.at)}</time> {d.by ?? 'An administrator'}: {words(d.action).replaceAll('.', ', ')}{d.details?.title ? `, ${d.details.title}` : ''}</li>)}</ol> : <p className="sic-empty">No decisions in this period.</p>}</>}</Load>
    {!hasArchive && <p className="form-hint">Stored originals can be opened here once the source monitor's address is set.</p>}</>
}
