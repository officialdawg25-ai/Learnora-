import { Suspense, lazy, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Building2, GraduationCap, Plus, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import InstitutionFamilyOperations from './InstitutionFamilyOperations'
import RosterTools from './RosterTools'
import CoverageDashboard from './CoverageDashboard'
import './InstitutionFamilyOperations.css'

const SchoolScience=lazy(()=>import('../../science/school/SchoolScience')),RegionScience=lazy(()=>import('../../science/school/RegionScience'))

type Organisation={id:string;name:string;organisation_type:string;status:string}
type ClassRow={id:string;name:string;grade_or_level:string|null;academic_year:number|null}
type Report={class_id:string;name:string;grade_or_level:string|null;academic_year:number|null;active_learners:number;active_educators:number;assigned_courses:number;assessment_attempts:number;average_assessment_score:number|null}
export default function InstitutionWorkspace({userId,onNotice}:{userId:string;onNotice:(s:string)=>void}){
 const [organisations,setOrganisations]=useState<Organisation[]>([])
 const [organisationId,setOrganisationId]=useState('')
 const [organisationName,setOrganisationName]=useState('')
 const [organisationType,setOrganisationType]=useState('school')
 const [verificationType,setVerificationType]=useState('other')
 const [verificationReference,setVerificationReference]=useState('')
 const [className,setClassName]=useState('')
 const [grade,setGrade]=useState('')
 const [year,setYear]=useState(String(new Date().getFullYear()))
 const [memberEmail,setMemberEmail]=useState('')
 const [memberRole,setMemberRole]=useState<'learner'|'educator'|'assistant'>('learner')
 const [classId,setClassId]=useState('')
 const [courseId,setCourseId]=useState('')
 const [classes,setClasses]=useState<ClassRow[]>([])
 const [courses,setCourses]=useState<{id:string;title:string}[]>([])
 const [reports,setReports]=useState<Report[]>([])
 const [directoryName,setDirectoryName]=useState('')
 const [directoryDescription,setDirectoryDescription]=useState('')
 const [directoryRegion,setDirectoryRegion]=useState('')
 const [directoryPublic,setDirectoryPublic]=useState(false)
 const [busy,setBusy]=useState(false)

 async function load(){
  if(!supabase)return
  const {data,error}=await supabase.from('organisations').select('id,name,organisation_type,status').order('created_at',{ascending:false})
  if(error){onNotice('Institution access: '+error.message);return}
  const rows=(data??[]) as Organisation[];setOrganisations(rows)
  const selected=rows.some(x=>x.id===organisationId)?organisationId:(rows[0]?.id??'')
  setOrganisationId(selected)
 }
 async function loadOrganisation(id:string){
  if(!supabase||!id)return
  const [c,r,p]=await Promise.all([
   supabase.from('institution_classes').select('id,name,grade_or_level,academic_year').eq('organisation_id',id).order('created_at',{ascending:false}),
   supabase.from('institution_class_analytics').select('*').eq('organisation_id',id),
   supabase.from('courses').select('id,title').eq('publication_status','published').limit(100)
  ])
  if(c.error)onNotice('Classes: '+c.error.message);else{const rows=(c.data??[]) as ClassRow[];setClasses(rows);setClassId(current=>rows.some(x=>x.id===current)?current:(rows[0]?.id??''))}
  if(r.error)onNotice('Academic reporting: '+r.error.message);else setReports((r.data??[]) as Report[])
  if(p.error)onNotice('Course catalogue: '+p.error.message);else setCourses((p.data??[]) as {id:string;title:string}[])
 }
 useEffect(()=>{void load()},[userId])
 useEffect(()=>{if(organisationId)void loadOrganisation(organisationId);else{setClasses([]);setReports([])}},[organisationId])
 useEffect(()=>{let active=true;if(!supabase||!organisationId)return()=>{active=false};supabase.from('institution_directory_profiles').select('display_name,description,region,public_listing').eq('organisation_id',organisationId).maybeSingle().then(({data,error})=>{if(!active)return;if(error){onNotice('Public institution profile: '+error.message);return}setDirectoryName(data?.display_name??organisations.find(x=>x.id===organisationId)?.name??'');setDirectoryDescription(data?.description??'');setDirectoryRegion(data?.region??'');setDirectoryPublic(!!data?.public_listing)});return()=>{active=false}},[organisationId,organisations])

 async function saveDirectoryProfile(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!organisationId)return;setBusy(true)
  const {error}=await supabase.from('institution_directory_profiles').upsert({organisation_id:organisationId,display_name:directoryName.trim(),description:directoryDescription.trim()||null,region:directoryRegion.trim()||null,public_listing:directoryPublic,updated_at:new Date().toISOString()},{onConflict:'organisation_id'})
  setBusy(false);if(error)onNotice('Institution directory profile was not saved: '+error.message);else onNotice('Institution directory profile saved. It becomes discoverable only after the organisation is active and public listing is enabled.')
 }
 async function createOrganisation(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase)return;setBusy(true)
  const slug=organisationName.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
  const {data,error}=await supabase.from('organisations').insert({name:organisationName.trim(),slug,organisation_type:organisationType,created_by:userId,status:'pending'}).select('id,name,organisation_type,status').single()
  if(error||!data){setBusy(false);onNotice('Institution registration failed: '+(error?.message??'Unknown error'));return}
  const membership=await supabase.from('organisation_memberships').insert({organisation_id:data.id,user_id:userId,role:'owner',status:'active'})
  setBusy(false)
  if(membership.error){onNotice('Institution was created but owner membership could not be established: '+membership.error.message);return}
  setOrganisations(rows=>[data as Organisation,...rows]);setOrganisationId(data.id);setOrganisationName('');onNotice('Institution workspace created. Institutional verification remains pending.')
 }
 async function submitInstitutionVerification(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!organisationId)return;setBusy(true)
  const {error}=await supabase.from('institution_verification_submissions').insert({organisation_id:organisationId,submitted_by:userId,reference_type:verificationType,evidence_reference:verificationReference.trim(),status:'pending'})
  setBusy(false)
  if(error)onNotice('Institution verification reference was not submitted: '+error.message)
  else{setVerificationReference('');onNotice('Institution verification reference submitted. An authorised reviewer must validate it before the organisation becomes active.')}
 }
 async function createClass(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!organisationId)return;setBusy(true)
  const {data,error}=await supabase.from('institution_classes').insert({organisation_id:organisationId,name:className.trim(),grade_or_level:grade.trim()||null,academic_year:Number(year),created_by:userId}).select('id,name,grade_or_level,academic_year').single()
  setBusy(false);if(error||!data){onNotice('Class was not created: '+(error?.message??'Unknown error'));return}
  setClasses(rows=>[data as ClassRow,...rows]);setClassId(data.id);setClassName('');onNotice('Class created.')
 }
 async function addMember(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!classId)return;setBusy(true)
  const {data,error}=await supabase.rpc('import_class_roster',{p_class:classId,p_rows:[{email:memberEmail.trim(),role:memberRole}]})
  setBusy(false);if(error){onNotice('The invitation was not sent: '+error.message);return}
  const r=(data as {rows:{result:string;reason?:string}[]}).rows[0]
  if(r?.result==='invited'){setMemberEmail('');onNotice('Invited. They can accept it in Learnora under Invitations.')}else onNotice(r?.result==='already_member'?'This person is already in the class or has an open invitation.':r?.reason??'The invitation was not sent.')
 }
 async function assignCourse(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!supabase||!classId||!courseId)return;setBusy(true)
  const {error}=await supabase.from('class_courses').insert({class_id:classId,course_id:courseId,assigned_by:userId})
  setBusy(false);if(error)onNotice('Course assignment failed: '+error.message);else{onNotice('Course assigned to the class.');if(organisationId)await loadOrganisation(organisationId)}
 }
 if(!userId)return <section className="institution-workspace"><div className="page-intro"><p className="eyebrow">INSTITUTIONAL INFRASTRUCTURE</p><h1>Education,<br/><em>in context.</em></h1><p>Sign in to establish or manage an institution.</p></div></section>;
 return <section className="institution-workspace">
  <div className="page-intro"><p className="eyebrow">INSTITUTIONAL INFRASTRUCTURE</p><h1>Education,<br/><em>in context.</em></h1><p>Manage institution membership, classes, course allocation and academic reporting within your authorised organisation.</p></div>
  <div className="institution-grid">
   <section className="studio-panel"><div className="panel-heading"><div><p className="eyebrow">ORGANISATION</p><h2>Institution workspace</h2></div><Building2 size={22}/></div>
    {organisations.length>0&&<label className="builder-select">Your institution<select value={organisationId} onChange={e=>setOrganisationId(e.target.value)}>{organisations.map(o=><option key={o.id} value={o.id}>{o.name} · {o.status}</option>)}</select></label>}
    <form className="form-stack builder-form" onSubmit={createOrganisation}><label>Institution name<input required maxLength={160} value={organisationName} onChange={e=>setOrganisationName(e.target.value)} placeholder="School, college or organisation"/></label><label>Institution type<select value={organisationType} onChange={e=>setOrganisationType(e.target.value)}><option value="school">School</option><option value="university">University</option><option value="college">College</option><option value="training_provider">Training provider</option><option value="academy">Independent academy</option><option value="corporate">Corporate learning</option><option value="non_profit">Non-profit education</option></select></label><button className="button button-dark" disabled={busy}>Create institution <Plus size={15}/></button><p className="form-hint">New organisations start pending verification. Creating a workspace does not imply accreditation or official institutional recognition.</p></form>
   </section>
   <section className="studio-panel"><div className="panel-heading"><div><p className="eyebrow">ACADEMIC DELIVERY</p><h2>Classes and courses</h2></div><GraduationCap size={22}/></div>
    {!organisationId?<p className="form-hint">Create or select an institution first.</p>:<>
     <form className="form-stack builder-form" onSubmit={createClass}><label>Class name<input required maxLength={120} value={className} onChange={e=>setClassName(e.target.value)} placeholder="Grade 12 Mathematics A"/></label><div className="form-row"><label>Grade / level<input value={grade} onChange={e=>setGrade(e.target.value)} placeholder="Grade 12"/></label><label>Academic year<input type="number" min="2000" max="2100" value={year} onChange={e=>setYear(e.target.value)}/></label></div><button className="button button-dark" disabled={busy}>Create class</button></form>
     {classes.length>0&&<><label className="builder-select">Selected class<select value={classId} onChange={e=>setClassId(e.target.value)}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <form className="team-invite-form institution-form" onSubmit={addMember}><label>Email of their Learnora account (for a whole class, use the roster below)<input required type="email" value={memberEmail} onChange={e=>setMemberEmail(e.target.value)} placeholder="name@example.com"/></label><label>Class role<select value={memberRole} onChange={e=>setMemberRole(e.target.value as typeof memberRole)}><option value="learner">Learner</option><option value="educator">Educator</option><option value="assistant">Assistant</option></select></label><button className="button button-outline">Invite member</button></form>
      <form className="team-invite-form institution-form" onSubmit={assignCourse}><label>Published course<select required value={courseId} onChange={e=>setCourseId(e.target.value)}><option value="">Select course</option>{courses.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label><span/><button className="button button-outline">Assign course</button></form>
      {organisations.find(o=>o.id===organisationId)?.status==='active'?<RosterTools key={classId} classId={classId} className={classes.find(c=>c.id===classId)?.name??'Class'} onNotice={onNotice}/>:<p className="form-hint">Roster import opens once the institution is verified.</p>}
     </>}
    </>}
   </section>
  </div>
  {organisationId&&<section className="studio-panel institution-directory-panel"><div className="panel-heading"><div><p className="eyebrow">PUBLIC DISCOVERY PROFILE</p><h2>How learners find you.</h2></div><Building2 size={22}/></div><form className="form-stack builder-form" onSubmit={saveDirectoryProfile}><label>Public institution name<input required maxLength={160} value={directoryName} onChange={e=>setDirectoryName(e.target.value)} placeholder="Name shown in Discover"/></label><label>Public description<textarea rows={3} maxLength={1200} value={directoryDescription} onChange={e=>setDirectoryDescription(e.target.value)} placeholder="Describe your institution, programmes and learning environment."/></label><label>Region<input maxLength={120} value={directoryRegion} onChange={e=>setDirectoryRegion(e.target.value)} placeholder="e.g. Limpopo, South Africa"/></label><label className="discover-optin"><input type="checkbox" checked={directoryPublic} onChange={e=>setDirectoryPublic(e.target.checked)}/> Allow this institution profile to appear in learner Discover</label><button className="button button-dark" disabled={busy}>Save public profile</button><p className="form-hint">A listing is visible only when the institution is active and public listing is enabled. Pending institutions remain hidden from learner discovery.</p></form></section>}
  {organisationId&&organisations.find(o=>o.id===organisationId)?.status!=='active'&&<section className="studio-panel institution-verification-panel"><div className="panel-heading"><div><p className="eyebrow">INSTITUTIONAL VERIFICATION</p><h2>Establish legitimacy.</h2></div><Building2 size={22}/></div><form className="form-stack builder-form" onSubmit={submitInstitutionVerification}><label>Verification authority<select value={verificationType} onChange={e=>setVerificationType(e.target.value)}><option value="cipc">CIPC</option><option value="dbe">Department of Basic Education</option><option value="dhet">Department of Higher Education and Training</option><option value="saqa">SAQA</option><option value="municipal">Municipal / public authority</option><option value="other">Other recognised source</option></select></label><label>Registration or verification reference<input required minLength={3} maxLength={200} value={verificationReference} onChange={e=>setVerificationReference(e.target.value)} placeholder="Public registration / reference number"/></label><button className="button button-dark" disabled={busy}>Submit verification reference</button><p className="form-hint">Submit a public institutional reference only. Do not enter personal identity numbers or upload confidential documents. Learnora must independently validate the reference; submission does not grant recognition or accreditation.</p></form></section>}
  <section className="studio-panel institution-reports"><div className="panel-heading"><div><p className="eyebrow">ACADEMIC INTELLIGENCE</p><h2>Institution reporting</h2></div><Users size={22}/></div>
   {reports.length===0?<p className="form-hint">Class-level reporting appears when classes and academic activity exist. No sample statistics are displayed.</p>:<div className="analytics-table"><div className="analytics-head institution-report-head"><span>CLASS</span><span>LEARNERS</span><span>EDUCATORS</span><span>COURSES</span><span>ATTEMPTS</span><span>AVG SCORE</span></div>{reports.map(r=><div className="analytics-row institution-report-row" key={r.class_id}><span>{r.name}<small>{r.grade_or_level??'—'} · {r.academic_year??'—'}</small></span><span>{r.active_learners}</span><span>{r.active_educators}</span><span>{r.assigned_courses}</span><span>{r.assessment_attempts}</span><span>{r.average_assessment_score??'—'}</span></div>)}</div>}
  </section>
  {organisationId&&<CoverageDashboard organisationId={organisationId} onNotice={onNotice}/>}
  <Suspense fallback={null}>{organisationId&&<SchoolScience organisationId={organisationId} onNotice={onNotice}/>}<RegionScience userId={userId}/></Suspense>
  {organisationId&&<InstitutionFamilyOperations userId={userId} organisationId={organisationId} organisationStatus={organisations.find(o=>o.id===organisationId)?.status??'pending'} onNotice={onNotice}/>}
 </section>
}
