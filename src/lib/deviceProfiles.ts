// Shared-device profiles (R-03). One phone or tablet is often shared by a
// family. Learnora remembers only the names people chose to keep on this
// device, so the next person can switch quickly. It never stores passwords or
// sign-in tokens: switching always signs the current person out, and the next
// person signs in with their own password.

export type DeviceProfile = { login: string; label: string; last_used: string }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const KEY = 'learnora.device-profiles.v1'
export const MAX_PROFILES = 8

function storage(s?: Store): Store | null {
  if (s) return s
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export function labelFor(login: string): string {
  const l = login.trim()
  return l.includes('@') ? l.split('@')[0] : l
}

// Shown on screen so a passer-by does not read the whole email address.
export function maskLogin(login: string): string {
  const l = login.trim()
  if (!l.includes('@')) return l
  const [name, domain] = l.split('@')
  return (name.length <= 2 ? name[0] ?? '' : name.slice(0, 2)) + '•••@' + domain
}

export function listProfiles(s?: Store): DeviceProfile[] {
  const st = storage(s)
  if (!st) return []
  try {
    const v = JSON.parse(st.getItem(KEY) ?? '[]')
    if (!Array.isArray(v)) return []
    return v.filter(p => p && typeof p.login === 'string' && typeof p.label === 'string')
      .map(p => ({ login: p.login, label: p.label, last_used: String(p.last_used ?? '') }))
      .sort((a, b) => b.last_used.localeCompare(a.last_used))
  } catch { return [] }
}

export function rememberProfile(login: string, label?: string, s?: Store, now = new Date()): DeviceProfile[] {
  const st = storage(s)
  const l = login.trim()
  if (!st || !l) return listProfiles(s)
  const rest = listProfiles(st).filter(p => p.login.toLowerCase() !== l.toLowerCase())
  const next = [{ login: l, label: (label ?? '').trim().slice(0, 40) || labelFor(l), last_used: now.toISOString() }, ...rest].slice(0, MAX_PROFILES)
  st.setItem(KEY, JSON.stringify(next))
  return next
}

export function forgetProfile(login: string, s?: Store): DeviceProfile[] {
  const st = storage(s)
  if (!st) return []
  const next = listProfiles(st).filter(p => p.login.toLowerCase() !== login.trim().toLowerCase())
  if (next.length) st.setItem(KEY, JSON.stringify(next)); else st.removeItem(KEY)
  return next
}
