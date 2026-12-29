// Offline layer: an IndexedDB store on the device for
//   * course packs (course, modules, lessons and progress) saved for offline reading,
//   * cached Memory Forge reviews (questions only, never answer keys),
//   * answers to an assessment in progress, and
//   * a queue of learner events made offline (lesson progress, practice answers, finished assessments).
// Queued events carry a UUID made on the device. sync_submit applies each one
// once, so sending the queue again after a dropped connection is safe.
// Nothing is marked on the device: answers are marked by the server on sync.
import type { SupabaseClient } from '@supabase/supabase-js'

const DB = 'learnora-offline', VERSION = 1
type Store = 'kv' | 'queue' | 'packs'
export type QueuedEvent = { id: string; user: string; type: 'lesson_progress' | 'practice_answer' | 'assessment_submission'; occurred_at: string; payload: Record<string, unknown>; attempts: number; last_error?: string }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('This browser cannot store learning offline.')); return }
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs')
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function tx<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  const db = await open()
  return new Promise<T>((resolve, reject) => {
    let t: IDBTransaction, req: IDBRequest | void
    try { t = db.transaction(store, mode); req = fn(t.objectStore(store)) }
    catch (e) { db.close(); reject(e); return }
    // Resolves only once the data is committed. A full disk aborts the transaction without
    // an error event on the transaction itself, so abort must reject too, or callers wait forever.
    t.oncomplete = () => { resolve(req ? (req.result as T) : (undefined as T)); db.close() }
    t.onerror = () => { reject(t.error ?? new Error('Could not save on this device.')); db.close() }
    t.onabort = () => { reject(t.error ?? new Error('Saving on this device was interrupted (storage may be full).')); db.close() }
  })
}
const get = <T>(store: Store, key: string) => tx<T | undefined>(store, 'readonly', s => s.get(key)).catch(() => undefined)
const put = (store: Store, value: unknown, key?: string) => tx<void>(store, 'readwrite', s => (key === undefined ? s.put(value) : s.put(value, key)))
const del = (store: Store, key: string) => tx<void>(store, 'readwrite', s => s.delete(key))
const all = <T>(store: Store) => tx<T[]>(store, 'readonly', s => s.getAll()).catch(() => [] as T[])

export function uuid() {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string }
  if (c?.randomUUID) return c.randomUUID()
  const b = new Uint8Array(16); c.getRandomValues(b); b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
export function deviceId() {
  try {
    let id = localStorage.getItem('learnora.deviceId')
    if (!id) { id = 'dev-' + uuid(); localStorage.setItem('learnora.deviceId', id) }
    return id
  } catch { return 'dev-unstored-' + uuid() }
}

// ---- Memory Forge cache -----------------------------------------------------
export const cacheForgeDue = (user: string, forge: unknown) => put('kv', { saved_at: new Date().toISOString(), forge }, 'forge:' + user).catch(() => undefined)
export async function readForgeDue(user: string) { return (await get<{ forge: unknown }>('kv', 'forge:' + user))?.forge ?? null }

// ---- Course packs -------------------------------------------------------------
export type CoursePack = { user: string; course_id: string; saved_at: string; course: unknown; modules: unknown[]; lessons: unknown[]; progress: unknown[]; bytes: number }
export async function saveCoursePack(user: string, pack: Omit<CoursePack, 'user' | 'saved_at' | 'bytes'>) {
  const full: CoursePack = { ...pack, user, saved_at: new Date().toISOString(), bytes: 0 }
  full.bytes = new Blob([JSON.stringify(full)]).size
  await put('packs', full, `${user}:${pack.course_id}`)
  return full
}
export const readCoursePack = (user: string, courseId: string) => get<CoursePack>('packs', `${user}:${courseId}`)
export const removeCoursePack = (user: string, courseId: string) => del('packs', `${user}:${courseId}`)
export async function listCoursePacks(user: string) { return (await all<CoursePack>('packs')).filter(p => p.user === user) }

// ---- Assessment in progress ------------------------------------------------------
// Kept on the device from the first answer until the server confirms the submission. submission_id goes with every try, so the
// server records the work once however often it is sent. A finished assessment waiting to be sent also has an event in the queue.
export type AssessmentDraft = { user: string; assessment_id: string; submission_id: string; answers: Record<string, string>; saved_at: string; error?: string }
const draftKey = (user: string, assessment: string) => `draft:${user}:${assessment}`
export const readDraft = (user: string, assessment: string) => get<AssessmentDraft>('kv', draftKey(user, assessment))
export const saveDraft = (d: Omit<AssessmentDraft, 'saved_at'>) => put('kv', { ...d, saved_at: new Date().toISOString() }, draftKey(d.user, d.assessment_id))
export const removeDraft = (user: string, assessment: string) => del('kv', draftKey(user, assessment))
/** Is a finished submission for this assessment still waiting to be sent? */
export const submissionQueued = async (user: string, assessment: string) =>
  (await pendingEvents(user)).some(e => e.type === 'assessment_submission' && e.payload.assessment_id === assessment)
