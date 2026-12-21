// Class roster import and export (N-02). The import invites people who
// already have a Learnora account; it never creates accounts and sends no
// email. Each person accepts the invitation before they join the class. The
// export holds names, roles and status only, never email addresses.
import { useState } from 'react'
import { Download, FileUp, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { rosterRowsFromCsv, toCsv } from '../../lib/csv'
import type { RosterRow } from '../../lib/csv'

type Result = { email: string; result: 'invited' | 'already_member' | 'not_found' | 'rejected'; reason?: string }
type Summary = { invited: number; already_member: number; not_found: number; rejected: number; rows: Result[]; note: string }
const LABEL: Record<Result['result'], string> = { invited: 'Invited', already_member: 'Already in the class', not_found: 'No account yet', rejected: 'Not imported' }

export default function RosterTools({ classId, className, onNotice }: { classId: string; className: string; onNotice: (m: string) => void }) {
  const [text, setText] = useState(''), [preview, setPreview] = useState<{ rows: RosterRow[]; skipped: number } | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null), [busy, setBusy] = useState(false)
  function read(t: string) { setText(t); setSummary(null); setPreview(t.trim() ? rosterRowsFromCsv(t) : null) }
  async function file(f: File | undefined) {
    if (!f) return
    if (f.size > 200_000) { onNotice('That file is too large. Import up to 200 rows at a time.'); return }
    read(await f.text())
  }
  async function importRows() {
    if (!supabase || !preview?.rows.length) return
    if (preview.rows.length > 200) { onNotice('Import up to 200 rows at a time. Split the file and import each part.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('import_class_roster', { p_class: classId, p_rows: preview.rows })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    setSummary(data as Summary); onNotice(`${(data as Summary).invited} invited to ${className}.`)
  }
  async function exportRows() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('export_class_roster', { p_class: classId })
    if (error) { onNotice(error.message); return }
    const rows = (data as { name: string; role: string; status: string; added_on: string }[]).map(r => [r.name, r.role, r.status, r.added_on])
    const url = URL.createObjectURL(new Blob([toCsv(['name', 'role', 'status', 'added_on'], rows)], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = className.replace(/[^\w-]+/g, '_') + '_roster.csv'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <section className="roster-tools">
    <p className="eyebrow">CLASS ROSTER · {className}</p>
    <p className="form-hint">Upload a CSV with an <b>email</b> column and an optional <b>role</b> column (learner, educator or assistant), or paste one email per line. Only people who already have a Learnora account are invited. No email is sent: they see the invitation when they sign in.</p>
    <div className="roster-inputs">
      <label className="button button-outline roster-file"><FileUp size={15}/> Choose CSV file<input type="file" accept=".csv,text/csv,text/plain" onChange={e => void file(e.target.files?.[0])}/></label>
      <button type="button" className="button button-outline" onClick={() => void exportRows()}><Download size={15}/> Export roster (no emails)</button>
    </div>
    <label>Or paste rows<textarea rows={4} value={text} onChange={e => read(e.target.value)} placeholder={'email,role\nthandi@example.org,learner'}/></label>
    {preview && <p className="form-hint" role="status">{preview.rows.length} row{preview.rows.length === 1 ? '' : 's'} ready{preview.skipped ? `, ${preview.skipped} empty or repeated skipped` : ''}.{preview.rows.length > 200 ? ' That is more than 200: split the file.' : ''}</p>}
    <button type="button" className="button button-dark" disabled={busy || !preview?.rows.length} onClick={() => void importRows()}>{busy ? <><LoaderCircle size={14} className="spin"/> Importing…</> : 'Send invitations'}</button>
    {summary && <div className="roster-summary">
      <p><b>{summary.invited}</b> invited · <b>{summary.already_member}</b> already in the class · <b>{summary.not_found}</b> without an account · <b>{summary.rejected}</b> not imported</p>
      <ul>{summary.rows.filter(r => r.result !== 'invited').map((r, i) => <li key={i}><span>{r.email}</span><span className={'roster-' + r.result}>{LABEL[r.result]}</span>{r.reason && <small>{r.reason}</small>}</li>)}</ul>
      <p className="form-hint">{summary.note}</p>
    </div>}
  </section>
}
