import { rich } from './rich';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronRight, Hand, HelpCircle, Lightbulb, RotateCcw, ShieldAlert } from 'lucide-react';
import { ANGLE_RANGE, BOB_DIAMETER_M, DATA_KEYS, LENGTH_RANGE, PL_ENGINE_VERSION, createPendulumLab, currentAmplitude, replayPendulum, stepPendulum, type PAction, type PMeasurement, type PState } from '../engine/pendulum';
import { PL01, PL01_STEPS, checkG, completePairs, pairs, pendulumGraph, pendulumRubric } from '../learning/analysis';
import { loadPAttempt, newPSeed, savePAttempt, type PAttempt } from '../learning/store';
import { DataGraph } from '../../chemlab/ui/DataGraph';
import { PHYSICS_ROWS, ScienceCatalogue } from '../../science/ScienceCatalogue';
import { LINEAR, LINEAR_LIST } from '../learning/registry';
import { CHALLENGE_RULES, challengeOutcome, challengeSlot } from '../learning/challenge';
import { LinearLab, LinearReport } from './LinearLab';
import { QualityPicker } from '../../science/QualityPicker';
import { SkillsSummary } from './SkillsSummary';
import { BANDS, ENVIRONMENTS, envOf, inBand, type Band } from '../learning/environments';
import { definitionOf } from '../learning/definitions';
import { DefinitionView } from '../../science/DefinitionView';
import { RealWorldNotice, SimplifiedNotice } from '../../science/notices';
import { effectiveQuality } from '../../science/quality';
import type { Environment } from '../learning/experiment';
import type { PendulumScene } from '../three/PendulumScene';
import { emptyHud, StageHud, stageKeys, type HudState } from '../../science/stage/StageHud';
import '../../chemlab/ui/chemlab.css';
import './physicslab.css';

type Phase = 'home' | 'brief' | 'lab' | 'report';
interface Toast { id: number; text: string; tone: 'info' | 'warn' | 'error' | 'ok' }

const PracticeNotice = () => <p className="cl-draft" role="note"><ShieldAlert size={14} /> Pilot content. These practicals are practice: they are saved on this device only, are not yet sent to a teacher or checked by the server, and are not yet mapped to a CAPS grade or topic (awaiting review by a physical sciences educator).</p>;

type ExpId = PAttempt['experimentId'];
type Meta = { env: Environment; level: string; tag: string; title: string; aim: string; objectives: readonly string[]; background: readonly string[]; safety: readonly string[]; note: string; engineVersion: string };
const META: Record<ExpId, Meta> = {
  'PL-01': { env: 'mechanics', level: 'Grades 10–12', tag: 'Mechanics', title: PL01.title, aim: PL01.aim, objectives: PL01.objectives, background: PL01.background, safety: PL01.safety, note: PL01.curriculum.note, engineVersion: PL_ENGINE_VERSION },
  ...Object.fromEntries(LINEAR_LIST.map((e) => [e.id, { env: envOf(e), level: e.level ?? 'Grades 10–12', tag: e.tag, title: e.title, aim: e.aim, objectives: e.objectives, background: e.background, safety: e.safety, note: e.curriculumNote, engineVersion: e.engineVersion }])),
};
const IDS: ExpId[] = ['PL-01', ...LINEAR_LIST.map((e) => e.id)];

type Shown = 'physics' | 'all' | Environment;
const inShown = (env: Environment, s: Shown) => s === 'all' || env === s || (s === 'physics' && (env === 'mechanics' || env === 'electricity' || env === 'waves'));

