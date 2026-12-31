import { rich } from './rich';
import { Suspense, lazy, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, ShieldAlert } from 'lucide-react';
import { loadPAttempt, newPSeed, savePAttempt, type PAttempt } from '../learning/store';
import { PHYSICS_ROWS, ScienceCatalogue } from '../../science/ScienceCatalogue';
import { LINEAR, LINEAR_LIST } from '../learning/registry';
import { CHALLENGE_RULES, challengeOutcome, challengeSlot } from '../learning/challenge';
import { LinearLab, LinearReport } from './LinearLab';
import { QualityPicker } from '../../science/QualityPicker';
import { SkillsSummary } from './SkillsSummary';
import { BANDS, ENVIRONMENTS, envOf, inBand, type Band } from '../learning/environments';
import { definitionOf } from '../learning/definitions';
import { DefinitionView } from '../../science/DefinitionView';
import { emptyPlan, investigateSlot } from '../learning/investigate';
import { RealWorldNotice } from '../../science/notices';
import type { Environment } from '../learning/experiment';
import '../../chemlab/ui/chemlab.css';
import './physicslab.css';
import '../../science/science.css';

const PlanForm = lazy(() => import('./PlanForm')), TaskRunner = lazy(() => import('../../science/school/TaskRunner'));
type Way = 'practice' | 'challenge' | 'investigate';
type Phase = 'home' | 'brief' | 'plan' | 'lab' | 'report';

const PracticeNotice = () => <p className="cl-draft" role="note"><ShieldAlert size={14} /> Pilot content. Work you choose yourself is saved on this device only. Work your teacher sets is on the Science Labs page. These practicals are not yet mapped to a CAPS grade or topic (awaiting review by a physical sciences educator).</p>;

type ExpId = PAttempt['experimentId'];
type Meta = { env: Environment; level: string; tag: string; title: string; aim: string; objectives: readonly string[]; background: readonly string[]; safety: readonly string[]; note: string; engineVersion: string };
const META: Record<ExpId, Meta> = Object.fromEntries(LINEAR_LIST.map((e) => [e.id, { env: envOf(e), level: e.level ?? 'Grades 10–12', tag: e.tag, title: e.title, aim: e.aim, objectives: e.objectives, background: e.background, safety: e.safety, note: e.curriculumNote, engineVersion: e.engineVersion }]));
const IDS: ExpId[] = LINEAR_LIST.map((e) => e.id);

type Shown = 'physics' | 'all' | Environment;
const inShown = (env: Environment, s: Shown) => s === 'all' || env === s || (s === 'physics' && (env === 'mechanics' || env === 'electricity' || env === 'waves'));

