// Topic headings and stated requirements, always in the document's own words, and what changed between versions.
import { squash, type Passage } from './types.ts'
import type { Built } from './passages.ts'

const FRONT = /^(foreword|preface|contents?|table of contents|acknowledge?ments?|introduction|background|overview|glossary|references?|bibliography|annexures?|appendix|appendices|disclaimer|isbn|general aims.*|time allocation.*|instructional time|section \d+.*|abbreviations.*|purpose|legislative.*|department of .*|republic of .*|published by.*|minister.*|signature.*|conclusion|message .*|notes?|grades? [r\d].*|term \d.*|weeks? \d.*|week|topics?|content|assessment|resources?)$/i
export interface Topic { label: string; parent: string | null; page: number | null; confidence: number }
/** Proposals only: a reviewer confirms each one before it is used. */
export function topics(built: Built, documentType: string): Topic[] {
  if (!['curriculum_statement', 'curriculum_policy', 'curriculum_amendment', 'exam_guideline', 'teaching_plan'].includes(documentType)) return []
  const seen = new Map<string, Topic>()
  for (const h of built.headings) {
    const label = squash(h.text.replace(/^(?:topic|unit)?\s*\d+(?:\.\d+)*[.:)]?\s*/i, '').replace(/\s*\(\s*(?:\d+\s*(?:hours?|weeks?|marks?)|continued|cont\.?)\s*\)$/i, ''))
    if (label.length < 3 || label.length > 120 || FRONT.test(label) || !/\p{L}{3}/u.test(label)) continue
    const key = label.toLowerCase()
    if (!seen.has(key)) seen.set(key, { label, parent: h.parent && !FRONT.test(h.parent) ? h.parent.slice(0, 300) : null, page: h.page, confidence: /^(?:topic|unit|\d+\.\d)/i.test(h.text) ? 0.6 : 0.4 })
  }
  return [...seen.values()].slice(0, 400)
}
export interface Requirement { kind: 'learning_outcome' | 'knowledge' | 'assessment' | 'examination' | 'activity'; statement: string; page: number | null; section: string | null }
const RULES: [Requirement['kind'], RegExp][] = [
  ['examination', /\b(paper [123]|examination|question paper)\b.*\b(will|must|should|consists?|marks?|hours?)\b/i],
  ['assessment', /\b(assessment|assessed|tasks?|tests?|weighting|marks)\b.*\b(must|should|will be|are required|comprise|weighting)\b|\b(must|should) be assessed\b/i],
  ['learning_outcome', /\blearners? (must|should|will|are expected to|need to|ought to|have to)( be able to)?\b|\bby the end of\b.*\blearners?\b/i],
  ['activity', /\b(experiment|investigation|practical|project)s?\b.*\b(must|should|recommended|prescribed|compulsory)\b/i],
  ['knowledge', /^(know|understand|define|describe|explain|derive|calculate|state|identify|solve|apply|determine|sketch|prove|draw|interpret|list|compare|distinguish|investigate|simplify|factorise|use)\b.{8,}/i],
]
export function requirements(passages: Passage[], documentType: string): Requirement[] {
  if (!['curriculum_statement', 'curriculum_policy', 'curriculum_amendment', 'exam_guideline', 'teaching_plan'].includes(documentType)) return []
  const out: Requirement[] = [], seen = new Set<string>()
  for (const p of passages) {
    if (p.kind === 'figure' || p.flags.includes('low_confidence')) continue
    for (const s of sentences(p.content)) {
      const kind = RULES.find(([, r]) => r.test(s))?.[0], key = s.toLowerCase()
      if (kind && s.length >= 15 && !seen.has(key)) { seen.add(key); out.push({ kind, statement: s.slice(0, 2000), page: p.page_from, section: p.section }) }
      if (out.length >= 3000) return out
    }
  }
  return out
}
/** Lines wrap in print, so joins them back before splitting; bullets and numbered points stand alone. */
export function sentences(text: string): string[] {
  const lines = text.split('\n'), blocks: string[] = []
  for (const l of lines) {
    const t = l.trim(), prev = blocks[blocks.length - 1]
    if (prev && !/^([•●▪◦‣·*-]|\(?[a-z0-9]{1,3}[.)]\s|\d+\.\d)/i.test(t) && !/[.;:?!]$/.test(prev) && !t.includes(' | ')) blocks[blocks.length - 1] = prev + ' ' + t
    else blocks.push(t)
  }
  return blocks.flatMap(b => b.split(/(?<=[.?!;])\s+(?=[\p{Lu}•])/u)).map(s => squash(s.replace(/^([•●▪◦‣·*-]|\(?[a-z0-9]{1,3}[.)])\s+/i, ''))).filter(Boolean)
}

