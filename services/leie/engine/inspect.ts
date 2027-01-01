// Works out what a file really is, and refuses files that carry something other than content.
import { unzipSync, inflateSync } from 'fflate'
import type { DetectedType } from './types.ts'

const ascii = (b: Uint8Array, from = 0, to = b.length) => { let s = ''; for (let i = from; i < Math.min(to, b.length); i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(i + 8192, to, b.length))); return s }
const ZIP_TOTAL = 200 * 1024 * 1024, ZIP_FILES = 5000, ZIP_RATIO = 200

export function unzip(bytes: Uint8Array, want: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0, files = 0
  return unzipSync(bytes, {
    filter(f) {
      files++; total += f.originalSize
      if (files > ZIP_FILES || total > ZIP_TOTAL || (f.size > 0 && f.originalSize > 1048576 && f.originalSize / f.size > ZIP_RATIO)) throw new Error('unsafe_archive')
      return want(f.name)
    },
  })
}
/** The file's own signature decides; its name and declared type are only compared with it. */
export function detectType(bytes: Uint8Array, declared = '', url = ''): DetectedType | null {
  const head = ascii(bytes, 0, 1024)
  if (head.includes('%PDF-')) return 'pdf'
  if (head.startsWith('PK\u0003\u0004')) {
    try {
      const names: string[] = []
      unzip(bytes, n => { names.push(n); return false })
      if (names.includes('word/document.xml')) return 'docx'
      if (names.includes('xl/workbook.xml')) return 'xlsx'
    } catch { /* not an office file we can read */ }
    return null
  }
  if (head.startsWith('\u00d0\u00cf\u0011\u00e0') || head.startsWith('MZ') || head.startsWith('\u007fELF') || head.startsWith('Rar!') || head.startsWith('7z')) return null
  for (let i = 0; i < Math.min(bytes.length, 4096); i++) if (bytes[i] === 0) return null
  if (/<!doctype html|<html[\s>]/i.test(head)) return 'html'
  if (/csv/i.test(declared) || /\.csv(\?|$)/i.test(url)) return 'csv'
  if (/html/i.test(declared)) return 'html'
  if (/^text\//i.test(declared) || /\.txt(\?|$)/i.test(url)) return 'text'
  return null
}

export interface Scan { safe: boolean; checks: string[]; problems: string[]; notes: string[]; summary: string; scanner: string }
/** A structural check, not an antivirus: it looks for anything that could run, launch or unpack. */
export function scan(bytes: Uint8Array, type: DetectedType): Scan {
  const problems: string[] = [], notes: string[] = [], checks: string[] = ['signature']
  if (type === 'pdf') {
    checks.push('scripts', 'launch actions', 'embedded files', 'encryption')
    // Names may be written with #xx escapes, and objects may sit inside compressed streams.
    let text = ascii(bytes)
    for (const m of text.matchAll(/\/Type\s*\/ObjStm[\s\S]{0,400}?stream\r?\n/g)) {
      const from = m.index! + m[0].length, to = text.indexOf('endstream', from)
      try { text += ascii(inflateSync(bytes.subarray(from + 2, to))) } catch { /* unreadable object streams are caught when the file is opened */ }
      if (text.length > 400_000_000) { problems.push('It unpacks to an unreasonable size.'); break }
    }
    const names = text.replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    // "/JS" also turns up by chance inside compressed pictures, so it counts only when a script value follows it.
    if (/\/JavaScript\b|\/JS(?:\s|%[^\r\n]{0,200}[\r\n])*(?:\(|<|\d+\s+\d+\s+R\b)/.test(names)) problems.push('It contains a script.')
    if (/\/Launch\b/.test(names)) problems.push('It tries to start another program.')
    if (/\/RichMedia\b/.test(names)) problems.push('It contains active media.')
    if (/\/EmbeddedFiles?\b/.test(names)) problems.push('It has other files hidden inside it.')
    if (/\/XFA\b/.test(names)) notes.push('interactive_form')
    if (/\/Encrypt\b/.test(names)) notes.push('encrypted')
  } else if (type === 'docx' || type === 'xlsx') {
    checks.push('macros', 'outside templates', 'archive size')
    try {
      const names: string[] = [], rels = unzip(bytes, n => { names.push(n); return /\.rels$/.test(n) })
      if (names.some(n => /vbaProject|\.bin$/i.test(n) && !/printerSettings/i.test(n))) problems.push('It contains a macro or an embedded object.')
      if (names.some(n => n.includes('..') || n.startsWith('/'))) problems.push('It has unsafe file names inside it.')
      for (const r of Object.values(rels)) if (/<Relationship\b(?=[^>]*(attachedTemplate|oleObject|frame|subDocument))(?=[^>]*TargetMode="External")/i.test(new TextDecoder().decode(r))) problems.push('It loads content from another address.')
    } catch { problems.push('It unpacks to an unreasonable size or is damaged.') }
  } else checks.push('read as plain text only')
  return { safe: problems.length === 0, checks, problems, notes, summary: problems.length ? problems.join(' ') : 'No active content was found.', scanner: 'learnora-structure-check/1' }
}
