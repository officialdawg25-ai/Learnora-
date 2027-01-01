// Turns a file into pages of lines, keeping page numbers, headings, tables, raised and lowered
// characters, and a count of the pictures that text alone cannot carry.
import { getDocumentProxy, getResolvedPDFJS } from 'unpdf'
import { parse } from 'node-html-parser'
import { unzip } from './inspect.ts'
import { LeieError, squash, type DetectedType, type Extracted, type Line, type Page } from './types.ts'

// The Symbol font's own published code table. Its characters reach us as private codes (U+F0xx).
const SYMBOL: Record<number, string> = (() => {
  const t: Record<number, string> = {}, put = (from: number, s: string) => [...s].forEach((c, i) => { if (c !== '\0') t[from + i] = c })
  put(0x20, ' !∀#∃%&∋()∗+,−./0123456789:;<=>?'); put(0x40, '≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_')
  put(0x60, '\0αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼'); put(0xa1, 'ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…\0\0↵')
  put(0xc0, 'ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓'); put(0xe0, '◊〈®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪'); put(0xf1, '〉∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭')
  return t
})()
export const symbolText = (s: string) => s.replace(/[\uf020-\uf0ff]/g, c => SYMBOL[c.charCodeAt(0) - 0xf000] ?? c)

interface Item { str: string; x: number; y: number; w: number; h: number; font: string }
const MAX_PAGES = 800

/** x² printed as a small raised 2 becomes x^{2}; H₂O becomes H_{2}O. Without this, 10⁻³ would read as 10-3. */
export function joinLine(items: Item[]): { text: string; table: boolean } {
  const main = Math.max(...items.filter(i => i.str.trim()).map(i => i.h), 0)
  const big = items.filter(i => i.h >= main * 0.82 && i.str.trim()), base = big.length ? big.map(i => i.y).sort((a, b) => a - b)[big.length >> 1] : items[0].y
  let text = '', end = -1, gaps = 0, open: '' | '^' | '_' = ''
  const shut = () => { if (open) { text += '}'; open = '' } }
  for (const i of items.sort((a, b) => a.x - b.x)) {
    if (!i.str.trim()) continue   // spaces show up as gaps, which are measured below
    const small = i.h < main * 0.82 && i.str.trim(), dy = i.y - base
    const mark = small && text.trim() && dy > main * 0.15 ? '^' : small && text.trim() && dy < -main * 0.08 ? '_' : ''
    const gap = end < 0 ? 0 : i.x - end
    if (mark !== open) shut()
    if (gap > Math.max(main * 1.8, 14) && text.trim()) { shut(); text += ' | '; gaps++ }
    else if (gap > main * 0.16 && !text.endsWith(' ') && !i.str.startsWith(' ')) { shut(); text += ' ' }
    if (mark && open !== mark) { text = text.replace(/ $/, ''); text += mark + '{'; open = mark }
    text += i.str; end = i.x + i.w
  }
  shut()
  return { text: text.replace(/[ \u00a0]+/g, ' ').replace(/\^\{\s*\}|_\{\s*\}/g, '').trim(), table: gaps >= 1 }
}
function toLines(items: Item[]): Line[] {
  // Full-size characters set the lines; raised and lowered ones then join the line they sit closest to.
  const rows: { y: number; h: number; items: Item[] }[] = []
  for (const i of items.filter(i => i.str !== '').sort((a, b) => b.h - a.h || b.y - a.y || a.x - b.x)) {
    let best: (typeof rows)[number] | null = null, gap = Infinity
    for (const r of rows) { const d = Math.abs(r.y - i.y); if (d < Math.max(r.h, i.h) * 0.6 && d < gap && (d < 1.5 || i.h < r.h * 0.9)) { best = r; gap = d } }
    if (best) best.items.push(i); else rows.push({ y: i.y, h: i.h, items: [i] })
  }
  return rows.map(({ items: r, y }) => {
    const { text, table } = joinLine(r), shown = r.filter(i => i.str.trim()), letters = shown.reduce((n, i) => n + i.str.length, 0) || 1
    return { text, table, size: Math.round(Math.max(...shown.map(i => i.h), 0) * 10) / 10, bold: shown.reduce((n, i) => n + (/bold|black|heavy|semibold/i.test(i.font) ? i.str.length : 0), 0) / letters > 0.7, top: y }
  }).filter(l => l.text).sort((a, b) => b.top! - a.top!)
}
export async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const pdfjs = await getResolvedPDFJS()
  let doc
  try { doc = await getDocumentProxy(bytes.slice(), { isEvalSupported: false, disableFontFace: true, stopAtErrors: false, verbosity: 0, fontExtraProperties: true } as never) }
  catch (e) {
    if ((e as Error).name === 'PasswordException') throw new LeieError('password_protected', 'The file is locked with a password. Learnora does not try to open it.')
    throw new LeieError('damaged_file', 'The file is damaged and could not be opened.')
  }
  const flags = new Set<string>(), pages: Page[] = [], needs: number[] = []
  const allowed = await doc.getPermissions()
  if (allowed && ![...(allowed as Iterable<number>)].includes(0x10)) flags.add('owner_restricts_copying')
  if (doc.numPages > MAX_PAGES) throw new LeieError('too_large', `The file has more than ${MAX_PAGES} pages.`)
  const meta = await doc.getMetadata().catch(() => null)
  for (let n = 1; n <= doc.numPages; n++) {
    try {
      const page = await doc.getPage(n), ops = await page.getOperatorList(), tc = await page.getTextContent(), fonts = new Map<string, string>(), symbols = new Set<string>(), ticks = new Set<string>()
      const images = ops.fnArray.filter((f: number) => f === pdfjs.OPS.paintImageXObject || f === pdfjs.OPS.paintInlineImageXObject || f === pdfjs.OPS.paintImageMaskXObject).length
      const items: Item[] = (tc.items as any[]).filter(i => typeof i.str === 'string').map(i => {
        if (!fonts.has(i.fontName)) { let name = ''; try { const f = page.commonObjs.get(i.fontName) as any; if (/^(?:[A-Z]{6}\+)?Symbol/i.test(f?.name ?? '')) symbols.add(i.fontName); if (/^(?:[A-Z]{6}\+)?Wingdings/i.test(f?.name ?? '')) ticks.add(i.fontName); name = f?.bold || f?.black ? 'bold' : f?.name ?? '' } catch { /* not loaded */ } fonts.set(i.fontName, name) }
        return { str: symbols.has(i.fontName) ? symbolText(i.str) : ticks.has(i.fontName) ? i.str.replace(/[\uf0fc\uf050]/g, '✓') : i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.hypot(i.transform[2], i.transform[3]) || i.height, font: fonts.get(i.fontName)! }
      })
      const lines = toLines(items), chars = lines.reduce((s, l) => s + l.text.replace(/\s/g, '').length, 0)
      pages.push({ number: n, lines, images, method: 'text_layer' })
      // A picture of a page has images and next to no text.
      if (images > 0 && chars < 40) needs.push(n)
      page.cleanup()
    } catch { pages.push({ number: n, lines: [], images: 0, method: 'text_layer' }); flags.add('some_pages_unreadable') }
  }
  await doc.loadingTask.destroy()
  return { pages, flags: [...flags], title: squash(String((meta?.info as any)?.Title ?? '')) || undefined, needs_ocr: needs }
}

