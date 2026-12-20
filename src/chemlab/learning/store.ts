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
    const t = db.transaction(STORE, mode); const r = fn(t.objectStore(STORE));
    r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    t.oncomplete = () => db.close();
  });
}

const key = (userId: string, experimentId: string) => `${userId}:${experimentId}`;

export async function loadAttempt(userId: string, experimentId: string): Promise<SavedAttempt | null> {
  try { return (await tx<SavedAttempt | undefined>('readonly', (s) => s.get(key(userId, experimentId)) as IDBRequest<SavedAttempt | undefined>)) ?? null; } catch { return null; }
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
