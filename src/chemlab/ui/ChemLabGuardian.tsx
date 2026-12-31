import { Suspense, lazy, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { EXPERIMENTS } from '../content/catalogue';
import './chemlab.css';

const GuardianScience = lazy(() => import('../../science/school/GuardianScience'));

interface SummaryRow { experiment_id: string; status: string; submitted_at: string | null; safety_incidents: number; auto_marks: { awarded: number | null; max: number | null } | null; educator_marks: { awarded: number | null; max: number | null } | null }

/** Guardian view: a consented summary of submitted ChemLab practicals (no raw logs or readings). */
export default function ChemLabGuardian({ userId }: { userId: string }) {
  const [learners, setLearners] = useState<{ id: string; name: string; rows: SummaryRow[] | null; error: string | null }[]>([]);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    void (async () => {
      const { data } = await client.from('guardian_relationships').select('learner_user_id').eq('guardian_user_id', userId).eq('status', 'active');
      const ids = [...new Set(((data ?? []) as { learner_user_id: string }[]).map((r) => r.learner_user_id))];
      const { data: profiles } = ids.length ? await client.from('profiles').select('id,display_name').in('id', ids) : { data: [] };
      const names = new Map(((profiles ?? []) as { id: string; display_name: string }[]).map((p) => [p.id, p.display_name.split(' ')[0]]));
      const out = await Promise.all(ids.map(async (id) => {
        const { data: rows, error } = await client.rpc('chemlab_guardian_summary', { p_learner: id });
        return { id, name: names.get(id) ?? 'Your child', rows: error ? null : (rows as SummaryRow[]), error: error ? 'Your child has not shared assessment reports with you.' : null };
      }));
      setLearners(out);
    })();
  }, [userId]);
  return <section className="cl-page">
    <p className="eyebrow"><span className="eyebrow-line" />SCIENCE PRACTICALS</p>
    <h1 className="cl-title">Virtual science practicals</h1>
    <p className="cl-lede">A summary of the practicals your child has submitted. You see results and marks only with your child's consent to share assessment reports.</p>
    {learners.length === 0 && <p className="muted">No linked learners yet.</p>}
    {learners.map((l) => <div key={l.id}><h2 className="cl-subhead">{l.name}</h2>
      {l.error ? <p className="muted">{l.error}</p> : !l.rows?.length ? <p className="muted">No ChemLab practicals submitted yet.</p> :
        <table className="cl-table"><thead><tr><th>Practical</th><th>Submitted</th><th>Checked by the server</th><th>Safety reminders</th><th>Marks</th></tr></thead>
          <tbody>{l.rows.map((r, i) => <tr key={i}><td>{EXPERIMENTS[r.experiment_id]?.title ?? r.experiment_id}</td><td>{r.submitted_at ? new Date(r.submitted_at).toLocaleDateString() : '–'}</td>
            <td>{r.status === 'verified' ? 'Yes' : 'Could not be checked'}</td><td>{r.safety_incidents}</td>
            <td>{r.educator_marks?.max ? `${r.educator_marks.awarded}/${r.educator_marks.max} (teacher)` : ''}{r.auto_marks?.max ? ` ${r.auto_marks.awarded}/${r.auto_marks.max} (automatic)` : ''}</td></tr>)}</tbody></table>}
      {!l.error && <Suspense fallback={null}><GuardianScience learnerId={l.id} /></Suspense>}
    </div>)}
  </section>;
}
