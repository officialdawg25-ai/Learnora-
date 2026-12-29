import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { batches, flushQueue, isNetworkFailure, pendingEvents, queueEvent, readDraft, saveDraft, submissionQueued } from './offline';

(globalThis as any).window ??= new EventTarget();
Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
(globalThis as any).CustomEvent ??= class extends Event { constructor(t: string) { super(t); } };

const realPut = IDBObjectStore.prototype.put;
afterEach(() => { IDBObjectStore.prototype.put = realPut; });

describe('offline queue (learner progress must not be silently lost)', () => {
  it('stores and lists a queued event', async () => {
    await queueEvent('u1', 'lesson_progress', { lesson_id: 'l1', progress_percent: 100 });
    expect((await pendingEvents('u1')).map((e) => e.payload.lesson_id)).toContain('l1');
  });
  it('rejects (instead of hanging) when the transaction is aborted, e.g. storage full', async () => {
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: any[]) {
      const req = (realPut as any).apply(this, args) as IDBRequest;
      req.addEventListener('success', () => this.transaction.abort());
      return req;
    } as any;
    const outcome = await Promise.race([
      queueEvent('u1', 'lesson_progress', { lesson_id: 'l2' }).then(() => 'resolved', () => 'rejected'),
      new Promise((r) => setTimeout(() => r('hung'), 1000)),
    ]);
    expect(outcome).toBe('rejected');
  });
});

describe('isNetworkFailure', () => {
  it('recognises failures that never reached the server', () => {
    expect(isNetworkFailure({ message: 'TypeError: Failed to fetch' })).toBe(true);
    expect(isNetworkFailure({ message: 'TypeError: Load failed' })).toBe(true);
    expect(isNetworkFailure({ message: 'anything' }, 0)).toBe(true);
  });
  it('does not treat a server refusal as a network failure', () => {
    expect(isNetworkFailure({ message: 'permission denied for function' }, 403)).toBe(false);
    expect(isNetworkFailure(null)).toBe(false);
  });
});

describe('flushQueue', () => {
  it("keeps an event the server asks to retry, and removes an applied one", async () => {
    await queueEvent('u9', 'lesson_progress', { lesson_id: 'keep' });
    await queueEvent('u9', 'lesson_progress', { lesson_id: 'done' });
    const [a, b] = await pendingEvents('u9');
    const keepId = a.payload.lesson_id === 'keep' ? a.id : b.id;
    const doneId = keepId === a.id ? b.id : a.id;
    const supabase = { rpc: async () => ({ data: { results: [{ id: keepId, status: 'retry' }, { id: doneId, status: 'applied' }] }, error: null }) } as any;
    const out = await flushQueue(supabase, 'u9');
    expect(out).toEqual({ sent: 1, rejected: 0 });
    const left = await pendingEvents('u9');
    expect(left.map((e) => e.id)).toEqual([keepId]);
    expect(left[0].attempts).toBe(1);
  });
});

describe('finished assessments (never lost, never counted twice)', () => {
  const finish = async (user: string) => {
    await saveDraft({ user, assessment_id: 'a1', submission_id: 's1', answers: { q: 'x' } });
    return queueEvent(user, 'assessment_submission', { assessment_id: 'a1', submission_id: 's1', answers: { q: 'x' } });
  };
  const server = (result: object) => ({ rpc: async (_: string, a: any) => ({ data: { results: a.p_events.map((e: any) => ({ id: e.id, ...result })) }, error: null }) }) as any;

  it('keeps answers and the submission id on the device while the connection is down', async () => {
    await finish('d1');
    const down = { rpc: async () => ({ data: null, error: { message: 'Failed to fetch' } }) } as any;
    await flushQueue(down, 'd1');
    expect(await submissionQueued('d1', 'a1')).toBe(true);
    expect(await readDraft('d1', 'a1')).toMatchObject({ submission_id: 's1', answers: { q: 'x' } });
  });
  it('clears the answers once the server has them, including when it already had them', async () => {
    for (const result of [{ status: 'applied' }, { status: 'duplicate', original_status: 'applied' }]) {
      await finish('d2');
      expect(await flushQueue(server(result), 'd2')).toEqual({ sent: 1, rejected: 0 });
      expect(await submissionQueued('d2', 'a1')).toBe(false);
      expect(await readDraft('d2', 'a1')).toBeUndefined();
    }
  });
  it('keeps the answers and says why when the server refuses them', async () => {
    for (const result of [{ status: 'rejected', result: { error: 'Limit reached' } }, { status: 'duplicate', original_status: 'rejected', result: { error: 'Limit reached' } }]) {
      await finish('d3');
      expect((await flushQueue(server(result), 'd3')).rejected).toBe(1);
      expect(await submissionQueued('d3', 'a1')).toBe(false);
      expect(await readDraft('d3', 'a1')).toMatchObject({ answers: { q: 'x' }, error: 'Limit reached' });
    }
  });
  it('does not clear newer work when an older submission is answered', async () => {
    await finish('d4');
    await saveDraft({ user: 'd4', assessment_id: 'a1', submission_id: 's2', answers: { q: 'new' } });
    await flushQueue(server({ status: 'applied' }), 'd4');
    expect((await readDraft('d4', 'a1'))?.answers).toEqual({ q: 'new' });
  });
  it('splits a backlog of long answers so each request stays under the server limit', () => {
    const event = (n: number) => ({ id: String(n), user: 'u', type: 'assessment_submission' as const, occurred_at: '', attempts: 0, payload: { answers: 'x'.repeat(45_000) } });
    const split = batches(Array.from({ length: 10 }, (_, n) => event(n)));
    expect(split.flat()).toHaveLength(10);
    for (const b of split) expect(JSON.stringify(b).length).toBeLessThan(256 * 1024);
  });
});
