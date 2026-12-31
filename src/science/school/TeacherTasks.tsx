// "From your teacher" on the Science Labs home. Shown only when something is set. Work finished with no connection is sent from here.
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { LINEAR } from '../../physicslab/learning/registry';
import { listPAttempts, type PAttempt } from '../../physicslab/learning/store';
import { MODE_NAMES, loadTasks, savedTasks, sendWaiting, standing, taskSlot, type Task, type Where } from './tasks';
import './school.css';

const SAY: Record<Where, string> = { soon: 'Not open yet', open: 'To do', working: 'In progress', waiting: 'Finished, waiting for a connection', done: 'Handed in', closed: 'Closed' }, ORDER: Where[] = ['waiting', 'working', 'open', 'soon', 'done', 'closed'];
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export default function TeacherTasks({ userId, onOpen }: { userId: string; onOpen: (id: string) => void }) {
  const [tasks, setTasks] = useState<Task[]>(() => savedTasks(userId)), [mine, setMine] = useState<Record<string, PAttempt<unknown>>>({}), [fresh, setFresh] = useState(true), [sent, setSent] = useState(0);
  useEffect(() => { let on = true; const go = async () => { const n = await sendWaiting(userId), [r, all] = await Promise.all([loadTasks(userId), listPAttempts(userId)]); if (!on) return; setSent((s) => s + n); setTasks(r.tasks); setFresh(r.fresh); setMine(Object.fromEntries(all.filter((a) => a.slot).map((a) => [a.slot!, a]))); }; void go(); const online = () => void go(); window.addEventListener('online', online); return () => { on = false; window.removeEventListener('online', online); }; }, [userId]);
  if (!tasks.length) return null; const list = tasks.map((t) => ({ t, at: standing(t, mine[taskSlot(t.id)] ?? null) })).sort((a, b) => ORDER.indexOf(a.at) - ORDER.indexOf(b.at) || a.t.closes_at.localeCompare(b.t.closes_at));
  return <section className="sc-tasks" aria-labelledby="sc-tasks-h"><h2 className="cl-subhead" id="sc-tasks-h">From your teacher</h2>{sent > 0 && <p role="status" className="tiny">{sent === 1 ? 'One finished practical was' : `${sent} finished practicals were`} handed in just now.</p>}{!fresh && <p className="tiny">No connection: this is the list from your last visit.</p>}
    <ul className="sci-list">{list.map(({ t, at }) => <li key={t.id}><div><span className="cl-card-tag">{t.class_name} · {MODE_NAMES[t.mode]}</span><strong>{LINEAR[t.experiment_id]?.title ?? t.experiment_id}</strong><span className="tiny">{SAY[at]}{at === 'done' ? (t.teacher_awarded !== null ? ` · marked ${t.teacher_awarded} of ${t.teacher_max}` : t.feedback ? ' · your teacher has written to you' : '') : at === 'soon' ? ` · opens ${day(t.opens_at)}` : ` · ${at === 'closed' ? 'closed' : 'hand in by'} ${day(t.closes_at)}`}</span></div><button className="button small" onClick={() => onOpen(t.id)} aria-label={`Open ${LINEAR[t.experiment_id]?.title ?? t.experiment_id}`}>Open<ChevronRight size={14} /></button></li>)}</ul></section>;
}
