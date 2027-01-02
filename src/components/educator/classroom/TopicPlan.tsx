// Topics planned and taught, beside what the class has shown on each.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { missing, NOT_ON, type Topic } from './shared'

type Row = { competency_id: string; code: string; title: string; description: string | null; planned_for: string | null; taught_on: string | null; note: string; evidence: number; secure: number }

export default function TopicPlan({ classId, topics, onNotice }: { classId: string; topics: Topic[]; onNotice: (m: string) => void }) {
  const frameworks = [...new Map(topics.map(t => [t.framework_id, t.framework])).entries()]
  const [fw, setFw] = useState(frameworks[0]?.[0] ?? ''), [rows, setRows] = useState<Row[] | null>(null), [why, setWhy] = useState('')
  const load = useCallback(async () => {
    if (!supabase || !fw) return
    setRows(null); setWhy('')
    const { data, error } = await supabase.rpc('class_topic_plan', { p_class: classId, p_framework: fw })
    if (error) setWhy(missing(error) ? NOT_ON : 'The topics could not load. Check your connection.'); else setRows(data as Row[])
  }, [classId, fw])
  useEffect(() => { void load() }, [load])
  async function save(r: Row, p: Partial<Row>) {
    if (!supabase) return
    const next = { ...r, ...p }; setRows(x => x!.map(y => (y.competency_id === r.competency_id ? next : y)))
    const { error } = await supabase.rpc('class_topic_save', { p_class: classId, p_competency: r.competency_id, p_planned: next.planned_for || null, p_taught: next.taught_on || null, p_note: next.note })
    if (error) { setRows(x => x!.map(y => (y.competency_id === r.competency_id ? r : y))); onNotice(`${r.title}: not saved. ${error.message}`) }
  }
  if (!frameworks.length) return <div><h2>Topics</h2><p>No curriculum has been published yet. A curriculum reviewer checks each one against its official document before teachers can plan with it.</p></div>
  const taught = rows?.filter(r => r.taught_on).length ?? 0, today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), late = rows?.filter(r => !r.taught_on && r.planned_for && r.planned_for < today).length ?? 0
  return <div><h2>Topics</h2><p>Taught is what you covered. Shown is what learners have done on it. A topic that is taught but not shown needs another look.</p>
    <label className="cw-pick">Curriculum<select value={fw} onChange={e => setFw(e.target.value)}>{frameworks.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    {why && <p className="cw-alert" role="alert">{why}</p>}{!rows ? !why && <p role="status">Loading topics…</p> : <><p><strong>{taught} of {rows.length}</strong> topics taught.{late > 0 && ` ${late} planned for an earlier date and not taught yet.`}</p>
      <div className="cw-scroll" tabIndex={0} role="region" aria-label="Topics"><table><thead><tr><th scope="col">Topic</th><th scope="col">Planned</th><th scope="col">Taught</th><th scope="col">Shown by learners</th></tr></thead><tbody>{rows.map(r => <tr key={r.competency_id}><th scope="row">{r.title}<small>{r.code}</small></th>
        <td><input type="date" aria-label={`${r.title}: planned for`} value={r.planned_for ?? ''} onChange={e => void save(r, { planned_for: e.target.value || null })}/></td>
        <td><input type="date" aria-label={`${r.title}: taught on`} max={today} value={r.taught_on ?? ''} onChange={e => void save(r, { taught_on: e.target.value || null })}/></td>
        <td>{r.evidence ? `${r.secure} of ${r.evidence} with work on it` : 'No work yet'}</td></tr>)}</tbody></table></div></>}
  </div>
}
