import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronRight, GraduationCap, Hand, HelpCircle, Lightbulb, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { PACK } from '../content/pack';
import { EXPERIMENTS, REVIEW_STATUS } from '../content/catalogue';
import { ENGINE_VERSION, buretteLevel, createLab, idealResults, replay, stepLab, vesselView } from '../engine/lab';
import type { EngineEvent, HazardEvent, LabAction, LabState, Measurement } from '../engine/types';
import { CALC_FIELDS, PROCEDURES, autoRubric, checkCalculations, titresFromRecords, type CalcCheck } from '../learning/guide';
import { DefinitionView } from '../../science/DefinitionView';
import { definitionOf } from '../../physicslab/learning/definitions';
import { chemCoach } from '../learning/coach';
import { QUESTION_LIMIT, askExplain, factSheet, type ExplainOutcome } from '../learning/explain';
import { clearAttempt, loadAttempt, newSeed, saveAttempt, type SavedAttempt } from '../learning/store';
import { startRemote, submitForVerification } from '../learning/sync';
import { supabase } from '../../lib/supabase';
import { affordances, displayName, globalAffordances, type Affordance, type Target } from './affordances';
import { MeniscusCloseUp } from './MeniscusCloseUp';
import { InspectDialog } from './InspectDialog';
import { DataGraph } from './DataGraph';
import { graphFor, suggestRecord, type RecordSuggestion } from '../learning/graphs';
import type { LabScene } from '../three/LabScene';
import { SHELF_NAME, shelfOf, type Shelf } from '../three/stock';
import { PHYSICS_ROWS, ScienceCatalogue, type CatalogueRow } from '../../science/ScienceCatalogue';
import { QualityPicker } from '../../science/QualityPicker';
import { SkillsPanel } from '../../science/SkillsPanel';
import { chemReport } from '../../science/chemReports';
import { RealWorldNotice, SimplifiedNotice } from '../../science/notices';
import { effectiveQuality } from '../../science/quality';
import './chemlab.css';
import '../../physicslab/ui/physicslab.css';
import '../../science/science.css';

const SciencePanel = lazy(() => import('../../science/SciencePanel')), FullNotebook = lazy(() => import('../../science/FullNotebook'));
type Phase = 'choose' | 'brief' | 'lab' | 'report';
interface Toast { id: number; text: string; tone: 'info' | 'warn' | 'error' | 'ok' }

// Ordered by grade, then by the blueprint's delivery order.
const TITRATION_IDS = new Set(['CL-01', 'CL-02', 'EXPLORE']);
const GUIDED = ['CL-04', 'CL-05', 'CL-06', 'CL-07', 'CL-01', 'CL-02', 'CL-03', 'CL-08', 'EXPLORE'];

export default function ChemLabWorkspace({ userId, openId }: { userId: string; openId?: string }) {
  // Opened from the Science Labs home at a particular practical: start on its brief.
  const opening = openId && GUIDED.includes(openId) ? openId : null;
  const [phase, setPhase] = useState<Phase>(opening ? 'brief' : 'choose');
  const [expId, setExpId] = useState(opening ?? 'CL-01');
  const [attempt, setAttempt] = useState<SavedAttempt | null>(null);
  const [saved, setSaved] = useState<Record<string, SavedAttempt | null>>({});
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  useEffect(() => { if (!supabase) return; void supabase.rpc('chemlab_my_assignments').then(({ data }) => setAssignments((data ?? []) as Assignment[])); }, []);

  useEffect(() => { void Promise.all(GUIDED.map(async (id) => [id, await loadAttempt(userId, id)] as const)).then((rows) => setSaved(Object.fromEntries(rows))); }, [userId, phase]);

  const start = async (resume: boolean) => {
    setStartError(null);
    if (assignment) {
      // Assigned practicals start on the server, which issues the seed.
      const prevA = await loadAttempt(userId, `asg:${assignment.id}`);
      if (resume && prevA && !prevA.submittedAt) { setAttempt(prevA); setPhase('lab'); return; }
      const clientAttemptId = crypto.randomUUID(); const now = new Date().toISOString();
      const r = await startRemote(assignment.experiment_id, clientAttemptId, newSeed(), assignment.id);
      if (!r.ok || !r.data) { setStartError(r.message); return; }
      const a: SavedAttempt = { experimentId: assignment.experiment_id, seed: Number(r.data.seed), actions: [], packVersion: PACK.version, engineVersion: ENGINE_VERSION, calcs: {}, conclusion: '', startedAt: now, savedAt: now, clientAttemptId, assignmentId: assignment.id, remoteId: String(r.data.attempt_id), hints: {}, storageKey: `asg:${assignment.id}`, hintPolicy: (assignment.hint_policy as SavedAttempt['hintPolicy']) ?? 'full' };
      await saveAttempt(userId, a); setAttempt(a); setPhase('lab'); return;
    }
    const prev = saved[expId];
    const now = new Date().toISOString();
    const a: SavedAttempt = resume && prev && prev.packVersion === PACK.version ? prev : { experimentId: expId, seed: newSeed(), actions: [], packVersion: PACK.version, engineVersion: ENGINE_VERSION, calcs: {}, conclusion: '', startedAt: now, savedAt: now, clientAttemptId: crypto.randomUUID(), hints: {} };
    if (!a.clientAttemptId) a.clientAttemptId = crypto.randomUUID();
    setAttempt(a); setPhase('lab');
  };

  if (phase === 'choose') return <Chooser saved={saved} assignments={assignments} onPick={(id) => { setExpId(id); setAssignment(null); setPhase('brief'); }} onAssignment={(a) => { setExpId(a.experiment_id); setAssignment(a); setPhase('brief'); }} />;
  if (phase === 'brief') return <Brief expId={expId} saved={assignment ? null : saved[expId]} assignment={assignment} error={startError} onBack={() => setPhase('choose')} onStart={(r) => void start(r)} />;
  if (phase === 'lab' && attempt) return <LabView userId={userId} attempt={attempt} onExit={() => setPhase('choose')} onReport={(a) => { setAttempt(a); setPhase('report'); }} />;
  if (phase === 'report' && attempt) return <Report userId={userId} attempt={attempt} onBack={() => setPhase('lab')} onDone={() => setPhase('choose')} onChange={setAttempt} />;
  return null;
}

