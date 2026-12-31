// The planning page of an independent investigation, and the short evaluation after it.
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { FullDef } from '../learning/definitions';
import { RELATIONSHIPS, equipmentChoices, planGaps, reviewPlan, variableChoices, type Plan, type Relationship } from '../learning/investigate';
import { rich } from './rich';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
export default function PlanForm({ title, aim, def, start, onBack, onReady }: { title: string; aim: string; def: FullDef; start: Plan; onBack: () => void; onReady: (p: Plan) => void }) {
  const [p, setP] = useState(start), [seen, setSeen] = useState(false); const set = (q: Partial<Plan>) => { setP({ ...p, ...q }); setSeen(false); };
  const gaps = planGaps(p), vars = variableChoices(def), notes = seen ? reviewPlan(def, p) : [];
  const area = (key: 'question' | 'hypothesis' | 'method', label: string, tip: string, rows: number) => <label className="cl-field">{label}<small>{tip}</small><textarea rows={rows} maxLength={1500} value={p[key]} onChange={(e) => set({ [key]: e.target.value })} /></label>;
  return <section className="cl-page pl-page pf">
    <button className="text-button" onClick={onBack}><ArrowLeft size={14} /> Back</button>
    <p className="eyebrow"><span className="eyebrow-line" />INDEPENDENT INVESTIGATION</p><h1 className="cl-title">Plan: {title}</h1><p className="cl-lede">{aim}</p>
    <p className="tiny">You decide what to do. There is no guide on the bench, and you type in every reading yourself. Your plan stays with your results.</p>
    {area('question', 'My question', 'What do you want to find out? For example: “How does … affect …?”', 2)}
    {area('hypothesis', 'My hypothesis', 'What do you think will happen, and why?', 2)}
    <fieldset><legend>The variable I will change</legend>{vars.map((v) => <label key={v} className="pf-pick"><input type="radio" name="iv" checked={p.independent === v} onChange={() => set({ independent: v })} /> {rich(cap(v))}</label>)}</fieldset>
    <fieldset><legend>The variable I will measure</legend>{vars.map((v) => <label key={v} className="pf-pick"><input type="radio" name="dv" checked={p.dependent === v} onChange={() => set({ dependent: v })} /> {rich(cap(v))}</label>)}</fieldset>
    <fieldset><legend>What I will keep the same</legend>{vars.map((v) => <label key={v} className="pf-pick"><input type="checkbox" checked={p.controlled.includes(v)} onChange={() => set({ controlled: flip(p.controlled, v) })} /> {rich(cap(v))}</label>)}</fieldset>
    <fieldset><legend>Instruments I need</legend>{equipmentChoices(def).map((v) => <label key={v} className="pf-pick"><input type="checkbox" checked={p.equipment.includes(v)} onChange={() => set({ equipment: flip(p.equipment, v) })} /> {v}</label>)}</fieldset>
    {area('method', 'My method', 'How many readings, over what range, and will you repeat any?', 4)}
    {notes.length > 0 && <ul className="pf-notes" aria-label="Comments on your plan">{notes.map((n) => <li key={n.text} className={n.ok ? 'ok' : 'think'}><b>{n.ok ? 'Good' : 'Think again'}</b> {n.text}</li>)}</ul>}
    {gaps.length > 0 && <p className="tiny" role="status">Still to write: {gaps.join(', ')}.</p>}
    <div className="cl-actions-row"><button className="button" disabled={gaps.length > 0} onClick={() => setSeen(true)}>Check my plan</button><button className="button button-dark" disabled={gaps.length > 0} onClick={() => onReady(p)}>Go to the bench</button></div>
  </section>;
}
/** The learner's plan, as it stands, for the Guide tab and the report. */
export function PlanView({ plan }: { plan: Plan }) {
  return <dl className="sd"><dt>Question</dt><dd>{plan.question}</dd><dt>Hypothesis</dt><dd>{plan.hypothesis}</dd><dt>I change</dt><dd>{rich(plan.independent)}</dd><dt>I measure</dt><dd>{rich(plan.dependent)}</dd><dt>I keep the same</dt><dd>{rich(plan.controlled.join('; '))}</dd><dt>Instruments</dt><dd>{plan.equipment.join(', ')}</dd><dt>Method</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{plan.method}</dd></dl>;
}
export function Evaluate({ plan, onChange, locked, pattern, def }: { plan: Plan; onChange: (p: Plan) => void; locked: boolean; pattern: Relationship | null; def: FullDef }) {
  const said = RELATIONSHIPS.find((r) => r.id === plan.relationship), look = RELATIONSHIPS.find((r) => r.id === pattern);
  return <div className="pf"><h2>Evaluation</h2>
    <label className="cl-field">What my graph shows<select value={plan.relationship ?? ''} disabled={locked} onChange={(e) => onChange({ ...plan, relationship: e.target.value as Relationship })}><option value="">Choose…</option>{RELATIONSHIPS.map((r) => <option key={r.id} value={r.id}>{r.text}</option>)}</select></label>
    <label className="cl-field">What could have made my readings wrong<textarea rows={3} maxLength={1500} value={plan.errors ?? ''} disabled={locked} onChange={(e) => onChange({ ...plan, errors: e.target.value })} /></label>
    <label className="cl-field">Was my hypothesis right? What would I do better?<textarea rows={3} maxLength={1500} value={plan.evaluation ?? ''} disabled={locked} onChange={(e) => onChange({ ...plan, evaluation: e.target.value })} /></label>
    {locked && <div className="pf-compare"><h3 className="pl-sub">Compare with the science</h3>
      <p>{!look ? 'There are too few different readings to tell what the graph shows. Four or more settings are needed.' : said?.id === look.id ? 'Your graph does look the way you described it.' : `Look at your graph again. From your own points it looks more like this: ${look.text.charAt(0).toLowerCase()}${look.text.slice(1)}.`}</p>
      <p><b>What theory expects:</b> {rich(def.expected)}</p><p><b>Known sources of error:</b> {def.errors.join('; ')}.</p><p><b>What the model leaves out or assumes:</b> {rich(def.assumptions.join('; '))}.</p>
      <ul className="pf-notes">{reviewPlan(def, plan).map((n) => <li key={n.text} className={n.ok ? 'ok' : 'think'}><b>{n.ok ? 'Good' : 'Think again'}</b> {n.text}</li>)}</ul></div>}
  </div>;
}
