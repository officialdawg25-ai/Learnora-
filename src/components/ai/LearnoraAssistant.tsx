import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUp, BookOpen, BrainCircuit, LoaderCircle, Sparkles } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Source={marker:string;title:string;url:string|null;official?:boolean;institution?:string;year?:number|null;page?:number|null;section?:string|null;topics?:string[];verified_on?:string|null}
const place=(s:Source)=>[s.institution,s.year,s.page?`page ${s.page}`:s.section,s.topics?.length?`topic: ${s.topics.join(', ')}`:null].filter(Boolean).join(', ')
type Message={role:'user'|'assistant';content:string;sources?:Source[]}
type Mode='tutor'|'teacher'|'practice'|'study_plan'
const STYLES:[string,string][]=[['simple','Simpler'],['detailed','More detail'],['example','Real-life example'],['visual','Visually'],['step_by_step','Step by step'],['exam','Exam style']]
const LEARNER_TOOLS:{mode:Mode;label:string;hint:string}[]=[{mode:'tutor',label:'Ask the tutor',hint:'Ask a question, share where you got stuck, or work through a concept step by step.'},{mode:'practice',label:'Practice questions',hint:'Name a subject, grade and topic, e.g. "Grade 10 Physical Sciences: Newton\'s second law, 5 questions".'},{mode:'study_plan',label:'Study plan',hint:'List your subjects, test or exam dates, weak topics and how much time you have each day.'}]
type Usage={remaining:number|null;limit:number|null;period:string|null;plan:string}
export default function LearnoraAssistant({role='learner'}:{role?:'learner'|'educator'}){
 const [mode,setMode]=useState<Mode>(role==='educator'?'teacher':'tutor')
 const [usage,setUsage]=useState<Usage|null>(null)
 const [conversationId,setConversationId]=useState<string|null>(null)
 const [messages,setMessages]=useState<Message[]>([])
 const [draft,setDraft]=useState('')
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 useEffect(()=>{try{const p=sessionStorage.getItem('learnora.assistant.prefill');if(p){sessionStorage.removeItem('learnora.assistant.prefill');setDraft(p)}}catch{/* storage unavailable */}},[])
 async function send(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const message=draft.trim();if(!message||busy||!supabase)return
  setDraft('');setError('');setMessages(old=>[...old,{role:'user',content:message}]);setBusy(true)
  await ask(message,null)
 }
 async function ask(message:string,style:string|null){
  if(!supabase)return
  setBusy(true)
  const {data,error:invokeError}=await supabase.functions.invoke('learnora-ai',{body:{mode,capability:mode==='teacher'?'teacher':'tutor',message,style,conversation_id:conversationId}})
  setBusy(false)
  if(invokeError||data?.error){let body:any=data;try{body=body??await (invokeError as any)?.context?.json?.()}catch{/* no body */}setError(body?.error||invokeError?.message||'Learnora AI is unavailable.');return}
  setConversationId(data.conversation_id);if(data.usage)setUsage(data.usage)
  setMessages(old=>[...old,{role:'assistant',content:data.answer,sources:data.sources??[]}])
 }
 async function explainDifferently(style:string,label:string){if(busy)return;const msg=`Explain your last answer again: ${label.toLowerCase()}.`;setError('');setMessages(old=>[...old,{role:'user',content:msg}]);await ask(msg,style)}
 function changeMode(next:Mode){setMode(next);setConversationId(null);setMessages([]);setError('')}
 const tool=LEARNER_TOOLS.find(t=>t.mode===mode)
 async function fillFromProgress(){if(!supabase)return;const {data}=await supabase.rpc('my_study_focus');const f:any=data??{};const weak=(f.weak_topics??[]).map((x:any)=>x.competency),strong=f.strong_topics??[],courses=f.active_courses??[]
  // Topic and course names only: no names, ages or school details are sent to the AI provider.
  setDraft([courses.length?`Courses: ${courses.join(', ')}.`:'',weak.length?`Topics I need to work on: ${weak.join(', ')}.`:'',strong.length?`Topics I am confident in: ${strong.join(', ')}.`:'','Test or exam dates: ','Time I have each day: '].filter(Boolean).join('\n'))}
 return <section className="ai-workspace">
  <div className="ai-heading"><div><p className="eyebrow">LEARNORA INTELLIGENCE</p><h1>{mode==='teacher'?'Teach with intention.':mode==='practice'?'Practise with purpose.':mode==='study_plan'?'Plan your study.':'Understand more.'}</h1><p>{mode==='teacher'?'A teaching assistant for lesson planning, differentiation and resource preparation. Review everything before use.':'A guided learning companion that helps you work through difficult ideas.'}</p></div><div className="ai-symbol"><BrainCircuit size={27}/></div></div>
  {role==='learner'?<div className="ai-mode-switch">{LEARNER_TOOLS.map(t=><button key={t.mode} className={mode===t.mode?'selected':''} onClick={()=>changeMode(t.mode)}>{t.mode==='tutor'?<BookOpen size={15}/>:<Sparkles size={15}/>} {t.label}</button>)}</div>:<div className="ai-mode-switch"><span className="ai-mode-label selected"><Sparkles size={15}/> Teacher Intelligence</span></div>}
  <div className="ai-chat" aria-live="polite">
   {messages.length===0?<div className="ai-empty"><div><Sparkles size={22}/></div><h2>{mode==='teacher'?'What are you preparing to teach?':mode==='practice'?'What would you like to practise?':mode==='study_plan'?'What are you preparing for?':'What would you like to understand?'}</h2><p>{mode==='teacher'?'Describe a lesson, learning objective, topic or teaching challenge.':tool?.hint}</p></div>:<div className="ai-messages">{messages.map((m,i)=><article className={'ai-message '+m.role} key={i}><span>{m.role==='user'?'YOU':mode==='teacher'?'TEACHER INTELLIGENCE':'LEARNORA TUTOR'}</span><p>{m.content}</p>{m.sources && m.sources.length>0&&<div className="ai-sources"><strong>Reference material</strong>{m.sources.map(s=><div key={s.marker}>{s.marker} · {s.url?<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>:s.title}{s.official&&<small className="ai-official">Official document: {place(s)}. Checked by a Learnora reviewer{s.verified_on?` on ${s.verified_on}`:''}.</small>}</div>)}</div>}</article>)}</div>}
   {busy&&<div className="ai-thinking"><LoaderCircle size={16}/> Thinking through your question…</div>}
  </div>
  {mode!=='teacher'&&messages.some(m=>m.role==='assistant')&&!busy&&<div className="ai-explain" role="group" aria-label="Explain it differently"><span>Explain it differently:</span>{STYLES.map(([k,l])=><button key={k} onClick={()=>void explainDifferently(k,l)}>{l}</button>)}</div>}
  {error&&<p className="ai-error" role="alert">{error}</p>}
  {usage&&usage.limit!==null&&<p className="ai-usage">{usage.remaining} of {usage.limit} {usage.period==='month'?'this month':'today'} left on {usage.plan}</p>}
  {mode==='study_plan'&&<button className="text-button ai-prefill" onClick={()=>void fillFromProgress()} disabled={busy}>Fill in from my progress</button>}
  <form className="ai-composer" onSubmit={send}><textarea rows={3} maxLength={6000} value={draft} onChange={e=>setDraft(e.target.value)} placeholder={mode==='teacher'?'Ask Teacher Intelligence…':mode==='practice'?'Subject, grade and topic…':mode==='study_plan'?'Subjects, dates, weak topics, time available…':'Ask Learnora Tutor…'} disabled={busy}/><button type="submit" disabled={busy||!draft.trim()} aria-label="Send message">{busy?<LoaderCircle size={18}/>:<ArrowUp size={18}/>}</button></form>
  <p className="ai-disclaimer">AI-generated educational assistance can contain errors. Verify important information with educators and authoritative learning materials.</p>
 </section>
}
