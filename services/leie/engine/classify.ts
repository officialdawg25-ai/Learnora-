// Works out what an official document is from its own words. Rules only, so every answer can be
// explained. Each answer comes with its evidence, and disagreement lowers the confidence.
import { SUBJECTS } from './subjects.ts'
import { squash, type Passage } from './types.ts'

export interface Classification {
  document_type: string; subject: string | null; grade_min: number | null; grade_max: number | null; year: number | null; session: string | null; paper: number | null
  language: string | null; curriculum_version: string | null; confidence: number; evidence: Record<string, { from: string; text: string; confidence: number }>
}
interface Clue { from: string; text: string; weight: number }
const fold = (s: string) => squash(s.replace(/%20|[_+]/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/&/g, ' and ').replace(/[–—]/g, '-')).toLowerCase()

/** The first places to say so win; a later place that says something else lowers the confidence. */
function decide<T>(clues: Clue[], read: (text: string) => T | null, same = (a: T, b: T) => JSON.stringify(a) === JSON.stringify(b)) {
  const found = clues.map(c => ({ c, v: read(c.text) })).filter((f): f is { c: Clue; v: NonNullable<Awaited<T>> & T } => f.v != null)
  if (!found.length) return null
  const first = found[0], agree = found.filter(f => same(f.v, first.v)), clash = found.filter(f => !same(f.v, first.v))
  let p = 1
  for (const a of agree) p *= 1 - a.c.weight
  const against = Math.max(0, ...clash.map(f => f.c.weight))
  return { value: first.v, from: first.c.from, confidence: Math.round(Math.max(0.05, (1 - p) * (1 - against * 0.6)) * 1000) / 1000 }
}

const TYPES: [string, RegExp][] = [
  ['memorandum', /\bmemo(randum|randa|s)?\b|marking guidelines?|nasienriglyne?/],
  ['exam_guideline', /exam(ination)? guidelines?|eksamenriglyne?/],
  ['exam_timetable', /(exam(ination)?s?|nsc|matric) time ?-?table|eksamenrooster/],
  ['diagnostic_report', /diagnostic report/],
  ['curriculum_amendment', /amend(ed|ment)s?\b.*(caps|curriculum|section 4)|(caps|curriculum|section 4).*\bamend(ed|ment)s?\b|curriculum addendum/],
  ['teaching_plan', /annual teaching plans?|\batps?\b|recovery plan|work schedule|pace ?setter/],
  ['quality_assurance', /quality assurance of|approval of results|standardi[sz]ation (decisions|of results)|maintaining standards/],
  ['qualification_standard', /\bnqf\b|level descriptors|qualifications? framework|unit standard|policy and criteria for/],
  ['circular', /\bcircular\b|omsendbrief|\bs\d+ of 20\d\d\b/],
  ['statistics_report', /education statistics|school realities|statistical (report|overview)|\bemis\b.*report/],
  ['curriculum_statement', /curriculum and assessment policy statement|\bcaps\b/],
  ['curriculum_policy', /national curriculum statement|national protocol for assessment|promotion requirements|\bncs\b/],
  ['question_paper', /question paper|\bpaper [123]\b|\bp[123]\b|vraestel|examination paper|past papers?|(january|february|march|may|june|september|november) 20\d\d (paper|p[123])/],
  ['learner_resource', /study guide|self ?-?study|mind the gap|learner (book|guide)|workbooks?|revision (booklet|guide)|teacher guide/],
  ['report', /annual report|\breport\b/],
]
const readType = (t: string) => TYPES.find(([, r]) => r.test(t))?.[0] ?? null

