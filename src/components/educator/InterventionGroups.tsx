// Intervention planner (E-03): learners grouped by the topic to reteach, from
// recent starting-point checks and unresolved mix-ups. Only the class's
// educators can call class_intervention_groups; learners never see groups.
import { useState } from 'react'
import { LoaderCircle, UsersRound } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import '../learner/adaptive/adaptive.css'

type Group = { competency_id: string; topic: string; size: number; learners: { learner_user_id: string; name: string }[]; reasons: string[]; hints: string[] }

export default function InterventionGroups({ classes, onNotice }: { classes: { id: string; name: string }[]; onNotice: (m: string) => void }) {
  const [classId, setClassId] = useState(classes[0]?.id ?? ''), [groups, setGroups] = useState<Group[] | null>(null), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  async function load() {
    if (!supabase || !classId) return
    setBusy(true)
    const { data, error } = await supabase.rpc('class_intervention_groups', { p_class: classId })
    setBusy(false)
    if (error) { onNotice('Intervention groups are unavailable: ' + error.message); setGroups(null); return }
    const d = data as { groups: Group[]; note: string }
    setGroups(d.groups); setNote(d.note)
  }
  if (!classes.length) return null
  return <section className="studio-panel intervention-groups">
    <div className="panel-heading"><div><p className="eyebrow">INTERVENTION PLANNER</p><h3>Who needs which reteach</h3></div><UsersRound size={20}/></div>
    <div className="educator-course-roster-controls"><label>Class<select value={classId} onChange={e => { setClassId(e.target.value); setGroups(null) }}>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <button className="button button-outline" disabled={busy || !classId} onClick={() => void load()}>{busy ? <LoaderCircle size={14} className="spin"/> : null} Plan groups</button></div>
    {groups && (groups.length === 0 ? <p className="form-hint">No groups yet. Groups appear when learners complete starting-point checks or show a common mix-up in practice.</p>
      : <div className="intervention-list" aria-live="polite">{groups.map(g => <article key={g.competency_id} className="marking-item">
          <h4>{g.topic} <span className="sp-muted">· {g.size} learner{g.size === 1 ? '' : 's'}</span></h4>
          <p>{g.learners.map(l => l.name).join(', ')}</p>
          <p className="sp-muted">{g.reasons.join(' · ')}</p>
          {g.hints.length > 0 && <p><strong>Reteach ideas:</strong> {g.hints.join(' · ')}</p>}
        </article>)}<p className="form-hint">{note}</p></div>)}
  </section>
}
