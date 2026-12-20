// Equation balance widget (template math.equation_balance). Every control
// changes the model in ../models/equationBalance.ts; the view only draws it.
import { useId, useMemo, useState } from 'react';
import './visual.css';
import Provenance, { type ReviewState } from './Provenance';
import { format, fromDecimal, frac, parseFraction, toNumber } from '../rational';
import {
  applyOperation, describe, equation, evaluateSides, formatEquation, formatOperation, formatSide, isSolved, solve,
  type Equation, type Operation,
} from '../models/equationBalance';
import { CORE_TEMPLATES as TEMPLATES } from '../coreTemplates';

type Kind = Operation['kind'];
type Step = { equation: Equation; op?: Operation };
export type EquationBalanceProps = { params: { a: number; b: number; c: number; d: number }; status: ReviewState };

const VERSION = TEMPLATES['math.equation_balance'].version;
const KIND_LABEL: Record<Kind, string> = { add: 'Add', subtract: 'Subtract', multiply: 'Multiply by', divide: 'Divide by' };

export default function EquationBalance({ params, status }: EquationBalanceProps) {
  const start = useMemo(() => equation(frac(params.a), frac(params.b), frac(params.c), frac(params.d)), [params.a, params.b, params.c, params.d]);
  const [steps, setSteps] = useState<Step[]>([{ equation: start }]);
  const [kind, setKind] = useState<Kind>('subtract');
  const [term, setTerm] = useState<'x' | 'constant'>('constant');
  const [valueText, setValueText] = useState('');
  const [error, setError] = useState('');
  const [trial, setTrial] = useState(0);
  const [textOnly, setTextOnly] = useState(false);
  const id = useId();

  const current = steps[steps.length - 1].equation;
  const solved = isSolved(current);
  const trialX = fromDecimal(trial);
  const sides = evaluateSides(current, trialX);
  const diff = toNumber(sides.left) - toNumber(sides.right);
  const angle = Math.max(-14, Math.min(14, diff * 2)); // degrees; positive = left pan lower
  const rad = (angle * Math.PI) / 180;
  const half = 112;
  const left = { x: 180 - half * Math.cos(rad), y: 90 + half * Math.sin(rad) };
  const right = { x: 180 + half * Math.cos(rad), y: 90 - half * Math.sin(rad) };
  const trialText =
    sides.tilt === 0
      ? `With x = ${format(trialX)}, both pans are ${format(sides.left)}: the scale balances.`
      : `With x = ${format(trialX)}, the left pan is ${format(sides.left)} and the right pan is ${format(sides.right)}: the ${sides.tilt < 0 ? 'left' : 'right'} pan is heavier.`;

  function apply() {
    const value = parseFraction(valueText);
    if (!value) {
      setError('Type a number, such as 3, -2 or 1/2.');
      return;
    }
    const op: Operation = kind === 'add' || kind === 'subtract' ? { kind, term, value } : { kind, value };
    const result = applyOperation(current, op);
    if (!result.ok) {
      setError(result.reason);
      return;
    }
    setError('');
    setValueText('');
    setSteps([...steps, { equation: result.equation, op }]);
  }

  const solution = solve(current);

  return (
    <div className="vw" aria-labelledby={`${id}-title`}>
      <Provenance status={status} version={VERSION} />
      <p className="vw-equation" id={`${id}-title`} aria-live="polite">{formatEquation(current)}</p>

      <label className="vw-toggle"><input type="checkbox" checked={textOnly} onChange={e => setTextOnly(e.target.checked)} />Text only (no picture)</label>
      {!textOnly && (
        <svg className="vw-stage" viewBox="0 0 360 230" role="img" aria-label={trialText}>
          <polygon points="180,96 160,200 200,200" fill="#cfd8de" />
          <rect x="120" y="200" width="120" height="10" rx="3" fill="#9fb0bb" />
          <line x1={left.x} y1={left.y} x2={right.x} y2={right.y} stroke="#2f5d7c" strokeWidth="6" strokeLinecap="round" className="vw-beam" />
          <circle cx="180" cy="90" r="6" fill="#172433" />
          {[{ p: left, label: formatSide(current.left), v: sides.left }, { p: right, label: formatSide(current.right), v: sides.right }].map((pan, i) => (
            <g key={i}>
              <line x1={pan.p.x} y1={pan.p.y} x2={pan.p.x} y2={pan.p.y + 34} stroke="#5f6d78" strokeWidth="2" />
              <rect x={pan.p.x - 54} y={pan.p.y + 34} width="108" height="44" rx="8" fill="#e8f0f5" stroke="#2f5d7c" />
              <text x={pan.p.x} y={pan.p.y + 54} textAnchor="middle" fontSize={pan.label.length > 10 ? 11 : pan.label.length > 7 ? 13 : 15} fontWeight="700" fill="#172433">{pan.label}</text>
              <text x={pan.p.x} y={pan.p.y + 71} textAnchor="middle" fontSize="12" fill="#5f6d78">= {format(pan.v)}</text>
            </g>
          ))}
        </svg>
      )}

      <div className="vw-controls">
        <label>Try a value for x: {format(trialX)}
          <input type="range" min={-20} max={20} step={0.5} value={trial} onChange={e => setTrial(Number(e.target.value))} aria-valuetext={`x equals ${format(trialX)}`} />
        </label>
      </div>
      <p className="vw-describe">{trialText}</p>

      <fieldset className="vw-controls" disabled={solved} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="vw-legend">Do the same thing to both sides</legend>
        <label>Operation
          <select value={kind} onChange={e => setKind(e.target.value as Kind)}>
            {(Object.keys(KIND_LABEL) as Kind[]).map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </label>
        {(kind === 'add' || kind === 'subtract') && (
          <label>Term
            <select value={term} onChange={e => setTerm(e.target.value as 'x' | 'constant')}>
              <option value="constant">a number</option>
              <option value="x">x-terms</option>
            </select>
          </label>
        )}
        <label>{term === 'x' && (kind === 'add' || kind === 'subtract') ? 'How many x' : 'Value'}
          <input inputMode="decimal" value={valueText} onChange={e => setValueText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') apply(); }} placeholder="e.g. 3" />
        </label>
        <div className="vw-actions"><button type="button" className="vw-button" onClick={apply}>Apply to both sides</button></div>
      </fieldset>
      {error && <p className="vw-error" role="alert">{error}</p>}
      {solved && solution.type === 'unique' && <p className="vw-success" role="status">Solved: x = {format(solution.x)}. Check it: put x = {format(solution.x)} into the first equation.</p>}

      <div className="vw-actions">
        <button type="button" className="vw-button secondary" disabled={steps.length < 2} onClick={() => { setSteps(steps.slice(0, -1)); setError(''); }}>Undo last step</button>
        <button type="button" className="vw-button secondary" disabled={steps.length < 2} onClick={() => { setSteps([{ equation: start }]); setError(''); }}>Start again</button>
      </div>

      <ol className="vw-steps" aria-label="Your steps">
        {steps.map((s, i) => <li key={i}>{s.op && <small>{formatOperation(s.op)}</small>}{formatEquation(s.equation)}</li>)}
      </ol>
      <p className="vw-describe" aria-live="polite">{describe(current)}</p>
    </div>
  );
}
