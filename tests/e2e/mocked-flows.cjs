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
const session={access_token:'x.'+Buffer.from(JSON.stringify({sub:UID,exp:4102444800,role:'authenticated'})).toString('base64url')+'.y',token_type:'bearer',expires_in:3600,expires_at:4102444800,refresh_token:'r',user:{id:UID,email:'learner@test.invalid',user_metadata:{display_name:'Test Learner',onboarding:{version:1,completed_at:'2026-01-01T00:00:00Z'}},app_metadata:{},aud:'authenticated',created_at:'2026-01-01T00:00:00Z'}};
const soon=new Date(Date.now()+5*60000).toISOString(), later=new Date(Date.now()+65*60000).toISOString();
const calls=[]; const interventions=[]; const dx={n:0,done:false,answers:[]}; const syncs=[]; const practice=[]; const exam={submitted:false,examined:false,body:null}; const notif=[];
const st={roles:['learner'],asp:null,roster:null,verify:null,upsert:null};
const fs=()=>({aspiration:st.asp?{statement:st.asp.p_statement,interests:st.asp.p_interests,steps:st.asp.p_steps,updated_at:'2026-12-20'}:null,related:st.asp?[{id:'op1',title:'Demo engineering bursary (CI)',provider_name:'Demo provider',type:'bursary',deadline:'2027-01-10',source_url:'https://example.org/demo',application_url:null,verified_at:'2026-12-01T00:00:00Z'}]:[],note:'Requirements change every year. Always check the institution\'s official page before you decide.'});
(async()=>{
 const b=await chromium.launch(); const errors=[];
 const p=await b.newPage({viewport:{width:1280,height:900}});
 p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(([s,k])=>{localStorage.setItem(k,JSON.stringify(s));sessionStorage.setItem('learnora-intro-seen','1')},[session,'sb-'+REF+'-auth-token']);
 await p.route('**/*.supabase.co/**',async route=>{const u=new URL(route.request().url());const path=u.pathname;calls.push(route.request().method()+' '+path);
  const j=(b,s=200)=>route.fulfill({status:s,contentType:'application/json',body:JSON.stringify(b)});
  if(path.includes('/auth/v1/user'))return j(session.user);
  if(path.endsWith('/user_roles'))return j(st.roles.map(r=>({role:r,status:'active'})));
  if(path.includes('/auth/v1/token'))return j(session);
  if(path.includes('/auth/v1/logout'))return route.fulfill({status:204,body:''});
  if(path.endsWith('/subscription_plans'))return j(plans);
  if(path.endsWith('/plan_features'))return j(pf);
  if(path.endsWith('/platform_features'))return j(feats);
  if(path.endsWith('/rpc/my_entitlements'))return j(ents);
  if(path.endsWith('/rpc/my_credit_bank'))return j({features:[{feature:'ai.tutor.message',name:'AI learning companion',plan_name:'Learner Free',daily_limit:15,remaining_today:11,banked:12,bank_cap:30,bank_expiry_days:30,expiring_within_7_days:3,next_expiry:later,pool_balance:40,pool_daily_limit:5,donated_total:0}]});
  if(path.endsWith('/access_applications'))return j([]);
  if(path.endsWith('/rpc/learner_risk_overview'))return j({allowed:true,capacity:'learner',note:'These signals are prompts for a supportive conversation. They are not judgements and do not affect grades or progression.',signals:[{id:'s1',type:'inactivity',severity:'medium',explanation:'No lesson activity for 16 days while enrolled in at least one active course.',suggested_action:'Agree on a small, specific next lesson.',status:'open'}]});
  if(path.endsWith('/learner_competency_mastery'))return j([{mastery_state:'demonstrated',rationale:'Based on 3 piece(s) of evidence; recent weighted average 72%, most recent 90%.',evidence_count:3,competencies:{title:'Functions and graphs'}}]);
  if(path.endsWith('/live_class_sessions')&&u.searchParams.get('scheduled_end')?.startsWith('lt.'))return j([]);
  if(path.endsWith('/live_class_sessions'))return j([{id:'22222222-2222-4222-8222-222222222222',title:'Grade 12 Functions',description:'Revision',scheduled_start:soon,scheduled_end:later,status:'scheduled',meeting_url:null,provider:'external',class_id:'c',course_id:null,institution_classes:{name:'12A',grade_or_level:'Grade 12'}}]);
  if(path.endsWith('/functions/v1/livekit-token'))return j({error:'Waiting for the educator to start the class.',reason:'waiting_for_host'},409);
  if(path.endsWith('/rpc/list_diagnostic_targets'))return j([{framework_id:'f1',framework:'Demo algebra',subject:'Mathematics',education_level:'Demo',competency_id:'q1',code:'QUAD',topic:'Solve quadratic equations'}]);
  if(path.endsWith('/rpc/my_learning_profile'))return j({mastery:dx.done?[{competency_id:'i1',topic:'Integer operations',framework:'Demo algebra',state:'introduced',certainty:'not_enough_evidence',confidence:0,evidence_count:1,rationale:'Based on 1 piece(s) of evidence. There is not enough evidence yet to be sure.'}]:[],misconceptions:[],diagnostics:[],goals:[]});
  if(path.endsWith('/rpc/diagnostic_start')){dx.n=0;dx.done=false;return j({session_id:'s1',status:'in_progress',items_asked:0,max_items:12,topic:'Solve quadratic equations',question:{id:'qq1',type:'multiple_choice',prompt:'Solve x^2 - 5x + 6 = 0',options:[{id:'a',text:'x = 2 or x = 3'},{id:'b',text:'x = -2 or x = -3'}]}});}
  if(path.endsWith('/rpc/diagnostic_answer')){dx.answers.push(JSON.parse(route.request().postData()||'{}'));dx.n++;if(dx.n===1)return j({session_id:'s1',status:'in_progress',items_asked:1,max_items:12,topic:'Integer operations',question:{id:'qq2',type:'numeric',prompt:'Work out -3 - (-5)',options:[]},last_answer_correct:false});dx.done=true;return j({session_id:'s1',status:'completed',items_asked:2,max_items:12,last_answer_correct:false});}
  if(path.endsWith('/rpc/diagnostic_result'))return j({session_id:'s1',status:'completed',target:'Solve quadratic equations',items_asked:2,budget_exhausted:false,summary:'We found where to start before Solve quadratic equations. Begin with the first step below.',checked:[{topic:'Solve quadratic equations',result:'fail'},{topic:'Integer operations',result:'fail'}],steps:[{competency_id:'i1',code:'INT',topic:'Integer operations',is_break_point:true,misconceptions:[{title:'Subtracting a negative makes it smaller',hint:'Use a number line.'}],lessons:[{lesson_id:'l1',lesson:'Negative numbers on the number line',course:'Algebra recovery'}],practice_available:3},{competency_id:'q1',code:'QUAD',topic:'Solve quadratic equations',is_break_point:false,misconceptions:[],lessons:[],practice_available:1}],note:'Each topic was checked with one question. Results are a starting point for learning, not a mark or a judgement.'});
  if(path.endsWith('/functions/v1/learnora-ai'))return j({conversation_id:'c1',answer:'A function maps each input to exactly one output.',sources:[],usage:{remaining:10,limit:15,period:'day',plan:'Learner Free'}});
  const one=route.request().headers()['accept']?.includes('vnd.pgrst.object');
  const course={id:'c1',academy_id:'ac1',title:'Algebra recovery',slug:'algebra-recovery',summary:'Rebuild the basics.',description:'',subject:'Mathematics',education_level:'Demo',language_code:'en',delivery_mode:'self_paced',access_type:'free',price_minor:0,currency:'ZAR',publication_status:'published',academies:{name:'Demo Academy',slug:'demo'}};
  if(path.endsWith('/courses'))return j(one?course:[course]);
  if(path.endsWith('/enrolments')&&route.request().method()==='GET')return j([{course_id:'c1'}]);
  if(path.endsWith('/course_modules'))return j([{id:'m1',title:'Foundations',description:null,position:0}]);
  if(path.endsWith('/lessons'))return j([{id:'l1',module_id:'m1',title:'Negative numbers',lesson_type:'text',content:{body:'Subtracting a negative is the same as adding.'},position:0,estimated_minutes:10}]);
  if(path.endsWith('/assessments'))return j([{id:'a1',title:'Practice set',instructions:'Try these.',assessment_type:'practice',settings:{attempt_limit:3}}]);
  if(path.endsWith('/assessment_questions'))return j([{id:'qa',question_type:'multiple_choice',prompt:'What is -3 - (-5)?',options:[{id:'a',text:'2'},{id:'b',text:'-8'}],points:1,position:0}]);
  if(path.endsWith('/rpc/submit_assessment_attempt'))return j({attempt_id:'att1',attempt_number:1,status:'graded',score:0,feedback:{marking:'deterministic_objective'}});
  if(path.endsWith('/rpc/attempt_question_results'))return j({attempt_id:'att1',hidden:false,questions:[{question_id:'qa',position:0,prompt:'What is -3 - (-5)?',type:'multiple_choice',correct:false,topic:'Integer operations',competency_id:'i1',can_check_prerequisites:true}]});
  if(path.endsWith('/rpc/prerequisite_check_start'))return j({session_id:'s2',status:'completed',items_asked:0,max_items:3,mode:'prerequisite_check'});
  if(path.endsWith('/rpc/log_intervention')){interventions.push(JSON.parse(route.request().postData()||'{}'));return j('iv1');}
  if(path.endsWith('/rpc/visuals_for_competency'))return j([{template_key:'math.number_line',semver:'0.1.0',teaching_modes:['visual','interactive'],provenance_class:'programmatic_diagram',min_device_tier:0,preset:{start:-3,change:5}}]);
  if(path.endsWith('/rpc/memory_forge_due'))return j({due:[{competency_id:'i1',topic:'Integer operations',due_on:new Date().toISOString().slice(0,10),repetitions:1,question:{id:'qf',type:'numeric',prompt:'Work out 7 - (-2)',options:null}}],due_count:1,scheduled_count:3,next_due_on:null});
  if(path.endsWith('/rpc/practice_answer')){const pb=JSON.parse(route.request().postData()||'{}');practice.push(pb);return j({calibration:pb.p_confidence===1?'You were unsure but got it right. You may know more than you think.':null,correct:true,duplicate:false,competency_id:'i1',topic:'Integer operations',next_review_on:new Date(Date.now()+3*86400000).toISOString().slice(0,10),misconception:null});}
  if(path.endsWith('/rpc/my_exam_papers'))return j([{id:'pp1',title:'Demo algebra paper',subject:'Mathematics',grade_band:'Demo',exam_body:null,exam_year:null,exam_session:null,paper_number:'1',rights_status:'original',source_url:null,duration_minutes:60,items:2,total_marks:5,attempts:[]},{id:'pp2',title:'Official paper (link)',subject:'Mathematics',grade_band:null,exam_body:'Demo body',exam_year:2025,exam_session:null,paper_number:null,rights_status:'link_only',source_url:'https://example.org/paper.pdf',duration_minutes:null,items:0,total_marks:null,attempts:[]}]);
  if(path.endsWith('/rpc/exam_start')||path.endsWith('/rpc/exam_view')||path.endsWith('/rpc/exam_submit')){const done=exam.submitted||path.endsWith('/rpc/exam_submit');if(path.endsWith('/rpc/exam_submit')){exam.submitted=true;exam.body=JSON.parse(route.request().postData()||'{}');}
   const items=[{id:'it1',position:1,section:null,type:'multiple_choice',prompt:'Calculate 2 + 3.',options:['4','5','6'],marks:2,topic:'Integer operations',result:done?{result_id:'r1',awarded:2,method:'auto_exact',feedback:null,dispute:null}:null},{id:'it2',position:2,section:null,type:'expression',prompt:'Expand 2(x+3).',options:[],marks:3,topic:'Algebra',result:done?{result_id:'r2',awarded:3,method:'auto_cas',feedback:null,dispute:null}:null}];
   return j({simulation_id:'sim1',paper_id:'pp1',title:'Demo algebra paper',mode:'timed',status:done?'marked':'in_progress',deadline_at:new Date(Date.now()+3600000).toISOString(),server_now:new Date().toISOString(),submitted_late:false,instructions:'Answer all questions.',answers:done?(exam.body?.p_answers??{}):{},total_marks:5,estimated_marks:done?5:null,marked_out_of:done?5:null,label:'Estimated by Learnora. Not an official mark.',items,resumed:false});}
  if(path.endsWith('/rpc/exam_save'))return j({saved:true});
  if(path.endsWith('/functions/v1/learnora-examiner')){exam.examined=true;return j({recorded:1,undetermined:0});}
  if(path.endsWith('/rpc/exam_readiness'))return j({paper_id:'pp1',level:'not_enough_evidence',confidence:'low',headline:'Not enough evidence yet',label:'Estimated by Learnora. Not an official mark or a prediction of your exam result.',topics:[{topic:'Integer operations',marks:2,state:'no_evidence',certainty:'not_enough_evidence'}],components:{coverage:{value:0,topics:2,covered:0,explanation:'Share of the topics on this paper where Learnora has enough evidence of your work.'},mastery:{value:null,explanation:'x'},simulation:{value:null,explanation:'y'}}});
  if(path.endsWith('/glossary_terms')&&u.searchParams.get('subject')==='eq.exam_command_word')return j([{term:'Calculate',definition:'Work out a numerical answer and show the working.'}]);
  if(path.endsWith('/rpc/my_learning_rhythm'))return j({active_days_28:6,active_today:false,days_since_previous:4,improved_topics:['Integer operations'],message:'A short session today counts. Even five minutes helps.',note:'Learnora does not count streaks you can lose. Every return is progress.'});
  if(path.endsWith('/rpc/my_calibration'))return j({levels:[{confidence:3,label:'Sure',answers:6,correct:2,accuracy:0.33}],insight:'When you feel sure, you are right less often than you expect. Try checking one step before you answer.'});
  if(path.endsWith('/rpc/my_future_self'))return j(fs());
  if(path.endsWith('/rpc/save_my_aspiration')){st.asp=JSON.parse(route.request().postData()||'{}');return j(fs());}
  if(path.endsWith('/functions/v1/learnora-admin'))return j({dashboard:{educator_verifications:[],publication_reviews:[],guardian_requests:[],institutions:[],refunds:[],safeguarding_cases:[],competency_evidence:[],opportunities:[],knowledge_sources:[]}});
  if(path.endsWith('/rpc/list_opportunities_for_curation'))return j([{id:'op9',title:'Demo maths bursary (CI)',provider_name:'Demo provider',opportunity_type:'bursary',description:'Demo record',source_url:'https://example.org/demo',application_url:null,region:'Limpopo',deadline:'2026-12-30',publication_status:st.verify?'published':'draft',verified_at:null,verification_source:null,source_status:'unchecked',curation_notes:null,added_by:'Curator A',verified_by_name:null,visible_to_learners:!!st.verify,flags:['deadline_soon']}]);
  if(path.endsWith('/rpc/verify_opportunity')){st.verify=JSON.parse(route.request().postData()||'{}');return j('publish');}
  if(path.endsWith('/rpc/upsert_opportunity')){st.upsert=JSON.parse(route.request().postData()||'{}');return j('op10');}
  if(path.endsWith('/organisations'))return j(st.roles.includes('institution')?[{id:'o1',name:'Demo High (CI)',organisation_type:'school',status:'active'}]:[]);
  if(path.endsWith('/institution_classes'))return j(st.roles.includes('institution')?[{id:'k1',name:'Grade 10 A',grade_or_level:'Grade 10',academic_year:2026}]:[]);
  if(path.endsWith('/rpc/import_class_roster')){st.roster=JSON.parse(route.request().postData()||'{}');return j({invited:1,already_member:0,not_found:1,rejected:0,rows:[{email:'a@x.co',result:'invited'},{email:'b@x.co',result:'not_found',reason:'No Learnora account uses this email yet. Ask them to sign up, then import again.'}],note:'Invited people accept the invitation in Learnora before they join the class. No email was sent.'});}
  if(path.endsWith('/rpc/export_class_roster'))return j([{name:'=cmd|calc',role:'learner',status:'active',added_on:'2026-12-01'},{name:'Thandi M',role:'educator',status:'active',added_on:'2026-12-01'}]);
  if(path.endsWith('/rpc/institution_coverage'))return j({min_group:5,note:'Groups smaller than 5 learners are not shown, so no individual can be identified. Figures describe evidence so far, not ability.',classes:[{class_id:'k1',name:'Grade 10 A',grade_or_level:'Grade 10',learners:12,suppressed:false},{class_id:'k2',name:'Extra lessons',grade_or_level:null,learners:null,suppressed:true}],topics:[{class:'Grade 10 A',topic:'Fractions',learners_with_evidence:7,split_suppressed:true,developing_or_below:null,demonstrated_or_mastered:null},{class:'Grade 10 A',topic:'Ratio',learners_with_evidence:12,split_suppressed:false,developing_or_below:5,demonstrated_or_mastered:7}]});
  if(path.endsWith('/platform_administrators'))return j(st.roles.includes('platform_admin')?(one?{user_id:UID}:[{user_id:UID}]):(one?null:[]));
  if(path.endsWith('/rpc/my_knowledge_map'))return j({frameworks:[{id:'f1',name:'Demo algebra',subject:'Mathematics'}],framework_id:'f1',nodes:[{id:'i1',code:'INT',title:'Integer operations',depth:0,state:'developing',certainty:null},{id:'q1',code:'QUAD',title:'Solve quadratic equations',depth:1,state:'not_started',certainty:null}],edges:[{from:'i1',to:'q1'}]});
  if(path.endsWith('/rpc/my_notification_preferences')||path.endsWith('/rpc/set_notification_preference')){if(path.endsWith('/rpc/set_notification_preference'))notif.push(JSON.parse(route.request().postData()||'{}'));const c=notif.at(-1);return j({preferences:['learning','exam_results','family','community'].map(k=>({category:k,in_app:!(c&&c.p_category===k&&c.p_in_app===false),email:false,push:false})),delivery:{in_app:true,email:false,push:false},note:'Email and push delivery are not switched on yet. Your choices are saved and will apply when they are.'});}
  if(path.endsWith('/rpc/sync_submit')){const body=JSON.parse(route.request().postData()||'{}');syncs.push(body);return j({batch_id:'b1',applied:body.p_events.length,duplicates:0,rejected:0,results:body.p_events.map(e=>({id:e.id,status:'applied',result:{}}))});}
  if(u.searchParams.get('select')&&one)return j(null);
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
 // Starting point: diagnostic, recovery path and certainty labels.
 await nav('Starting point');
 expect('route: starting point URL', new URL(p.url()).pathname==='/learner/starting-point');
 await p.selectOption('#sp-target','q1'); await p.getByRole('button',{name:'Find my starting point'}).click(); await p.getByText('Question 1').first().waitFor({timeout:10000}).catch(()=>{});
 expect('diagnostic question shown', /Question 1/.test(await p.innerText('main')) && /x\^2 - 5x \+ 6/.test(await p.innerText('main')));
 await p.getByLabel('x = -2 or x = -3').check(); await p.getByRole('button',{name:'Next'}).click(); await p.waitForTimeout(800);
 await p.fill('#sp-numeric','-8'); await p.getByRole('button',{name:'Next'}).click(); await p.waitForTimeout(1200);
 const spt=await p.innerText('main');
 expect('answers sent as option id and number', dx.answers[0]?.p_answer==='b' && dx.answers[1]?.p_answer===-8);
 expect('recovery path shown', /We found where to start/.test(spt) && /Start here/.test(spt) && /Negative numbers on the number line/.test(spt) && /Common mix-up/.test(spt));
 expect('certainty label shown', /Not enough evidence yet/.test(spt));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/sp-desktop.png',fullPage:true});await p.setViewportSize({width:375,height:800});await p.waitForTimeout(400);await p.screenshot({path:process.env.E2E_SHOTS+'/sp-phone.png',fullPage:true});await p.setViewportSize({width:1280,height:900});}
 expect('no judgemental wording', !/\b(slow|weak learner|dull|incapable)\b/i.test(spt));
 // Signature controls after an assessment attempt.
 await nav('My learning');
 await p.getByRole('button',{name:/Continue learning|Open programme/}).first().click(); await p.waitForTimeout(1500);
 await p.getByRole('button',{name:/Save for offline/}).click(); await p.waitForTimeout(600);
 await p.getByRole('button',{name:'Practice set'}).click(); await p.waitForTimeout(1000);
 await p.getByLabel('b. -8').check(); await p.getByRole('button',{name:/Submit assessment/}).click(); await p.waitForTimeout(1500);
 let at=await p.innerText('main');
 expect('per-question feedback shown', /How each question went/.test(at) && /Not yet/.test(at) && /Integer operations/.test(at));
 expect('signature controls offered', /Why am I wrong\?/.test(at) && /Teach me from zero/.test(at) && /Explain it another way/.test(at));
 await p.getByRole('button',{name:'Why am I wrong?'}).click(); await p.waitForTimeout(1500);
 at=await p.innerText('main');
 expect('prerequisite check shows where to start', calls.some(c=>c.endsWith('/rpc/prerequisite_check_start')) && /Start here/.test(at));
 await p.getByRole('button',{name:'Show me visually'}).click(); await p.locator('.vw svg.vw-stage').waitFor({timeout:10000}).catch(()=>{});
 at=await p.innerText('main');
 expect('show me opens the approved picture at its preset and logs it', /-3 \+ 5 = 2/.test(at) && interventions.some(b=>b.p_type==='show_me_visual'&&b.p_competency==='i1'&&b.p_source==='visual:math.number_line@0.1.0'), interventions);
 expect('show me picture is labelled as not an official DBE illustration', /Not an official DBE illustration/.test(at));
 await p.getByRole('button',{name:'Explain it another way'}).click(); await p.waitForTimeout(1500);
 expect('explain another way is logged as an approach', interventions.some(b=>b.p_type==='explain_another_way'&&b.p_competency==='i1'));
 expect('explain another way opens AI with the question only', new URL(p.url()).pathname==='/learner/ai' && /Question: What is -3 - \(-5\)\?/.test(await p.inputValue('.ai-composer textarea')) && !/Test Learner|learner@test/.test(await p.inputValue('.ai-composer textarea')));
 // Offline: saved course opens without a connection; completion and practice queue and sync later.
 await nav('My learning');
 await p.context().setOffline(true); await p.waitForTimeout(300);
 await p.getByRole('button',{name:/Continue learning|Open programme/}).first().click(); await p.waitForTimeout(1500);
 let off=await p.innerText('main');
 expect('offline: saved course opens', /You are offline. Showing the copy saved/.test(off) && /Subtracting a negative/.test(off));
 await p.getByRole('button',{name:/Mark lesson complete/}).click(); await p.waitForTimeout(800);
 await nav('Memory Forge');
 off=await p.innerText('main');
 expect('offline: Memory Forge from device cache or prompt', /offline/i.test(off));
 await p.context().setOffline(false); await p.waitForTimeout(2500);
 expect('memory forge due list', /Integer operations/.test(await p.innerText('main')) && /Work out 7 - \(-2\)/.test(await p.innerText('main')));
 await p.context().setOffline(true); await p.waitForTimeout(300);
 await p.locator('.forge-card .sp-numeric input').fill('9'); await p.getByRole('button',{name:'Check'}).click(); await p.waitForTimeout(600);
 expect('offline: practice answer saved on device', /Saved on this device/.test(await p.innerText('main')) && practice.length===0);
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/forge-offline.png',fullPage:true});}
 await p.context().setOffline(false); await p.waitForTimeout(3000);
 const ev=syncs.flatMap(x=>x.p_events);
 expect('sync: queued events sent once reconnected', ev.some(e=>e.type==='lesson_progress'&&e.payload.lesson_id==='l1') && ev.some(e=>e.type==='practice_answer'&&e.payload.answer===9&&e.payload.question_id==='qf'));
 expect('sync: every event has a device-made id', ev.every(e=>/^[0-9a-f-]{36}$/.test(e.id)) && new Set(ev.map(e=>e.id)).size===ev.length);
 await p.locator('.forge-card .sp-numeric input').waitFor({timeout:5000}).catch(()=>{});
 if(await p.locator('.forge-card .sp-numeric input').count()){await p.locator('.forge-card .sp-numeric input').fill('9');await p.getByRole('button',{name:'Check'}).click(); await p.waitForTimeout(800); expect('online practice marked by server', /Correct\. Next review/.test(await p.innerText('main')) && practice.at(-1)?.p_answer===9);} else expect('online practice marked by server', false);
 await nav('Profile & settings');
 const spTxt=await p.innerText('main');
 expect('settings: data saver and saved course', /Data saver/.test(spTxt) && /Algebra recovery/.test(spTxt) && /approximate/.test(spTxt));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/settings.png',fullPage:true});await nav('Memory Forge');await p.setViewportSize({width:375,height:800});await p.waitForTimeout(500);await p.screenshot({path:process.env.E2E_SHOTS+'/forge-phone.png',fullPage:true});await p.setViewportSize({width:1280,height:900});}
 // PASS: papers, rights-aware listing, readiness, timed attempt, decoder and estimated marking.
 p.on('dialog',d=>d.accept());
 await nav('Exam practice');
 let ex=await p.innerText('main');
 expect('pass: papers listed with link-only official source', /Demo algebra paper/.test(ex) && /Open the official paper/.test(ex) && /Learnora links to it rather than copying it/.test(ex));
 await p.getByRole('button',{name:'Readiness'}).first().click(); await p.waitForTimeout(800);
 expect('pass: readiness withholds below coverage threshold', /Not enough evidence yet/.test(await p.innerText('main')) && /Not an official mark or a prediction/.test(await p.innerText('main')));
 await p.getByRole('button',{name:'Timed attempt'}).first().click(); await p.waitForTimeout(1200);
 ex=await p.innerText('main');
 expect('pass: timed attempt shows server timer and AI pause', /Time left/.test(ex) && /AI help is paused/.test(ex));
 await p.getByText('What is this question asking?').first().click();
 expect('pass: question decoder uses reviewed command words', /Work out a numerical answer/.test(await p.innerText('main')));
 await p.getByLabel('5',{exact:true}).check(); await p.getByLabel('Answer to question 2').fill('2(x+3)');
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/pass-timed.png',fullPage:true});}
 await p.getByRole('button',{name:'Submit for marking'}).click(); await p.waitForTimeout(1500);
 ex=await p.innerText('main');
 expect('pass: submit sends answers and runs the examiner', exam.body?.p_answers?.it1==='5' && exam.body?.p_answers?.it2==='2(x+3)' && exam.examined);
 expect('pass: result is labelled an estimate', /Estimated by Learnora\. Not an official mark\./.test(ex) && /5 of 5 marks marked so far/.test(ex) && /Checked by the answer checker/.test(ex));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/pass-result.png',fullPage:true});}
 // Learning Lab: rhythm without streaks, daily question with a confidence rating, maths steps, knowledge map.
 await nav('Learning Lab'); await p.waitForTimeout(1200);
 let lab=await p.innerText('main');
 expect('lab: rhythm has no streak to lose', /6/.test(lab) && /does not count streaks you can lose/.test(lab) && /Improving on/.test(lab));
 expect('lab: calibration insight shown', /When you feel sure, you are right less often/.test(lab));
 await p.locator('.confidence-picker label',{hasText:'Guessing'}).click();
 await p.locator('.sp-numeric input').first().fill('9');
 await p.getByRole('button',{name:'Check'}).click(); await p.waitForTimeout(800);
 expect('lab: daily question sends confidence and shows calibration', practice.at(-1)?.p_confidence===1 && /You were unsure but got it right/.test(await p.innerText('main')));
 await p.getByRole('tab',{name:'Maths workspace'}).click();
 await p.locator('.maths-lines').fill('2x + 3 = 11\n2x = 14\nx = 7'); await p.getByLabel(/Expected final answer/).fill('x = 4');
 await p.getByRole('button',{name:'Check my steps'}).click(); await p.waitForTimeout(300);
 lab=await p.innerText('main');
 expect('lab: maths workspace finds the first wrong step on the device', /Line 2 is the first step that does not follow/.test(lab) && /does not match the expected answer/.test(lab) && (await p.locator('.maths-steps .first-wrong').count())===1);
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/lab-maths.png',fullPage:true});}
 await p.getByRole('tab',{name:'Knowledge map'}).click(); await p.waitForTimeout(800);
 expect('lab: knowledge map draws topics and links', (await p.locator('svg.kmap rect').count())===2 && (await p.locator('svg.kmap line').count())===1 && /builds on Integer operations/.test(await p.innerText('main')));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/lab-map.png',fullPage:true});}
 await p.getByRole('tab',{name:'Revision sheet'}).click(); await p.waitForTimeout(1000);
 const topics=await p.locator('.revision-sheet-wrap .sheet-topics').innerText().catch(()=>'');
 const qs=await p.locator('.revision-sheet-wrap .sheet-questions').innerText().catch(()=>'');
 expect('sheet: lists topics still being built and due questions', /Integer operations/.test(topics) && !/Solve quadratic/.test(topics) && /Work out 7 - \(-2\)/.test(qs));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/sheet.png',fullPage:true});}
 await p.emulateMedia({media:'print'}); await p.waitForTimeout(200);
 expect('sheet: print shows only the sheet', await p.locator('.print-portal .print-sheet').isVisible() && !(await p.locator('#root').isVisible()));
 if(process.env.E2E_SHOTS){await p.pdf({path:process.env.E2E_SHOTS+'/sheet.pdf',format:'A4'});}
 await p.emulateMedia({media:'screen'});
 await nav('Opportunities'); await p.waitForTimeout(800);
 expect('navigation: a sidebar page closes the open course', !/Mark lesson complete/.test(await p.innerText('main')));
 await p.getByLabel('In your own words').fill('I want to study civil engineering and build bridges in Limpopo.');
 await p.getByLabel('Interests, separated by commas').fill('Engineering, maths');
 await p.getByLabel('New step').fill('Ask my teacher about Physical Sciences'); await p.getByRole('button',{name:'Add',exact:true}).click();
 await p.locator('.future-self').getByRole('button',{name:'Save',exact:true}).click(); await p.waitForTimeout(800);
 const fut=await p.innerText('main');
 expect('future self: saved privately with steps; shows checked records and official-page note', st.asp?.p_interests?.join()==='Engineering,maths' && st.asp?.p_steps?.[0]?.text==='Ask my teacher about Physical Sciences' && /Demo engineering bursary \(CI\)/.test(fut) && /official page/.test(fut) && /Only you can see this/.test(fut));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/future-self.png',fullPage:true});}
 await nav('Profile & settings'); await p.waitForTimeout(800);
 await p.getByLabel('Community moderation: in Learnora').click(); await p.waitForTimeout(600);
 expect('settings: notification choice saved; email delivery not claimed', notif.at(-1)?.p_category==='community' && notif.at(-1)?.p_in_app===false && /Email and push delivery are not switched on yet/.test(await p.innerText('main')));
 // Deep link: opening a URL directly lands on that page after sign-in.
 await p.goto(BASE.replace(/\/$/,'')+'/learner/plans',{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 expect('route: deep link opens Plans', new URL(p.url()).pathname==='/learner/plans' && /Credit bank/.test(await p.innerText('main')));
 await p.goto(BASE.replace(/\/$/,'')+'/admin/admin',{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 expect('route: unauthorised workspace URL falls back to own home', !new URL(p.url()).pathname.startsWith('/admin'));
 // Institution manager: roster import/export and coverage.
 st.roles=['institution']; await p.goto(BASE,{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 await p.locator('.roster-file input').setInputFiles({name:'roster.csv',mimeType:'text/csv',buffer:Buffer.from('email,role\r\na@x.co,learner\r\nb@x.co,learner\r\nA@x.co,learner\r\n')});
 await p.waitForTimeout(300);
 expect('roster: preview counts rows and skips repeats', /2 rows ready, 1 empty or repeated skipped/.test(await p.innerText('main')));
 await p.getByRole('button',{name:'Send invitations'}).click(); await p.waitForTimeout(800);
 const inst=await p.innerText('main');
 expect('roster: import sends rows; result explains accounts that do not exist yet', st.roster?.p_class==='k1' && st.roster?.p_rows?.length===2 && /No account yet/.test(inst) && /No email was sent/.test(inst));
 const [dl]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:/Export roster/}).click()]);
 const csv=require('fs').readFileSync(await dl.path(),'utf8');
 expect('roster: export has no emails and blocks spreadsheet formulas', csv.startsWith('name,role,status,added_on') && csv.includes("'=cmd|calc") && !csv.includes('@'));
 expect('coverage: small groups and revealing splits are hidden', /Fewer than 5 learners/.test(inst) && /Split hidden/.test(inst) && /7 \(58%\)/.test(inst));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/institution.png',fullPage:true});}
 // Platform administrator: opportunity curation needs a different checker and a note.
 st.roles=['platform_admin']; await p.goto(BASE,{waitUntil:'networkidle'}); await p.waitForTimeout(4200);
 const adm=await p.innerText('main');
 expect('curation: drafts flagged and not visible to learners', /Demo maths bursary \(CI\)/.test(adm) && /Deadline within 14 days/.test(adm) && /not visible to learners/.test(adm));
 await p.getByLabel('What you checked on the official page').fill('Title and closing date match the provider page');
 await p.getByRole('button',{name:'Checked: publish'}).click(); await p.waitForTimeout(800);
 expect('curation: publish sends the check note', st.verify?.p_decision==='publish' && /closing date/.test(st.verify?.p_checked||''));
 if(process.env.E2E_SHOTS){await p.screenshot({path:process.env.E2E_SHOTS+'/curation.png',fullPage:true});}
 // Shared device: names remembered, never passwords; switching clears the password field.
 const c2=await b.newContext({viewport:{width:1280,height:900}}); const d=await c2.newPage(); d.on('pageerror',e=>errors.push(e.message));
 await d.addInitScript(()=>sessionStorage.setItem('learnora-intro-seen','1'));
 await d.route('**/*.supabase.co/**',async route=>{const path=new URL(route.request().url()).pathname;const j=(x,s=200)=>route.fulfill({status:s,contentType:'application/json',body:JSON.stringify(x)});
  if(path.includes('/auth/v1/token'))return j(session); if(path.includes('/auth/v1/logout'))return route.fulfill({status:204,body:''});
  if(path.includes('/auth/v1/user'))return j(session.user); if(path.endsWith('/user_roles'))return j([{role:'learner',status:'active'}]);
  const one=route.request().headers()['accept']?.includes('vnd.pgrst.object'); return j(one?null:[]);});
 await d.goto(BASE,{waitUntil:'networkidle'}); await d.waitForTimeout(5500);
 await d.locator('.public-signin').first().click(); await d.waitForTimeout(500);
 if(await d.getByRole('button',{name:/Already have an account/}).isVisible().catch(()=>false))await d.getByRole('button',{name:/Already have an account/}).click();
 await d.getByLabel('Email address or learner username').fill('learner@test.invalid'); await d.getByLabel('Password',{exact:true}).fill('correct-horse-9');
 await d.getByLabel(/Remember my name on this shared device/).check();
 await d.locator('.auth-modal form button.full').click(); await d.waitForTimeout(3500);
 const stored=await d.evaluate(()=>localStorage.getItem('learnora.device-profiles.v1')||'');
 expect('device: name remembered, password not stored', stored.includes('learner@test.invalid') && !stored.includes('correct-horse'));
 await d.getByRole('button',{name:'Switch person'}).click(); await d.waitForTimeout(1500);
 const modal=await d.locator('.auth-modal').innerText();
 expect('device: switch signs out and offers remembered names with an empty password', /ON THIS DEVICE/.test(modal) && /le•••@test.invalid/.test(modal) && (await d.getByLabel('Password',{exact:true}).inputValue())==='' && !(await d.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith('sb-')&&k.endsWith('-auth-token')))));
 if(process.env.E2E_SHOTS){await d.screenshot({path:process.env.E2E_SHOTS+'/device-switch.png'});}
 await c2.close();
 expect('no page errors', errors.length === 0); if (errors.length) console.log(errors); await b.close(); process.exit(failed ? 1 : 0);
})();
