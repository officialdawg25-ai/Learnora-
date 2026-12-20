// Server verification of attempts through the chemlab-attempt Edge Function.
// Works offline-first: the attempt is always saved on the device; verification
// happens when the learner is online and the content release is available.

import { supabase } from '../../lib/supabase';
import { PACK } from '../content/pack';
import { replay, stateHash } from '../engine/lab';
import { saveAttempt, type SavedAttempt } from './store';

export type SyncOutcome =
  | { kind: 'verified' | 'unverified'; message: string; attempt: SavedAttempt }
  | { kind: 'local'; message: string; attempt: SavedAttempt };

async function call(body: Record<string, unknown>): Promise<{ ok: boolean; data: Record<string, unknown> | null; message: string }> {
  if (!supabase) return { ok: false, data: null, message: 'Saved on this device.' };
  const { data, error } = await supabase.functions.invoke('chemlab-attempt', { body });
  if (error) {
    let message = 'Saved on this device. Verification will be retried when you are online.';
    const ctx = (error as { context?: Response }).context;
    try { const j = ctx ? await ctx.clone().json() : null; if (j?.error) message = String(j.error); } catch { /* not JSON */ }
    return { ok: false, data: null, message };
  }
  return { ok: true, data: data as Record<string, unknown>, message: '' };
}

/** Ask the server for an attempt (needed first for assigned practicals: the server issues the seed). */
export async function startRemote(experimentId: string, clientAttemptId: string, clientSeed: number, assignmentId?: string) {
  return call({ action: 'start', experiment_id: experimentId, client_attempt_id: clientAttemptId, client_seed: clientSeed, assignment_id: assignmentId ?? null });
}

export async function submitForVerification(userId: string, a: SavedAttempt): Promise<SyncOutcome> {
  let attempt = a;
  if (!attempt.remoteId) {
    const r = await startRemote(a.experimentId, a.clientAttemptId, a.seed, a.assignmentId);
    if (!r.ok || !r.data) return { kind: 'local', message: r.message, attempt };
    if (Number(r.data.seed) !== a.seed) return { kind: 'local', message: 'The server issued a different seed for this attempt, so it cannot be verified. Start the practical again while online.', attempt };
    attempt = { ...attempt, remoteId: String(r.data.attempt_id) };
    await saveAttempt(userId, attempt);
  }
  const state = replay(PACK, a.experimentId, a.seed, a.actions).state;
  const hints = Object.entries(a.hints ?? {}).map(([code, level]) => ({ code: `hint:${code}`, level }));
  const r = await call({ action: 'submit', attempt_id: attempt.remoteId, actions: a.actions, state_hash: stateHash(state), calcs: a.calcs, conclusion: a.conclusion, hints });
  if (!r.ok || !r.data) return { kind: 'local', message: r.message, attempt };
  const status = String(r.data.status);
  attempt = { ...attempt, syncedAt: new Date().toISOString(), serverStatus: status };
  await saveAttempt(userId, attempt);
  return status === 'verified'
    ? { kind: 'verified', message: 'Verified: the server replayed your experiment and confirmed your results.', attempt }
    : { kind: 'unverified', message: String(r.data.reason ?? 'The server could not verify this attempt.'), attempt };
}
