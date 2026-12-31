// The parts of engine.js the Edge Function uses (see src/physicslab/learning/verify.ts).
export const SCIENCE_IDS: string[];
export const MAX_ACTIONS: number;
export function engineOf(id: string): string | null;
export interface ScienceRubric { id: string; description: string; marks: number; awarded: number; evidence: string }
export type ScienceOutcome = { ok: true; rubric: ScienceRubric[]; awarded: number; max: number; answerOk: boolean | null; readings: number; hash: string } | { ok: false; reason: string };
export function checkScience(i: { experimentId: string; seed: number; actions: unknown[]; answer: number | null; hash: string | null }): ScienceOutcome;
