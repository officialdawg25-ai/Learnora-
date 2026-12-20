// Reviewed multilingual glossary. Editors propose terms with a source; a
// different person approves them. Only approved terms reach learners.
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Languages, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Term = { id: string; concept_key: string; language_code: string; term: string; definition: string | null; source_note: string | null; status: string; author: string | null; reviewer: string | null; review_notes: string | null }
const LANGS: [string, string][] = [['en', 'English'], ['ts', 'Xitsonga'], ['nso', 'Sepedi'], ['zu', 'isiZulu'], ['xh', 'isiXhosa'], ['af', 'Afrikaans'], ['st', 'Sesotho'], ['tn', 'Setswana'], ['ve', 'Tshivenda'], ['ss', 'siSwati'], ['nr', 'isiNdebele']]

export default function GlossaryPanel({ onNotice }: { onNotice: (m: string) => void }) {
  const [terms, setTerms] = useState<Term[] | null>(null), [denied, setDenied] = useState(false), [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ concept_key: '', language_code: 'ts', term: '', definition: '', source_note: '', subject: '' })
  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('list_glossary_for_review', { p_language: null })
    if (error) { if ((error as any).code === '42501') setDenied(true); else onNotice(error.message); setTerms([]); return }
    setTerms((data ?? []) as Term[])
  }
  useEffect(() => { void load() }, [])
  async function save(e: FormEvent) {
    e.preventDefault(); if (!supabase) return
    setBusy(true)
    const { error } = await supabase.rpc('upsert_glossary_term', { p_term: form })
    setBusy(false)
    if (error) { onNotice(error.message); return }
    onNotice('Term saved as a draft. A different reviewer must approve it before learners see it.')
    setForm(f => ({ ...f, concept_key: '', term: '', definition: '' })); void load()
  }
  async function decide(t: Term, decision: 'approve' | 'return' | 'retire') {
    if (!supabase) return
    const notes = decision === 'return' ? window.prompt('What needs to change?') ?? '' : null
    if (decision === 'return' && !notes) return
    const { error } = await supabase.rpc('review_glossary_term', { p_id: t.id, p_decision: decision, p_notes: notes })
    if (error) { onNotice(error.message); return }
    void load()
  }
  if (denied) return null
  return <section className="studio-panel">
    <div className="panel-heading"><div><p className="eyebrow">MULTILINGUAL GLOSSARY</p><h3>Home-language terms</h3></div><Languages size={20}/></div>
    <p className="form-hint">Learnora shows a home-language term only after a reviewer who did not write it approves it. Record where each term comes from, for example a published terminology list or a named native-speaker reviewer.</p>
    <form className="form-stack builder-form" onSubmit={save}>
      <div className="form-row"><label>Concept key<input required pattern="[a-z0-9][a-z0-9._\-]{1,80}" value={form.concept_key} onChange={e => setForm({ ...form, concept_key: e.target.value })} placeholder="e.g. maths.fraction"/></label>
        <label>Language<select value={form.language_code} onChange={e => setForm({ ...form, language_code: e.target.value })}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</select></label></div>
      <label>Kind<select value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })}><option value="">Subject term</option><option value="exam_command_word">Exam command word (shown in the PASS question decoder)</option></select></label>
      <label>Term<input required maxLength={200} value={form.term} onChange={e => setForm({ ...form, term: e.target.value })}/></label>
      <label>Definition (optional)<textarea rows={2} maxLength={2000} value={form.definition} onChange={e => setForm({ ...form, definition: e.target.value })}/></label>
      <label>Source<input required={form.language_code !== 'en'} maxLength={500} value={form.source_note} onChange={e => setForm({ ...form, source_note: e.target.value })} placeholder="Where this term comes from"/></label>
      <button className="button button-dark" disabled={busy}>{busy && <LoaderCircle size={14} className="spin"/>} Save draft</button>
    </form>
    {terms === null ? <p className="form-hint">Loading…</p> : terms.length === 0 ? <p className="form-hint">No terms yet.</p>
    : <div className="scroll"><table className="sp-table"><thead><tr><th>Concept</th><th>Term</th><th>Status</th><th>Source</th><th></th></tr></thead><tbody>
      {terms.map(t => <tr key={t.id}><td>{t.concept_key} <span className="sp-muted">· {t.language_code}</span></td><td>{t.term}{t.definition ? <span className="sp-muted"> · {t.definition}</span> : null}</td>
        <td>{t.status}{t.reviewer ? <span className="sp-muted"> · {t.reviewer}</span> : null}{t.review_notes ? <span className="sp-muted"> · {t.review_notes}</span> : null}</td><td>{t.source_note}<span className="sp-muted"> · {t.author}</span></td>
        <td>{t.status !== 'reviewed' && <button className="text-button" onClick={() => void decide(t, 'approve')}>Approve</button>}
          {t.status !== 'draft' && <button className="text-button" onClick={() => void decide(t, 'return')}>Return</button>}
          {t.status !== 'retired' && <button className="text-button" onClick={() => void decide(t, 'retire')}>Retire</button>}</td></tr>)}
    </tbody></table></div>}
  </section>
}