export default function PhysicsLabWorkspace({ userId, openId }: { userId: string; openId?: string }) {
  const opening = openId && (IDS as string[]).includes(openId) ? (openId as ExpId) : null;
  const [phase, setPhase] = useState<Phase>(opening ? 'brief' : 'home');
  const [active, setActive] = useState<ExpId>(opening ?? 'PL-01');
  const [challenges, setChallenges] = useState<Partial<Record<ExpId, PAttempt<unknown> | null>>>({});
  const [saved, setSaved] = useState<Partial<Record<ExpId, PAttempt<unknown> | null>>>({});
  const [attempt, setAttempt] = useState<PAttempt<unknown> | null>(null);
  const [ack, setAck] = useState(false);
  const [shown, setShown] = useState<Shown>(() => (openId?.startsWith('env:') ? (openId.slice(4) as Shown) : opening ? META[opening].env : 'physics')); const [band, setBand] = useState<Band | 'all'>('all');
  useEffect(() => { void Promise.all(IDS.map((id) => loadPAttempt<unknown>(userId, id))).then((all) => setSaved(Object.fromEntries(IDS.map((id, i) => [id, all[i]])))); }, [userId, phase]);
  useEffect(() => { const ids = IDS.filter((id) => LINEAR[id]); void Promise.all(ids.map((id) => loadPAttempt<unknown>(userId, challengeSlot(id)))).then((all) => setChallenges(Object.fromEntries(ids.map((id, i) => [id, all[i]])))); }, [userId, phase]);
  const meta = META[active]; const definition = definitionOf(LINEAR[active] ?? { id: active }); const mine = saved[active] ?? null;
  const myChallenge = challenges[active] ?? null;
  const start = async (resume: boolean, challenge = false) => {
    const now = new Date().toISOString();
    const fresh: PAttempt<unknown> = { experimentId: active, seed: newPSeed(), actions: [...(LINEAR[active]?.opening ?? [])], engineVersion: meta.engineVersion, g: null, conclusion: '', hints: {}, startedAt: now, savedAt: now, ...(challenge ? { mode: 'challenge' as const, slot: challengeSlot(active) } : {}) };
    const prev = challenge ? myChallenge : mine;
    const a: PAttempt<unknown> = resume && prev && !prev.submittedAt ? prev : fresh;
    await savePAttempt(userId, a); setAttempt(a); setPhase('lab');
  };
  const card = (id: ExpId) => { const m = META[id]; const sv = saved[id]; return <button key={id} className="cl-card" onClick={() => { setActive(id); setAck(false); setPhase('brief'); }}>
    <span className="cl-card-tag">{m.tag} · {m.level}</span>
    <strong>{m.title}</strong><span className="cl-card-aim">{m.aim}</span>
    <span className="cl-card-foot">{sv ? (sv.submittedAt ? 'Report written' : `In progress · ${sv.actions.length} steps`) : 'Not started'}<ChevronRight size={14} /></span>
    {LINEAR[id] && challenges[id] && <span className="pl-card-challenge">Challenge: {challenges[id]!.submittedAt ? (challengeOutcome(LINEAR[id], challenges[id]!).met ? 'met' : 'not met yet') : 'in progress'}</span>}
  </button>; };
  if (phase === 'home') { const groups = ENVIRONMENTS.filter((e) => inShown(e.id, shown)).map((e) => ({ ...e, ids: IDS.filter((id) => META[id].env === e.id && (band === 'all' || inBand(META[id].level, band))) })).filter((g) => g.ids.length);
    return <section className="cl-page pl-page">
    <p className="eyebrow"><span className="eyebrow-line" />LEARNORA SCIENCE &amp; DISCOVERY</p>
    <h1 className="cl-title">{shown === 'physics' ? 'PhysicsLab: virtual physics laboratory' : shown === 'all' ? 'Every practical' : ENVIRONMENTS.find((e) => e.id === shown)!.title}</h1>
    <p className="cl-lede">Set up real apparatus, take your own measurements, and find scientific laws from your data. Every reading comes from the science engine, with the scatter a real instrument has.</p>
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
    {LINEAR[active] && <div className="pl-challenge">
      <strong>Challenge</strong>
      <ul>{CHALLENGE_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
      {myChallenge?.submittedAt && <p className="tiny">Your last challenge: {challengeOutcome(LINEAR[active], myChallenge).met ? 'met' : 'not met yet'}.</p>}
      <div className="cl-actions-row">
        {myChallenge && !myChallenge.submittedAt && <button className="button" disabled={!ack} onClick={() => void start(true, true)}>Resume the challenge</button>}
        <button className="button" disabled={!ack} onClick={() => void start(false, true)}>{myChallenge ? 'Start a new challenge' : 'Take the challenge'}</button>
      </div>
    </div>}
  </section>;
  if (phase === 'lab' && attempt && active !== 'PL-01') return <LinearLab exp={LINEAR[active]} userId={userId} attempt={attempt} onExit={() => setPhase('home')} onReport={(a) => { setAttempt(a); setPhase('report'); }} />;
  if (phase === 'report' && attempt && active !== 'PL-01') return <LinearReport exp={LINEAR[active]} userId={userId} attempt={attempt} onBack={() => setPhase('lab')} onDone={() => setPhase('home')} />;
  if (phase === 'lab' && attempt) return <PendulumLab userId={userId} attempt={attempt as PAttempt} onExit={() => setPhase('home')} onReport={(a) => { setAttempt(a as PAttempt<unknown>); setPhase('report'); }} />;
  if (phase === 'report' && attempt) return <PendulumReport userId={userId} attempt={attempt as PAttempt} onBack={() => setPhase('lab')} onDone={() => setPhase('home')} />;
  return null;
}

interface Act { id: string; label: string; amount?: { label: string; unit: string; min: number; max: number; step: number; initial: number }; build: (v: number) => PAction; primary?: boolean }

function actionsFor(s: PState): Act[] {
  if (s.swinging) return [
    { id: 'time10', label: 'Time 10 oscillations', build: () => ({ type: 'time', oscillations: 10 }), primary: true },
    { id: 'timeN', label: 'Time a different number of oscillations', amount: { label: 'Oscillations to count', unit: '', min: 1, max: 50, step: 1, initial: 20 }, build: (v) => ({ type: 'time', oscillations: v }) },
    { id: 'stop', label: 'Stop the pendulum', build: () => ({ type: 'stop' }) },
  ];
  const out: Act[] = [
    { id: 'calipers', label: 'Measure the bob with the calipers', build: () => ({ type: 'measure-diameter' }) },
    { id: 'length', label: 'Set the string length', amount: { label: 'String length, pivot to top of bob', unit: 'm', min: LENGTH_RANGE.min, max: LENGTH_RANGE.max, step: 0.01, initial: 1.0 }, build: (v) => ({ type: 'set-length', lengthM: v }) },
    { id: 'rule', label: 'Measure the string with the metre rule', build: () => ({ type: 'measure-length' }) },
    { id: 'pull', label: 'Pull the bob aside', amount: { label: 'Angle from the vertical', unit: '°', min: ANGLE_RANGE.min, max: ANGLE_RANGE.max, step: 1, initial: 8 }, build: (v) => ({ type: 'pull', angleDeg: v }) },
  ];
  if (s.angleDeg > 0) out.push({ id: 'release', label: 'Release the bob', build: () => ({ type: 'release' }), primary: true });
  return out;
}

function describe(m: PMeasurement): string {
  if (m.instrument === 'metre-rule') return `The metre rule reads ${m.displayedValue.toFixed(3)} m from the pivot to the top of the bob.`;
  if (m.instrument === 'calipers') return `The calipers read ${m.displayedValue.toFixed(1)} mm across the bob.`;
  if (m.instrument === 'protractor') return `The string is at about ${m.displayedValue}° from the vertical.`;
  return `The stopwatch shows ${m.displayedValue.toFixed(2)} s for ${m.oscillations} oscillations.`;
}

function PendulumLab({ userId, attempt, onExit, onReport }: { userId: string; attempt: PAttempt; onExit: () => void; onReport: (a: PAttempt) => void }) {
  const [state, setState] = useState<PState>(() => replayPendulum(attempt.seed, attempt.actions));
  const stateRef = useRef(state); stateRef.current = state;
  const actionsRef = useRef<PAction[]>(attempt.actions);
  const [panel, setPanel] = useState<'actions' | 'guide' | 'notebook'>('actions');
  const [toasts, setToasts] = useState<Toast[]>([]); const toastId = useRef(0);
  const [amountFor, setAmountFor] = useState<Act | null>(null); const [amount, setAmount] = useState(0);
  const [quick, setQuick] = useState<{ key: string; label: string; value: number } | null>(null);
  const [hints, setHints] = useState<Record<string, number>>(attempt.hints ?? {});
  const [saveFailed, setSaveFailed] = useState(false); const [loadError, setLoadError] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null); const sceneRef = useRef<PendulumScene | null>(null);
  const [stage, setStage] = useState<PendulumScene | null>(null); const [hud, setHud] = useState<HudState>(emptyHud);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const keep = window.matchMedia?.('(max-width: 700px)').matches ? 1 : 3;
    const id = ++toastId.current; setToasts((t) => [...t.filter((x) => x.text !== text).slice(-keep), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 4500);
  }, []);

  const actById = useRef<(id: string, v?: number) => void>(() => undefined);
  const [simple] = useState(() => effectiveQuality() === 'simple');
  useEffect(() => {
    if (simple) return;
    let alive = true; let scene: PendulumScene | null = null;
    import('../three/PendulumScene').then(({ PendulumScene }) => {
      if (!alive || !hostRef.current) return;
      try { scene = new PendulumScene(hostRef.current, () => setLoadError('Your device paused the 3D view to free memory. Your work is safe: carry on with the action panel.')); sceneRef.current = scene;
        scene.bindUi({ select: (i) => setHud((h) => ({ ...h, selected: i })), hover: (x) => setHud((h) => ({ ...h, hover: x })), walk: (on) => setHud((h) => h.walking === on ? h : { ...h, walking: on }), run: () => {}, act: (id, v) => actById.current(id, v), say: () => {} });
        setStage(scene); scene.setState(stateRef.current); }
      catch (e) { setLoadError(e instanceof Error ? e.message : 'WebGL is not available on this device.'); }
    }).catch(() => setLoadError('The 3D laboratory could not be loaded. Check your connection and try again.'));
    return () => { alive = false; scene?.dispose(); sceneRef.current = null; setStage(null); setHud(emptyHud); };
  }, []);
  useEffect(() => { sceneRef.current?.setState(state); }, [state]);

  const persist = useCallback((actions: PAction[], h = hints) => {
    const a: PAttempt = { ...attempt, actions, hints: h, savedAt: new Date().toISOString() };
    void savePAttempt(userId, a).then((ok) => setSaveFailed(!ok)); return a;
  }, [attempt, userId, hints]);

  const dispatch = useCallback((action: PAction) => {
    const { state: next, events } = stepPendulum(stateRef.current, action);
    actionsRef.current = [...actionsRef.current, action]; stateRef.current = next; setState(next); persist(actionsRef.current);
    for (const e of events) {
      if (e.kind === 'refused') toast(e.reason, 'error');
      else if (e.kind === 'notice') toast(e.text, 'warn');
      else if (e.kind === 'observation') toast(e.text);
      else if (e.kind === 'measurement') {
        toast(describe(e.measurement), 'ok');
        if (e.measurement.instrument === 'stopwatch' && e.measurement.oscillations === 10) {
          const ps = pairs(next); const slot = ps.find((p) => p.L !== null && p.t === null) ?? ps.find((p) => p.t === null);
          setQuick(slot ? { key: `t-${slot.pair}`, label: `Time for 10 oscillations at length ${slot.pair}`, value: e.measurement.displayedValue } : null);
        }
      }
    }
    if (action.type === 'record' || action.type === 'stop') setQuick(null);
  }, [persist, toast]);

  const list = useMemo(() => actionsFor(state), [state]);
  const choose = (a: Act) => { if (a.amount) { setAmountFor(a); setAmount(a.amount.initial); } else dispatch(a.build(0)); };
  // The apparatus asks for the same actions as the panel's buttons.
  actById.current = (id, v) => { const a = actionsFor(stateRef.current).find((x) => x.id === id); if (!a) { toast('That cannot be done right now.', 'warn'); return; } if (a.amount && v === undefined) choose(a); else dispatch(a.build(v ?? 0)); };
  // Keyboard shortcuts: 1–9 choose an action, N notebook, G guide (as in ChemLab).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, [role=dialog]') || amountFor || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && list[n - 1]) { e.preventDefault(); choose(list[n - 1]); }
      else if (e.key === 'n' || e.key === 'N') setPanel((p) => (p === 'notebook' ? 'actions' : 'notebook'));
      else if (e.key === 'g' || e.key === 'G') setPanel((p) => (p === 'guide' ? 'actions' : 'guide'));
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const stepDone = PL01_STEPS.map((s) => s.done(state)); const current = stepDone.indexOf(false);
  const restart = () => { if (!window.confirm('Start this experiment again? Your current attempt will be cleared.')) return; actionsRef.current = []; const s = createPendulumLab(attempt.seed); setState(s); persist([]); };
  const amp = currentAmplitude(state);

  return <div className="cl-lab pl-lab">
    {saveFailed && <p className="cl-save-warning" role="alert">This device could not save your lab progress (storage may be full). Keep this page open; the next step will try again.</p>}
    <div className={`cl-viewport${stage ? ' stage-view' : ''}`} ref={hostRef} tabIndex={stage ? 0 : undefined} aria-label={stage ? `${PL01.title}: 3D laboratory. W, A, S and D walk about the room and 0 goes back to the bench. Arrow keys look around, plus and minus zoom, square brackets move between apparatus.` : undefined}
      onKeyDown={stage ? (e) => { if (e.target === e.currentTarget) stageKeys(stage, e, hud.selected?.id ?? null); } : undefined}>
      {simple && <SimplifiedNotice />}
      {stage && <StageHud stage={stage} hud={hud} onAct={(id) => actById.current(id)} />}
      {loadError && <div className="cl-fallback"><h2>3D view unavailable</h2><p>{loadError}</p><p>You can still work through the experiment with the action panel.</p></div>}
      <div className="cl-topbar"><button className="cl-chip" onClick={onExit}><ArrowLeft size={14} /> Exit</button><span className="cl-exp-title">{PL01.title}</span></div>
      <div className="cl-aim" role="status"><b>Pendulum</b><span> · string about {state.stringM.toFixed(2)} m · {state.swinging ? `swinging, about ${amp.toFixed(0)}°` : state.angleDeg > 0 ? `held aside at about ${state.angleDeg.toFixed(0)}°` : 'hanging still'}</span></div>
      <div className="cl-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`cl-toast ${t.tone}`}>{t.text}</div>)}</div>
    </div>
    <aside className="cl-panel" aria-label="Laboratory controls">
      <div className="cl-tabs" role="tablist">
        <button role="tab" aria-selected={panel === 'actions'} className={panel === 'actions' ? 'active' : ''} onClick={() => setPanel('actions')}><Hand size={14} /> Actions</button>
        <button role="tab" aria-selected={panel === 'guide'} className={panel === 'guide' ? 'active' : ''} onClick={() => setPanel('guide')}><Lightbulb size={14} /> Guide</button>
        <button role="tab" aria-selected={panel === 'notebook'} className={panel === 'notebook' ? 'active' : ''} onClick={() => setPanel('notebook')}><BookOpen size={14} /> Notebook</button>
      </div>
      {panel === 'actions' && <div className="cl-panel-body">
        {quick && <div className="cl-quick" role="region" aria-label="Record this reading">
          <p>Stopwatch: <b>{quick.value.toFixed(2)} s</b></p>
          <div className="cl-actions-row"><button className="button button-dark small" onClick={() => { dispatch({ type: 'record', key: quick.key, value: quick.value }); toast(`Recorded ${quick.value.toFixed(2)} s in your notebook.`, 'ok'); }}>Record as “{quick.label}”</button><button className="text-button" onClick={() => setQuick(null)}>Not now</button></div>
        </div>}
        <ol className="cl-actions">{list.map((a, i) => <li key={a.id}><button className={a.primary ? 'primary' : ''} onClick={() => choose(a)}><kbd>{i + 1}</kbd>{a.label}{a.amount ? '…' : ''}</button></li>)}</ol>
        <div className="cl-panel-foot"><button className="text-button" onClick={restart}><RotateCcw size={13} /> Restart</button><button style={{ marginLeft: 'auto' }} className="button button-dark small" onClick={() => onReport(persist(actionsRef.current))}>Write up results</button></div>
      </div>}
      {panel === 'guide' && <div className="cl-panel-body">
        <ol className="cl-steps">{PL01_STEPS.map((s, i) => { const lvl = hints[s.id] ?? 0; return <li key={s.id} className={stepDone[i] ? 'done' : i === current ? 'current' : ''}>
          <span className="cl-step-mark">{stepDone[i] ? <Check size={13} /> : i + 1}</span>
          <div><strong>{s.title}</strong>{i === current && <>{s.hints.slice(0, lvl).map((h, k) => <p key={k} className="cl-hint"><Lightbulb size={12} /> {h}</p>)}
            {lvl < 4 && <button className="text-button" onClick={() => { const h = { ...hints, [s.id]: lvl + 1 }; setHints(h); persist(actionsRef.current, h); }}><HelpCircle size={13} /> {lvl === 0 ? 'I need a hint' : lvl === 3 ? 'Show me exactly what to do' : 'More help'}</button>}</>}</div></li>; })}</ol>
      </div>}
      {panel === 'notebook' && <PNotebook state={state} onRecord={(key, value, corrects) => dispatch({ type: 'record', key, value, corrects })} />}
    </aside>
    {amountFor?.amount && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={amountFor.label}>
      <form className="cl-dialog" onSubmit={(e) => { e.preventDefault(); const a = amountFor; setAmountFor(null); dispatch(a.build(amount)); }}>
        <h2>{amountFor.label}</h2>
        <label className="cl-field">{amountFor.amount.label}{amountFor.amount.unit ? ` (${amountFor.amount.unit})` : ''}
          <input type="number" autoFocus min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          <input type="range" min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-hidden /></label>
        <div className="cl-actions-row"><button type="button" className="button" onClick={() => setAmountFor(null)}>Cancel</button><button className="button button-dark">Do it</button></div>
      </form></div>}
  </div>;
}

