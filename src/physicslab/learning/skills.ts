// Practical skills summary for the Science Labs (PhysicsLab and ChemLab). It is built only from the
// automatically checked technique rubrics of the learner's own written reports, replayed on this device
// from their saved attempts. Criteria marked by an educator are not counted. It is not
// stored anywhere, not sent to a server and adds no identity or progress record of its own.
// Wording describes what the reports show and what to practise next. It never labels the learner.


export type SkillArea = 'measurement' | 'procedure' | 'care' | 'analysis';
export const SKILL_AREAS: { id: SkillArea; title: string; about: string }[] = [
  { id: 'measurement', title: 'Measurement technique', about: 'Reading instruments carefully and to the right precision: timing enough oscillations, reading a meniscus, reading at rest or in focus.' },
  { id: 'procedure', title: 'Experimental procedure', about: 'Planning a good range of readings, keeping the conditions the law needs, and setting up the apparatus correctly.' },
  { id: 'care', title: 'Safe and careful use of apparatus', about: 'Setting up and heating safely, and keeping apparatus within its limits, such as a spring’s elastic limit and a resistor’s power rating.' },
  { id: 'analysis', title: 'Analysis and calculation', about: 'Finding a quantity correctly from your own recorded data or graph.' },
];

/** Which area each rubric criterion evidences, per experiment. A criterion not listed is not counted. */
const AREA: Record<string, Record<string, SkillArea>> = {
  'PL-01': { range: 'procedure', ten: 'measurement', small: 'procedure', radius: 'measurement', g: 'analysis' },
  'PL-02': { range: 'procedure', zero: 'measurement', rest: 'measurement', elastic: 'care', k: 'analysis' },
  'PL-03': { range: 'procedure', wiring: 'procedure', rating: 'care', R: 'analysis' },
  'PL-04': { range: 'procedure', sharp: 'measurement', both: 'procedure', f: 'analysis' },
  'PL-05': { range: 'procedure', friction: 'procedure', mass: 'procedure', M: 'analysis' },
  'PL-06': { range: 'procedure', kinetic: 'measurement', block: 'measurement', mu: 'analysis' },
  'PL-07': { range: 'procedure', air: 'procedure', weighed: 'measurement', ratio: 'analysis' },
  'PL-08': { range: 'procedure', vertical: 'measurement', rest: 'procedure', eta: 'analysis' },
  'PL-09': { range: 'procedure', marks: 'measurement', P: 'analysis' },
  'PL-10': { range: 'procedure', centre: 'measurement', n: 'analysis' },
  'PL-11': { singles: 'procedure', range: 'procedure', rows: 'measurement', rating: 'care', ratio: 'analysis' },
  'PL-12': { range: 'procedure', fair: 'procedure', pair: 'analysis', g: 'analysis' },
  'PL-13': { range: 'procedure', fair: 'procedure', g: 'analysis' },
  'PL-14': { range: 'procedure', friction: 'procedure', matched: 'measurement', ratio: 'analysis' },
  'PL-15': { range: 'procedure', masses: 'procedure', matched: 'measurement', gradient: 'analysis' },
  'PL-16': { range: 'procedure', predict: 'analysis', weighed: 'measurement', gradient: 'analysis' },
  'PL-17': { range: 'procedure', listener: 'procedure', matched: 'measurement', v: 'analysis' },
  'PL-18': { range: 'procedure', matched: 'measurement', ohmmeter: 'measurement', fault: 'procedure', R: 'analysis' },
  'PL-19': { range: 'procedure', matched: 'measurement', fair: 'procedure', r: 'analysis' },
  'PL-20': { range: 'procedure', wide: 'measurement', height: 'measurement', gradient: 'analysis' },
  // ChemLab: only the criteria the engine checks automatically (the rest are marked by an educator).
  'CL-01': { R1: 'procedure', R2: 'procedure', R3: 'measurement', R4: 'measurement', R5: 'analysis', R6: 'analysis' },
  'CL-02': { R1: 'procedure', R2: 'procedure', R4: 'measurement', R6: 'analysis' },
  'CL-03': { R1: 'procedure', R2: 'measurement', R3: 'analysis' },
  'CL-04': { R1: 'care', R2: 'measurement', R3: 'analysis' },
  'CL-05': { R1: 'measurement', R2: 'procedure', R3: 'care', R4: 'analysis' },
  'CL-06': { R2: 'measurement', R4: 'measurement', R5: 'analysis' },
  'CL-07': { R1: 'procedure', R2: 'measurement', R3: 'analysis' },
  'CL-08': { R1: 'procedure', R2: 'procedure', R3: 'analysis' },
};

/** The fair-test practicals (CH, EN and JR) share their criteria; anything else they check is about how the work was done. */
const FAIR_AREA: Record<string, SkillArea> = { range: 'procedure', matched: 'measurement', fair: 'procedure', result: 'analysis' };
const areaOf = (experiment: string, criterion: string): SkillArea | undefined => (/^(CH|EN|JR)-/.test(experiment) ? FAIR_AREA[criterion] ?? 'procedure' : AREA[experiment]?.[criterion]);

export interface ReportCriterion { id: string; description: string; marks: number; awarded: number | null }
export interface ReportResult { experimentId: string; title: string; rubric: ReportCriterion[]; hintsUsed: number }
export interface SkillSummary {
  area: SkillArea; title: string; about: string;
  /** Criteria met in full / criteria checked, across the learner's reports. */ met: number; checked: number;
  status: 'shown' | 'partly' | 'practise' | 'none';
  /** What to practise next: criteria not yet met in full, with the experiment they come from. */ next: { experiment: string; criterion: string }[];
}

export function skillsFrom(reports: ReportResult[]): { areas: SkillSummary[]; reports: number; hintsUsed: number } {
  const areas = SKILL_AREAS.map((a): SkillSummary => {
    let met = 0, checked = 0; const next: SkillSummary['next'] = [];
    for (const r of reports) for (const c of r.rubric) {
      if (areaOf(r.experimentId, c.id) !== a.id || c.awarded === null) continue;
      checked++; if (c.awarded === c.marks) met++; else next.push({ experiment: r.title, criterion: c.description });
    }
    const status = checked === 0 ? 'none' : met === checked ? 'shown' : met > 0 ? 'partly' : 'practise';
    return { area: a.id, title: a.title, about: a.about, met, checked, status, next };
  });
  return { areas, reports: reports.length, hintsUsed: reports.reduce((n, r) => n + r.hintsUsed, 0) };
}

export const STATUS_TEXT: Record<SkillSummary['status'], string> = {
  shown: 'Shown in every check so far',
  partly: 'Shown in some checks: keep practising',
  practise: 'Next to practise',
  none: 'Not checked yet: write a report to see this',
};
