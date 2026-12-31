// One practical set by a teacher, from the instructions to the handed-in report.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { ASSESS_RULES } from '../../physicslab/learning/challenge';
import { definitionOf } from '../../physicslab/learning/definitions';
import { emptyPlan } from '../../physicslab/learning/investigate';
import { LINEAR } from '../../physicslab/learning/registry';
import { loadPAttempt, savePAttempt, type PAttempt } from '../../physicslab/learning/store';
import { LinearLab, LinearReport } from '../../physicslab/ui/LinearLab';
import { RealWorldNotice } from '../notices';
import { CheckIn, MODE_NAMES, handIn, loadTasks, openTask, savedTasks, standing, taskSlot, type Task } from './tasks';
import './school.css';

const PlanForm = lazy(() => import('../../physicslab/ui/PlanForm'));
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function TaskRunner({ userId, id, onExit }: { userId: string; id: string; onExit: () => void }) {
  const [task, setTask] = useState<Task | null>(() => savedTasks(userId).find((t) => t.id === id) ?? null), [mine, setMine] = useState<PAttempt<unknown> | null>(null), [attempt, setAttempt] = useState<PAttempt<unknown> | null>(null);
  const [phase, setPhase] = useState<'brief' | 'plan' | 'lab' | 'report'>('brief'), [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [help, setHelp] = useState(false), [ready, setReady] = useState(false);
  useEffect(() => { let on = true; void Promise.all([loadTasks(userId), loadPAttempt<unknown>(userId, taskSlot(id))]).then(([r, a]) => { if (!on) return; const t = r.tasks.find((x) => x.id === id); if (t) setTask(t); setMine(a); setReady(true); }); return () => { on = false; }; }, [userId, id, phase]);
  const link = useMemo(() => (attempt?.clientId ? new CheckIn(attempt.clientId) : null), [attempt?.clientId]); useEffect(() => () => link?.stop(), [link]);
  const exp = task ? LINEAR[task.experiment_id] : undefined, back = <button className="text-button" onClick={onExit}><ArrowLeft size={14} /> Science Labs</button>;
  if (!task || !exp) return <section className="cl-page pl-page">{back}<p role="status">{ready ? 'This practical is no longer set, or this device has not been online since it was.' : 'Opening the practical…'}</p></section>;
  const def = definitionOf(exp), at = standing(task, mine), write = async (a: PAttempt<unknown>, next: 'lab' | 'report') => { await savePAttempt(userId, a); setAttempt(a); setPhase(next); };
  const begin = async () => { setBusy(true); setSaid(''); const a = await openTask(userId, task); setBusy(false); if (typeof a === 'string') { setSaid(a); return; } setAttempt(a); setPhase(a.submittedAt ? 'report' : task.mode === 'investigate' && a.actions.length <= (exp.opening ?? []).length ? 'plan' : 'lab'); };
  if (phase === 'plan' && attempt && def) return <Suspense fallback={<p role="status">Opening the planning page…</p>}><PlanForm title={exp.title} aim={exp.aim} def={def} start={attempt.plan ?? emptyPlan()} onBack={() => setPhase('brief')} onReady={(plan) => void write({ ...attempt, plan, savedAt: new Date().toISOString() }, 'lab')} /></Suspense>;
  if (phase === 'lab' && attempt) return <LinearLab exp={exp} userId={userId} attempt={attempt} school={link ? { help, ask: (on) => { setHelp(on); link.ask(on); }, progress: (p) => link.progress(p) } : undefined} onExit={() => setPhase('brief')} onReport={(a) => { setAttempt(a); setPhase('report'); }} />;
  if (phase === 'report' && attempt) return <LinearReport exp={exp} userId={userId} attempt={attempt} handIn={async (a) => { link?.stop(); return handIn(userId, a); }} onBack={() => setPhase('lab')} onDone={onExit} />;
  return <section className="cl-page pl-page">{back}
    <p className="eyebrow"><span className="eyebrow-line" />SET BY YOUR TEACHER · {task.class_name.toUpperCase()}</p><h1 className="cl-title">{exp.title}</h1><p className="cl-lede">{exp.aim}</p>
    <p>{MODE_NAMES[task.mode]} · {at === 'soon' ? `opens ${when(task.opens_at)}` : `hand in by ${when(task.closes_at)}`}</p>
    {task.instructions && <div className="sc-note"><strong>From your teacher</strong><p style={{ whiteSpace: 'pre-wrap' }}>{task.instructions}</p></div>}
    {(task.feedback || task.teacher_awarded !== null) && <div className="sc-note ok"><strong>Your teacher’s feedback{task.teacher_awarded !== null ? `: ${task.teacher_awarded} of ${task.teacher_max}` : ''}</strong>{task.feedback && <p style={{ whiteSpace: 'pre-wrap' }}>{task.feedback}</p>}</div>}
    {task.mode === 'assess' && <><h2>Rules</h2><ul>{ASSESS_RULES.map((r) => <li key={r}>{r}</li>)}</ul></>}
    <h2>Safety</h2><ul className="cl-safety">{exp.safety.map((o) => <li key={o}>{o}</li>)}</ul><RealWorldNotice />
    {at !== 'soon' && at !== 'closed' && <><label className="sci-ack"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I have read the safety points for this practical.</label>
      <div className="cl-actions-row"><button className="button button-dark" disabled={!ack || busy || !ready} onClick={() => void begin()}>{busy ? 'Opening…' : at === 'working' ? 'Carry on' : at === 'waiting' ? 'Open my report and hand it in' : at === 'done' ? (task.mode === 'assess' ? 'Open my report' : 'Do it again') : 'Begin'}</button>{at === 'done' && mine && task.mode !== 'assess' && <button className="button" disabled={!ack} onClick={() => { setAttempt(mine); setPhase('report'); }}>Open my report</button>}</div></>}
    {at === 'soon' && <p role="status">It has not opened yet.</p>}{at === 'closed' && <p role="status">This practical has closed. Ask your teacher if you still need to do it.</p>}{said && <p className="cl-draft" role="alert">{said}</p>}
  </section>;
}
