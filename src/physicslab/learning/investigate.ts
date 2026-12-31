// Independent investigation: the learner writes the plan (question, hypothesis, variables, equipment, method)
// before the bench opens, works without a guide, and evaluates the result against the plan. The review below
// compares the plan with the practical's scientific definition. It never blocks the learner for a wrong idea,
// it only says what to think about again.
import type { FullDef } from './definitions';

export interface Plan { question: string; hypothesis: string; independent: string; dependent: string; controlled: string[]; equipment: string[]; method: string; /** Written after the readings. */ relationship?: Relationship | ''; errors?: string; evaluation?: string }
export type Relationship = 'origin' | 'line' | 'curve' | 'inverse' | 'level' | 'none';
export const RELATIONSHIPS: { id: Relationship; text: string }[] = [
  { id: 'origin', text: 'A straight line through the origin: they are proportional' }, { id: 'line', text: 'A straight line that does not start at the origin' }, { id: 'curve', text: 'A curve' }, { id: 'inverse', text: 'When one doubles, the other halves' }, { id: 'level', text: 'It rises, then stays level' }, { id: 'none', text: 'No clear pattern' },
];
export const emptyPlan = (): Plan => ({ question: '', hypothesis: '', independent: '', dependent: '', controlled: [], equipment: [], method: '' });
export const investigateSlot = (id: string) => `investigate:${id}`;

const DISTRACT = ['Thermometer', 'Balance', 'Stopwatch', 'Metre rule', 'Voltmeter', 'Measuring cylinder', 'pH meter', 'Newton meter'];
const order = (s: string) => [...s].reduce((h, c) => (h * 33 + c.charCodeAt(0)) >>> 0, 5381);
/** The variables to sort, in an order that gives nothing away. */
export function variableChoices(d: FullDef): string[] { return [...new Set([d.independent, d.dependent, ...d.controlled])].sort((a, b) => order(a) - order(b)); }
export function equipmentChoices(d: FullDef): string[] { return [...new Set([...d.instruments, ...DISTRACT.filter((x) => !d.instruments.some((i) => i.toLowerCase().includes(x.toLowerCase()))).slice(0, 4)])].sort((a, b) => order(a) - order(b)); }

export interface PlanNote { ok: boolean; text: string }
/** What is still empty: the bench opens once this is empty. */
export function planGaps(p: Plan): string[] {
  const out: string[] = []; const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  if (words(p.question) < 4) out.push('your question'); if (words(p.hypothesis) < 4) out.push('your hypothesis'); if (!p.independent) out.push('what you will change'); if (!p.dependent) out.push('what you will measure'); if (!p.controlled.length) out.push('what you will keep the same'); if (!p.equipment.length) out.push('your instruments'); if (words(p.method) < 8) out.push('your method (a few sentences)');
  return out;
}
export function reviewPlan(d: FullDef, p: Plan): PlanNote[] {
  const out: PlanNote[] = [];
  out.push(p.independent === d.independent ? { ok: true, text: 'You chose a variable to change that this bench can test.' } : { ok: false, text: p.independent === d.dependent ? 'You plan to change what the experiment gives you as a result. Which one can you set yourself?' : 'What you plan to change is normally kept the same here. Which one is the question about?' });
  out.push(p.dependent === d.dependent ? { ok: true, text: 'You chose what to measure well.' } : { ok: false, text: 'Think again about what you measure: it is what responds when you make your change.' });
  const missed = d.controlled.filter((c) => !p.controlled.includes(c)), wrong = p.controlled.filter((c) => c === d.independent || c === d.dependent || c === p.independent);
  if (wrong.length) out.push({ ok: false, text: 'You cannot keep the same the thing you change or the thing you measure.' }); else if (missed.length) out.push({ ok: false, text: `For a fair test, something else must also stay the same (${missed.length} more). Look at the list again.` }); else out.push({ ok: true, text: 'A fair test: everything else stays the same.' });
  const need = d.instruments.filter((i) => !p.equipment.includes(i)), extra = p.equipment.filter((i) => !d.instruments.includes(i));
  if (need.length) out.push({ ok: false, text: `Without ${need.length === 1 ? 'one more instrument' : `${need.length} more instruments`} you cannot take every reading.` }); else out.push({ ok: true, text: extra.length ? `Every instrument you need is there. You may not need ${extra.length === 1 ? `the ${extra[0].toLowerCase()}` : 'all of them'}.` : 'You chose exactly the instruments you need.' });
  if (!/\b(repeat|again|mean|average|twice|three times)\b/i.test(p.method)) out.push({ ok: false, text: 'How will you know that a reading can be trusted? Say something about repeating.' });
  return out;
}
/** What the learner's own points look like, as far as this can be told from them. Never invents a pattern: too few points give null. */
export function patternOf(points: { x: number; y: number }[]): Relationship | null {
  const p = [...points].sort((a, b) => a.x - b.x); if (new Set(p.map((q) => q.x)).size < 4) return null;
  const n = p.length, mx = p.reduce((a, q) => a + q.x, 0) / n, my = p.reduce((a, q) => a + q.y, 0) / n, sxx = p.reduce((a, q) => a + (q.x - mx) ** 2, 0), sxy = p.reduce((a, q) => a + (q.x - mx) * (q.y - my), 0), syy = p.reduce((a, q) => a + (q.y - my) ** 2, 0); if (syy < 1e-12 || sxx < 1e-12) return 'none';
  const r2 = (sxy * sxy) / (sxx * syy), slope = sxy / sxx, c = my - slope * mx, top = Math.max(...p.map((q) => Math.abs(q.y)));
  if (r2 > 0.985) return Math.abs(c) < 0.05 * top ? 'origin' : 'line';
  if (p.every((q) => q.x > 0 && q.y > 0)) { const k = p.map((q) => q.x * q.y), mk = k.reduce((a, b) => a + b, 0) / n; if (Math.max(...k.map((v) => Math.abs(v - mk))) < 0.08 * mk) return 'inverse'; }
  const half = p.slice(Math.floor(n * 0.6)), spread = Math.max(...half.map((q) => q.y)) - Math.min(...half.map((q) => q.y)), whole = Math.max(...p.map((q) => q.y)) - Math.min(...p.map((q) => q.y)); if (half.length >= 2 && spread < 0.06 * whole && half[0].y > p[0].y) return 'level';
  return r2 > 0.25 || whole > 0 ? 'curve' : 'none';
}
