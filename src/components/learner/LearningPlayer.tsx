import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, ChevronRight, ClipboardList, HardDriveDownload, PlayCircle, WifiOff } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import AttemptFeedback from './adaptive/AttemptFeedback'
import { isNetworkFailure, queueEvent, readCoursePack, readDraft, removeDraft, saveCoursePack, saveDraft, submissionQueued, uuid } from '../../lib/offline'
type Module={id:string;title:string;description:string|null;position:number}
type Lesson={id:string;module_id:string;title:string;lesson_type:string;content:any;position:number;estimated_minutes:number|null}
type Progress={lesson_id:string;status:string;progress_percent:number}
type Assessment={id:string;title:string;instructions:string|null;assessment_type:string;settings:Record<string,unknown>}
type Attempt={id:string;attempt_number:number;status:string;score:number|null;submitted_at:string}
type Question={id:string;question_type:string;prompt:string;options:{id:string;text:string}[];points:number;position:number}
type Result={attempt_id:string;attempt_number:number;status:string;score:number|null;feedback:any}
export default function LearningPlayer({courseId,userId,onBack,onNotice}:{courseId:string;userId:string;onBack:()=>void;onNotice:(s:string)=>void}){
 const [course,setCourse]=useState<{title:string;summary:string|null}|null>(null)
 const [modules,setModules]=useState<Module[]>([])
 const [lessons,setLessons]=useState<Lesson[]>([])
 const [progress,setProgress]=useState<Progress[]>([])
 const [selectedLesson,setSelectedLesson]=useState('')
 const [assessments,setAssessments]=useState<Assessment[]>([])
 const [selectedAssessment,setSelectedAssessment]=useState('')
 const [questions,setQuestions]=useState<Question[]>([])
 const [attempts,setAttempts]=useState<Attempt[]>([])
 const [loadingAssessment,setLoadingAssessment]=useState(false)
 const [answers,setAnswers]=useState<Record<string,string>>({})
 const [result,setResult]=useState<Result|null>(null)
 // Answers are kept on the device until the server confirms them. queued: finished and waiting for a connection.
 const [queued,setQueued]=useState(false),[refusal,setRefusal]=useState('')
 const submissionId=useRef(uuid()),storageWarned=useRef(false),loadedCourse=useRef('')
 const [busy,setBusy]=useState(false)
 const [offlinePack,setOfflinePack]=useState<string|null>(null),[fromPack,setFromPack]=useState(false),[online,setOnline]=useState(navigator.onLine)
 useEffect(()=>{const on=()=>setOnline(true),off=()=>setOnline(false);window.addEventListener('online',on);window.addEventListener('offline',off);return()=>{window.removeEventListener('online',on);window.removeEventListener('offline',off)}},[])
 const completed=new Set(progress.filter(x=>x.status==='completed').map(x=>x.lesson_id))
 const activeLesson=lessons.find(x=>x.id===selectedLesson)
 const progressPercent=lessons.length?Math.round((completed.size/lessons.length)*100):0
 async function load(){
  if(!supabase||!userId)return
  const pack=await readCoursePack(userId,courseId).catch(()=>undefined)
  setOfflinePack(pack?.saved_at??null)
  if(!navigator.onLine){
   if(loadedCourse.current===courseId){setFromPack(!!pack);return}   // already on screen: a dropped connection must not close it
   if(!pack){onNotice('You are offline and this course is not saved on this device.');return}
   setFromPack(true);setCourse(pack.course as any);setModules(pack.modules as Module[]);const ls=pack.lessons as Lesson[];setLessons(ls);setSelectedLesson(current=>ls.some(x=>x.id===current)?current:(ls[0]?.id??''));setProgress(pack.progress as Progress[]);setAssessments([]);return
  }
  setFromPack(false)
  const [courseRes,moduleRes,assessmentRes]=await Promise.all([
   supabase.from('courses').select('title,summary').eq('id',courseId).maybeSingle(),
   supabase.from('course_modules').select('id,title,description,position').eq('course_id',courseId).order('position'),
   supabase.from('assessments').select('id,title,instructions,assessment_type,settings').eq('course_id',courseId).eq('publication_status','published').order('created_at')
  ])
  if(courseRes.error||moduleRes.error||assessmentRes.error){onNotice('Learning content could not be loaded: '+[courseRes.error,moduleRes.error,assessmentRes.error].filter(Boolean).map(x=>x?.message).join('; '));return}
  setCourse(courseRes.data)
  const moduleRows=(moduleRes.data??[]) as Module[];setModules(moduleRows)
  setAssessments((assessmentRes.data??[]) as Assessment[])
  setSelectedAssessment(current=>(assessmentRes.data??[]).some(x=>x.id===current)?current:'')
  loadedCourse.current=courseId
  let lessonRows:Lesson[]=[]
  if(moduleRows.length){
   const {data,error}=await supabase.from('lessons').select('id,module_id,title,lesson_type,content,position,estimated_minutes').in('module_id',moduleRows.map(x=>x.id)).order('position')
   if(error){onNotice('Lessons could not be loaded: '+error.message);return}
   lessonRows=(data??[]) as Lesson[]
  }
  setLessons(lessonRows)
  setSelectedLesson(current=>lessonRows.some(x=>x.id===current)?current:(lessonRows[0]?.id??''))
  if(lessonRows.length){
   const {data,error}=await supabase.from('learning_progress').select('lesson_id,status,progress_percent').eq('learner_id',userId).in('lesson_id',lessonRows.map(x=>x.id))
   if(error){onNotice('Learning progress could not be loaded: '+error.message);return}
   setProgress((data??[]) as Progress[])
  }else setProgress([])
 }
 useEffect(()=>{void load()},[courseId,userId,online])
 async function loadAttempts(assessment:string){
  const {data,error}=await supabase!.from('assessment_attempts').select('id,attempt_number,status,score,submitted_at').eq('assessment_id',assessment).eq('learner_id',userId).order('attempt_number',{ascending:false})
  return {attempts:(data??[]) as Attempt[],error}
 }
 async function restoreDraft(assessment:string,active:()=>boolean){
  const [d,waiting]=await Promise.all([readDraft(userId,assessment),submissionQueued(userId,assessment)]);if(!active())return
  submissionId.current=d?.submission_id??uuid();setAnswers(d?.answers??{});setQueued(waiting);setRefusal(d?.error??'')
 }
 useEffect(()=>{
  setQuestions([]);setAttempts([]);setAnswers({});setResult(null);setQueued(false);setRefusal('')
  if(!supabase||!selectedAssessment)return
  let active=true;setLoadingAssessment(true)
  void Promise.all([
   supabase.from('assessment_questions').select('id,question_type,prompt,options,points,position').eq('assessment_id',selectedAssessment).order('position'),
   loadAttempts(selectedAssessment),
   restoreDraft(selectedAssessment,()=>active)
  ]).then(([q,a])=>{if(!active)return;setLoadingAssessment(false);if(q.error)onNotice('Assessment questions could not be loaded: '+q.error.message);else setQuestions((q.data??[]) as Question[]);if(a.error)onNotice('Assessment attempts could not be loaded: '+a.error.message);else setAttempts(a.attempts)})
  return()=>{active=false}
 },[selectedAssessment,userId])
 // A queued submission was answered by the server: show the new attempt, or why it was refused.
 useEffect(()=>{
  if(!queued||!selectedAssessment)return
  let active=true
  const check=async()=>{
   if(await submissionQueued(userId,selectedAssessment)||!active)return
   const d=await readDraft(userId,selectedAssessment)
   const {attempts:rows}=await loadAttempts(selectedAssessment);if(!active)return
   setAttempts(rows);await restoreDraft(selectedAssessment,()=>active)
   if(active&&!d)onNotice('Your finished assessment was sent and received.')
  }
  const run=()=>void check()
  window.addEventListener('learnora:queue-changed',run);run()
  return()=>{active=false;window.removeEventListener('learnora:queue-changed',run)}
 },[queued,selectedAssessment,userId])
 function answerQuestion(id:string,value:string){
  const next={...answers,[id]:value};setAnswers(next)
  saveDraft({user:userId,assessment_id:selectedAssessment,submission_id:submissionId.current,answers:next}).catch(()=>{
   if(storageWarned.current)return
   storageWarned.current=true;onNotice('This device could not keep a copy of your answers. Stay on this page until you have submitted.')
  })
 }
 async function saveForOffline(){
  if(!course)return
  try{const p=await saveCoursePack(userId,{course_id:courseId,course,modules,lessons,progress});setOfflinePack(p.saved_at);onNotice(`Saved for offline reading (${Math.max(1,Math.round(p.bytes/1024))} KB). Assessments need a connection to open. Once open, your answers are kept if it drops.`)}
  catch(e){onNotice('This course could not be saved on this device: '+(e as Error).message)}
 }
 async function markComplete(){
  if(!supabase||!activeLesson)return
  setBusy(true)
  // Lesson completion (100%) is safe to apply twice, so a request that fails on the way can be queued.
  const queueLocally=async()=>{
   try{await queueEvent(userId,'lesson_progress',{lesson_id:activeLesson.id,progress_percent:100})}
   catch(e){setBusy(false);onNotice('Not saved: this device could not store your progress ('+(e as Error).message+'). Keep this lesson open and try again when you are connected.');return}
   setBusy(false)
   setProgress(rows=>[...rows.filter(x=>x.lesson_id!==activeLesson.id),{lesson_id:activeLesson.id,status:'completed',progress_percent:100}])
   onNotice('Saved on this device. Your progress will sync when you reconnect.')
  }
  if(!navigator.onLine){await queueLocally();return}
  const {error,status}=await supabase.rpc('record_lesson_progress',{p_lesson_id:activeLesson.id,p_progress_percent:100})
  if(error&&isNetworkFailure(error,status)){await queueLocally();return}
  setBusy(false)
  if(error){onNotice('Lesson progress was not saved: '+error.message);return}
  setProgress(rows=>[...rows.filter(x=>x.lesson_id!==activeLesson.id),{lesson_id:activeLesson.id,status:'completed',progress_percent:100}])
  onNotice('Lesson marked complete. Completion is not the same as demonstrated mastery.')
 }
 async function submitAssessment(){
  if(!supabase||!selectedAssessment)return
  if(!questions.length||!questions.every(q=>String(answers[q.id]??'').trim())){onNotice('Answer every question before submitting.');return}
  if(questions.some(q=>q.question_type==='numeric'&&!Number.isFinite(Number(answers[q.id])))){onNotice('Enter a valid number for numeric questions.');return}
  const payload=Object.fromEntries(questions.map(q=>[q.id,q.question_type==='numeric'?Number(answers[q.id]):answers[q.id]]))
  if(new Blob([JSON.stringify(payload)]).size>45_000){onNotice('Your answers are too long to submit. Shorten the longest one and try again.');return}
  setBusy(true)
  // The same submission id goes with every try, so work that did reach the server is not marked or counted twice.
  const queue=async()=>{
   try{
    await queueEvent(userId,'assessment_submission',{assessment_id:selectedAssessment,submission_id:submissionId.current,answers:payload})
    setQueued(true);setRefusal('')
   }catch(e){onNotice('Not sent, and this device could not store your answers ('+(e as Error).message+'). Keep this page open and submit again when you are connected.')}
   setBusy(false)
  }
  if(!navigator.onLine)return queue()
  const {data,error,status}=await supabase.rpc('submit_assessment_attempt',{p_assessment_id:selectedAssessment,p_answers:payload,p_submission_id:submissionId.current})
  if(error&&isNetworkFailure(error,status))return queue()
  setBusy(false)
  if(error){onNotice('Assessment could not be submitted: '+error.message+' Your answers are still here.');return}
  setResult(data as Result);setRefusal('')
  await removeDraft(userId,selectedAssessment).catch(()=>undefined)
  const history=await loadAttempts(selectedAssessment)
  if(history.error)onNotice('Submission was received, but attempt history could not be refreshed: '+history.error.message)
  else setAttempts(history.attempts)
 }
 function retryAssessment(){submissionId.current=uuid();setResult(null);setAnswers({})}
 const questionSupported=questions.length>0&&questions.every(q=>['multiple_choice','numeric','short_answer','long_answer'].includes(q.question_type))
 const configuredAttemptLimit=Number(assessments.find(x=>x.id===selectedAssessment)?.settings?.attempt_limit??3)
 const attemptLimit=Number.isInteger(configuredAttemptLimit)&&configuredAttemptLimit>0?Math.min(configuredAttemptLimit,100):3
 const canRetry=attempts.length<attemptLimit
 const lessonContent=useMemo(()=>{const c=activeLesson?.content;if(!c)return '';if(typeof c==='string')return c;if(typeof c.body==='string')return c.body;return JSON.stringify(c,null,2)},[activeLesson])
 return <section className="learning-player">
  <div className="player-top"><button className="text-button" onClick={onBack}><ArrowLeft size={15}/> Back to My Learning</button><span>{progressPercent}% COURSE COMPLETION</span><button className="text-button" onClick={()=>void saveForOffline()} disabled={!online||!course}><HardDriveDownload size={15}/> {offlinePack?'Update offline copy':'Save for offline'}</button></div>
  {fromPack&&<div className="sp-banner" role="status"><WifiOff size={16}/> You are offline. Showing the copy saved on {new Date(offlinePack??'').toLocaleDateString()}. Lessons you complete will sync when you reconnect.</div>}
  <div className="player-progress"><span style={{width:progressPercent+'%'}}/></div>
  <div className="player-heading"><p className="eyebrow">YOUR LEARNING SPACE</p><h1>{course?.title??'Learning programme'}</h1><p>{course?.summary}</p></div>
  <div className="player-layout">
   <aside className="player-sidebar"><div className="builder-subheading"><strong>Course content</strong><span>{completed.size}/{lessons.length}</span></div>
    {modules.map((m,i)=><div className="player-module" key={m.id}><strong>{String(i+1).padStart(2,'0')} · {m.title}</strong>{lessons.filter(l=>l.module_id===m.id).map(l=><button key={l.id} className={selectedLesson===l.id?'player-lesson selected':'player-lesson'} onClick={()=>{setSelectedLesson(l.id);setSelectedAssessment('')}}><span>{completed.has(l.id)?<CheckCircle2 size={14}/>:<PlayCircle size={14}/>}</span>{l.title}</button>)}</div>)}
    {assessments.length>0&&<div className="player-module"><strong>Assessments</strong>{assessments.map(a=><button key={a.id} className={selectedAssessment===a.id?'player-lesson selected':'player-lesson'} onClick={()=>{setSelectedAssessment(a.id);setSelectedLesson('')}}><ClipboardList size={14}/>{a.title}</button>)}</div>}
   </aside>
   <main className="player-main">
    {activeLesson&&<article className="lesson-content"><div className="eyebrow">{activeLesson.lesson_type.replace('_',' ')} {activeLesson.estimated_minutes?' · '+activeLesson.estimated_minutes+' MIN':''}</div><h2>{activeLesson.title}</h2><div className="lesson-body">{lessonContent}</div><div className="lesson-actions">{completed.has(activeLesson.id)?<span className="enrolled"><CheckCircle2 size={15}/>Completed</span>:<button className="button button-dark" disabled={busy} onClick={()=>void markComplete()}>Mark lesson complete <CheckCircle2 size={15}/></button>}</div><p className="form-hint">Marking a lesson complete records learner progress only. Mastery is measured separately through assessment and evidence.</p></article>}
    {selectedAssessment&&<article className="lesson-content"><div className="eyebrow">ASSESSMENT</div><h2>{assessments.find(x=>x.id===selectedAssessment)?.title}</h2><p>{assessments.find(x=>x.id===selectedAssessment)?.instructions}</p>
     {attempts.length>0&&<div className="assessment-attempt-history"><strong>Previous attempts</strong>{attempts.map(a=><div key={a.id}><span>Attempt {a.attempt_number}</span><span>{a.status==='graded'&&a.score!==null?a.score+'%':a.status.replace('_',' ')}</span></div>)}</div>}
     {loadingAssessment?<p className="form-hint">Loading assessment…</p>:result?<div className="assessment-result"><strong>{result.status==='graded'?'Assessment marked':'Submission received'}</strong>{result.score!==null&&<span>{result.score}%</span>}<p>{result.status==='graded'?'Objective answers were marked deterministically.':'This assessment requires educator review before a final result is available.'}</p><small>Attempt {result.attempt_number} of {attemptLimit}</small>{supabase&&<AttemptFeedback supabase={supabase} attemptId={result.attempt_id} onNotice={onNotice}/>}{canRetry&&<button className="button button-outline" onClick={retryAssessment}>Start another attempt</button>}</div>:queued?<div className="assessment-result" role="status"><strong>Finished. Waiting to send.</strong><p>Your answers are saved on this device and will be sent when you reconnect. You do not need to submit again.</p></div>:questions.length===0?<p className="form-hint">This assessment has no published questions yet.</p>:!questionSupported?<p className="form-hint">This assessment contains question types that require educator review and are not supported by this learner player yet.</p>:<>{refusal&&<p className="form-hint" role="alert">Your finished assessment was not accepted: {refusal} Your answers are still here.</p>}{questions.map((q,i)=><div className="learner-question" key={q.id}><strong>{i+1}. {q.prompt}</strong><small>{q.points} point(s)</small>{q.question_type==='multiple_choice'?q.options.map(o=><label key={o.id}><input type="radio" name={q.id} checked={answers[q.id]===o.id} onChange={()=>answerQuestion(q.id,o.id)}/>{o.id}. {o.text}</label>):<textarea rows={q.question_type==='long_answer'?5:2} value={answers[q.id]??''} onChange={e=>answerQuestion(q.id,e.target.value)} placeholder={q.question_type==='numeric'?'Enter a number':'Write your response…'}/>}</div>)}<button className="button button-dark" disabled={busy||!questions.every(q=>String(answers[q.id]??'').trim())||attempts.length>=attemptLimit} onClick={()=>void submitAssessment()}>Submit assessment <ChevronRight size={15}/></button>{attempts.length>=attemptLimit&&<p className="form-hint">You have used all {attemptLimit} allowed attempts.</p>}</>}</article>}
    {!activeLesson&&!selectedAssessment&&<div className="empty-state"><h3>Your learning path starts here.</h3><p>Choose a lesson from the course outline.</p></div>}
   </main>
  </div>
 </section>
}
