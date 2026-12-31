// Where each practical may fit in a curriculum, kept apart from the practicals so the map can change without touching
// a bench. Only the broad area of the subject is suggested. The areas are the knowledge areas named in the CAPS
// documents; which practical belongs in which is Learnora's own draft, and a subject educator must confirm it before
// `status` may become 'reviewed'. A new curriculum is a new entry in FRAMEWORKS with its own map.
export interface Framework { id: string; curriculum: string; subject: string; grades: string; areas: string[] }
export interface CurriculumMap { version: string; made: string; status: 'draft' | 'reviewed'; /** The role and organisation of the reviewer, never invented. */ reviewedBy: string | null; reviewedOn: string | null; places: Record<string, [framework: string, area: string][]> }

export const FRAMEWORKS: Framework[] = [
  { id: 'nst-4-6', curriculum: 'CAPS', subject: 'Natural Sciences and Technology', grades: 'Grades 4–6', areas: ['Life and Living', 'Matter and Materials', 'Energy and Change', 'Planet Earth and Beyond'] },
  { id: 'ns-7-9', curriculum: 'CAPS', subject: 'Natural Sciences', grades: 'Grades 7–9', areas: ['Life and Living', 'Matter and Materials', 'Energy and Change', 'Planet Earth and Beyond'] },
  { id: 'ps-10-12', curriculum: 'CAPS', subject: 'Physical Sciences', grades: 'Grades 10–12', areas: ['Mechanics', 'Waves, Sound and Light', 'Electricity and Magnetism', 'Matter and Materials', 'Chemical Change', 'Chemical Systems'] },
];
const P = 'ps-10-12', S = 'ns-7-9', J = 'nst-4-6', of = (f: string, area: string, ids: string[]) => ids.map((id) => [id, f, area] as const);
const LIST = [
  ...of(P, 'Mechanics', ['PL-05', 'PL-06', 'PL-07', 'PL-08', 'PL-09', 'PL-12', 'PL-13', 'PL-14', 'PL-15', 'PL-16']), ...of(P, 'Waves, Sound and Light', ['PL-10', 'PL-17']), ...of(P, 'Electricity and Magnetism', ['PL-03', 'PL-11', 'PL-18', 'PL-19', 'EN-05']),
  ...of(P, 'Matter and Materials', ['CH-04', 'CH-05', 'CH-06', 'CH-07', 'CH-10']), ...of(P, 'Chemical Change', ['CH-01', 'CH-02', 'CH-03', 'CH-08', 'CH-09']),
  ...of(S, 'Matter and Materials', ['CH-07', 'JR-10']), ...of(S, 'Energy and Change', ['JR-07', 'JR-08', 'JR-11']), ...of(S, 'Life and Living', ['JR-09']),
  ...of(J, 'Matter and Materials', ['JR-02', 'JR-06']), ...of(J, 'Energy and Change', ['JR-01', 'JR-03', 'JR-04']), ...of(J, 'Life and Living', ['JR-05']),
];
export const MAP: CurriculumMap = { version: 'caps-areas-0.1', made: '2026-12-31', status: 'draft', reviewedBy: null, reviewedOn: null, places: LIST.reduce<CurriculumMap['places']>((m, [id, f, a]) => { (m[id] ??= []).push([f, a]); return m; }, {}) };
export const frameworkOf = (id: string) => FRAMEWORKS.find((f) => f.id === id)!;
/** 'Physical Sciences, Grades 10–12: Mechanics', or null for a practical that has no suggested place (extension work). */
export function placeOf(id: string, map: CurriculumMap = MAP): string | null { const p = map.places[id]; return p?.length ? p.map(([f, a]) => { const w = frameworkOf(f); return `${w.subject}, ${w.grades}: ${a}`; }).join('; ') : null; }
