// Generic host for catalogue widgets: builds sliders from the model's
// parameters, shows the picture, the facts and a live text description, and
// offers Play for simulations. The view only draws; the model computes.
import { useEffect, useId, useRef, useState } from 'react';
import './visual.css';
import Provenance, { type ReviewState } from './Provenance';
import type { Params } from '../catalogueTypes';
import { W, H, type View } from '../views/kit';
import { num } from '../format';

const SUBJECT: Record<string, string> = { mathematics: 'Mathematics', physical_sciences: 'Physical Sciences', life_sciences: 'Life Sciences', geography: 'Geography' };

export default function WidgetHost({ view, status, initial }: { view: View; status: ReviewState; initial?: Params }) {
  const { meta } = view;
  const [values, setValues] = useState<Params>({ ...meta.defaults, ...initial });
  const [textOnly, setTextOnly] = useState(false);
  const [playing, setPlaying] = useState(false);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const id = useId();
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const tKey = meta.time;

  useEffect(() => {
    if (!playing || !tKey) return;
    // Time runs at one model unit per real second. Elapsed time is measured from
    // when Play was pressed, so rounding to the slider step never loses the
    // small per-frame increments (which would freeze the animation).
    let frameId = 0;
    const p = meta.params[tKey];
    let start = NaN, from = 0;
    const tick = (now: number) => {
      if (Number.isNaN(start)) { start = now; from = valuesRef.current[tKey]; }
      const next = Math.min(p.max, from + (now - start) / 1000);
      setValues(v => ({ ...v, [tKey]: Math.min(p.max, Math.round(next / p.step) * p.step) }));
      if (next >= p.max) { setPlaying(false); return; }
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [playing, tKey, meta]);

  const problems = meta.validate?.(values) ?? [];
  const computed = problems.length ? null : meta.compute(values);
  const description = computed === null ? problems[0] : meta.describe(values, computed);
  const show = (k: string, v: number) => { const p = meta.params[k]; return p.format ? p.format(v) : `${num(v, 3)}${p.unit ? ' ' + p.unit : ''}`; };
  const stepTime = (dir: 1 | -1) => { if (!tKey) return; const p = meta.params[tKey]; setValues(v => ({ ...v, [tKey]: Math.min(p.max, Math.max(p.min, Math.round((v[tKey] + dir * p.step * 5) / p.step) * p.step)) })); };

  return (
    <div className="vw" aria-labelledby={`${id}-t`}>
      <Provenance status={status} version={meta.version} />
      <p className="vw-equation" id={`${id}-t`}>{meta.title}</p>
      <p className="vw-meta">{SUBJECT[meta.subject]} · intended for Grade {meta.grades[0] === meta.grades[1] ? meta.grades[0] : `${meta.grades[0]}–${meta.grades[1]}`} (not yet checked against CAPS)</p>
      <div className="vw-controls">
        {Object.entries(meta.params).map(([k, p]) => (
          <label key={k}>{p.label}: {show(k, values[k])}
            <input type="range" min={p.min} max={p.max} step={p.step} value={values[k]} disabled={playing && k === tKey}
              onChange={e => setValues({ ...values, [k]: Number(e.target.value) })} aria-valuetext={show(k, values[k])} />
          </label>
        ))}
      </div>
      <div className="vw-actions">
        {tKey && <>
          <button type="button" className="vw-button" onClick={() => { if (!playing && values[tKey] >= meta.params[tKey].max) setValues({ ...values, [tKey]: meta.params[tKey].min }); setPlaying(!playing); }} disabled={reduced}
            title={reduced ? 'Animation is off because your device asks for reduced motion. Use the step buttons.' : undefined}>{playing ? 'Pause' : 'Play'}</button>
          <button type="button" className="vw-button secondary" onClick={() => stepTime(-1)} disabled={playing}>Step back</button>
          <button type="button" className="vw-button secondary" onClick={() => stepTime(1)} disabled={playing}>Step forward</button>
        </>}
        <button type="button" className="vw-button secondary" onClick={() => { setPlaying(false); setValues({ ...meta.defaults, ...initial }); }}>Reset</button>
        <label className="vw-toggle"><input type="checkbox" checked={textOnly} onChange={e => setTextOnly(e.target.checked)} />Text only (no picture)</label>
      </div>
      {problems.length > 0 && <p className="vw-error" role="alert">{problems[0]}</p>}
      {!textOnly && computed !== null && (
        <svg className="vw-stage" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description}>{view.draw(values, computed)}</svg>
      )}
      {computed !== null && <dl className="vw-features">{meta.facts(values, computed).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <p className="vw-describe" aria-live={playing ? 'off' : 'polite'}>{description}</p>
      {meta.assumptions.length > 0 && <details><summary className="vw-meta">Model assumptions</summary><ul className="vw-meta">{meta.assumptions.map(a => <li key={a}>{a}</li>)}</ul></details>}
    </div>
  );
}