function DraftNotice() {
  return <p className="cl-draft" role="note"><ShieldAlert size={14} /> Pilot content ({REVIEW_STATUS}). Scientific values and curriculum links are awaiting review by a chemistry educator. Results come from the ChemLab engine's validated models; some technique effects are educational approximations and are labelled as such.</p>;
}

interface Assignment { id: string; class_name: string; experiment_id: string; opens_at: string; closes_at: string; hint_policy: string; assessed: boolean; instructions: string; attempt_status: string | null }

function Chooser({ saved, assignments, onPick, onAssignment }: { saved: Record<string, SavedAttempt | null>; assignments: Assignment[]; onPick: (id: string) => void; onAssignment: (a: Assignment) => void }) {
  // Practical skills from this device's written ChemLab reports, replayed (never stored).
  const reports = useMemo(() => Object.values(saved).flatMap((a) => { const r = a ? chemReport(a) : null; return r ? [r] : []; }), [saved]);
  return <section className="cl-page">
    <p className="eyebrow"><span className="eyebrow-line" />LEARNORA CHEMLAB</p>
    <h1 className="cl-title">Virtual chemistry laboratory</h1>
    <p className="cl-lede">Walk up to the bench, collect apparatus from the cupboard, assemble it and run real procedures. Every reading comes from the simulation engine, and your technique changes your results.</p>
    <DraftNotice />
    {assignments.length > 0 && <><h2 className="cl-subhead">Set by your teacher</h2><div className="cl-cards">
      {assignments.map((a) => { const open = Date.now() >= Date.parse(a.opens_at) && Date.now() <= Date.parse(a.closes_at); return <button key={a.id} className="cl-card" disabled={!open || !EXPERIMENTS[a.experiment_id]} onClick={() => onAssignment(a)}>
        <span className="cl-card-tag">{a.class_name} · {a.assessed ? 'Assessed practical' : 'Practice'}</span>
        <strong>{EXPERIMENTS[a.experiment_id]?.title ?? a.experiment_id}</strong>
        <span className="cl-card-aim">{a.instructions || EXPERIMENTS[a.experiment_id]?.aim}</span>
        <span className="cl-card-foot">{a.attempt_status ? a.attempt_status.replace('_', ' ') : open ? `Due ${new Date(a.closes_at).toLocaleDateString()}` : 'Not open'}<ChevronRight size={14} /></span>
      </button>; })}
    </div><h2 className="cl-subhead">Practise on your own</h2></>}
    <div className="cl-cards">
      {GUIDED.map((id) => { const e = EXPERIMENTS[id]; const s = saved[id]; return <button key={id} className="cl-card" onClick={() => onPick(id)}>
        <span className="cl-card-tag">{e.mode === 'guided' ? `Guided · Grade ${e.curriculum.grade} (draft)` : 'Explore'}</span>
        <strong>{e.title}</strong><span className="cl-card-aim">{e.aim}</span>
        <span className="cl-card-foot">{s ? (s.submittedAt ? 'Submitted' : `In progress · ${s.actions.length} steps`) : 'Not started'}<ChevronRight size={14} /></span>
      </button>; })}
    </div>
    <SkillsPanel reports={reports} />
    <QualityPicker />
    <ScienceCatalogue rows={[...GUIDED.map((id): CatalogueRow => { const e = EXPERIMENTS[id]; return { id, lab: 'ChemLab', discipline: 'Chemistry', title: e.title, grade: e.curriculum.grade, topic: e.curriculum.topic, status: 'awaiting_verification' }; }), ...PHYSICS_ROWS]} />
  </section>;
}

function Brief({ expId, saved, assignment, error, onBack, onStart }: { expId: string; saved: SavedAttempt | null | undefined; assignment: Assignment | null; error: string | null; onBack: () => void; onStart: (resume: boolean) => void }) {
  const e = EXPERIMENTS[expId];
  return <section className="cl-page">
    <button className="text-button" onClick={onBack}><ArrowLeft size={14} /> All experiments</button>
    <h1 className="cl-title">{e.title}</h1>
    <p className="cl-lede">{e.aim}</p>
    <DraftNotice />
    <div className="cl-brief-grid">
      <div><h2>Objectives</h2><ul>{e.objectives.map((o) => <li key={o}>{o}</li>)}</ul><h2>Background</h2><ul>{e.background.map((o) => <li key={o}>{o}</li>)}</ul></div>
      <div><h2>Safety</h2><ul className="cl-safety">{e.safety.map((o) => <li key={o}>{o}</li>)}</ul>
        <h2>Controls</h2><ul className="cl-controls">
          <li><b>Look:</b> drag with the mouse, or double-click the view for mouse-look (Esc to release). On touch, drag on the right.</li>
          <li><b>Move:</b> W A S D or arrow keys. On touch, use the left side as a joystick.</li>
          <li><b>Act:</b> aim at an item and choose from the action panel, or press 1–9. Use the item list to work without aiming.</li>
          <li><b>Notebook:</b> press N. Your raw readings cannot be overwritten; record a correction instead.</li>
        </ul>
        <p className="tiny">Curriculum: {e.curriculum.note}</p>
      </div>
    </div>
    {definitionOf({ id: expId }) && <details className="sd-box"><summary>The science of this practical: variables, limits and errors</summary><DefinitionView def={definitionOf({ id: expId })!} /></details>}
    <RealWorldNotice />
    {assignment && <p className="cl-draft">Set by your teacher for {assignment.class_name}. {assignment.assessed ? 'This is an assessed practical: the unknown values are issued by the server and your attempt is verified when you submit.' : ''} {assignment.hint_policy === 'none' ? 'Hints are switched off.' : assignment.hint_policy === 'limited' ? 'Only the first hint levels are available.' : ''} You need to be online to start.</p>}
    {error && <p className="cl-draft" role="alert">{error}</p>}
    <div className="cl-actions-row">
      {assignment && <button className="button" onClick={() => onStart(true)}>Resume</button>}
      {saved && !saved.submittedAt && saved.packVersion === PACK.version && <button className="button button-dark" onClick={() => onStart(true)}>Resume attempt</button>}
      <button className={`button ${saved && !saved.submittedAt ? '' : 'button-dark'}`} onClick={() => onStart(false)}>{saved ? 'Start a new attempt' : 'Enter the laboratory'}</button>
    </div>
  </section>;
}

