import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from 'cloudflare:workers'
import { fail, finish, runStep } from '../engine/run.ts'
import type { Job, Ports } from '../engine/types.ts'

export interface Env {
  ARCHIVE: R2Bucket; JOBS: Workflow<Job>; AI: Ai
  SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string; SUPABASE_SERVICE_ROLE_KEY?: string; LEIE_RUNNER_TOKEN?: string
  APP_ORIGINS: string; USER_AGENT: string; EMBEDDING_MODEL: string; PROCESS_IN_WORKER: string; JOBS_PER_TICK: string
}
const log = (e: Record<string, unknown>) => console.log(JSON.stringify({ service: 'learnora-sources', ...e }))

export async function rpc<T>(env: Env, key: string, token: string, name: string, args: Record<string, unknown>): Promise<T> {
  const r = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(args), signal: AbortSignal.timeout(60_000) })
  const body = await r.text()
  if (!r.ok) { let m = body; try { m = JSON.parse(body).message } catch { /* not JSON */ } throw Object.assign(new Error(`${name}: ${m}`.slice(0, 500)), { status: r.status }) }
  return (body ? JSON.parse(body) : null) as T
}
const service = (env: Env) => <T>(name: string, args: Record<string, unknown>) => rpc<T>(env, env.SUPABASE_SERVICE_ROLE_KEY!, env.SUPABASE_SERVICE_ROLE_KEY!, name, args)
const archive = (env: Env): Ports['files'] => ({
  get: async k => { const o = await env.ARCHIVE.get(k); return o && new Uint8Array(await o.arrayBuffer()) },
  putOnce: async (k, b, type) => { await env.ARCHIVE.put(k, b, { httpMetadata: { contentType: type }, onlyIf: new Headers({ 'if-none-match': '*' }) }) },
})
const ports = (env: Env): Ports => ({
  rpc: service(env), files: archive(env), fetch: (u, i) => fetch(u, i), userAgent: env.USER_AGENT, sleep: ms => scheduler.wait(ms), log,
  embed: { model: env.EMBEDDING_MODEL, run: async texts => ((await env.AI.run(env.EMBEDDING_MODEL as never, { text: texts } as never)) as unknown as { data: number[][] }).data },
})

/** One job from the queue. The database holds the truth; each step here saves before the next. */
export class SourceJob extends WorkflowEntrypoint<Env, Job> {
  async run(event: WorkflowEvent<Job>, step: WorkflowStep) {
    const job = event.payload as Job, once = { retries: { limit: 0, delay: 1000 }, timeout: '15 minutes' as const }
    try {
      let last: { done: boolean; stats?: Record<string, unknown> } = { done: false }
      for (let i = 1; i <= 8 && !last.done; i++) last = await step.do(`${job.kind} step ${i}`, once, async () => {
        // Errors keep their meaning only inside the step, so the queue is told from here.
        try { const r = await runStep(ports(this.env), job); return JSON.parse(JSON.stringify(r)) }
        catch (e) { await fail(ports(this.env), job, e); return { done: true, stats: { failed: true } } }
      })
      if (!last.stats?.failed) await step.do('finish', { retries: { limit: 3, delay: '5 seconds', backoff: 'exponential' }, timeout: '1 minute' }, async () => { await finish(ports(this.env), job, last.stats); return true })
    } catch (e) { log({ level: 'error', job: job.id, trace: job.trace_id, message: 'The workflow stopped. The job returns to the queue when its claim runs out.', error: (e as Error).message }) }
  }
}

async function tick(env: Env) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) { log({ level: 'error', message: 'SUPABASE_SERVICE_ROLE_KEY is not set. Nothing was checked.' }); return }
  const kinds = ['discover', 'retrieve', 'embed', ...(env.PROCESS_IN_WORKER === 'true' ? ['process'] : [])]
  const jobs = await service(env)<Job[]>('leie_claim_jobs', { p_worker: 'worker', p_kinds: kinds, p_limit: Number(env.JOBS_PER_TICK) || 10, p_details: { version: '1.0.0' }, p_lease_minutes: 60 })
  // One workflow for each claim: the claim's own token is its name, so it cannot start twice.
  for (const j of jobs) {
    if (j.version) j.version.page_summary = null
    await env.JOBS.create({ id: `${j.kind}-${j.token}`, params: j }).catch(e => fail(ports(env), j, e))
  }
  log({ level: 'info', message: 'tick', jobs: jobs.length })
}

const RUNNER = new Set(['leie_claim_jobs', 'leie_version', 'leie_job_stats', 'leie_save_ocr', 'leie_save_antivirus', 'leie_finish_job', 'leie_fail_job', 'leie_save_scan', 'leie_save_extraction', 'leie_save_classification', 'leie_comparison_base', 'leie_save_mapping', 'leie_request_ocr', 'leie_known_pages', 'leie_save_discovery', 'leie_save_download'])
async function same(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), [x, y] = [await h(a), await h(b)]
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]
  return d === 0
}
const answer = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } })

