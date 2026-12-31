// Training for educators: read, try, check. The best score is kept on this device and, when online, on the account.
import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { MODULES, type Module } from './training';

const key = (u: string) => `learnora-science-training:${u}`, saved = (u: string): Record<string, number> => { try { return JSON.parse(localStorage.getItem(key(u)) ?? '{}') as Record<string, number>; } catch { return {}; } };
export default function Training({ userId }: { userId: string }) {
  const [done, setDone] = useState<Record<string, number>>(() => saved(userId)), [open, setOpen] = useState<Module | null>(null);
  useEffect(() => { if (supabase) void supabase.from('science_training').select('module,score').then(({ data }) => { if (data) setDone((d) => { const n = { ...d }; for (const r of data as { module: string; score: number }[]) n[r.module] = Math.max(n[r.module] ?? 0, r.score); return n; }); }); }, []);
  const finish = async (m: Module, score: number) => { const n = { ...done, [m.id]: Math.max(done[m.id] ?? 0, score) }; setDone(n); try { localStorage.setItem(key(userId), JSON.stringify(n)); } catch { /* kept for this visit */ } if (supabase) try { await supabase.rpc('science_record_training', { p_module: m.id, p_score: score, p_out_of: m.check.length }); } catch { /* it stays on this device */ } };
  if (open) return <Lesson m={open} onBack={() => setOpen(null)} onFinish={(s) => void finish(open, s)} />;
  return <><p>Five short modules on teaching with the virtual laboratory. This is Learnora’s own training. It is not an accredited course and gives no professional development points.</p><ul className="sci-list">{MODULES.map((m) => <li key={m.id}><div><strong>{m.title}</strong><span className="tiny">About {m.minutes} minutes{m.id in done ? ` · your best check: ${done[m.id]} of ${m.check.length}` : ''}</span></div>{m.id in done && <Check size={18} aria-label="Finished" />}<button className="button small" onClick={() => setOpen(m)} aria-label={`Open: ${m.title}`}>Open</button></li>)}</ul></>;
}
function Lesson({ m, onBack, onFinish }: { m: Module; onBack: () => void; onFinish: (score: number) => void }) {
  const [a, setA] = useState<(number | null)[]>(() => m.check.map(() => null)), all = a.every((x) => x !== null), score = a.filter((x, i) => x === m.check[i].answer).length, [marked, setMarked] = useState(false);
  return <article className="sc-lesson"><button className="text-button" onClick={onBack}>All modules</button><h2>{m.title}</h2>{m.body.map((p) => <p key={p}>{p}</p>)}<div className="sc-note"><strong>Try it</strong><p>{m.tryIt}</p></div><h3>Check yourself</h3>{m.check.map((q, i) => <fieldset key={q.ask} className="sc-modes"><legend>{q.ask}</legend>{q.options.map((o, j) => <label key={o} className="pf-pick"><input type="radio" name={`q${i}`} disabled={marked} checked={a[i] === j} onChange={() => setA(a.map((x, k) => (k === i ? j : x)))} />{o}</label>)}{marked && <p role="status" className={a[i] === q.answer ? 'ok' : 'warn'}>{a[i] === q.answer ? 'Right. ' : `The answer is “${q.options[q.answer]}”. `}{q.why}</p>}</fieldset>)}
    {marked ? <><p role="status"><b>{score} of {m.check.length} right.</b></p><button className="button button-dark" onClick={onBack}>Finish</button></> : <button className="button button-dark" disabled={!all} onClick={() => { setMarked(true); onFinish(score); }}>Check my answers</button>}</article>;
}
