-- Learning Laboratory behaviour: confidence check and calibration, knowledge map,
-- learning rhythm, intervention groups, notifications and moderation.
-- CI-only demonstration data, rolled back. NOT curriculum content.
begin;
do $t$
declare
  v_admin uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid(); v_m1 uuid := gen_random_uuid(); v_m2 uuid := gen_random_uuid(); v_mod uuid := gen_random_uuid();
  v_fw uuid; v_academy uuid; v_course uuid; v_practice uuid; c_a uuid; c_b uuid; v_mis uuid; q_a uuid;
  v_org uuid; v_class uuid; v_space uuid; v_post uuid; v_own uuid; v_sim uuid; v_res uuid; v_disp uuid; v_paper uuid; i_long uuid;
  r jsonb; i int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_admin,'ll-a@test.invalid','{"display_name":"A","date_of_birth":"1980-01-01"}'),
    (v_edu,'ll-e@test.invalid','{"display_name":"E","date_of_birth":"1980-01-01"}'),
    (v_learner,'ll-l@test.invalid','{"display_name":"Sipho Demo","date_of_birth":"2010-01-01"}'),
    (v_other,'ll-o@test.invalid','{"display_name":"O","date_of_birth":"2010-01-01"}'),
    (v_m1,'ll-1@test.invalid','{"display_name":"M1","date_of_birth":"2010-01-01"}'),
    (v_m2,'ll-2@test.invalid','{"display_name":"M2","date_of_birth":"2010-01-01"}'),
    (v_mod,'ll-m@test.invalid','{"display_name":"Mod","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_admin,'A'),(v_edu,'E'),(v_learner,'Sipho Demo'),(v_other,'O'),(v_m1,'M1'),(v_m2,'M2'),(v_mod,'Mod')
    on conflict (id) do update set display_name=excluded.display_name;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_admin,'academic_reviewer',array['curriculum:import','curriculum:review','exam:author'],'active'),
    (v_mod,'trust_safety',array['community:moderate'],'active');

  -- Demo graph: A needs B. ----------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  r := public.import_competency_framework(jsonb_build_object('code','demo-ll-'||substr(md5(random()::text),1,6),'name','Lab demo (CI only)',
    'source', jsonb_build_object('title','CI demonstration data, not a curriculum'),
    'competencies', jsonb_build_array(
      jsonb_build_object('code','A','title','Lab topic A','prerequisites',jsonb_build_array('B'),'sort_order',2,
        'misconceptions', jsonb_build_array(jsonb_build_object('title','Demo mix-up on A','diagnostic_hint','Demo hint'))),
      jsonb_build_object('code','B','title','Lab topic B','sort_order',1))));
  v_fw := (r->>'framework_id')::uuid;
  perform public.review_competency_framework(v_fw,'publish','CI');
  select id into c_a from public.competencies where framework_id=v_fw and code='A';
  select id into c_b from public.competencies where framework_id=v_fw and code='B';
  select id into v_mis from public.misconceptions where competency_id=c_a;

  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','pending') on conflict do nothing;
  insert into public.educator_profiles(user_id,verification_status) values (v_edu,'verified') on conflict (user_id) do update set verification_status='verified';
  update public.user_roles set status='active' where user_id=v_edu and role='educator';
  insert into public.academies(id,name,slug,owner_user_id,status) values (gen_random_uuid(),'LL Academy','ll-academy-'||substr(md5(random()::text),1,8),v_edu,'published') returning id into v_academy;
  insert into public.courses(id,academy_id,title,slug,created_by,access_type,publication_status)
  values (gen_random_uuid(),v_academy,'Lab demo','ll-'||substr(md5(random()::text),1,8),v_edu,'free','published') returning id into v_course;
  insert into public.assessments(course_id,created_by,title,assessment_type,publication_status) values (v_course,v_edu,'Practice','practice','published') returning id into v_practice;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_practice,'multiple_choice','Demo A','["1","2","3"]',1,0) returning id into q_a;
  insert into public.assessment_question_keys(question_id,correct_answer) values (q_a,'"2"');
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  perform public.set_question_competencies(q_a, jsonb_build_array(jsonb_build_object('competency_id',c_a)));
  perform public.set_question_misconception(q_a, '"3"', v_mis);

  -- 1. Confidence check ---------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.my_calibration();
  assert jsonb_array_length(r->'levels')=0 and r->>'insight' like 'Rate your confidence%', 'empty calibration: '||r::text;
  -- the old 5-argument call still works (default confidence)
  r := public.practice_answer(c_a, q_a, '"2"', 'retrieval', null);
  assert (r->>'correct')::boolean and r->'calibration'='null'::jsonb, 'no rating, no calibration note: '||r::text;
  r := public.practice_answer(c_a, q_a, '"3"', 'retrieval', null, 3::smallint);
  assert r->>'calibration' like 'You felt sure%', 'sure but wrong: '||r::text;
  r := public.practice_answer(c_a, q_a, '"2"', 'retrieval', null, 1::smallint);
  assert r->>'calibration' like 'You were unsure%', 'unsure but right: '||r::text;
  begin
    perform public.practice_answer(c_a, q_a, '"2"', 'retrieval', null, 4::smallint);
    raise exception 'confidence 4 accepted';
  exception when invalid_parameter_value then null; end;
  for i in 1..5 loop perform public.practice_answer(c_a, q_a, '"3"', 'retrieval', null, 3::smallint); end loop;
  r := public.my_calibration();
  assert r->>'insight' like 'When you feel sure, you are right less often%', 'overconfidence insight: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'levels') x where x->>'label'='Sure' and (x->>'answers')::int=6 and (x->>'correct')::int=0), 'sure level counts: '||r::text;
  -- offline sync still records evidence through the core (7-argument call)
  r := public.sync_submit('device-ll-000001', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','practice_answer',
         'occurred_at',now()::text,'payload',jsonb_build_object('competency_id',c_a,'question_id',q_a,'answer','"2"','mode','retrieval'))));
  assert (r->>'applied')::int=1, 'sync still applies: '||r::text;

  -- 2. Knowledge map ------------------------------------------------------------
  r := public.my_knowledge_map();
  assert (r->>'framework_id')::uuid=v_fw, 'defaults to the framework with evidence: '||r::text;
  assert jsonb_array_length(r->'nodes')=2 and jsonb_array_length(r->'edges')=1, 'nodes and edges: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'nodes') x where x->>'code'='A' and (x->>'depth')::int=1 and x->>'state'<>'not_started'), 'A depth 1 with a state: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'nodes') x where x->>'code'='B' and (x->>'depth')::int=0 and x->>'state'='not_started'), 'B root, not started: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'frameworks') x where (x->>'id')::uuid=v_fw), 'framework listed';

  -- 3. Learning rhythm (no streaks) ---------------------------------------------
  r := public.my_learning_rhythm();
  assert (r->>'active_today')::boolean and (r->>'active_days_28')::int=1, 'active today: '||r::text;
  assert r::text not like '%streak lost%' and r->>'note' like '%does not count streaks%', 'no streak pressure: '||r::text;
  insert into public.learner_competency_evidence(learner_user_id,competency_id,evidence_type,score_value,score_scale,created_at)
    values (v_learner,c_b,'retrieval',0,'percent',now()-interval '10 days');
  r := public.my_learning_rhythm();
  assert (r->>'days_since_previous')::int>=9 and r->>'message' like 'Welcome back%', 'welcome back after a gap: '||r::text;

  -- 4. Intervention groups --------------------------------------------------------
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'LL School','ll-school-'||substr(md5(random()::text),1,8),'school',v_edu,'active') returning id into v_org;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Demo class',v_edu) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values
    (v_class,v_edu,'educator','active',v_edu),(v_class,v_learner,'learner','active',v_edu),(v_class,v_other,'learner','active',v_edu);
  insert into public.diagnostic_sessions(learner_user_id,target_competency_id,status,break_points,completed_at)
    values (v_other,c_a,'completed',array[c_b],now()-interval '1 day');
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  begin
    perform public.class_intervention_groups(v_class);
    raise exception 'a learner saw intervention groups';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  r := public.class_intervention_groups(v_class);
  assert exists (select 1 from jsonb_array_elements(r->'groups') g where g->>'topic'='Lab topic A' and (g->>'size')::int=1
                   and g->'learners'->0->>'name'='Sipho Demo' and g->'hints' ? 'Demo hint'), 'misconception group: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'groups') g where g->>'topic'='Lab topic B' and g->'reasons' ? 'Starting point from a recent check'), 'break point group: '||r::text;
  assert r::text not like '%slow%' and r::text not like '%weak learner%', 'no labelling';

  -- 5. Notifications ------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.my_notification_preferences();
  assert jsonb_array_length(r->'preferences')=4 and (r #>> '{delivery,email}')::boolean=false, 'defaults, email not delivered: '||r::text;
  r := public.set_notification_preference('community', false, true, false);
  assert exists (select 1 from jsonb_array_elements(r->'preferences') x where x->>'category'='community' and not (x->>'in_app')::boolean and (x->>'email')::boolean), 'saved: '||r::text;
  begin
    perform public.set_notification_preference('marketing', true, false, false);
    raise exception 'unknown category accepted';
  exception when check_violation then null; end;
  assert not has_table_privilege('authenticated','public.notification_preferences','insert'), 'no direct writes';

  -- An educator finishes marking: the learner is told. The learner's own submit does not notify.
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  v_paper := public.upsert_exam_paper(jsonb_build_object('title','Lab paper','subject','Demo','rights_status','original','duration_minutes',30));
  i_long := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',1,'item_type','long_answer','prompt','Explain','marks',4));
  perform public.submit_exam_paper_for_review(v_paper);
  update public.exam_papers set status='published', reviewed_by=v_mod, reviewed_at=now() where id=v_paper;
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.exam_start(v_paper,'practice'); v_sim := (r->>'simulation_id')::uuid;
  r := public.exam_submit(v_sim, jsonb_build_object(i_long::text,'An answer'));
  assert r->>'status'='submitted', 'waits for educator';
  select id into v_res from public.exam_item_results where simulation_id=v_sim;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  perform public.exam_mark_item(v_res, 3, 'Good reasoning');
  assert exists (select 1 from public.user_notifications where recipient_user_id=v_learner and notification_type='exam_marked' and resource_id=v_sim), 'marked notice';
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  v_disp := public.exam_dispute(v_res, 'I explained both reasons in my answer.');
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  perform public.exam_resolve_dispute(v_disp, 'upheld', 4, 'Both reasons are there. Full marks.');
  assert exists (select 1 from public.user_notifications where recipient_user_id=v_learner and notification_type='exam_dispute_resolved' and title='Your mark was changed'), 'dispute notice';

  -- 6. Moderation -----------------------------------------------------------------
  insert into public.learning_spaces(id,space_type,title,visibility,status,owner_user_id) values (gen_random_uuid(),'community','Lab space','public','active',v_edu) returning id into v_space;
  insert into public.learning_space_memberships(space_id,user_id,role,status) values
    (v_space,v_learner,'member','active'),(v_space,v_m1,'member','active'),(v_space,v_m2,'member','active'),(v_space,v_other,'member','active');
  insert into public.learning_space_posts(id,space_id,author_user_id,content) values (gen_random_uuid(),v_space,v_learner,'A post for the CI test') returning id into v_post;
  insert into public.learning_space_posts(id,space_id,author_user_id,content) values (gen_random_uuid(),v_space,v_edu,'Owner post') returning id into v_own;
  perform set_config('request.jwt.claim.sub', v_mod::text, true);
  begin
    perform public.report_content('community_post', v_post, 'spam');
    raise exception 'a non-member reported a post';
  exception when no_data_found then null; end;
  perform set_config('request.jwt.claim.sub', v_m1::text, true);
  r := public.report_content('community_post', v_post, 'spam');
  assert not (r->>'hidden_pending_review')::boolean, 'one report does not hide';
  r := public.report_content('community_post', v_post, 'spam');  -- the same person again counts once
  perform set_config('request.jwt.claim.sub', v_m2::text, true);
  r := public.report_content('community_post', v_post, 'harassment', 'Demo detail');
  assert not (r->>'hidden_pending_review')::boolean, 'two people do not hide';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  r := public.report_content('community_post', v_post, 'unsafe');
  assert (r->>'hidden_pending_review')::boolean, 'three people hide pending review';
  assert (select moderation_status from public.learning_space_posts where id=v_post)='hidden', 'hidden';
  begin
    perform public.moderation_queue(); -- a member who is not a moderator sees nothing
    assert jsonb_array_length(public.moderation_queue())=0, 'members see no queue';
  end;
  begin
    perform public.moderate_post(v_post, 'restore');
    raise exception 'a member moderated';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_mod::text, true);
  r := public.moderation_queue();
  assert jsonb_array_length(r)=1 and (r->0->>'reports')::int=3 and r->0->>'author'='Sipho', 'queue: '||r::text;
  perform public.moderate_post(v_post, 'hide', 'Please keep posts on topic.');
  assert exists (select 1 from public.user_notifications where recipient_user_id=v_learner and notification_type='content_moderated') = false,
    'community notices are off for this learner (preference saved above)';
  assert (select count(*) from public.content_reports where content_id=v_post and status='actioned')=3, 'reports actioned';
  assert exists (select 1 from public.audit_events where action='community_post.hide' and resource_id=v_post), 'audited';
  -- the space owner may moderate, but not dismiss reports on their own post
  perform set_config('request.jwt.claim.sub', v_m1::text, true);
  perform public.report_content('community_post', v_own, 'spam');
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  begin
    perform public.moderate_post(v_own, 'dismiss');
    raise exception 'owner dismissed reports on their own post';
  exception when insufficient_privilege then null; end;
  perform public.moderate_post(v_post, 'restore', 'Reviewed again');
  assert (select moderation_status from public.learning_space_posts where id=v_post)='visible', 'owner restored';
