// Rotate-to-inspect dialog: the item's own 3D model, turned by drag, arrow keys or buttons, beside what
// the equipment pack says about it. A view only: no engine action is sent and the attempt is unchanged.
import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Instance } from '../engine/types';
import type { Pack } from '../engine/lab';
import { displayName } from './affordances';
import type { InspectViewer } from '../three/InspectViewer';

const CATEGORY: Record<string, string> = { glassware: 'Glassware', support: 'Support apparatus', measuring: 'Measuring apparatus', instrument: 'Instrument', safety: 'Safety equipment', tool: 'Tool' };

export function InspectDialog({ pack, inst, observation, simple, onClose }: { pack: Pack; inst: Instance; observation?: string; simple: boolean; onClose: () => void }) {
  const host = useRef<HTMLDivElement>(null); const viewer = useRef<InspectViewer | null>(null);
  const [view, setView] = useState<{ yawDeg: number; pitchDeg: number; zoom: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const eq = pack.equipment[inst.equipment]; const sub = inst.stock ? pack.substances[inst.stock] : undefined;
  const name = displayName(pack, inst);
  useEffect(() => {
    if (simple) return;
    let alive = true;
    import('../three/InspectViewer').then(({ InspectViewer }) => {
      if (!alive || !host.current) return;
      try {
        const hazard = sub?.hazards.filter((h) => h !== 'none').join(', ').toUpperCase() || undefined;
        viewer.current = new InspectViewer(host.current, inst.equipment, sub ? { name: sub.name.replace(/\s*\(.*?\)/g, '').replace(/,.*$/, ''), hazard, solid: ['solid', 'ice'].includes(sub.form) } : undefined);
        const v = viewer.current; v.onChange = () => setView(v.view()); setView(v.view());
      } catch (e) { setError(e instanceof Error ? e.message : 'WebGL is not available on this device.'); }
    }).catch(() => setError('The 3D view could not be loaded. Check your connection and try again.'));
    return () => { alive = false; viewer.current?.dispose(); viewer.current = null; };
  }, [inst.equipment, inst.stock, simple]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (f: (v: InspectViewer) => void) => { const v = viewer.current; if (!v) return; f(v); setView(v.view()); };
  const STEP = Math.PI / 12; // 15°
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      const m: Record<string, (v: InspectViewer) => void> = { ArrowLeft: (v) => v.turn(-STEP, 0), ArrowRight: (v) => v.turn(STEP, 0), ArrowUp: (v) => v.turn(0, -STEP), ArrowDown: (v) => v.turn(0, STEP), '+': (v) => v.zoomBy(1 / 1.2), '=': (v) => v.zoomBy(1 / 1.2), '-': (v) => v.zoomBy(1.2), r: (v) => v.reset(), R: (v) => v.reset() };
      if (m[e.key]) { e.preventDefault(); act(m[e.key]); }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  const facts: string[] = [CATEGORY[eq.category] ?? eq.category];
  if (eq.capacityMl) facts.push(`Holds up to about ${eq.capacityMl} mL (to the brim)`);
  if (eq.volumetric) facts.push(`Delivers ${eq.volumetric.nominalMl} mL ± ${eq.volumetric.toleranceMl} mL`);
  if (eq.reading) facts.push(`Reads ${eq.reading.quantity} to ${eq.reading.resolution} ${eq.reading.unit} (calibration within ± ${eq.reading.tolerance} ${eq.reading.unit})`);
  if (eq.maxG) facts.push(`Maximum load ${eq.maxG} g`);
  if (eq.emptyMassG) facts.push(`Empty mass about ${eq.emptyMassG} g`);
  if (sub) { facts.push(`Contains ${sub.name}${sub.formula ? ` (${sub.formula})` : ''}`); const hz = sub.hazards.filter((h) => h !== 'none'); facts.push(hz.length ? `Hazard label: ${hz.join(', ')}` : 'No hazard label'); }
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cl-inspect-title">
    <div className="cl-dialog cl-inspect">
      <div className="cl-inspect-head"><h2 id="cl-inspect-title">Inspect: {name}</h2><button className="text-button" onClick={onClose} aria-label="Close inspection"><X size={16} /></button></div>
      {!simple && !error && <div className="cl-inspect-view" ref={host} />}
      {(simple || error) && <p className="cl-draft">{error ?? 'Simplified laboratory: the 3D view is off on this device, so the item is described below instead.'}</p>}
      {!simple && !error && <>
        <div className="cl-actions-row cl-inspect-controls" role="group" aria-label="Turn the item">
          <button className="button small" onClick={() => act((v) => v.turn(-STEP, 0))}>Turn left</button>
          <button className="button small" onClick={() => act((v) => v.turn(STEP, 0))}>Turn right</button>
          <button className="button small" onClick={() => act((v) => v.turn(0, -STEP))}>Tilt up</button>
          <button className="button small" onClick={() => act((v) => v.turn(0, STEP))}>Tilt down</button>
          <button className="button small" onClick={() => act((v) => v.zoomBy(1 / 1.2))}>Closer</button>
          <button className="button small" onClick={() => act((v) => v.zoomBy(1.2))}>Further</button>
          <button className="text-button" onClick={() => act((v) => v.reset())}><RotateCcw size={13} /> Reset</button>
        </div>
        <p className="tiny" aria-live="polite">{view ? `Turned ${view.yawDeg}°, tilted ${view.pitchDeg}°, zoom ${view.zoom}×.` : 'Loading the 3D view…'} Drag to turn it, or use the arrow keys, + and −, and R to reset.</p>
      </>}
      <ul className="cl-inspect-facts">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
      {observation && <p className="tiny"><b>Contents now:</b> {observation}</p>}
      <p className="tiny">The 3D view shows the apparatus itself. Its contents and level are shown on the bench and described above. Inspecting does not change your attempt.</p>
      <div className="cl-actions-row"><button className="button button-dark" onClick={onClose}>Back to the bench</button></div>
    </div>
  </div>;
}