// ---------------------------------------------------------------------------
function LabView({ userId, attempt, onExit, onReport }: { userId: string; attempt: SavedAttempt; onExit: () => void; onReport: (a: SavedAttempt) => void }) {
  const exp = EXPERIMENTS[attempt.experimentId];
  const hostRef = useRef<HTMLDivElement>(null);
  const [simple] = useState(() => effectiveQuality() === 'simple');
  const sceneRef = useRef<LabScene | null>(null);
  const [state, setState] = useState<LabState>(() => replay(PACK, attempt.experimentId, attempt.seed, attempt.actions).state);
  const actionsRef = useRef<LabAction[]>([...attempt.actions]);
  const [target, setTarget] = useState<Target>(null);
  const [locked, setLocked] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [hazard, setHazard] = useState<HazardEvent | null>(null);
  const [amountFor, setAmountFor] = useState<Affordance | null>(null);
  const [amount, setAmount] = useState(0);
  const [closeUp, setCloseUp] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<string | null>(null);
  const [panel, setPanel] = useState<'actions' | 'notebook' | 'guide' | 'learn'>('actions'); const def = attempt.assignmentId ? null : definitionOf({ id: attempt.experimentId });
  const [hintLevel, setHintLevelState] = useState<Record<string, number>>(() => attempt.hints ?? {});
  const hintsRef = useRef(hintLevel);
  const setHintLevel = (f: (m: Record<string, number>) => Record<string, number>) => { const next = f(hintsRef.current); hintsRef.current = next; setHintLevelState(next); persist(actionsRef.current); };
  const [quick, setQuick] = useState<RecordSuggestion | null>(null);
  const [findings, setFindings] = useState<Extract<EngineEvent, { kind: 'apparatus' }>['findings'] | null>(null);
  const toastId = useRef(0);
  const stateRef = useRef(state); stateRef.current = state;

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    // At most two notices on a phone (four on larger screens), so they never bury the 3D view.
    const keep = window.matchMedia?.('(max-width: 700px)').matches ? 1 : 3;
    const id = ++toastId.current; setToasts((t) => [...t.filter((x) => x.text !== text).slice(-keep), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 4200);
  }, []);

  // Scene lifecycle (three.js is loaded only when the lab opens).
  useEffect(() => {
    if (simple) return;
    let alive = true; let scene: LabScene | null = null;
    import('../three/LabScene').then(({ LabScene }) => {
      if (!alive || !hostRef.current) return;
      try {
        scene = new LabScene(hostRef.current, PACK, { onTarget: (t) => setTarget(t), onSelect: (t) => setTarget(t), onLockChange: setLocked, canDrag: (id) => dragRef.current.canDrag(id), onDrop: (id, t) => dragRef.current.onDrop(id, t), onControl: (a) => dragRef.current.onControl(a), onContextLost: () => setLoadError('Your device paused the 3D view to free memory. Your work is safe: carry on with the item list and action panel, or leave and resume the attempt to restart the 3D view.') });
        sceneRef.current = scene; scene.setState(stateRef.current);
      } catch (e) { setLoadError(e instanceof Error ? e.message : 'WebGL is not available on this device.'); }
    }).catch(() => setLoadError('The 3D laboratory could not be loaded. Check your connection and try again.'));
    return () => { alive = false; scene?.dispose(); sceneRef.current = null; };
  }, []);

  useEffect(() => { sceneRef.current?.setState(state); }, [state]);

  const persist = useCallback((actions: LabAction[]) => {
    const a: SavedAttempt = { ...attempt, actions, hints: hintsRef.current, savedAt: new Date().toISOString() };
    void saveAttempt(userId, a).then((ok) => setSaveFailed(!ok));
    return a;
  }, [attempt, userId]);

  const dispatch = useCallback((action: LabAction) => {
    if (action.type === 'read' && stateRef.current.instances[action.instrument]?.equipment === 'burette-50' && closeUp !== action.instrument) { setCloseUp(action.instrument); return; }
    const before = stateRef.current;
    const { state: next, events } = stepLab(PACK, before, action);
    actionsRef.current = [...actionsRef.current, action];
    stateRef.current = next; setState(next); persist(actionsRef.current);
    const sc = sceneRef.current;
    if (sc) {
      if (action.type === 'pour' || action.type === 'pipette-deliver' || action.type === 'add-indicator' || action.type === 'transfer-solid') sc.gesture('pour', before.held ?? '');
      if (action.type === 'swirl') sc.gesture('swirl', action.vessel);
      if (action.type === 'burette-drop' || action.type === 'burette-run') sc.gesture(action.type === 'burette-drop' ? 'drop' : 'run', action.burette);
    }
    const reading = events.find((e): e is { kind: 'measurement'; measurement: Measurement } => e.kind === 'measurement');
    if (reading) setQuick(suggestRecord(next.experimentId, next, reading.measurement));
    else if (action.type === 'record' || action.type === 'wait') setQuick(null);
    for (const e of events) {
      if (e.kind === 'refused') toast(e.reason, 'error');
      else if (e.kind === 'hazard') { if (e.severity === 'notice') toast(e.what, 'warn'); else setHazard(e); }
      else if (e.kind === 'observation') toast(e.text);
      else if (e.kind === 'measurement' && e.measurement.instrument.startsWith('balance')) toast(`The balance shows ${e.measurement.displayedValue.toFixed(2)} g. Record it in your notebook (N).`, 'ok');
      else if (e.kind === 'measurement' && e.measurement.quantity === 'pH') toast(`The pH meter shows ${e.measurement.displayedValue.toFixed(2)}.`, 'ok');
      else if (e.kind === 'measurement' && e.measurement.quantity === 'temperature') toast(`The thermometer reads ${e.measurement.displayedValue.toFixed(1)} °C.`, 'ok');
      else if (e.kind === 'reaction') toast(`Reaction in the flask: ${e.equation}`, 'ok');
      else if (e.kind === 'not-modelled') toast(e.message, 'warn');
      else if (e.kind === 'apparatus') { setFindings(e.findings); setPanel('actions'); }
    }
  }, [closeUp, persist, toast]);

  const list = useMemo(() => [...affordances(PACK, state, target), ...globalAffordances(state)], [state, target]);

  // Drag and drop in the 3D view. A drop is resolved to the same actions the action list offers:
  // pick the item up (if it is not already in hand), then place it with the drop target's placing
  // action (fit, stand on, put into, put down, return). When the target offers no placing action
  // (for example a beaker dropped on a flask, which means pouring), the item stays in hand and the
  // target is selected so the learner chooses what to do and how much. Nothing bypasses the engine.
  const PLACING = ['attach', 'put', 'return'];
  const dragRef = useRef<{ canDrag: (id: string) => boolean; onDrop: (id: string, t: Target) => void; onControl: (a: LabAction) => void }>({ canDrag: () => false, onDrop: () => {}, onControl: () => {} });
  dragRef.current.onControl = (a) => { if (!hazard && !closeUp && !amountFor) dispatch(a); }; // a knob or button worked by hand
  dragRef.current.canDrag = (id: string) => {
    const s = stateRef.current;
    if (s.held === id) return false;
    return !s.held && affordances(PACK, s, { kind: 'instance', id }).some((a) => a.id === 'take');
  };
  dragRef.current.onDrop = (id: string, t: Target) => {
    const s0 = stateRef.current; const inst = s0.instances[id]; if (!inst) return;
    const name = displayName(PACK, inst);
    if (!t) { toast(`Drop ${name} onto a bench position, the cupboard or another item.`, 'warn'); return; }
    const take: LabAction = { type: 'take', instance: id };
    const sim = stepLab(PACK, s0, take);
    const refusal = sim.events.find((e) => e.kind === 'refused');
    if (refusal && refusal.kind === 'refused') { toast(refusal.reason, 'error'); return; }
    const place = affordances(PACK, sim.state, t).find((a) => PLACING.includes(a.id) && !a.amount);
    dispatch(take);
    if (place) { dispatch(place.build(0)); setTarget(t); }
    else { setTarget(t); setPanel('actions'); toast(`You are holding ${name}. Choose what to do with it.`); }
  };

  const choose = useCallback((a: Affordance) => {
    if (a.amount) { setAmountFor(a); setAmount(a.amount.initial); return; }
    dispatch(a.build(0));
  }, [dispatch]);

  // Keyboard shortcuts: 1–9 choose an action, N notebook, G guide.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select') || amountFor || closeUp || hazard || inspecting) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && list[n - 1]) { e.preventDefault(); choose(list[n - 1]); }
      else if (e.key === 'n' || e.key === 'N') setPanel((p) => (p === 'notebook' ? 'actions' : 'notebook'));
      else if (e.key === 'g' || e.key === 'G') setPanel((p) => (p === 'guide' ? 'actions' : 'guide'));
      else if (e.key === 'f' || e.key === 'F' || e.key === 'Enter') { const p = list.find((x) => x.kind === 'primary') ?? list[0]; if (p && e.key !== 'Enter') choose(p); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [list, choose, amountFor, closeUp, hazard, inspecting]);

  const held = state.held ? state.instances[state.held] : null;
  const tInst = target?.kind === 'instance' ? state.instances[target.id] : null;
  const tView = tInst ? vesselView(PACK, state, tInst.id) : null;
  const targetLabel = target ? (tInst ? displayName(PACK, tInst) : target.kind === 'slot' ? `Bench position ${target.slot}` : 'Apparatus cupboard') : null;
  const steps = PROCEDURES[attempt.experimentId] ?? [];
  const stepDone = steps.map((s) => s.done(state, PACK));
  const current = stepDone.indexOf(false);
  // Grouped as the cupboard's shelves are, so an item is looked for in the same place in both.
  const shelves = (Object.keys(SHELF_NAME) as Shelf[]).map((k) => [SHELF_NAME[k], Object.values(state.instances).filter((i) => shelfOf(PACK.equipment[i.equipment], i.stock ? PACK.substances[i.stock] : undefined) === k && i.location.kind !== 'worn' && i.location.kind !== 'broken' && i.location.kind !== 'hand')] as const).filter(([, l]) => l.length > 0);

  const toReport = () => { const a = persist(actionsRef.current); onReport(a); };
  const restart = () => { if (!window.confirm('Start this experiment again? Your current attempt will be cleared.')) return; void clearAttempt(userId, attempt.experimentId); actionsRef.current = []; const s = createLab(PACK, attempt.experimentId, newSeed()); setState(s); attempt.seed = s.seed; attempt.actions = []; persist([]); };

  return <div className={`cl-lab${state.ppe.includes('goggles') ? ' goggles' : ''}`}>
    {saveFailed && <p className="cl-save-warning" role="alert">This device could not save your lab progress (storage may be full). Keep this page open, free some space, and continue: the next step will try again.</p>}
    <div className="cl-viewport" ref={hostRef}>
      {simple && <SimplifiedNotice />}
      {loadError && <div className="cl-fallback"><h2>3D view unavailable</h2><p>{loadError}</p><p>You can still work through the lab with the item list and action panel.</p></div>}
      {locked && <div className="cl-crosshair" aria-hidden />}
      <div className="cl-topbar">
        <button className="cl-chip" onClick={onExit}><ArrowLeft size={14} /> Exit</button>
        <span className="cl-exp-title">{exp.title}</span>
        <span className={`cl-chip ${state.ppe.includes('goggles') ? 'ok' : 'warn'}`}><ShieldAlert size={14} /> {state.ppe.length ? state.ppe.join(', ') : 'No PPE'}</span>
        {state.spills > 0 && <span className="cl-chip warn">Spill on bench</span>}
      </div>
      {targetLabel && <div className="cl-aim" role="status"><b>{targetLabel}</b>{tView && <span> · {tView.notModelled ?? `${tView.observation}${tView.volumeMl > 0 && !tInst?.stock ? ` · about ${tView.volumeMl < 10 ? tView.volumeMl.toFixed(1) : Math.round(tView.volumeMl)} mL` : ''}`}</span>}</div>}
      <div className="cl-held"><Hand size={14} /> {held ? displayName(PACK, held) : 'Hands empty'}{held?.pipetteLoaded ? ' (filled to the mark)' : ''}</div>
      <div className="cl-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`cl-toast ${t.tone}`}>{t.text}</div>)}</div>
    </div>

    <aside className="cl-panel" aria-label="Laboratory controls">
      <div className="cl-tabs" role="tablist">
        <button role="tab" aria-selected={panel === 'actions'} className={panel === 'actions' ? 'active' : ''} onClick={() => setPanel('actions')}><Hand size={14} /> Actions</button>
        {steps.length > 0 && <button role="tab" aria-selected={panel === 'guide'} className={panel === 'guide' ? 'active' : ''} onClick={() => setPanel('guide')}><Lightbulb size={14} /> Guide</button>}
        <button role="tab" aria-selected={panel === 'notebook'} className={panel === 'notebook' ? 'active' : ''} onClick={() => setPanel('notebook')}><BookOpen size={14} /> Notebook</button>
        {def && <button role="tab" aria-selected={panel === 'learn'} className={panel === 'learn' ? 'active' : ''} onClick={() => setPanel('learn')}><GraduationCap size={14} /> Tutor</button>}
      </div>

      {panel === 'actions' && <div className="cl-panel-body">
        <label className="cl-field">Go to item
          <select value={tInst?.id ?? ''} onChange={(e) => { const id = e.target.value; if (!id) return; sceneRef.current?.lookAt(id); setTarget({ kind: 'instance', id }); }}>
            <option value="">Choose an item…</option>
            {shelves.map(([name, list]) => <optgroup key={name} label={name}>{list.map((i) => <option key={i.id} value={i.id}>{displayName(PACK, i)}{i.location.kind === 'storage' ? ' (cupboard)' : ''}</option>)}</optgroup>)}
          </select>
        </label>
        {tInst && <button className="text-button cl-inspect-open" onClick={() => setInspecting(tInst.id)}>Inspect {displayName(PACK, tInst)}: turn it to look closely</button>}
        {held && <label className="cl-field">Put down at
          <select value="" onChange={(e) => { const v = e.target.value; if (!v) return; if (v === 'storage') dispatch({ type: 'return' }); else dispatch({ type: 'put', slot: v }); }}>
            <option value="">Choose a place…</option>{['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8'].map((s) => <option key={s} value={s}>Bench {s}</option>)}<option value="storage">Back in the cupboard</option>
          </select></label>}
        {quick && <QuickRecord s={quick} onRecord={(key, value) => { dispatch({ type: 'record', key, value }); toast(`Recorded ${value} ${quick.unit} in your notebook.`, 'ok'); }} onDismiss={() => setQuick(null)} />}
        <ol className="cl-actions">
          {list.map((a, i) => <li key={a.id + i}><button className={a.kind === 'primary' ? 'primary' : ''} onClick={() => choose(a)}><kbd>{i < 9 ? i + 1 : ''}</kbd>{a.label}{a.amount ? '…' : ''}</button></li>)}
          {list.length === 0 && <li className="cl-empty">Look at an item, a bench position or the cupboard to see what you can do.</li>}
        </ol>
        {findings && <div className="cl-findings"><h3>Apparatus check <button className="icon-button" onClick={() => setFindings(null)} aria-label="Close"><X size={14} /></button></h3>
          {findings.length === 0 ? <p className="ok"><Check size={14} /> Everything needed is in place.</p> : findings.map((f) => <Finding key={f.code} f={f} />)}</div>}
        <div className="cl-panel-foot">{!attempt.assignmentId && <button className="text-button" onClick={restart}><RotateCcw size={13} /> Restart</button>}{exp.mode === 'guided' && <button style={{ marginLeft: 'auto' }} className="button button-dark small" onClick={toReport}>Write up results</button>}</div>
      </div>}

      {panel === 'guide' && <div className="cl-panel-body">
        <ol className="cl-steps">{steps.map((s, i) => { const lvl = hintLevel[s.id] ?? 0; return <li key={s.id} className={stepDone[i] ? 'done' : i === current ? 'current' : ''}>
          <span className="cl-step-mark">{stepDone[i] ? <Check size={13} /> : i + 1}</span>
          <div><strong>{s.title}</strong>
            {i === current && <>{s.hints.slice(0, lvl).map((h, k) => <p key={k} className="cl-hint"><Lightbulb size={12} /> {h}</p>)}
              {lvl < (attempt.hintPolicy === 'none' ? 0 : attempt.hintPolicy === 'limited' ? 2 : 4) && <button className="text-button" onClick={() => setHintLevel((m) => ({ ...m, [s.id]: lvl + 1 }))}><HelpCircle size={13} /> {lvl === 0 ? 'I need a hint' : lvl === 3 ? 'Show me exactly what to do' : 'More help'}</button>}</>}
          </div></li>; })}</ol>
        <p className="tiny">Hints are recorded with your attempt so your educator can see where you needed help.</p>
      </div>}

      {panel === 'learn' && def && <Suspense fallback={<p className="tiny cl-panel-body" role="status">Opening the tutor…</p>}><SciencePanel id={attempt.experimentId} def={def} cards={chemCoach(attempt.experimentId, state)} sheet={() => factSheet(state, [], false)} /></Suspense>}
      {panel === 'notebook' && <Notebook state={state} expId={attempt.experimentId} onRecord={(key, value, corrects) => dispatch({ type: 'record', key, value, corrects })} onObserve={(text) => dispatch({ type: 'observe', text })} />}
    </aside>

    {amountFor?.amount && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={amountFor.label}>
      <form className="cl-dialog" onSubmit={(e) => { e.preventDefault(); const a = amountFor; setAmountFor(null); dispatch(a.build(amount)); }}>
        <h2>{amountFor.label}</h2>
        <label className="cl-field">{amountFor.amount.label} ({amountFor.amount.unit})
          <input type="number" autoFocus min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          <input type="range" min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-hidden />
        </label>
        <div className="cl-actions-row"><button type="button" className="button" onClick={() => setAmountFor(null)}>Cancel</button><button className="button button-dark">Do it</button></div>
      </form></div>}

    {inspecting && state.instances[inspecting] && <InspectDialog pack={PACK} inst={state.instances[inspecting]} observation={vesselView(PACK, state, inspecting)?.notModelled ?? vesselView(PACK, state, inspecting)?.observation} simple={simple} onClose={() => setInspecting(null)} />}
    {closeUp && <MeniscusCloseUp level={buretteLevel(PACK, state, closeUp) ?? 50} colour={vesselView(PACK, state, closeUp)?.colour} onCancel={() => setCloseUp(null)} onRead={(eyeOffset) => { const id = closeUp; dispatch({ type: 'read', instrument: id, eyeOffset }); setCloseUp(null); }} />}

    {hazard && <div className="modal-backdrop" role="alertdialog" aria-modal="true" aria-labelledby="cl-hz-title">
      <div className={`cl-dialog hazard ${hazard.severity}`}>
        <h2 id="cl-hz-title"><ShieldAlert size={18} /> {hazard.severity === 'stop' ? 'Stop: safety incident' : 'Safety warning'}</h2>
        <p><b>What happened.</b> {hazard.what}</p><p><b>Principle.</b> {hazard.principle}</p><p><b>Why it matters.</b> {hazard.why}</p>
        <p><b>What to do instead.</b> {hazard.shouldHave}</p><p><b>How to recognise it next time.</b> {hazard.recognise}</p>
        <div className="cl-actions-row"><button className="button button-dark" autoFocus onClick={() => setHazard(null)}>I understand</button></div>
      </div></div>}
  </div>;
}

