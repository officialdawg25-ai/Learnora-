// The guardian's summary of practicals handed in outside ChemLab. Results and feedback only, and only with consent.
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { LINEAR } from '../../physicslab/learning/registry';
interface Row { experiment_id: string; status: string; submitted_at: string; auto_awarded: number | null; auto_max: number | null; teacher_awarded: number | null; teacher_max: number | null; feedback: string | null }
export default function GuardianScience({ learnerId }: { learnerId: string }) {
  const [rows, setRows] = useState<Row[]>([]); useEffect(() => { if (supabase) void supabase.rpc('science_guardian_summary', { p_learner: learnerId }).then(({ data }) => { if (Array.isArray(data)) setRows(data as Row[]); }); }, [learnerId]);
  if (!rows.length) return null; return <><h3>Science &amp; Discovery practicals</h3><div className="pl-scroll" tabIndex={0} role="region" aria-label="Science and Discovery practicals"><table className="cl-table"><thead><tr><th>Practical</th><th>Handed in</th><th>Technique</th><th>Teacher’s mark</th><th>Teacher’s feedback</th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}><td>{LINEAR[r.experiment_id]?.title ?? r.experiment_id}</td><td>{new Date(r.submitted_at).toLocaleDateString()}</td><td>{r.auto_max ? `${r.auto_awarded} of ${r.auto_max}` : 'Could not be checked'}</td><td>{r.teacher_max ? `${r.teacher_awarded} of ${r.teacher_max}` : '–'}</td><td>{r.feedback ?? '–'}</td></tr>)}</tbody></table></div></>;
}
