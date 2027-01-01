// Builds small, clearly artificial files for the tests. Nothing here is, or claims to be, an official document.
import { deflateSync, zipSync, strToU8 } from 'fflate'
type Span = { t: string; x?: number; dy?: number; size?: number; bold?: boolean }
export type L = string | { t: string; size?: number; bold?: boolean } | Span[]
const esc = (s: string) => [...s].map(c => '\\()'.includes(c) ? '\\' + c : c.charCodeAt(0) < 256 ? c : '?').join('')
const bin = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0) & 255)
export function makePdf(pages: L[][], o: { extra?: string; jpegs?: { data: Uint8Array; w: number; h: number }[]; id?: string } = {}): Uint8Array {
  const objs: (string | Uint8Array)[] = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'], kids: number[] = []
  const add = (x: string | Uint8Array) => objs.push(x), stream = (dict: string, b: Uint8Array) => { const a = bin(`<< ${dict} /Length ${b.length} >>\nstream\n`), z = bin('\nendstream'), r = new Uint8Array(a.length + b.length + z.length); r.set(a); r.set(b, a.length); r.set(z, a.length + b.length); return r }
  const count = Math.max(pages.length, o.jpegs?.length ?? 0)
  for (let i = 0; i < count; i++) {
    let y = 790, body = ''
    for (const l of pages[i] ?? []) {
      const spans: Span[] = typeof l === 'string' ? [{ t: l }] : Array.isArray(l) ? l : [{ t: l.t, size: l.size, bold: l.bold }]
      let x = 50
      for (const s of spans) { const size = s.size ?? 11; x = s.x ?? x; body += `BT /F${s.bold ? 2 : 1} ${size} Tf ${x.toFixed(1)} ${(y + (s.dy ?? 0)).toFixed(1)} Td (${esc(s.t)}) Tj ET\n`; x += s.t.length * size * 0.5 }
      y -= Math.max(...spans.map(s => s.size ?? 11)) + 6
    }
    const img = o.jpegs?.[i]; let res = ''
    if (img) { const n = add(stream(`/Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, img.data)); res = `/XObject << /I0 ${n} 0 R >>`; body += `q 595 0 0 842 0 0 cm /I0 Do Q\n` }
    const c = add(stream('/Filter /FlateDecode', deflateZ(bin(body))))
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${c} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> ${res} >> >>`))
  }
  objs[0] = `<< /Type /Catalog /Pages 2 0 R ${o.extra ?? ''} >>`; objs[1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`
  const parts: Uint8Array[] = [bin('%PDF-1.7\n%' + (o.id ?? 'test') + '\n')], at: number[] = []; let size = parts[0].length
  objs.forEach((b, i) => { at.push(size); for (const p of [bin(`${i + 1} 0 obj\n`), typeof b === 'string' ? bin(b) : b, bin('\nendobj\n')]) { parts.push(p); size += p.length } })
  parts.push(bin(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF`))
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let p = 0
  for (const b of parts) { out.set(b, p); p += b.length }
  return out
}
function deflateZ(b: Uint8Array) { const raw = deflateSync(b), out = new Uint8Array(raw.length + 6); out.set([0x78, 0x9c]); out.set(raw, 2); let a = 1, c = 0; for (const x of b) { a = (a + x) % 65521; c = (c + a) % 65521 } out.set([c >> 8, c & 255, a >> 8, a & 255], raw.length + 2); return out }
export const makeDocx = (body: string, more: Record<string, string> = {}) => zipSync({ '[Content_Types].xml': strToU8('<Types/>'), 'word/document.xml': strToU8(`<w:document><w:body>${body}</w:body></w:document>`), ...Object.fromEntries(Object.entries(more).map(([k, v]) => [k, strToU8(v)])) })
