// The real Worker and Workflow in Cloudflare's own runtime, with a local archive and a real database behind a stand-in API.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { testDb, type TestDb } from './support/db.ts'
import { makePdf } from './support/files.ts'

const KEY = 'service-key-for-tests', RUNNER = 'runner-token-for-tests-0123456789abcdef', PORT = 8799, base = `http://127.0.0.1:${PORT}`, dir = new URL('..', import.meta.url).pathname
let t: TestDb, api: Server, site: Server, dev: ChildProcess, admin: Awaited<ReturnType<TestDb['person']>>, learner: typeof admin, out = ''
const listen = (s: Server) => new Promise<number>(r => s.listen(0, '127.0.0.1', () => r((s.address() as { port: number }).port)))
const until = async (what: string, f: () => Promise<boolean>, ms = 60_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f().catch(() => false)) return; await new Promise(r => setTimeout(r, 300)) } throw new Error('Waited too long for ' + what + '\n' + out.slice(-3000)) }
const states = async () => (await t.db.query('select state from public.document_versions')).rows.map(r => r.state)

before(async () => {
  t = await testDb('leie_worker'); admin = await t.person('platform_owner'); learner = await t.person(null)
  site = createServer((q, r) => { const f: Record<string, [string, string | Uint8Array]> = { '/robots.txt': ['text/plain', 'User-agent: *\nDisallow:'], '/list': ['text/html', '<a href="/a.pdf">Mathematics Examination Guidelines Grade 12 2023</a>'], '/a.pdf': ['application/pdf', makePdf([[{ t: '1. Functions', size: 16, bold: true }, 'TEST FIXTURE', 'Learners must be able to sketch the graph of a function.']])] }, x = f[q.url!]; if (!x) { r.statusCode = 404; r.end(); return } r.setHeader('content-type', x[0]); r.end(x[1]) })
  const sp = await listen(site)
  api = createServer((q, r) => { const parts: Buffer[] = []; q.on('data', d => parts.push(d)); q.on('end', async () => {
    const fn = q.url!.split('/').pop()!, who = q.headers.authorization?.replace('Bearer ', ''), args = JSON.parse(Buffer.concat(parts).toString() || '{}')
    try { const res = who === KEY ? await t.service(fn, args) : who === admin.id ? await admin.rpc(fn, args) : who === learner.id ? await learner.rpc(fn, args) : null; if (who !== KEY && who !== admin.id && who !== learner.id) { r.statusCode = 401; r.end('{}'); return } r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(res ?? null)) }
    catch (e) { r.statusCode = (e as { code?: string }).code === '42501' ? 403 : 400; r.end(JSON.stringify({ message: (e as Error).message })) } }) })
  const ap = await listen(api)
  const s = (await t.db.query(`insert into public.education_sources(code, name, authority, role_note, homepage_url, attribution) values ('w', 'W', 'Test', 't', 'http://w.test', 't') on conflict do nothing returning id`).catch(() => t.db.query(`insert into public.education_sources(code, name, authority, role_note, homepage_url, attribution) values ('worker-test', 'W', 'Test', 't', 'http://w.test', 't') returning id`))).rows[0].id
  await t.db.query(`insert into public.source_connectors(source_id, code, name, kind, entry_urls, allowed_hosts, enabled, min_delay_ms) values ($1, 'worker-test', 'W', 'html_index', $2, $3, true, 1000)`, [s, [`http://127.0.0.1:${sp}/list`], [`127.0.0.1:${sp}`]])
  // The AI service exists only in the cloud, so it is left out here; that is also the "AI unavailable" case.
  const conf = JSON.parse(readFileSync(dir + 'wrangler.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '')); delete conf.ai; delete conf.$schema; conf.vars = { ...conf.vars, SUPABASE_URL: `http://127.0.0.1:${ap}`, SUPABASE_SERVICE_ROLE_KEY: KEY, LEIE_RUNNER_TOKEN: RUNNER }
  writeFileSync(dir + '.wrangler-test.json', JSON.stringify(conf)); rmSync(dir + '.wrangler/test', { recursive: true, force: true })
  dev = spawn('npx', ['wrangler', 'dev', '-c', '.wrangler-test.json', '--port', String(PORT), '--test-scheduled', '--local', '--persist-to', '.wrangler/test', '--show-interactive-dev-session=false'], { cwd: dir, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, detached: true })
  dev.stdout!.on('data', d => { out += d }); dev.stderr!.on('data', d => { out += d }); await until('the Worker to start', async () => (await fetch(base + '/health')).ok)
})
after(async () => { if (dev?.pid) try { process.kill(-dev.pid) } catch { /* already gone */ } api?.close(); site?.close(); await t?.close(); rmSync(dir + '.wrangler-test.json', { force: true }) })

test('the timer finds, retrieves, stores and reads a document through Workflows', async () => {
  await until('the document to be read', async () => { await fetch(base + '/__scheduled?cron=*'); await new Promise(r => setTimeout(r, 1500)); return (await states()).includes('validation_pending') })
  const v = (await t.db.query('select * from public.document_versions')).rows; assert.equal(v.length, 1); assert.equal(v[0].subject_code, 'mathematics'); assert.equal((await t.db.query(`select health from public.source_connectors where code = 'worker-test'`)).rows[0].health, 'connected')
  assert.equal((await t.db.query(`select count(*)::int n from public.ingestion_jobs where status = 'succeeded'`)).rows[0].n, 3)
})
test('the stored original opens for an administrator only, and the visit is recorded', async () => {
  const v = (await t.db.query('select id, sha256 from public.document_versions')).rows[0], get = (who?: string) => fetch(`${base}/original/${v.id}`, { headers: who ? { authorization: 'Bearer ' + who } : {} })
  assert.equal((await get()).status, 401); assert.equal((await get('nonsense')).status, 401); assert.equal((await get(learner.id)).status, 403)
  const r = await get(admin.id); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition')!, /^attachment/); const h = Buffer.from(await crypto.subtle.digest('SHA-256', await r.arrayBuffer())).toString('hex'); assert.equal(h, v.sha256)
  assert.equal((await t.db.query(`select count(*)::int n from public.audit_events where action = 'official_document.original_opened'`)).rows[0].n, 1)
})
test('the runner door needs its token and allows only the runner\'s jobs', async () => {
  const call = (token: string, name: string, args = {}) => fetch(base + '/runner/rpc', { method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify({ name, args }) })
  assert.equal((await call('wrong', 'leie_version')).status, 401); assert.equal((await call(KEY, 'leie_version')).status, 401); assert.equal((await call(RUNNER, 'leie_save_embeddings')).status, 403); assert.equal((await call(RUNNER, 'leie_decide_version')).status, 403)
  const file = (m: string, k: string) => fetch(base + '/runner/file?key=' + encodeURIComponent(k), { method: m, headers: { authorization: 'Bearer ' + RUNNER }, body: m === 'PUT' ? 'x' : undefined }); assert.equal((await file('PUT', 'originals/dbe/x.pdf')).status, 404, 'originals cannot be written from outside'); assert.equal((await file('GET', '../secret')).status, 404)
  const body = new TextEncoder().encode('an original'), print = Buffer.from(await crypto.subtle.digest('SHA-256', body)).toString('hex'), put = (k: string) => fetch(base + '/runner/file?key=' + encodeURIComponent(k), { method: 'PUT', headers: { authorization: 'Bearer ' + RUNNER }, body })
  assert.equal((await put(`originals/saqa/${print}.pdf`)).status, 200); assert.equal((await put(`originals/saqa/${'0'.repeat(64)}.pdf`)).status, 400); assert.equal(await (await file('GET', `originals/saqa/${print}.pdf`)).text(), 'an original')
  const jobs = await (await call(RUNNER, 'leie_claim_jobs', { p_worker: 'x', p_kinds: ['antivirus', 'discover'], p_limit: 5 })).json() as { kind: string }[]; assert.deepEqual(jobs.map(j => j.kind), ['antivirus'])
})
test('errors say nothing about keys', async () => { const ours = out.split('\n').filter(l => l.includes('learnora-sources"')); assert.ok(ours.length > 0); assert.ok(!ours.join().includes(KEY) && !ours.join().includes(RUNNER)); assert.ok(!(await (await fetch(base + '/health')).text()).includes(KEY)); assert.equal((await fetch(base + '/')).status, 404) })
