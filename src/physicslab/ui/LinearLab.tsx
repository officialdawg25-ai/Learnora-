// The laboratory and report screens for PhysicsLab experiments analysed with a straight-line graph
// (PL-02 onwards). Everything specific to an experiment comes from its
// definition (see learning/experiment.ts); the layout and behaviour match the pendulum's screens.

import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, GraduationCap, HelpCircle, Hand, Lightbulb, RotateCcw } from 'lucide-react';
import type { LMeasurement } from '../engine/common';
import { latestOf } from '../engine/common';
import { replayWith, type AnyLinearExperiment, type LAct, type PhysicsSceneLike, type QuickRecord } from '../learning/experiment';
import { savePAttempt, type PAttempt, type Sent } from '../learning/store';
import { ASSESS_RULES, CHALLENGE_RULES, challengeOutcome } from '../learning/challenge';
import { nextLead, socketName, type Socket } from '../engine/circuit';
import { CircuitView, SocketBoard } from './CircuitPanel';
import { FreeBodies, MotionView, PredictForm } from './MotionPanel';
import { rich } from './rich';
import { definitionOf } from '../learning/definitions';
import { patternOf } from '../learning/investigate';
import { coach, scienceSheet, seriesPoints } from '../learning/tutor';
import { MotionClock } from './motionClock';
import { DataGraph } from '../../chemlab/ui/DataGraph';
import { SimplifiedNotice } from '../../science/notices';
import { effectiveQuality } from '../../science/quality';
import { isInteractiveStage, type InteractiveStage } from '../../science/stage/Stage';
import { emptyHud, StageHud, stageKeys, type HudState } from '../../science/stage/StageHud';

const LevelsPanel = lazy(() => import('./LevelsPanel')), SciencePanel = lazy(() => import('../../science/SciencePanel')), PlanView = lazy(() => import('./PlanForm').then((m) => ({ default: m.PlanView }))), Evaluate = lazy(() => import('./PlanForm').then((m) => ({ default: m.Evaluate }))), Uncertainty = lazy(() => import('../../science/Uncertainty')), FullNotebook = lazy(() => import('../../science/FullNotebook'));
interface Toast { id: number; text: string; tone: 'info' | 'warn' | 'error' | 'ok' }
type Props = { exp: AnyLinearExperiment; userId: string; attempt: PAttempt<unknown> };

