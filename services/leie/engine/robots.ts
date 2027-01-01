// robots.txt, read the way RFC 9309 describes: the most specific group, then the longest matching rule.
export interface Robots { allows(url: string): boolean; delayMs: number; sitemaps: string[] }

export function parseRobots(body: string, agent: string): Robots {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[]; delay?: number }[] = []
  const sitemaps: string[] = []
  let open = false
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim(), at = line.indexOf(':')
    if (at < 1) continue
    const key = line.slice(0, at).trim().toLowerCase(), value = line.slice(at + 1).trim()
    if (key === 'sitemap') { sitemaps.push(value); continue }
    if (key === 'user-agent') {
      if (!open) { groups.push({ agents: [], rules: [] }); open = true }
      groups[groups.length - 1].agents.push(value.toLowerCase())
      continue
    }
    const g = groups[groups.length - 1]
    if (!g) continue
    open = false
    if (key === 'allow' || key === 'disallow') { if (value) g.rules.push({ allow: key === 'allow', path: value }) }
    else if (key === 'crawl-delay') { const n = Number(value); if (n >= 0) g.delay = n }
  }
  const me = agent.toLowerCase().split('/')[0]
  const named = groups.filter(g => g.agents.some(a => a !== '*' && a === me))
  const mine = named.length ? named : groups.filter(g => g.agents.includes('*'))
  const rules = mine.flatMap(g => g.rules)
  const delay = Math.max(0, ...mine.map(g => g.delay ?? 0))
  const matches = (path: string, rule: string) => {
    const end = rule.endsWith('$'), body = (end ? rule.slice(0, -1) : rule).split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
    return new RegExp('^' + body + (end ? '$' : '')).test(path)
  }
  return {
    sitemaps, delayMs: Math.min(delay * 1000, 60_000),
    allows(url) {
      const u = new URL(url), path = u.pathname + u.search
      let best = { length: -1, allow: true }
      for (const r of rules) if (matches(path, r.path) && (r.path.length > best.length || (r.path.length === best.length && r.allow))) best = { length: r.path.length, allow: r.allow }
      return best.allow
    },
  }
}
