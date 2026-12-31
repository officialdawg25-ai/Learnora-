// Shapes what a device sends into what may be stored. Separate from the HTTP handler so it can be tested.
const text = (v: unknown, n: number): string => (typeof v === "string" ? v.slice(0, n) : "");
const list = (v: unknown, n: number): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, n).map((x) => x.slice(0, 300)) : []);

/** An investigation's plan: only the fields the app writes, each with a length limit. */
export function cleanPlan(p: unknown): Record<string, unknown> | null {
  if (!p || typeof p !== "object" || Array.isArray(p)) return null;
  const q = p as Record<string, unknown>;
  return { question: text(q.question, 600), hypothesis: text(q.hypothesis, 1000), independent: text(q.independent, 300), dependent: text(q.dependent, 300), controlled: list(q.controlled, 12), equipment: list(q.equipment, 20), method: text(q.method, 4000), relationship: text(q.relationship, 40), errors: text(q.errors, 4000), evaluation: text(q.evaluation, 4000) };
}

/** Whether work may be started or handed in now. Work begun in time may be handed in late, so a lost connection costs nobody their work; the teacher sees the time. */
export function openNow(a: { opens_at: string; closes_at: string }, now: number): boolean { return now >= Date.parse(a.opens_at) && now <= Date.parse(a.closes_at); }

/** Practice and investigations may be started with no connection and registered when handed in; an assessment may not. */
export function mayRegisterLate(mode: string, a: { opens_at: string; closes_at: string }, now: number): boolean {
  return mode !== "assess" && now >= Date.parse(a.opens_at) && now <= Date.parse(a.closes_at) + 14 * 864e5;
}
export const isSeed = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 4294967295;
