// Problems the app ran into, kept on this device only: the last 20, with the time, the screen and the message. Nothing
// is sent unless the person puts it into a report to their school, where they can read and change it first.
export interface Problem { at: string; screen: string; text: string }
const KEY = 'learnora-problems', KEEP = 20;
/** Takes out addresses, links, ids and anything quoted, which could hold something personal. */
export const cleanProblem = (t: string) => t.replace(/https?:\/\/\S+/g, '[link]').replace(/\S+@\S+/g, '[address]').replace(/"[^"]*"|“[^”]*”|'[^']{12,}'/g, '[text]').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}|\b[\w-]{28,}\b|\b\d{7,}\b/gi, '[id]').replace(/\s+/g, ' ').trim().slice(0, 160);
export function problems(): Problem[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function noteProblem(e: unknown) {
  const text = cleanProblem(e instanceof Error ? `${e.name}: ${e.message}` : String(e ?? 'Unknown')); if (!text || /ResizeObserver loop/.test(text)) return;
  const list = problems(), last = list[list.length - 1]; if (last?.text === text && Date.now() - Date.parse(last.at) < 60000) return;
  const screen = (document.querySelector('main h1')?.textContent ?? document.title).slice(0, 60); try { localStorage.setItem(KEY, JSON.stringify([...list, { at: new Date().toISOString(), screen: cleanProblem(screen), text }].slice(-KEEP))); } catch { /* storage full */ }
}
export function clearProblems() { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }
export function startProblemLog() { window.addEventListener('error', (e) => { if (e.error || e.message) noteProblem(e.error ?? e.message); }); window.addEventListener('unhandledrejection', (e) => noteProblem(e.reason)); }
