// Educator class insights (E-01) and the misconception radar: where the class
// is on each topic, the common mix-ups and each learner's starting point from
// recent checks. Data comes from class_mastery_insights, which only the
// class's educators can call.
import { useState } from 'react'
import { BarChart3, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import '../learner/adaptive/adaptive.css'

type Topic = { competency_id: string; topic: string; learners: number; introduced: number; developing: number; demonstrated: number; mastered: number; not_enough_evidence: number; needs_support: number }
type Insights = { class_size: number; learners_with_evidence: number; topics: Topic[]; misconceptions: { title: string; topic: string; hint: string | null; learners: number }[]; start_here: { learner: string; learner_user_id: string; target: string; start_with: string; checked_on: string }[]; note: string }
const STATES = ['introduced', 'developing', 'demonstrated', 'mastered'] as const
const LABEL: Record<string, string> = { introduced: 'Introduced', developing: 'Developing', demonstrated: 'Demonstrated', mastered: 'Mastered' }

export default function ClassInsights({ classes, onNotice }: { classes: { id: string; name: string }[]; onNotice: (m: string) => void }) {
  const [classId, setClassId] = useState(classes[0]?.id ?? ''), [data, setData] = useState<Insights | null>(null), [busy, setBusy] = useState(false)
  async function load() {
    if (!supabase || !classId) return
    setBusy(true)
    const { data, error } = await supabase.rpc('class_mastery_insights', { p_class: classId })
    setBusy(false)
    if (error) { onNotice('Class insights are unavailable: ' + error.message); setData(null); return }
    setData(data as Insights)
  }
  if (!classes.length) return null
  return <section className="studio-panel class-insights">
    <div className="panel-heading"><div><p className="eyebrow">CLASS INSIGHTS</p><h3>What your class understands</h3></div><BarChart3 size={20}/></div>
    <div className="educator-course-roster-controls"><label>Class<select value={classId} onChange={e => { setClassId(e.target.value); setData(null) }}>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <button className="button button-outline" disabled={busy || !classId} onClick={() => void load()}>{busy ? <LoaderCircle size={14} className="spin"/> : null} Show insights</button></div>
    {data && <div className="insights-grid" aria-live="polite">
      <p className="form-hint">{data.learners_with_evidence} of {data.class_size} learners have topic evidence so far.</p>
      {data.topics.length === 0 ? <p className="form-hint">No topic evidence yet. It builds as learners complete tagged practice, assessments and starting-point checks.</p>
      : <><div className="insights-legend">{STATES.map(s => <span key={s}><i className={'s-' + s}/>{LABEL[s]}</span>)}</div>
        <div className="scroll"><table className="sp-table"><thead><tr><th>Topic</th><th>Spread</th><th>Need support</th><th>Not enough evidence</th></tr></thead><tbody>
          {data.topics.map(t => <tr key={t.competency_id}><td>{t.topic}</td>
            <td><div className="insights-bar" role="img" aria-label={STATES.map(s => `${LABEL[s]} ${t[s]}`).join(', ')}>{STATES.map(s => t[s] > 0 && <span key={s} className={'s-' + s} style={{ width: `${(t[s] / t.learners) * 100}%` }}/>)}</div></td>
            <td>{t.needs_support} of {t.learners}</td><td>{t.not_enough_evidence}</td></tr>)}
        </tbody></table></div></>}
      {data.misconceptions.length > 0 && <div><p className="eyebrow">MISCONCEPTION RADAR</p><ul className="sp-lessons">{data.misconceptions.map(m => <li key={m.title + m.topic}><strong>{m.title}</strong> <span className="sp-muted">· {m.topic} · {m.learners} learner{m.learners === 1 ? '' : 's'}{m.hint ? ` · Reteach idea: ${m.hint}` : ''}</span></li>)}</ul></div>}
      {data.start_here.length > 0 && <div><p className="eyebrow">STARTING POINTS FROM RECENT CHECKS</p><ul className="sp-lessons">{data.start_here.map(s => <li key={s.learner_user_id}>{s.learner}: start with <strong>{s.start_with}</strong> <span className="sp-muted">before {s.target} · {new Date(s.checked_on).toLocaleDateString()}</span></li>)}</ul></div>}
      <p className="form-hint">{data.note}</p>
    </div>}
  </section>
}