const key = (s: string) => squash(s).toLowerCase().replace(/[“”"'’‘]/g, '')
const bag = (s: string) => new Set(key(s).match(/[\p{L}\d^{}_=+\-./]+/gu) ?? [])
const near = (a: Set<string>, b: Set<string>) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1) }
export interface Diff { added: string[]; removed: string[]; modified: { before: string; after: string }[] }
/** Statements matched word for word first; what is left is paired by likeness, so a changed number shows as a change. */
export function diffStatements(before: string[], after: string[]): Diff {
  const was = new Map(before.map(s => [key(s), s])), is = new Map(after.map(s => [key(s), s]))
  const gone = [...was].filter(([k]) => !is.has(k)).map(([, s]) => ({ s, b: bag(s) })), come = [...is].filter(([k]) => !was.has(k)).map(([, s]) => ({ s, b: bag(s) })), modified: Diff['modified'] = [], used = new Set<number>()
  for (const g of gone.slice(0, 3000)) {
    let best = -1, score = 0.55
    come.slice(0, 3000).forEach((c, i) => { if (!used.has(i)) { const n = near(g.b, c.b); if (n > score) { score = n; best = i } } })
    if (best >= 0) { used.add(best); modified.push({ before: g.s, after: come[best].s }); g.s = '' }
  }
  return { added: come.filter((_, i) => !used.has(i)).map(c => c.s), removed: gone.filter(g => g.s).map(g => g.s), modified }
}
export interface Base { version_id: string; relation: 'revised' | 'replacement'; academic_year: number | null; passages: { section: string | null; content: string; kind: string }[]; requirements: string[] }
export function change(base: Base, passages: Passage[], reqs: Requirement[], year: number | null) {
  const secs = (l: { section: string | null }[]) => new Map(l.filter(p => p.section).map(p => [key(p.section!.replace(/\d+/g, '').trim() || p.section!), p.section!]))
  const a = secs(base.passages), b = secs(passages), text = (l: { content: string; kind: string }[]) => l.filter(p => p.kind !== 'figure').flatMap(p => sentences(p.content))
  const t = diffStatements(text(base.passages), text(passages)), r = diffStatements(base.requirements, reqs.map(x => x.statement))
  const addedS = [...b].filter(([k]) => !a.has(k)).map(([, s]) => s), removedS = [...a].filter(([k]) => !b.has(k)).map(([, s]) => s)
  const nText = t.added.length + t.removed.length + t.modified.length, nReq = r.added.length + r.removed.length + r.modified.length, yearChanged = !!(base.academic_year && year && base.academic_year !== year)
  const say = (n: number, one: string, many = one + 's') => n ? `${n} ${n === 1 ? one : many}` : ''
  const bits = [say(r.added.length, 'requirement') && say(r.added.length, 'requirement') + ' added', say(r.removed.length, 'requirement') && say(r.removed.length, 'requirement') + ' removed', r.modified.length ? say(r.modified.length, 'requirement') + ' reworded' : '',
    addedS.length ? say(addedS.length, 'section') + ' added' : '', removedS.length ? say(removedS.length, 'section') + ' removed' : '', yearChanged ? `year changed from ${base.academic_year} to ${year}` : ''].filter(Boolean)
  return { base: base.version_id, relation: base.relation, text_changed: nText > 0, year_changed: yearChanged, counts: { requirements: nReq, sentences: nText, sections_added: addedS.length, sections_removed: removedS.length },
    summary: bits.length ? bits.join(', ') + '.' : nText ? `${say(nText, 'sentence')} changed.` : 'The file changed but its words did not.',
    requirements: cut(r), text: cut(t), sections: { added: addedS.slice(0, 100), removed: removedS.slice(0, 100) } }
}
const cut = (d: Diff) => ({ added: d.added.slice(0, 200), removed: d.removed.slice(0, 200), modified: d.modified.slice(0, 200) })
