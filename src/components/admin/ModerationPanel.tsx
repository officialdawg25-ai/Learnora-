// Community moderation queue (AD-04). Posts reported by three different
// members are hidden until a moderator decides. Every decision is audited.
import { useEffect, useState } from 'react'
import { LoaderCircle, ShieldAlert } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Item = { post_id: string; content: string; space: string; moderation_status: 'visible' | 'hidden'; author: string; reports: number; categories: string[]; details: string[] | null; first_reported: string }
const CAT: Record<string, string> = { harassment: 'Harassment', unsafe: 'Unsafe', personal_information: 'Personal information', spam: 'Spam', other: 'Other' }

export default function ModerationPanel({ onNotice }: { onNotice: (m: string) => void }) {
  const [items, setItems] = useState<Item[] | null>(null), [notes, setNotes] = useState<Record<string, string>>({}), [busy, setBusy] = useState('')
  async function load() {
    if (!supabase) return
    const { data, error } = await supabase.rpc('moderation_queue')
    if (error) { onNotice('The moderation queue could not load: ' + error.message); return }
    setItems(data as Item[])
  }
  useEffect(() => { void load() }, [])
  async function act(i: Item, action: 'hide' | 'restore' | 'dismiss') {
    if (!supabase) return
    setBusy(i.post_id)
    const { error } = await supabase.rpc('moderate_post', { p_post: i.post_id, p_action: action, p_note: notes[i.post_id] ?? null })
    setBusy('')
    if (error) { onNotice(error.message); return }
    onNotice(action === 'hide' ? 'Post hidden. The author has been told.' : action === 'restore' ? 'Post restored.' : 'Reports dismissed.')
    await load()
  }
  return <section className="admin-panel moderation-panel">
    <div className="panel-heading"><div><p className="eyebrow">COMMUNITY SAFETY</p><h3>Reported posts</h3></div><ShieldAlert size={20}/></div>
    {items === null ? <p className="form-hint"><LoaderCircle size={14} className="spin"/> Loading…</p>
    : items.length === 0 ? <p className="form-hint">No open reports.</p>
    : items.map(i => <article key={i.post_id} className="marking-item">
        <p className="sp-muted">{i.space} · by {i.author} · {i.reports} report{i.reports === 1 ? '' : 's'} · {i.categories.map(c => CAT[c] ?? c).join(', ')} · {i.moderation_status === 'hidden' ? 'Hidden pending review' : 'Still visible'}</p>
        <blockquote>{i.content}</blockquote>
        {i.details?.length ? <ul>{i.details.map((d, n) => <li key={n}>{d}</li>)}</ul> : null}
        <label>Note to the author (shown if you hide the post)<textarea rows={2} maxLength={1000} value={notes[i.post_id] ?? ''} onChange={e => setNotes(n => ({ ...n, [i.post_id]: e.target.value }))}/></label>
        <div className="sp-actions">
          <button className="button button-dark" disabled={busy === i.post_id} onClick={() => void act(i, 'hide')}>Hide post</button>
          {i.moderation_status === 'hidden' && <button className="button button-outline" disabled={busy === i.post_id} onClick={() => void act(i, 'restore')}>Restore post</button>}
          {i.moderation_status === 'visible' && <button className="button button-outline" disabled={busy === i.post_id} onClick={() => void act(i, 'dismiss')}>Dismiss reports</button>}
        </div>
      </article>)}
  </section>
}
