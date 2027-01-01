// Everything the Source Intelligence Centre shows comes from these database functions. Nothing is filled in here.
import { supabase } from '../../../lib/supabase'
import { SUBJECTS } from '../../../../services/leie/engine/subjects'

export type Row = Record<string, any>
export class RpcError extends Error { code: string; constructor(message: string, code: string) { super(message); this.code = code } }
export async function call<T = any>(name: string, args: Row = {}): Promise<T> {
  if (!supabase) throw new RpcError('Learnora is not connected to its database.', 'offline')
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw new RpcError(error.message, error.code ?? '')
  return data as T
}
export { SUBJECTS }
export const TYPES: Record<string, string> = { curriculum_statement: 'Curriculum statement', curriculum_policy: 'Curriculum policy', curriculum_amendment: 'Curriculum amendment', teaching_plan: 'Teaching plan', exam_guideline: 'Examination guideline', question_paper: 'Question paper', memorandum: 'Memorandum', exam_timetable: 'Examination timetable', diagnostic_report: 'Diagnostic report', circular: 'Circular', qualification_standard: 'Qualification standard', quality_assurance: 'Quality assurance', statistics_report: 'Statistics report', report: 'Report', learner_resource: 'Learner resource', other: 'Other' }
export const SESSIONS: Record<string, string> = { november: 'November', may_june: 'May/June', feb_march: 'February/March', june: 'June', september: 'September', supplementary: 'Supplementary', exemplar: 'Exemplar' }
export const STATES: Record<string, string> = { discovered: 'Found', retrieval_pending: 'Waiting to be retrieved', downloaded: 'Retrieved', quarantined: 'In quarantine', scanned: 'Safety check passed', extracted: 'Text read', classified: 'Classified', curriculum_mapped: 'Topics proposed', validation_pending: 'Waiting for a reviewer', verified: 'Verified', indexed: 'Indexed', published: 'Published', rejected: 'Rejected', duplicate: 'Duplicate', retry_pending: 'Waiting to try again', processing_failed: 'Processing failed', superseded: 'Superseded', archived: 'Archived' }
export const KINDS: Record<string, string> = { discover: 'Check the source', retrieve: 'Retrieve the file', process: 'Read and classify', ocr: 'Read scanned pages', antivirus: 'Antivirus scan', embed: 'Prepare meaning search' }
export const JOB: Record<string, string> = { queued: 'Waiting', running: 'Running', succeeded: 'Done', failed: 'Will try again', dead: 'Stopped' }
export const HEALTH: Record<string, string> = { never_checked: 'Never checked', connected: 'Connected', degraded: 'Having problems', blocked: 'Access refused', unreachable: 'Could not be reached' }
export const tone = (s: string) => ['published', 'connected', 'succeeded', 'permitted', 'confirmed'].includes(s) ? 'good' : ['processing_failed', 'rejected', 'dead', 'blocked', 'unreachable', 'refused', 'critical'].includes(s) ? 'bad' : ['validation_pending', 'retry_pending', 'failed', 'degraded', 'important', 'unknown', 'proposed'].includes(s) ? 'wait' : 'plain'
export const words = (s?: string | null) => (s ?? '').replaceAll('_', ' ')
export const subject = (c?: string | null) => SUBJECTS.find(s => s.code === c)?.name ?? null
export const grade = (v: Row) => v.grade_min == null ? null : (v.grade_min === v.grade_max || v.grade_max == null ? 'Grade ' + (v.grade_min || 'R') : `Grades ${v.grade_min || 'R'} to ${v.grade_max}`)
export const when = (t?: string | null) => t ? new Date(t).toLocaleString('en-ZA', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'
export const pct = (n?: number | null) => n == null ? 'Not measured' : Math.round(n * 100) + '%'
export const size = (b?: number | null) => b == null ? 'Unknown' : b < 1e6 ? Math.max(b ? 1 : 0, Math.round(b / 1e3)) + ' KB' : b < 1e9 ? (b / 1e6).toFixed(1) + ' MB' : (b / 1e9).toFixed(2) + ' GB'
export const span = (ms?: number | null) => ms == null ? 'Not started' : ms < 1000 ? ms + ' ms' : ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min'

const ARCHIVE = (import.meta.env.VITE_SOURCE_MONITOR_URL as string | undefined)?.replace(/\/$/, '')
export const hasArchive = Boolean(ARCHIVE)
/** The stored original, through the monitor, which asks the database whether this person may open it. */
export async function original(version: string) {
  const { data } = await supabase!.auth.getSession()
  const r = await fetch(`${ARCHIVE}/original/${version}`, { headers: { authorization: 'Bearer ' + data.session?.access_token } })
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? 'The stored file could not be opened.')
  const name = r.headers.get('content-disposition')?.match(/filename="(.+)"/)?.[1] ?? 'document', url = URL.createObjectURL(await r.blob()), a = document.createElement('a')
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000)
}
