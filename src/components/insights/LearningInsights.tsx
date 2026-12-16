import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, Lightbulb } from 'lucide-react'
import { supabase } from '../../lib/supabase'

// Explainable mastery and risk signals for one learner. All rules run in the
// database (learning_intelligence migration); this component only displays
// the result and the reason behind it.
type Signal = { id: string; type: string; severity: 'low' | 'medium' | 'high'; explanation: string; suggested_action: string; status: string }
type Overview = { allowed: boolean; reason?: string; capacity?: string; note?: string; signals?: Signal[] }
type Mastery = { mastery_state: string; rationale: string | null; evidence_count: number; competencies: { title: string } | null }
const LABEL: Record<string, string> = { inactivity: 'Learning activity', low_scores: 'Assessment results', falling_scores: 'Result trend', attendance: 'Attendance', missed_live_classes: 'Live classes' }
const STATE: Record<string, string> = { introduced: 'Introduced', developing: 'Developing', demonstrated: 'Demonstrated', mastered: 'Mastered' }

export default function LearningInsights({ learnerId, audience, onUpgrade }: { learnerId: string; audience: 'learner' | 'guardian'; onUpgrade?: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null), [mastery, setMastery] = useState<Mastery[]>([]), [loading, setLoading] = useState(true)
  async function load() {
    if (!supabase || !learnerId) return; setLoading(true)
    const [o, m] = await Promise.all([
      supabase.rpc('learner_risk_overview', { p_learner: learnerId }),
      supabase.from('learner_competency_mastery').select('mastery_state,rationale,evidence_count,competencies(title)').eq('learner_user_id', learnerId).order('evaluated_at', { ascending: false }).limit(30)])
    setOverview((o.data as Overview) ?? { allowed: false, reason: 'unavailable' }); setMastery((m.data ?? []) as unknown as Mastery[]); setLoading(false)
  }
  useEffect(() => { void load() }, [learnerId])
  async function acknowledge(id: string) { if (!supabase) return; await supabase.rpc('acknowledge_risk_signal', { p_signal_id: id }); await load() }
  if (loading) return <p className="insights-muted">Loading learning insights…</p>
  const signals = overview?.signals ?? []
  return <section className="insights" aria-label="Learning insights">
    <div className="insights-col"><h3><Lightbulb size={16} /> Topic mastery</h3>
      {mastery.length === 0 ? <p className="insights-muted">Mastery appears here once assessments, projects or educator observations are recorded against curriculum topics.</p> :
        <ul className="mastery-list">{mastery.map((m, i) => <li key={i}><div><strong>{m.competencies?.title ?? 'Topic'}</strong><span className={'mastery-chip ' + m.mastery_state}>{STATE[m.mastery_state] ?? m.mastery_state}</span></div>{m.rationale && <small>{m.rationale}</small>}</li>)}</ul>}
    </div>
    <div className="insights-col"><h3><AlertTriangle size={16} /> {audience === 'learner' ? 'Things to look at' : 'Early warnings'}</h3>
      {!overview?.allowed ? (overview?.reason === 'not_in_plan'
        ? <div className="insights-upsell"><p>Explained early warnings with suggested next steps are part of the Family Plus plan.</p>{onUpgrade && <button className="button button-dark small" onClick={onUpgrade}>See plans</button>}</div>
        : <p className="insights-muted">Insights are not available for this learner.</p>)
        : signals.length === 0 ? <p className="insights-ok"><CheckCircle2 size={15} /> Nothing needs attention right now.</p>
        : <ul className="signal-list">{signals.map(s => <li key={s.id} className={'signal ' + s.severity}><div className="signal-head"><strong>{LABEL[s.type] ?? s.type}</strong><span>{s.severity === 'high' ? 'Needs attention' : s.severity === 'medium' ? 'Worth a check-in' : 'For awareness'}</span></div><p>{s.explanation}</p><p className="signal-action"><Info size={13} /> {s.suggested_action}</p>{s.status === 'open' && <button className="text-button" onClick={() => void acknowledge(s.id)}>Mark as discussed</button>}{s.status === 'acknowledged' && <small>Discussed</small>}</li>)}</ul>}
      {overview?.note && <p className="insights-note">{overview.note}</p>}
    </div>
  </section>
}
