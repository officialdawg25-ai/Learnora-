// Minimal translation layer. Strings live in per-language catalogues; any key
// missing from a catalogue falls back to English. Only English ships today:
// home-language catalogues are added once native-speaker reviewers approve
// them, so the app never shows unreviewed or machine-made translations.
// Reviewed subject terms come separately from the glossary (glossary_terms).

const en = {
  'adaptive.results.title': 'How each question went',
  'adaptive.results.hidden': 'Your teacher has chosen not to show question-by-question results for this assessment.',
  'adaptive.results.review': 'Needs a teacher to mark',
  'adaptive.results.right': 'Correct',
  'adaptive.results.wrong': 'Not yet',
  'adaptive.why': 'Why am I wrong?',
  'adaptive.zero': 'Teach me from zero',
  'adaptive.another': 'Explain it another way',
  'adaptive.test': 'Test whether I really understand',
  'adaptive.show': 'Show me visually',
  'adaptive.show.title': 'A picture you can change',
  'adaptive.show.note': 'Move the controls and watch what changes. When you are ready, try the question again without the picture.',
  'adaptive.no_topic': 'This question is not linked to a topic yet, so only the AI explanation is available.',
  'adaptive.check.title': 'Checking the topics this builds on',
  'adaptive.check.close': 'Close',
  'adaptive.another.note': 'Opens Learnora AI with this question only. No personal details are sent.',
  'forge.eyebrow': 'MEMORY FORGE',
  'forge.title': 'Keep what you have learned.',
  'forge.intro': 'Short reviews, spaced out over days, help learning last. Topics join this list after you first answer them correctly.',
  'forge.empty': 'Nothing is due today. Topics appear here after you answer them correctly in practice, assessments or a starting-point check.',
  'forge.next': 'Next review',
  'forge.no_question': 'There are no practice questions on this topic yet.',
  'forge.offline_saved': 'Saved on this device. It will be marked when you reconnect.',
  'common.check': 'Check',
  'common.next': 'Next',
  'common.retry': 'Try again',
  'common.loading': 'Loading…',
  'common.offline': 'You are offline.',
  'glossary.beta': 'Home-language terms (Beta, reviewed)',
} as const

export type MessageKey = keyof typeof en
type Catalogue = Partial<Record<MessageKey, string>>

// Add a language here only with reviewed strings.
const catalogues: Record<string, Catalogue> = { en }

let current = 'en'
export function setLanguage(code: string) { current = catalogues[code] ? code : 'en' }
export function interfaceLanguages() { return Object.keys(catalogues) }
export function t(key: MessageKey, vars?: Record<string, string | number>) {
  let s = catalogues[current]?.[key] ?? en[key] ?? key
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v))
  return s
}
