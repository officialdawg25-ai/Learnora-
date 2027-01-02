// The educator's classroom: class work, the register, topics, and what the class understands.
import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import ClassInsights from '../ClassInsights'
import InterventionGroups from '../InterventionGroups'
import Register from './Register'
import TopicPlan from './TopicPlan'
import WorkEditor from './WorkEditor'
import WorkResults from './WorkResults'
import { missing, NOT_ON, when, type ClassRow, type Topic, type Work, type WorkRow } from './shared'
import './classroom.css'

type Tab = 'work' | 'register' | 'topics' | 'insights'
const TABS: [Tab, string][] = [['work', 'Class work'], ['register', 'Register'], ['topics', 'Topics'], ['insights', 'What they understand']]
type Screen = { at: 'list' } | { at: 'edit'; work: Work | null; follows: { id: string; title: string } | null } | { at: 'results'; id: string }

export default function ClassroomWorkspace({ userId, onNotice }: { userId: string; onNotice: (m: string) => void }) {
  const [classes, setClasses] = useState<ClassRow[] | null>(null), [classId, setClassId] = useState(''), [tab, setTab] = useState<Tab>('work'), [screen, setScreen] = useState<Screen>({ at: 'list' })
  const [topics, setTopics] = useState<Topic[]>([]), [list, setList] = useState<{ class_size: number; work: WorkRow[] } | null>(null), [why, setWhy] = useState('')
  useEffect(() => {
    if (!supabase) { setClasses([]); return }
    void supabase.from('class_memberships').select('class_id, institution_classes(id,name,grade_or_level)').eq('user_id', userId).eq('status', 'active').in('role', ['educator', 'assistant']).then(({ data, error }) => {
      if (error) { setWhy('Your classes could not load. Check your connection.'); setClasses([]); return }
      const rows = [...new Map(((data ?? []) as unknown as { institution_classes: ClassRow | null }[]).flatMap(r => (r.institution_classes ? [[r.institution_classes.id, r.institution_classes] as const] : []))).values()]
      setClasses(rows); setClassId(c => c || rows[0]?.id || '')
    })
    void supabase.from('competencies').select('id,title,framework_id,sort_order,competency_frameworks(name)').order('framework_id').order('sort_order').limit(1000).then(({ data }) => setTopics(((data ?? []) as unknown as { id: string; title: string; framework_id: string; competency_frameworks: { name: string } | null }[]).map(c => ({ id: c.id, title: c.title, framework_id: c.framework_id, framework: c.competency_frameworks?.name ?? 'Curriculum' }))))
  }, [userId])
  const load = useCallback(async () => {
    if (!supabase || !classId) return
    const { data, error } = await supabase.rpc('class_work_list', { p_class: classId })
    setWhy(error ? (missing(error) ? NOT_ON : 'Class work could not load. Check your connection.') : ''); setList(error ? null : (data as { class_size: number; work: WorkRow[] }))
  }, [classId])
  useEffect(() => { setList(null); setScreen({ at: 'list' }); void load() }, [load])
  const home = () => { setScreen({ at: 'list' }); void load() }, chosen = classes?.find(c => c.id === classId)
  async function edit(id: string) { if (!supabase) return; const { data, error } = await supabase.rpc('class_work_edit', { p_work: id }); if (error) onNotice('The draft could not open. ' + error.message); else setScreen({ at: 'edit', work: data as Work, follows: null }) }
  async function remove(w: WorkRow) { if (!supabase || !window.confirm(`Delete the draft “${w.title}”? This cannot be undone.`)) return; const { error } = await supabase.rpc('class_work_delete_draft', { p_work: w.id }); if (error) onNotice('Not deleted. ' + error.message); void load() }
  const now = Date.now()
  return <section className="cw"><p className="eyebrow">MY CLASSROOM</p><h1>{chosen ? chosen.name : 'Your classes'}</h1>
    {classes === null ? <p role="status">Loading your classes…</p> : classes.length === 0 ? <><p>{why || 'You are not in a class yet.'}</p>{!why && <p className="cw-hint">Your school adds you to a class from its Institution workspace. You then accept it under Invitations.</p>}</> : <>
      <label className="cw-pick">Class<select value={classId} onChange={e => setClassId(e.target.value)}>{classes.map(c => <option key={c.id} value={c.id}>{c.name}{c.grade_or_level ? `, ${c.grade_or_level}` : ''}</option>)}</select></label>
      <div className="cw-tabs" role="tablist" aria-label="Classroom">{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k === 'work') home() }}>{t}</button>)}</div>
      {tab === 'register' && <Register key={classId} classId={classId} onNotice={onNotice}/>}
      {tab === 'topics' && <TopicPlan key={classId + topics.length} classId={classId} topics={topics} onNotice={onNotice}/>}
      {tab === 'insights' && chosen && <div key={classId} className="cw-insights"><ClassInsights classes={[chosen]} onNotice={onNotice}/><InterventionGroups classes={[chosen]} onNotice={onNotice}/></div>}
      {tab === 'work' && (screen.at === 'edit' ? <WorkEditor key={screen.work?.id ?? 'new'} classId={classId} className={chosen?.name ?? 'the class'} work={screen.work} follows={screen.follows} topics={topics} onBack={home} onSaved={home} onNotice={onNotice}/>
        : screen.at === 'results' ? <WorkResults id={screen.id} onBack={home} onNotice={onNotice} onFollow={w => setScreen({ at: 'edit', work: w, follows: { id: w.id, title: w.title } })}/>
        : <>{why && <p className="cw-alert" role="alert">{why}</p>}{!why && !list && <p role="status">Loading class work…</p>}
          {list && <><div className="cw-actions"><button className="button button-dark" onClick={() => setScreen({ at: 'edit', work: null, follows: null })}><Plus size={15}/> New class work</button></div>
            {list.work.length === 0 ? <p>Nothing has been set for this class. Class work can be notes to read, links, or questions that are marked for you.</p> : <ul className="cw-list">{list.work.map(w => <li key={w.id}><div><strong>{w.title}</strong><small>{[w.topic, w.questions ? `${w.questions} question${w.questions === 1 ? '' : 's'}` : 'Reading only'].filter(Boolean).join(', ')}</small>
                <small>{w.status === 'draft' ? 'Draft. Learners cannot see it.' : Date.parse(w.opens_at!) > now ? `Opens ${when(w.opens_at!)}` : Date.parse(w.closes_at!) > now ? `Hand in by ${when(w.closes_at!)}` : `Closed ${when(w.closes_at!)}`}</small></div>
              {w.status === 'set' && <p><b>{w.handed_in} of {list.class_size}</b> handed in{w.to_mark > 0 && <><br/><b className="wait">{w.to_mark} to mark</b></>}{w.average !== null && <><br/>Average {w.average}%</>}</p>}
              <div className="cw-do">{w.status === 'draft' ? <><button className="button button-outline" aria-label={`Open the draft ${w.title}`} onClick={() => void edit(w.id)}>Open</button><button className="text-button" aria-label={`Delete the draft ${w.title}`} onClick={() => void remove(w)}>Delete</button></> : <button className="button button-outline" aria-label={`Results of ${w.title}`} onClick={() => setScreen({ at: 'results', id: w.id })}>Results</button>}</div></li>)}</ul>}</>}</>)}
    </>}
  </section>
}
