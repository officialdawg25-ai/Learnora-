// Science Labs home (Phase 8): one place for both laboratories. My Laboratory lists every attempt on this
// device, the Laboratory Notebook shows every value the learner recorded, and the practical skills
// summary covers the written reports from both labs. Only modes that are implemented are listed. All of
// it is read from each laboratory's own store and replayed: nothing here writes, merges or sends data.

import { useEffect, useMemo, useState } from 'react';
import { Atom, BookOpen, ChevronRight, FlaskConical, Leaf, Rocket, ShieldAlert, Waves, Zap } from 'lucide-react';
import { EXPERIMENTS } from '../chemlab/content/catalogue';
import { LINEAR, LINEAR_LIST } from '../physicslab/learning/registry';
import { PL01 } from '../physicslab/learning/analysis';
import { PHYSICS_ROWS, ScienceCatalogue, type CatalogueRow } from './ScienceCatalogue';
import { ENVIRONMENTS, envOf } from '../physicslab/learning/environments';
import { SkillsPanel } from './SkillsPanel';
import { loadLabEntries, type LabEntry } from './labRecords';
import { QualityPicker } from './QualityPicker';
import '../chemlab/ui/chemlab.css';
import '../physicslab/ui/physicslab.css';

export type LabName = 'ChemLab' | 'PhysicsLab';
type Tab = 'mine' | 'notebook' | 'skills' | 'modes' | 'catalogue';
const TABS: { id: Tab; label: string }[] = [
  { id: 'mine', label: 'My Laboratory' }, { id: 'notebook', label: 'Laboratory Notebook' }, { id: 'skills', label: 'Practical skills' },
  { id: 'modes', label: 'Ways to work' }, { id: 'catalogue', label: 'Catalogue' },
];

const CHEM_ORDER = ['CL-04', 'CL-05', 'CL-06', 'CL-07', 'CL-01', 'CL-02', 'CL-03', 'CL-08', 'EXPLORE'];
const chemGuided = CHEM_ORDER.filter((id) => EXPERIMENTS[id]?.mode === 'guided');
const ENV_ICON = { chemistry: FlaskConical, mechanics: Rocket, electricity: Zap, waves: Waves, applied: Leaf } as const;
const PL = LINEAR_LIST.filter((e) => e.id.startsWith('PL')).length + 1;
const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function status(e: LabEntry): string {
  if (e.kind === 'Challenge' && e.submittedAt) return e.challengeMet ? 'Challenge met' : 'Challenge not met yet';
  if (e.submittedAt) return e.lab === 'ChemLab' ? 'Report submitted' : 'Report written';
  return `In progress · ${e.steps} step${e.steps === 1 ? '' : 's'}`;
}

/** A readable name for a notebook field: PhysicsLab columns have labels; other keys are shown as recorded. */
function fieldName(e: LabEntry, key: string): string {
  if (e.lab !== 'ChemLab') {
    const m = key.match(/^(.+)-(\d+)$/);
    if (e.experimentId === 'PL-01' && m) return `${m[1] === 'L' ? 'Length L (m)' : 'Time for 10 oscillations (s)'}, row ${m[2]}`;
    const exp = LINEAR[e.experimentId]; const col = m && exp?.columns.find((c) => c.key === m[1]);
    if (col && m) return `${col.fieldLabel(Number(m[2]))} (${col.unit})`;
  }
  return key;
}

