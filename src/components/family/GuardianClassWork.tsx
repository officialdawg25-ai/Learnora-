// Class work results for a parent or guardian, only with the learner's consent to share assessment reports.
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import '../educator/classroom/classroom.css'

type Row = { title: string; topic: string | null; closes_at: string; handed_in_at: string | null; status: string | null; awarded: number | null; out_of: number | null; feedback: string | null }
export default function GuardianClassWork({ learnerId, name }: { learnerId: string; name: string }) {
  const [rows, setRows] = useState<Row[] | null>(null), [denied, setDenied] = useState(false)
  useEffect(() => { let on = true; setRows(null); setDenied(false); if (supabase) void supabase.rpc('class_work_guardian', { p_learner: learnerId }).then(({ data, error }) => { if (!on) return; if (error) setDenied(error.code === '42501'); else setRows(data as Row[]) }); return () => { on = false } }, [learnerId])
  if (denied) return <section className="cw"><h2>Class work</h2><p>{name} has not shared assessment reports with you.</p></section>
  if (!rows) return null
  return <section className="cw"><h2>Class work</h2>{rows.length === 0 ? <p>No class work has been set for {name} yet.</p> : <ul className="cw-list">{rows.map((r, i) => <li key={i}><div><strong>{r.title}</strong>{r.topic && <small>{r.topic}</small>}{r.feedback && <small>Teacher: {r.feedback}</small>}</div>
    <p>{r.handed_in_at ? r.awarded !== null ? `${r.awarded} of ${r.out_of}` : 'Handed in' : Date.parse(r.closes_at) <= Date.now() ? 'Not handed in' : 'Not handed in yet'}</p><p>{new Date(r.closes_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</p></li>)}</ul>}</section>
}
