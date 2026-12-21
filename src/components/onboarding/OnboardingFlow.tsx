import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { JOURNEYS, canContinue, destinationFor, toggleAnswer, type Answers, type Destination, type Journey } from '../../lib/onboarding';
import './onboarding.css';

type Props = {
  journey: Journey;
  activeRoles: string[];
  pendingRoles: string[];
  displayName?: string;
  /** Saves the result to the person's account. Resolves even when the save fails (the flow still closes). */
  onSave: (result: { journey: Journey; answers: Answers; status: 'completed' | 'skipped' }) => Promise<void>;
  onDone: (destination: Destination | null) => void;
};

export default function OnboardingFlow({ journey, activeRoles, pendingRoles, displayName, onSave, onDone }: Props) {
  const def = JOURNEYS[journey];
  const [index, setIndex] = useState(-1); // -1 welcome, steps…, steps.length summary
  const [answers, setAnswers] = useState<Answers>({});
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [index]);
  const step = index >= 0 && index < def.steps.length ? def.steps[index] : null;
  const summary = index >= def.steps.length;
  const destination = summary ? destinationFor(journey, answers, { activeRoles, pendingRoles }) : null;
  const first = (displayName ?? '').trim().split(/\s+/)[0];

  const finish = async (status: 'completed' | 'skipped') => {
    if (saving) return;
    setSaving(true);
    try { await onSave({ journey, answers, status }); } finally { setSaving(false); }
    onDone(status === 'completed' ? destination : null);
  };

  return (
    <div className="onboarding-backdrop" role="presentation">
      <section className={'onboarding onboarding-' + journey} role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <header className="onboarding-top">
          <span className="onboarding-eyebrow">{def.eyebrow}</span>
          {!summary && <button type="button" className="onboarding-skip" onClick={() => void finish('skipped')} disabled={saving}>Skip for now</button>}
        </header>
        <div className="onboarding-progress" aria-hidden="true">
          {def.steps.map((s, i) => <span key={s.id} className={i <= index ? 'on' : ''} />)}
        </div>

        {index === -1 && <div className="onboarding-body" key="welcome">
          <h2 id="onboarding-title" ref={heading} tabIndex={-1}>{first ? `Welcome, ${first}. ` : 'Welcome. '}{def.welcome}</h2>
          <p className="onboarding-lead">{def.intro}</p>
          <div className="onboarding-actions"><span />
            <button type="button" className="button button-dark" onClick={() => setIndex(0)}>Get started <ArrowRight size={15} /></button></div>
        </div>}

        {step && <div className="onboarding-body" key={step.id}>
          <p className="onboarding-count">Question {index + 1} of {def.steps.length}{step.optional ? ' · optional' : ''}</p>
          <h2 id="onboarding-title" ref={heading} tabIndex={-1}>{step.title}</h2>
          <p className="onboarding-lead">{step.lead}</p>
          <div className={'onboarding-options ' + step.kind} role={step.kind === 'single' ? 'radiogroup' : 'group'} aria-labelledby="onboarding-title">
            {step.options.map(o => {
              const on = (answers[step.id] ?? []).includes(o.id);
              return <button type="button" key={o.id} role={step.kind === 'single' ? 'radio' : 'checkbox'} aria-checked={on} className={on ? 'selected' : ''}
                onClick={() => setAnswers(a => toggleAnswer(step, a, o.id))}>
                <span className="onboarding-tick" aria-hidden="true">{on && <Check size={13} />}</span>
                <span><strong>{o.label}</strong>{o.hint && <small>{o.hint}</small>}</span>
              </button>;
            })}
          </div>
          <div className="onboarding-actions">
            <button type="button" className="onboarding-back" onClick={() => setIndex(i => i - 1)}><ArrowLeft size={15} /> Back</button>
            <button type="button" className="button button-dark" disabled={!canContinue(step, answers)} onClick={() => setIndex(i => i + 1)}>
              {step.optional && !(answers[step.id]?.length) ? 'Skip this question' : 'Continue'} <ArrowRight size={15} /></button>
          </div>
        </div>}

        {destination && <div className="onboarding-body" key="summary">
          <p className="onboarding-count">Your next step</p>
          <h2 id="onboarding-title" ref={heading} tabIndex={-1}>{destination.title}</h2>
          <p className="onboarding-lead">{destination.body}</p>
          {destination.notes.length > 0 && <ul className="onboarding-notes">{destination.notes.map(n => <li key={n}>{n}</li>)}</ul>}
          <div className="onboarding-actions">
            <button type="button" className="onboarding-back" onClick={() => setIndex(def.steps.length - 1)} disabled={saving}><ArrowLeft size={15} /> Back</button>
            <button type="button" className="button button-dark" onClick={() => void finish('completed')} disabled={saving}>
              {saving ? <><span className="button-spinner" aria-hidden="true" />Saving…</> : <>{destination.cta} <ArrowRight size={15} /></>}</button>
          </div>
        </div>}
      </section>
    </div>
  );
}
