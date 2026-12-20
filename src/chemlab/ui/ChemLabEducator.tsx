import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { EXPERIMENTS } from '../content/catalogue';
import './chemlab.css';

interface ClassRow { id: string; name: string }
interface AssignmentRow { id: string; experiment_id: string; opens_at: string; closes_at: string; assessed: boolean; hint_policy: string }
interface OverviewRow { learner_user_id: string; display_name: string; attempt_id: string | null; status: string; submitted_at: string | null; max_hint_level: number; hazards: number; result: Record<string, number | null> | null; auto_marks: { awarded: number | null; max: number | null } | null; educator_marks: { awarded: number | null; max: number | null } | null; report_id: string | null }

const GUIDED = Object.values(EXPERIMENTS).filter((e) => e.mode === 'guided');
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

/** Educator ChemLab: assign practicals to a class, follow progress, mark what the engine cannot. */
export default function ChemLabEducator({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState('');
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [overview, setOverview] = useState<OverviewRow[] | null>(null);
  const [form, setForm] = useState({ experiment: 'CL-01', opens: local(new Date()), closes: local(new Date(Date.now() + 7 * 864e5)), hint: 'full', assessed: false, instructions: '' });
  const [marking, setMarking] = useState<OverviewRow | null>(null);

  useEffect(() => {
    if (!supabase) return;
    void supabase.from('class_memberships').select('class_id, institution_classes(id,name)').eq('user_id', userId).eq('status', 'active').in('role', ['educator', 'assistant'])
      .then(({ data, error }) => {
        if (error) { onNotice(error.message); return; }
        const rows = ((data ?? []) as unknown as { institution_classes: ClassRow | null }[]).map((r) => r.institution_classes).filter((c): c is ClassRow => !!c);
        setClasses(rows); if (rows[0]) setClassId((c) => c || rows[0].id);
      });
  }, [userId, onNotice]);

  const loadAssignments = async (cid: string) => {
    if (!supabase || !cid) return;
    const { data, error } = await supabase.from('chemlab_practical_assignments').select('id,experiment_id,opens_at,closes_at,assessed,hint_policy').eq('class_id', cid).order('created_at', { ascending: false });
    if (error) onNotice(error.message); else setAssignments((data ?? []) as AssignmentRow[]);
  };
  useEffect(() => { void loadAssignments(classId); setSelected(''); setOverview(null); }, [classId]);

  const loadOverview = async (id: string) => {
    if (!supabase) return; setSelected(id);
    const { data, error } = await supabase.rpc('chemlab_class_overview', { p_assignment: id });
    if (error) onNotice(error.message); else setOverview((data ?? []) as OverviewRow[]);
  };

  const assign = async () => {
    if (!supabase || !classId) return;
    const { error } = await supabase.rpc('chemlab_assign', { p_class_id: classId, p_experiment_id: form.experiment, p_opens_at: new Date(form.opens).toISOString(), p_closes_at: new Date(form.closes).toISOString(), p_hint_policy: form.hint, p_assessed: form.assessed, p_instructions: form.instructions });
    if (error) onNotice(error.message); else { onNotice('Practical assigned to the class.'); await loadAssignments(classId); }
  };

  if (!supabase) return <section className="cl-page"><p className="muted">ChemLab class tools need a connection to Learnora.</p></section>;
  return <section className="cl-page">
    <p className="eyebrow"><span className="eyebrow-line" />CHEMLAB FOR EDUCATORS</p>
    <h1 className="cl-title">Virtual practicals</h1>
    <p className="cl-lede">Assign a ChemLab practical to a class. Each learner gets their own unknown values; their experiment is replayed and checked on the server when they submit. You mark the criteria that need judgement.</p>
    <p className="cl-draft">Pilot content: scientific values and curriculum links are awaiting review by a chemistry educator. Use ChemLab to prepare for, not replace, practical work in a real laboratory.</p>
    {classes.length === 0 ? <p className="muted">You are not an active educator in any class yet. Classes are created by your institution.</p> : <>
      <label className="cl-field" style={{ maxWidth: 360, marginTop: 20 }}>Class
        <select value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <div className="cl-brief-grid">
        <div>
          <h2>Assign a practical</h2>
          <div className="cl-form">
            <label className="cl-field">Experiment<select value={form.experiment} onChange={(e) => setForm({ ...form, experiment: e.target.value })}>{GUIDED.map((e) => <option key={e.id} value={e.id}>{e.id}: {e.title}</option>)}</select></label>
            <label className="cl-field">Opens<input type="datetime-local" value={form.opens} onChange={(e) => setForm({ ...form, opens: e.target.value })} /></label>
            <label className="cl-field">Closes<input type="datetime-local" value={form.closes} onChange={(e) => setForm({ ...form, closes: e.target.value })} /></label>
            <label className="cl-field">Hints<select value={form.hint} onChange={(e) => setForm({ ...form, hint: e.target.value })}><option value="full">All hint levels</option><option value="limited">First two levels only</option><option value="none">No hints</option></select></label>
            <label className="cl-check"><input type="checkbox" checked={form.assessed} onChange={(e) => setForm({ ...form, assessed: e.target.checked })} /> Assessed (server issues the unknown values; learners must be online to start)</label>
            <label className="cl-field">Instructions<textarea rows={2} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} /></label>
            <button className="button button-dark" onClick={() => void assign()}>Assign</button>
          </div>
        </div>
        <div>
          <h2>Assigned</h2>
          {assignments.length === 0 ? <p className="muted">Nothing assigned to this class yet.</p> : <ul className="cl-list">{assignments.map((a) => <li key={a.id}><button className={selected === a.id ? 'active' : ''} onClick={() => void loadOverview(a.id)}><b>{a.experiment_id}</b> {EXPERIMENTS[a.experiment_id]?.title}<small>{a.assessed ? 'Assessed' : 'Practice'} · closes {new Date(a.closes_at).toLocaleString()}</small></button></li>)}</ul>}
        </div>
      </div>
      {overview && <><h2 className="cl-subhead">Class progress</h2>
        <table className="cl-table"><thead><tr><th>Learner</th><th>Status</th><th>Result</th><th>Hints (max level)</th><th>Safety events</th><th>Auto marks</th><th>Your marks</th><th /></tr></thead>
          <tbody>{overview.map((r) => <tr key={r.learner_user_id}><td>{r.display_name}</td><td>{r.status.replace('_', ' ')}</td>
            <td>{r.result ? Object.entries(r.result).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join('; ') || '–' : '–'}</td>
            <td>{r.max_hint_level || '–'}</td><td>{r.hazards}</td>
            <td>{r.auto_marks?.max ? `${r.auto_marks.awarded}/${r.auto_marks.max}` : '–'}</td>
            <td>{r.educator_marks?.max ? `${r.educator_marks.awarded}/${r.educator_marks.max}` : '–'}</td>
            <td>{r.report_id && <button className="text-button" onClick={() => setMarking(r)}>Mark</button>}</td></tr>)}</tbody></table></>}
    </>}
    {marking?.report_id && <MarkReport row={marking} experimentId={assignments.find((a) => a.id === selected)?.experiment_id ?? 'CL-01'} onClose={() => { setMarking(null); void loadOverview(selected); }} onNotice={onNotice} />}
  </section>;
}