function PNotebook({ state, onRecord }: { state: PState; onRecord: (k: string, v: number, corrects?: number) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const ps = pairs(state); const shown = Math.min(DATA_KEYS.length / 2, Math.max(5, completePairs(state).length + 1));
  const readings = state.measurements.slice(-6).reverse();
  const field = (key: string, label: string, unit: string) => {
    const recs = state.records.filter((r) => r.key === key); const last = recs[recs.length - 1];
    const submit = () => { const v = Number(draft[key]); if (draft[key] === undefined || draft[key] === '' || !Number.isFinite(v)) return; onRecord(key, v, last?.seq); setDraft((d) => ({ ...d, [key]: '' })); };
    return <td>{last && <b className={recs.length > 1 ? 'pl-corrected' : ''}>{last.value}</b>}
      <span className="pl-entry"><input aria-label={`${label} (${unit})`} inputMode="decimal" value={draft[key] ?? ''} placeholder={last ? 'Correction' : unit} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        <button className="text-button" onClick={submit}>{last ? 'Correct' : 'Record'}</button></span></td>;
  };
  return <div className="cl-panel-body">
    <DataGraph spec={pendulumGraph(state)} />
    <p className="tiny">Bob diameter {(BOB_DIAMETER_M * 1000).toFixed(1)} mm (measure it with the calipers). Record L from the pivot to the centre of the bob. Raw readings are permanent; a correction keeps both values.</p>
    <div className="pl-scroll" tabIndex={0} role="region" aria-label="Notebook table"><table className="pl-table pl-entry-table"><thead><tr><th>#</th><th>L (m)<small>your reading</small></th><th>t for 10 (s)<small>your reading</small></th><th>T (s)<small>calculated</small></th><th>f (Hz)<small>calculated, 1 ÷ T</small></th><th>T² (s²)<small>calculated</small></th></tr></thead>
      <tbody>{ps.slice(0, shown).map((p) => <tr key={p.pair}><td>{p.pair}</td>{field(`L-${p.pair}`, `Length ${p.pair}`, 'm')}{field(`t-${p.pair}`, `Time ${p.pair}`, 's')}<td>{p.T !== null ? p.T.toFixed(3) : '–'}</td><td>{p.T ? (1 / p.T).toFixed(3) : '–'}</td><td>{p.T2 !== null ? p.T2.toFixed(3) : '–'}</td></tr>)}</tbody></table></div>
    <h3 className="pl-sub">Latest instrument readings</h3>
    <ul className="pl-readings">{readings.length ? readings.map((m) => <li key={m.seq}>{describe(m)}</li>) : <li>No readings yet.</li>}</ul>
  </div>;
}

function PendulumReport({ userId, attempt, onBack, onDone }: { userId: string; attempt: PAttempt; onBack: () => void; onDone: () => void }) {
  const state = useMemo(() => replayPendulum(attempt.seed, attempt.actions), [attempt]);
  const [g, setG] = useState(attempt.g === null ? '' : String(attempt.g));
  const [conclusion, setConclusion] = useState(attempt.conclusion);
  const [submitted, setSubmitted] = useState(!!attempt.submittedAt);
  const [saveError, setSaveError] = useState(false);
  const learnerG = g.trim() === '' || !Number.isFinite(Number(g)) ? null : Number(g);
  const check = checkG(state, learnerG); const rubric = pendulumRubric(state, learnerG);
  const submit = async () => { const a: PAttempt = { ...attempt, g: learnerG, conclusion, savedAt: new Date().toISOString(), submittedAt: new Date().toISOString() }; const ok = await savePAttempt(userId, a); setSaveError(!ok); setSubmitted(ok); };
  return <section className="cl-page cl-report pl-page">
    <button className="text-button" onClick={onBack}><ArrowLeft size={14} /> Back to the laboratory</button>
    <h1 className="cl-title">Report: {PL01.title}</h1>
    <DataGraph spec={pendulumGraph(state)} />
    <h2>Results</h2>
    <div className="pl-scroll" tabIndex={0} role="region" aria-label="Results table"><table className="pl-table"><thead><tr><th>#</th><th>L (m)</th><th>t for 10 (s)</th><th>T (s)<small>calculated</small></th><th>f (Hz)<small>calculated, 1 ÷ T</small></th><th>T² (s²)<small>calculated</small></th></tr></thead>
      <tbody>{completePairs(state).map((p) => <tr key={p.pair}><td>{p.pair}</td><td>{p.L}</td><td>{p.t}</td><td>{p.T!.toFixed(3)}</td><td>{(1 / p.T!).toFixed(3)}</td><td>{p.T2!.toFixed(3)}</td></tr>)}</tbody></table></div>
    <h2>Calculation</h2>
    <label className="cl-field">g from your graph (m/s²)<input inputMode="decimal" value={g} onChange={(e) => setG(e.target.value)} disabled={submitted} /></label>
    {check.ok === true && <p className="ok">Correct from your data.</p>}{check.ok === false && <p className="warn">Not what your data gives. Check the gradient of T² against L, then g = 4π² ÷ gradient.</p>}
    {(check.ok !== null || check.expected === null) && <p className="tiny">{check.working}</p>}
    <h2>Technique (checked automatically from your attempt)</h2>
    <ul className="pl-rubric">{rubric.map((r) => <li key={r.id}><b>{r.awarded}/{r.marks}</b> {r.description}<span className="tiny"> · {r.evidence}</span></li>)}</ul>
    <h2>Conclusion and sources of error</h2>
    <textarea className="cl-conclusion" value={conclusion} disabled={submitted} onChange={(e) => setConclusion(e.target.value)} aria-label="Conclusion and sources of error" />
    {saveError && <p className="cl-draft" role="alert">This device could not save your report (storage may be full). Keep this page open and try again.</p>}
    {submitted ? <p className="cl-sync verified">Saved on this device. Reports here are practice: they are not yet sent to a teacher or verified by the server.</p>
      : <div className="cl-actions-row"><button className="button button-dark" onClick={() => void submit()}>Save report</button></div>}
    {submitted && <button className="button" onClick={onDone}>Back to the practicals</button>}
  </section>;
}
