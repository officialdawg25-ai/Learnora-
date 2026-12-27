import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { AlertCircle, Check, CheckCircle2, ChevronRight, Clock3, FileText, Plus, ShieldCheck, UploadCloud, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { CATEGORIES, PLANS, itemState, planProgress, requirementNote, type CategoryId, type ItemState, type Requirement } from '../../lib/educatorVerification'
import './educator-application.css'

type Profile = {
  professional_bio: string | null; teaching_philosophy: string | null; teaching_experience_years: number | null
  teaching_languages: string[]; subjects: string[]; verification_status: string; public_display_name: string | null
  teaching_levels: string[]; public_region: string | null; professional_category: string | null; professional_country_code: string
}
type Submission = {
  id: string; credential_type: string; issuer: string | null; credential_reference: string | null; status: string; notes: string | null
  submitted_at: string; expires_at: string | null; reviewer_notes: string | null; verification_method: string | null
  verification_source: string | null; verification_reference: string | null; review_due_at: string | null
}
type VerificationEvent = { id: string; submission_id: string; event_type: string; previous_status: string | null; new_status: string | null; notes: string | null; created_at: string }
type Tab = 'profile' | 'evidence' | 'review'
type Msg = { kind: 'ok' | 'error'; text: string } | null

const SUBJECTS = ['Mathematics', 'Mathematical Literacy', 'Physical Sciences', 'Life Sciences', 'English', 'Afrikaans', 'isiZulu', 'Sepedi', 'Accounting', 'Business Studies', 'Economics', 'Geography', 'History', 'Computer Applications Technology', 'Information Technology']
const LEVELS = ['Foundation Phase', 'Intermediate Phase', 'Senior Phase', 'FET Phase', 'Grade 12', 'Post-school']
const LANGUAGES = ['English', 'Afrikaans', 'isiZulu', 'isiXhosa', 'Sepedi', 'Setswana', 'Sesotho', 'Xitsonga', 'siSwati', 'Tshivenda', 'isiNdebele']
const STATE_LABEL: Record<ItemState, string> = { missing: 'Not submitted', pending: 'In review', verified: 'Verified', action: 'Action needed', expired: 'Expired' }
const humanStatus = (s: string) => ({ pending: 'In review', verified: 'Verified', more_information_required: 'More information needed', rejected: 'Not accepted' } as Record<string, string>)[s] ?? s.replaceAll('_', ' ')
const MAX_BYTES = 10 * 1024 * 1024
const TYPES = ['application/pdf', 'image/jpeg', 'image/png']

function TagField({ id, label, value, onChange, suggestions, hint }: { id: string; label: string; value: string[]; onChange: (v: string[]) => void; suggestions: string[]; hint?: string }) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => { const v = raw.trim().replace(/,$/, ''); if (v && !value.some(x => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]); setDraft('') }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft) }
    else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1))
  }
  const q = draft.trim().toLowerCase()
  const open = suggestions.filter(s => !value.some(v => v.toLowerCase() === s.toLowerCase()) && (!q || s.toLowerCase().includes(q))).slice(0, q ? 6 : 8)
  return <div className="eva-field eva-tags">
    <label htmlFor={id}>{label}</label>
    <div className="eva-tagbox">
      {value.map(v => <span className="eva-tag" key={v}>{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(value.filter(x => x !== v))}><X size={13} /></button></span>)}
      <input id={id} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={key} onBlur={() => draft.trim() && add(draft)} placeholder={value.length ? 'Add another' : 'Type and press Enter'} />
    </div>
    {open.length > 0 && <div className="eva-suggest" aria-label={`Suggested ${label.toLowerCase()}`}>{open.map(s => <button type="button" key={s} onMouseDown={e => e.preventDefault()} onClick={() => add(s)}><Plus size={12} />{s}</button>)}</div>}
    {hint && <small className="eva-hint">{hint}</small>}
  </div>
}

