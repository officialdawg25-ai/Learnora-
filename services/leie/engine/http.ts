// Polite, bounded fetching from one institution's own hosts. It never tries to get past a refusal.
import { LeieError, type Connector, type Ports } from './types.ts'
import { parseRobots, type Robots } from './robots.ts'

export interface Got { status: number; url: string; headers: Headers; bytes: Uint8Array; notModified: boolean }
const TIMEOUT_MS = 45_000, MAX_HOPS = 5

export class Fetcher {
  private robots = new Map<string, Robots>()
  private last = new Map<string, number>()
  private ports: Ports; private c: Pick<Connector, 'allowed_hosts' | 'min_delay_ms' | 'max_bytes'>
  constructor(ports: Ports, connector: Pick<Connector, 'allowed_hosts' | 'min_delay_ms' | 'max_bytes'>) { this.ports = ports; this.c = connector }

  allowedHost(url: string) {
    let u: URL
    try { u = new URL(url) } catch { return false }
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && this.c.allowed_hosts.includes(u.host.toLowerCase())
  }
  private async wait(host: string, ms: number) {
    const gap = (this.last.get(host) ?? -Infinity) + ms - Date.now()
    if (gap > 0) await this.ports.sleep(gap)
    this.last.set(host, Date.now())
  }
  /** One short second chance for a dropped connection. Anything longer is the job queue's business. */
  private async once(url: string, headers: Record<string, string>, limit: number): Promise<Got> {
    try { return await this.attempt(url, headers, limit) }
    catch (e) {
      if (!(e instanceof LeieError) || e.kind !== 'unreachable') throw e
      await this.ports.sleep(5000)
      return this.attempt(url, headers, limit)
    }
  }
  private async attempt(url: string, headers: Record<string, string>, limit: number): Promise<Got> {
    let res: Response
    const signal = AbortSignal.timeout(TIMEOUT_MS)
    try { res = await this.ports.fetch(url, { headers: { 'User-Agent': this.ports.userAgent, Accept: '*/*', ...headers }, redirect: 'manual', signal }) }
    catch (e) {
      if ((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError') throw new LeieError('timeout', 'The source took too long to answer.', true)
      const why = String(((e as Error).cause as { code?: string } | undefined)?.code ?? '') + (e as Error).message
      if (/CERT|SIGNATURE|SELF_SIGNED|SSL|TLS/i.test(why)) throw new LeieError('bad_certificate', 'The website\'s security certificate could not be verified, so nothing was fetched. The institution must correct it.', true)
      throw new LeieError('unreachable', 'The source could not be reached.', true)
    }
    const declared = Number(res.headers.get('content-length') ?? 0)
    if (declared > limit) { await res.body?.cancel(); throw new LeieError('too_large', `The file is larger than the ${Math.round(limit / 1048576)} MB limit.`) }
    const parts: Uint8Array[] = []; let size = 0
    if (res.body && res.status !== 304) {
      const reader = res.body.getReader()
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.length
          if (size > limit) { await reader.cancel(); throw new LeieError('too_large', `The file is larger than the ${Math.round(limit / 1048576)} MB limit.`) }
          parts.push(value)
        }
      } catch (e) {
        if (e instanceof LeieError) throw e
        throw new LeieError((e as Error).name === 'TimeoutError' ? 'timeout' : 'interrupted_download', 'The download stopped part way.', true)
      }
    }
    if (declared && !res.headers.get('content-encoding') && size && size < declared) throw new LeieError('interrupted_download', 'The download stopped part way.', true)
    const bytes = new Uint8Array(size); let at = 0
    for (const p of parts) { bytes.set(p, at); at += p.length }
    return { status: res.status, url, headers: res.headers, bytes, notModified: res.status === 304 }
  }
  async rules(url: string): Promise<Robots> {
    const u = new URL(url), known = this.robots.get(u.origin)
    if (known) return known
    await this.wait(u.host, this.c.min_delay_ms)
    let got = await this.once(u.origin + '/robots.txt', {}, 512 * 1024)
    for (let i = 0; i < MAX_HOPS && got.status >= 300 && got.status < 400; i++) {
      const next = got.headers.get('location') && new URL(got.headers.get('location')!, got.url).href
      if (!next || !this.allowedHost(next)) break
      got = await this.once(next, {}, 512 * 1024)
    }
    // No robots.txt means no rules. A server error or a refusal means we cannot know, so we stay away.
    if (got.status >= 500 || got.status === 429) throw new LeieError('server_error', 'The source could not say what automated access it allows. Nothing was fetched.', true)
    if (got.status === 401 || got.status === 403) throw new LeieError('blocked', 'The source refuses automated access. Add its documents by hand instead.')
    const type = got.headers.get('content-type') ?? ''
    const body = got.status === 200 && !/html/i.test(type) ? new TextDecoder().decode(got.bytes) : ''
    const robots = parseRobots(body, this.ports.userAgent)
    this.robots.set(u.origin, robots)
    return robots
  }
  async get(start: string, opts: { etag?: string | null; lastModified?: string | null; limit?: number } = {}): Promise<Got> {
    let url = start
    for (let hop = 0; hop <= MAX_HOPS; hop++) {
      if (!this.allowedHost(url)) throw new LeieError('outside_source', 'The address leads away from the institution\'s own website.')
      const robots = await this.rules(url)
      if (!robots.allows(url)) throw new LeieError('robots_refused', 'The source asks automated visitors not to open this address.')
      await this.wait(new URL(url).host, Math.max(this.c.min_delay_ms, robots.delayMs))
      const headers: Record<string, string> = {}
      if (opts.etag) headers['If-None-Match'] = opts.etag
      if (opts.lastModified) headers['If-Modified-Since'] = opts.lastModified
      const got = await this.once(url, headers, opts.limit ?? this.c.max_bytes)
      if (got.status >= 300 && got.status < 400 && got.status !== 304) {
        const to = got.headers.get('location')
        if (!to) throw new LeieError('server_error', 'The source sent a redirect with no address.', true)
        url = new URL(to, url).href
        if (/\/(login|signin|account\/logon)\b/i.test(new URL(url).pathname)) throw new LeieError('sign_in_required', 'The source asks for a sign-in. Learnora does not go past it.')
        continue
      }
      if (got.status === 304) return got
      if (got.status === 429 || got.status === 503) {
        const after = got.headers.get('retry-after') ?? '', secs = /^\d+$/.test(after) ? Number(after) : Math.round((Date.parse(after) - Date.now()) / 1000)
        throw new LeieError(got.status === 429 ? 'rate_limited' : 'server_error', got.status === 429 ? 'The source asked us to slow down.' : 'The source is temporarily unavailable.', true, secs > 0 ? Math.min(secs, 86400) : undefined)
      }
      if (got.status === 401 || got.status === 407) throw new LeieError('sign_in_required', 'The source asks for a sign-in. Learnora does not go past it.')
      if (got.status === 403 || got.status === 451) throw new LeieError('blocked', 'The source refuses automated access to this address.')
      if (got.status === 404 || got.status === 410) throw new LeieError('not_found', 'The source no longer has this address.')
      if (got.status >= 500) throw new LeieError('server_error', `The source had an error (${got.status}).`, true)
      if (got.status !== 200) throw new LeieError('unexpected_answer', `The source gave an unexpected answer (${got.status}).`)
      if (looksLikeChallenge(got)) throw new LeieError('captcha', 'The source asks visitors to prove they are human. Learnora does not go past that.')
      return got
    }
    throw new LeieError('unexpected_answer', 'The source redirected too many times.')
  }
}
function looksLikeChallenge(g: Got) {
  if (g.headers.get('cf-mitigated') === 'challenge') return true
  if (!/html/i.test(g.headers.get('content-type') ?? '') || g.bytes.length > 60_000) return false
  const t = new TextDecoder().decode(g.bytes)
  return /<title>\s*(just a moment|attention required|access denied|are you a robot)/i.test(t) || /(verify (that )?you are (a )?human|complete the captcha)/i.test(t)
}
