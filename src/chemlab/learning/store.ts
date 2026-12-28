// Offline attempt storage in IndexedDB. An attempt is stored as its seed and
// action list; the state is rebuilt by replaying the engine, so the saved data
// is small and cannot drift from what the engine would compute.

import type { LabAction } from '../engine/types';

export interface SavedAttempt {
  experimentId: string; seed: number; actions: LabAction[]; packVersion: string; engineVersion: string;
  calcs: Record<string, number | null>; conclusion: string; startedAt: string; savedAt: string;
  submittedAt?: string; syncedAt?: string; remoteId?: string; serverStatus?: string;
  clientAttemptId: string; assignmentId?: string; hints?: Record<string, number>;
  /** Storage key override (assigned practicals are stored per assignment). */
  storageKey?: string;
  hintPolicy?: 'full' | 'limited' | 'none';
}

const DB = 'learnora-chemlab'; const STORE = 'attempts';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('IndexedDB unavailable')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    let t: IDBTransaction, r: IDBRequest<T>;
    try { t = db.transaction(STORE, mode); r = fn(t.objectStore(STORE)); } catch (e) { db.close(); reject(e); return; }
    // Success only once the transaction has committed: a request can succeed and its
    // transaction still abort (e.g. storage full), which used to be reported as saved.
    t.oncomplete = () => { db.close(); resolve(r.result); };
    t.onerror = () => { db.close(); reject(t.error ?? r.error); };
    t.onabort = () => { db.close(); reject(t.error ?? new Error('Saving on this device was interrupted.')); };
  });
}

const key = (userId: string, experimentId: string) => `${userId}:${experimentId}`;

export async function loadAttempt(userId: string, experimentId: string): Promise<SavedAttempt | null> {
  try { return (await tx<SavedAttempt | undefined>('readonly', (s) => s.get(key(userId, experimentId)) as IDBRequest<SavedAttempt | undefined>)) ?? null; } catch { return null; }
}

/** Every attempt this user has saved on this device (read only), for the Science Labs home. */
export async function listAttempts(userId: string): Promise<SavedAttempt[]> {
  try { return await tx<SavedAttempt[]>('readonly', (s) => s.getAll(IDBKeyRange.bound(`${userId}:`, `${userId}:\uffff`)) as IDBRequest<SavedAttempt[]>); } catch { return []; }
}

export async function saveAttempt(userId: string, a: SavedAttempt): Promise<boolean> {
  try { await tx('readwrite', (s) => s.put(a, key(userId, a.storageKey ?? a.experimentId))); return true; } catch { return false; }
}

export async function clearAttempt(userId: string, experimentId: string): Promise<void> {
  try { await tx('readwrite', (s) => s.delete(key(userId, experimentId))); } catch { /* nothing stored */ }
}

export function newSeed(): number {
  const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0];
}
