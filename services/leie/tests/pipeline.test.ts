// The whole pipeline on a real database, with a pretend website. All content here is artificial test data.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { hurry, drain, LeieError, ports, Site, testDb, type TestDb } from './support/db.ts'
import { makePdf } from './support/files.ts'
import { SUBJECTS } from '../engine/subjects.ts'
import { runStep } from '../engine/run.ts'
import type { Job } from '../engine/types.ts'

let t: TestDb, site: Site, p: ReturnType<typeof ports>, owner: Awaited<ReturnType<TestDb['person']>>, learner: typeof owner, viewer: typeof owner, manager: typeof owner, connector: string, source: string
const PAGE = '/papers', vec = (text: string) => { const v = new Array(1024).fill(0.001); for (const w of text.toLowerCase().match(/[a-z]{4,}/g) ?? []) { let h = 7; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 1021; v[h] += 1 } return v }
const guide = (marks: string, extra: string[] = [], id = 'a') => makePdf([
  [{ t: 'MATHEMATICS', size: 20, bold: true }, 'EXAMINATION GUIDELINES', 'GRADE 12', 'TEST FIXTURE 2023, NOT AN OFFICIAL DOCUMENT'],
  [{ t: '1. Exponential functions', size: 16, bold: true }, 'Learners must be able to sketch the graph of an exponential function and describe its asymptote.', `The examination for Paper 1 will count ${marks} marks.`, ...extra],
  [{ t: '2. Trigonometry', size: 16, bold: true }, 'Learners must be able to prove and use the sine rule.']], { id })
const exam = (kind: string, year: number, id: string) => makePdf([['NATIONAL SENIOR CERTIFICATE', 'GRADE 12', 'MATHEMATICS P1', `NOVEMBER ${year}`, kind, 'TEST FIXTURE, NOT AN OFFICIAL PAPER'], ['QUESTION 1', '1.1 Solve for x: x + 2 = 5']], { id })
const list = (links: [string, string][]) => ({ body: `<h1>November 2023 NSC Examination Papers</h1><ul>${links.map(([u, n]) => `<li><a href="${u}">${n}</a></li>`).join('')}</ul>` })
const doc = async (title: string) => (await owner.rpc('leie_documents', { p_filter: { q: title } })).rows[0]
const sync = async () => { await owner.rpc('leie_sync_now', { p_connector: connector }); return drain(t, p) }
const recheck = () => t.db.query(`update public.source_documents set next_check_at = now()`)

before(async () => {
  t = await testDb('leie_pipeline'); site = new Site(); p = ports(t, site, { embed: { model: 'test-model', run: async x => x.map(vec) } })
  owner = await t.person('platform_owner'); learner = await t.person(null); viewer = await t.person('platform_admin', ['sources:view']); manager = await t.person('platform_admin', ['sources:manage'])
  await t.db.query(`update public.source_connectors set enabled = false`)
  source = (await t.db.query(`insert into public.education_sources(code, name, authority, role_note, homepage_url, attribution) values ('test-source', 'Test source', 'Test authority', 'For tests', 'https://www.source.test/', 'Test attribution') returning id`)).rows[0].id
  connector = (await t.db.query(`insert into public.source_connectors(source_id, code, name, kind, entry_urls, allowed_hosts, enabled, next_check_at) values ($1, 'test-connector', 'Test connector', 'html_index', '{https://www.source.test/papers}', '{www.source.test}', true, now() + interval '1 day') returning id`, [source])).rows[0].id
  site.set(PAGE, list([['/guide.pdf', 'Mathematics Examination Guidelines Grade 12 2023'], ['/p1.pdf', 'Mathematics P1 (English)'], ['/memo.pdf', 'Mathematics P1 Memo (English)'], ['/old.pdf', 'Mathematics P1 Memo November 2022']]))
  site.set('/guide.pdf', { body: guide('150'), type: 'application/pdf', headers: { etag: '"g1"' } }); site.set('/p1.pdf', { body: exam('QUESTION PAPER', 2023, 'p'), type: 'application/pdf' })
  site.set('/memo.pdf', { body: exam('MARKING GUIDELINES', 2023, 'm'), type: 'application/pdf' }); site.set('/old.pdf', { body: exam('MARKING GUIDELINES', 2022, 'o'), type: 'application/pdf' })
})
after(() => t.close())