function QuickRecord({ s, onRecord, onDismiss }: { s: RecordSuggestion; onRecord: (key: string, value: number) => void; onDismiss: () => void }) {
  const [key, setKey] = useState(s.key);
  useEffect(() => setKey(s.key), [s.key, s.value]);
  const label = s.options.find((o) => o.key === key)?.label ?? s.label;
  return <div className="cl-quick" role="region" aria-label="Record this reading">
    <p><b>{s.value} {s.unit}</b> <span>just read from the instrument</span></p>
    <label className="cl-field">Notebook slot
      <select value={key} onChange={(e) => setKey(e.target.value)}>{s.options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
    </label>
    <div className="cl-actions-row"><button type="button" className="text-button" onClick={onDismiss}>Not now</button><button type="button" className="button button-dark small" onClick={() => onRecord(key, s.value)}>Record as “{label}”</button></div>
  </div>;
}

function Finding({ f }: { f: { code: string; severity: string; message: string; hint: string; reveal: string } }) {
  const [lvl, setLvl] = useState(0);
  return <div className={`cl-finding ${f.severity}`}><p>{f.message}</p>{lvl >= 1 && <p className="cl-hint">{f.hint}</p>}{lvl >= 2 && <p className="cl-hint"><b>{f.reveal}</b></p>}
    {lvl < 2 && <button className="text-button" onClick={() => setLvl(lvl + 1)}>{lvl === 0 ? 'Hint' : 'Show the fix'}</button>}</div>;
}

function Notebook({ state, expId, onRecord, onObserve }: { state: LabState; expId: string; onRecord: (k: string, v: number, corrects?: number) => void; onObserve: (t: string) => void }) {
  const exp = EXPERIMENTS[expId];
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [obs, setObs] = useState('');
  const byKey = (k: string) => state.records.filter((r) => r.key === k);
  const groups = [...new Set(exp.dataKeys.map((d) => d.group ?? ''))];
  const titres = titresFromRecords(state);
  const graph = graphFor(expId, state);
  const [showAll, setShowAll] = useState<Record<string, boolean>>({});
  // Long time series (e.g. 25 heating-curve slots): show what is recorded plus the next two slots.
  const visible = (g: string) => {
    const keys = exp.dataKeys.filter((d) => (d.group ?? '') === g);
    if (keys.length <= 8 || showAll[g]) return { keys, hidden: 0 };
    const firstEmpty = keys.findIndex((d) => byKey(d.key).length === 0);
    const keep = keys.filter((d, i) => byKey(d.key).length > 0 || (firstEmpty >= 0 && i >= firstEmpty && i < firstEmpty + 2));
    return { keys: keep, hidden: keys.length - keep.length };
  };
  return <div className="cl-panel-body cl-notebook">
    {graph && <DataGraph spec={graph} />}
    <p className="tiny">Raw readings are permanent. If you made a mistake, record a correction: both values are kept.</p>
    {groups.map((g) => { const vis = visible(g); return <fieldset key={g}><legend>{g || 'Data'}</legend>
      {vis.keys.map((d) => { const rec = byKey(d.key); const last = rec[rec.length - 1]; return <div key={d.key} className="cl-record">
        <span className="cl-record-label">{d.label}{d.unit ? ` (${d.unit})` : ''}</span>
        {rec.map((r, i) => <span key={r.seq} className={i < rec.length - 1 ? 'struck' : 'value'}>{r.value}</span>)}
        <form onSubmit={(e) => { e.preventDefault(); const v = Number(drafts[d.key]); if (drafts[d.key] === undefined || drafts[d.key] === '' || !Number.isFinite(v)) return; onRecord(d.key, v, last?.seq); setDrafts((x) => ({ ...x, [d.key]: '' })); }}>
          <input inputMode="decimal" aria-label={d.label} placeholder={last ? 'Correction' : 'Value'} value={drafts[d.key] ?? ''} onChange={(e) => setDrafts((x) => ({ ...x, [d.key]: e.target.value }))} />
          <button className="text-button">{last ? 'Correct' : 'Record'}</button>
        </form></div>; })}
      {vis.hidden > 0 && <button type="button" className="text-button" onClick={() => setShowAll((m) => ({ ...m, [g]: true }))}>Show all time slots ({vis.hidden} more)</button>}
    </fieldset>; })}
    {titres.length > 0 && <table className="cl-table"><thead><tr><th>Titration</th><th>Initial</th><th>Final</th><th>Titre</th></tr></thead><tbody>{titres.map((t) => <tr key={t.n}><td>{t.n}</td><td>{t.initial?.toFixed(2) ?? '–'}</td><td>{t.final?.toFixed(2) ?? '–'}</td><td>{t.titre?.toFixed(2) ?? '–'}</td></tr>)}</tbody></table>}
    <fieldset><legend>Observations</legend>
      <ul className="cl-obs">{state.observations.slice(-12).map((o, i) => <li key={i} className={o.author}>{o.author === 'learner' ? 'You: ' : ''}{o.text}</li>)}</ul>
      <form onSubmit={(e) => { e.preventDefault(); if (obs.trim()) { onObserve(obs); setObs(''); } }}><textarea rows={2} value={obs} onChange={(e) => setObs(e.target.value)} placeholder="What do you see?" aria-label="Write an observation" /><button className="text-button">Add observation</button></form>
    </fieldset>
    <fieldset><legend>Instrument log</legend><ul className="cl-obs">{state.measurements.slice(-8).map((m) => <li key={m.id}>{m.quantity}: read at step {m.seq}{m.instrument.startsWith('burette') ? ' (read the scale in the close-up)' : `: ${m.displayedValue} ${m.unit}`}</li>)}</ul></fieldset>
  </div>;
}

// ---------------------------------------------------------------------------
function Report({ userId, attempt, onBack, onDone, onChange }: { userId: string; attempt: SavedAttempt; onBack: () => void; onDone: () => void; onChange: (a: SavedAttempt) => void }) {
  const exp = EXPERIMENTS[attempt.experimentId];
  const state = useMemo(() => replay(PACK, attempt.experimentId, attempt.seed, attempt.actions).state, [attempt]);
  const [calcs, setCalcs] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(attempt.calcs).map(([k, v]) => [k, v === null ? '' : String(v)])));
  const [conclusion, setConclusion] = useState(attempt.conclusion);
  const parsed = Object.fromEntries(Object.entries(calcs).map(([k, v]) => [k, v === '' || !Number.isFinite(Number(v)) ? null : Number(v)]));
  const checks = checkCalculations(attempt.experimentId, state, parsed);
  const rubric = autoRubric(PACK, state, exp.rubric, checks);
  const submitted = !!attempt.submittedAt;
  const ideal = idealResults(PACK, state);
  const titres = titresFromRecords(state);

  const [sync, setSync] = useState<{ kind: string; message: string } | null>(attempt.serverStatus ? { kind: attempt.serverStatus, message: attempt.serverStatus === 'verified' ? 'Verified by the server.' : 'The server could not verify this attempt.' } : null);
  const [syncing, setSyncing] = useState(false);
  const verify = async (a: SavedAttempt) => {
    setSyncing(true);
    try { const r = await submitForVerification(userId, a); setSync({ kind: r.kind, message: r.message }); onChange(r.attempt); } finally { setSyncing(false); }
  };
  const save = (submit: boolean) => {
    const a: SavedAttempt = { ...attempt, calcs: parsed, conclusion, savedAt: new Date().toISOString(), ...(submit ? { submittedAt: new Date().toISOString() } : {}) };
    void saveAttempt(userId, a).then((ok) => { if (!ok) setSync({ kind: 'error', message: 'This device could not save your report (storage may be full). Keep this page open and try again.' }); });
    onChange(a);
    if (submit) void verify(a);
  };
  const auto = rubric.filter((r) => r.awarded !== null); const autoMax = auto.reduce((s, r) => s + r.marks, 0); const autoGot = auto.reduce((s, r) => s + (r.awarded ?? 0), 0);

  return <section className="cl-page cl-report">
    <button className="text-button" onClick={onBack} disabled={submitted}><ArrowLeft size={14} /> Back to the bench</button>
    <h1 className="cl-title">Report: {exp.title}</h1>
    <DraftNotice />
    <h2>Results</h2>
    {graphFor(attempt.experimentId, state) && <DataGraph spec={graphFor(attempt.experimentId, state)!} />}
    <table className="cl-table"><thead><tr><th>Quantity</th><th>Recorded</th></tr></thead><tbody>
      {exp.dataKeys.filter((d) => !d.key.startsWith('titre-')).map((d) => { const v = state.records.filter((r) => r.key === d.key).pop()?.value; return <tr key={d.key}><td>{d.label} ({d.unit})</td><td>{v ?? '–'}</td></tr>; })}
    </tbody></table>
    {titres.length > 0 && <table className="cl-table"><thead><tr><th>Titration</th><th>Initial / mL</th><th>Final / mL</th><th>Titre / mL</th></tr></thead><tbody>{titres.map((t) => <tr key={t.n}><td>{t.n}</td><td>{t.initial?.toFixed(2) ?? '–'}</td><td>{t.final?.toFixed(2) ?? '–'}</td><td>{t.titre?.toFixed(2) ?? '–'}</td></tr>)}</tbody></table>}
    <h2>Calculations</h2>
    <div className="cl-calcs">{(CALC_FIELDS[attempt.experimentId] ?? []).map((f) => { const c = checks.find((x) => x.field === f.key); return <div key={f.key} className="cl-calc">
      <label className="cl-field">{f.label} ({f.unit})<input inputMode="decimal" disabled={submitted} value={calcs[f.key] ?? ''} onChange={(e) => setCalcs((x) => ({ ...x, [f.key]: e.target.value }))} /></label>
      {submitted && c && <p className={c.ok ? 'ok' : 'bad'}>{c.ok === null ? 'Not answered.' : c.ok ? 'Correct from your data.' : 'Not consistent with your data.'} <span className="tiny">{c.working}</span></p>}
    </div>; })}</div>
    <h2>Conclusion and sources of error</h2>
    <textarea className="cl-conclusion" rows={5} disabled={submitted} value={conclusion} onChange={(e) => setConclusion(e.target.value)} placeholder={TITRATION_IDS.has(attempt.experimentId) ? "State your result, justify your indicator choice and explain how each source of error would affect it." : "State your result, explain it with the theory, and explain how each source of error would affect it."} />
    {!submitted ? <div className="cl-actions-row"><button className="button" onClick={() => save(false)}>Save draft</button><button className="button button-dark" onClick={() => { if (window.confirm('Submit this report? You will not be able to change it.')) save(true); }}>Submit report</button></div>
      : <>
        <div className={`cl-sync ${sync?.kind ?? 'local'}`} role="status">{syncing ? 'Sending your experiment to be verified…' : sync ? sync.message : 'Saved on this device.'}
          {!syncing && (!sync || sync.kind === 'local') && <button className="text-button" onClick={() => void verify(attempt)}>Try verification again</button>}</div>
        <h2>Feedback</h2>
        <p className="muted">Automatically checked: {autoGot} / {autoMax} marks. Remaining criteria are marked by your educator.</p>
        <table className="cl-table"><thead><tr><th>Criterion</th><th>Marks</th><th>Evidence</th></tr></thead><tbody>{rubric.map((r) => <tr key={r.id}><td>{r.description}</td><td>{r.awarded === null ? `– / ${r.marks}` : `${r.awarded} / ${r.marks}`}</td><td>{r.evidence}</td></tr>)}</tbody></table>
        <h2>How close were you?</h2>
        <table className="cl-table"><tbody>{Object.entries(ideal.values).map(([k, v]) => <tr key={k}><td>{k}</td><td>{Number(v.toPrecision(5))}</td></tr>)}</tbody></table>
        {ideal.notes.map((n) => <p key={n} className="tiny">{n}</p>)}
        {Object.keys(state.hidden).length > 0 && <p className="tiny">The hidden values were set randomly for this attempt within a realistic range, so they cannot be copied from another learner.</p>}
        <Suspense fallback={<p className="tiny" role="status">Opening your notebook…</p>}><FullNotebook attempt={attempt} /></Suspense>
        <ExplainBox state={state} checks={checks} />
        <div className="cl-actions-row"><button className="button button-dark" onClick={onDone}>Finish</button></div>
      </>}
  </section>;
}