function StateChip({ state }: { state: ItemState }) {
  return <span className={'eva-chip is-' + state}>{state === 'verified' ? <CheckCircle2 size={13} /> : state === 'pending' ? <Clock3 size={13} /> : state === 'missing' ? null : <AlertCircle size={13} />}{STATE_LABEL[state]}</span>
}

export default function EducatorApplicationWorkspace({ userId, onNotice }: { userId: string; onNotice: (s: string) => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [tab, setTab] = useState<Tab>('profile')
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [country, setCountry] = useState('ZA')
  const [bio, setBio] = useState('')
  const [philosophy, setPhilosophy] = useState('')
  const [experience, setExperience] = useState('0')
  const [languages, setLanguages] = useState<string[]>(['English'])
  const [subjects, setSubjects] = useState<string[]>([])
  const [levels, setLevels] = useState<string[]>([])
  const [region, setRegion] = useState('')
  const [dirty, setDirty] = useState(false)
  const [submissions, setSubmissions] = useState<Submission[]>([])
  const [events, setEvents] = useState<VerificationEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [profileMsg, setProfileMsg] = useState<Msg>(null)
  // Evidence form for one checklist item at a time.
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [issuer, setIssuer] = useState('')
  const [issuerCountry, setIssuerCountry] = useState('ZA')
  const [credentialType, setCredentialType] = useState('')
  const [credentialReference, setCredentialReference] = useState('')
  const [validFrom, setValidFrom] = useState('')
  const [expiresAt, setExpiresAt] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)
  const [evidenceMsg, setEvidenceMsg] = useState<Msg>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); setDirty(true); setSaved(false); setProfileMsg(null) }

  async function load(first = false) {
    if (!supabase || !userId) { setLoading(false); return }
    if (first) setLoading(true)
    const [p, s, e] = await Promise.all([
      supabase.from('educator_profiles').select('professional_bio,teaching_philosophy,teaching_experience_years,teaching_languages,subjects,verification_status,public_display_name,teaching_levels,public_region,professional_category,professional_country_code').eq('user_id', userId).maybeSingle(),
      supabase.from('educator_verification_submissions').select('id,credential_type,issuer,credential_reference,status,notes,submitted_at,expires_at,reviewer_notes,verification_method,verification_source,verification_reference,review_due_at').eq('educator_user_id', userId).order('submitted_at', { ascending: false }).limit(30),
      supabase.from('educator_verification_events').select('id,submission_id,event_type,previous_status,new_status,notes,created_at').eq('educator_user_id', userId).order('created_at', { ascending: false }).limit(50),
    ])
    setLoading(false)
    if (p.error) { setLoadError('Your saved application could not be loaded: ' + p.error.message); return }
    setLoadError('')
    if (p.data) {
      const x = p.data as Profile
      setProfile(x)
      if (first) {
        setName(x.public_display_name ?? ''); setCategory(x.professional_category ?? ''); setCountry((x.professional_country_code ?? 'ZA').trim())
        setBio(x.professional_bio ?? ''); setPhilosophy(x.teaching_philosophy ?? ''); setExperience(String(x.teaching_experience_years ?? 0))
        setLanguages(x.teaching_languages ?? []); setSubjects(x.subjects ?? []); setLevels(x.teaching_levels ?? []); setRegion(x.public_region ?? '')
        if (x.professional_category) setTab('evidence')
      }
    }
    if (s.error) onNotice('Credential history: ' + s.error.message); else setSubmissions((s.data ?? []) as Submission[])
    if (e.error) onNotice('Verification history: ' + e.error.message); else setEvents((e.data ?? []) as VerificationEvent[])
  }
  useEffect(() => { void load(true) }, [userId])

  const savedCategory = (profile?.professional_category ?? '') as CategoryId | ''
  const plan = savedCategory ? PLANS[savedCategory] : []
  const progress = useMemo(() => planProgress(plan, submissions), [plan, submissions])
  const verified = profile?.verification_status === 'verified'
  const overall = verified ? 'Verified' : progress.needsAction ? 'Action needed' : !profile ? 'Not started' : progress.submitted >= progress.required && progress.required ? 'In review' : 'Unverified'
  const goTab = (t: Tab) => { setTab(t); requestAnimationFrame(() => mainRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })) }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || saving) return
    if (!category) { setProfileMsg({ kind: 'error', text: 'Choose the category that describes your teaching pathway.' }); return }
    if (!name.trim()) { setProfileMsg({ kind: 'error', text: 'Add the name learners and families will see.' }); return }
    if (!/^[A-Za-z]{2}$/.test(country.trim())) { setProfileMsg({ kind: 'error', text: 'Use a 2-letter country code, for example ZA.' }); return }
    const values = {
      user_id: userId, public_display_name: name.trim(), professional_category: category, professional_country_code: country.trim().toUpperCase(),
      professional_bio: bio.trim() || null, teaching_philosophy: philosophy.trim() || null, teaching_experience_years: Math.max(0, Math.min(80, Number(experience) || 0)),
      teaching_languages: languages, subjects, teaching_levels: levels, public_region: region.trim() || null,
    }
    setSaving(true); setProfileMsg(null)
    try {
      const result = profile
        ? await supabase.from('educator_profiles').update(values).eq('user_id', userId)
        : await supabase.from('educator_profiles').insert({ ...values, verification_status: 'unverified', public_profile: false })
      if (result.error) { setProfileMsg({ kind: 'error', text: 'Not saved: ' + result.error.message }); return }
      const changedPlan = profile && profile.professional_category && profile.professional_category !== category
      // The write has succeeded: say so now. Reloading the profile below is not part of saving.
      setDirty(false); setSaved(true); setSaving(false)
      setProfileMsg({ kind: 'ok', text: changedPlan ? 'Saved. Your checklist has changed to match your new category; evidence you already sent is kept.' : 'Profile saved. Next, send the evidence on your checklist.' })
      await load()
    } catch (e) {
      setProfileMsg({ kind: 'error', text: 'Not saved. Check your connection and try again.' }); console.error(e)
    } finally { setSaving(false) }
  }

  function openFor(r: Requirement) {
    setOpenItem(r.id); setCredentialType(r.types[0]); setIssuer(r.issuerDefault ?? ''); setIssuerCountry(country || 'ZA')
    setCredentialReference(''); setValidFrom(''); setExpiresAt(''); setFile(null); setEvidenceMsg(null)
  }

  function pickFile(f: File | null) {
    setEvidenceMsg(null)
    if (f && (f.size > MAX_BYTES || !TYPES.includes(f.type))) { setFile(null); setEvidenceMsg({ kind: 'error', text: 'Use a PDF, JPEG or PNG no larger than 10 MB.' }); return }
    setFile(f)
  }

  async function submitEvidence(event: FormEvent<HTMLFormElement>, r: Requirement) {
    event.preventDefault()
    if (!supabase || uploading) return
    if (!file) { setEvidenceMsg({ kind: 'error', text: 'Attach the document for this item.' }); return }
    if (r.referenceRequired && !credentialReference.trim()) { setEvidenceMsg({ kind: 'error', text: `Add the ${r.referenceLabel.toLowerCase()}.` }); return }
    if (r.askExpiry === 'required' && !expiresAt) { setEvidenceMsg({ kind: 'error', text: 'Add the date this document expires.' }); return }
    if (expiresAt && validFrom && expiresAt < validFrom) { setEvidenceMsg({ kind: 'error', text: 'The expiry date cannot be before the issue date.' }); return }
    setUploading(true); setEvidenceMsg(null)
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100)
    const path = `${userId}/${crypto.randomUUID()}-${safeName}`
    try {
      const upload = await supabase.storage.from('learnora-verification').upload(path, file, { contentType: file.type, upsert: false })
      if (upload.error) { setEvidenceMsg({ kind: 'error', text: 'Upload failed: ' + upload.error.message + '. Nothing was submitted.' }); return }
      const result = await supabase.from('educator_verification_submissions').insert({
        educator_user_id: userId, credential_type: credentialType, issuer: issuer.trim() || null, issuer_country_code: issuerCountry.trim().toUpperCase() || null,
        credential_reference: credentialReference.trim() || null, document_storage_path: path, valid_from: validFrom || null, expires_at: expiresAt || null,
        notes: requirementNote(r), status: 'pending',
      })
      if (result.error) {
        await supabase.storage.from('learnora-verification').remove([path])
        setEvidenceMsg({ kind: 'error', text: 'Not submitted, and the upload was removed: ' + result.error.message }); return
      }
      setOpenItem(null); setFile(null)
      setEvidenceMsg({ kind: 'ok', text: `${r.title} sent for review.` })
      await load()
    } catch (e) {
      setEvidenceMsg({ kind: 'error', text: 'Not submitted. Check your connection and try again.' }); console.error(e)
    } finally { setUploading(false) }
  }

  const today = new Date().toISOString().slice(0, 10)
  const steps: { id: Tab; n: string; label: string; detail: string; done: boolean }[] = [
    { id: 'profile', n: '1', label: 'Profile', detail: profile ? (dirty ? 'Unsaved changes' : 'Saved') : 'Start here', done: !!profile && !dirty },
    { id: 'evidence', n: '2', label: 'Evidence', detail: savedCategory ? `${progress.submitted} of ${progress.required} required sent` : 'After your profile', done: !!progress.required && progress.submitted >= progress.required },
    { id: 'review', n: '3', label: 'Review', detail: verified ? 'Approved' : submissions.length ? `${submissions.length} record${submissions.length === 1 ? '' : 's'}` : 'Nothing yet', done: verified },
  ]

  return <section className="eva">
    <aside className="eva-rail" aria-label="Application progress">
      <div className={'eva-status is-' + overall.toLowerCase().replace(/\s/g, '-')}>
        <ShieldCheck size={22} />
        <div><span>Verification</span><strong>{overall}</strong></div>
      </div>
      {savedCategory && <div className="eva-meter" aria-label={`${progress.submitted} of ${progress.required} required items sent`}>
        <div><span style={{ width: `${progress.required ? (progress.submitted / progress.required) * 100 : 0}%` }} /></div>
        <small>{progress.submitted} of {progress.required} required items sent{progress.verified ? ` · ${progress.verified} verified` : ''}</small>
      </div>}
      <nav className="eva-steps" role="tablist" aria-label="Application steps">
        {steps.map(s => <button key={s.id} role="tab" aria-selected={tab === s.id} className={(tab === s.id ? 'is-active ' : '') + (s.done ? 'is-done' : '')} onClick={() => goTab(s.id)}>
          <span className="eva-step-n">{s.done ? <Check size={14} /> : s.n}</span><span className="eva-step-t"><strong>{s.label}</strong><small>{s.detail}</small></span>
        </button>)}
      </nav>
      {savedCategory && <div className="eva-checklist">
        <p>{CATEGORIES.find(c => c.id === savedCategory)?.title} checklist</p>
        <ul>{plan.map(r => { const st = itemState(r, submissions, today); return <li key={r.id}><button onClick={() => { goTab('evidence'); if (st === 'missing' || st === 'action' || st === 'expired') openFor(r) }}>
          <span className={'eva-dot is-' + st} aria-hidden="true" /><span>{r.title}{!r.required && <em> · optional</em>}</span><ChevronRight size={14} />
        </button></li> })}</ul>
      </div>}
      <p className="eva-rail-note">Learnora reviewers check every document by hand. Nothing is verified automatically, and Learnora has no direct link to SACE or SAQA.</p>
    </aside>

    <div className="eva-main" ref={mainRef}>
      <header className="eva-head">
        <p className="eyebrow">EDUCATOR VERIFICATION</p>
        <h1>{tab === 'profile' ? 'Your professional profile' : tab === 'evidence' ? 'Your verification checklist' : 'Review and history'}</h1>
        <p>{tab === 'profile' ? 'Choose your pathway. Your checklist is built from it.' : tab === 'evidence' ? 'Send each item separately so reviewers can check the issuer, reference and dates.' : 'Every reviewer decision on your evidence is recorded here.'}</p>
      </header>

      {loading ? <div className="eva-skeleton" role="status" aria-label="Loading your application"><span /><span /><span /></div>
        : loadError ? <div className="eva-msg is-error" role="alert"><AlertCircle size={16} />{loadError}<button type="button" onClick={() => void load(true)}>Try again</button></div>
        : <>
          {tab === 'profile' && <form className="eva-form" onSubmit={save} noValidate>
            <fieldset className="eva-categories">
              <legend>Which describes you?</legend>
              <div role="radiogroup" aria-label="Professional category">
                {CATEGORIES.map(c => <button type="button" role="radio" aria-checked={category === c.id} key={c.id} className={category === c.id ? 'is-on' : ''} onClick={() => touch(setCategory)(c.id)}>
                  <span className="eva-radio" aria-hidden="true">{category === c.id && <Check size={12} />}</span>
                  <span><strong>{c.title}</strong><small>{c.summary}</small></span>
                </button>)}
              </div>
              {category && <div className="eva-plan-preview">
                <strong>You will be asked for:</strong>
                <ul>{PLANS[category as CategoryId].map(r => <li key={r.id}>{r.title}{r.required ? '' : ' (optional)'}</li>)}</ul>
              </div>}
            </fieldset>

            <fieldset className="eva-group">
              <legend>About you</legend>
              <div className="eva-row">
                <div className="eva-field grow"><label htmlFor="eva-name">Display name</label><input id="eva-name" maxLength={100} value={name} onChange={e => touch(setName)(e.target.value)} placeholder="How learners will see you" autoComplete="name" /></div>
                <div className="eva-field narrow"><label htmlFor="eva-country">Country</label><input id="eva-country" maxLength={2} value={country} onChange={e => touch(setCountry)(e.target.value.toUpperCase())} placeholder="ZA" autoCapitalize="characters" /></div>
              </div>
              <div className="eva-row">
                <div className="eva-field narrow"><label htmlFor="eva-years">Years teaching</label><input id="eva-years" type="number" inputMode="numeric" min="0" max="80" value={experience} onChange={e => touch(setExperience)(e.target.value)} /></div>
                <div className="eva-field grow"><label htmlFor="eva-region">Region shown on your profile</label><input id="eva-region" maxLength={100} value={region} onChange={e => touch(setRegion)(e.target.value)} placeholder="Limpopo, South Africa" /></div>
              </div>
              <div className="eva-field"><label htmlFor="eva-bio">About your teaching</label><textarea id="eva-bio" rows={3} maxLength={3000} value={bio} onChange={e => touch(setBio)(e.target.value)} placeholder="Where you have taught, who you teach and what you are known for." /><small className="eva-count">{bio.length}/3000</small></div>
              <div className="eva-field"><label htmlFor="eva-phil">Teaching philosophy <em>optional</em></label><textarea id="eva-phil" rows={2} maxLength={2000} value={philosophy} onChange={e => touch(setPhilosophy)(e.target.value)} placeholder="What principles guide the way you teach?" /></div>
            </fieldset>

            <fieldset className="eva-group">
              <legend>What you teach</legend>
              <TagField id="eva-subjects" label="Subjects" value={subjects} onChange={touch(setSubjects)} suggestions={SUBJECTS} />
              <TagField id="eva-levels" label="Phases or grades" value={levels} onChange={touch(setLevels)} suggestions={LEVELS} />
              <TagField id="eva-langs" label="Teaching languages" value={languages} onChange={touch(setLanguages)} suggestions={LANGUAGES} />
            </fieldset>

            <div className="eva-actionbar">
              {profileMsg && <p className={'eva-msg is-' + profileMsg.kind} role={profileMsg.kind === 'error' ? 'alert' : 'status'}>{profileMsg.kind === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}{profileMsg.text}</p>}
              <div className="eva-actions">
                {profile && !dirty && profile.professional_category && <button type="button" className="eva-secondary" onClick={() => goTab('evidence')}>Go to checklist <ChevronRight size={15} /></button>}
                <button className={'eva-primary' + (saved && !dirty ? ' is-saved' : '')} disabled={saving || (saved && !dirty) || (!!profile && !dirty)}>
                  {saving ? <><span className="button-spinner" aria-hidden="true" />Saving…</> : saved && !dirty ? <><Check size={16} />Saved</> : profile ? (dirty ? 'Save changes' : 'Saved') : 'Save and continue'}
                </button>
              </div>
            </div>
          </form>}

          {tab === 'evidence' && (!savedCategory ? <div className="eva-empty"><FileText size={26} /><h2>Save your profile first</h2><p>Your checklist depends on the category you choose.</p><button className="eva-primary" onClick={() => goTab('profile')}>Choose my category</button></div>
            : <div className="eva-items">
              {evidenceMsg && !openItem && <p className={'eva-msg is-' + evidenceMsg.kind} role={evidenceMsg.kind === 'error' ? 'alert' : 'status'}>{evidenceMsg.kind === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}{evidenceMsg.text}</p>}
              {plan.map(r => {
                const st = itemState(r, submissions, today)
                const latest = submissions.find(s => (s.notes ?? '').startsWith(`requirement:${r.id} `) || (!s.notes?.startsWith('requirement:') && r.types.includes(s.credential_type)))
                const open = openItem === r.id
                return <article key={r.id} className={'eva-item is-' + st + (open ? ' is-open' : '')}>
                  <div className="eva-item-head">
                    <div><h3>{r.title}</h3><p>{r.why}</p></div>
                    <div className="eva-item-side"><span className={'eva-need' + (r.required ? ' is-req' : '')}>{r.required ? 'Required' : 'Optional'}</span><StateChip state={st} /></div>
                  </div>
                  {latest && !open && <p className="eva-latest">Last sent {new Date(latest.submitted_at).toLocaleDateString()} · {humanStatus(latest.status)}{latest.reviewer_notes ? ` · Reviewer: ${latest.reviewer_notes}` : ''}</p>}
                  {!open && st !== 'verified' && st !== 'pending' && <button type="button" className="eva-add" onClick={() => openFor(r)}><UploadCloud size={16} />{st === 'missing' ? 'Add evidence' : 'Send new evidence'}</button>}
                  {open && <form className="eva-evidence" onSubmit={e => void submitEvidence(e, r)} noValidate>
                    {r.types.length > 1 && <div className="eva-field"><label htmlFor="eva-type">Document type</label><select id="eva-type" value={credentialType} onChange={e => setCredentialType(e.target.value)}>{r.types.map(t => <option key={t} value={t}>{t.replaceAll('_', ' ').replace(/^\w/, c => c.toUpperCase())}</option>)}</select></div>}
                    <div className="eva-row">
                      <div className="eva-field grow"><label htmlFor="eva-issuer">Issued by</label><input id="eva-issuer" maxLength={180} value={issuer} onChange={e => setIssuer(e.target.value)} placeholder={r.issuerHint} /></div>
                      <div className="eva-field narrow"><label htmlFor="eva-icountry">Country</label><input id="eva-icountry" maxLength={2} value={issuerCountry} onChange={e => setIssuerCountry(e.target.value.toUpperCase())} placeholder="ZA" /></div>
                    </div>
                    <div className="eva-field"><label htmlFor="eva-ref">{r.referenceLabel}{!r.referenceRequired && <em> optional</em>}</label><input id="eva-ref" maxLength={160} value={credentialReference} onChange={e => setCredentialReference(e.target.value)} placeholder={r.referencePlaceholder} /></div>
                    <div className="eva-row">
                      <div className="eva-field"><label htmlFor="eva-from">Issue date <em>optional</em></label><input id="eva-from" type="date" max={today} value={validFrom} onChange={e => setValidFrom(e.target.value)} /></div>
                      {r.askExpiry !== 'no' && <div className="eva-field"><label htmlFor="eva-to">Expiry date{r.askExpiry === 'optional' && <em> if any</em>}</label><input id="eva-to" type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} /></div>}
                    </div>
                    <label className={'eva-drop' + (file ? ' has-file' : '')}>
                      {file ? <FileText size={22} /> : <UploadCloud size={22} />}
                      <span><strong>{file ? file.name : 'Choose a file'}</strong><small>{file ? `${file.size < 1024 * 1024 ? Math.max(1, Math.round(file.size / 1024)) + ' KB' : (file.size / 1024 / 1024).toFixed(1) + ' MB'} · tap to change` : 'PDF, JPEG or PNG, up to 10 MB'}</small></span>
                      <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e => pickFile(e.target.files?.[0] ?? null)} />
                    </label>
                    {evidenceMsg && <p className={'eva-msg is-' + evidenceMsg.kind} role={evidenceMsg.kind === 'error' ? 'alert' : 'status'}><AlertCircle size={16} />{evidenceMsg.text}</p>}
                    <div className="eva-actions">
                      <button type="button" className="eva-secondary" onClick={() => { setOpenItem(null); setEvidenceMsg(null) }} disabled={uploading}>Cancel</button>
                      <button className="eva-primary" disabled={uploading || !file}>{uploading ? <><span className="button-spinner" aria-hidden="true" />Sending…</> : 'Send for review'}</button>
                    </div>
                  </form>}
                </article>
              })}
              <p className="eva-hint">Documents are stored privately. Only you and Learnora reviewers can open them.</p>
            </div>)}

          {tab === 'review' && <div className="eva-history">
            {submissions.length === 0 ? <div className="eva-empty"><Clock3 size={26} /><h2>Nothing sent yet</h2><p>Items you send from your checklist appear here with each reviewer decision.</p><button className="eva-primary" onClick={() => goTab('evidence')}>Open my checklist</button></div>
              : <ol className="eva-timeline">{submissions.map(item => {
                const its = events.filter(e => e.submission_id === item.id)
                const expired = item.expires_at && item.expires_at < today
                return <li key={item.id}>
                  <div className="eva-tl-head"><strong>{item.notes?.startsWith('requirement:') ? item.notes.split(' · ').slice(1).join(' · ') : item.credential_type.replaceAll('_', ' ')}</strong><span className={'eva-chip is-' + (item.status === 'verified' ? 'verified' : item.status === 'pending' ? 'pending' : 'action')}>{humanStatus(item.status)}</span></div>
                  <small>{item.issuer ?? 'Issuer not given'}{item.credential_reference ? ` · ${item.credential_reference}` : ''} · sent {new Date(item.submitted_at).toLocaleDateString()}{item.expires_at ? ` · expires ${new Date(item.expires_at).toLocaleDateString()}` : ''}</small>
                  {expired && <small className="eva-warn">This document has expired. Send a current one from your checklist; it is not renewed automatically.</small>}
                  {item.reviewer_notes && <small>Reviewer: {item.reviewer_notes}</small>}
                  {item.verification_method && <small>Checked by {item.verification_method.replaceAll('_', ' ')}{item.verification_source ? ` · ${item.verification_source}` : ''}</small>}
                  {its.length > 0 && <ul>{its.map(ev => <li key={ev.id}>{new Date(ev.created_at).toLocaleString()} · {ev.previous_status ? humanStatus(ev.previous_status) + ' → ' : ''}{humanStatus(ev.new_status ?? ev.event_type)}{ev.notes ? ` · ${ev.notes}` : ''}</li>)}</ul>}
                </li>
              })}</ol>}
          </div>}
        </>}
    </div>
  </section>
}