function MarkReport({ row, experimentId, onClose, onNotice }: { row: OverviewRow; experimentId: string; onClose: () => void; onNotice: (m: string) => void }) {
  const [body, setBody] = useState<{ conclusion?: string; calcs?: Record<string, number | null> } | null>(null);
  const [auto, setAuto] = useState<Record<string, { awarded: number; evidence: string }>>({});
  const [marks, setMarks] = useState<Record<string, string>>({});
  const rubric = EXPERIMENTS[experimentId]?.rubric ?? [];
  useEffect(() => {
    if (!supabase || !row.report_id) return;
    void supabase.from('chemlab_reports').select('body').eq('id', row.report_id).single().then(({ data }) => setBody((data?.body ?? null) as typeof body));
    void supabase.from('chemlab_report_marks').select('criterion_id,awarded,evidence,source').eq('report_id', row.report_id).then(({ data }) => {
      const a: typeof auto = {}; const m: Record<string, string> = {};
      for (const k of (data ?? []) as { criterion_id: string; awarded: number; evidence: string; source: string }[]) { if (k.source === 'auto') a[k.criterion_id] = { awarded: k.awarded, evidence: k.evidence }; else m[k.criterion_id] = String(k.awarded); }
      setAuto(a); setMarks(m);
    });
  }, [row.report_id]);
  const save = async () => {
    if (!supabase || !row.report_id) return;
    for (const r of rubric) {
      const v = marks[r.id]; if (v === undefined || v === '') continue;
      const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > r.marks) { onNotice(`${r.id}: enter 0 to ${r.marks}.`); return; }
      const { error } = await supabase.rpc('chemlab_mark_report', { p_report: row.report_id, p_criterion: r.id, p_awarded: n, p_max: r.marks, p_evidence: '' });
      if (error) { onNotice(error.message); return; }
    }
    onNotice('Marks saved.'); onClose();
  };
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={`Mark ${row.display_name}`}>
    <div className="cl-dialog" style={{ width: 'min(100%, 680px)' }}>
      <h2>{row.display_name}: report</h2>
      {body?.calcs && <p className="tiny">Calculations: {Object.entries(body.calcs).map(([k, v]) => `${k} = ${v ?? '–'}`).join('; ')}</p>}
      <p style={{ whiteSpace: 'pre-wrap' }}>{body?.conclusion || <span className="muted">No conclusion written.</span>}</p>
      <table className="cl-table"><thead><tr><th>Criterion</th><th>Automatic</th><th>Your mark</th></tr></thead><tbody>
        {rubric.map((r) => <tr key={r.id}><td>{r.id}. {r.description}</td><td>{auto[r.id] ? `${auto[r.id].awarded}/${r.marks}: ${auto[r.id].evidence}` : '–'}</td>
          <td><input aria-label={`Mark for ${r.id}`} inputMode="decimal" style={{ width: 64 }} value={marks[r.id] ?? ''} onChange={(e) => setMarks({ ...marks, [r.id]: e.target.value })} /> / {r.marks}</td></tr>)}
      </tbody></table>
      <p className="tiny">Your marks are kept alongside the automatic marks and do not overwrite them. Every change is audited.</p>
      <div className="cl-actions-row"><button className="button" onClick={onClose}>Cancel</button><button className="button button-dark" onClick={() => void save()}>Save marks</button></div>
    </div></div>;
}