const NAMES = SUBJECTS.flatMap(s => [s.name.toLowerCase(), ...s.aliases].map(n => ({ code: s.code, n }))).sort((a, b) => b.n.length - a.n.length)
export function readSubject(text: string): string | null {
  let t = ' ' + text + ' '
  const seen: { code: string; at: number }[] = []
  for (const { code, n } of NAMES) {
    const re = new RegExp(`(^|[^\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s_-]+')}(?![\\p{L}])`, 'giu')
    t = t.replace(re, (m, _a, at) => { if (!seen.some(x => x.code === code)) seen.push({ code, at }); return ' '.repeat(m.length) })
  }
  const codes = new Set(seen.map(s => s.code))
  return codes.size === 1 ? seen[0].code : null   // naming several subjects is not naming one
}
function readGrades(t: string): [number, number] | null {
  const g = '(r|1[0-2]|[1-9])', n = (x: string) => x === 'r' ? 0 : Number(x)
  const range = t.match(new RegExp(`\\b(?:grades?|gr\\.?|graad|grade)\\s*${g}\\s*(?:-|to|tot)\\s*(?:grade\\s*)?${g}\\b`))
  if (range) { const a = n(range[1]), b = n(range[2]); return a <= b ? [a, b] : null }
  const all = [...new Set([...t.matchAll(new RegExp(`\\b(?:grade|gr\\.?|graad)\\s*${g}(?![\\d.])\\b`, 'g'))].map(m => n(m[1])))]
  if (all.length === 1) return [all[0], all[0]]
  if (all.length > 1) return null
  if (/\bfoundation phase\b/.test(t)) return [0, 3]
  if (/\bintermediate phase\b/.test(t)) return [4, 6]
  if (/\bsenior phase\b/.test(t)) return [7, 9]
  if (/\bfurther education and training phase\b|\bfet phase\b/.test(t)) return [10, 12]
  if (/national senior certificate|\bnsc\b|\bmatric\b/.test(t) && /november|june|march|september|paper|memo|exam/.test(t)) return [12, 12]
  return null
}
const readYear = (t: string) => {
  const y = [...t.matchAll(/(?<![\d/.-])(19[9]\d|20[0-4]\d)(?![\d/-])/g)].map(m => Number(m[1]))
  return new Set(y).size === 1 ? y[0] : null
}
function readSession(t: string): string | null {
  if (/exemplar|modelvraestel/.test(t)) return 'exemplar'
  if (/supplementary/.test(t)) return 'supplementary'
  if (/feb(ruary)?\s*[\/\-–]?\s*(and\s*)?mar(ch)?/.test(t)) return 'feb_march'
  if (/may\s*[\/\-–]\s*june|mei\s*[\/\-–]\s*junie/.test(t)) return 'may_june'
  const s = [['november', /\bnov(ember)?\b|october\s*[\/-]\s*november/], ['september', /\bsept?(ember)?\b|preparatory|trial/], ['june', /\bjune?\b|\bjunie\b/]] as const
  const hit = s.filter(([, r]) => r.test(t))
  return hit.length === 1 ? hit[0][0] : null
}
function readPaper(t: string): number | null {
  const all = new Set([...t.matchAll(/\b(?:paper|vraestel|p|v)\s?-?([1-4])\b/g)].map(m => Number(m[1])))
  for (const [w, n] of [['first', 1], ['second', 2], ['third', 3]] as const) if (new RegExp(`\\b${w} paper\\b`).test(t)) all.add(n)
  return all.size === 1 ? [...all][0] : null
}
function readLanguage(t: string): string | null {
  const en = /\b(english|eng)\b/.test(t), af = /\b(afrikaans|afr)\b/.test(t)
  return en && af ? 'en-af' : af ? 'af' : en ? 'en' : null
}
export function languageOfText(t: string): string | null {
  const w = t.toLowerCase().match(/\p{L}+/gu) ?? [], n = (set: Set<string>) => w.filter(x => set.has(x)).length / Math.max(w.length, 1)
  if (w.length < 40) return null
  const en = n(new Set(['the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with'])), af = n(new Set(['die', 'en', 'van', 'het', 'nie', 'wat', 'vir', 'met', 'te', 'word']))
  return en > 0.04 && af > 0.04 ? 'en-af' : en > 0.06 ? 'en' : af > 0.06 ? 'af' : null
}

