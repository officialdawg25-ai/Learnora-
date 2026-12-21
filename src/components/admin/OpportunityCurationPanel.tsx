// Opportunity curation (O-01). One person adds a record from the official
// source; a different person opens that source, checks every field and
// publishes. Learners see a record only while it is published, checked within
// 180 days, before its deadline and with a working source link.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CheckCircle2, ExternalLink, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Opp = {
  id: string; title: string; provider_name: string; opportunity_type: string; description: string | null; source_url: string
  application_url: string | null; region: string | null; deadline: string | null; publication_status: string; verified_at: string | null
  verification_source: string | null; source_status: string; curation_notes: string | null; added_by: string | null
  verified_by_name: string | null; visible_to_learners: boolean; flags: string[]
}
const TYPES = ['bursary', 'scholarship', 'university_programme', 'college_programme', 'internship', 'skills_programme', 'competition', 'educational_event', 'career_exploration']
const FLAG: Record<string, string> = { review_due: 'Check again: last checked over 90 days ago', hidden_stale: 'Hidden: not checked for 180 days', deadline_soon: 'Deadline within 14 days', deadline_passed: 'Hidden: deadline has passed', source_broken: 'Hidden: source link marked broken' }
const blank = { id: '', title: '', provider_name: '', opportunity_type: 'bursary', description: '', source_url: '', application_url: '', region: '', deadline: '', curation_notes: '' }

