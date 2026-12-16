// Mocked end-to-end check of signed-in learner views. All Supabase traffic is
// intercepted, so no real project or data is touched. Build with
// VITE_SUPABASE_URL=https://e2etest.supabase.co, serve dist on :4173, then run
// `node tests/e2e/mocked-flows.cjs`. Exits non-zero on any failed expectation.
const { chromium } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++ };
const UID = '11111111-1111-4111-8111-111111111111';
const plans = [
 {code:'learner_free',audience:'learner',tier:'free',name:'Learner Free',description:'Core lessons.',billing_interval:null,amount_minor:0,self_serve:true,is_default_free:true,sort_order:10},
 {code:'learner_plus_monthly',audience:'learner',tier:'plus',name:'Learner Plus',description:'More AI help.',billing_interval:'month',amount_minor:7900,self_serve:true,is_default_free:false,sort_order:20},
 {code:'learner_access',audience:'learner',tier:'access',name:'Learnora Access',description:'Free Plus for learners who cannot pay.',billing_interval:'year',amount_minor:0,self_serve:false,is_default_free:false,sort_order:15}];
const pf=[{plan_code:'learner_free',feature_code:'ai.tutor.message',usage_limit:15,limit_period:'day'},{plan_code:'learner_plus_monthly',feature_code:'ai.tutor.message',usage_limit:60,limit_period:'day'},{plan_code:'learner_plus_monthly',feature_code:'learning.exam_prep',usage_limit:null,limit_period:null}];
const feats=[{code:'ai.tutor.message',name:'AI learning companion'},{code:'learning.exam_prep',name:'Examination preparation'}];
const ents={plans:['learner_free'],features:{'ai.tutor.message':{allowed:true,plan_name:'Learner Free',limit:15,used:4,remaining:11,period:'day'}}};
const session={access_token:'x.'+Buffer.from(JSON.stringify({sub:UID,exp:4102444800,role:'authenticated'})).toString('base64url')+'.y',token_type:'bearer',expires_in:3600,expires_at:4102444800,refresh_token:'r',user:{id:UID,email:'learner@test.invalid',user_metadata:{display_name:'Test Learner'},app_metadata:{},aud:'authenticated',created_at:'2026-01-01T00:00:00Z'}};
const soon=new Date(Date.now()+5*60000).toISOString(), later=new Date(Date.now()+65*60000).toISOString();
const calls=[];
(async()=>{
 const b=await chromium.launch(); const errors=[];
 const p=await b.newPage({viewport:{width:1280,height:900}});
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(([s,k])=>{localStorage.setItem(k,JSON.stringify(s));sessionStorage.setItem('learnora-intro-seen','1')},[session,'sb-'+REF+'-auth-token']);
 await p.route('**/*.supabase.co/**',async route=>{const u=new URL(route.request().url());const path=u.pathname;calls.push(route.request().method()+' '+path);
  const j=(b,s=200)=>route.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)});
  if(path.includes('/auth/v1/user'))return j(session.user);
  if(path.endsWith('/user_roles'))return j([{role:'learner',status:'active'}]);
  if(path.endsWith('/subscription_plans'))return j(plans);
  if(path.endsWith('/plan_features'))return j(pf);
  if(path.endsWith('/platform_features'))return j(feats);
  if(path.endsWith('/rpc/my_entitlements'))return j(ents);
  if(path.endsWith('/rpc/my_credit_bank'))return j({features:[{feature:'ai.tutor.message',name:'AI learning companion',plan_name:'Learner Free',daily_limit:15,remaining_today:11,banked:12,bank_cap:30,bank_expiry_days:30,expiring_within_7_days:3,next_expiry:later,pool_balance:40,pool_daily_limit:5,donated_total:0}]});
  if(path.endsWith('/access_applications'))return j([]);
  if(path.endsWith('/rpc/learner_risk_overview'))return j({allowed:true,capacity:'learner',note:'These signals are prompts for a supportive conversation. They are not judgements and do not affect grades or progression.',signals:[{id:'s1',type:'inactivity',severity:'medium',explanation:'No lesson activity for 16 days while enrolled in at least one active course.',suggested_action:'Agree on a small, specific next lesson.',status:'open'}]});
  if(path.endsWith('/learner_competency_mastery'))return j([{mastery_state:'demonstrated',rationale:'Based on 3 piece(s) of evidence; recent weighted average 72%, most recent 90%.',evidence_count:3,competencies:{title:'Functions and graphs'}}]);
  if(path.endsWith('/live_class_sessions'))return j([{id:'22222222-2222-4222-8222-222222222222',title:'Grade 12 Functions',description:'Revision',scheduled_start:soon,scheduled_end:later,status:'scheduled',meeting_url:null,provider:'external',class_id:'c',course_id:null,institution_classes:{name:'12A',grade_or_level:'Grade 12'}}]);
  if(path.endsWith('/functions/v1/livekit-token'))return j({error:'Waiting for the educator to start the class.',reason:'waiting_for_host'},409);
  if(path.endsWith('/functions/v1/learnora-ai'))return j({conversation_id:'c1',answer:'A function maps each input to exactly one output.',sources:[],usage:{remaining:10,limit:15,period:'day',plan:'Learner Free'}});
  if(u.searchParams.get('select')&&route.request().headers()['accept']?.includes('vnd.pgrst.object'))return j(null);
  return j([]);});
 await p.goto(BASE,{waitUntil:'networkidle'});await p.waitForTimeout(3500);
 const nav=async(label)=>{await p.getByRole('button',{name:label,exact:true}).first().click();await p.waitForTimeout(1500)};
 await nav('Plans & usage');
 const plansText=await p.innerText('main');
 expect('route: Plans has its own URL', new URL(p.url()).pathname==='/learner/plans');
 expect('route: page title follows view', (await p.title()).startsWith('Plans & usage'));
 expect('credit bank shown', /12/.test(plansText) && /of 30 banked/.test(plansText) && /3 expire within 7 days/.test(plansText));
 expect('community pool shown', /Community pool: 40/.test(plansText) && /up to 5 a day/.test(plansText));
 expect('Learnora Access offered', /No learner gets left behind/.test(plansText) && /Apply for Learnora Access/.test(plansText));
 expect('plans list from database', /Learner Plus/.test(plansText) && /R79/.test(plansText)); expect('usage meter', /4 of 15 today/.test(plansText)); expect('current plan marked', /Your plan/.test(plansText));
 
 await nav('Progress & awards');
 expect('route: navigation pushes a new URL', new URL(p.url()).pathname==='/learner/progress');
 await p.goBack(); await p.waitForTimeout(1200);
 expect('route: back button returns to Plans', new URL(p.url()).pathname==='/learner/plans' && /Credit bank/.test(await p.innerText('main')));
 await p.goForward(); await p.waitForTimeout(1200);
 const prog=await p.innerText('main'); expect('mastery with rationale', /Functions and graphs/.test(prog) && /Demonstrated/.test(prog) && /weighted average 72%/.test(prog)); expect('explained risk signal', /No lesson activity for 16 days/.test(prog) && /not judgements/.test(prog));
 await nav('Live classes');
 await p.getByRole('button',{name:/Enter waiting room/}).click(); await p.waitForTimeout(2500);
 const live=await p.innerText('main'); expect('live class waiting room', /Waiting room/.test(live) && /Waiting for the educator/.test(live));
 await p.getByRole('button',{name:'Back to classes'}).click(); await p.waitForTimeout(800);
 await nav('Learnora AI');
 await p.getByRole('button',{name:/Practice questions/}).click();
 await p.fill('.ai-composer textarea','Grade 12 maths: functions'); await p.click('.ai-composer button[type=submit]'); await p.waitForTimeout(1500);
 const ai=await p.innerText('main'); expect('AI answer shown', /maps each input/.test(ai)); expect('AI usage shown', /10 of 15 today left/.test(ai)); expect('explain differently offered', /Explain it differently/.test(ai));
 // Deep link: opening a URL directly lands on that page after sign-in.
 await p.goto(BASE.replace(/\/$/,'')+'/learner/plans',{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 expect('route: deep link opens Plans', new URL(p.url()).pathname==='/learner/plans' && /Credit bank/.test(await p.innerText('main')));
 await p.goto(BASE.replace(/\/$/,'')+'/admin/admin',{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 expect('route: unauthorised workspace URL falls back to own home', !new URL(p.url()).pathname.startsWith('/admin'));
 expect('no page errors', errors.length === 0); if (errors.length) console.log(errors); await b.close(); process.exit(failed ? 1 : 0);
})();
