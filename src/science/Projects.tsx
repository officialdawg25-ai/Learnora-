import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Presentation, X } from 'lucide-react';
import { DataGraph } from '../chemlab/ui/DataGraph';
import { rich } from '../physicslab/ui/rich';
import { EXPERIMENTS } from '../chemlab/content/catalogue';
import { LINEAR } from '../physicslab/learning/registry';
import type { LabEntry } from './labRecords';
import { ExportButtons } from './NotebookView';
import type { NotebookDoc } from './notebookDoc';
import { TOPICS, entryKey, loadProjects, newProject, projectDoc, saveProjects, slidesOf, type Project } from './projects';

const FIELDS: [keyof Project & ('problem' | 'audience' | 'did' | 'found' | 'advise' | 'limits'), string][] = [['problem', 'The problem, and why it matters here'], ['audience', 'Who needs to hear about it'], ['did', 'What I did to find out'], ['found', 'What I found (use your own numbers)'], ['advise', 'What I advise'], ['limits', 'What I am not sure of, and what to measure next']];
export default function Projects({ userId, entries, onOpen }: { userId: string; entries: LabEntry[]; onOpen: (id: string) => void }) {
  const [list, setList] = useState(() => loadProjects(userId)), [open, setOpen] = useState<string | null>(null), [failed, setFailed] = useState(false), [showing, setShowing] = useState(false), p = list.find((q) => q.id === open) ?? null;
  const store = (next: Project[]) => { setList(next); setFailed(!saveProjects(userId, next)); }, change = (q: Partial<Project>) => p && store(list.map((x) => (x.id === p.id ? { ...x, ...q, savedAt: new Date().toISOString() } : x)));
  const topic = TOPICS.find((t) => t.id === p?.topic), docs = useMemo(() => (p ? entries.filter((e) => p.evidence.includes(entryKey(e))).flatMap((e) => { const d = e.doc(); return d ? [d] : []; }) : []), [p, entries]);
  if (!p) return <div className="pj"><p className="tiny">Use your practicals to answer a real question, then present it to your class, family or community. Projects stay on this device.</p>
    {list.length > 0 && <><h3 className="pl-sub">My projects</h3><ul className="sci-list">{list.map((q) => <li key={q.id}><div><strong>{q.title}</strong><span className="tiny">{q.evidence.length} practical{q.evidence.length === 1 ? '' : 's'} as evidence</span></div><button className="button small" onClick={() => setOpen(q.id)} aria-label={`Open project ${q.title}`}>Open</button></li>)}</ul></>}
    <h3 className="pl-sub">Start a project</h3><div className="sci-envs">{TOPICS.map((t) => <button key={t.id} className="sci-env applied" onClick={() => { const n = newProject(t.id); store([n, ...list]); setOpen(n.id); }}><strong>{t.title}</strong><span>{t.question}</span></button>)}</div></div>;
  const usable = entries.filter((e) => e.replayable && e.records.length);
  return <div className="pj"><button className="text-button" onClick={() => setOpen(null)}><ArrowLeft size={14} /> All projects</button>{failed && <p className="cl-draft" role="alert">This device could not save your project (storage may be full). Keep this page open.</p>}
    <label className="cl-field">Title<input value={p.title} maxLength={120} onChange={(e) => change({ title: e.target.value })} /></label>{topic && <><p><b>The question:</b> {topic.question}</p><ul>{topic.think.map((t) => <li key={t}>{t}</li>)}</ul><p><b>Practicals that help:</b></p><div className="cl-actions-row pj-help">{topic.practicals.map((id) => <button key={id} className="button small" onClick={() => onOpen(id)}>{LINEAR[id]?.title ?? EXPERIMENTS[id]?.title ?? id}</button>)}</div></>}
    <fieldset className="pf"><legend>My evidence</legend>{usable.length ? usable.map((e) => { const k = entryKey(e); return <label key={k} className="pf-pick"><input type="checkbox" checked={p.evidence.includes(k)} onChange={() => change({ evidence: p.evidence.includes(k) ? p.evidence.filter((x) => x !== k) : [...p.evidence, k] })} /> {e.title} <span className="tiny">({e.kind.toLowerCase()}, {e.records.length} readings)</span></label>; }) : <p className="muted">Do a practical and record some readings first. It will appear here.</p>}</fieldset>
    {FIELDS.map(([k, label]) => <label key={k} className="cl-field">{label}<textarea rows={3} maxLength={1500} value={p[k]} onChange={(e) => change({ [k]: e.target.value })} /></label>)}
    <div className="cl-actions-row"><button className="button button-dark" onClick={() => setShowing(true)}><Presentation size={15} /> Present</button><button className="text-button" onClick={() => { if (window.confirm('Delete this project? Your practicals are not affected.')) { store(list.filter((q) => q.id !== p.id)); setOpen(null); } }}>Delete this project</button></div>
    <ExportButtons doc={projectDoc(p, docs)} />{showing && <Slides title={p.title} slides={slidesOf(p, docs)} onClose={() => setShowing(false)} />}</div>;
}
/** Full-screen slides, for a class or a hall: arrow keys, buttons, Escape to leave. */
export function Slides({ title, slides, onClose }: { title: string; slides: NotebookDoc['sections']; onClose: () => void }) {
  const [at, setAt] = useState(0), box = useRef<HTMLDivElement>(null), s = slides[at - 1];
  useEffect(() => { const before = document.activeElement as HTMLElement | null, el = box.current; el?.focus(); el?.requestFullscreen?.().catch(() => undefined); return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); before?.focus(); }; }, []);
  const go = (d: number) => setAt((v) => Math.max(0, Math.min(slides.length, v + d)));
  return <div ref={box} className="pj-show" role="dialog" aria-modal="true" aria-label={`Presentation: ${title}`} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1); else if (e.key === 'Escape') onClose(); }}>
    <div className="pj-slide" tabIndex={0} role="region" aria-label="Slide" aria-live="polite">{!s ? <h1>{title}</h1> : <><h2>{s.h}</h2>{s.text?.map((t) => <p key={t}>{rich(t)}</p>)}{s.list && <ul>{s.list.map((t) => <li key={t}>{rich(t)}</li>)}</ul>}{s.graph && <DataGraph spec={s.graph} />}{s.table && <div className="pl-scroll" tabIndex={0} role="region" aria-label={s.h}><table className="pl-table"><thead><tr>{s.table.head.map((h) => <th key={h}>{rich(h)}</th>)}</tr></thead><tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{rich(c)}</td>)}</tr>)}</tbody></table></div>}</>}</div>
    <div className="pj-bar"><button className="button" disabled={at === 0} onClick={() => go(-1)}><ArrowLeft size={16} aria-hidden /> Back</button><span>{at + 1} of {slides.length + 1}</span><button className="button" disabled={at === slides.length} onClick={() => go(1)}>Next <ArrowRight size={16} aria-hidden /></button><button className="button" onClick={onClose}><X size={16} aria-hidden /> Close</button></div></div>;
}
