// The full notebook of one attempt on screen, with "Save as PDF" and "Print".
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import { DataGraph } from '../chemlab/ui/DataGraph';
import { rich } from '../physicslab/ui/rich';
import type { NotebookDoc } from './notebookDoc';

export function NotebookBody({ doc }: { doc: NotebookDoc }) {
  return <article className="nb"><p className="eyebrow">LEARNORA SCIENCE &amp; DISCOVERY</p><h2>{doc.title}</h2><p className="tiny">{doc.meta.join(' · ')}</p>
    {doc.sections.map((s) => <section key={s.h}><h3>{s.h}</h3>{s.text?.map((t) => <p key={t} style={{ whiteSpace: 'pre-wrap' }}>{rich(t)}</p>)}{!!s.list?.length && <ul>{s.list.map((t, i) => <li key={i}>{rich(t)}</li>)}</ul>}
      {s.table && (s.table.rows.length ? <div className="pl-scroll" tabIndex={0} role="region" aria-label={s.h}><table className="pl-table"><thead><tr>{s.table.head.map((h) => <th key={h}>{rich(h)}</th>)}</tr></thead><tbody>{s.table.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{rich(c)}</td>)}</tr>)}</tbody></table></div> : <p className="muted">Nothing recorded yet.</p>)}
      {s.graph && <DataGraph spec={s.graph} />}</section>)}<p className="tiny">{doc.note}</p></article>;
}
export function ExportButtons({ doc, named = true }: { doc: NotebookDoc; named?: boolean }) {
  const [busy, setBusy] = useState(false), [said, setSaid] = useState(''), [name, setName] = useState(''), [printing, setPrinting] = useState(false), inApp = /; wv\)/.test(navigator.userAgent);
  const save = async () => { setBusy(true); setSaid(''); try { const { reportPdf, saveFile } = await import('./reportPdf'); const how = await saveFile(await reportPdf(doc, name), `${doc.id}-${doc.title.replace(/[^A-Za-z0-9]+/g, '-').slice(0, 40)}.pdf`); setSaid(how === 'app' ? 'Saved. Look in Downloads, in the Learnora folder, or choose where to send it if your phone asks.' : 'Your PDF is in your downloads.'); } catch (e) { setSaid(e instanceof Error ? e.message : 'The PDF could not be made.'); } finally { setBusy(false); } };
  const print = () => { setPrinting(true); setTimeout(() => { window.print(); setPrinting(false); }, 80); };
  return <div className="nb-save">{named && <label className="cl-field">Your name on the report (optional, stays on this device)<input value={name} maxLength={80} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>}
    <div className="cl-actions-row"><button className="button button-dark" disabled={busy} onClick={() => void save()}><Download size={15} /> {busy ? 'Making the PDF…' : 'Save as PDF'}</button>{!inApp && <button className="button" onClick={print}><Printer size={15} /> Print</button>}</div><p role="status" className="tiny">{said}</p>
    {printing && createPortal(<div className="print-portal">{name && <p>Name: {name}</p>}<NotebookBody doc={doc} /></div>, document.body)}</div>;
}
export function FullDoc({ doc, named }: { doc: NotebookDoc | null; named?: boolean }) { return doc ? <section className="nb-wrap"><ExportButtons doc={doc} named={named} /><NotebookBody doc={doc} /></section> : <p className="muted">This notebook cannot be opened with this version of the laboratory.</p>; }
