// Learnora Science Intelligence beside the bench: what to think about next, the science at three depths, common
// wrong ideas, revision questions, reading aloud, and a question to the online tutor. The first five work with no
// connection and come from the practical's own definition and the learner's own notebook.
import { useEffect, useState, type ReactNode } from 'react';
import { MapPin, Volume2, VolumeX } from 'lucide-react';
import { QUESTION_LIMIT, askExplain, type ExplainOutcome } from '../chemlab/learning/explain';
import type { FullDef } from '../physicslab/learning/definitions';
import { questionsFor } from '../physicslab/learning/revision';
import { explain, ideasFor, type Depth, type TutorCard } from '../physicslab/learning/tutor';
import { rich } from '../physicslab/ui/rich';
import { PACKS, sayIn, savedLanguage, saveLanguage } from './languages';
import { canSpeak, hush, speak } from './speech';

const KEY = 'learnora-science-depth', DEPTHS: [Depth, string][] = [['simple', 'Simple'], ['standard', 'Standard'], ['advanced', 'Advanced']];
const savedDepth = (level?: string): Depth => { try { const v = localStorage.getItem(KEY); if (v === 'simple' || v === 'standard' || v === 'advanced') return v; } catch { /* private mode */ } return level && /4|7/.test(level) ? 'simple' : 'standard'; };
function Card({ c }: { c: TutorCard }) { return <li className={`si-card ${c.kind}`}><strong>{c.title}</strong>{c.text.map((t) => <p key={t}>{rich(t)}</p>)}</li>; }

export function Quiz({ id, def }: { id: string; def: FullDef }) {
  const [seed, setSeed] = useState(1), [at, setAt] = useState(0), [picked, setPicked] = useState<number | null>(null), [right, setRight] = useState(0), qs = questionsFor(id, def, seed), q = qs[at];
  if (!q) return <div className="si-quiz" role="status"><p><b>{right} of {qs.length} right.</b> {right === qs.length ? 'You know the ideas behind this practical.' : 'Read the idea again, then try once more: the order will change.'}</p><button className="button small" onClick={() => { setSeed(seed + 1); setAt(0); setRight(0); setPicked(null); }}>Try again</button></div>;
  return <div className="si-quiz"><p className="tiny">Question {at + 1} of {qs.length}</p><fieldset><legend>{q.ask}</legend>{q.options.map((o, i) => <button key={o} type="button" disabled={picked !== null} className={picked === null ? '' : i === q.answer ? 'right' : i === picked ? 'wrong' : ''} onClick={() => { setPicked(i); if (i === q.answer) setRight(right + 1); }}>{rich(o)}{picked !== null && i === q.answer && <b> ✓ correct</b>}{picked === i && i !== q.answer && <b> ✗ your answer</b>}</button>)}</fieldset>
    {picked !== null && <div role="status"><p>{rich(q.why)}</p><button className="button small" onClick={() => { setAt(at + 1); setPicked(null); }}>Next</button></div>}</div>;
}
export default function SciencePanel({ id, def, level, cards, sheet, where, children }: { id: string; def: FullDef; level?: string; cards: TutorCard[]; /** The facts sent with a question; null when the tutor may not be asked. */ sheet: (() => string) | null; where?: { text: string; show: () => void } | null; children?: ReactNode }) {
  const [depth, setDepth] = useState<Depth>(() => savedDepth(level)), [talking, setTalking] = useState(false), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [out, setOut] = useState<ExplainOutcome | null>(null), [showSheet, setShow] = useState(false);
  const [lang, setLang] = useState(savedLanguage);
  useEffect(() => hush, []);
  const pick = (d: Depth) => { setDepth(d); try { localStorage.setItem(KEY, d); } catch { /* private mode */ } }, say = sayIn(lang), told = (l: TutorCard[]) => l.map((c) => ({ ...c, title: say(c.title), text: c.text.map(say) })), lesson = told(explain(id, def, depth));
  const read = (list: TutorCard[]) => { if (talking) { hush(); setTalking(false); return; } setTalking(true); speak(list.map((c) => `${c.title}. ${c.text.join(' ')}`).join(' '), () => setTalking(false)); };
  const ask = async (e: React.FormEvent) => { e.preventDefault(); if (!sheet || !q.trim() || busy) return; setBusy(true); setOut(null); try { setOut(await askExplain(`Explain at this depth: ${depth}.\n${sheet()}`, q, id.startsWith('CL') ? 'chemlab' : 'science')); } finally { setBusy(false); } };
  const Speaker = ({ list, label }: { list: TutorCard[]; label: string }) => canSpeak() ? <button className="text-button" onClick={() => read(list)} aria-label={talking ? 'Stop reading' : label}>{talking ? <VolumeX size={14} aria-hidden /> : <Volume2 size={14} aria-hidden />} {talking ? 'Stop' : 'Read aloud'}</button> : null;
  return <div className="cl-panel-body si">{!!PACKS.length && <label className="cl-field">Language of the explanations<select value={lang} onChange={(e) => { setLang(e.target.value); saveLanguage(e.target.value); }}><option value="en">English</option>{PACKS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</select></label>}<h3 className="pl-sub">Think about this</h3><ul className="si-list" aria-live="polite">{told(cards).map((c) => <Card key={c.title} c={c} />)}</ul>
    {where && <div className="si-where"><button className="button small" onClick={where.show}><MapPin size={14} aria-hidden /> Show me where</button><p className="tiny">{where.text}</p></div>}
    <div className="si-row"><h3 className="pl-sub">The science</h3><Speaker list={lesson} label="Read the science aloud" /></div>
    <div className="pl-filters"><div role="group" aria-label="How deep">{DEPTHS.map(([d, t]) => <button key={d} aria-pressed={depth === d} onClick={() => pick(d)}>{t}</button>)}</div></div><ul className="si-list">{lesson.map((c) => <Card key={c.title} c={c} />)}</ul>
    <details><summary>Common wrong ideas</summary><ul className="si-list">{told(ideasFor(id)).map((c) => <Card key={c.title} c={c} />)}</ul></details>
    <details><summary>Revision questions</summary><Quiz id={id} def={def} /></details>{children}
    {sheet && <section className="cl-explain"><h3 className="pl-sub">Ask a question</h3><p className="tiny">This part needs a connection and is answered by AI. It is sent only the facts of this experiment and your readings: no name, class or school. It cannot change your results.</p>
      <form onSubmit={ask}><label className="cl-field">Your question<textarea rows={2} maxLength={QUESTION_LIMIT} value={q} onChange={(e) => setQ(e.target.value)} /></label><div className="cl-actions-row"><button type="button" className="text-button" aria-expanded={showSheet} onClick={() => setShow(!showSheet)}>{showSheet ? 'Hide' : 'Show'} what is sent</button><button className="button small" disabled={busy || !q.trim()}>{busy ? 'Asking…' : 'Ask'}</button></div></form>
      {showSheet && <pre className="cl-sheet">{sheet()}</pre>}<div role="status" aria-live="polite">{out && (out.ok ? <div className="cl-answer"><p style={{ whiteSpace: 'pre-wrap' }}>{out.answer}</p><p className="tiny">{out.disclaimer}</p></div> : <p className="cl-draft">{out.message}</p>)}</div></section>}</div>;
}