export function classify(input: { title: string; context?: string | null; found_on?: string | null; url: string; filename?: string | null; meta_title?: string; opening?: string }, passages: Passage[], sourceCode: string): Classification {
  const opening = fold((input.opening ?? '').slice(0, 4000) || passages.filter(p => (p.page_from ?? 1) <= 2).slice(0, 8).map(p => p.content).join('\n').slice(0, 4000))
  const file = fold(decode(new URL(input.url).pathname) + ' ' + (input.filename ?? '')).replace(/[/.]/g, ' ')
  const clues: Clue[] = [
    { from: 'title', text: fold(input.title), weight: 0.8 }, { from: 'first pages', text: opening, weight: 0.75 }, { from: 'file name', text: file, weight: 0.6 },
    { from: 'document properties', text: fold(input.meta_title ?? ''), weight: 0.3 }, { from: 'page it was found on', text: fold(input.context ?? ''), weight: 0.55 },
  ].filter(c => c.text)
  // The first page decides the kind of paper: link texts often just say "Mathematics P1".
  const cover = clues.find(c => c.from === 'first pages'), memoFirst = [...clues].sort((a, b) => Number(/memo|marking|nasien/.test(b.text.slice(0, 1500))) - Number(/memo|marking|nasien/.test(a.text.slice(0, 1500))))
  const type = decide(memoFirst.map(c => c === cover ? { ...c, text: c.text.slice(0, 1500) } : c), readType)
  const exam = type && ['question_paper', 'memorandum'].includes(type.value), looks = clues.map(c => c.from === 'first pages' ? { ...c, text: c.text.slice(0, exam ? 1200 : 2500) } : c)
  const subject = decide(looks, readSubject), grades = decide(looks, readGrades), year = decide(looks, readYear), session = exam ? decide(looks, readSession) : null, paper = exam ? decide(looks, readPaper) : null
  const words = languageOfText(passages.slice(0, 40).map(p => p.content).join(' ')), said = decide(looks.filter(c => c.from !== 'first pages').map(c => ({ ...c, text: c.text.replace(/(english|afrikaans) (home|first|second)/g, '') })), readLanguage)
  // A link that promises both languages is believed over a word count: marking notes are mostly symbols.
  const both = said?.value === 'en-af', language = both ? 'en-af' : words ?? said?.value ?? null
  const caps = clues.map(c => c.text).join(' ').match(/\bcaps\b|curriculum and assessment policy/) ? 'CAPS' : null
  const cv = caps && type?.value === 'curriculum_amendment' && year ? `CAPS amended ${year.value}` : caps && year && type?.value === 'curriculum_statement' ? `CAPS ${year.value}` : caps
  const evidence: Classification['evidence'] = {}
  const note = (k: string, d: { value: unknown; from: string; confidence: number } | null) => { if (d) evidence[k] = { from: d.from, text: String(Array.isArray(d.value) ? d.value.join(' to ') : d.value), confidence: d.confidence } }
  note('type', type); note('subject', subject); note('grade', grades); note('year', year); note('session', session); note('paper', paper)
  if (language) evidence.language = { from: words && !both ? 'the text itself' : said!.from, text: language, confidence: words && !both ? 0.9 : said!.confidence }
  // Which answers this kind of document must have. A missing one counts as doubt, not as a guess.
  const t = type?.value ?? 'other', needs: [number, number][] = [[type?.confidence ?? 0.2, 2]]
  if (exam) needs.push([subject?.confidence ?? 0, 3], [grades?.confidence ?? 0, 2], [year?.confidence ?? 0, 2], [session?.confidence ?? 0, 1], [paper?.confidence ?? (subject ? 0.4 : 0), 1])
  else if (['curriculum_statement', 'exam_guideline', 'teaching_plan', 'curriculum_amendment'].includes(t)) needs.push([subject?.confidence ?? 0.2, 3], [grades?.confidence ?? 0.2, 2], [year?.confidence ?? 0.4, 1])
  let confidence = needs.reduce((a, [c, w]) => a + c * w, 0) / needs.reduce((a, [, w]) => a + w, 0)
  confidence = Math.min(confidence, ...needs.filter(([, w]) => w >= 3).map(([c]) => c + 0.15))
  const range = SUBJECTS.find(s => s.code === subject?.value)
  if (range && grades && (grades.value[0] < range.min || grades.value[1] > range.max)) { confidence = Math.min(confidence, 0.4); evidence.grade.confidence = Math.min(evidence.grade.confidence, 0.4) }
  // Umalusi, SAQA and statistics never stand in for national curriculum.
  const kind = ['umalusi', 'saqa', 'dbe-emis'].includes(sourceCode) && /^(curriculum_|teaching_plan|exam_guideline)/.test(t) ? 'report' : t
  return { document_type: kind, subject: subject?.value ?? null, grade_min: grades?.value[0] ?? null, grade_max: grades?.value[1] ?? null, year: year?.value ?? null, session: session?.value ?? null, paper: paper?.value ?? null, language, curriculum_version: cv, confidence: Math.round(Math.min(0.99, confidence) * 1000) / 1000, evidence }
}
export const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
