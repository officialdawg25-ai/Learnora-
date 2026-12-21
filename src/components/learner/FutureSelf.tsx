// My Future Self (O-02). The learner writes where they want to go, in their
// own words, the interests that point there and the next steps they choose.
// Learnora then shows checked opportunity records that match those interests.
// It never predicts a result, ranks the learner or says what they can't do.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, ExternalLink, Plus, Sparkles, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Step = { text: string; done: boolean }
type Related = { id: string; title: string; provider_name: string; type: string; deadline: string | null; source_url: string; application_url: string | null; verified_at: string }
type Data = { aspiration: { statement: string; interests: string[]; steps: Step[]; updated_at: string } | null; related: Related[]; note: string }

export default function FutureSelf({ onNotice }: { onNotice: (m: string) => void }) {
  const [data, setData] = useState<Data | null>(null), [statement, setStatement] = useState(''), [interests, setInterests] = useState('')
  const [steps, setSteps] = useState<Step[]>([]), [newStep, setNewStep] = useState(''), [busy, setBusy] = useState(false)
  function apply(d: Data) {
    setData(d)
    setStatement(d.aspiration?.statement ?? ''); setInterests((d.aspiration?.interests ?? []).join(', ')); setSteps(d.aspiration?.steps ?? [])
  }
  useEffect(() => {
    if (!supabase) return
    void supabase.rpc('my_future_self').then(({ data, error }) => { if (error) onNotice('My Future Self could not load: ' + error.message); else if (data) apply(data as Data) })
  }, [])
  async function save(next: Step[] = steps, e?: FormEvent) {
    e?.preventDefault(); if (!supabase || statement.trim().length < 3) { onNotice('Write a sentence about where you want to go first.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('save_my_aspiration', { p_statement: statement, p_interests: interests.split(',').map(s => s.trim()).filter(Boolean), p_steps: next })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    apply(data as Data); onNotice('Saved. Only you can see this.')
  }
  function addStep() { const t = newStep.trim(); if (!t || steps.length >= 20) return; setSteps(s => [...s, { text: t, done: false }]); setNewStep('') }
  const toggle = (i: number) => { const next = steps.map((s, n) => n === i ? { ...s, done: !s.done } : s); setSteps(next); void save(next) }
  return <section className="future-self">
    <div className="learner-section-title"><div><p className="eyebrow">MY FUTURE SELF</p><h2>Where do you want to go?</h2></div><Sparkles size={20}/></div>
    <form className="form-stack" onSubmit={e => void save(steps, e)}>
      <label>In your own words<textarea rows={2} maxLength={500} value={statement} onChange={e => setStatement(e.target.value)} placeholder="e.g. I want to study civil engineering and build bridges in Limpopo."/></label>
      <label>Interests, separated by commas<input maxLength={400} value={interests} onChange={e => setInterests(e.target.value)} placeholder="engineering, maths, building"/></label>
      <div className="future-steps">
        <p className="eyebrow">MY NEXT STEPS</p>
        {steps.length === 0 && <p className="form-hint">Add small steps you can take, like “Ask my teacher about Physical Sciences” or “Find the closing date for my first-choice bursary”.</p>}
        <ul>{steps.map((s, i) => <li key={i} className={s.done ? 'done' : ''}>
          <button type="button" className="step-check" aria-pressed={s.done} aria-label={s.done ? 'Mark not done' : 'Mark done'} onClick={() => toggle(i)}>{s.done ? <Check size={14}/> : null}</button>
          <span>{s.text}</span>
          <button type="button" className="text-button" aria-label="Remove step" onClick={() => setSteps(st => st.filter((_, n) => n !== i))}><X size={14}/></button></li>)}</ul>
        <div className="future-add"><input maxLength={200} value={newStep} onChange={e => setNewStep(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addStep() } }} placeholder="Add a step" aria-label="New step"/><button type="button" className="button button-outline" onClick={addStep}><Plus size={14}/> Add</button></div>
      </div>
      <button className="button button-dark" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      <p className="form-hint">Only you can see this. You can change it at any time.</p>
    </form>
    {data?.aspiration && <div className="future-related">
      <p className="eyebrow">CHECKED OPPORTUNITIES THAT MATCH YOUR INTERESTS</p>
      {data.related.length === 0 ? <p className="form-hint">No checked records match your interests yet. New records appear here once a person has checked them against the official source.</p>
        : <ul>{data.related.map(r => <li key={r.id}><strong>{r.title}</strong><small>{r.provider_name} · {r.type.replace(/_/g, ' ')} · {r.deadline ? 'closes ' + r.deadline : 'no closing date listed'} · checked {r.verified_at.slice(0, 10)}</small>
            <a href={r.source_url} target="_blank" rel="noreferrer">Official page <ExternalLink size={12}/></a></li>)}</ul>}
      <p className="form-hint">{data.note}</p>
    </div>}
  </section>
}
