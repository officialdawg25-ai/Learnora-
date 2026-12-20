import { lazy, Suspense, useEffect, useState } from 'react'
import { Shapes } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { ReviewState } from '../../visual/widgets/Provenance'

// Widgets load only when a reviewer opens a preview. Until a specialist
// approves a widget, this panel is the only place it can be seen: learners
// get a widget only through "Show me", and the database hides unapproved ones.
const VisualWidget=lazy(()=>import('../../visual/VisualWidget'))
type Review={decision:string;reviewer:string|null;cited_source:string;notes:string|null;created_at:string}
type Template={id:string;subject:string|null;grade_min:number|null;grade_max:number|null;title:string|null;template_key:string;semver:string;review_status:ReviewState;assumptions:string[];bundle_kb:number;competencies:number;checklist_items:string[];created_by:string|null;reviews:Review[]}

const ITEM_TEXT:Record<string,string>={
 accuracy:'The mathematics is correct in every state I tried',
 terminology:'Terms and notation match what learners use in class',
 labels_units:'Labels, values and units are correct and readable',
 grade_fit:'Suitable for the intended grade',
 curriculum_ref:'Matches the curriculum section I cite below',
 not_misleading:'Nothing in the picture could teach a wrong idea',
 accessibility:'Works with keyboard only, and the text description is accurate',
 fallback:'"Text only" mode teaches the same idea without the picture',
}
const SUBJECTS:Array<[string,string]>=[['mathematics','Mathematics'],['physical_sciences','Physical Sciences'],['life_sciences','Life Sciences'],['geography','Geography']]
const DECISION_TEXT:Record<string,string>={approve:'Approved',request_changes:'Changes requested',withdraw:'Withdrawn'}

function Preview({t}:{t:Template}){
 return <Suspense fallback={<p className="form-hint" role="status">Loading the widget…</p>}><VisualWidget templateKey={t.template_key} status={t.review_status}/></Suspense>
}

/** Specialist review of visual widgets. The database enforces visual:review,
 *  keeps authors from approving their own widgets, requires every checklist
 *  item to pass and a cited source, and audits each decision. */
export default function VisualReviewPanel({onNotice}:{onNotice:(s:string)=>void}){
 const [items,setItems]=useState<Template[]|null>(null)
 const [subject,setSubject]=useState(''),[grade,setGrade]=useState(0)
 const [open,setOpen]=useState(''),[busy,setBusy]=useState(false)
 const [checks,setChecks]=useState<Record<string,boolean>>({}),[source,setSource]=useState(''),[notes,setNotes]=useState('')
 async function load(){
  if(!supabase)return
  const {data,error}=await supabase.rpc('list_visual_templates_for_review')
  setItems(error?null:(data as Template[])??[])
 }
 useEffect(()=>{void load()},[])
 function toggle(t:Template){
  setOpen(open===t.id?'':t.id)
  setChecks(Object.fromEntries(t.checklist_items.map(i=>[i,false])));setSource('');setNotes('')
 }
 async function decide(t:Template,decision:'approve'|'request_changes'|'withdraw'){
  if(!supabase)return
  setBusy(true)
  const {error}=await supabase.rpc('review_visual_template',{p_template:t.id,p_decision:decision,p_checklist:checks,p_cited_source:source,p_notes:notes||null})
  setBusy(false)
  if(error){onNotice(error.message);return}
  onNotice(decision==='approve'?`${t.template_key} ${t.semver} is approved. It appears to learners once it is mapped to a published competency.`:`Your review of ${t.template_key} is recorded.`)
  setOpen('');await load()
 }
 const allPass=items!==null&&Object.values(checks).length>0&&Object.values(checks).every(Boolean)
 return <section className="studio-panel admin-queue"><div className="panel-heading"><div><p className="eyebrow">VISUALS</p><h2>Visual widget review</h2></div><Shapes size={22}/></div>
  {items===null?<p className="form-hint">Your administrator permissions do not include visual:review or visual:author.</p>:
   items.length===0?<p className="form-hint">No widgets are registered.</p>:<>
   <div className="vw-controls" style={{marginBottom:12}}>
    <label>Subject<select value={subject} onChange={e=>setSubject(e.target.value)}><option value="">All subjects</option>{SUBJECTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>Grade<select value={grade} onChange={e=>setGrade(Number(e.target.value))}><option value={0}>All grades</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>Grade {i+1}</option>)}</select></label>
   </div>
   {items.filter(t=>(!subject||t.subject===subject)&&(!grade||(t.grade_min??0)<=grade&&grade<=(t.grade_max??12))).map(t=><article className="admin-row" key={t.id} style={{flexWrap:'wrap'}}><div>
     <strong>{t.title??t.template_key} <small>{t.template_key} v{t.semver}</small></strong>
     {t.subject&&<small>{SUBJECTS.find(x=>x[0]===t.subject)?.[1]} · intended Grade {t.grade_min===t.grade_max?t.grade_min:`${t.grade_min}–${t.grade_max}`} (unverified)</small>}
     <small>{({draft:'Draft, awaiting review',in_review:'In review',approved:'Approved',withdrawn:'Withdrawn'} as Record<ReviewState,string>)[t.review_status]} · mapped to {t.competencies} competencies · budget {t.bundle_kb} kB</small>
     {t.assumptions.map(a=><small key={a}>Assumption: {a}</small>)}
     {t.reviews.slice(0,3).map(r=><small key={r.created_at}>{DECISION_TEXT[r.decision]??r.decision} by {r.reviewer??'unknown'} on {new Date(r.created_at).toLocaleDateString()} · source: {r.cited_source}{r.notes?` · “${r.notes}”`:''}</small>)}
    </div>
    <div className="admin-actions"><button className="button button-outline admin-action" aria-expanded={open===t.id} onClick={()=>toggle(t)}>{open===t.id?'Close':'Open preview and review'}</button></div>
    {open===t.id&&<div style={{flexBasis:'100%',display:'grid',gap:16,paddingTop:12}}>
     <Suspense fallback={<p className="form-hint" role="status">Loading the widget…</p>}><Preview t={t}/></Suspense>
     <fieldset className="form-stack" style={{border:'1px solid var(--lx-line)',borderRadius:10,padding:14}}>
      <legend className="eyebrow">SPECIALIST CHECKLIST</legend>
      {t.checklist_items.map(i=><label key={i} style={{flexDirection:'row',alignItems:'center',gap:10}}><input type="checkbox" style={{width:20,height:20}} checked={!!checks[i]} onChange={e=>setChecks({...checks,[i]:e.target.checked})}/>{ITEM_TEXT[i]??i}</label>)}
      <label>Source you checked against (required)<input value={source} onChange={e=>setSource(e.target.value)} placeholder="e.g. document title, section and page"/></label>
      <label>Notes (required to request changes or withdraw)<textarea rows={3} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
      <div className="admin-actions">
       <button className="button button-dark small" disabled={busy||!allPass||!source.trim()} onClick={()=>void decide(t,'approve')}>Approve</button>
       <button className="button button-outline admin-action" disabled={busy||!source.trim()||!notes.trim()} onClick={()=>void decide(t,'request_changes')}>Request changes</button>
       <button className="button button-outline admin-action" disabled={busy||!source.trim()||!notes.trim()} onClick={()=>void decide(t,'withdraw')}>Withdraw</button>
      </div>
      <p className="form-hint">Approve needs every item ticked. You cannot review a widget you registered yourself.</p>
     </fieldset>
    </div>}
   </article>)}</>}
 </section>
}
