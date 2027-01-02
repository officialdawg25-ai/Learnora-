// The OCR and antivirus runner. It reaches the database and the archive only through the Worker,
// with a token that can do these jobs and nothing else. Run: node runner/index.ts
import { runJob } from '../engine/run.ts'
import { antivirus, ocr } from './tools.ts'
import type { Job, Ports } from '../engine/types.ts'

const url = process.env.LEIE_WORKER_URL?.replace(/\/$/, ''), token = process.env.LEIE_RUNNER_TOKEN, minutes = Number(process.env.LEIE_RUNNER_MINUTES ?? 20)
if (!url || !token) { console.log('LEIE_WORKER_URL or LEIE_RUNNER_TOKEN is not set: nothing to do.'); process.exit(0) }
async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(url + path, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers }, signal: AbortSignal.timeout(120_000) })
  if (r.status === 404 && path.startsWith('/runner/file')) return null
  if (!r.ok) throw new Error(`${path.split('?')[0]} answered ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return r
}
const file = (key: string) => '/runner/file?key=' + encodeURIComponent(key)
const ports: Ports = {
  rpc: async (name, args) => (await (await call('/runner/rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, args }) }))!.json()) as never,
  files: { get: async k => { const r = await call(file(k)); return r && new Uint8Array(await r.arrayBuffer()) }, putOnce: async (k, b, type) => { await call(file(k), { method: 'PUT', headers: { 'content-type': type }, body: b as BodyInit }) } },
  fetch, userAgent: process.env.LEIE_USER_AGENT ?? 'EducationSourceMonitor/1.0', sleep: ms => new Promise(r => setTimeout(r, ms)), log: e => console.log(JSON.stringify(e)), ocr: ocr(process.env.LEIE_OCR_LANGUAGES ?? 'eng'), antivirus,
}
// 'discover' and 'retrieve' bring only sources whose connector names the runner as its reader.
// PROCESS_ON_RUNNER moves the heavy reading here, for accounts where a Worker's processor time is too short.
const kinds = ['discover', 'retrieve', 'ocr', 'antivirus', ...(process.env.PROCESS_ON_RUNNER === 'true' ? ['process'] : [])], until = Date.now() + minutes * 60_000, count: Record<string, number> = {}
while (Date.now() < until) {
  const jobs = await ports.rpc<Job[]>('leie_claim_jobs', { p_worker: 'runner', p_kinds: kinds, p_limit: 1, p_details: { version: process.env.GITHUB_SHA?.slice(0, 7) ?? 'local' }, p_lease_minutes: 60 })
  if (!jobs.length) break
  for (const j of jobs) { const r = await runJob(ports, j); count[`${j.kind} ${r}`] = (count[`${j.kind} ${r}`] ?? 0) + 1 }
}
console.log(JSON.stringify({ level: 'info', message: 'Runner finished', ...count }))
