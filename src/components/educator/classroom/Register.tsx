// The class register for a day. It writes to the attendance record that families already see.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { missing, NOT_ON, plural } from './shared'

type Status = 'present' | 'absent' | 'late' | 'excused'
type Row = { learner_user_id: string; name: string; status: Status | null; note: string | null; absent_30: number }
const CHOICES: [Status, string][] = [['present', 'Present'], ['absent', 'Absent'], ['late', 'Late'], ['excused', 'Excused']]
const day = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)

export default function Register({ classId, onNotice }: { classId: string; onNotice: (m: string) => void }) {
  const [date, setDate] = useState(day(new Date())), [rows, setRows] = useState<Row[] | null>(null), [saved, setSaved] = useState(''), [busy, setBusy] = useState(false), [why, setWhy] = useState('')
  const load = useCallback(async () => {
    if (!supabase || !date) return
    setRows(null); setWhy('')
    const { data, error } = await supabase.rpc('class_register', { p_class: classId, p_date: date })
    if (error) { setWhy(missing(error) ? NOT_ON : 'The register could not load. Check your connection.'); return }
    setRows(data as Row[]); setSaved(JSON.stringify(data))
  }, [classId, date])
  useEffect(() => { void load() }, [load])
  const set = (id: string, p: Partial<Row>) => setRows(r => r!.map(x => (x.learner_user_id === id ? { ...x, ...p } : x)))
  const left = rows?.filter(r => !r.status).length ?? 0, changed = !!rows && JSON.stringify(rows) !== saved
  async function save() {
    if (!supabase || !rows) return
    setBusy(true); setWhy('')
    const { error } = await supabase.rpc('class_register_save', { p_class: classId, p_date: date, p_rows: rows.filter(r => r.status).map(r => ({ learner_user_id: r.learner_user_id, status: r.status, note: r.note ?? '' })) })
    setBusy(false)
    if (error) { setWhy('Not saved. ' + error.message); return }
    onNotice(left ? `Saved. ${plural(left, 'learner')} not recorded yet.` : 'The register is saved.'); void load()
  }
  return <div><h2>Register</h2><p>Families see this on their attendance page. They get a message when a learner is absent, late or excused.</p>
    <div className="cw-row"><label>Day<input type="date" value={date} max={day(new Date())} min={day(new Date(Date.now() - 14 * 864e5))} onChange={e => { if (!changed || window.confirm('Leave this day without saving?')) setDate(e.target.value) }}/></label>{rows && rows.length > 0 && left > 0 && <button className="button button-outline" onClick={() => setRows(rows.map(r => (r.status ? r : { ...r, status: 'present' })))}>Mark the rest present</button>}</div>
    {why && <p className="cw-alert" role="alert">{why}</p>}
    {!rows ? !why && <p role="status">Loading the register…</p> : rows.length === 0 ? <p>No learners have joined this class yet.</p> : <><ul className="cw-register">{rows.map(r => <li key={r.learner_user_id}><div><strong>{r.name}</strong>{r.absent_30 > 0 && <small>Absent {plural(r.absent_30, 'day')} in the past 30</small>}</div>
      <fieldset><legend className="sr-only">{r.name}</legend>{CHOICES.map(([s, t]) => <label key={s} className={r.status === s ? 'on ' + s : ''}><input type="radio" name={r.learner_user_id} checked={r.status === s} onChange={() => set(r.learner_user_id, { status: s })}/>{t}</label>)}</fieldset>
      {r.status && r.status !== 'present' && <input className="cw-reason" aria-label={`Reason for ${r.name}`} maxLength={300} placeholder="Reason, if known. The family can read this." value={r.note ?? ''} onChange={e => set(r.learner_user_id, { note: e.target.value })}/>}</li>)}</ul>
      <div className="cw-actions cw-stick"><button className="button button-dark" disabled={busy || !changed} onClick={() => void save()}>{busy ? 'Saving…' : 'Save the register'}</button><span role="status">{left ? `${plural(left, 'learner')} not recorded` : changed ? 'Not saved yet' : 'Saved'}</span></div></>}
  </div>
}
