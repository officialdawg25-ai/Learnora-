// PhysicsLab attempts are stored on this device in IndexedDB, as seed + action list (the state is rebuilt
// by replaying the engine). They are practice attempts: not sent to a server or to a teacher.

import type { PAction } from '../engine/pendulum';

export interface PAttempt<A = PAction> {
  experimentId: 'PL-01' | 'PL-02' | 'PL-03' | 'PL-04'; seed: number; actions: A[]; engineVersion: string;
  /** The learner's answer from the graph: g for PL-01, k for PL-02, R for PL-03, f for PL-04 (field kept as g for stored PL-01 attempts). */
  g: number | null; conclusion: string; hints: Record<string, number>;
  startedAt: string; savedAt: string; submittedAt?: string;
}

const DB = 'learnora-physicslab'; const STORE = 'attempts';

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
    t.oncomplete = () => { db.close(); resolve(r.result); }; // resolved only once committed
    t.onerror = () => { db.close(); reject(t.error ?? r.error); };
    t.onabort = () => { db.close(); reject(t.error ?? new Error('Saving on this device was interrupted.')); };
  });
}

const key = (userId: string, id: string) => `${userId}:${id}`;

export async function loadPAttempt<A = PAction>(userId: string, id: string): Promise<PAttempt<A> | null> {
  try { return (await tx<PAttempt<A> | undefined>('readonly', (s) => s.get(key(userId, id)) as IDBRequest<PAttempt<A> | undefined>)) ?? null; } catch { return null; }
}
export async function savePAttempt<A>(userId: string, a: PAttempt<A>): Promise<boolean> {
  try { await tx('readwrite', (s) => s.put(a, key(userId, a.experimentId))); return true; } catch { return false; }
}
export function newPSeed(): number { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; }