export default function ScienceLabsHome({ userId, onOpen }: { userId: string; onOpen: (lab: LabName, experimentId?: string) => void }) {
  const [tab, setTab] = useState<Tab>('mine');
  const [entries, setEntries] = useState<LabEntry[] | null>(null);
  useEffect(() => { let alive = true; void loadLabEntries(userId).then((e) => { if (alive) setEntries(e); }); return () => { alive = false; }; }, [userId]);
  const reports = useMemo(() => (entries ?? []).flatMap((e) => (e.report ? [e.report] : [])), [entries]);
  const rows = useMemo((): CatalogueRow[] => [...CHEM_ORDER.filter((id) => EXPERIMENTS[id]).map((id): CatalogueRow => { const e = EXPERIMENTS[id]; return { id, lab: 'ChemLab', discipline: 'Chemistry', title: e.title, grade: e.curriculum.grade, topic: e.curriculum.topic, status: 'awaiting_verification' }; }), ...PHYSICS_ROWS], []);
  const list = entries ?? [];
  const written = list.filter((e) => e.submittedAt).length;
  const met = list.filter((e) => e.challengeMet).length;

  return <section className="cl-page sci-home">
    <p className="eyebrow"><span className="eyebrow-line" />LEARNORA SCIENCE &amp; DISCOVERY</p>
    <h1 className="cl-title">Choose where to explore</h1>
    <p className="cl-lede">Five science environments, one laboratory. Do the practical, take your own readings, and see what your results show.</p>
    <p className="cl-draft" role="note"><ShieldAlert size={14} /> Everything on this page is read from this device and nothing here is sent anywhere. Only ChemLab practicals set by a teacher are checked by the server.</p>
    <div className="sci-envs">{ENVIRONMENTS.map((e) => { const Icon = ENV_ICON[e.id], n = LINEAR_LIST.filter((x) => envOf(x) === e.id).length + (e.id === 'mechanics' ? 1 : 0); return <button key={e.id} className={`sci-env ${e.id}`} onClick={() => onOpen('PhysicsLab', `env:${e.id}`)}><Icon size={26} aria-hidden /><strong>{e.title}</strong><span>{e.about}</span><small>{n} practicals{e.id === 'chemistry' ? `, and ${chemGuided.length} more in ChemLab` : ''}</small></button>; })}</div>
    <h2 className="cl-subhead">Or go straight to a laboratory</h2>
    <div className="sci-open">
      <button className="cl-card" onClick={() => onOpen('ChemLab')}><span className="cl-card-tag"><FlaskConical size={13} /> Chemistry</span><strong>ChemLab</strong><span className="cl-card-aim">{chemGuided.length} guided practicals and free exploration.</span><span className="cl-card-foot">Open ChemLab<ChevronRight size={14} /></span></button>
      <button className="cl-card" onClick={() => onOpen('PhysicsLab')}><span className="cl-card-tag"><Atom size={13} /> Physics</span><strong>PhysicsLab</strong><span className="cl-card-aim">{PL} practicals, {PL - 1} of them also as challenges.</span><span className="cl-card-foot">Open PhysicsLab<ChevronRight size={14} /></span></button>
    </div>
    <div className="sci-tabs" role="tablist" aria-label="Science Labs">
      {TABS.map((t) => <button key={t.id} role="tab" id={`sci-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="sci-panel" className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
    </div>
    <div id="sci-panel" role="tabpanel" aria-labelledby={`sci-tab-${tab}`}>
      {entries === null && <p className="tiny">Reading your work on this device…</p>}

      {entries && tab === 'mine' && (list.length === 0
        ? <p className="sci-empty">You have not started a practical on this device yet. Open ChemLab or PhysicsLab above to begin.</p>
        : <>
          <p className="tiny">{list.length} attempt{list.length === 1 ? '' : 's'} on this device · {written} report{written === 1 ? '' : 's'} written{met ? ` · ${met} challenge${met === 1 ? '' : 's'} met` : ''}.</p>
          <ul className="sci-list">{list.map((e) => <li key={`${e.lab}-${e.kind}-${e.experimentId}-${e.startedAt}`}>
            <div><span className="cl-card-tag">{e.lab} · {e.kind}</span><strong>{e.title}</strong>
              <span className="tiny">{status(e)} · last saved {date(e.savedAt)}{e.replayable ? '' : ' · made with an earlier version of the laboratory'}</span></div>
            <button className="button small" onClick={() => onOpen(e.lab === 'ChemLab' ? 'ChemLab' : 'PhysicsLab', e.kind === 'Set by your teacher' ? undefined : e.experimentId)} aria-label={`Open ${e.title}`}>Open</button>
          </li>)}</ul>
        </>)}

      {entries && tab === 'notebook' && (() => {
        const withRecords = list.filter((e) => e.records.length > 0);
        if (!withRecords.length) return <p className="sci-empty">Nothing recorded yet. Values you write in a laboratory notebook appear here, from both laboratories.</p>;
        return <>
          <p className="tiny"><BookOpen size={13} /> Every value you recorded, in the order you wrote it. Records are permanent: a correction is a new entry that refers to the one it replaces, so both stay visible.</p>
          {withRecords.map((e) => { const index = new Map(e.records.map((r, i) => [r.seq, i + 1])); return <article key={`${e.lab}-${e.kind}-${e.experimentId}-${e.startedAt}`} className="sci-notebook">
            <h3>{e.title} <span className="tiny">· {e.lab} · {e.kind} · started {date(e.startedAt)}</span></h3>
            <div className="pl-scroll" tabIndex={0} role="region" aria-label={`Notebook entries: ${e.title}`}><table className="pl-table"><thead><tr><th>Entry</th><th>Field</th><th>Value</th><th>Note</th></tr></thead>
              <tbody>{e.records.map((r, i) => <tr key={r.seq}><td>{i + 1}</td><td>{fieldName(e, r.key)}</td><td>{r.value}</td><td>{r.corrects !== undefined ? `Correction of entry ${index.get(r.corrects) ?? '?'}` : ''}</td></tr>)}</tbody></table></div>
          </article>; })}
        </>;
      })()}

      {entries && tab === 'skills' && <SkillsPanel reports={reports} heading="Your practical skills across both laboratories" />}

      {tab === 'modes' && <ul className="sci-modes">
        <li><strong>Guided practicals</strong><p className="tiny">Step-by-step practicals with a Guide and hints you can ask for: {chemGuided.length} in ChemLab and {LINEAR_LIST.length + 1} across the five environments.</p>
          <div className="cl-actions-row"><button className="button small" onClick={() => onOpen('ChemLab')}>ChemLab</button><button className="button small" onClick={() => onOpen('PhysicsLab')}>PhysicsLab</button></div></li>
        {EXPERIMENTS.EXPLORE && <li><strong>Free exploration</strong><p className="tiny">{EXPERIMENTS.EXPLORE.aim}</p><button className="button small" onClick={() => onOpen('ChemLab', 'EXPLORE')}>Open free exploration</button></li>}
        <li><strong>Challenges</strong><p className="tiny">{LINEAR_LIST.length} practicals can be taken as a challenge: no Guide or hints, every reading typed in yourself, and met only with a correct result and every technique check. The pendulum ({PL01.title.toLowerCase()}) is guided only.</p>
          <button className="button small" onClick={() => onOpen('PhysicsLab')}>Choose a challenge in PhysicsLab</button></li>
        <li><strong>Practical assessments</strong><p className="tiny">Set by your teacher in ChemLab, and shown at the top of ChemLab when your teacher sets one. An assessed practical needs Learnora’s checking service: if it cannot be reached, ChemLab says so and keeps your work on this device.</p>
          <button className="button small" onClick={() => onOpen('ChemLab')}>Open ChemLab</button></li>
      </ul>}

      {tab === 'catalogue' && <ScienceCatalogue rows={rows} />}
    </div>
    <QualityPicker />
  </section>;
}
