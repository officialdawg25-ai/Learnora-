// A throwaway copy of the migrated database for each test file, called the way the API calls it.
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { runJob } from '../../engine/run.ts'
import { LeieError, type Job, type Ports } from '../../engine/types.ts'

const base = { host: process.env.PGHOST ?? '/var/tmp', port: Number(process.env.PGPORT ?? 5544), user: process.env.PGUSER ?? 'postgres', password: process.env.PGPASSWORD }
export async function testDb(name: string, keep = false) {
  const root = new pg.Client({ ...base, database: 'postgres' }); await root.connect()
  const template = process.env.LEIE_TEMPLATE_DB ?? 'learnora'
  if (!keep) { await root.query(`drop database if exists ${name}`); await root.query(`create database ${name} template ${template}`) }
  await root.end()
  const db = new pg.Client({ ...base, database: name }); await db.connect()
  const types = new Map<string, Record<string, string>>()
  for (const r of (await db.query(`select p.proname, a.n, format_type(p.proargtypes[a.i - 1], null) t from pg_proc p join pg_namespace s on s.oid = p.pronamespace and s.nspname = 'public', unnest(p.proargnames) with ordinality a(n, i) where a.i <= p.pronargs`)).rows) types.set(r.proname, { ...types.get(r.proname), [r.n]: r.t })
  for (const r of (await db.query(`select p.proname from pg_proc p join pg_namespace s on s.oid = p.pronamespace and s.nspname = 'public'`)).rows) if (!types.has(r.proname)) types.set(r.proname, {})
  let chain: Promise<unknown> = Promise.resolve()
  const call = (role: string, user: string | null, fn: string, args: Record<string, unknown>) => {
    const run = async () => {
      const sig = types.get(fn); if (!sig) throw new Error('No function ' + fn)
      const keys = Object.keys(args), vals = keys.map(k => { if (!sig[k]) throw new Error(`${fn} has no ${k}`); const v = args[k]; return v == null ? null : sig[k] === 'jsonb' ? JSON.stringify(v) : v })
      await db.query('begin')
      try {
        await db.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.role', $2, true)`, [user ?? '', role]); await db.query(`set local role ${role}`)
        const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}::${sig[k]}`).join(', ')}) as out`, vals)
        await db.query('commit'); return r.rows[0]?.out
      } catch (e) { await db.query('rollback'); throw e }
    }
    const p = chain.then(run, run); chain = p.catch(() => {}); return p
  }
  const person = async (role: string | null, permissions: string[] = []) => {
    const id = randomUUID()
    await db.query(`insert into auth.users(id, email, raw_user_meta_data) values ($1, $2, '{}')`, [id, id + '@test.invalid'])
    await db.query(`insert into public.profiles(id, display_name) values ($1, 'Test person') on conflict (id) do update set display_name = excluded.display_name`, [id])
    if (role) await db.query(`insert into public.platform_administrators(user_id, role, permissions) values ($1, $2, $3)`, [id, role, permissions])
    return { id, rpc: (fn: string, args: Record<string, unknown> = {}) => call('authenticated', id, fn, args) as Promise<any> }
  }
  return { db, person, service: <T = any>(fn: string, args: Record<string, unknown> = {}) => call('service_role', null, fn, args) as Promise<T>, close: () => db.end() }
}
export type TestDb = Awaited<ReturnType<typeof testDb>>

/** A pretend website on a made-up address. The engine is not told that it is pretend. */
export class Site {
  routes = new Map<string, { status?: number; body?: string | Uint8Array; type?: string; headers?: Record<string, string> } | (() => Response | Promise<Response>)>()
  seen: { path: string; headers: Headers }[] = []
  host = 'www.source.test'
  constructor() { this.set('/robots.txt', { body: 'User-agent: *\nDisallow: /private/\n', type: 'text/plain' }) }
  set(path: string, r: Parameters<Site['routes']['set']>[1]) { this.routes.set(path, r) }
  fetch: typeof fetch = async (input, init) => {
    const u = new URL(String(input)), headers = new Headers(init?.headers), path = u.pathname + u.search
    if (u.host !== this.host) throw new TypeError('Reached a host outside the source: ' + u.host)
    this.seen.push({ path, headers })
    const r = this.routes.get(path)
    if (!r) return new Response('Not found', { status: 404 })
    if (typeof r === 'function') return r()
    const tag = r.headers?.etag
    if (tag && headers.get('if-none-match') === tag) return new Response(null, { status: 304, headers: { etag: tag } })
    return new Response(r.body as BodyInit, { status: r.status ?? 200, headers: { 'content-type': r.type ?? 'text/html', ...r.headers } })
  }
}
export function ports(t: TestDb, site: Site, more: Partial<Ports> = {}): Ports & { store: Map<string, Uint8Array>; logs: Record<string, unknown>[] } {
  const store = new Map<string, Uint8Array>(), logs: Record<string, unknown>[] = []
  return { store, logs, rpc: (n, a) => t.service(n, a), fetch: site.fetch, userAgent: 'EducationSourceMonitor/1.0', sleep: async () => {}, log: e => { logs.push(e) },
    files: { get: async k => store.get(k) ?? null, putOnce: async (k, b) => { if (!store.has(k)) store.set(k, b) } }, ...more }
}
export async function drain(t: TestDb, p: Ports, kinds = ['discover', 'retrieve', 'process', 'antivirus', 'embed', 'ocr']) {
  const done: { kind: string; result: string }[] = []
  for (let i = 0; i < 60; i++) {
    const jobs = await t.service<Job[]>('leie_claim_jobs', { p_worker: 'test', p_kinds: kinds, p_limit: 10 })
    if (!jobs.length) return done
    for (const j of jobs) done.push({ kind: j.kind, result: await runJob(p, j) })
  }
  throw new Error('The queue never emptied.')
}
/** Makes every waiting retry due now. */
export const hurry = (t: TestDb) => t.db.query(`update public.ingestion_jobs set run_after = now() where status in ('queued','failed')`)
export { LeieError }