/** After the server's answer to a queued submission: accepted work is cleared, refused work stays with the reason. */
async function settleDraft(e: QueuedEvent, error?: string) {
  const d = await readDraft(e.user, String(e.payload.assessment_id))
  if (!d || d.submission_id !== e.payload.submission_id) return
  if (error === undefined) await removeDraft(e.user, d.assessment_id)
  else await saveDraft({ ...d, error })
}

// ---- Event queue ---------------------------------------------------------------
/** `id` lets an answer that may already have reached the server be queued under the same id, so it counts once. */
export async function queueEvent(user: string, type: QueuedEvent['type'], payload: Record<string, unknown>, id: string = uuid()) {
  const e: QueuedEvent = { id, user, type, occurred_at: new Date().toISOString(), payload, attempts: 0 }
  await put('queue', e)
  window.dispatchEvent(new CustomEvent('learnora:queue-changed'))
  return e
}
/** True when a Supabase call failed before reaching the server (no connection, dropped link, timeout). */
export function isNetworkFailure(error: { message?: string; status?: number } | null | undefined, status?: number) {
  if (!error) return false
  if (status === 0) return true
  return /failed to fetch|networkerror|load failed|fetch failed|network request failed|timeout|aborterror/i.test(error.message ?? '')
}
export async function pendingEvents(user: string) { return (await all<QueuedEvent>('queue')).filter(e => e.user === user) }

// The server takes at most 200 events and 256 KB at a time. Long written answers reach the size limit first.
const BATCH_EVENTS = 100, BATCH_BYTES = 200_000
export function batches(events: QueuedEvent[]) {
  const out: QueuedEvent[][] = []
  let bytes = 0
  for (const e of events) {
    const size = new Blob([JSON.stringify(e)]).size
    if (!out.length || out[out.length - 1].length >= BATCH_EVENTS || bytes + size > BATCH_BYTES) { out.push([]); bytes = 0 }
    out[out.length - 1].push(e); bytes += size
  }
  return out
}
let flushing = false
// Sends queued events in batches. Applied, duplicate and rejected events leave
// the queue; a rejected one is kept in a small log so the learner can see why;
// one the server asks to retry stays queued.
export async function flushQueue(supabase: SupabaseClient, user: string) {
  if (flushing || !navigator.onLine) return { sent: 0, rejected: 0 }
  flushing = true
  let sent = 0, rejected = 0
  try {
    const events = (await pendingEvents(user)).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
    for (const batch of batches(events)) {
      const { data, error } = await supabase.rpc('sync_submit', { p_device_id: deviceId(), p_events: batch.map(e => ({ id: e.id, type: e.type, occurred_at: e.occurred_at, payload: e.payload })) })
      if (error) { for (const e of batch) await put('queue', { ...e, attempts: e.attempts + 1, last_error: error.message }); break }
      const results = ((data as any)?.results ?? []) as { id: string; status: string; original_status?: string; result?: any }[]
      for (const r of results) {
        // 'retry': a transient database error; nothing was recorded, so keep the event for the next flush.
        if (r.status === 'retry') { const e = batch.find(b => b.id === r.id); if (e) await put('queue', { ...e, attempts: e.attempts + 1, last_error: 'Temporary server error' }); continue }
        const event = batch.find(b => b.id === r.id)
        const refused = r.status === 'rejected' || (r.status === 'duplicate' && r.original_status === 'rejected')
        // The learner's work leaves the queue only after its draft says what happened to it.
        if (event?.type === 'assessment_submission') await settleDraft(event, refused ? r.result?.error ?? 'Rejected' : undefined)
        await del('queue', r.id)
        if (refused) { rejected++; await logRejected(user, r.id, r.result?.error ?? 'Rejected') } else sent++
      }
    }
  } finally { flushing = false; window.dispatchEvent(new CustomEvent('learnora:queue-changed')) }
  return { sent, rejected }
}
async function logRejected(user: string, id: string, reason: string) {
  const key = 'rejected:' + user
  const list = ((await get<{ id: string; reason: string; at: string }[]>('kv', key)) ?? []).slice(-19)
  list.push({ id, reason, at: new Date().toISOString() })
  await put('kv', list, key).catch(() => undefined)
}
export async function rejectedEvents(user: string) { return (await get<{ id: string; reason: string; at: string }[]>('kv', 'rejected:' + user)) ?? [] }

// Flush now, whenever the device comes back online, and every few minutes.
export function startSync(supabase: SupabaseClient, user: string) {
  const run = () => { void flushQueue(supabase, user) }
  run()
  window.addEventListener('online', run)
  const timer = window.setInterval(run, 5 * 60 * 1000)
  return () => { window.removeEventListener('online', run); window.clearInterval(timer) }
}
