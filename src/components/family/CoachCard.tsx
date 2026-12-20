// Parent Coach Card (G-01): plain "how to help this week" guidance from the
// learner's recent activity. Shows topics, never marks. guardian_coach_card
// refuses unless the learner has consented to share learning progress.
import { useEffect, useState } from 'react'
import { HeartHandshake, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import '../learner/adaptive/adaptive.css'

type Card = { learner_name: string; this_week: { active_days: number; practice_items: number; lessons_completed: number; reviews_due: number }; focus: { topic: string; reason: string }[]; celebrate: { topic: string }[]; tips: string[]; note: string }

export default function CoachCard({ learnerId }: { learnerId: string }) {
  const [card, setCard] = useState<Card | null>(null), [error, setError] = useState(''), [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!supabase || !learnerId) return
    let active = true
    setLoading(true); setError('')
    void supabase.rpc('guardian_coach_card', { p_learner: learnerId }).then(({ data, error }) => {
      if (!active) return
      setLoading(false)
      if (error) setError(error.message); else setCard(data as Card)
    })
    return () => { active = false }
  }, [learnerId])
  if (loading) return <div className="coach-card" role="status"><LoaderCircle size={16} className="spin"/> Preparing this week's coach card…</div>
  if (error) return <div className="coach-card"><p className="form-hint">The coach card is not available: {error}</p></div>
  if (!card) return null
  return <section className="coach-card" aria-labelledby="coach-title">
    <div className="panel-heading"><div><p className="eyebrow">COACH CARD · THIS WEEK</p><h2 id="coach-title">How to help {card.learner_name}</h2></div><HeartHandshake size={22}/></div>
    <div className="coach-week">
      <div><span className="sp-muted">Active days</span><strong>{card.this_week.active_days} of 7</strong></div>
      <div><span className="sp-muted">Practice answers</span><strong>{card.this_week.practice_items}</strong></div>
      <div><span className="sp-muted">Lessons completed</span><strong>{card.this_week.lessons_completed}</strong></div>
      <div><span className="sp-muted">Reviews due</span><strong>{card.this_week.reviews_due}</strong></div>
    </div>
    {card.focus.length > 0 && <p><strong>Focus:</strong> {card.focus.map(f => f.topic).join(', ')} <span className="sp-muted">({card.focus[0].reason.toLowerCase()})</span></p>}
    {card.celebrate.length > 0 && <p><strong>Going well:</strong> {card.celebrate.map(f => f.topic).join(', ')}</p>}
    <ol className="coach-tips">{card.tips.map(tip => <li key={tip}>{tip}</li>)}</ol>
    <p className="form-hint">{card.note}</p>
  </section>
}
