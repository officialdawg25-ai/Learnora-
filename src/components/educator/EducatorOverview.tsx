import { useEffect, useState } from 'react'
import ClassInsights from './ClassInsights'
import ExamMarkingQueue from './ExamMarkingQueue'
import InterventionGroups from './InterventionGroups'
import { BookOpen, CalendarDays, ClipboardCheck, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type ClassRow = { id:string; name:string; grade_or_level:string|null; academic_year:number|null }
type SessionRow = { id:string; class_id:string; title:string; scheduled_start:string; scheduled_end:string; status:string }
type RosterRow = { learner_user_id:string; display_name:string; joined_at:string }
type ProgressRow = { competency_code:string; competency_title:string; competency_description:string|null; competency_level:string|null; mastery_state:string; evidence_count:number; confidence:number|null; rationale:string|null; evaluated_at:string }
type CourseRow = { id:string; title:string; publication_status:string }
type CourseRosterRow = { learner_user_id:string; display_name:string; enrolment_status:string; enrolled_at:string; completed_at:string|null }

export default function EducatorOverview({userId,academyId,onNotice}:{userId:string;academyId:string;onNotice:(s:string)=>void}) {
  const [classes,setClasses]=useState<ClassRow[]>([])
  const [counts,setCounts]=useState<Record<string,number>>({})
  const [sessions,setSessions]=useState<SessionRow[]>([])
  const [pendingMarking,setPendingMarking]=useState(0)
  const [selectedClassId,setSelectedClassId]=useState('')
  const [roster,setRoster]=useState<RosterRow[]>([])
  const [rosterLoading,setRosterLoading]=useState(false)
  const [selectedLearnerId,setSelectedLearnerId]=useState('')
  const [progress,setProgress]=useState<ProgressRow[]>([])
  const [progressLoading,setProgressLoading]=useState(false)
  const [courses,setCourses]=useState<CourseRow[]>([])
  const [selectedCourseId,setSelectedCourseId]=useState('')
  const [courseRoster,setCourseRoster]=useState<CourseRosterRow[]>([])
  const [courseRosterLoading,setCourseRosterLoading]=useState(false)
  const [loading,setLoading]=useState(true)

  async function load() {
    if(!supabase||!userId){setLoading(false);return}
    setLoading(true)
    const [classResult,sessionResult,attemptResult]=await Promise.all([
      supabase.from('institution_classes').select('id,name,grade_or_level,academic_year').order('created_at',{ascending:false}).limit(50),
      supabase.from('live_class_sessions').select('id,class_id,title,scheduled_start,scheduled_end,status').eq('educator_user_id',userId).in('status',['scheduled','live']).order('scheduled_start',{ascending:true}).limit(12),
      supabase.from('assessment_attempts').select('id',{count:'exact',head:true}).eq('status','submitted'),
    ])
    setLoading(false)
    if(classResult.error)onNotice('Your classes could not be loaded: '+classResult.error.message)
    else {
      const rows=(classResult.data??[]) as ClassRow[]
      setClasses(rows)
      if(rows.length){
        const membership=await supabase.from('class_memberships').select('class_id,user_id,role,status').in('class_id',rows.map(x=>x.id)).eq('role','learner').eq('status','active')
        if(membership.error)onNotice('Class learner counts are unavailable: '+membership.error.message)
        else {
          const grouped:Record<string,number>={}
          ;(membership.data??[]).forEach((x:any)=>{grouped[x.class_id]=(grouped[x.class_id]??0)+1})
          setCounts(grouped)
        }
      } else setCounts({})
    }
    if(sessionResult.error)onNotice('Upcoming teaching sessions: '+sessionResult.error.message)
    else setSessions((sessionResult.data??[]) as SessionRow[])
    if(attemptResult.error)onNotice('Assessment marking queue: '+attemptResult.error.message)
    else setPendingMarking(attemptResult.count??0)
    if(academyId){
      const courseResult=await supabase.from('courses').select('id,title,publication_status').eq('academy_id',academyId).order('created_at',{ascending:false}).limit(50)
      if(courseResult.error)onNotice('Academy programmes: '+courseResult.error.message)
      else{
        const rows=(courseResult.data??[]) as CourseRow[]
        setCourses(rows)
        setSelectedCourseId(current=>rows.some(x=>x.id===current)?current:(rows[0]?.id??''))
      }
    }else{
      setCourses([])
      setSelectedCourseId('')
      setCourseRoster([])
    }
  }

  useEffect(()=>{void load()},[userId,academyId])

  async function loadRoster(classId:string) {
    if(!supabase||!classId)return
    setSelectedClassId(classId)
    setSelectedLearnerId('')
    setProgress([])
    setProgressLoading(false)
    setRoster([])
    setRosterLoading(true)
    const {data,error}=await supabase.rpc('get_educator_class_roster',{p_class_id:classId})
    setRosterLoading(false)
    if(error){onNotice('Learner roster is unavailable: '+error.message);return}
    setRoster((data??[]) as RosterRow[])
  }

  async function loadProgress(learnerId:string) {
    if(!supabase||!selectedClassId)return
    setSelectedLearnerId(learnerId)
    setProgress([])
    setProgressLoading(true)
    const {data,error}=await supabase.rpc('get_educator_learner_progress',{p_class_id:selectedClassId,p_learner_user_id:learnerId})
    setProgressLoading(false)
    if(error){onNotice('Learner progress is unavailable: '+error.message);return}
    setProgress((data??[]) as ProgressRow[])
  }

  async function loadCourseRoster(courseId:string) {
    if(!supabase||!courseId)return
    setCourseRosterLoading(true)
    setCourseRoster([])
    const {data,error}=await supabase.rpc('get_educator_course_roster',{p_course_id:courseId})
    setCourseRosterLoading(false)
    if(error){onNotice('Programme learner roster is unavailable: '+error.message);return}
    setCourseRoster((data??[]) as CourseRosterRow[])
  }

  const className=(id:string)=>classes.find(x=>x.id===id)?.name??'Class'
  const learnerTotal=Object.values(counts).reduce((sum,n)=>sum+n,0)

  return <section className="educator-overview">
    <div className="educator-overview-heading">
      <div><p className="eyebrow">YOUR TEACHING DAY</p><h2>Teaching, <em>in focus.</em></h2><p>Live information from the classes, sessions and assessments you are authorised to manage.</p></div>
      <span>{loading?'Updating…':'Current workspace'}</span>
    </div>
    <div className="educator-overview-metrics">
      <div><Users size={17}/><strong>{classes.length}</strong><span>Accessible classes</span></div>
      <div><Users size={17}/><strong>{learnerTotal}</strong><span>Active class enrolments</span></div>
      <div><CalendarDays size={17}/><strong>{sessions.length}</strong><span>Scheduled / live sessions</span></div>
      <div><ClipboardCheck size={17}/><strong>{pendingMarking}</strong><span>Submissions awaiting marking</span></div>
    </div>
    <div className="educator-overview-columns">
      <section className="studio-panel">
        <div className="panel-heading"><div><p className="eyebrow">MY CLASSES</p><h3>Teaching relationships</h3></div><Users size={20}/></div>
        {loading?<p className="form-hint">Loading authorised classes…</p>:classes.length===0?<p className="form-hint">No institution classes are currently connected to your educator account. An institution administrator can invite you to an existing class.</p>:classes.map(item=><article className="educator-overview-row" key={item.id}><div><strong>{item.name}</strong><small>{item.grade_or_level??'Level not specified'}{item.academic_year?' · '+item.academic_year:''}</small></div><span>{counts[item.id]??0} learners</span><button className="text-button" type="button" onClick={()=>{if(selectedClassId===item.id){setSelectedClassId('');setRoster([]);setSelectedLearnerId('');setProgress([]);setProgressLoading(false)}else void loadRoster(item.id)}}>{selectedClassId===item.id?'Hide learners':'View learners'}</button></article>)}
        {selectedClassId&&<div className="educator-class-roster"><p className="eyebrow">LEARNER ROSTER · {className(selectedClassId)}</p>{rosterLoading?<p className="form-hint">Loading authorised learner records…</p>:roster.length===0?<p className="form-hint">No active learner enrolments are available for this class.</p>:roster.map(item=><article key={item.learner_user_id}><div><strong>{item.display_name}</strong><small>Joined {new Date(item.joined_at).toLocaleDateString()}</small></div><button className="text-button" type="button" onClick={()=>{if(selectedLearnerId===item.learner_user_id){setSelectedLearnerId('');setProgress([])}else void loadProgress(item.learner_user_id)}}>{selectedLearnerId===item.learner_user_id?'Hide progress':'View progress'}</button></article>)}
          {selectedLearnerId&&<div className="educator-learner-progress"><p className="eyebrow">LEARNING PROGRESS</p>{progressLoading?<p className="form-hint">Loading authorised progress signals…</p>:progress.length===0?<p className="form-hint">No competency evidence has been recorded for this learner yet.</p>:progress.map(item=><article key={item.competency_code}><div><strong>{item.competency_title}</strong><small>{item.competency_code}{item.competency_level?' · '+item.competency_level:''}</small>{item.rationale&&<small>{item.rationale}</small>}</div><span>{item.mastery_state.replaceAll('_',' ')} · {item.evidence_count} evidence</span></article>)}<p className="form-hint">Competency mastery is a learning signal, not a final grade or a diagnosis.</p></div>}
        </div>}
      </section>
      <section className="studio-panel">
        <div className="panel-heading"><div><p className="eyebrow">UPCOMING TEACHING</p><h3>Scheduled sessions</h3></div><CalendarDays size={20}/></div>
        {loading?<p className="form-hint">Loading sessions…</p>:sessions.length===0?<p className="form-hint">No scheduled or live sessions are currently connected to your account.</p>:sessions.map(item=><article className="educator-overview-row" key={item.id}><div><strong>{item.title}</strong><small>{className(item.class_id)} · {new Date(item.scheduled_start).toLocaleString()}</small></div><span>{item.status}</span></article>)}
      </section>
    </div>
    {!loading&&classes.length>0&&<ClassInsights classes={classes} onNotice={onNotice}/>}{!loading&&classes.length>0&&<InterventionGroups classes={classes} onNotice={onNotice}/>}{!loading&&<ExamMarkingQueue onNotice={onNotice}/>}
    {academyId&&<section className="studio-panel educator-course-roster-panel">
      <div className="panel-heading"><div><p className="eyebrow">ACADEMY LEARNERS</p><h3>Enrolments across your programmes</h3></div><BookOpen size={20}/></div>
      {courses.length===0?<p className="form-hint">Create a programme in your academy to begin receiving learner enrolments.</p>:<>
        <div className="educator-course-roster-controls"><label>Programme<select value={selectedCourseId} onChange={e=>{setSelectedCourseId(e.target.value);setCourseRoster([])}}>{courses.map(course=><option key={course.id} value={course.id}>{course.title} · {course.publication_status}</option>)}</select></label><button className="button button-outline" type="button" disabled={!selectedCourseId||courseRosterLoading} onClick={()=>void loadCourseRoster(selectedCourseId)}>{courseRosterLoading?'Loading…':'View enrolled learners'}</button></div>
        {courseRosterLoading?<p className="form-hint">Loading enrolled learners…</p>:courseRoster.length===0?<p className="form-hint">Choose a programme and load its current enrolments. Learner records remain restricted to the academy team.</p>:courseRoster.map(item=><article className="educator-overview-row" key={item.learner_user_id}><div><strong>{item.display_name}</strong><small>Enrolled {new Date(item.enrolled_at).toLocaleDateString()}{item.completed_at?' · Completed '+new Date(item.completed_at).toLocaleDateString():''}</small></div><span>{item.enrolment_status}</span></article>)}
      </>}
    </section>}
  </section>
}
