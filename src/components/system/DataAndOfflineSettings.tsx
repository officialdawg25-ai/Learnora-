// Data saver toggle, the approximate data meter, and what is saved on this
// device for offline use (course packs and answers waiting to sync).
import { useEffect, useState } from 'react'
import { HardDriveDownload, RefreshCw, Trash2, Wifi } from 'lucide-react'
import { dataUsage, formatBytes, isDataSaverOn, setDataSaver } from '../../lib/dataSaver'
import { flushQueue, listCoursePacks, pendingEvents, rejectedEvents, removeCoursePack } from '../../lib/offline'
import type { CoursePack } from '../../lib/offline'
import { supabase } from '../../lib/supabase'
import '../learner/adaptive/adaptive.css'

export default function DataAndOfflineSettings({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  const [saver, setSaver] = useState(isDataSaverOn()), [usage, setUsage] = useState(dataUsage())
  const [packs, setPacks] = useState<CoursePack[]>([]), [pending, setPending] = useState(0), [rejected, setRejected] = useState<{ id: string; reason: string; at: string }[]>([])
  async function refresh() {
    setUsage(dataUsage())
    setPacks(await listCoursePacks(userId).catch(() => []))
    setPending((await pendingEvents(userId).catch(() => [])).length)
    setRejected(await rejectedEvents(userId).catch(() => []))
  }
  useEffect(() => {
    void refresh()
    const h = () => void refresh()
    window.addEventListener('learnora:queue-changed', h)
    return () => window.removeEventListener('learnora:queue-changed', h)
  }, [userId])
  async function syncNow() {
    if (!supabase) return
    const r = await flushQueue(supabase, userId)
    onNotice(navigator.onLine ? `Sync finished: ${r.sent} sent${r.rejected ? `, ${r.rejected} could not be applied` : ''}.` : 'You are offline. Answers will sync when you reconnect.')
    void refresh()
  }
  return <section className="learner-panel data-meter">
    <div className="learner-panel-head"><div><p className="eyebrow">DATA AND OFFLINE</p><h2>Use less data</h2></div><Wifi size={20}/></div>
    <label className="toggle"><input type="checkbox" checked={saver} onChange={e => { setDataSaver(e.target.checked); setSaver(e.target.checked) }}/> Data saver: live classes start audio-only, the opening animation is skipped and decorative motion is off.</label>
    <p><strong>{formatBytes(usage.today)}</strong> today · <strong>{formatBytes(usage.last7)}</strong> in the last 7 days <span className="sp-muted">(approximate, as reported by this browser; files already saved on the device count as zero)</span></p>
    <h3 className="sp-sub"><HardDriveDownload size={16}/> Saved on this device</h3>
    {packs.length === 0 ? <p className="sp-muted">No courses saved. Open a course and choose "Save for offline".</p>
    : <ul className="sp-lessons">{packs.map(p => <li key={p.course_id}>{(p.course as any)?.title ?? 'Course'} <span className="sp-muted">· {formatBytes(p.bytes)} · saved {new Date(p.saved_at).toLocaleDateString()}</span>
        <button className="text-button" onClick={() => void removeCoursePack(userId, p.course_id).then(refresh)} aria-label="Remove saved course"><Trash2 size={14}/> Remove</button></li>)}</ul>}
    <p>{pending === 0 ? 'Nothing is waiting to sync.' : `${pending} answer${pending === 1 ? '' : 's'} or progress update${pending === 1 ? '' : 's'} waiting to sync.`} <button className="text-button" onClick={() => void syncNow()}><RefreshCw size={14}/> Sync now</button></p>
    {rejected.length > 0 && <details><summary>{rejected.length} item{rejected.length === 1 ? '' : 's'} could not be applied</summary><ul className="sp-lessons">{rejected.map(r => <li key={r.id}>{new Date(r.at).toLocaleString()}: {r.reason}</li>)}</ul></details>}
  </section>
}
