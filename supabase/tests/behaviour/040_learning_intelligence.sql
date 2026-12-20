-- Learning intelligence behaviour: mastery rules, risk signals, access. CI-only, rolled back.
begin;
do $t$
declare
  v_learner uuid := gen_random_uuid(); v_parent uuid := gen_random_uuid(); v_stranger uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid();
  v_fw uuid; v_comp uuid; v_academy uuid; v_course uuid; v_assessment uuid; r jsonb; i int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_learner,'li-l@test.invalid','{"display_name":"L","date_of_birth":"2009-01-01"}'),
    (v_parent,'li-p@test.invalid','{"display_name":"P","date_of_birth":"1980-01-01"}'),
    (v_stranger,'li-s@test.invalid','{"display_name":"S","date_of_birth":"1980-01-01"}'),
    (v_edu,'li-e@test.invalid','{"display_name":"E","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_learner,'L'),(v_parent,'P'),(v_stranger,'S'),(v_edu,'E') on conflict (id) do nothing;
  insert into public.user_roles(user_id,role,status) values (v_learner,'learner','active'),(v_parent,'parent_guardian','active') on conflict (user_id,role) do update set status='active';

  -- Mastery ------------------------------------------------------------------
  insert into public.competency_frameworks(code,name,status,source_title,reviewed_at) values ('test-fw-'||substr(md5(random()::text),1,6),'Test','published','CI test source',now()) returning id into v_fw;
  insert into public.competencies(framework_id,code,title) values (v_fw,'M12.1','Functions and graphs') returning id into v_comp;
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,created_at) values (v_learner,v_comp,'project',30,'percent',now()-interval '3 days');
  assert (select mastery_state from public.learner_competency_mastery where learner_user_id=v_learner and competency_id=v_comp)='introduced', 'one low score = introduced';
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,created_at) values (v_learner,v_comp,'project',16,'20',now()-interval '2 days');
  -- weighted (newest x5, older x4): (0.8*5+0.3*4)/9 = 58% -> developing
  assert (select mastery_state from public.learner_competency_mastery where learner_user_id=v_learner and competency_id=v_comp)='developing', 'weighted 58% = developing';
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,created_at) values (v_learner,v_comp,'project',90,null,now()-interval '1 day');
  -- (0.9*5+0.8*4+0.3*3)/12 = 72% -> demonstrated
  assert (select mastery_state from public.learner_competency_mastery where learner_user_id=v_learner and competency_id=v_comp)='demonstrated', '72% = demonstrated';
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale) values (v_learner,v_comp,'practical',95,'percent');
  -- (0.95*5+0.9*4+0.8*3+0.3*2)/14 = 81%, latest 95% -> mastered
  select to_jsonb(m) into r from public.learner_competency_mastery m where learner_user_id=v_learner and competency_id=v_comp;
  assert r->>'mastery_state'='mastered', 'mastered: '||r;
  assert (r->>'evidence_count')::int=4 and r->>'evaluator_version'='rules-v2' and r->>'rationale' like '%81%%', 'explained: '||r;
  -- Rejected evidence is ignored.
  update public.learner_competency_evidence set verification_status='rejected' where learner_user_id=v_learner and score_value=95;
  assert (select mastery_state from public.learner_competency_mastery where learner_user_id=v_learner and competency_id=v_comp)='demonstrated', 'rejected evidence ignored';

  -- Risk signals -----------------------------------------------------------
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','pending') on conflict do nothing;
  insert into public.educator_profiles(user_id,verification_status) values (v_edu,'verified') on conflict (user_id) do update set verification_status='verified';
  update public.user_roles set status='active' where user_id=v_edu and role='educator';
  insert into public.academies(id,name,slug,owner_user_id,status) values (gen_random_uuid(),'LI Academy','li-academy-'||substr(md5(random()::text),1,8),v_edu,'published') returning id into v_academy;
  insert into public.courses(id,academy_id,title,slug,created_by,access_type,publication_status) values (gen_random_uuid(),v_academy,'Maths','li-maths-'||substr(md5(random()::text),1,8),v_edu,'free','draft') returning id into v_course;
  insert into public.enrolments(course_id,learner_id,status,source,enrolled_at) values (v_course,v_learner,'active','self_service',now()-interval '20 days');
  insert into public.assessments(course_id,created_by,title) values (v_course,v_edu,'Test') returning id into v_assessment;
  insert into public.assessment_questions(assessment_id,question_type,prompt,points,position) values (v_assessment,'short_answer','Q',20,0);
  for i in 1..3 loop
    insert into public.assessment_attempts(assessment_id,learner_id,attempt_number,status,score,submitted_at,graded_at) values (v_assessment,v_learner,i,'graded',7,now()-make_interval(days=>10-i),now()-make_interval(days=>10-i));
  end loop;

  -- Stranger: refused. Learner: sees signals.
  perform set_config('request.jwt.claim.sub', v_stranger::text, true);
  assert public.learner_risk_overview(v_learner)->>'reason'='not_authorised', 'stranger refused';
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.learner_risk_overview(v_learner);
  assert (r->>'allowed')::boolean and r->>'capacity'='learner', 'learner allowed: '||r;
  assert exists(select 1 from jsonb_array_elements(r->'signals') x where x->>'type'='inactivity' and x->>'severity'='medium'), 'inactivity 20 days: '||r;
  assert exists(select 1 from jsonb_array_elements(r->'signals') x where x->>'type'='low_scores' and x->>'explanation' like '%35%%'), 'low scores 7/20=35%: '||r;
  assert r->>'note' like '%not judgements%';

  -- Activity resolves the inactivity signal on the next computation.
  update public.enrolments set enrolled_at=now() where learner_id=v_learner;
  r := public.learner_risk_overview(v_learner);
  assert not exists(select 1 from jsonb_array_elements(r->'signals') x where x->>'type'='inactivity'), 'inactivity resolved: '||r;
  assert (select status from public.learner_risk_signals where learner_user_id=v_learner and signal_type='inactivity')='resolved';

  -- Guardian: consented but on the free plan -> not_in_plan; Family Plus -> allowed.
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,consent_scopes,consent_version,verified_by,verified_at,learner_consent_status,learner_consent_at,learner_consent_version)
    values (v_parent,v_learner,'parent','active',array['learning_progress'],'v1',v_edu,now(),'approved',now(),'v1');
  perform set_config('request.jwt.claim.sub', v_parent::text, true);
  r := public.learner_risk_overview(v_learner);
  assert r->>'reason'='not_in_plan' and r->'upgrade_plans' ? 'parent_family_plus_monthly', 'guardian needs Family Plus: '||r;
  insert into public.billing_subscriptions(user_id,plan_code,provider,status,amount_minor,currency,current_period_start,current_period_end)
    values (v_parent,'parent_family_plus_monthly','payfast','active',17900,'ZAR',now(),now()+interval '30 days');
  r := public.learner_risk_overview(v_learner);
  assert (r->>'allowed')::boolean and r->>'capacity'='guardian', 'guardian with plan: '||r;
  perform public.acknowledge_risk_signal((r->'signals'->0->>'id')::uuid);
  assert (select status from public.learner_risk_signals where id=(r->'signals'->0->>'id')::uuid)='acknowledged';

  -- Study focus returns topic names only.
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.my_study_focus();
  assert r->'strong_topics' ? 'Functions and graphs' and r->'active_courses' ? 'Maths', 'study focus: '||r;
  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'learning intelligence behaviour tests passed';
end
$t$;
rollback;
