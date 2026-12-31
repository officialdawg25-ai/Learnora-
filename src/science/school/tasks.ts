// Practicals a teacher has set, from the learner's side. The list is kept on this device so it can be read with no
// connection; work is always saved here first and sent when it can be. Sending the same work twice stores it once.
import { uuid } from '../../lib/offline';
import { supabase } from '../../lib/supabase';
import { replayWith } from '../../physicslab/learning/experiment';
import { emptyPlan } from '../../physicslab/learning/investigate';
import { LINEAR } from '../../physicslab/learning/registry';
import { listPAttempts, loadPAttempt, newPSeed, savePAttempt, type PAttempt, type Sent } from '../../physicslab/learning/store';
import { benchHash } from '../../physicslab/learning/verify';

/** True when the server does not have the tables or functions for schools yet, which is not a connection problem. */
export const notSwitchedOn = (e: { code?: string } | null | undefined) => ['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code ?? '');
export const NOT_ON = 'Setting work for a class is not switched on yet on the Learnora server.';

export type TaskMode = 'guided' | 'investigate' | 'assess';
export interface Task {
  id: string; class_name: string; experiment_id: PAttempt['experimentId']; mode: TaskMode; opens_at: string; closes_at: string; instructions: string;
  status: 'in_progress' | 'verified' | 'unverified' | null; attempt_id: string | null; submitted_at: string | null; auto_awarded: number | null; auto_max: number | null;
  feedback: string | null; teacher_awarded: number | null; teacher_max: number | null;
}
export const MODE_NAMES: Record<TaskMode, string> = { guided: 'Guided practical', investigate: 'Independent investigation', assess: 'Practical assessment' };
export const taskSlot = (id: string) => `task:${id}`;
const listKey = (u: string) => `learnora-science-tasks:${u}`;

export function savedTasks(userId: string): Task[] { try { const v = JSON.parse(localStorage.getItem(listKey(userId)) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
/** The latest list, or the one kept on this device when there is no connection. */
export async function loadTasks(userId: string): Promise<{ tasks: Task[]; fresh: boolean }> {
  if (!supabase) return { tasks: savedTasks(userId), fresh: false };
  try { const { data, error } = await supabase.rpc('science_my_assignments'); if (error || !Array.isArray(data)) return { tasks: savedTasks(userId), fresh: false };
    try { localStorage.setItem(listKey(userId), JSON.stringify(data)); } catch { /* storage full: the list still shows now */ } return { tasks: data as Task[], fresh: true };
  } catch { return { tasks: savedTasks(userId), fresh: false }; }
}
export type Where = 'soon' | 'open' | 'working' | 'waiting' | 'done' | 'closed';
/** Where a task stands, from the list and from what is saved on this device. */
export function standing(t: Task, mine: PAttempt<unknown> | null, now = Date.now()): Where {
  if (mine?.submittedAt && !mine.sent) return 'waiting'; if (mine?.sent || (t.status && t.status !== 'in_progress')) return 'done';
  if (now < Date.parse(t.opens_at)) return 'soon'; if (now > Date.parse(t.closes_at)) return mine ? 'working' : 'closed'; return mine || t.status ? 'working' : 'open';
}

interface Reply { attempt_id: string; client_attempt_id?: string; seed?: number; status: string; reason?: string | null; rubric?: Sent['rubric']; auto_awarded?: number | null; auto_max?: number | null; answer_ok?: boolean | null; submitted_at?: string }
async function call(body: Record<string, unknown>): Promise<Reply | { error: string; code?: string; offline?: boolean }> {
  if (!supabase) return { error: 'This needs a connection to Learnora.', offline: true };
  const { data, error } = await supabase.functions.invoke('science-attempt', { body });
  if (!error) return data as Reply;
  const res = (error as { context?: Response }).context; try { const j = res && typeof res.clone === 'function' ? await res.clone().json() : null; if (j?.error) return { error: String(j.error), code: j.code }; } catch { /* not JSON */ }
  return { error: 'Learnora could not be reached.', offline: true };
}

/** Opens the task: the attempt in progress on this device, or a new one. An assessment's values come from the server, so it must be online to begin. */
export async function openTask(userId: string, t: Task): Promise<PAttempt<unknown> | string> {
  const saved = await loadPAttempt<unknown>(userId, taskSlot(t.id)); if (saved && (!saved.submittedAt || t.mode === 'assess')) return saved;
  const exp = LINEAR[t.experiment_id]; if (!exp) return 'This version of Learnora does not have this practical yet. Close the app and open it again to update.';
  const clientId = uuid(), first = newPSeed(), now = new Date().toISOString();
  const make = (id: string, seed: number): PAttempt<unknown> => ({ experimentId: t.experiment_id, seed, actions: [...(exp.opening ?? [])], engineVersion: exp.engineVersion, g: null, conclusion: '', hints: {}, startedAt: now, savedAt: now, assignmentId: t.id, clientId: id, slot: taskSlot(t.id), ...(t.mode === 'guided' ? {} : { mode: t.mode }), ...(t.mode === 'investigate' ? { plan: emptyPlan() } : {}) });
  const r = await call({ action: 'start', client_attempt_id: clientId, assignment_id: t.id, seed: first });
  if ('error' in r) { if (r.offline && t.mode !== 'assess' && Date.now() >= Date.parse(t.opens_at) && Date.now() <= Date.parse(t.closes_at)) { const a = make(clientId, first); await savePAttempt(userId, a); return a; } return r.offline ? 'An assessment needs a connection to begin. After that you can work without one.' : r.error; }
  const a = make(r.client_attempt_id ?? clientId, r.seed ?? first); if (!(await savePAttempt(userId, a))) return 'This device could not save your work (storage may be full).'; return a;
}

/** Hands the work in. Returns what the server found, or a sentence saying why it must wait; either way it is safe on this device. */
export async function handIn(userId: string, a: PAttempt<unknown>): Promise<Sent | string> {
  const exp = LINEAR[a.experimentId], state = exp && replayWith(exp, a.seed, a.actions);
  const r = await call({ action: 'submit', client_attempt_id: a.clientId, assignment_id: a.assignmentId, seed: a.seed, actions: a.actions, answer: a.g, conclusion: a.conclusion, plan: a.plan ?? null, hints: Object.values(a.hints ?? {}).reduce((n, v) => n + v, 0), state_hash: state ? benchHash(state) : null });
  if ('error' in r) return r.offline ? 'No connection. Your work is saved on this device and will be handed in when you are online and open Science Labs.' : `Not handed in: ${r.error}`;
  const sent: Sent = { status: r.status === 'verified' ? 'verified' : 'unverified', reason: r.reason ?? null, rubric: r.rubric ?? null, awarded: r.auto_awarded ?? null, max: r.auto_max ?? null, answerOk: r.answer_ok ?? null, at: r.submitted_at ?? new Date().toISOString() };
  await savePAttempt(userId, { ...a, sent }); return sent;
}
/** Sends everything that was finished with no connection. Returns how many were handed in. */
export async function sendWaiting(userId: string): Promise<number> { let n = 0; for (const a of await listPAttempts(userId)) if (a.assignmentId && a.clientId && a.submittedAt && !a.sent && typeof (await handIn(userId, a)) !== 'string') n++; return n; }

/** Tells the teacher how far the learner is, at most every 15 seconds; a raised hand goes at once. Lost messages do not matter: the next one carries everything. */
export class CheckIn {
  private last = 0; private timer: ReturnType<typeof setTimeout> | null = null; private p = { steps: 0, readings: 0, hints: 0 }; private help = false; private id: string | null = null;
  constructor(private clientId: string) {}
  progress(p: { steps: number; readings: number; hints: number }) { this.p = p; if (this.timer) return; this.timer = setTimeout(() => { this.timer = null; void this.send(); }, Math.max(1500, 15000 - (Date.now() - this.last))); }
  ask(on: boolean) { this.help = on; void this.send(); }
  stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  private async send() { if (!supabase) return; this.last = Date.now(); try {
    if (!this.id) { const { data } = await supabase.from('science_attempts').select('id').eq('client_attempt_id', this.clientId).maybeSingle(); this.id = (data as { id?: string } | null)?.id ?? null; } if (!this.id) return;
    await supabase.rpc('science_checkin', { p_attempt: this.id, p_steps: this.p.steps, p_readings: this.p.readings, p_hints: this.p.hints, p_help: this.help });
  } catch { /* no connection: try again with the next step */ } }
}
