-- Adaptive core behaviour: assessment evidence, Prerequisite Detective,
-- Memory Forge, transfer practice, intervention outcomes, offline sync,
-- class insights, the parent Coach Card and the reviewed glossary.
-- CI-only demonstration data, rolled back. NOT curriculum content.
begin;
do $t$
declare
  v_admin uuid := gen_random_uuid(); v_reviewer uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid();
  v_learner uuid := gen_random_uuid(); v_other uuid := gen_random_uuid(); v_parent uuid := gen_random_uuid();
  v_stranger_parent uuid := gen_random_uuid();
  v_fw uuid; v_academy uuid; v_course uuid; v_practice uuid; v_summative uuid; v_module uuid; v_lesson uuid;
  v_org uuid; v_class uuid;
  c_a uuid; c_b uuid; c_c uuid; c_d uuid; v_mis uuid;
  q_a uuid; q_a2 uuid; q_b uuid; q_c uuid; q_d uuid; q_s uuid;
  r jsonb; v_attempt uuid; v_session uuid; v_term uuid; e1 uuid := gen_random_uuid(); i int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_admin,'ac-a@test.invalid','{"display_name":"A","date_of_birth":"1980-01-01"}'),
    (v_reviewer,'ac-r@test.invalid','{"display_name":"R","date_of_birth":"1980-01-01"}'),
    (v_edu,'ac-e@test.invalid','{"display_name":"E","date_of_birth":"1980-01-01"}'),
    (v_learner,'ac-l@test.invalid','{"display_name":"Thandi Demo","date_of_birth":"2010-01-01"}'),
    (v_other,'ac-o@test.invalid','{"display_name":"O","date_of_birth":"2010-01-01"}'),
    (v_parent,'ac-p@test.invalid','{"display_name":"P","date_of_birth":"1980-01-01"}'),
    (v_stranger_parent,'ac-s@test.invalid','{"display_name":"S","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_admin,'A'),(v_reviewer,'R'),(v_edu,'E'),(v_learner,'Thandi Demo'),
    (v_other,'O'),(v_parent,'P'),(v_stranger_parent,'S') on conflict (id) do update set display_name=excluded.display_name;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_admin,'academic_reviewer',array['curriculum:import','curriculum:review','glossary:edit'],'active'),
    (v_reviewer,'academic_reviewer',array['glossary:review'],'active');

  -- Demo graph: A needs B and C; B needs D. ------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  r := public.import_competency_framework(jsonb_build_object('code','demo-ac-'||substr(md5(random()::text),1,6),'name','Adaptive demo (CI only)',
    'source', jsonb_build_object('title','CI demonstration data, not a curriculum'),
    'competencies', jsonb_build_array(
      jsonb_build_object('code','A','title','Topic A','prerequisites',jsonb_build_array('B','C'),'sort_order',4,
        'misconceptions', jsonb_build_array(jsonb_build_object('title','Demo misconception on A','diagnostic_hint','Demo hint'))),
      jsonb_build_object('code','B','title','Topic B','prerequisites',jsonb_build_array('D'),'sort_order',2),
      jsonb_build_object('code','C','title','Topic C','sort_order',3),
      jsonb_build_object('code','D','title','Topic D','sort_order',1))));
  v_fw := (r->>'framework_id')::uuid;
  perform public.review_competency_framework(v_fw,'publish','CI');
  select id into c_a from public.competencies where framework_id=v_fw and code='A';
  select id into c_b from public.competencies where framework_id=v_fw and code='B';
  select id into c_c from public.competencies where framework_id=v_fw and code='C';
  select id into c_d from public.competencies where framework_id=v_fw and code='D';
  select id into v_mis from public.misconceptions where competency_id=c_a;

  -- Course with a practice bank and a summative test --------------------------
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','pending') on conflict do nothing;
  insert into public.educator_profiles(user_id,verification_status) values (v_edu,'verified') on conflict (user_id) do update set verification_status='verified';
  update public.user_roles set status='active' where user_id=v_edu and role='educator';
  insert into public.academies(id,name,slug,owner_user_id,status) values (gen_random_uuid(),'AC Academy','ac-academy-'||substr(md5(random()::text),1,8),v_edu,'published') returning id into v_academy;
  insert into public.courses(id,academy_id,title,slug,created_by,access_type,publication_status)
  values (gen_random_uuid(),v_academy,'Adaptive demo','ac-'||substr(md5(random()::text),1,8),v_edu,'free','published') returning id into v_course;
  insert into public.course_modules(course_id,title,position) values (v_course,'M',0) returning id into v_module;
  insert into public.lessons(module_id,title,position) values (v_module,'Lesson on A',0) returning id into v_lesson;
  insert into public.assessments(course_id,created_by,title,assessment_type,publication_status) values (v_course,v_edu,'Practice','practice','published') returning id into v_practice;
  insert into public.assessments(course_id,created_by,title,assessment_type,publication_status) values (v_course,v_edu,'Test','summative','published') returning id into v_summative;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_practice,'multiple_choice','Demo A','["1","2","3"]',1,0) returning id into q_a;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_practice,'multiple_choice','Demo A2','["1","2","3"]',1,1) returning id into q_a2;
  insert into public.assessment_questions(assessment_id,question_type,prompt,points,position) values (v_practice,'numeric','Demo B',1,2) returning id into q_b;
  insert into public.assessment_questions(assessment_id,question_type,prompt,points,position) values (v_practice,'numeric','Demo C',1,3) returning id into q_c;
  insert into public.assessment_questions(assessment_id,question_type,prompt,points,position) values (v_practice,'numeric','Demo D',1,4) returning id into q_d;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_summative,'multiple_choice','Graded A','["1","2","3"]',1,0) returning id into q_s;
  insert into public.assessment_question_keys(question_id,correct_answer) values
    (q_a,'"2"'),(q_a2,'"3"'),(q_b,'4'),(q_c,'5'),(q_d,'6'),(q_s,'"1"');
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  perform public.set_question_competencies(q_a, jsonb_build_array(jsonb_build_object('competency_id',c_a)));
  perform public.set_question_competencies(q_a2, jsonb_build_array(jsonb_build_object('competency_id',c_a)));
  perform public.set_question_competencies(q_b, jsonb_build_array(jsonb_build_object('competency_id',c_b)));
  perform public.set_question_competencies(q_c, jsonb_build_array(jsonb_build_object('competency_id',c_c)));
  perform public.set_question_competencies(q_d, jsonb_build_array(jsonb_build_object('competency_id',c_d)));
  perform public.set_question_competencies(q_s, jsonb_build_array(jsonb_build_object('competency_id',c_a)));
  perform public.set_question_misconception(q_a, '"3"', v_mis);
  insert into public.enrolments(course_id,learner_id,status,source) values (v_course,v_learner,'active','self_service');

  -- 1. Assessment attempt -> per-topic evidence, misconception, review schedule
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.submit_assessment_attempt(v_practice, jsonb_build_object(q_a::text,'3', q_b::text,4, q_c::text,5, q_d::text,6));
  v_attempt := (r->>'attempt_id')::uuid;
  assert (select count(*) from public.learner_competency_evidence where assessment_attempt_id=v_attempt)=4, 'four topic evidence rows';
  assert (select score_value from public.learner_competency_evidence where assessment_attempt_id=v_attempt and competency_id=c_a)=0, 'A: both A questions not correct (A2 unanswered)';
  assert (select score_value from public.learner_competency_evidence where assessment_attempt_id=v_attempt and competency_id=c_b)=100, 'B correct';
  assert exists (select 1 from public.learner_misconceptions where learner_user_id=v_learner and misconception_id=v_mis and resolved_at is null), 'misconception from attempt';
  assert (select count(*) from public.review_schedule where learner_user_id=v_learner)=3, 'B, C, D scheduled; A not yet';
  assert not exists (select 1 from public.review_schedule where learner_user_id=v_learner and competency_id=c_a), 'A not scheduled';

  r := public.attempt_question_results(v_attempt);
  assert (select (x->>'correct')::boolean from jsonb_array_elements(r->'questions') x where x->>'question_id'=q_a::text)=false, 'A wrong in results';
  assert (select (x->>'correct')::boolean from jsonb_array_elements(r->'questions') x where x->>'question_id'=q_b::text)=true, 'B right in results';
  assert r::text not like '%correct_answer%', 'no key in results';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform public.attempt_question_results(v_attempt);
    raise exception 'another learner should not see results';
  exception when insufficient_privilege then null; end;

  -- 2. Prerequisite Detective: prerequisites secure -> gap is in A itself ----
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.prerequisite_check_start(q_a);
  v_session := (r->>'session_id')::uuid;
  assert r->>'status'='in_progress' and r->>'topic' in ('Topic B','Topic C'), 'first probe is a prerequisite: '||r::text;
  i := 0;
  while r->>'status'='in_progress' loop
    i := i + 1; assert i <= 3, 'at most 3 items';
    r := public.diagnostic_answer(v_session, (select correct_answer from public.assessment_question_keys where question_id=(r #>> '{question,id}')::uuid));
  end loop;
  r := public.diagnostic_result(v_session);
  assert r->>'mode'='prerequisite_check' and (r->>'items_asked')::int=2, 'two prerequisites checked: '||r::text;
  assert r->>'summary' like '%look secure, so the gap is in Topic A itself%', 'gap in A: '||r::text;
  assert (r->'steps'->0->>'code')='A' and jsonb_array_length(r->'steps')=1, 'one step, A: '||r::text;
  assert jsonb_array_length(r->'steps'->0->'misconceptions')=1, 'misconception shown on A step';
  assert (select count(*) from jsonb_array_elements(r->'checked'))=2, 'checked list excludes the target';
  assert exists (select 1 from public.teaching_interventions where learner_user_id=v_learner and intervention_type='prerequisite_check' and competency_id=c_a), 'intervention logged';

  -- Prerequisite B wrong -> D checked -> break point B; path B then A.
  r := public.prerequisite_check_start(q_a);
  v_session := (r->>'session_id')::uuid;
  while r->>'status'='in_progress' loop
    if r->>'topic'='Topic B' then r := public.diagnostic_answer(v_session, '999');
    else r := public.diagnostic_answer(v_session, (select correct_answer from public.assessment_question_keys where question_id=(r #>> '{question,id}')::uuid)); end if;
  end loop;
  r := public.diagnostic_result(v_session);
  assert (r->>'items_asked')::int=3, 'B, C, D asked: '||r::text;
  assert (select break_points from public.diagnostic_sessions where id=v_session)=array[c_b], 'break point B';
  assert r->>'summary' like 'An earlier topic needs strengthening before Topic A%', 'summary: '||r::text;
  assert (select string_agg(x->>'code', '>' order by o) from jsonb_array_elements(r->'steps') with ordinality t(x,o))='B>A', 'path B>A: '||r::text;
  assert r::text not like '%slow%' and r::text not like '%weak learner%' and r::text not like '%dull%', 'no labelling';

  -- Questions from summative assessments never enter practice or diagnostics.
  assert private.practice_question_eligible(v_learner, q_s)=false, 'summative excluded';
  begin
    perform public.practice_answer(c_a, q_s, '"1"');
    raise exception 'practising a summative question should fail';
  exception when insufficient_privilege then null; end;

  -- 3. Memory Forge ---------------------------------------------------------
  update public.review_schedule set due_on=current_date, last_reviewed_on=current_date-1, repetitions=1, interval_days=1
   where learner_user_id=v_learner and competency_id=c_d;
  r := public.memory_forge_due();
  assert (r->>'due_count')::int>=1, 'something due: '||r::text;
  assert (select x #>> '{question,id}' from jsonb_array_elements(r->'due') x where x->>'competency_id'=c_d::text)=q_d::text, 'D question offered';
  assert r::text not like '%correct_answer%', 'no key in due list';
  r := public.practice_answer(c_d, q_d, '6');
  assert (r->>'correct')::boolean, 'retrieval correct';
  select to_jsonb(s) into r from public.review_schedule s where learner_user_id=v_learner and competency_id=c_d;
  assert (r->>'repetitions')::int=2 and (r->>'interval_days')::int=3, 'second review in 3 days: '||r::text;
  update public.review_schedule set last_reviewed_on=current_date-1 where learner_user_id=v_learner and competency_id=c_d;
  r := public.practice_answer(c_d, q_d, '7');
  assert not (r->>'correct')::boolean, 'retrieval wrong';
  select to_jsonb(s) into r from public.review_schedule s where learner_user_id=v_learner and competency_id=c_d;
  assert (r->>'repetitions')::int=0 and (r->>'interval_days')::int=1 and (r->>'ease')::numeric=2.4, 'reset after a miss: '||r::text;

  -- 4. Transfer problem and intervention outcome ------------------------------
  update public.teaching_interventions set started_at=now()-interval '1 hour' where learner_user_id=v_learner;
  r := public.practice_question(c_a, 'transfer');
  assert r #>> '{question,id}' = q_a2::text, 'fresh, unseen A question: '||r::text;
  r := public.practice_answer(c_a, q_a2, '"3"', 'transfer');
  assert (r->>'correct')::boolean, 'transfer correct';
  assert exists (select 1 from public.learner_misconceptions where learner_user_id=v_learner and misconception_id=v_mis and resolved_at is not null), 'misconception resolved';
  assert (select count(*) from public.teaching_interventions where learner_user_id=v_learner and competency_id=c_a and outcome='helped')=2, 'both A checks measured as helped';
  r := public.practice_question(c_a, 'transfer');
  assert r->'question'='null'::jsonb and r->>'message' like '%already answered every%', 'no fresh question left: '||r::text;
  r := public.my_intervention_summary(c_a);
  assert r->>'best_so_far'='prerequisite_check', 'best so far: '||r::text;

  -- 8. Offline sync ---------------------------------------------------------
  r := public.sync_submit('device-test-0001', jsonb_build_array(
    jsonb_build_object('id',e1,'type','practice_answer','occurred_at',(now()-interval '2 days')::text,
                       'payload',jsonb_build_object('competency_id',c_c,'question_id',q_c,'answer',5)),
    jsonb_build_object('id',gen_random_uuid(),'type','lesson_progress','occurred_at',now()::text,
                       'payload',jsonb_build_object('lesson_id',v_lesson,'progress_percent',100)),
    jsonb_build_object('id',gen_random_uuid(),'type','teleport','occurred_at',now()::text,'payload','{}'::jsonb),
    jsonb_build_object('id',gen_random_uuid(),'type','practice_answer','occurred_at',(now()-interval '60 days')::text,
                       'payload',jsonb_build_object('competency_id',c_c,'question_id',q_c,'answer',5)),
    jsonb_build_object('id','not-a-uuid','type','lesson_progress')));
  assert (r->>'applied')::int=2 and (r->>'rejected')::int=3 and (r->>'duplicates')::int=0, 'first batch: '||r::text;
  assert (select created_at::date from public.learner_competency_evidence where evidence_reference='event:'||e1)=(now()-interval '2 days')::date, 'offline answer keeps its time';
  assert (select status from public.learning_progress where learner_id=v_learner and lesson_id=v_lesson)='completed', 'lesson progress applied';
  r := public.sync_submit('device-test-0001', jsonb_build_array(
    jsonb_build_object('id',e1,'type','practice_answer','occurred_at',(now()-interval '2 days')::text,
                       'payload',jsonb_build_object('competency_id',c_c,'question_id',q_c,'answer',5))));
  assert (r->>'duplicates')::int=1 and (r->>'applied')::int=0, 'resend is a duplicate: '||r::text;
  assert (select count(*) from public.learner_competency_evidence where evidence_reference='event:'||e1)=1, 'applied once';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  r := public.sync_submit('device-other-0001', jsonb_build_array(jsonb_build_object('id',e1,'type','practice_answer','payload','{}'::jsonb)));
  assert (r->>'rejected')::int=1, 'another account cannot reuse an event id: '||r::text;

  -- 5. Class insights ---------------------------------------------------------
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'AC School','ac-school-'||substr(md5(random()::text),1,8),'school',v_edu,'active') returning id into v_org;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Demo class',v_edu) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values
    (v_class,v_edu,'educator','active',v_edu),(v_class,v_learner,'learner','active',v_edu);
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform public.class_mastery_insights(v_class);
    raise exception 'non-staff should not see insights';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  r := public.class_mastery_insights(v_class);
  assert (r->>'class_size')::int=1 and (r->>'learners_with_evidence')::int=1, 'class counts: '||r::text;
  assert (select count(*) from jsonb_array_elements(r->'topics'))=4, 'four topics: '||r::text;
  assert (select count(*) from jsonb_array_elements(r->'start_here') x where x->>'start_with' in ('Topic A','Topic B'))=1, 'start here: '||r::text;

  -- 6. Coach Card -----------------------------------------------------------
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,consent_scopes,consent_version,verified_by,verified_at,learner_consent_status,learner_consent_at,learner_consent_version)
    values (v_parent,v_learner,'parent','active',array['learning_progress'],'v1',v_edu,now(),'approved',now(),'v1');
  perform set_config('request.jwt.claim.sub', v_stranger_parent::text, true);
  begin
    perform public.guardian_coach_card(v_learner);
    raise exception 'unconnected adult should not see the card';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_parent::text, true);
  r := public.guardian_coach_card(v_learner);
  assert r->>'learner_name'='Thandi', 'first name only: '||r::text;
  assert jsonb_array_length(r->'tips')>=1 and (r->'focus'->0->>'topic') in ('Topic A','Topic B'), 'tips and focus: '||r::text;
  assert r::text not like '%\%%' and r::text not like '%score%', 'no marks on the card: '||r::text;
  assert r::text not like '%slow%' and r::text not like '%lazy%', 'no labelling';

  -- 7. Glossary review gate --------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  begin
    perform public.upsert_glossary_term(jsonb_build_object('concept_key','demo.term','language_code','ts','term','demo-term'));
    raise exception 'home-language term without a source should fail';
  exception when invalid_parameter_value then null; end;
  v_term := public.upsert_glossary_term(jsonb_build_object('concept_key','demo.term','language_code','ts','term','demo-term (CI placeholder)','source_note','CI test only'));
  begin
    perform public.review_glossary_term(v_term,'approve');
    raise exception 'author without review permission should fail';
  exception when insufficient_privilege then null; end;
  update public.platform_administrators set permissions = permissions || array['glossary:review'] where user_id=v_admin;
  begin
    perform public.review_glossary_term(v_term,'approve');
    raise exception 'author cannot approve own term';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.glossary_terms where id=v_term)=0, 'draft invisible to learners';
  reset role;
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  assert public.review_glossary_term(v_term,'approve')='reviewed', 'second person approves';
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.glossary_terms where id=v_term)=1, 'reviewed term visible';
  -- RLS on the new learner tables
  assert (select count(*) from public.review_schedule)=(select count(*) from public.review_schedule where learner_user_id=v_learner), 'own schedule only';
  assert (select count(*) from public.teaching_interventions where learner_user_id<>v_learner)=0, 'own interventions only';
  assert (select count(*) from public.device_sync_events where learner_user_id<>v_learner)=0, 'own sync events only';
  reset role;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.review_schedule where learner_user_id=v_learner)=0, 'others cannot read the schedule';
  reset role;
  perform set_config('request.jwt.claim.sub', v_parent::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.review_schedule where learner_user_id=v_learner)>0, 'guardian with consent can read the schedule';
  reset role;
  raise notice 'adaptive core behaviour passed';
end $t$;
rollback;
