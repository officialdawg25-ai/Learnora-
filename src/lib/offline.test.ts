import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { flushQueue, isNetworkFailure, pendingEvents, queueEvent } from './offline';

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
