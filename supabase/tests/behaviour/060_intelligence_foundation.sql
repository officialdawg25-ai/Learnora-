-- Intelligence foundation behaviour: curriculum import and review, question
-- tagging, the adaptive diagnostic, misconceptions, recovery path, certainty
-- labels and access rules. CI-only demonstration data, rolled back.
--
-- The demo graph mirrors the blueprint's illustrative quadratics example. It
-- is NOT curriculum content: real frameworks must cite their source document.
begin;
do $t$
declare
  v_admin uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid(); v_parent uuid := gen_random_uuid();
  v_fw uuid; v_academy uuid; v_course uuid; v_assessment uuid; v_lesson uuid; v_module uuid;
  v_quad uuid; v_fact uuid; v_manip uuid; v_dist uuid; v_int uuid; v_frac uuid; v_subst uuid; v_mis uuid;
  q record; v_qid jsonb := '{}'::jsonb; r jsonb; v_session uuid; v_steps jsonb; i int; v_failed boolean;
  v_payload jsonb;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_admin,'if-a@test.invalid','{"display_name":"A","date_of_birth":"1980-01-01"}'),
    (v_edu,'if-e@test.invalid','{"display_name":"E","date_of_birth":"1980-01-01"}'),
    (v_learner,'if-l@test.invalid','{"display_name":"L","date_of_birth":"2010-01-01"}'),
    (v_other,'if-o@test.invalid','{"display_name":"O","date_of_birth":"2010-01-01"}'),
    (v_parent,'if-p@test.invalid','{"display_name":"P","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_admin,'A'),(v_edu,'E'),(v_learner,'L'),(v_other,'O'),(v_parent,'P') on conflict (id) do nothing;

  -- Import needs permission -----------------------------------------------
  v_payload := jsonb_build_object('code','demo-alg-'||substr(md5(random()::text),1,6),'name','Demo algebra (CI only)',
    'subject','Mathematics','education_level','Demo','version_label','ci',
    'source', jsonb_build_object('title','CI demonstration data, not a curriculum'),
    'competencies', jsonb_build_array(
      jsonb_build_object('code','QUAD','title','Solve quadratic equations','prerequisites',jsonb_build_array('FACT','MANIP','SUBST'),'sort_order',7),
      jsonb_build_object('code','FACT','title','Factorise trinomials','prerequisites',jsonb_build_array('DIST'),'sort_order',6),
      jsonb_build_object('code','MANIP','title','Manipulate equations','prerequisites',jsonb_build_array('INT','FRAC'),'sort_order',5),
      jsonb_build_object('code','DIST','title','Distributive law and expansion','prerequisites',jsonb_build_array('INT'),'sort_order',4),
      jsonb_build_object('code','INT','title','Integer operations incl. negatives','sort_order',1,
        'misconceptions', jsonb_build_array(jsonb_build_object('title','Subtracting a negative makes it smaller','diagnostic_hint','Check what -3 - (-5) means on a number line.'))),
      jsonb_build_object('code','FRAC','title','Fraction operations','sort_order',2),
      jsonb_build_object('code','SUBST','title','Substitution','sort_order',3)));
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  begin
    perform public.import_competency_framework(v_payload);
    raise exception 'educator import should fail';
  exception when insufficient_privilege then null; end;

  insert into public.platform_administrators(user_id,role,permissions,status)
  values (v_admin,'academic_reviewer',array['curriculum:import','curriculum:review'],'active');
  perform set_config('request.jwt.claim.sub', v_admin::text, true);

  -- Uncited and cyclic imports are refused.
  begin
    perform public.import_competency_framework(v_payload - 'source');
    raise exception 'uncited import should fail';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.import_competency_framework(jsonb_set(v_payload, '{competencies,4,prerequisites}', '["QUAD"]'));
    raise exception 'cyclic import should fail';
  exception when invalid_parameter_value then
    assert sqlerrm like '%cycle%', 'cycle message: '||sqlerrm;
  end;

  r := public.import_competency_framework(v_payload);
  v_fw := (r->>'framework_id')::uuid;
  assert r->>'status'='draft' and (r->>'competencies')::int=7, 'imported draft: '||r;
  assert (select count(*) from public.competency_prerequisites p join public.competencies c on c.id=p.competency_id where c.framework_id=v_fw)=7, 'prerequisite edges';
  select id into v_quad from public.competencies where framework_id=v_fw and code='QUAD';
  select id into v_fact from public.competencies where framework_id=v_fw and code='FACT';
  select id into v_manip from public.competencies where framework_id=v_fw and code='MANIP';
  select id into v_dist from public.competencies where framework_id=v_fw and code='DIST';
  select id into v_int from public.competencies where framework_id=v_fw and code='INT';
  select id into v_frac from public.competencies where framework_id=v_fw and code='FRAC';
  select id into v_subst from public.competencies where framework_id=v_fw and code='SUBST';
  select id into v_mis from public.misconceptions where competency_id=v_int;
  assert v_mis is not null, 'misconception imported';
  assert (select count(*) from jsonb_array_elements(public.list_competency_frameworks_for_review()) x where x->>'id'=v_fw::text and (x->>'competencies')::int=7)=1, 'listed for review';

  -- Draft frameworks are invisible to learners.
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  begin
    perform public.diagnostic_start(v_quad);
    raise exception 'draft topic should not be available';
  exception when insufficient_privilege then null; end;

  -- Publish (direct insert of a published uncited platform framework is blocked by a constraint).
  begin
    insert into public.competency_frameworks(code,name,status) values ('uncited-'||substr(md5(random()::text),1,6),'X','published');
    raise exception 'uncited published framework should be rejected';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  begin
    perform public.review_competency_framework(v_fw,'return_to_draft',null);
    raise exception 'return without notes should fail';
  exception when invalid_parameter_value then null; end;
  r := public.review_competency_framework(v_fw,'publish','Checked against CI demo spec');
  assert r->>'status'='published', 'published';
  assert (select reviewed_by from public.competency_frameworks where id=v_fw)=v_admin, 'reviewer recorded';
  assert (select count(*) from public.audit_events where resource_id=v_fw and action in ('curriculum.imported','curriculum.publish'))=2, 'audited';
  begin
    perform public.import_competency_framework(v_payload);
    raise exception 're-import of published should fail';
  exception when raise_exception then
    assert sqlerrm like '%only drafts%', 'reimport msg: '||sqlerrm;
  end;

  -- Content: a free published course with tagged diagnostic questions -------
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','pending') on conflict do nothing;
  insert into public.educator_profiles(user_id,verification_status) values (v_edu,'verified') on conflict (user_id) do update set verification_status='verified';
  update public.user_roles set status='active' where user_id=v_edu and role='educator';
  insert into public.academies(id,name,slug,owner_user_id,status) values (gen_random_uuid(),'IF Academy','if-academy-'||substr(md5(random()::text),1,8),v_edu,'published') returning id into v_academy;
  insert into public.courses(id,academy_id,title,slug,created_by,access_type,publication_status)
  values (gen_random_uuid(),v_academy,'Algebra recovery','if-alg-'||substr(md5(random()::text),1,8),v_edu,'free','published') returning id into v_course;
  insert into public.course_modules(course_id,title,position) values (v_course,'Foundations',0) returning id into v_module;
  insert into public.lessons(module_id,title,position) values (v_module,'Negative numbers on the number line',0) returning id into v_lesson;
  insert into public.learning_objectives(course_id,lesson_id,title,position) values (v_course,v_lesson,'Use negatives',0);
  insert into public.assessments(course_id,created_by,title,assessment_type,publication_status) values (v_course,v_edu,'Diagnostic bank','diagnostic','published') returning id into v_assessment;
  i := 0;
  for q in select * from (values ('QUAD','2'),('FACT','3'),('MANIP','4'),('DIST','5'),('INT','2'),('FRAC','7'),('SUBST','9')) t(code,ans) loop
    with ins as (insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position)
                 values (v_assessment,'multiple_choice','Demo question for '||q.code,'["2","3","4","5","7","9","-8"]',1,i) returning id)
    select v_qid || jsonb_build_object(q.code, ins.id) into v_qid from ins;
    insert into public.assessment_question_keys(question_id,correct_answer) values ((v_qid->>q.code)::uuid, to_jsonb(q.ans));
    i := i + 1;
  end loop;

  -- Tagging: only the course manager, only published competencies.
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform public.set_question_competencies((v_qid->>'QUAD')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_quad)));
    raise exception 'stranger tagging should fail';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  perform public.set_question_competencies((v_qid->>'QUAD')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_quad)));
  perform public.set_question_competencies((v_qid->>'FACT')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_fact)));
  perform public.set_question_competencies((v_qid->>'MANIP')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_manip)));
  perform public.set_question_competencies((v_qid->>'DIST')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_dist)));
  perform public.set_question_competencies((v_qid->>'INT')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_int)));
  perform public.set_question_competencies((v_qid->>'FRAC')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_frac)));
  perform public.set_question_competencies((v_qid->>'SUBST')::uuid, jsonb_build_array(jsonb_build_object('competency_id',v_subst)));
  perform public.set_question_misconception((v_qid->>'INT')::uuid, '"-8"', v_mis);
  perform public.link_objective_competency((select id from public.learning_objectives where course_id=v_course), v_int);
  assert (select competency_code from public.learning_objectives where course_id=v_course)='INT', 'objective linked by key and code';

  -- Diagnostic --------------------------------------------------------------
  -- Learner gets QUAD wrong, then FACT wrong, MANIP wrong, SUBST right,
  -- DIST right, INT wrong (with the known misconception), FRAC right.
  -- Expected break points: INT (no failed prerequisites) and FACT (its only
  -- prerequisite DIST passed). Path: INT, FACT, then MANIP, then QUAD.
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  assert (select count(*) from jsonb_array_elements(public.list_diagnostic_targets()) x where x->>'competency_id'=v_quad::text)=1, 'target listed';
  r := public.diagnostic_start(v_quad);
  v_session := (r->>'session_id')::uuid;
  assert r->>'topic'='Solve quadratic equations' and r #>> '{question,id}' = v_qid->>'QUAD', 'first probe is the target: '||r;
  assert not (r::text like '%correct_answer%'), 'no key leaked';
  i := 0;
  while r->>'status'='in_progress' loop
    i := i + 1;
    assert i <= 12, 'budget respected';
    v_failed := (r->>'topic') in ('Solve quadratic equations','Factorise trinomials','Manipulate equations','Integer operations incl. negatives');
    if r->>'topic'='Integer operations incl. negatives' then
      r := public.diagnostic_answer(v_session, '"-8"');
    elsif v_failed then
      r := public.diagnostic_answer(v_session, '"wrong"');
    else
      r := public.diagnostic_answer(v_session, (select correct_answer from public.assessment_question_keys where question_id=(r #>> '{question,id}')::uuid));
    end if;
  end loop;
  r := public.diagnostic_result(v_session);
  assert r->>'status'='completed', 'completed: '||r;
  assert (r->>'items_asked')::int=7, 'seven items: '||r;
  assert (select array_agg(x order by x) from unnest((select break_points from public.diagnostic_sessions where id=v_session)) x) = (select array_agg(x order by x) from unnest(array[v_int,v_fact]) x), 'break points INT and FACT: '||r;
  v_steps := r->'steps';
  assert v_steps->0->>'code' in ('INT','FACT') and v_steps->-1->>'code'='QUAD', 'path ends at target: '||v_steps;
  assert (select count(*) from jsonb_array_elements(v_steps))=4, 'four steps (INT, FACT, MANIP, QUAD): '||v_steps;
  assert (select (x->>'is_break_point')::boolean from jsonb_array_elements(v_steps) x where x->>'code'='INT'), 'INT flagged';
  assert (select jsonb_array_length(x->'lessons') from jsonb_array_elements(v_steps) x where x->>'code'='INT')=1, 'lesson for INT';
  assert (select jsonb_array_length(x->'misconceptions') from jsonb_array_elements(v_steps) x where x->>'code'='INT')=1, 'misconception on INT step';
  assert r->>'summary' like 'We found where to start%', 'summary wording: '||r;
  assert r::text not like '%slow%' and r::text not like '%weak learner%', 'no labelling';
  begin
    perform public.diagnostic_answer(v_session, '"2"');
    raise exception 'answer after completion should fail';
  exception when raise_exception then null; end;

  -- Evidence and mastery with certainty --------------------------------------
  assert (select count(*) from public.learner_competency_evidence where learner_user_id=v_learner and evidence_type='diagnostic')=7, 'diagnostic evidence';
  r := public.my_learning_profile();
  assert (select x->>'certainty' from jsonb_array_elements(r->'mastery') x where x->>'topic'='Substitution')='not_enough_evidence', 'one item = not enough evidence: '||r;
  assert (select count(*) from jsonb_array_elements(r->'misconceptions'))=1, 'open misconception in profile';
  assert (select count(*) from jsonb_array_elements(r->'diagnostics'))=1, 'diagnostic in profile';
  -- Two more unaided correct pieces on INT make it enough evidence; an assisted one does not count.
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,assisted,created_at)
  values (v_learner,v_int,'assessment',90,'percent',true,now()-interval '2 hours');
  assert (select certainty from public.learner_competency_mastery where learner_user_id=v_learner and competency_id=v_int)='provisional', 'assisted evidence keeps it provisional';
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,created_at) values
    (v_learner,v_int,'assessment',85,'percent',now()-interval '1 hour'),(v_learner,v_int,'assessment',95,'percent',now());
  select to_jsonb(m) into r from public.learner_competency_mastery m where learner_user_id=v_learner and competency_id=v_int;
  assert r->>'certainty'='enough_evidence' and r->>'evaluator_version'='rules-v2', 'enough evidence: '||r;
  assert (r->>'independence_ratio')::numeric=0.75, 'independence 3 of 4: '||r;
  assert r->>'rationale' like '%enough recent, independent evidence%', 'rationale explains certainty: '||r;

  -- Misconception resolves after a correct diagnostic answer on that topic.
  r := public.diagnostic_start(v_int);
  r := public.diagnostic_answer((r->>'session_id')::uuid, '"2"');
  assert (select resolved_at is not null from public.learner_misconceptions where learner_user_id=v_learner and misconception_id=v_mis), 'misconception resolved';
  r := public.diagnostic_result((r->>'session_id')::uuid);
  assert r->>'summary' like '%no gaps were found%', 'pass summary: '||r;

  -- Access ------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform public.diagnostic_result(v_session);
    raise exception 'other learner read a diagnostic';
  exception when insufficient_privilege then null; end;
  begin
    perform public.diagnostic_answer(v_session, '"2"');
    raise exception 'other learner answered a diagnostic';
  exception when insufficient_privilege then null; end;
  assert jsonb_array_length(public.my_learning_profile()->'mastery')=0, 'other learner sees nothing';

  -- Direct table reads under RLS as an authenticated client.
  execute 'set local role authenticated';
  assert (select count(*) from public.diagnostic_sessions)=0, 'RLS: other sees no sessions';
  assert (select count(*) from public.learner_misconceptions)=0, 'RLS: other sees no misconceptions';
  assert (select count(*) from public.question_misconceptions)=0, 'RLS: learners cannot read answer-to-misconception links';
  assert (select count(*) from public.question_competencies)=0, 'RLS: learners cannot read question tags';
  assert (select count(*) from public.misconceptions where id=v_mis)=1, 'RLS: published misconceptions readable';
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  assert (select count(*) from public.diagnostic_sessions)=2, 'RLS: learner sees own sessions';
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  assert (select count(*) from public.question_competencies qc join public.competencies c on c.id=qc.competency_id where c.framework_id=v_fw)=7, 'RLS: manager reads tags';
  begin
    insert into public.diagnostic_sessions(learner_user_id,target_competency_id) values (v_edu,v_quad);
    raise exception 'direct insert should be denied';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'intelligence foundation behaviour tests passed';
end
$t$;
rollback;
