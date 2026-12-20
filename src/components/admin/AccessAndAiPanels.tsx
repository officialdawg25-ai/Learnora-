import { useEffect, useState } from 'react'
import { HeartHandshake, Cpu, Coins } from 'lucide-react'
import { supabase } from '../../lib/supabase'

type Application={id:string;display_name:string|null;reason_category:string;statement:string|null;referrer_name:string|null;created_at:string}
type UsageDay={day:string;requests:number;input_tokens:number|null;output_tokens:number|null;estimated_neurons:number|null;estimated_usd_after_free_allocation:number|null}
type Pool={feature_code:string;balance:number}

const REASONS:Record<string,string>={cannot_afford:'Cannot afford a paid plan',school_referral:'Referred by a school',ngo_referral:'Referred by an NGO or community organisation',other:'Other'}

/** Learnora Access review queue, community credit pools and AI cost estimates.
 *  Every call is authorised in the database (access:review, finance:credit_pool,
 *  platform:dashboard); a panel shows a short notice when its permission is missing. */
export default function AccessAndAiPanels({onNotice}:{onNotice:(s:string)=>void}){
 const [apps,setApps]=useState<Application[]|null>(null)
 const [usage,setUsage]=useState<UsageDay[]|null>(null)
 const [pools,setPools]=useState<Pool[]>([])
 const [busy,setBusy]=useState('')
 async function load(){
  if(!supabase)return
  const [a,u,p]=await Promise.all([
   supabase.rpc('list_access_applications',{p_status:'pending'}),
   supabase.rpc('platform_ai_usage_summary',{p_days:30}),
   supabase.from('credit_pools').select('feature_code,balance').order('feature_code'),
  ])
  setApps(a.error?null:(a.data as Application[])??[])
  setUsage(u.error?null:(u.data as UsageDay[])??[])
  setPools((p.data as Pool[])??[])
 }
 useEffect(()=>{void load()},[])
 async function review(id:string,decision:'approved'|'declined'){
  if(!supabase)return
  const note=decision==='declined'?window.prompt('Reason shared with the learner (optional):')??undefined:undefined
  setBusy(id)
  const {data,error}=await supabase.rpc('review_access_application',{p_id:id,p_decision:decision,p_note:note??null})
  setBusy('')
  if(error){onNotice(error.message);return}
  onNotice(data?.result==='approved'?'Learnora Access approved for 12 months.':data?.result==='declined'?'Application declined.':'This application is no longer pending.')
  await load()
 }
 async function topup(feature:string){
  if(!supabase)return
  const raw=window.prompt(`Add how many credits to the ${feature} community pool? Each credit is one AI request that Learnora pays for.`)
  const qty=Number(raw)
  if(!raw||!Number.isInteger(qty)||qty<1)return
  setBusy(feature)
  const {error}=await supabase.rpc('topup_credit_pool',{p_feature_code:feature,p_quantity:qty})
  setBusy('')
  onNotice(error?error.message:`Added ${qty} credits to the pool.`)
  await load()
 }
 const totals=(usage??[]).reduce((t,d)=>({requests:t.requests+Number(d.requests??0),neurons:t.neurons+Number(d.estimated_neurons??0),usd:t.usd+Number(d.estimated_usd_after_free_allocation??0)}),{requests:0,neurons:0,usd:0})
 return <>
  <section className="studio-panel admin-queue"><div className="panel-heading"><div><p className="eyebrow">ACCESSIBILITY</p><h2>Learnora Access applications</h2></div><HeartHandshake size={22}/></div>
   {apps===null?<p className="form-hint">Your administrator permissions do not include access:review.</p>:
    apps.length===0?<p className="form-hint">No Learnora Access applications are waiting.</p>:
    apps.map(x=><article className="admin-row" key={x.id}><div><strong>{x.display_name??'Learner'}</strong><small>{REASONS[x.reason_category]??x.reason_category} · applied {new Date(x.created_at).toLocaleDateString()}</small>{x.referrer_name&&<small>Referred by {x.referrer_name}</small>}{x.statement&&<small className="admin-quote">“{x.statement}”</small>}</div>
     <div className="admin-actions"><button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void review(x.id,'approved')}>Approve 12 months</button><button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void review(x.id,'declined')}>Decline</button></div></article>)}
   <p className="form-hint">No income documents are collected. Approving gives the learner Learner Plus features for 12 months at no cost.</p>
  </section>
  <section className="studio-panel admin-queue"><div className="panel-heading"><div><p className="eyebrow">COMMUNITY CREDITS</p><h2>Shared AI credit pools</h2></div><Coins size={22}/></div>
   {pools.length===0?<p className="form-hint">No pools are configured.</p>:pools.map(p=><article className="admin-row" key={p.feature_code}><div><strong>{p.balance.toLocaleString()} credits</strong><small>{p.feature_code}</small></div><div className="admin-actions"><button className="button button-outline admin-action" disabled={!!busy} onClick={()=>void topup(p.feature_code)}>Top up</button></div></article>)}
   <p className="form-hint">Free learners draw from a pool only after their daily allowance and banked credits run out (5 tutor messages and 2 practice sets a day). Pools hold only what learners donate or what you add here.</p>
  </section>
  <section className="studio-panel admin-queue"><div className="panel-heading"><div><p className="eyebrow">AI OPERATIONS</p><h2>Workers AI usage, last 30 days</h2></div><Cpu size={22}/></div>
   {usage===null?<p className="form-hint">Your administrator permissions do not include platform:dashboard.</p>:usage.length===0?<p className="form-hint">No Workers AI requests have been recorded yet.</p>:<>
    <div className="admin-metrics"><div><strong>{totals.requests.toLocaleString()}</strong><span>successful requests</span></div><div><strong>{Math.round(totals.neurons).toLocaleString()}</strong><span>estimated neurons</span></div><div><strong>${totals.usd.toFixed(2)}</strong><span>estimated cost after free daily neurons</span></div></div>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Day</th><th>Requests</th><th>Input tokens</th><th>Output tokens</th><th>Neurons</th><th>Est. USD</th></tr></thead><tbody>
     {usage.map(d=><tr key={d.day}><td>{d.day}</td><td>{d.requests}</td><td>{(d.input_tokens??0).toLocaleString()}</td><td>{(d.output_tokens??0).toLocaleString()}</td><td>{Math.round(d.estimated_neurons??0).toLocaleString()}</td><td>{Number(d.estimated_usd_after_free_allocation??0).toFixed(4)}</td></tr>)}
    </tbody></table></div></>}
   <p className="form-hint">Estimates use Cloudflare's published rates for Llama 3.3 70B fp8-fast and the 10,000 free neurons a day. Your Cloudflare bill is the authority.</p>
  </section>
 </>
}
