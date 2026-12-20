import { lazy, Suspense, useEffect, useState } from 'react'
import { Shapes } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import type { ReviewState } from '../../visual/widgets/Provenance'
import type { View } from '../../visual/views/kit'

// Widgets load only when a reviewer opens a preview. Until a specialist
// approves a widget, this panel is the only place it can be seen: learners
// have no route to it, and the database hides unapproved widgets from them.
const EquationBalance=lazy(()=>import('../../visual/widgets/visual-EquationBalance'))
const QuadraticTransformer=lazy(()=>import('../../visual/widgets/visual-QuadraticTransformer'))

// Catalogue widgets: each view is its own small chunk, fetched on demand.
const VIEWS:Record<string,()=>Promise<{default:View}>>={
 'math.place_value':()=>import('../../visual/views/visual-placeValue'),
 'math.number_line':()=>import('../../visual/views/visual-numberLine'),
 'math.fraction_bars':()=>import('../../visual/views/visual-fractionBars'),
 'math.area_perimeter':()=>import('../../visual/views/visual-areaPerimeter'),
 'math.linear_function':()=>import('../../visual/views/visual-linearFunction'),
 'math.pythagoras':()=>import('../../visual/views/visual-pythagoras'),
 'math.unit_circle':()=>import('../../visual/views/visual-unitCircle'),
 'phys.newton_first_law':()=>import('../../visual/views/visual-newtonFirstLaw'),
 'phys.circuit_series_parallel':()=>import('../../visual/views/visual-circuits'),
 'phys.transverse_wave':()=>import('../../visual/views/visual-waves'),
 'phys.vertical_projectile':()=>import('../../visual/views/visual-verticalProjectile'),
 'phys.density_float_sink':()=>import('../../visual/views/visual-density'),
 'life.photosynthesis_limiting_factors':()=>import('../../visual/views/visual-photosynthesis'),
 'life.monohybrid_cross':()=>import('../../visual/views/visual-punnett'),
 'life.population_growth':()=>import('../../visual/views/visual-populationGrowth'),
 'life.surface_area_volume':()=>import('../../visual/views/visual-surfaceVolume'),
 'geo.longitude_time':()=>import('../../visual/views/visual-timeZones'),
 'geo.map_scale':()=>import('../../visual/views/visual-mapScale'),
 'geo.gradient':()=>import('../../visual/views/visual-gradient'),
 'geo.sun_angle_day_length':()=>import('../../visual/views/visual-sunAngle'),
}
const HOSTS:Record<string,ReturnType<typeof lazy>>=Object.fromEntries(Object.entries(VIEWS).map(([k,load])=>[k,lazy(async()=>{const [{default:view},{default:Host}]=await Promise.all([load(),import('../../visual/widgets/WidgetHost')]);return {default:(p:{status:ReviewState})=><Host view={view} status={p.status}/>}})]))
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
const PREVIEW_PARAMS:Record<string,Record<string,number>>={
 'math.equation_balance':{a:2,b:3,c:0,d:11},
 'math.quadratic_transformer':{a:2,p:-1,q:-8},
}
const SUBJECTS:Array<[string,string]>=[['mathematics','Mathematics'],['physical_sciences','Physical Sciences'],['life_sciences','Life Sciences'],['geography','Geography']]
const DECISION_TEXT:Record<string,string>={approve:'Approved',request_changes:'Changes requested',withdraw:'Withdrawn'}

function Preview({t}:{t:Template}){
 const params=PREVIEW_PARAMS[t.template_key]
 if(t.template_key==='math.equation_balance')return <EquationBalance params={params as {a:number;b:number;c:number;d:number}} status={t.review_status}/>
 if(t.template_key==='math.quadratic_transformer')return <QuadraticTransformer params={params as {a:number;p:number;q:number}} status={t.review_status}/>
 const Host=HOSTS[t.template_key]
 if(Host)return <Host status={t.review_status}/>
 return <p className="form-hint">No preview is built into this version of the app for {t.template_key}.</p>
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
