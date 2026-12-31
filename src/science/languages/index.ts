// Explanations in other languages. A pack is used only when a speaker of the language who knows the science has
// reviewed it and is named with a date: a wrong science word misleads a learner more than an English one. There are no
// reviewed packs yet, so no language choice is shown. `node scripts/science/strings.mjs` writes the sentences to translate.
export interface LanguagePack { code: string; name: string; reviewedBy: string; reviewedOn: string; /** English sentence → translation. A sentence that is missing stays in English. */ text: Record<string, string> }
const ALL: LanguagePack[] = [];
export const usable = (packs: LanguagePack[]) => packs.filter((p) => p.reviewedBy.trim().length > 2 && /^\d{4}-\d{2}-\d{2}$/.test(p.reviewedOn) && Object.keys(p.text).length > 0);
export const PACKS = usable(ALL);
const KEY = 'learnora-science-language';
export function savedLanguage(): string { try { return PACKS.find((p) => p.code === localStorage.getItem(KEY))?.code ?? 'en'; } catch { return 'en'; } }
export function saveLanguage(code: string) { try { localStorage.setItem(KEY, code); } catch { /* private mode */ } }
/** Says a sentence in the chosen language, or in English when the pack does not have it. */
export const sayIn = (code: string, packs: LanguagePack[] = PACKS) => { const t = packs.find((p) => p.code === code)?.text; return (s: string) => t?.[s] ?? s; };
