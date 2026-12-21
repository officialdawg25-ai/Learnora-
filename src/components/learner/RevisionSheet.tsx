// Printable revision sheet (R-05). Topics still being built plus the learner's
// due Memory Forge questions, laid out for paper. Use the browser's Print
// (or "Save as PDF"). When offline, the questions come from the copy of the
// Memory Forge list saved on this device.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { LoaderCircle, Printer } from 'lucide-react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readForgeDue } from '../../lib/offline'
import { buildSheet } from '../../lib/revisionSheet'
import type { Sheet, SheetDue, SheetNode } from '../../lib/revisionSheet'

// Android's WebView has no print screen, so the app points to the browser instead.
const isNativeApp = () => Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.())

export default function RevisionSheet({ supabase, userId, onNotice }: { supabase: SupabaseClient; userId: string; onNotice: (m: string) => void }) {
  const [sheet, setSheet] = useState<Sheet | null>(null), [framework, setFramework] = useState(''), [offline, setOffline] = useState(false)
  useEffect(() => {
    void (async () => {
      let nodes: SheetNode[] = [], due: SheetDue[] = []
      const [m, f] = await Promise.all([supabase.rpc('my_knowledge_map', { p_framework: null }), supabase.rpc('memory_forge_due', { p_limit: 12 })])
      if (!m.error && m.data) {
        nodes = m.data.nodes ?? []
        setFramework((m.data.frameworks ?? []).find((x: { id: string }) => x.id === m.data.framework_id)?.name ?? '')
      }
      if (!f.error && f.data) due = f.data.due ?? []
      else {
        const cached = await readForgeDue(userId) as { due?: SheetDue[] } | null
        if (cached?.due) { due = cached.due; setOffline(true) }
      }
      if (m.error && f.error && !due.length) onNotice('The revision sheet needs a connection the first time. Open Memory Forge once while online.')
      setSheet(buildSheet(nodes, due))
    })()
  }, [])
  if (!sheet) return <p className="form-hint"><LoaderCircle size={14} className="spin"/> Building your sheet…</p>
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  const body = sheet.empty ? null : <article className="print-sheet" aria-label="Revision sheet">
      <header><img src="/brand/learnora-mark.svg" alt="" width={28} height={28}/><div><h2>Revision sheet</h2><p>{framework && framework + ' · '}{today}</p></div></header>
      {sheet.topics.length > 0 && <section><h3>Topics to revisit</h3><ul className="sheet-topics">{sheet.topics.map(t => <li key={t}>☐ {t}</li>)}</ul></section>}
      {sheet.questions.length > 0 && <section><h3>Practice questions</h3>
        <ol className="sheet-questions">{sheet.questions.map(q => <li key={q.n}>
          <p><small>{q.topic}</small>{q.prompt}</p>
          {q.kind === 'choice' ? <ul className="sheet-options">{q.options.map(o => <li key={o.letter}>○ {o.letter}. {o.text}</li>)}</ul>
            : <div className="sheet-lines" aria-hidden="true"><span/><span/></div>}
        </li>)}</ol></section>}
      <footer>Check your answers in Memory Forge when you are next online. Learnora · learning with purpose</footer>
    </article>
  return <div className="revision-sheet-wrap">
    <div className="sp-actions no-print">
      {isNativeApp() ? <p className="form-hint">Printing is not available in the Android app yet. Open Learnora in your phone’s browser, sign in and print this sheet from there.</p>
        : <><button className="button button-dark" onClick={() => window.print()} disabled={sheet.empty}><Printer size={15}/> Print or save as PDF</button>
          <p className="form-hint">Uses your device’s print screen. Choose “Save as PDF” to keep a copy.</p></>}
      {offline && <p className="form-hint">You are offline, so questions come from the list saved on this device.</p>}
    </div>
    {sheet.empty ? <div className="learner-empty"><h3>Nothing to print yet.</h3><p>Your sheet fills up as you practise. Topics you are still building and questions due for review will appear here.</p></div>
    : <>{body}{createPortal(<div className="print-portal">{body}</div>, document.body)}</>}
  </div>
}
