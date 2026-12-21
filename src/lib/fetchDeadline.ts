/** A fetch for supabase-js that stops waiting on a dead or captive connection instead of the
 *  browser's multi-minute default, so the sign-in button (and every list) always comes back.
 *  Sign-in and database reads get a deadline; storage uploads and Edge Functions keep their own
 *  handling (some run long, and payment calls must never be cut short). Nothing is retried here. */
export const AUTH_TIMEOUT_MS = 25_000
export const REST_TIMEOUT_MS = 30_000

export function deadlineFor(url: string): number | null {
  let path: string
  try { path = new URL(url).pathname } catch { return null }
  if (path.includes('/auth/v1/')) return AUTH_TIMEOUT_MS
  if (path.includes('/rest/v1/')) return REST_TIMEOUT_MS
  return null
}

export function withDeadline(base: typeof fetch = (...a) => fetch(...a), timeout: (ms: number) => AbortSignal = ms => AbortSignal.timeout(ms)): typeof fetch {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const ms = deadlineFor(url)
    if (ms == null || typeof AbortSignal === 'undefined' || typeof AbortSignal.timeout !== 'function') return base(input, init)
    const deadline = timeout(ms)
    const own = init?.signal ?? (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined)
    const signal = own && typeof AbortSignal.any === 'function' ? AbortSignal.any([own, deadline]) : own ?? deadline
    return base(input, { ...init, signal })
  }
}
