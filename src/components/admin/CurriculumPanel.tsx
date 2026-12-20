import { useEffect, useState } from 'react'
import { BookMarked, FileUp } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Framework={id:string;code:string;name:string;status:'draft'|'published'|'archived';subject:string|null;education_level:string|null;version_label:string|null;source_title:string|null;source_url:string|null;source_retrieved_on:string|null;imported_by:string|null;reviewed_by:string|null;reviewed_at:string|null;review_notes:string|null;competencies:number;prerequisites:number;misconceptions:number;tagged_questions:number}

// A shape template only. Every value must be replaced with content taken from
// a cited curriculum document; Learnora does not ship curriculum statements.
const TEMPLATE=JSON.stringify({
 code:'framework-code-v1',name:'Framework name as published',subject:'Subject',education_level:'Grade or level',country_code:'ZA',version_label:'Version or year',
 source:{title:'Title of the official document this was taken from',url:'https://link-to-the-official-document',retrieved_on:'2027-01-01'},
 competencies:[
  {code:'T1',title:'First topic (wording from the document)',sort_order:1},
  {code:'T2',title:'Topic that builds on T1',prerequisites:['T1'],sort_order:2,misconceptions:[{title:'A common mix-up, written by a subject reviewer',diagnostic_hint:'What to check'}]}
 ]},null,1)

/** Curriculum import and review. The database enforces curriculum:import and
 *  curriculum:review, refuses uncited or cyclic frameworks, and records every
 *  decision in the audit log. Imports always arrive as drafts. */
export default function CurriculumPanel({onNotice}:{onNotice:(s:string)=>void}){
 const [items,setItems]=useState<Framework[]|null>(null)
 const [json,setJson]=useState(''),[busy,setBusy]=useState(''),[open,setOpen]=useState(false)
 async function load(){
  if(!supabase)return
  const {data,error}=await supabase.rpc('list_competency_frameworks_for_review')
  setItems(error?null:(data as Framework[])??[])
 }
 useEffect(()=>{void load()},[])
 async function importFramework(){
  if(!supabase)return
  let payload:unknown
  try{payload=JSON.parse(json)}catch{onNotice('That is not valid JSON. Check commas and quotes.');return}
  setBusy('import')
  const {data,error}=await supabase.rpc('import_competency_framework',{p_payload:payload})
  setBusy('')
  if(error){onNotice(error.message);return}
  onNotice(`Imported as a draft with ${data?.competencies??0} competencies. Review it before publishing.`)
  setJson('');setOpen(false);await load()
 }
 async function decide(f:Framework,decision:'publish'|'archive'|'return_to_draft'){
  if(!supabase)return
  const notes=decision==='return_to_draft'?window.prompt('What needs to change? (required)'):decision==='publish'?window.prompt('Review note (optional): what did you check against the source?'):null
  if(decision==='return_to_draft'&&!notes)return
  setBusy(f.id)
  const {error}=await supabase.rpc('review_competency_framework',{p_framework:f.id,p_decision:decision,p_notes:notes||null})
  setBusy('')
  onNotice(error?error.message:decision==='publish'?`${f.name} is published. Learners can use it once questions are tagged.`:decision==='archive'?`${f.name} is archived.`:`${f.name} is back in draft.`)
  await load()
 }
 return <section className="studio-panel admin-queue"><div className="panel-heading"><div><p className="eyebrow">CURRICULUM</p><h2>Competency frameworks</h2></div><BookMarked size={22}/></div>
  {items===null?<p className="form-hint">Your administrator permissions do not include curriculum:import or curriculum:review.</p>:<>
   {items.length===0?<p className="form-hint">No frameworks yet. Import one from a cited source document to begin.</p>:
    items.map(f=><article className="admin-row" key={f.id}><div>
     <strong>{f.name} <small>({f.code}{f.version_label?` · ${f.version_label}`:''})</small></strong>
     <small>{f.status==='draft'?'Draft':f.status==='published'?'Published':'Archived'} · {f.competencies} competencies · {f.prerequisites} prerequisite links · {f.misconceptions} misconceptions · {f.tagged_questions} tagged questions</small>
     <small>Source: {f.source_url?<a href={f.source_url} target="_blank" rel="noopener noreferrer">{f.source_title}</a>:f.source_title??'none'}{f.source_retrieved_on?` (retrieved ${f.source_retrieved_on})`:''}</small>
     <small>Imported by {f.imported_by??'unknown'}{f.reviewed_at?` · reviewed by ${f.reviewed_by??'unknown'} on ${new Date(f.reviewed_at).toLocaleDateString()}`:''}{f.review_notes?` · “${f.review_notes}”`:''}</small></div>
     <div className="admin-actions">
      {f.status!=='published'&&<button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void decide(f,'publish')}>Publish</button>}
      {f.status!=='draft'&&<button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void decide(f,'return_to_draft')}>Return to draft</button>}
      {f.status!=='archived'&&<button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void decide(f,'archive')}>Archive</button>}
     </div></article>)}
   {open?<div className="curriculum-import">
     <label htmlFor="curriculum-json" className="form-hint">Paste the framework as JSON. Every statement must come from the cited source document.</label>
     <textarea id="curriculum-json" rows={14} value={json} onChange={e=>setJson(e.target.value)} spellCheck={false} style={{width:'100%',fontFamily:'ui-monospace,Menlo,monospace',fontSize:13}}/>
     <div className="admin-actions"><button className="button button-outline admin-action" disabled={busy==='import'||!json.trim()} onClick={()=>void importFramework()}>Import as draft</button>
      <button className="button button-outline admin-action" onClick={()=>setJson(TEMPLATE)}>Show the format</button>
      <button className="button button-outline admin-action" onClick={()=>{setOpen(false);setJson('')}}>Cancel</button></div></div>
   :<button className="button button-outline admin-action" onClick={()=>setOpen(true)}><FileUp size={15}/> Import a framework</button>}
   <p className="form-hint">Publishing needs a cited source and a recorded review. Re-importing replaces a draft; a published framework is never overwritten, so import a new version under a new code.</p>
  </>}
 </section>
}