function ExplainBox({ state, checks }: { state: LabState; checks: CalcCheck[] }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<ExplainOutcome | null>(null);
  const [showSheet, setShowSheet] = useState(false);
  const sheet = useMemo(() => factSheet(state, checks, true), [state, checks]);
  const ask = async (e: React.FormEvent) => { e.preventDefault(); if (!q.trim() || busy) return; setBusy(true); setOut(null); try { setOut(await askExplain(sheet, q)); } finally { setBusy(false); } };
  return <section className="cl-explain" aria-labelledby="cl-explain-h">
    <h2 id="cl-explain-h">Ask about your results</h2>
    <p className="tiny">The AI only sees the facts the simulation produced for this attempt (no name or class). It explains them; it cannot change your results or marks.</p>
    <form onSubmit={ask}>
      <label className="cl-field">Your question<textarea rows={2} maxLength={QUESTION_LIMIT} value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: why was my value lower than the model value?" /></label>
      <div className="cl-actions-row"><button type="button" className="text-button" onClick={() => setShowSheet((v) => !v)} aria-expanded={showSheet}>{showSheet ? 'Hide' : 'Show'} what is sent</button><button className="button" disabled={busy || !q.trim()}>{busy ? 'Asking…' : 'Explain'}</button></div>
    </form>
    {showSheet && <pre className="cl-sheet">{sheet}</pre>}
    <div role="status" aria-live="polite">{out && (out.ok ? <div className="cl-answer"><p style={{ whiteSpace: 'pre-wrap' }}>{out.answer}</p><p className="tiny">{out.disclaimer}</p></div> : <p className="cl-draft">{out.message}</p>)}</div>
  </section>;
}
