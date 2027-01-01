// Finds document addresses on a source: web pages, RSS/Atom feeds, sitemaps and official JSON lists.
import { parse } from 'node-html-parser'
import { decode, readSubject } from './classify.ts'
import { Fetcher } from './http.ts'
import { LeieError, sha256, squash, type Connector, type Link, type Ports } from './types.ts'

const FILES = '\\.(pdf|docx?|xlsx?|csv)(\\?|#|$)|LinkClick\\.aspx\\?fileticket='
const entity = (s: string) => squash(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&'))

/** One address, one spelling: no fragment, no session or campaign parameters. */
export function canonical(href: string, base: string): string | null {
  try {
    let u = new URL(href.trim(), base)
    // DotNetNuke sites (the DBE's is one) wrap ordinary page links in a click counter: go straight to the page.
    const inner = /\/LinkClick\.aspx$/i.test(u.pathname) ? u.searchParams.get('link') : null
    if (inner && /^https?:\/\//i.test(inner)) u = new URL(inner)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    u.hash = ''; u.host = u.host.toLowerCase()
    for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|sessionid|sid|timestamp|forcedownload)$/i.test(k)) u.searchParams.delete(k)
    return u.href.replace(/%[0-9a-f]{2}/gi, x => x.toUpperCase())
  } catch { return null }
}
const cells = (row: any) => { const c = row.querySelectorAll('td,th'); return squash(c.length ? c.map((x: any) => squash(x.text)).join(' ') : row.text) }
/** The same click-counter link carries a different tab number on every page that shows it. */
const visitKey = (url: string) => /\/LinkClick\.aspx\?link=/i.test(url) ? url.replace(/&(tabid|mid|portalid)=\d+/gi, '') : url.toLowerCase()
/** "Paper 1 (English)" means nothing in a list, so the subject above it and the year of its page go with it. */
function label(text: string, row: string, heading: string, page: string) {
  let t = text || squash(row.replace(/\b(download|click here|view)\b/gi, ' ')).slice(0, 200)
  const s = readSubject(heading)
  if (s && readSubject(t) !== s) t = squash([heading, t].filter(Boolean).join(': '))
  const year = page.match(/\b20\d\d\b/)?.[0]
  return (t && year && !/\b20\d\d\b/.test(t) ? `${t} (${page})` : t).slice(0, 380)
}
export function htmlLinks(html: string, base: string): Link[] {
  const root = parse(html, { comment: false }), out = new Map<string, Link>()
  for (const s of root.querySelectorAll('script,style,noscript')) s.remove()
  const from = root.querySelector('base')?.getAttribute('href')
  const at = from ? canonical(from, base) ?? base : base
  // Exam pages often name the year and sitting only in the page title.
  const page = squash(root.querySelector('title')?.text ?? '').slice(0, 160)
  let heading = ''
  const walk = (n: any) => {
    for (const c of n.childNodes ?? []) {
      const tag = (c.rawTagName ?? '').toLowerCase()
      if (/^h[1-6]$/.test(tag)) heading = squash(c.text)
      if (tag === 'a' && c.getAttribute('href')) {
        const url = canonical(c.getAttribute('href'), at)
        if (url) {
          const row = c.closest('tr') ?? c.closest('li') ?? c.closest('p')
          const said = squash(c.text) || squash(c.getAttribute('title') ?? ''), text = /^(download|click here|view|open|read more|here)[. ]*$/i.test(said) ? '' : said   // a button is not a title
          const context = squash([page, heading, row ? cells(row).slice(0, 300) : ''].filter(Boolean).join(' | ')).slice(0, 900)
          const old = out.get(url)
          if (!old || (text.length > old.text.length)) out.set(url, { url, text, context, label: label(text, row ? cells(row) : '', heading, page) })
        }
      }
      walk(c)
    }
  }
  walk(root)
  return [...out.values()]
}
export function feedLinks(xml: string, base: string): Link[] {
  const out: Link[] = []
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const x = m[0], title = entity(x.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    const hrefs = [x.match(/<enclosure[^>]*\burl="([^"]+)"/i)?.[1], x.match(/<link[^>]*\bhref="([^"]+)"/i)?.[1], entity(x.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? '')]
    for (const h of hrefs) { const url = h && canonical(entity(h), base); if (url && !out.some(l => l.url === url)) out.push({ url, text: title }) }
  }
  return out
}
export function sitemapLinks(xml: string, base: string): Link[] {
  return [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map(m => canonical(entity(m[1]), base)).filter((u): u is string => !!u).map(url => ({ url, text: '' }))
}
const dig = (o: any, path: string) => path ? path.split('.').reduce((v, k) => v?.[k], o) : o
export function jsonLinks(body: string, base: string, map: { items: string; url: string; title: string }): Link[] {
  let data: unknown
  try { data = JSON.parse(body) } catch { throw new LeieError('format_changed', 'The source\'s list is no longer in the expected format.') }
  const items = dig(data, map.items)
  if (!Array.isArray(items)) throw new LeieError('format_changed', 'The source\'s list is no longer in the expected format.')
  return items.map(i => ({ url: canonical(String(dig(i, map.url) ?? ''), base) ?? '', text: squash(String(dig(i, map.title) ?? '')) })).filter(l => l.url)
}

export interface Discovery { pages: Record<string, unknown>[]; documents: Record<string, unknown>[]; complete: boolean; problems: string[] }
export async function discover(ports: Ports, c: Connector, known: Record<string, { etag?: string | null; last_modified?: string | null; links: Link[] }>): Promise<Discovery> {
  const web = new Fetcher(ports, c), cfg = c.config, re = (p?: string) => p ? new RegExp(p, 'i') : null
  const follow = re(cfg.follow), include = re(cfg.include), exclude = re(cfg.exclude), files = new RegExp(cfg.documents ?? FILES, 'i')
  const maxPages = Math.min(cfg.max_pages ?? 20, 200), maxDepth = Math.min(cfg.max_depth ?? 1, 4)
  const queue: { url: string; depth: number }[] = c.entry_urls.map(u => ({ url: canonical(u, u)!, depth: 0 })), seen = new Set(queue.map(q => visitKey(q.url)))
  const pages: Record<string, unknown>[] = [], documents = new Map<string, Record<string, unknown>>(), problems: string[] = []
  let complete = true
  while (queue.length) {
    if (pages.length >= maxPages) { complete = false; problems.push(`Stopped after ${maxPages} pages.`); break }
    const { url, depth } = queue.shift()!, before = known[url]
    let links: Link[]
    try {
      const got = await web.get(url, { etag: before?.etag, lastModified: before?.last_modified, limit: 8 * 1024 * 1024 })
      if (got.notModified && before) links = before.links
      else {
        const body = new TextDecoder().decode(got.bytes)
        links = c.kind === 'feed' ? feedLinks(body, got.url) : c.kind === 'sitemap' ? sitemapLinks(body, got.url) : c.kind === 'json_api' ? jsonLinks(body, got.url, cfg.json ?? { items: '', url: 'url', title: 'title' }) : htmlLinks(body, got.url)
        links = links.filter(l => web.allowedHost(l.url)).slice(0, 5000)
      }
      pages.push({ url, status: got.status, etag: got.headers.get('etag') ?? before?.etag ?? null, last_modified: got.headers.get('last-modified') ?? before?.last_modified ?? null, links, links_sha256: await sha256(JSON.stringify(links.map(l => l.url + l.text))) })
    } catch (e) {
      // The front door decides whether the source is reachable; a broken inner page is only a partial check.
      if (depth === 0 || !(e instanceof LeieError) || ['blocked', 'captcha', 'rate_limited', 'sign_in_required'].includes(e.kind)) throw e
      complete = false; problems.push(`${url}: ${e.message}`); continue
    }
    for (const l of links) {
      const all = `${l.url} ${l.text} ${l.context ?? ''}`
      if (exclude?.test(all)) continue
      if (files.test(l.url)) {
        if ((!include || include.test(all)) && !documents.has(l.url)) documents.set(l.url, { url: l.url, title: l.label || l.text || decode(new URL(l.url).pathname.split('/').pop() ?? '').replace(/\.\w+$/, ''), context: l.context ?? '', found_on: url })
      } else if (follow && depth < maxDepth && follow.test(`${l.url} ${l.text}`) && !seen.has(visitKey(l.url))) { seen.add(visitKey(l.url)); queue.push({ url: l.url, depth: depth + 1 }) }
    }
  }
  // A page that used to list documents and now lists none has probably been redesigned.
  if (!documents.size && Object.values(known).some(k => k.links.some(l => files.test(l.url)))) throw new LeieError('format_changed', 'The source\'s pages no longer list any documents where they used to. The connector needs checking.')
  return { pages, documents: [...documents.values()], complete, problems }
}
