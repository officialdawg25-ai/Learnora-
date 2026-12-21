// Notification preferences (AD-03). In-app notices are delivered now. Email and
// push choices are saved but not sent until a provider is configured; the screen
// says so rather than pretending they work.
import { useEffect, useState } from 'react'
import { Bell, LoaderCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Pref = { category: string; in_app: boolean; email: boolean; push: boolean }
type Prefs = { preferences: Pref[]; delivery: { in_app: boolean; email: boolean; push: boolean }; note: string }
const LABEL: Record<string, string> = { learning: 'Learning reminders and progress', exam_results: 'Exam practice marks and disputes', family: 'Family and guardian requests', community: 'Community moderation' }

export default function NotificationSettings({ onNotice }: { onNotice: (m: string) => void }) {
  const [prefs, setPrefs] = useState<Prefs | null>(null), [busy, setBusy] = useState('')
  useEffect(() => { if (supabase) void supabase.rpc('my_notification_preferences').then(({ data, error }) => { if (!error) setPrefs(data as Prefs) }) }, [])
  async function change(p: Pref, key: 'in_app' | 'email' | 'push', value: boolean) {
    if (!supabase) return
    const next = { ...p, [key]: value }
    setBusy(p.category)
    const { data, error } = await supabase.rpc('set_notification_preference', { p_category: p.category, p_in_app: next.in_app, p_email: next.email, p_push: next.push })
    setBusy('')
    if (error) { onNotice('Your choice was not saved: ' + error.message); return }
    setPrefs(data as Prefs)
  }
  if (!supabase || !prefs) return null
  return <section className="settings-form notification-settings" aria-labelledby="notif-h">
    <h2 id="notif-h"><Bell size={18}/> Notifications</h2>
    <table className="sp-table"><thead><tr><th>About</th><th>In Learnora</th><th>Email</th><th>Phone push</th></tr></thead>
      <tbody>{prefs.preferences.map(p => <tr key={p.category}><td>{LABEL[p.category] ?? p.category}{busy === p.category && <LoaderCircle size={12} className="spin"/>}</td>
        {(['in_app', 'email', 'push'] as const).map(k => <td key={k}><input type="checkbox" aria-label={`${LABEL[p.category]}: ${k === 'in_app' ? 'in Learnora' : k}`} checked={p[k]} disabled={busy === p.category} onChange={e => void change(p, k, e.target.checked)}/></td>)}</tr>)}</tbody></table>
    {(!prefs.delivery.email || !prefs.delivery.push) && <p className="form-hint">{prefs.note}</p>}
  </section>
}
