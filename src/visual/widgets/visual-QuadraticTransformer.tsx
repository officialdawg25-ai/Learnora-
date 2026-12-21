// Quadratic transformer widget (template math.quadratic_transformer).
// Sliders change a, p and q in y = a(x + p)² + q; key values come from the
// exact model in ../models/quadratic.ts, the curve from sampled points.
import { useId, useState } from 'react';
import './visual.css';
import Provenance, { type ReviewState } from './Provenance';
import { format, fromDecimal, toNumber, type Fraction } from '../rational';
import { describe, describeTransformation, features, formatEquation, samplePoints, validateParams, type QuadraticParams } from '../models/quadratic';
import { CORE_TEMPLATES as TEMPLATES } from '../coreTemplates';

export type QuadraticTransformerProps = { params: { a: number; p: number; q: number }; status: ReviewState };

const T = TEMPLATES['math.quadratic_transformer'];
const SIZE = 320;
const RANGE = 10; // the window is -10..10 on both axes
const sx = (x: number) => ((x + RANGE) / (2 * RANGE)) * SIZE;
const sy = (y: number) => SIZE - ((y + RANGE) / (2 * RANGE)) * SIZE;

function pathFor(params: QuadraticParams): string {
  let d = '';
  let pen = false;
  for (const [x, y] of samplePoints(params, -RANGE, RANGE, 241)) {
    if (Math.abs(y) > RANGE + 2) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`;
    pen = true;
  }
  return d;
}

const LABELS: Record<'a' | 'p' | 'q', string> = { a: 'a: stretch and reflection', p: 'p: shift left or right', q: 'q: shift up or down' };

export default function QuadraticTransformer({ params, status }: QuadraticTransformerProps) {
  const [values, setValues] = useState(params);
  const [showParent, setShowParent] = useState(true);
  const [textOnly, setTextOnly] = useState(false);
  const id = useId();
  const model: QuadraticParams = { a: fromDecimal(values.a), p: fromDecimal(values.p), q: fromDecimal(values.q) };
  const problems = validateParams(model);
  const f = problems.length ? null : features(model);
  const pt = (x: Fraction | number, y: Fraction | number) => {
    const n = (v: Fraction | number) => (typeof v === 'number' ? v : toNumber(v));
    return { cx: sx(n(x)), cy: sy(n(y)), inside: Math.abs(n(x)) <= RANGE && Math.abs(n(y)) <= RANGE };
  };
  const roots: Array<{ x: Fraction | number; label: string }> = !f ? [] : f.roots.count === 0 ? [] : f.roots.count === 1
    ? [{ x: f.roots.x, label: format(f.roots.x) }]
    : f.roots.exact
      ? [{ x: f.roots.x1, label: format(f.roots.x1) }, { x: f.roots.x2, label: format(f.roots.x2) }]
      : [{ x: f.roots.x1, label: f.roots.x1.toFixed(2) }, { x: f.roots.x2, label: f.roots.x2.toFixed(2) }];

  return (
    <div className="vw" aria-labelledby={`${id}-title`}>
      <Provenance status={status} version={T.version} />
      <p className="vw-equation" id={`${id}-title`}>{problems.length ? `y = 0(x ${values.p < 0 ? '-' : '+'} ${Math.abs(values.p)})² ${values.q < 0 ? '-' : '+'} ${Math.abs(values.q)}` : formatEquation(model)}</p>

      <div className="vw-controls">
        {(['a', 'p', 'q'] as const).map(k => (
          <label key={k}>{LABELS[k]} = {values[k]}
            <input type="range" min={T.params[k].min} max={T.params[k].max} step={T.params[k].step} value={values[k]}
              onChange={e => setValues({ ...values, [k]: Number(e.target.value) })} aria-valuetext={`${k} equals ${values[k]}`} />
          </label>
        ))}
      </div>
      <div className="vw-actions">
        <label className="vw-toggle"><input type="checkbox" checked={showParent} onChange={e => setShowParent(e.target.checked)} />Show y = x² for comparison</label>
        <label className="vw-toggle"><input type="checkbox" checked={textOnly} onChange={e => setTextOnly(e.target.checked)} />Text only (no picture)</label>
        <button type="button" className="vw-button secondary" onClick={() => setValues(params)}>Reset</button>
      </div>

      {problems.length > 0 && <p className="vw-error" role="alert">{problems[0]}</p>}

      {!textOnly && (
        <svg className="vw-stage" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={f ? describe(model) : problems[0]}>
          {Array.from({ length: 11 }, (_, i) => -RANGE + i * 2).map(v => (
            <g key={v}>
              <line x1={sx(v)} y1={0} x2={sx(v)} y2={SIZE} stroke="#eef1f2" />
              <line x1={0} y1={sy(v)} x2={SIZE} y2={sy(v)} stroke="#eef1f2" />
            </g>
          ))}
          <line x1={0} y1={sy(0)} x2={SIZE} y2={sy(0)} stroke="#5f6d78" />
          <line x1={sx(0)} y1={0} x2={sx(0)} y2={SIZE} stroke="#5f6d78" />
          {showParent && <path d={pathFor({ a: fromDecimal(1), p: fromDecimal(0), q: fromDecimal(0) })} fill="none" stroke="#9fb0bb" strokeWidth="2" strokeDasharray="5 4" />}
          {f && (
            <>
              <line x1={sx(toNumber(f.axisOfSymmetry))} y1={0} x2={sx(toNumber(f.axisOfSymmetry))} y2={SIZE} stroke="#b07a1e" strokeDasharray="3 4" />
              <path d={pathFor(model)} fill="none" stroke="#2f5d7c" strokeWidth="3" />
              {[{ ...pt(f.turningPoint.x, f.turningPoint.y), color: '#b07a1e' }, { ...pt(0, f.yIntercept), color: '#1d5b33' }, ...roots.map(r => ({ ...pt(r.x, 0), color: '#8a1c12' }))]
                .filter(m => m.inside)
                .map((m, i) => <circle key={i} cx={m.cx} cy={m.cy} r="5" fill={m.color} stroke="#fff" strokeWidth="1.5" />)}
            </>
          )}
          {Array.from({ length: 9 }, (_, i) => -8 + i * 2).filter(v => v !== 0).map(v => (
            <g key={`t${v}`} aria-hidden="true">
              <text className="vw-tick" x={sx(v)} y={sy(0) + 13} fontSize="10" textAnchor="middle">{v}</text>
              <text className="vw-tick" x={sx(0) - 5} y={sy(v) + 4} fontSize="10" textAnchor="end">{v}</text>
            </g>
          ))}
        </svg>
      )}

      {f && (
        <dl className="vw-features">
          <dt>Shape</dt><dd>Opens {f.opens === 'up' ? 'upward' : 'downward'}</dd>
          <dt>Turning point</dt><dd>({format(f.turningPoint.x)}; {format(f.turningPoint.y)}), a {f.turningPoint.kind}</dd>
          <dt>Axis of symmetry</dt><dd>x = {format(f.axisOfSymmetry)}</dd>
          <dt>y-intercept</dt><dd>(0; {format(f.yIntercept)})</dd>
          <dt>x-intercepts</dt><dd>{roots.length === 0 ? 'None' : roots.map(r => `(${r.label}; 0)`).join(' and ')}{f.roots.count === 2 && !f.roots.exact ? ` — exactly x = ${format(f.roots.centre)} ± √(${format(f.roots.radicand)})` : ''}</dd>
          <dt>Range</dt><dd>y {f.range.direction === 'atLeast' ? '≥' : '≤'} {format(f.range.bound)}</dd>
          <dt>Standard form</dt><dd>y = {format(f.standard.a)}x² {f.standard.b.n < 0 ? '-' : '+'} {format({ n: Math.abs(f.standard.b.n), d: f.standard.b.d })}x {f.standard.c.n < 0 ? '-' : '+'} {format({ n: Math.abs(f.standard.c.n), d: f.standard.c.d })}</dd>
        </dl>
      )}
      <p className="vw-describe" aria-live="polite">{f ? describeTransformation(model) : problems[0]}</p>
    </div>
  );
}
