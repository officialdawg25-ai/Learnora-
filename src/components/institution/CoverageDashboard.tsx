// Institution coverage (N-01). Shows how far classes have got through their
// topics, from learners' evidence. Any group of fewer than 5 learners is not
// shown, and a split is hidden when one side would be under 5, so no
// individual learner can be picked out.
import { useEffect, useState } from 'react'
import { BarChart3, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Coverage = {
  min_group: number; note: string
  classes: { class_id: string; name: string; grade_or_level: string | null; learners: number | null; suppressed: boolean }[]
  topics: { class: string; topic: string; learners_with_evidence: number; split_suppressed: boolean; developing_or_below: number | null; demonstrated_or_mastered: number | null }[]
}

export default function CoverageDashboard({ organisationId, onNotice }: { organisationId: string; onNotice: (m: string) => void }) {
  const [data, setData] = useState<Coverage | null>(null), [denied, setDenied] = useState(false)
  useEffect(() => {
    if (!supabase) return
    let live = true
    setData(null); setDenied(false)
    void supabase.rpc('institution_coverage', { p_org: organisationId }).then(({ data, error }) => {
      if (!live) return
      if (error) { if (error.code === '42501') setDenied(true); else onNotice('Coverage could not load: ' + error.message); return }
      setData(data as Coverage)
    })
    return () => { live = false }
  }, [organisationId])
  if (denied) return null
  return <section className="studio-panel coverage-panel">
    <div className="panel-heading"><div><p className="eyebrow">CURRICULUM COVERAGE</p><h2>Where classes are, by topic</h2></div><BarChart3 size={22}/></div>
    {!data ? <p className="form-hint"><LoaderCircle size={14} className="spin"/> Loading…</p> : <>
      <div className="coverage-classes">{data.classes.length === 0 ? <p className="form-hint">No classes yet.</p> : data.classes.map(c =>
        <div key={c.class_id} className="coverage-class"><strong>{c.name}</strong><small>{c.grade_or_level ?? '—'}</small><span>{c.suppressed ? `Fewer than ${data.min_group} learners` : `${c.learners} learners`}</span></div>)}</div>
      {data.topics.length === 0 ? <p className="form-hint">Topic coverage appears once at least {data.min_group} learners in a class have evidence on a topic.</p>
        : <table className="coverage-table"><caption className="sr-only">Topic coverage by class</caption>
          <thead><tr><th scope="col">Class</th><th scope="col">Topic</th><th scope="col">Learners with evidence</th><th scope="col">Still building</th><th scope="col">Shown it</th></tr></thead>
          <tbody>{data.topics.map((t, i) => {
            const pct = t.demonstrated_or_mastered != null ? Math.round(100 * t.demonstrated_or_mastered / t.learners_with_evidence) : null
            return <tr key={i}><td>{t.class}</td><td>{t.topic}</td><td>{t.learners_with_evidence}</td>
              {t.split_suppressed ? <td colSpan={2} className="coverage-hidden">Split hidden: a group would be under {data.min_group}</td>
                : <><td>{t.developing_or_below}</td><td><span className="coverage-bar" aria-hidden="true"><span style={{ width: pct + '%' }}/></span>{t.demonstrated_or_mastered} ({pct}%)</td></>}</tr>
          })}</tbody></table>}
      <p className="form-hint">{data.note} “Shown it” means demonstrated or mastered so far.</p>
    </>}
  </section>
}
