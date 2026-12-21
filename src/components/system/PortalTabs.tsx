import { useEffect, useRef, useState } from 'react'
import { BookOpen, Building2, GraduationCap, Plus, ShieldCheck, Users } from 'lucide-react'

type Role = 'learner' | 'parent_guardian' | 'educator' | 'institution' | 'platform_admin'
export type Portal = { key: Role; label: string; pending: boolean; active: boolean }

export const portalLabel = (r: Role) => ({ learner: 'Learner', parent_guardian: 'Parent', educator: 'Educator', institution: 'Institution', platform_admin: 'Admin' })[r]
const ICON = { learner: BookOpen, parent_guardian: Users, educator: GraduationCap, institution: Building2, platform_admin: ShieldCheck }
const ADD_COPY: Record<string, string> = {
  learner: 'Opens straight away.',
  parent_guardian: 'Opens straight away. Seeing a child’s work still needs their invitation and verification.',
  educator: 'Starts an application. Teaching unlocks after Learnora verifies your evidence.',
  institution: 'Starts an application. Management unlocks after Learnora approves it.',
}

/** App-style portal tabs under the pinned header: one per workspace the account holds, plus
 *  "Add portal" for the ones it doesn't. Pending portals open their application. */
export default function PortalTabs({ portals, addable, onOpen, onAdd }: { portals: Portal[]; addable: Role[]; onOpen: (r: Role) => void; onAdd: (r: Role) => Promise<string | null> }) {
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState<Role | null>(null)
  const [error, setError] = useState('')
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const off = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false) }
    document.addEventListener('mousedown', off); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', off); document.removeEventListener('keydown', esc) }
  }, [menu])
  const add = async (r: Role) => {
    if (busy) return
    setBusy(r); setError('')
    try { const err = await onAdd(r); if (err) setError('Not added: ' + err); else setMenu(false) }
    catch { setError('Not added. Check your connection and try again.') }
    finally { setBusy(null) }
  }
  return <div className="portal-tabs" ref={wrap}>
    <nav className="portal-tabs-row" aria-label="Your portals">
      {portals.map(p => { const Icon = ICON[p.key]; return <button key={p.key} className={'portal-tab' + (p.active ? ' is-active' : '')} aria-current={p.active ? 'page' : undefined} onClick={() => onOpen(p.key)}>
        <Icon size={16} /><span>{p.label}</span>{p.pending && <em>In review</em>}
      </button> })}
      {addable.length > 0 && <button className="portal-tab portal-add" aria-expanded={menu} aria-haspopup="true" onClick={() => { setMenu(m => !m); setError('') }}><Plus size={16} /><span>Add portal</span></button>}
    </nav>
    {menu && <div className="portal-menu" role="menu">
      <p>Add a portal to this account</p>
      {addable.map(r => { const Icon = ICON[r]; return <button role="menuitem" key={r} disabled={!!busy} onClick={() => void add(r)}>
        <Icon size={18} /><span><strong>{portalLabel(r)}</strong><small>{ADD_COPY[r]}</small></span>{busy === r && <span className="button-spinner" aria-hidden="true" />}
      </button> })}
      {error && <p className="portal-error" role="alert">{error}</p>}
    </div>}
  </div>
}