test('the subject list in the database is the one the engine uses', async () => {
  const r = (await t.db.query('select code, name, aliases, grade_min, grade_max from public.curriculum_subjects order by code')).rows
  assert.deepEqual(r, [...SUBJECTS].sort((a, b) => a.code < b.code ? -1 : 1).map(s => ({ code: s.code, name: s.name, aliases: s.aliases, grade_min: s.min, grade_max: s.max })))
})
test('every registered source starts unchecked and switched off, with no permission assumed', async () => {
  const r = (await owner.rpc('leie_sources')).filter((s: any) => s.code !== 'test-source'); assert.equal(r.length, 6)
  for (const s of r) { assert.notEqual(s.ai_grounding, 'permitted'); assert.equal(s.terms_reviewed_at, null); for (const c of s.connectors) { assert.equal(c.health, 'never_checked'); assert.equal(c.enabled, false) } }
  const o = await owner.rpc('leie_overview'); assert.equal(o.sources_connected, 0); assert.deepEqual(o.workers, []); assert.equal(o.last_success_at, null)
})

test('a document goes from found to waiting for a person, and no further on its own', async () => {
  const ran = await sync(); assert.deepEqual([...new Set(ran.map(r => r.result))].sort(), ['failed', 'succeeded'], 'only the antivirus jobs fail: this worker has none'); assert.ok(ran.filter(r => r.result === 'failed').every(r => r.kind === 'antivirus'))
  const d = await doc('Examination Guidelines'); assert.equal(d.state, 'validation_pending'); assert.deepEqual([d.document_type, d.subject_code, d.grade_min, d.grade_max, d.academic_year], ['exam_guideline', 'mathematics', 12, 12, 2023])
  const full = await owner.rpc('leie_document', { p_document: d.id }); assert.deepEqual(full.history.filter((h: any) => h.event === 'state').map((h: any) => h.to_state), ['discovered', 'retrieval_pending', 'downloaded', 'quarantined', 'scanned', 'extracted', 'classified', 'curriculum_mapped', 'validation_pending'])
  assert.match(full.version.sha256, /^[0-9a-f]{64}$/); assert.equal(p.store.has(full.version.original_key), true); assert.equal(full.version.original_filename, 'guide.pdf'); assert.equal(full.version.page_count, 3)
  assert.ok(full.mappings.some((m: any) => m.topic_label === 'Exponential functions' && m.page === 2 && m.status === 'proposed')); assert.ok(full.requirements.some((r: any) => r.kind === 'learning_outcome' && r.page === 2))
  assert.equal((await t.db.query(`select count(*)::int n from public.knowledge_chunks c join public.knowledge_sources s on s.id = c.source_id where s.document_version_id is not null`)).rows[0].n, 0)
  assert.deepEqual(await t.service('search_official_knowledge', { p_query: 'exponential function asymptote' }), [])
  const o = await owner.rpc('leie_overview'); assert.equal(o.awaiting_verification, 4); assert.equal(o.documents_published, 0); assert.ok(o.last_success_at); assert.equal(o.workers.length, 1)
})
test('a memorandum is offered only for the paper it matches, and only a person confirms it', async () => {
  const rows = (await owner.rpc('leie_documents', {})).rows, paper = rows.find((r: any) => r.document_type === 'question_paper'), memo = rows.find((r: any) => r.document_type === 'memorandum' && r.academic_year === 2023), old = rows.find((r: any) => r.academic_year === 2022)
  const m = (await owner.rpc('leie_document', { p_document: paper.id })).memos; assert.equal(m.length, 1); assert.equal(m[0].memo_version_id, memo.version_id); assert.equal(m[0].status, 'proposed')
  await assert.rejects(owner.rpc('leie_decide_memo', { p_paper: paper.version_id, p_memo: old.version_id, p_confirm: true }), /same on both/); await owner.rpc('leie_decide_memo', { p_paper: paper.version_id, p_memo: memo.version_id, p_confirm: true })
})
test('only the right people can look, run or decide', async () => {
  const d = await doc('Examination Guidelines'), no = /permission/
  for (const f of ['leie_overview', 'leie_sources', 'leie_documents', 'leie_jobs', 'leie_changes', 'leie_activity']) await assert.rejects(learner.rpc(f), no, f)
  await viewer.rpc('leie_overview'); await assert.rejects(viewer.rpc('leie_sync_now', { p_connector: connector }), no); await assert.rejects(manager.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'x' }), no); await assert.rejects(viewer.rpc('leie_save_terms', { p_source: source, p_terms: {} }), no)
  for (const f of ['leie_claim_jobs', 'leie_save_scan', 'search_official_knowledge', 'leie_save_discovery', 'leie_log_access']) { const ok = (await t.db.query(`select bool_or(has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')) b from pg_proc p where proname = $1`, [f])).rows[0].b; assert.equal(ok, false, f) }
  for (const q of ['select * from public.document_passages', 'select * from public.document_versions', 'select * from public.ingestion_events', 'update public.education_sources set ai_grounding = \'permitted\'', 'delete from public.content_verifications']) { await t.db.query('begin'); await t.db.query(`select set_config('request.jwt.claim.sub', '${learner.id}', true)`); await t.db.query('set local role authenticated'); await assert.rejects(t.db.query(q), /permission denied/, q); await t.db.query('rollback') }
  await t.db.query('begin'); await t.db.query('set local role service_role'); await assert.rejects(t.db.query(`update public.document_versions set state = 'published'`), /permission denied/); await t.db.query('rollback')
  await assert.rejects(t.db.query(`update public.ingestion_events set message = 'x'`), /cannot be changed/); await assert.rejects(t.db.query(`update public.document_versions set state = 'published' where id = $1`, [d.version_id]), /approved/)
})
test('approving needs the cautions to be read, and without recorded terms only the link is published', async () => {
  const d = await doc('Examination Guidelines'), ask = await owner.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'approve' }); assert.equal(ask.status, 'needs_acknowledgement'); assert.ok(ask.cautions.some((c: string) => c.includes('antivirus')))
  assert.equal((await doc('Examination Guidelines')).state, 'validation_pending'); await assert.rejects(owner.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'approve', p_acknowledged: true }), /what you checked/)
  const r = await owner.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'Compared with the original.' }); assert.deepEqual(r, { status: 'published', text_access: 'link_only' })
  assert.deepEqual(await t.service('search_official_knowledge', { p_query: 'exponential function asymptote' }), []); const lib = await learner.rpc('official_library', { p_filter: { subject: 'mathematics', grade: 12 } }); assert.equal(lib.total, 1); assert.equal(lib.rows[0].url, 'https://www.source.test/guide.pdf')
})
test('once the terms permit it, the text is found by words and by meaning, with its page', async () => {
  await assert.rejects(manager.rpc('leie_save_terms', { p_source: source, p_terms: { automated_access: 'permitted' } }), /permission is stated/)
  const terms = { automated_access: 'permitted', download: 'permitted', internal_processing: 'permitted', ai_grounding: 'permitted', learner_text: 'refused', terms_note: 'Test terms' }; assert.equal((await manager.rpc('leie_save_terms', { p_source: source, p_terms: terms })).documents_updated, 1)
  await drain(t, p, ['embed'])
  const q = 'How do I sketch an exponential function and its asymptote?', find = (a: Record<string, unknown> = {}) => t.service('search_official_knowledge', { p_query: q, p_embedding: JSON.stringify(vec(q)), ...a }); const r = await find({ p_subject: 'mathematics', p_grade: 12 })
  assert.match(r[0].content, /asymptote/); assert.equal(r[0].page_from, 2); assert.equal(r[0].institution, 'Test authority'); assert.equal(r[0].status, 'published'); assert.equal(r[0].url, 'https://www.source.test/guide.pdf'); assert.ok(r[0].similarity > 0); assert.equal(r[0].by_words, true)
  assert.deepEqual(await find({ p_subject: 'history' }), []); assert.deepEqual(await find({ p_grade: 10 }), []); assert.deepEqual(await find({ p_authority: 'dbe' }), [])
  assert.match((await t.service('search_official_knowledge', { p_query: q }))[0].content, /asymptote/, 'words alone still work when the AI service is down')
  await t.db.query('begin'); await t.db.query(`select set_config('request.jwt.claim.sub', '${learner.id}', true)`); await t.db.query('set local role authenticated'); assert.equal((await t.db.query('select * from public.knowledge_chunks')).rows.length, 0, 'AI-only text stays hidden from readers'); await t.db.query('rollback')
})
test('an unchanged file is not processed twice', async () => {
  await recheck(); const before = (await t.db.query('select count(*)::int n from public.document_versions')).rows[0].n; site.seen = []; await drain(t, p); assert.equal((await t.db.query('select count(*)::int n from public.document_versions')).rows[0].n, before)
  assert.equal(site.seen.find(s => s.path === '/guide.pdf')!.headers.get('if-none-match'), '"g1"')
})
test('a revised file becomes a new version, the change is described, and the old version serves until approval', async () => {
  const was = await doc('Examination Guidelines'); site.set('/guide.pdf', { body: guide('140', ['Learners must be able to solve exponential equations using logarithms.'], 'b'), type: 'application/pdf', headers: { etag: '"g2"' } }); await recheck(); await drain(t, p)
  const now = await doc('Examination Guidelines'); assert.equal(now.version_no, 2); assert.equal(now.state, 'validation_pending'); const ch = (await owner.rpc('leie_changes')).rows.find((c: any) => c.version_id === now.version_id)
  assert.equal(ch.event_type, 'revised'); assert.equal(ch.severity, 'critical'); assert.match(ch.summary, /1 requirement added, 1 requirement reworded/); assert.match(ch.details.requirements.modified[0].before, /150 marks/); assert.deepEqual(ch.affected.grades, [12]); assert.equal(ch.affected.subject, 'Mathematics')
  assert.match((await t.service('search_official_knowledge', { p_query: 'examination Paper marks count' }))[0].content, /150/); assert.ok((await owner.rpc('leie_compare', { p_from: was.version_id, p_to: now.version_id })).added.length)
  await owner.rpc('leie_decide_version', { p_version: now.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'Read the comparison.' }); const hit = await t.service('search_official_knowledge', { p_query: 'examination Paper marks count' }); assert.match(hit[0].content, /140/); assert.ok(hit.every((h: any) => h.version_no === 2))
  const full = await owner.rpc('leie_document', { p_document: now.id }); assert.deepEqual(full.versions.map((v: any) => v.state), ['published', 'superseded']); assert.ok(full.versions.every((v: any) => p.store.has(`originals/test-source/${v.sha256}.pdf`)), 'both originals are kept')
  const actions = (await t.db.query(`select action from public.audit_events where actor_user_id = $1`, [owner.id])).rows.map(r => r.action); assert.ok(actions.includes('official_document.approve'))
})
test('an approved paper appears in exam practice as a link, with its memorandum', async () => {
  const paper = (await owner.rpc('leie_documents', { p_filter: { type: 'question_paper' } })).rows[0], memo = (await owner.rpc('leie_documents', { p_filter: { type: 'memorandum', year: '2023' } })).rows[0]
  for (const v of [paper, memo]) await owner.rpc('leie_decide_version', { p_version: v.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'Checked.' })
  const mine = (await learner.rpc('my_exam_papers')).find((x: any) => x.source_url === 'https://www.source.test/p1.pdf'); assert.equal(mine.rights_status, 'link_only'); assert.equal(mine.items, 0)
  assert.equal((await learner.rpc('official_library', { p_filter: { type: 'question_paper' } })).rows[0].memorandum_url, 'https://www.source.test/memo.pdf')
  await owner.rpc('leie_decide_version', { p_version: paper.version_id, p_decision: 'withdraw', p_note: 'Test' }); assert.equal((await learner.rpc('my_exam_papers')).length, 0)
})
test('confirmed topic headings become a draft framework for the existing review', async () => {
  const d = await doc('Examination Guidelines'); await assert.rejects(owner.rpc('leie_draft_framework', { p_version: d.version_id }), /curriculum document/)
  site.set('/caps.pdf', { body: makePdf([[{ t: 'Curriculum and Assessment Policy Statement', size: 20, bold: true }, 'MATHEMATICS GRADE 12 2011', 'TEST FIXTURE'], [{ t: '1. Exponential functions', size: 16, bold: true }, 'Learners must be able to sketch these graphs.']]), type: 'application/pdf' })
  await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/caps.pdf', p_title: 'CAPS Mathematics Grade 12' }); await drain(t, p); const c = await doc('CAPS Mathematics'); assert.equal(c.document_type, 'curriculum_statement'); await owner.rpc('leie_decide_version', { p_version: c.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'ok' })
  await assert.rejects(owner.rpc('leie_draft_framework', { p_version: c.version_id }), /Confirm at least one/); const map = (await owner.rpc('leie_document', { p_document: c.id })).mappings.find((m: any) => m.topic_label === 'Exponential functions'); await owner.rpc('leie_decide_mapping', { p_mapping: map.id, p_confirm: true })
  const f = await owner.rpc('leie_draft_framework', { p_version: c.version_id }); assert.deepEqual([f.status, f.competencies], ['draft', 1]); await assert.rejects(owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test@evil.test/a.pdf', p_title: 'x' }), /own website/)
})

// ---- trouble
test('the same file at two addresses is kept once', async () => {
  site.set('/copy.pdf', { body: exam('QUESTION PAPER', 2023, 'p'), type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/copy.pdf', p_title: 'A copy' }); await t.db.query(`update public.document_versions set state = 'validation_pending' where state = 'rejected'`); await drain(t, p); assert.equal((await doc('A copy')).state, 'duplicate')
})
test('a source that is down is retried with growing waits, then reported, and verified knowledge stays', async () => {
  site.set(PAGE, () => { throw new TypeError('down') }); await owner.rpc('leie_sync_now', { p_connector: connector }); const waits: number[] = []
  for (let i = 0; i < 5; i++) { await drain(t, p, ['discover']); const j = (await t.db.query(`select status, extract(epoch from run_after - now()) w from public.ingestion_jobs where kind = 'discover' order by created_at desc limit 1`)).rows[0]; if (j.status === 'failed') waits.push(Number(j.w)); await hurry(t) }
  assert.ok(waits.length === 4 && waits[0] >= 290 && waits[3] >= 2390, String(waits)); const c = (await owner.rpc('leie_sources')).find((s: any) => s.code === 'test-source').connectors[0]; assert.equal(c.health, 'unreachable'); assert.match(c.last_error, /could not be reached/)
  const notes = (await t.db.query(`select title, recipient_user_id from public.user_notifications where metadata->>'key' = $1`, ['connector:' + connector])).rows; assert.deepEqual(notes.map(n => n.recipient_user_id).sort(), [owner.id, manager.id].sort(), 'one each, and not to viewers or learners'); assert.ok((await t.service('search_official_knowledge', { p_query: 'exponential function asymptote' })).length)
})
test('a source that stops listing anything is treated as changed, not as empty', async () => { site.set(PAGE, { body: '<p>New website</p>' }); await sync(); const c = (await owner.rpc('leie_sources')).find((s: any) => s.code === 'test-source').connectors[0]; assert.equal(c.last_error_class, 'format_changed'); assert.equal((await t.db.query('select count(*)::int n from public.source_documents where missing_since is not null')).rows[0].n, 0) })
test('a file with a script is rejected and never read', async () => {
  site.set('/bad.pdf', { body: makePdf([['x']], { extra: '/OpenAction << /S /JavaScript /JS (x) >>' }), type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/bad.pdf', p_title: 'Scripted' }); await drain(t, p); const d = await doc('Scripted'); assert.equal(d.state, 'rejected')
  assert.equal((await owner.rpc('leie_document', { p_document: d.id })).passage_count, 0); await assert.rejects(owner.rpc('leie_original', { p_version: d.version_id }), /safety check/); await assert.rejects(owner.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'reopen', p_note: 'x' }), /cannot be reopened/)
})
test('a damaged file stops at once with its reason, and a person can try again after it is repaired', async () => {
  site.set('/broken.pdf', { body: '%PDF-1.7 nothing', type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/broken.pdf', p_title: 'Broken' }); await drain(t, p); let d = await doc('Broken'); assert.equal(d.state, 'processing_failed'); assert.match(d.failure_reason, /damaged/)
  const j = (await owner.rpc('leie_jobs', { p_filter: { status: 'dead' } })).rows.find((r: any) => r.document === 'Broken'); await owner.rpc('leie_retry_job', { p_job: j.id }); d = await doc('Broken'); assert.equal(d.state, 'retry_pending'); await drain(t, p); assert.equal((await doc('Broken')).state, 'processing_failed')
})
test('a worker that dies half way loses its claim, and the next one carries on from the saved step', async () => {
  site.set('/half.pdf', { body: guide('100', [], 'h'), type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/half.pdf', p_title: 'Half done' }); await drain(t, p, ['retrieve'])
  const [j] = await t.service<Job[]>('leie_claim_jobs', { p_worker: 'one', p_kinds: ['process'], p_limit: 1 }); await runStep(p, j); await t.db.query(`update public.ingestion_jobs set lease_until = now() - interval '1 minute' where id = $1`, [j.id]); await t.service('leie_claim_jobs', { p_worker: 'two', p_kinds: ['process'], p_limit: 1 })
  await assert.rejects(runStep(p, j), /no longer held/); assert.equal((await doc('Half done')).state, 'retry_pending'); await hurry(t); await drain(t, p, ['process']); const h = (await owner.rpc('leie_document', { p_document: (await doc('Half done')).id })).history.filter((e: any) => e.to_state === 'scanned'); assert.equal(h.length, 2, 'scanned once, then resumed at scanned')
  assert.equal((await doc('Half done')).state, 'validation_pending')
})
test('a database that goes away leaves the job to be picked up again', async () => {
  site.set('/late.pdf', { body: guide('90', [], 'l'), type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/late.pdf', p_title: 'Late' }); const down = { ...p, rpc: async (n: string, a: Record<string, unknown>) => { if (n !== 'leie_claim_jobs') throw new Error('timeout'); return t.service(n, a) } } as typeof p
  assert.equal((await drain(t, down, ['retrieve']))[0].result, 'unrecorded'); await t.db.query(`update public.ingestion_jobs set lease_until = now() - interval '1 minute' where status = 'running'`); await drain(t, p, ['retrieve']); await hurry(t); await drain(t, p, ['retrieve', 'process']); assert.equal((await doc('Late')).state, 'validation_pending')
})
test('scanned pages wait for the reader, and a failed read is never filled in', async () => {
  const jpg = { data: new Uint8Array([255, 216, 255, 217]), w: 10, h: 10 }; site.set('/scan.pdf', { body: makePdf([[]], { jpegs: [jpg] }), type: 'application/pdf' }); await owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/scan.pdf', p_title: 'Scan' }); await drain(t, p, ['retrieve', 'process']); assert.equal((await doc('Scan')).state, 'scanned')
  const bad = { ...p, ocr: async (_: Uint8Array, n: number[]) => n.map(page => ({ page, text: '', confidence: 0, low_lines: 0 })) }; await drain(t, bad, ['ocr']); await hurry(t); await drain(t, bad, ['ocr']); assert.equal((await doc('Scan')).state, 'processing_failed')
  const j = (await owner.rpc('leie_jobs', { p_filter: { kind: 'ocr', status: 'dead' } })).rows[0]; await owner.rpc('leie_retry_job', { p_job: j.id }); await drain(t, { ...p, ocr: async (_, n) => n.map(page => ({ page, text: 'GRADE 12 MATHEMATICS P1 QUESTION PAPER\nSolve for x: 2x = 8', confidence: 0.7, low_lines: 1 })) }, ['ocr', 'process'])
  const d = await doc('Scan'); assert.equal(d.state, 'validation_pending'); assert.ok(d.quality_flags.includes('check_equations_against_the_scan')); assert.ok(d.extraction_quality < 0.7)
})
test('the AI service being down delays meaning search only', async () => {
  const d = await doc('Half done'); await owner.rpc('leie_decide_version', { p_version: d.version_id, p_decision: 'approve', p_acknowledged: true, p_note: 'ok' }); const off = { ...p, embed: { model: 'x', run: async () => { throw new LeieError('x', 'expired key') } } }; assert.equal((await drain(t, off, ['embed'])).at(-1)!.result, 'failed')
  assert.ok((await t.service('search_official_knowledge', { p_query: 'Paper count 100 marks' })).some((h: any) => h.content.includes('100'))); assert.equal((await doc('Half done')).state, 'published')
})
test('a virus found later withdraws a published document', async () => {
  const d = await doc('Half done'); await hurry(t); await drain(t, { ...p, antivirus: async () => ({ clean: false, engine: 'test', signature: 'Test-Signature' }) }, ['antivirus']); assert.equal((await doc('Half done')).state, 'rejected'); assert.ok(!(await t.service('search_official_knowledge', { p_query: 'Paper count 100 marks' })).some((h: any) => h.version_id === d.version_id))
})
test('a source that refuses copies is listed but no file is fetched', async () => {
  const terms = { automated_access: 'permitted', download: 'refused', internal_processing: 'refused', ai_grounding: 'permitted', learner_text: 'refused', terms_note: 'No copies' }; await manager.rpc('leie_save_terms', { p_source: source, p_terms: terms })
  site.set(PAGE, list([['/new.pdf', 'Mathematics P2 (English)'], ['/p1.pdf', 'Mathematics P1 (English)']])); site.seen = []; await sync(); assert.ok(site.seen.some(s => s.path === PAGE)); assert.ok(!site.seen.some(s => s.path.endsWith('.pdf'))); assert.equal((await doc('Mathematics P2')).state, 'discovered')
  await assert.rejects(owner.rpc('leie_add_document', { p_connector: connector, p_url: 'https://www.source.test/x.pdf', p_title: 'x' }), /switched off/)
})
test('withdrawn permission removes the text from search at once', async () => {
  await manager.rpc('leie_save_terms', { p_source: source, p_terms: { automated_access: 'refused', download: 'refused', internal_processing: 'refused', ai_grounding: 'refused', learner_text: 'refused', terms_note: 'Withdrawn' } }); assert.deepEqual(await t.service('search_official_knowledge', { p_query: 'exponential function asymptote' }), []); await assert.rejects(owner.rpc('leie_sync_now', { p_connector: connector }), /switched off/)
  await t.db.query(`update public.source_connectors set enabled = true, next_check_at = now() where id = $1`, [connector]); site.seen = []; await drain(t, p); assert.equal(site.seen.length, 0, 'a refused source is not contacted')
})
test('activity shows counts only', async () => { const a = await owner.rpc('leie_activity'); assert.ok(a.bytes_stored > 0 && a.retrievals > 0); assert.ok(!/cost|price|usd|zar/i.test(JSON.stringify(Object.keys(a)))) })
test('a very long list is saved in parts, and nothing in it is lost or reported missing', async () => {
  await t.db.query(`update public.education_sources set automated_access = 'permitted' where id = $1`, [source])
  await t.db.query(`update public.source_connectors set max_open_jobs = 1, enabled = true where id = $1`, [connector]); const big: [string, string][] = Array.from({ length: 1203 }, (_, i) => ['/big/' + i + '.pdf', 'Long list ' + i]); site.set(PAGE, list(big)); await owner.rpc('leie_sync_now', { p_connector: connector }); await drain(t, p, ['discover'])
  const count = async (w: string) => (await t.db.query(`select count(*)::int n from public.source_documents where url like '%/big/%' and ${w}`)).rows[0].n; assert.equal(await count('true'), 1203); assert.equal(await count('missing_since is not null'), 0)
  assert.match((await t.db.query(`select body from public.user_notifications where title = 'New official publications' order by created_at desc limit 1`)).rows[0]?.body ?? '', /new documents found/)
})

test('a source that names the runner is read only by the runner, and the others only by the Worker', async () => {
  const claim = async (who: string) => (await t.service<Job[]>('leie_claim_jobs', { p_worker: who, p_kinds: ['discover'], p_limit: 50 })).map(j => (j.connector as unknown as { code: string }).code)
  const all = (await t.db.query(`select code from public.source_connectors where config->>'reader' = 'runner'`)).rows.map(r => r.code); assert.deepEqual(all, ['saqa-publications'])
  await t.db.query(`update public.education_sources set enabled = true where id in (select source_id from public.source_connectors where code in ('saqa-publications', 'umalusi-publications'))`)
  await t.db.query(`update public.source_connectors set enabled = code in ('saqa-publications', 'umalusi-publications'), next_check_at = now()`)
  assert.deepEqual(await claim('worker'), ['umalusi-publications']); assert.deepEqual(await claim('runner'), ['saqa-publications']); assert.deepEqual(await claim('worker'), [])
})