/** What a practical set by a teacher adds to the bench: asking for help, and saying how far the learner is. */
export interface SchoolLink { help: boolean; ask: (on: boolean) => void; progress: (p: { steps: number; readings: number; hints: number }) => void }
export function LinearLab({ exp, userId, attempt, tries, school, demo, onExit, onReport }: Props & { school?: SchoolLink; /** Shown to a whole class: larger, and nothing is kept. */ demo?: boolean; /** Which attempt at this practical this is. */ tries?: number; onExit: () => void; onReport: (a: PAttempt<unknown>) => void }) {
  const [state, setState] = useState(() => replayWith(exp, attempt.seed, attempt.actions));
  const stateRef = useRef(state); stateRef.current = state;
  const actionsRef = useRef<unknown[]>(attempt.actions);
  const assess = attempt.mode === 'assess', challenge = attempt.mode === 'challenge' || assess, study = attempt.mode === 'investigate', alone = challenge || study, def = definitionOf(exp);
  const [panel, setPanel] = useState<'actions' | 'guide' | 'notebook' | 'learn'>('actions');
  const [toasts, setToasts] = useState<Toast[]>([]); const toastId = useRef(0);
  const [amountFor, setAmountFor] = useState<LAct<unknown> | null>(null); const [amount, setAmount] = useState(0);
  const [quick, setQuick] = useState<QuickRecord | null>(null);
  const [hints, setHints] = useState<Record<string, number>>(attempt.hints ?? {});
  const [saveFailed, setSaveFailed] = useState(false); const [loadError, setLoadError] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement>(null); const sceneRef = useRef<PhysicsSceneLike<unknown> | null>(null);
  // Interactive stage scenes (PL-05 onwards) report selection, hover and runs; others leave these unused.
  const [stage, setStage] = useState<InteractiveStage | null>(null); const [hud, setHud] = useState<HudState>(emptyHud);
  const [sceneReady, setSceneReady] = useState(false);
  const actByIdRef = useRef<(id: string, v?: number) => void>(() => undefined);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const keep = window.matchMedia?.('(max-width: 700px)').matches ? 1 : 3;
    const id = ++toastId.current; setToasts((t) => [...t.filter((x) => x.text !== text).slice(-keep), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 4500);
  }, []);

  const levels = exp.levels?.(state); const [Panel] = useState(() => (exp.panel ? lazy(exp.panel) : null));
  const [simple] = useState(() => effectiveQuality() === 'simple');
  useEffect(() => {
    if (simple) return;
    let alive = true; let scene: PhysicsSceneLike<unknown> | null = null;
    exp.loadScene().then((Scene) => {
      if (!alive || !hostRef.current) return;
      try {
        scene = new Scene(hostRef.current, () => setLoadError('Your device paused the 3D view to free memory. Your work is safe: carry on with the action panel.')); sceneRef.current = scene;
        if (isInteractiveStage(scene)) {
          const st = scene; setStage(st);
          st.bindUi({ select: (i) => setHud((h) => ({ ...h, selected: i })), hover: (x) => setHud((h) => ({ ...h, hover: x })), walk: (on) => setHud((h) => h.walking === on ? h : { ...h, walking: on }), run: (r) => { setHud((h) => ({ ...h, run: r })); if (r === 'idle') flushHeld(); }, act: (id, v) => actByIdRef.current(id, v), say: (t) => toast(t, 'warn'), revealed: () => flushHeld() });
          stageRef.current = st;
        }
        scene.setState(stateRef.current); setSceneReady(true);
      }
      catch (e) { setLoadError(e instanceof Error ? e.message : 'WebGL is not available on this device.'); }
    }).catch(() => setLoadError('The 3D laboratory could not be loaded. Check your connection and try again.'));
    return () => { alive = false; scene?.dispose(); sceneRef.current = null; stageRef.current = null; flushHeld(); setStage(null); setHud(emptyHud); setSceneReady(false); };
  }, [exp, simple, toast]);
  useEffect(() => { sceneRef.current?.setState(state); }, [state]);
  // The last run, on one clock for the motion viewer and the bench. A run made now plays; one restored waits.
  const [clock] = useState(() => new MotionClock(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)); const fresh = useRef(false);
  const motion = useMemo(() => exp.motion?.(state) ?? null, [exp, state]);
  useEffect(() => { clock.load(motion, fresh.current); fresh.current = true; }, [clock, motion]);
  useEffect(() => { const show = () => sceneRef.current?.follow?.(clock.motion, clock.t); const off = clock.on(show); show(); return off; }, [clock, sceneReady, state]);
  useEffect(() => () => clock.dispose(), [clock]);

  const persist = useCallback((actions: unknown[], h = hints) => {
    const a: PAttempt<unknown> = { ...attempt, actions, hints: h, savedAt: new Date().toISOString() };
    if (!demo) void savePAttempt(userId, a).then((ok) => setSaveFailed(!ok)); return a;
  }, [attempt, userId, hints, demo]);

  const stageRef = useRef<InteractiveStage | null>(null); const heldRef = useRef<(() => void) | null>(null);
  const flushHeld = () => { const f = heldRef.current; heldRef.current = null; f?.(); };
  const dispatch = useCallback((actions: unknown[]) => {
    let s = stateRef.current; const readings: LMeasurement[] = []; const said: string[] = [];
    for (const action of actions) {
      const { state: next, events } = exp.step(s, action); s = next;
      for (const e of events) {
        if (e.kind === 'refused') toast(e.reason, 'error');
        else if (e.kind === 'notice') toast(e.text, 'warn');
        else if (e.kind === 'observation') toast(e.text);
        else { readings.push(e.measurement); said.push(exp.describe(e.measurement)); }
      }
    }
    if (exp.wiring && !exp.wiring.off(s) && heldEnd.current) hold(null);
    actionsRef.current = [...actionsRef.current, ...actions]; stateRef.current = s; setState(s); persist(actionsRef.current);
    const show = () => { said.forEach((t) => toast(t, 'ok')); setQuick(readings.length ? exp.quick(s, readings) : null); };
    // On the 3D stage the reading appears on the data logger once the car has passed the second gate;
    // the screen announces it then too, not before the run has shown it.
    flushHeld(); if (readings.length && stageRef.current?.holdsReadings?.()) heldRef.current = show; else show();
  }, [exp, persist, toast]);

  // A lead being plugged in: its first end, chosen on the bench or in the panel.
  const [held, setHeld] = useState<Socket | null>(null); const heldEnd = useRef<Socket | null>(null);
  const hold = (k: Socket | null) => { heldEnd.current = k; setHeld(k); (sceneRef.current as { hold?: (k: Socket | null) => void } | null)?.hold?.(k); };
  const tapSocket = (k: Socket) => {
    const w = exp.wiring; if (!w) return; if (!w.off(stateRef.current)) { toast('Switch off before you change the wiring.', 'warn'); return; }
    const from = heldEnd.current; if (!from) { hold(k); return; } hold(null); if (from !== k) dispatch([{ type: 'plug', a: from, b: k }]);
  };
  const list = useMemo(() => exp.actions(state) as LAct<unknown>[], [exp, state]);
  const choose = (a: LAct<unknown>) => { if (a.amount) { setAmountFor(a); setAmount(a.amount.initial); } else dispatch([a.build(0)]); };
  // An object's action on the 3D stage runs the same experiment action as the panel button.
  actByIdRef.current = (id, v) => {
    if (id.startsWith('socket:')) { tapSocket(id.slice(7)); return; } if (id === 'drop-lead') { hold(null); return; }
    if (id.startsWith('tap:')) { const a = exp.tap?.(id.slice(4)); if (a) dispatch([a]); return; }
    if (id.startsWith('unplug:')) { hold(null); dispatch([{ type: 'unplug', id: Number(id.slice(7)) }]); return; }
    const a = (exp.actions(stateRef.current) as LAct<unknown>[]).find((x) => x.id === id);
    if (!a) { toast('That cannot be done right now.', 'warn'); return; }
    if (a.amount && v === undefined) choose(a); else dispatch([a.build(v ?? 0)]);
  };
  // Keyboard shortcuts: 1–9 choose an action, N notebook, G guide (as in ChemLab).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select, [role=dialog]') || amountFor || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape' && heldEnd.current) { hold(null); return; }
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && list[n - 1]) { e.preventDefault(); choose(list[n - 1]); }
      else if (e.key === 'n' || e.key === 'N') setPanel((p) => (p === 'notebook' ? 'actions' : 'notebook'));
      else if (e.key === 'g' || e.key === 'G') setPanel((p) => (p === 'guide' ? 'actions' : 'guide'));
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  const stepDone = exp.steps.map((s) => s.done(state)); const current = stepDone.indexOf(false);
  const far = { steps: stepDone.filter(Boolean).length, readings: (state.measurements as unknown[]).length, hints: Object.values(hints).reduce((n, v) => n + v, 0) }, farKey = Object.values(far).join();
  const tell = useRef(school?.progress); tell.current = school?.progress; useEffect(() => { tell.current?.(far); }, [farKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const restart = () => { if (!window.confirm('Start this experiment again? Your current attempt will be cleared.')) return; const first = [...(exp.opening ?? [])]; actionsRef.current = first; const s = replayWith(exp, attempt.seed, first); hold(null); stateRef.current = s; setState(s); setQuick(null); persist(first); };
  const st = exp.status(state);
  // The tutor can show where the next lead goes: worked out from the leads on the bench and one correct circuit.
  const aim = exp.wiring?.target?.(state), lead = !alone && aim && exp.wiring!.off(state) ? nextLead(aim, exp.wiring!.leads(state)) : null, leadKey = lead ? `${lead.do}${lead.a}${lead.b}` : '';
  const [pointed, setPointed] = useState(''); const pointer = () => sceneRef.current as { point?: (p: [Socket, Socket] | null) => void } | null;
  useEffect(() => { if (pointed && pointed !== leadKey) { setPointed(''); pointer()?.point?.(null); } }, [pointed, leadKey]);
  const where = lead ? { text: pointed === leadKey ? `${lead.do === 'plug' ? 'Join' : 'Take out the lead between'} ${socketName(lead.a)} and ${socketName(lead.b)}. Both sockets are ringed on the bench.` : lead.do === 'plug' ? 'The tutor can ring the next two sockets to join.' : 'One lead joins two points that should stay apart.', show: () => { setPointed(leadKey); pointer()?.point?.([lead.a, lead.b]); } } : null;

  return <div className={`cl-lab pl-lab${demo ? ' pl-demo' : ''}`}>
    {saveFailed && <p className="cl-save-warning" role="alert">This device could not save your lab progress (storage may be full). Keep this page open; the next step will try again.</p>}
    <div className={`cl-viewport${stage ? ' stage-view' : ''}`} ref={hostRef} tabIndex={stage ? 0 : undefined} aria-label={stage ? `${exp.title}: 3D laboratory. W, A, S and D walk about the room and 0 goes back to the bench. Arrow keys look around, plus and minus zoom, square brackets move between apparatus, Enter looks closely, Escape clears the selection.` : undefined}
      onKeyDown={stage ? (e) => { if (e.target === e.currentTarget) stageKeys(stage, e, hud.selected?.id ?? null); } : undefined}>
      {simple && <SimplifiedNotice />}
      {!simple && !sceneReady && !loadError && <div className="stage-loading" role="status"><span />Setting up the bench…</div>}
      {stage && <StageHud stage={stage} hud={hud} onAct={(id) => actByIdRef.current(id)} busyReason="Wait for the run to finish, or return the car" />}
      {loadError && <div className="cl-fallback"><h2>3D view unavailable</h2><p>{loadError}</p><p>You can still work through the experiment with the action panel.</p></div>}
      <div className="cl-topbar"><button className="cl-chip" onClick={onExit}><ArrowLeft size={14} /> Exit</button><span className="cl-exp-title">{exp.title}</span></div>
      <div className="cl-aim" role="status">{held ? <><b>Lead from {socketName(held)}</b><span> · now choose the socket for the other end</span></> : <><b>{st.name}</b><span>{st.text}</span></>}</div>
      <div className="cl-toasts" aria-live="polite">{toasts.map((t) => <div key={t.id} className={`cl-toast ${t.tone}`}>{t.text}</div>)}</div>
    </div>
    <aside className="cl-panel" aria-label="Laboratory controls">
      <div className="cl-tabs" role="tablist">
        <button role="tab" aria-selected={panel === 'actions'} className={panel === 'actions' ? 'active' : ''} onClick={() => setPanel('actions')}><Hand size={14} /> Actions</button>
        <button role="tab" aria-selected={panel === 'guide'} className={panel === 'guide' ? 'active' : ''} onClick={() => setPanel('guide')}><Lightbulb size={14} /> {assess ? 'Rules' : challenge ? 'Challenge' : study ? 'Plan' : 'Guide'}</button>
        <button role="tab" aria-selected={panel === 'notebook'} className={panel === 'notebook' ? 'active' : ''} onClick={() => setPanel('notebook')}><BookOpen size={14} /> Notebook</button>
        {!challenge && def && <button role="tab" aria-selected={panel === 'learn'} className={panel === 'learn' ? 'active' : ''} onClick={() => setPanel('learn')}><GraduationCap size={14} /> Tutor</button>}
      </div>
      {panel === 'actions' && <div className="cl-panel-body">
        {quick && !alone && <div className="cl-quick" role="region" aria-label="Record this reading">
          <p><b>{quick.summary}</b></p>
          <div className="cl-actions-row"><button className="button button-dark small" onClick={() => { dispatch(quick.records.map((r) => exp.recordAction(r.key, r.value))); toast('Recorded in your notebook.', 'ok'); }}>{quick.label}</button><button className="text-button" onClick={() => setQuick(null)}>Not now</button></div>
        </div>}
        {exp.wiring && <CircuitView wiring={exp.wiring} state={state} challenge={challenge} />}
        {Panel && <Suspense fallback={<p className="tiny" role="status">Loading the panel…</p>}><Panel state={state} act={(a) => dispatch([a])} challenge={challenge} exp={exp} /></Suspense>}
        {exp.predict && <PredictForm predict={exp.predict} state={state} onPredict={(a) => dispatch([a])} />}
        {motion && <MotionView clock={clock} motion={motion} />}
        <ol className="cl-actions">{list.map((a, i) => <li key={a.id}><button className={a.primary ? 'primary' : ''} onClick={() => choose(a)}><kbd>{i + 1}</kbd>{a.label}{a.amount ? '…' : ''}</button></li>)}</ol>
        {exp.wiring && <SocketBoard wiring={exp.wiring} state={state} held={held} onSocket={tapSocket} onUnplug={(id) => { hold(null); dispatch([{ type: 'unplug', id }]); }} onClear={() => { hold(null); dispatch([{ type: 'clear-leads' }]); }} />}
        {levels && !challenge && <Suspense fallback={null}><LevelsPanel view={levels} /></Suspense>}
        {exp.bodies && !challenge && <FreeBodies bodies={exp.bodies(state)} />}
        {school && <button className={`text-button pl-help${school.help ? ' on' : ''}`} aria-pressed={school.help} onClick={() => school.ask(!school.help)}><Hand size={14} /> {school.help ? 'Your teacher can see that you need help. Tap to lower your hand.' : 'Ask my teacher for help'}</button>}
        <div className="cl-panel-foot"><button className="text-button" onClick={restart}><RotateCcw size={13} /> Restart</button>{!demo && <button style={{ marginLeft: 'auto' }} className="button button-dark small" onClick={() => onReport(persist(actionsRef.current))}>Write up results</button>}</div>
      </div>}
      {panel === 'guide' && challenge && <div className="cl-panel-body">
        <h3 className="pl-sub">{assess ? 'Assessment rules' : 'Challenge rules'}</h3><ul className="pl-rules">{(assess ? ASSESS_RULES : CHALLENGE_RULES).map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="tiny">Aim: {exp.aim}</p>
      </div>}
      {panel === 'guide' && study && attempt.plan && <div className="cl-panel-body"><h3 className="pl-sub">My plan</h3><Suspense fallback={null}><PlanView plan={attempt.plan} /></Suspense></div>}
      {panel === 'guide' && !alone && <div className="cl-panel-body">
        <ol className="cl-steps">{exp.steps.map((s, i) => { const lvl = hints[s.id] ?? 0; return <li key={s.id} className={stepDone[i] ? 'done' : i === current ? 'current' : ''}>
          <span className="cl-step-mark">{stepDone[i] ? <Check size={13} /> : i + 1}</span>
          <div><strong>{s.title}</strong>{i === current && <>{s.hints.slice(0, lvl).map((h, k) => <p key={k} className="cl-hint"><Lightbulb size={12} /> {h}</p>)}
            {lvl < 4 && <button className="text-button" onClick={() => { const h = { ...hints, [s.id]: lvl + 1 }; setHints(h); persist(actionsRef.current, h); }}><HelpCircle size={13} /> {lvl === 0 ? 'I need a hint' : lvl === 3 ? 'Show me exactly what to do' : 'More help'}</button>}</>}</div></li>; })}</ol>
      </div>}
      {panel === 'learn' && def && <Suspense fallback={<p className="tiny cl-panel-body" role="status">Opening the tutor…</p>}><SciencePanel id={exp.id} def={def} level={exp.level} cards={coach({ exp, id: exp.id, def, state, value: attempt.g, hintsUsed: Object.values(hints).reduce((n, v) => n + v, 0), quiet: study, tries })} where={where}
        sheet={demo ? null : () => scienceSheet({ id: exp.id, title: exp.title, aim: exp.aim, level: exp.level ?? 'Grades 10–12', def, exp, state, value: attempt.g, submitted: false })} /></Suspense>}
      {panel === 'notebook' && <Notebook exp={exp} state={state} onRecord={(key, value, corrects) => dispatch([exp.recordAction(key, value, corrects)])} />}
    </aside>
    {amountFor?.amount && <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={amountFor.label}>
      <form className="cl-dialog" onSubmit={(e) => { e.preventDefault(); const a = amountFor; setAmountFor(null); dispatch([a.build(amount)]); }}>
        <h2>{amountFor.label}</h2>
        <label className="cl-field">{amountFor.amount.label}{amountFor.amount.unit ? ` (${amountFor.amount.unit})` : ''}
          <input type="number" autoFocus min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          <input type="range" min={amountFor.amount.min} max={amountFor.amount.max} step={amountFor.amount.step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-hidden /></label>
        <div className="cl-actions-row"><button type="button" className="button" onClick={() => setAmountFor(null)}>Cancel</button><button className="button button-dark">Do it</button></div>
      </form></div>}
  </div>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function Notebook({ exp, state, onRecord }: { exp: AnyLinearExperiment; state: any; onRecord: (k: string, v: number, corrects?: number) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const rec = latestOf(state);
  const filled = Array.from({ length: exp.rows }, (_, i) => exp.columns.some((c) => rec.has(`${c.key}-${i + 1}`))).lastIndexOf(true) + 1;
  const shown = exp.rowLabel ? exp.rows : Math.min(exp.rows, Math.max(6, filled + 1));
  const readings = (state.measurements as LMeasurement[]).slice(-6).reverse();
  const field = (key: string, label: string, unit: string) => {
    const recs = (state.records as { key: string; value: number; seq: number }[]).filter((r) => r.key === key); const last = recs[recs.length - 1];
    const submit = () => { const v = Number(draft[key]); if (draft[key] === undefined || draft[key] === '' || !Number.isFinite(v)) return; onRecord(key, v, last?.seq); setDraft((d) => ({ ...d, [key]: '' })); };
    return <td>{last && <b className={recs.length > 1 ? 'pl-corrected' : ''}>{last.value}</b>}
      <span className="pl-entry"><input aria-label={`${label} (${unit})`} inputMode="decimal" value={draft[key] ?? ''} placeholder={last ? 'Correction' : unit} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') submit(); }} />
        <button className="text-button" onClick={submit}>{last ? 'Correct' : 'Record'}</button></span></td>;
  };
  return <div className="cl-panel-body">
    <DataGraph spec={exp.graph(state)} />
    <p className="tiny">{rich(exp.notebookNote)}</p>
    <div className="pl-scroll" tabIndex={0} role="region" aria-label="Notebook table"><table className="pl-table pl-entry-table"><thead><tr><th>#</th>{exp.columns.map((c) => <th key={c.key}>{rich(c.head)}<small>your reading</small></th>)}{exp.calcs.map((c) => <th key={c.head}>{rich(c.head)}<small>calculated</small></th>)}</tr></thead>
      <tbody>{Array.from({ length: shown }, (_, i) => i + 1).map((row) => <tr key={row}><td>{exp.rowLabel?.(row) ?? row}</td>{exp.columns.map((c) => <Fragment key={c.key}>{field(`${c.key}-${row}`, c.fieldLabel(row), c.unit)}</Fragment>)}{exp.calcs.map((c) => <td key={c.head}>{c.value(state, row)}</td>)}</tr>)}</tbody></table></div>
    <h3 className="pl-sub">Latest instrument readings</h3>
    <ul className="pl-readings">{readings.length ? readings.map((m) => <li key={`${m.seq}-${m.instrument}`}>{exp.describe(m)}</li>) : <li>No readings yet.</li>}</ul>
  </div>;
}

export function LinearReport({ exp, userId, attempt, handIn, onBack, onDone }: Props & { /** For work set by a teacher: sends it. A sentence says why it must wait. */ handIn?: (a: PAttempt<unknown>) => Promise<Sent | string>; onBack: () => void; onDone: () => void }) {
  const state = useMemo(() => replayWith(exp, attempt.seed, attempt.actions), [exp, attempt]);
  const [value, setValue] = useState(attempt.g === null ? '' : String(attempt.g));
  const [conclusion, setConclusion] = useState(attempt.conclusion);
  const [submitted, setSubmitted] = useState(!!attempt.submittedAt);
  const [saveError, setSaveError] = useState(false);
  const learner = value.trim() === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const check = exp.check(state, learner); const rubric = exp.rubric(state, learner);
  const rec = latestOf(state);
  const rows = Array.from({ length: exp.rows }, (_, i) => i + 1).filter((row) => exp.columns.every((c) => rec.has(`${c.key}-${row}`)));
  const [plan, setPlan] = useState(attempt.plan); const def = definitionOf(exp), study = attempt.mode === 'investigate' && plan && def;
  const done: PAttempt<unknown> = { ...attempt, g: learner, conclusion, ...(plan ? { plan } : {}), ...(submitted ? { submittedAt: attempt.submittedAt ?? new Date().toISOString() } : {}) };
  const [sent, setSent] = useState<Sent | undefined>(attempt.sent), [sending, setSending] = useState(false), [wait, setWait] = useState(''), hidden = attempt.mode === 'assess' && !sent;
  const send = async (a: PAttempt<unknown>) => { if (!handIn) return; setSending(true); const r = await handIn(a); setSending(false); if (typeof r === 'string') setWait(r); else { setWait(''); setSent(r); } };
  const submit = async () => { if (handIn && !window.confirm(attempt.mode === 'assess' ? 'Hand in your assessment? You can hand in once.' : 'Hand in this work to your teacher?')) return; const a: PAttempt<unknown> = { ...done, savedAt: new Date().toISOString(), submittedAt: new Date().toISOString() }; const ok = await savePAttempt(userId, a); setSaveError(!ok); setSubmitted(ok); if (ok) await send(a); };
  return <section className="cl-page cl-report pl-page">
    {!(handIn && submitted) && <button className="text-button" onClick={onBack}><ArrowLeft size={14} /> Back to the laboratory</button>}
    <h1 className="cl-title">Report: {exp.title}</h1>
    <DataGraph spec={exp.graph(state)} />
    <h2>Results</h2>
    <div className="pl-scroll" tabIndex={0} role="region" aria-label="Results table"><table className="pl-table"><thead><tr><th>#</th>{exp.columns.map((c) => <th key={c.key}>{rich(c.head)}</th>)}{exp.calcs.map((c) => <th key={c.head}>{rich(c.head)}<small>calculated</small></th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row}><td>{exp.rowLabel?.(row) ?? row}</td>{exp.columns.map((c) => <td key={c.key}>{rec.get(`${c.key}-${row}`)!.value}</td>)}{exp.calcs.map((c) => <td key={c.head}>{c.value(state, row)}</td>)}</tr>)}</tbody></table></div>
    <h2>Calculation</h2>
    <label className="cl-field">{exp.result.label} ({exp.result.unit})<input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} disabled={submitted} /></label>
    {!hidden && <>{check.ok === true && <p className="ok">Correct from your data.</p>}{check.ok === false && <p className="warn">Not what your data gives. {exp.checkHint ?? 'Check the gradient of your best-fit line through the origin.'}</p>}
    {(check.ok !== null || check.expected === null) && <p className="tiny">{rich(check.working)}</p>}
    <h2>Technique (checked automatically from your attempt)</h2>
    <ul className="pl-rubric">{rubric.map((r) => <li key={r.id}><b>{r.awarded}/{r.marks}</b> {r.description}<span className="tiny"> · {rich(r.evidence)}</span></li>)}</ul></>}{hidden && <p className="tiny">Your marks appear here after your work has been handed in and checked.</p>}
    <h2>Conclusion and sources of error</h2>
    <textarea className="cl-conclusion" value={conclusion} disabled={submitted} onChange={(e) => setConclusion(e.target.value)} aria-label="Conclusion and sources of error" />
    {study && <Suspense fallback={null}><Evaluate plan={plan} onChange={setPlan} locked={submitted} def={def} pattern={seriesPoints(exp, state).map(patternOf).find((q) => !!q) ?? null} /></Suspense>}
    {saveError && <p className="cl-draft" role="alert">This device could not save your report (storage may be full). Keep this page open and try again.</p>}
    {attempt.mode === 'challenge' && submitted && <ChallengeResult exp={exp} attempt={{ ...attempt, g: learner }} />}
    {handIn && submitted ? <div role="status">{sent ? <p className={`cl-sync ${sent.status}`}>{sent.status === 'verified' ? `Handed in and checked by the server: ${sent.awarded} of ${sent.max} technique marks. Your teacher can see this notebook.` : `Handed in, but the server could not check it: ${sent.reason} Your teacher can still see it.`}</p>
        : <><p className="cl-draft">{sending ? 'Handing in…' : wait || 'Saved on this device. Not handed in yet.'}</p>{!sending && <button className="button button-dark" onClick={() => void send({ ...done, submittedAt: done.submittedAt ?? new Date().toISOString() })}>Hand in now</button>}</>}</div>
      : submitted ? <p className="cl-sync verified">Saved on this device. Reports here are practice: they are not yet sent to a teacher or verified by the server.</p>
      : <div className="cl-actions-row"><button className="button button-dark" onClick={() => void submit()}>{handIn ? 'Hand in to my teacher' : 'Save report'}</button></div>}
    {submitted && !hidden && !/Grades [4-7]/.test(exp.level ?? '') && <Suspense fallback={null}><Uncertainty spec={exp.graph(state)} /></Suspense>}
    {submitted && !hidden && <Suspense fallback={<p className="tiny" role="status">Opening your notebook…</p>}><FullNotebook attempt={done} /></Suspense>}
    {submitted && <button className="button" onClick={onDone}>Back to the practicals</button>}
  </section>;
}


function ChallengeResult({ exp, attempt }: { exp: AnyLinearExperiment; attempt: PAttempt<unknown> }) {
  const o = challengeOutcome(exp, attempt);
  return <div className={`pl-challenge ${o.met ? 'met' : ''}`} role="status">
    <strong>{o.met ? 'Challenge met' : 'Challenge not met yet'}</strong>
    {!o.met && <ul>{o.resultOk !== true && <li>Your result is not yet correct from your own data.</li>}{o.missing.map((m) => <li key={m}>{m}</li>)}</ul>}
    {!o.met && <p className="tiny">Start a new challenge attempt from the experiment page to try again.</p>}
  </div>;
}
