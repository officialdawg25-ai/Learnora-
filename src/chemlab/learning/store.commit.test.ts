import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { loadAttempt, saveAttempt } from './store';

const realPut = IDBObjectStore.prototype.put;
afterEach(() => { IDBObjectStore.prototype.put = realPut; });
const attempt = { experimentId: 'exp-1', savedAt: '2026-12-21T00:00:00Z' } as any;

describe('ChemLab device save reports the truth', () => {
  it('reports saved, and the attempt can be read back', async () => {
    expect(await saveAttempt('u1', attempt)).toBe(true);
    expect((await loadAttempt('u1', 'exp-1'))?.savedAt).toBe(attempt.savedAt);
  });
  it('reports NOT saved when the write succeeds but the transaction aborts (storage full)', async () => {
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: any[]) {
      const req = (realPut as any).apply(this, args) as IDBRequest;
      req.addEventListener('success', () => this.transaction.abort());
      return req;
    } as any;
    expect(await saveAttempt('u2', { ...attempt, experimentId: 'exp-2' })).toBe(false);
    IDBObjectStore.prototype.put = realPut;
    expect(await loadAttempt('u2', 'exp-2')).toBeNull();
  });
});