async function runner(req: Request, env: Env, url: URL) {
  const sent = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? ''
  if (!env.LEIE_RUNNER_TOKEN || env.LEIE_RUNNER_TOKEN.length < 32 || !await same(sent, env.LEIE_RUNNER_TOKEN)) return answer(401, { error: 'Not authorised' })
  if (url.pathname === '/runner/rpc' && req.method === 'POST') {
    const { name, args } = await req.json<{ name: string; args: Record<string, unknown> }>()
    if (!RUNNER.has(name)) return answer(403, { error: 'Not allowed' })
    if (name === 'leie_claim_jobs') { args.p_worker = 'runner'; args.p_kinds = (args.p_kinds as string[]).filter(k => ['ocr', 'antivirus', 'process', 'discover', 'retrieve'].includes(k)) }
    return answer(200, await service(env)(name, args) ?? null)
  }
  if (url.pathname === '/runner/file') {
    const key = url.searchParams.get('key') ?? ''
    if (req.method === 'GET' && /^(originals|extracted|ocr)\/[\w./-]+$/.test(key) && !key.includes('..')) { const o = await env.ARCHIVE.get(key); return o ? new Response(o.body, { headers: { 'content-type': 'application/octet-stream' } }) : answer(404, { error: 'Not found' }) }
    // An original is kept only under the fingerprint of what was sent, so it can neither be replaced nor mislabelled.
    const print = key.match(/^originals\/[a-z0-9-]{1,60}\/([0-9a-f]{64})\.[a-z0-9]{1,8}$/)?.[1]
    if (req.method === 'PUT' && print) {
      const b = new Uint8Array(await req.arrayBuffer()), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('')
      if (h !== print) return answer(400, { error: 'The file does not match its name.' })
      await archive(env).putOnce(key, b, 'application/octet-stream'); return answer(200, { stored: true })
    }
    if (req.method === 'PUT' && /^(extracted|ocr)\/[0-9a-f]{64}\/[\w-]+\.json$/.test(key)) { await archive(env).putOnce(key, new Uint8Array(await req.arrayBuffer()), 'application/json'); return answer(200, { stored: true }) }
  }
  return answer(404, { error: 'Not found' })
}
/** The stored original, for a signed-in administrator. The database checks who they are and records the visit. */
async function original(req: Request, env: Env, id: string) {
  const origin = req.headers.get('origin') ?? '', cors: Record<string, string> = env.APP_ORIGINS.split(',').includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization', vary: 'origin' } : {}
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '')
  if (!token) return answer(401, { error: 'Sign in first.' }, cors)
  try {
    const f = await rpc<{ key: string; filename: string | null; type: string }>(env, env.SUPABASE_PUBLISHABLE_KEY, token, 'leie_original', { p_version: id }), o = await env.ARCHIVE.get(f.key)
    if (!o) return answer(404, { error: 'The stored file is missing.' }, cors)
    return new Response(o.body, { headers: { ...cors, 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${(f.filename ?? 'document').replace(/[^\w.() -]/g, '_')}"`, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' } })
  } catch (e) { const s = (e as { status?: number }).status ?? 500; return answer(s === 401 || s === 403 ? s : 404, { error: 'You cannot open this file.' }, cors) }
}

export default {
  async scheduled(_c, env, ctx) { ctx.waitUntil(tick(env).catch(e => log({ level: 'error', message: 'tick failed', error: (e as Error).message }))) },
  async fetch(req, env) {
    const url = new URL(req.url), id = url.pathname.match(/^\/original\/([0-9a-f-]{36})$/)?.[1]
    try {
      if (url.pathname === '/health') {
        // Says only whether the parts are in place; what has been checked is in the admin screen.
        const stored = await env.ARCHIVE.head('health-check').then(() => true, () => false)
        return answer(env.SUPABASE_SERVICE_ROLE_KEY && stored ? 200 : 503, { archive: stored, database_key: !!env.SUPABASE_SERVICE_ROLE_KEY, runner_token: !!env.LEIE_RUNNER_TOKEN })
      }
      if (url.pathname.startsWith('/runner/')) return await runner(req, env, url)
      if (id && (req.method === 'GET' || req.method === 'OPTIONS')) return await original(req, env, id)
      return answer(404, { error: 'Not found' })
    } catch (e) { log({ level: 'error', path: url.pathname, message: (e as Error).message }); return answer(502, { error: (e as Error).message.slice(0, 200) }) }
  },
} satisfies ExportedHandler<Env>