end $t$;

-- RLS: hidden posts are invisible to other members, visible to their author.
do $t$
declare v_space uuid; v_post uuid; a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); n int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values (a,'ll-ra@test.invalid','{"date_of_birth":"2010-01-01"}'),(b,'ll-rb@test.invalid','{"date_of_birth":"2010-01-01"}');
  insert into public.profiles(id,display_name) values (a,'RA'),(b,'RB') on conflict (id) do nothing;
  insert into public.learning_spaces(id,space_type,title,visibility,status,owner_user_id) values (gen_random_uuid(),'study_group','RLS space','private','active',a) returning id into v_space;
  insert into public.learning_space_memberships(space_id,user_id,role,status) values (v_space,b,'member','active');
  insert into public.learning_space_posts(id,space_id,author_user_id,content,moderation_status) values (gen_random_uuid(),v_space,b,'hidden one','hidden') returning id into v_post;
  perform set_config('ll.post', v_post::text, true);
  perform set_config('ll.a', a::text, true);
  perform set_config('ll.b', b::text, true);
end $t$;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('ll.a'), true);
do $t$ begin
  assert (select count(*) from public.learning_space_posts where id=current_setting('ll.post')::uuid)=0, 'owner (not author) does not see a hidden post';
  -- regression: these reads failed with "infinite recursion detected in policy" before this migration
  assert (select count(*) from public.learning_space_memberships)=1, 'owner sees the members of their private space';
  assert (select count(*) from public.learning_spaces where visibility='private')=1, 'owner sees their private space';
end $t$;
select set_config('request.jwt.claim.sub', current_setting('ll.b'), true);
do $t$ begin
  assert (select count(*) from public.learning_space_posts where id=current_setting('ll.post')::uuid)=1, 'author still sees own hidden post';
  assert (select count(*) from public.notification_preferences)=0, 'no other users preferences';
  assert (select count(*) from public.learning_spaces where visibility='private')=1, 'member sees the private space';
  assert (select count(*) from public.learning_space_memberships)=1, 'member sees only their own membership';
  raise notice 'Learning laboratory behaviour passed';
end $t$;
select set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
do $t$ begin
  assert (select count(*) from public.learning_spaces where visibility='private')=0, 'outsider does not see a private space';
  assert (select count(*) from public.learning_space_posts where id=current_setting('ll.post')::uuid)=0, 'outsider sees no posts';
end $t$;
reset role;
rollback;
