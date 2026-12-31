// "Present a project": the learner brings finished practicals together to answer a real question from their own
// community, then presents it on slides or saves it. Kept on this device only.
import type { LabEntry } from './labRecords';
import type { NotebookDoc } from './notebookDoc';

export interface Project { id: string; topic: string; title: string; problem: string; audience: string; did: string; found: string; advise: string; limits: string; /** Keys of the attempts used as evidence. */ evidence: string[]; savedAt: string }
export const TOPICS: { id: string; title: string; question: string; practicals: string[]; think: string[] }[] = [
  { id: 'water', title: 'Clean water', question: 'Is the water in our river or tap safe to use, and how can it be made better?', practicals: ['EN-01', 'CL-05', 'CH-08'], think: ['Who uses this water, and for what?', 'What can a clear glass of water still have in it?', 'Who should be told, and what should they do first?'] },
  { id: 'solar', title: 'Power from the sun', question: 'How should our school or home set up a solar panel to get the most from it?', practicals: ['EN-02', 'PL-03', 'PL-19'], think: ['Which way should the panel face, and why?', 'What would you run from it?', 'What happens on a cloudy day?'] },
  { id: 'soil', title: 'Soil and food', question: 'Which soil should our garden use, and how much water does it need?', practicals: ['EN-03', 'JR-05', 'JR-06'], think: ['What do roots need besides water?', 'How could water be saved?', 'What could be mixed into your own soil?'] },
  { id: 'bridge', title: 'Safe bridges', question: 'How can a footbridge be made stiff enough without wasting material?', practicals: ['EN-04', 'PL-02'], think: ['What load must it carry?', 'What costs more: more material, or a shorter span?', 'How large should the safety margin be?'] },
  { id: 'motor', title: 'Machines that move', question: 'How can a motor lift a load while wasting the least energy?', practicals: ['EN-05', 'JR-11', 'PL-09'], think: ['Where does the wasted energy go?', 'What would you change first?', 'Where are motors used near you?'] },
];
export const entryKey = (e: Pick<LabEntry, 'lab' | 'experimentId' | 'startedAt'>) => `${e.lab}|${e.experimentId}|${e.startedAt}`;
export const newProject = (topic: string): Project => ({ id: `${topic}-${Date.now().toString(36)}`, topic, title: TOPICS.find((t) => t.id === topic)?.title ?? 'My project', problem: '', audience: '', did: '', found: '', advise: '', limits: '', evidence: [], savedAt: '' });
const key = (userId: string) => `learnora-science-projects:${userId}`;
export function loadProjects(userId: string): Project[] { try { const v = JSON.parse(localStorage.getItem(key(userId)) ?? '[]') as unknown; return Array.isArray(v) ? (v as Project[]).filter((p) => p && typeof p.id === 'string' && Array.isArray(p.evidence)) : []; } catch { return []; } }
export function saveProjects(userId: string, list: Project[]): boolean { try { localStorage.setItem(key(userId), JSON.stringify(list)); return true; } catch { return false; } }
/** The project as slides: only what the learner wrote, and the graphs and tables of the practicals they chose. */
export function slidesOf(p: Project, docs: NotebookDoc[]): NotebookDoc['sections'] {
  const blank = 'Not written yet.', t = (s: string) => [s.trim() || blank];
  return [{ h: 'The problem', text: t(p.problem) }, { h: 'Who it matters to', text: t(p.audience) }, { h: 'What I did', text: t(p.did) }, ...docs.flatMap((d) => { const g = d.sections.find((s) => s.graph?.series.some((q) => q.points.length)), m = d.sections.find((s) => s.h === 'Measurements'); return [{ h: `Evidence: ${d.title}`, ...(g ? { graph: g.graph } : m ? { table: m.table } : { text: ['No readings were recorded.'] }) }]; }), { h: 'What I found', text: t(p.found) }, { h: 'What I advise', text: t(p.advise) }, { h: 'What I am not sure of', text: t(p.limits) }];
}
export const projectDoc = (p: Project, docs: NotebookDoc[]): NotebookDoc => ({ id: 'PROJECT', title: p.title.trim() || 'My project', meta: ['Science project', p.savedAt ? new Date(p.savedAt).toLocaleDateString(undefined, { dateStyle: 'medium' }) : ''].filter(Boolean), sections: slidesOf(p, docs), note: 'Made with Learnora. The readings come from simulated experiments. Before you act on them, measure the real thing with someone qualified.' });
