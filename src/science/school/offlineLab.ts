// Saves every file the laboratories need on this device, so all practicals open with no connection. The files go
// through the service worker, which keeps Learnora's own files; nothing personal is stored this way.
const FLAG = 'learnora-science-offline';
export interface Kept { have: number; total: number; bytes: number }
async function manifest(): Promise<{ files: string[]; bytes: number } | null> { try { const r = await fetch('/science-manifest.json'); if (!r.ok) return null; const j = await r.json() as { files: string[]; bytes: number }; try { localStorage.setItem(`${FLAG}-list`, JSON.stringify(j)); } catch { /* the list is only a convenience */ } return j; } catch { try { return JSON.parse(localStorage.getItem(`${FLAG}-list`) ?? 'null') as { files: string[]; bytes: number } | null; } catch { return null; } } }
async function missing(files: string[]): Promise<string[]> { const out: string[] = []; for (const f of files) if (!(await caches.match(f, { ignoreVary: true }))) out.push(f); return out; }
export const canKeep = () => typeof caches !== 'undefined' && !!navigator.serviceWorker?.controller;
export async function keptNow(): Promise<Kept | null> { if (typeof caches === 'undefined') return null; const m = await manifest(); if (!m) return null; return { have: m.files.length - (await missing(m.files)).length, total: m.files.length, bytes: m.bytes }; }
/** Fetches what is missing, three at a time. Returns what is on the device afterwards. */
export async function keepLab(progress?: (k: Kept) => void): Promise<Kept | null> {
  const m = await manifest(); if (!m || !canKeep()) return null; const todo = await missing(m.files); let have = m.files.length - todo.length; const tell = () => progress?.({ have, total: m.files.length, bytes: m.bytes }); tell();
  const worker = async () => { for (let f = todo.shift(); f; f = todo.shift()) { try { const r = await fetch(f); if (r.ok) { await r.arrayBuffer(); have++; tell(); } } catch { /* counted as missing below */ } } };
  await Promise.all([worker(), worker(), worker()]); await new Promise((r) => setTimeout(r, 300)); const now = await keptNow(); try { if (now && now.have === now.total) localStorage.setItem(FLAG, '1'); } catch { /* not remembered: it can be saved again */ } return now;
}
/** After an update, quietly fetches the new files if this device was set to keep the laboratory. */
export function keepUpToDate() { try { if (localStorage.getItem(FLAG) === '1' && navigator.onLine && canKeep()) void keepLab(); } catch { /* storage unavailable */ } }