export default function OpportunityCurationPanel({ onNotice }: { onNotice: (m: string) => void }) {
  const [items, setItems] = useState<Opp[] | null>(null), [denied, setDenied] = useState(false)
  const [form, setForm] = useState(blank), [checked, setChecked] = useState<Record<string, string>>({}), [busy, setBusy] = useState('')
  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('list_opportunities_for_curation')
    if (error) { if (error.code === '42501') setDenied(true); else onNotice('Opportunities could not load: ' + error.message); setItems([]); return }
    setItems(data as Opp[])
  }
  useEffect(() => { void load() }, [])
  async function save(e: FormEvent) {
    e.preventDefault(); if (!supabase) return
    setBusy('form')
    const { error } = await supabase.rpc('upsert_opportunity', { p: { ...form, id: form.id || null } })
    setBusy('')
    if (error) { onNotice(error.message); return }
    onNotice(form.id ? 'Changes saved. The record is hidden until someone else checks it again.' : 'Draft added. A different person must check it against the official source before learners see it.')
    setForm(blank); await load()
  }
  async function decide(o: Opp, decision: 'publish' | 'return' | 'withdraw') {
    if (!supabase) return
    setBusy(o.id)
    const { error } = await supabase.rpc('verify_opportunity', { p_id: o.id, p_decision: decision, p_checked: checked[o.id] ?? '' })
    setBusy('')
    if (error) { onNotice(error.message); return }
    onNotice(decision === 'publish' ? 'Published. Learners can see it until the deadline or for 180 days, whichever comes first.' : decision === 'return' ? 'Returned to the person who added it, with your note.' : 'Withdrawn.')
    await load()
  }
  async function source(o: Opp, status: 'ok' | 'broken') {
    if (!supabase) return
    setBusy(o.id)
    const { error } = await supabase.rpc('mark_opportunity_source', { p_id: o.id, p_status: status })
    setBusy('')
    if (error) onNotice(error.message); else { onNotice(status === 'broken' ? 'Marked broken. Learners no longer see it.' : 'Source marked working.'); await load() }
  }
  const edit = (o: Opp) => setForm({ id: o.id, title: o.title, provider_name: o.provider_name, opportunity_type: o.opportunity_type, description: o.description ?? '', source_url: o.source_url, application_url: o.application_url ?? '', region: o.region ?? '', deadline: o.deadline ?? '', curation_notes: o.curation_notes ?? '' })
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }))
  if (denied) return null
  return <section className="studio-panel admin-queue curation-panel">
    <div className="panel-heading"><div><p className="eyebrow">OPPORTUNITY QUALITY</p><h2>Bursaries, programmes and opportunities</h2></div><CheckCircle2 size={22}/></div>
    <p className="form-hint">Add only what the official page says. Never guess a requirement or a deadline. A different person checks the official source before anything is published.</p>
    <form className="form-stack builder-form curation-form" onSubmit={save}>
      <div className="form-row"><label>Title<input required maxLength={200} value={form.title} onChange={set('title')}/></label><label>Provider<input required maxLength={200} value={form.provider_name} onChange={set('provider_name')}/></label></div>
      <div className="form-row"><label>Type<select value={form.opportunity_type} onChange={set('opportunity_type')}>{TYPES.map(t => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}</select></label><label>Closing date (from the official page)<input type="date" value={form.deadline} onChange={set('deadline')}/></label></div>
      <label>Official source link (https)<input required type="url" pattern="https://.*" value={form.source_url} onChange={set('source_url')} placeholder="https://…"/></label>
      <label>Application link (optional)<input type="url" pattern="https://.*" value={form.application_url} onChange={set('application_url')}/></label>
      <div className="form-row"><label>Region<input maxLength={120} value={form.region} onChange={set('region')} placeholder="e.g. Limpopo"/></label><span/></div>
      <label>Summary, in the provider's own terms<textarea rows={3} maxLength={2000} value={form.description} onChange={set('description')}/></label>
      <label>Notes for the checker<textarea rows={2} maxLength={2000} value={form.curation_notes} onChange={set('curation_notes')}/></label>
      <div className="sp-actions"><button className="button button-dark" disabled={busy === 'form'}>{form.id ? 'Save changes' : 'Add draft'}</button>{form.id && <button type="button" className="button button-outline" onClick={() => setForm(blank)}>Cancel edit</button>}</div>
    </form>
    {items === null ? <p className="form-hint"><LoaderCircle size={14} className="spin"/> Loading…</p>
      : items.length === 0 ? <p className="form-hint">No opportunity records yet.</p>
      : items.map(o => <article className="admin-row curation-row" key={o.id}>
        <div>
          <strong>{o.title}</strong>
          <small>{o.provider_name} · {o.opportunity_type.replace(/_/g, ' ')} · {o.deadline ? 'closes ' + o.deadline : 'no closing date'}</small>
          <small>Status: {o.publication_status}{o.visible_to_learners ? ' · visible to learners' : ' · not visible to learners'} · added by {o.added_by ?? 'unknown'}{o.verified_by_name ? ' · checked by ' + o.verified_by_name + (o.verified_at ? ' on ' + o.verified_at.slice(0, 10) : '') : ''}</small>
          {o.flags.map(f => <span key={f} className={'curation-flag ' + f}>{FLAG[f] ?? f}</span>)}
          {o.verification_source && <small>Checked: {o.verification_source}</small>}
          {o.curation_notes && <small>Notes: {o.curation_notes}</small>}
          <a href={o.source_url} target="_blank" rel="noreferrer">Open official source <ExternalLink size={12}/></a>
          <label>What you checked on the official page<input value={checked[o.id] ?? ''} maxLength={500} onChange={e => setChecked(c => ({ ...c, [o.id]: e.target.value }))} placeholder="e.g. Title, closing date and eligibility match the provider's page"/></label>
        </div>
        <div className="admin-actions">
          {o.publication_status !== 'published' && <button className="button button-dark" disabled={busy === o.id} onClick={() => void decide(o, 'publish')}>Checked: publish</button>}
          {o.publication_status === 'published' && <button className="button button-dark" disabled={busy === o.id} onClick={() => void decide(o, 'publish')}>Checked again</button>}
          <button className="button button-outline" disabled={busy === o.id} onClick={() => void decide(o, 'return')}>Return with note</button>
          <button className="button button-outline" disabled={busy === o.id} onClick={() => void decide(o, 'withdraw')}>Withdraw</button>
          <button className="button button-outline" disabled={busy === o.id} onClick={() => void source(o, o.source_status === 'broken' ? 'ok' : 'broken')}>{o.source_status === 'broken' ? 'Link works again' : 'Link is broken'}</button>
          <button className="button button-outline" onClick={() => edit(o)}>Edit</button>
        </div>
      </article>)}
  </section>
}