const xmlText = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&')
/** Word equations (OMML) as readable text: fractions, powers and roots keep their structure. */
function omml(x: string): string {
  const inner = (t: string, s: string) => s.match(new RegExp(`<m:${t}\\b[^>]*>([\\s\\S]*)</m:${t}>`))?.[1] ?? ''
  let prev = ''
  while (prev !== x) {
    prev = x
    x = x.replace(/<m:(f|sSup|sSub|rad)>((?:(?!<m:(?:f|sSup|sSub|rad)>)[\s\S])*?)<\/m:\1>/g, (_, k, b) => {
      const t = (n: string) => inner(n, b)
      return k === 'f' ? `<m:t>(</m:t>${t('num')}<m:t>)/(</m:t>${t('den')}<m:t>)</m:t>` : k === 'rad' ? `<m:t>√(</m:t>${t('e')}<m:t>)</m:t>` : `${t('e')}<m:t>${k === 'sSup' ? '^' : '_'}{</m:t>${t(k === 'sSup' ? 'sup' : 'sub')}<m:t>}</m:t>`
    })
  }
  return [...x.matchAll(/<m:t\b[^>]*>([^<]*)<\/m:t>/g)].map(m => xmlText(m[1])).join('')
}
function docxPara(p: string): Line | null {
  const style = p.match(/<w:pStyle w:val="([^"]+)"/)?.[1] ?? '', level = Number(style.match(/heading\s*(\d)/i)?.[1] ?? (/^title$/i.test(style) ? 1 : 0))
  let text = ''
  const body = p.replace(/<m:oMath\b[\s\S]*?<\/m:oMath>/g, m => `<w:r><w:t>${omml(m).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r>`)
  for (const r of body.matchAll(/<w:r\b[\s\S]*?<\/w:r>/g)) {
    const t = [...r[0].matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)].map(m => m[2] ? ' ' : xmlText(m[1])).join('')
    const v = r[0].match(/<w:vertAlign w:val="(superscript|subscript)"/)?.[1]
    text += v && t.trim() ? (v === 'superscript' ? '^{' : '_{') + t.trim() + '}' : t
  }
  text = squash(text)
  return text ? { text, size: level ? 24 - level * 2 : 11, bold: level > 0 } : null
}
export function extractDocx(bytes: Uint8Array): Extracted {
  const f = unzip(bytes, n => n === 'word/document.xml')['word/document.xml']
  if (!f) throw new LeieError('damaged_file', 'The Word file has no readable content.')
  const xml = new TextDecoder().decode(f), lines: Line[] = []
  for (const m of xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b(?:[^>]*\/>|[\s\S]*?<\/w:p>)/g)) {
    if (m[0].startsWith('<w:tbl>')) for (const r of m[0].matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
      const cells = [...r[0].matchAll(/<w:tc>[\s\S]*?<\/w:tc>|<w:tc [\s\S]*?<\/w:tc>/g)].map(c => [...c[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)].map(p => docxPara(p[0])?.text ?? '').filter(Boolean).join(' '))
      if (cells.some(Boolean)) lines.push({ text: cells.join(' | '), size: 11, bold: false, table: true })
    } else { const l = docxPara(m[0]); if (l) lines.push(l) }
  }
  // Word files have no fixed pages, so none are claimed.
  return { pages: [{ number: null, lines, images: (xml.match(/<(w:drawing|w:pict)\b/g) ?? []).length, method: 'markup' }], flags: ['no_page_numbers'], needs_ocr: [] }
}
export function extractXlsx(bytes: Uint8Array): Extracted {
  const f = unzip(bytes, n => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n)), read = (n: string) => f[n] ? new TextDecoder().decode(f[n]) : ''
  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map(t => xmlText(t[1])).join(''))
  const rels = new Map([...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(m => [m[0].match(/\bId="([^"]+)"/)?.[1], m[0].match(/\bTarget="([^"]+)"/)?.[1]]))
  const pages: Page[] = []
  for (const s of read('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)) {
    const name = xmlText(s[0].match(/\bname="([^"]+)"/)?.[1] ?? 'Sheet'), target = rels.get(s[0].match(/\br:id="([^"]+)"/)?.[1]), xml = read('xl/' + (target ?? '').replace(/^\/?(xl\/)?/, '')), lines: Line[] = []
    for (const r of xml.matchAll(/<row\b[\s\S]*?<\/row>/g)) {
      const cells = [...r[0].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => { const v = c[2]?.match(/<v>([^<]*)<\/v>/)?.[1] ?? [...(c[2] ?? '').matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map(t => t[1]).join(''); return squash(/\bt="s"/.test(c[1]) ? strings[Number(v)] ?? '' : xmlText(v)) })
      if (cells.some(Boolean)) lines.push({ text: cells.join(' | '), size: 11, bold: false, table: true })
    }
    if (lines.length) pages.push({ number: null, sheet: name, lines: [{ text: name, size: 20, bold: true }, ...lines], images: 0, method: 'markup' })
  }
  return { pages, flags: ['no_page_numbers'], needs_ocr: [] }
}
export function extractHtml(bytes: Uint8Array): Extracted {
  const root = parse(new TextDecoder().decode(bytes)), lines: Line[] = []
  const title = squash(root.querySelector('title')?.text ?? '')
  for (const n of root.querySelectorAll('script,style,noscript,nav,header,footer,form,iframe')) n.remove()
  const main = root.querySelector('main,article,[role=main],#dnn_ContentPane') ?? root
  const marks = (n: any): string => n.childNodes.map((c: any) => c.nodeType === 3 ? c.text : /^su[pb]$/i.test(c.rawTagName ?? '') ? (/sup/i.test(c.rawTagName) ? '^{' : '_{') + squash(c.text) + '}' : /^br$/i.test(c.rawTagName ?? '') ? ' ' : marks(c)).join('')
  for (const n of main.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr,pre,figcaption,dt,dd')) {
    const tag = n.rawTagName.toLowerCase()
    if (tag !== 'tr' && n.closest('tr')) continue
    if ((tag === 'li' || tag === 'dd') && n.querySelector('p')) continue
    const text = tag === 'tr' ? n.querySelectorAll('th,td').map(c => squash(marks(c))).join(' | ') : squash(marks(n))
    if (text.replace(/[| ]/g, '')) lines.push({ text, size: /^h/.test(tag) ? 24 - Number(tag[1]) * 2 : 11, bold: /^h/.test(tag), table: tag === 'tr' })
  }
  return { pages: [{ number: null, lines, images: main.querySelectorAll('img,svg').length, method: 'markup' }], flags: ['no_page_numbers'], title: title || undefined, needs_ocr: [] }
}
export async function extract(bytes: Uint8Array, type: DetectedType): Promise<Extracted> {
  if (type === 'pdf') return extractPdf(bytes)
  if (type === 'docx') return extractDocx(bytes)
  if (type === 'xlsx') return extractXlsx(bytes)
  if (type === 'html') return extractHtml(bytes)
  const text = new TextDecoder().decode(bytes)
  const rows = type === 'csv' ? csv(text).map(r => ({ text: r.map(squash).join(' | '), size: 11, bold: false, table: true })) : text.split(/\r?\n/).map(t => ({ text: squash(t), size: 11, bold: false }))
  return { pages: [{ number: null, lines: rows.filter(r => r.text), images: 0, method: 'markup' }], flags: ['no_page_numbers'], needs_ocr: [] }
}
function csv(text: string): string[][] {
  const rows: string[][] = [[]]; let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += c }
    else if (c === '"') quoted = true
    else if (c === ',' || c === ';' || c === '\t') { rows[rows.length - 1].push(cell); cell = '' }
    else if (c === '\n') { rows[rows.length - 1].push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) }
    else cell += c
  }
  rows[rows.length - 1].push(cell)
  return rows.filter(r => r.some(x => x.trim()))
}
