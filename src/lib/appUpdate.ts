/**
 * Keeps an open Learnora on the newest deploy.
 *
 * The Android app shows the live site, so a deploy reaches it the next time the app starts. An app or tab
 * that stays open (in the background for days) would keep running the old code, so whenever it comes back
 * to the front, comes back online, and every 30 minutes, it asks for /version.json, which every build
 * writes. When the deployed build differs from the one running, the page reloads, but only at a moment
 * that loses nothing: not while someone is typing, in a dialog, in a live class or playing media. Then it
 * waits for the next return to the app.
 */
declare const __LEARNORA_BUILD__: string

const BUILD = typeof __LEARNORA_BUILD__ === 'string' ? __LEARNORA_BUILD__ : 'dev'
let pending = false
let checking = false
let last = 0

/** True when a reload now could lose something the person is doing. */
export function busyNow(doc: Document = document): boolean {
  const el = doc.activeElement as HTMLElement | null
  if (el && (el.matches('input:not([type=button]):not([type=submit]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable="true"]'))) return true
  if (doc.querySelector('[role="dialog"][aria-modal="true"], dialog[open], [data-update-hold]')) return true
  return [...doc.querySelectorAll('video, audio')].some(m => !(m as HTMLMediaElement).paused)
}

export function isNewBuild(deployed: unknown, running = BUILD): boolean {
  return typeof deployed === 'string' && deployed.length > 0 && running !== 'dev' && deployed !== running
}

async function deployedBuild(): Promise<string | null> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    const j = (await r.json()) as { build?: unknown }
    return typeof j.build === 'string' ? j.build : null
  } catch { return null }
}

function reloadWhenFree() {
  if (!pending || document.visibilityState !== 'visible' || busyNow()) return
  window.location.reload()
}

async function check(force = false) {
  if (checking || !navigator.onLine || (!force && Date.now() - last < 60_000)) return
  checking = true; last = Date.now()
  try { if (isNewBuild(await deployedBuild())) { pending = true; reloadWhenFree() } } finally { checking = false }
}

/** Starts the checks once. Off on the dev server, which has no /version.json. */
export function startUpdateChecks() {
  if (import.meta.env.DEV || typeof window === 'undefined' || BUILD === 'dev') return
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (pending) reloadWhenFree(); else void check(true) } })
  window.addEventListener('online', () => void check(true))
  window.setInterval(() => void check(), 30 * 60_000)
  window.setTimeout(() => void check(true), 20_000)
}

/**
 * A page left open across a deploy still points at the previous build's files, which the new deploy no
 * longer has, so opening a screen not loaded yet fails ("Failed to fetch dynamically imported module").
 * Load the new build instead, at most once a minute so a real outage cannot cause a reload loop.
 */
export function recoverFromStaleCode() {
  if (typeof window === 'undefined') return
  window.addEventListener('vite:preloadError', e => {
    let lastTry = 0
    try { lastTry = Number(sessionStorage.getItem('learnora-stale-reload') ?? 0) } catch { /* private mode */ }
    if (Date.now() - lastTry < 60_000) return
    try { sessionStorage.setItem('learnora-stale-reload', String(Date.now())) } catch { /* private mode */ }
    e.preventDefault()
    window.location.reload()
  })
}
