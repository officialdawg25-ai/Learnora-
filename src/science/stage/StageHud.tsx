// The interactive layer over a Science Labs stage: the selected object's card, a hover label, the
// apparatus list (the accessible way to reach every object without a pointer), camera controls, run
// controls and keyboard handling. It only displays what the stage reports and asks for the
// experiment's own actions; it holds no science of its own.

import { useEffect, useRef, useState } from 'react';
import { Archive, Crosshair, Eye, List, Minus, Pause, Play, Plus, RotateCcw, Undo2, X } from 'lucide-react';
import type { InteractiveStage, RunPhase, StageObjectInfo } from './Stage';
import './stage.css';

export interface HudState { selected: StageObjectInfo | null; hover: { name: string; hint: string; x: number; y: number } | null; run: RunPhase }
export const emptyHud: HudState = { selected: null, hover: null, run: 'idle' };

export function StageHud({ stage, hud, onAct, busyReason }: { stage: InteractiveStage; hud: HudState; onAct: (actionId: string) => void; busyReason?: string }) {
  const [listOpen, setListOpen] = useState(false);
  const objects = stage.objectList();
  const sel = hud.selected; const running = hud.run !== 'idle';
  const store = stage.storeList?.() ?? [];
  // 'stage:<id>' is the stage's own action (find it on the bench); every other id is the experiment's.
  const act = (id: string) => { if (id.startsWith('stage:')) stage.inspect(id.slice(6)); else onAct(id); };
  const cardRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sel && listOpen) setListOpen(false); }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    {hud.hover && !sel && <div className="stage-tip" style={{ left: hud.hover.x + 14, top: hud.hover.y + 14 }} aria-hidden><b>{hud.hover.name}</b><span>{hud.hover.hint}</span></div>}
    {hud.hover && sel && hud.hover.name !== sel.name && <div className="stage-tip" style={{ left: hud.hover.x + 14, top: hud.hover.y + 14 }} aria-hidden><b>{hud.hover.name}</b></div>}

    <div className="stage-tools" role="toolbar" aria-label="View controls">
      <button onClick={() => stage.resetView()} title="Reset the view (0)" aria-label="Reset the view"><Crosshair size={16} /></button>
      <button onClick={() => stage.zoom(0.8)} title="Closer (+)" aria-label="Move closer"><Plus size={16} /></button>
      <button onClick={() => stage.zoom(1.25)} title="Further (−)" aria-label="Move further back"><Minus size={16} /></button>
      {stage.showStore && <button onClick={() => { setListOpen(false); stage.showStore!(); }} title="Storage cupboard" aria-label="Storage cupboard"><Archive size={16} /></button>}
      <button onClick={() => setListOpen((o) => !o)} aria-expanded={listOpen} title="Apparatus" aria-label="Apparatus list"><List size={16} /></button>
    </div>

    {listOpen && <nav className="stage-list" aria-label="Apparatus on the bench">
      <h3>Apparatus</h3>
      <ul>{objects.map((o) => <li key={o.id}><button className={sel?.id === o.id ? 'on' : ''} onClick={() => { stage.select(o.id); setListOpen(false); }}>{o.name}</button></li>)}</ul>
      {store.length > 0 && <><h4>In the storage cupboard</h4>
        <ul>{store.map((o) => <li key={o.id}><button className={sel?.id === o.id ? 'on' : ''} onClick={() => { stage.inspect(o.id); setListOpen(false); }} aria-label={`${o.name}, in the storage cupboard`}>{o.name}</button></li>)}</ul></>}
      <p>Click an object on the bench, or choose it here; then use Look closely on its card.</p>
    </nav>}

    {running && <div className="stage-run" role="group" aria-label="Run controls">
      <span className="stage-run-dot" data-phase={hud.run} />
      <span>{hud.run === 'paused' ? 'Paused' : 'Run in progress'}</span>
      {hud.run === 'running' ? <button onClick={() => stage.pause()}><Pause size={14} /> Pause</button> : <button onClick={() => stage.resume()}><Play size={14} /> Resume</button>}
      <button onClick={() => stage.resetRun()}><Undo2 size={14} /> Return the car</button>
    </div>}

    {sel && <div className="stage-card" ref={cardRef} role="dialog" aria-label={sel.name} aria-live="polite">
      <header>
        <div><small>{sel.category}</small><h3>{sel.name}</h3></div>
        <button className="stage-x" onClick={() => stage.select(null)} aria-label="Close"><X size={15} /></button>
      </header>
      <p className="stage-sum">{sel.summary}</p>
      {sel.purpose && <p className="stage-purpose">{sel.purpose}</p>}
      {sel.actions.length > 0 && <div className="stage-acts">
        {sel.actions.map((a) => <button key={a.id} className={a.primary ? 'primary' : ''} disabled={running && !a.id.startsWith('stage:')} title={running ? busyReason : undefined} onClick={() => act(a.id)}>{a.label}</button>)}
      </div>}
      <footer>
        <button className="text-button" onClick={() => stage.inspect(sel.id)}><Eye size={13} /> Look closely</button>
        <button className="text-button" onClick={() => { stage.select(null); stage.resetView(); }}><RotateCcw size={13} /> Back to the bench</button>
        {sel.gesture && <span className="stage-gesture">{sel.gesture}</span>}
      </footer>
    </div>}
  </>;
}

/** Keyboard control of the stage, active while focus is inside the 3D view. */
export function stageKeys(stage: InteractiveStage, e: React.KeyboardEvent, selectedId: string | null) {
  const list = stage.objectList(); const i = list.findIndex((o) => o.id === selectedId);
  const k = e.key; let used = true;
  if (k === 'ArrowLeft') stage.orbit(0.12, 0); else if (k === 'ArrowRight') stage.orbit(-0.12, 0);
  else if (k === 'ArrowUp') stage.orbit(0, 0.08); else if (k === 'ArrowDown') stage.orbit(0, -0.08);
  else if (k === '+' || k === '=') stage.zoom(0.85); else if (k === '-' || k === '_') stage.zoom(1.18);
  else if (k === '0' || k === 'Home') stage.resetView();
  else if (k === ']' ) stage.select(list[(i + 1) % list.length].id); else if (k === '[') stage.select(list[(i - 1 + list.length) % list.length].id);
  else if (k === 'Enter' && selectedId) stage.inspect(selectedId);
  else if (k === 'Escape') stage.select(null);
  else used = false;
  if (used) e.preventDefault();
}
