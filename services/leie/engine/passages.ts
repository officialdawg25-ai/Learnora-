// Cuts a document into passages that each belong to one page and one section, so every quotation can be traced.
import { squash, type Extracted, type Line, type Page, type Passage } from './types.ts'

const MAX = 1400
const norm = (s: string) => s.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim()

/** Lines printed on most pages (running heads, page numbers) are set aside once, and reported. */
export function runningLines(pages: Page[]): Set<string> {
  const numbered = pages.filter(p => p.number !== null && p.lines.length > 3), count = new Map<string, number>()
  if (numbered.length < 4) return new Set()
  for (const p of numbered) for (const t of new Set([...p.lines.slice(0, 3), ...p.lines.slice(-3)].map(l => norm(l.text)))) count.set(t, (count.get(t) ?? 0) + 1)
  return new Set([...count].filter(([, n]) => n >= numbered.length * 0.5).map(([t]) => t))
}
export function bodySize(pages: Page[]): number {
  const n = new Map<number, number>()
  for (const p of pages) for (const l of p.lines) n.set(l.size, (n.get(l.size) ?? 0) + l.text.length)
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11
}
export function headingLevel(l: Line, body: number): number {
  const t = l.text
  if (l.table || t.length > 140 || t.length < 3 || !/\p{L}{2}/u.test(t) || /[.;,:]$/.test(t) && !/^\d/.test(t) || /\.{4,}|…/.test(t)) return 0
  if (/[=√∑∫≤≥≠±−]|[\^_]\{|\p{Script=Greek}/u.test(t)) return 0   // a printed formula is not a heading
  // Nor is a fragment of one, or a sentence: brackets must close, and it must open like a title and not ask something.
  if ((t.match(/\(/g) ?? []).length !== (t.match(/\)/g) ?? []).length || (t.match(/\p{L}/gu) ?? []).length < 4 || /\?$/.test(t) || !/^[\p{Lu}\d(“"'•]/u.test(t) || /^\p{L}\s*[.,]/u.test(t)) return 0
  const num = t.match(/^(?:section|unit|chapter|topic)?\s*(\d+(?:\.\d+)*)\.?\s+\p{L}/iu)
  const big = l.size >= body * 1.12
  if (num && (l.bold || big)) return Math.min(num[1].split('.').length, 5)
  if (big) return l.size >= body * 1.5 ? 1 : 2
  if (l.bold && t.length < 90 && /^\p{Lu}/u.test(t)) return 3
  return 0
}
export interface Built { passages: Passage[]; headings: { text: string; level: number; page: number | null; parent: string | null }[]; running: string[] }
export function buildPassages(x: Extracted, documentType?: string): Built {
  const running = runningLines(x.pages), body = bodySize(x.pages), out: Passage[] = [], headings: Built['headings'] = [], dropped = new Set<string>()
  const exam = documentType === 'question_paper' || documentType === 'memorandum', kind = documentType === 'memorandum' ? 'answer' as const : 'question' as const
  const path: (string | undefined)[] = []
  let question = '', locator: string | null = null
  for (const p of x.pages) {
    let buf: string[] = [], table = false
    const low = p.method === 'ocr' && (p.confidence ?? 0) < 0.6
    const flush = () => {
      const text = buf.join('\n').trim()
      if (text) for (const part of split(text)) out.push({ kind: table ? 'table' : exam && question ? kind : 'text', page_from: p.number, page_to: p.number, section: path.filter(Boolean).join(' > ').slice(0, 600) || (p.sheet ?? null), locator, content: part, flags: [...(p.method === 'ocr' ? ['ocr'] : []), ...(low ? ['low_confidence'] : [])] })
      buf = []; table = false
    }
    if (exam && p.method === 'ocr') { path.length = 0; locator = null }   // a scanned page names its own question or none
    p.lines.forEach((l, i) => {
      if (running.size && (i < 3 || i >= p.lines.length - 3) && running.has(norm(l.text))) { dropped.add(l.text); return }
      if (/^\d{1,3}$/.test(l.text)) return
      const q = exam && l.text.match(/^(?:question|vraag)\s*(?:\/\s*vraag\s*)?(\d{1,2})\b/i), sub = exam && l.text.match(/^(\d{1,2}\.\d{1,2})(?:\.\d{1,2})*\s/)
      if (q) { flush(); question = q[1]; locator = `Question ${q[1]}`; path.length = 0; path[0] = locator }
      else if (sub) {
        const [n, m] = sub[1].split('.').map(Number), at = Number(question || 0)
        // A scan can lose the printed "QUESTION 7". Its first part, 7.1, still says where we are. A later part alone
        // could be a decimal, so then no question is named: the page number stays right and nothing wrong is cited.
        if (n === at && m > 12) { /* 11.2.5 read as 11.25: stay where we were */ }
        else if (n === at || n > at && n <= 15 && m === 1) { if (locator !== `Question ${sub[1]}`) { flush(); question = String(n); path.length = 0; path[0] = `Question ${n}`; locator = `Question ${sub[1]}` } }
        else if (question && n > at && n <= 15) { flush(); path.length = 0; locator = null }
      }
      const level = exam ? 0 : headingLevel(l, body)
      if (level) {
        flush()
        path.length = level - 1; path[level - 1] = squash(l.text)
        headings.push({ text: squash(l.text), level, page: p.number, parent: [...path.slice(0, level - 1)].reverse().find(Boolean) ?? null })
        return
      }
      if (!!l.table !== table && buf.length) flush()
      table = !!l.table
      buf.push(l.text)
      if (buf.join('\n').length > MAX) flush()
    })
    flush()
    if (p.images > 0) out.push({ kind: 'figure', page_from: p.number, page_to: p.number, section: path.filter(Boolean).join(' > ').slice(0, 600) || null, locator, flags: ['not_text'],
      content: `${p.images} picture${p.images === 1 ? '' : 's'} on this page. Open the original to see ${p.images === 1 ? 'it' : 'them'}.${captions(p)}` })
  }
  return { passages: out.filter(p => p.content.trim()), headings, running: [...dropped].slice(0, 20) }
}
const captions = (p: Page) => { const c = p.lines.filter(l => /^(figure|fig\.|diagram|graph|table|source|figuur)\s*[\d.:]+/i.test(l.text)).map(l => l.text); return c.length ? ' Captions: ' + c.join(' / ').slice(0, 800) : '' }
function split(t: string): string[] {
  if (t.length <= MAX * 1.25) return [t]
  const out: string[] = []; let cur = ''
  for (const s of t.split(/(?<=[.?!])\s+(?=\p{Lu}|\d)|\n/u)) {
    for (const piece of s.length > MAX ? s.match(new RegExp(`[\\s\\S]{1,${MAX}}(?:\\s|$)|[\\s\\S]{1,${MAX}}`, 'g'))! : [s]) {
      if (cur && cur.length + piece.length > MAX) { out.push(cur.trim()); cur = '' }
      cur += (cur ? ' ' : '') + piece
    }
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

/** How far the text can be trusted to be what is printed. 1 is clean; below 0.7 a reviewer is warned. */
export function quality(x: Extracted, subjectHint = ''): { score: number; flags: string[] } {
  const flags = new Set(x.flags.filter(f => f !== 'no_page_numbers')), text = x.pages.flatMap(p => p.lines.map(l => l.text)).join('\n'), dense = text.replace(/\s/g, '')
  if (!dense.length) return { score: 0, flags: ['no_text'] }
  const broken = (dense.match(/[\ufffd\ue000-\uf8ff]|\(cid:\d+\)/g) ?? []).length / dense.length
  const words = text.match(/\p{L}{2,}/gu) ?? [], odd = words.filter(w => w.length > 4 && !/[aeiouyàâäéèêëïîôöûüáíóú]/i.test(w) || /\p{Ll}\p{Lu}\p{Ll}/u.test(w) && w.length < 20 || w.length > 32).length / Math.max(words.length, 1)
  const empty = x.pages.filter(p => !p.lines.length && p.images > 0).length / x.pages.length
  const ocr = x.pages.filter(p => p.method === 'ocr'), mean = ocr.length ? ocr.reduce((a, p) => a + (p.confidence ?? 0), 0) / ocr.length : 1
  if (broken > 0.002) flags.add('some_symbols_unreadable')
  if (odd > 0.08) flags.add('words_look_broken')
  if (empty > 0) flags.add('some_pages_have_no_text')
  if (ocr.length) { flags.add('read_from_a_scan'); if (mean < 0.8) flags.add('scan_hard_to_read'); if (/[=√∫±×÷]|\b(equation|formula|calculate)\b/i.test(text) || /math|physical|technical/.test(subjectHint)) flags.add('check_equations_against_the_scan') }
  // A printed fraction arrives as its top, its line and its bottom on separate lines. Say so rather than score it perfect.
  const typed = x.pages.filter(p => p.method === 'text_layer').flatMap(p => p.lines), split = typed.length ? typed.filter(l => l.text.replace(/[\s|]/g, '').length <= 3).length / typed.length : 0
  if (split > 0.12 && /[=√∫±×÷]/.test(text)) flags.add('fractions_split_over_lines_check_the_original')
  const score = Math.max(0, 1 - Math.min(0.6, broken * 20) - Math.min(0.4, Math.max(0, odd - 0.02) * 3) - empty * 0.8 - (flags.has('fractions_split_over_lines_check_the_original') ? Math.min(0.35, split) : 0)) * (ocr.length ? 1 - (1 - mean) * (ocr.length / x.pages.length) * 1.2 : 1)
  return { score: Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000, flags: [...flags] }
}