export default function PhysicsLabWorkspace(p: { userId: string; openId?: string; /** Back to the Science Labs home. */ onHome?: () => void }) {
  return p.openId?.startsWith('task:') ? <Suspense fallback={<p className="tiny" role="status">Opening the practical…</p>}><TaskRunner userId={p.userId} id={p.openId.slice(5)} onExit={() => p.onHome?.()} /></Suspense> : <Practicals {...p} />;
}
function Practicals({ userId, openId }: { userId: string; openId?: string }) {
  const opening = openId && (IDS as string[]).includes(openId) ? (openId as ExpId) : null;
  const [phase, setPhase] = useState<Phase>(opening ? 'brief' : 'home');
  const [active, setActive] = useState<ExpId>(opening ?? 'PL-01');
  const [challenges, setChallenges] = useState<Partial<Record<ExpId, PAttempt<unknown> | null>>>({});
  const [studies, setStudies] = useState<Partial<Record<ExpId, PAttempt<unknown> | null>>>({});
  const [saved, setSaved] = useState<Partial<Record<ExpId, PAttempt<unknown> | null>>>({});
  const [attempt, setAttempt] = useState<PAttempt<unknown> | null>(null);
  const [ack, setAck] = useState(false);
  const [shown, setShown] = useState<Shown>(() => (openId?.startsWith('env:') ? (openId.slice(4) as Shown) : opening ? META[opening].env : 'physics')); const [band, setBand] = useState<Band | 'all'>('all');
  useEffect(() => { let on = true; const all = (slot: (id: string) => string, set: (v: Partial<Record<ExpId, PAttempt<unknown> | null>>) => void) => void Promise.all(IDS.map((id) => loadPAttempt<unknown>(userId, slot(id)))).then((r) => { if (on) set(Object.fromEntries(IDS.map((id, i) => [id, r[i]]))); }); all((id) => id, setSaved); all(challengeSlot, setChallenges); all(investigateSlot, setStudies); return () => { on = false; }; }, [userId, phase]);
  const meta = META[active]; const definition = definitionOf(LINEAR[active]); const mine = saved[active] ?? null;
  const myChallenge = challenges[active] ?? null;
  const myStudy = studies[active] ?? null;
  const start = async (resume: boolean, way: Way = 'practice') => {
    const now = new Date().toISOString(), prev = way === 'challenge' ? myChallenge : way === 'investigate' ? myStudy : mine;
    const fresh: PAttempt<unknown> = { experimentId: active, seed: newPSeed(), actions: [...(LINEAR[active].opening ?? [])], engineVersion: meta.engineVersion, g: null, conclusion: '', hints: {}, startedAt: now, savedAt: now, ...(way === 'challenge' ? { mode: way, slot: challengeSlot(active) } : way === 'investigate' ? { mode: way, slot: investigateSlot(active), plan: emptyPlan() } : {}) };
    const a: PAttempt<unknown> = resume && prev && !prev.submittedAt ? prev : fresh;
    if (way === 'investigate' && !a.actions.some((_, i) => i >= (LINEAR[active].opening ?? []).length)) { setAttempt(a); setPhase('plan'); return; } // the plan comes first
    await savePAttempt(userId, a); setAttempt(a); setPhase('lab');
  };
  const card = (id: ExpId) => { const m = META[id]; const sv = saved[id]; return <button key={id} className="cl-card" onClick={() => { setActive(id); setAck(false); setPhase('brief'); }}>
    <span className="cl-card-tag">{m.tag} · {m.level}</span>
    <strong>{m.title}</strong><span className="cl-card-aim">{m.aim}</span>
    <span className="cl-card-foot">{sv ? (sv.submittedAt ? 'Report written' : `In progress · ${sv.actions.length} steps`) : 'Not started'}<ChevronRight size={14} /></span>
    {challenges[id] && <span className="pl-card-challenge">Challenge: {challenges[id]!.submittedAt ? (challengeOutcome(LINEAR[id], challenges[id]!).met ? 'met' : 'not met yet') : 'in progress'}</span>}
    {studies[id] && <span className="pl-card-challenge">Investigation: {studies[id]!.submittedAt ? 'written up' : 'in progress'}</span>}
  </button>; };
  if (phase === 'home') { const groups = ENVIRONMENTS.filter((e) => inShown(e.id, shown)).map((e) => ({ ...e, ids: IDS.filter((id) => META[id].env === e.id && (band === 'all' || inBand(META[id].level, band))) })).filter((g) => g.ids.length);
    return <section className="cl-page pl-page">
    <p className="eyebrow"><span className="eyebrow-line" />LEARNORA SCIENCE &amp; DISCOVERY</p>
    <h1 className="cl-title">{shown === 'physics' ? 'PhysicsLab: virtual physics laboratory' : shown === 'all' ? 'Every practical' : ENVIRONMENTS.find((e) => e.id === shown)!.title}</h1>
    <p className="cl-lede">Set up the apparatus, take your own measurements, and find scientific laws from your data. Every reading comes from the science engine, with the scatter a real instrument has.</p>
    <PracticeNotice />
    <div className="pl-filters">
      <div role="group" aria-label="Science environment">{([['physics', 'All physics'], ...ENVIRONMENTS.map((e) => [e.id, e.title]), ['all', 'Everything']] as [Shown, string][]).map(([k, t]) => <button key={k} aria-pressed={shown === k} onClick={() => setShown(k)}>{t}</button>)}</div>
      <div role="group" aria-label="Grades">{(['all', ...BANDS] as const).map((k) => <button key={k} aria-pressed={band === k} onClick={() => setBand(k)}>{k === 'all' ? 'All grades' : k}</button>)}</div>
    </div>
    {groups.map((g) => <section key={g.id} aria-labelledby={`env-${g.id}`}><h2 className="cl-subhead" id={`env-${g.id}`}>{g.title} <span className="tiny">{g.ids.length} practical{g.ids.length === 1 ? '' : 's'}</span></h2>{g.id === 'chemistry' && <p className="tiny">Titrations, precipitation, Boyle’s law and more are on the full chemistry bench in ChemLab.</p>}<div className="cl-cards">{g.ids.map(card)}</div></section>)}
    {!groups.length && <p className="sci-empty">No practicals here for these grades yet. Choose another environment or grade.</p>}
    <SkillsSummary saved={saved} linear={LINEAR} />
    <QualityPicker />
    <p className="tiny">Chemistry experiments are in ChemLab, where the full Science Labs catalogue is listed.</p>
    <ScienceCatalogue rows={PHYSICS_ROWS} />
  </section>; }
  if (phase === 'brief') return <section className="cl-page pl-page">
    <button className="text-button" onClick={() => setPhase('home')}><ArrowLeft size={14} /> All experiments</button>
    <h1 className="cl-title">{meta.title}</h1><p className="cl-lede">{meta.aim}</p>
    <PracticeNotice />
    <div className="cl-brief-grid">
      <div><h2>Objectives</h2><ul>{meta.objectives.map((o) => <li key={o}>{o}</li>)}</ul><h2>Background</h2><ul>{meta.background.map((o) => <li key={o}>{rich(o)}</li>)}</ul></div>
      <div><h2>Safety</h2><ul className="cl-safety">{meta.safety.map((o) => <li key={o}>{o}</li>)}</ul>
        <h2>Controls</h2><ul className="cl-controls"><li><b>Look:</b> drag across the view.</li><li><b>Act:</b> use the action panel. Everything works without the 3D view.</li><li><b>Notebook:</b> your raw readings cannot be overwritten; record a correction instead.</li></ul>
        <p className="tiny">Curriculum: {meta.note}</p></div>
    </div>
    {definition && <details className="sd-box"><summary>The science of this practical: variables, limits and errors</summary><DefinitionView def={definition} /></details>}
    <RealWorldNotice />
    <label className="sci-ack"><input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I have read the safety points for this experiment.</label>
    <div className="cl-actions-row">
      {mine && !mine.submittedAt && <button className="button button-dark" disabled={!ack} onClick={() => void start(true)}>Resume attempt</button>}
      <button disabled={!ack} className={`button ${mine && !mine.submittedAt ? '' : 'button-dark'}`} onClick={() => void start(false)}>{mine ? 'Start a new attempt' : 'Enter the laboratory'}</button>
    </div>
    {definition && <div className="pl-challenge">
      <strong>Investigate it yourself</strong>
      <ul><li>Write your own question, hypothesis, variables, instruments and method first.</li><li>No guide on the bench. You type in every reading.</li><li>Say what your graph shows, then compare your work with the science.</li></ul>
      {myStudy?.submittedAt && <p className="tiny">Your last investigation is written up. It is in your Laboratory Notebook.</p>}
      <div className="cl-actions-row">
        {myStudy && !myStudy.submittedAt && <button className="button" disabled={!ack} onClick={() => void start(true, 'investigate')}>Resume the investigation</button>}
        <button className="button" disabled={!ack} onClick={() => void start(false, 'investigate')}>{myStudy ? 'Start a new investigation' : 'Plan an investigation'}</button>
      </div>
    </div>}
    <div className="pl-challenge">
      <strong>Challenge</strong>
      <ul>{CHALLENGE_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
      {myChallenge?.submittedAt && <p className="tiny">Your last challenge: {challengeOutcome(LINEAR[active], myChallenge).met ? 'met' : 'not met yet'}.</p>}
      <div className="cl-actions-row">
        {myChallenge && !myChallenge.submittedAt && <button className="button" disabled={!ack} onClick={() => void start(true, 'challenge')}>Resume the challenge</button>}
        <button className="button" disabled={!ack} onClick={() => void start(false, 'challenge')}>{myChallenge ? 'Start a new challenge' : 'Take the challenge'}</button>
      </div>
    </div>
  </section>;
  if (phase === 'plan' && attempt && definition) return <Suspense fallback={<p className="tiny" role="status">Opening the planning page…</p>}><PlanForm title={meta.title} aim={meta.aim} def={definition} start={attempt.plan ?? emptyPlan()} onBack={() => setPhase('brief')} onReady={(plan) => { const a = { ...attempt, plan, savedAt: new Date().toISOString() }; void savePAttempt(userId, a).then(() => { setAttempt(a); setPhase('lab'); }); }} /></Suspense>;
  if (phase === 'lab' && attempt) return <LinearLab exp={LINEAR[active]} userId={userId} attempt={attempt} tries={mine?.submittedAt ? 2 : 1} onExit={() => setPhase('home')} onReport={(a) => { setAttempt(a); setPhase('report'); }} />;
  if (phase === 'report' && attempt) return <LinearReport exp={LINEAR[active]} userId={userId} attempt={attempt} onBack={() => setPhase('lab')} onDone={() => setPhase('home')} />;
  return null;
}
