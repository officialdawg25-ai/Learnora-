-- Assessment submissions: a repeated send counts once, late and offline submissions are accepted, limits and isolation hold.
-- CI-only data, rolled back.
begin;
do $t$
declare
  v_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid(); v_other uuid := gen_random_uuid();
  v_academy uuid; v_course uuid; v_test uuid; v_test2 uuid; q uuid; q2 uuid; s1 uuid := gen_random_uuid(); s2 uuid := gen_random_uuid();
  e1 uuid := gen_random_uuid(); r jsonb; r2 jsonb; v_msg text;
begin
  insert into auth.users(id,email) values (v_edu,'as-e@test.invalid'),(v_learner,'as-l@test.invalid'),(v_other,'as-o@test.invalid');
  insert into public.profiles(id,display_name) values (v_edu,'E'),(v_learner,'L'),(v_other,'O') on conflict (id) do nothing;
  insert into public.academies(owner_user_id,name,slug,status) values (v_edu,'CI','as-'||substr(v_edu::text,1,8),'published') returning id into v_academy;
  insert into public.courses(academy_id,created_by,title,slug,publication_status) values (v_academy,v_edu,'CI','as-c','published') returning id into v_course;
  insert into public.enrolments(course_id,learner_id,status) values (v_course,v_learner,'active'),(v_course,v_other,'active');
  insert into public.assessments(course_id,created_by,title,settings,publication_status) values (v_course,v_edu,'T','{"attempt_limit":2}','published') returning id into v_test;
  insert into public.assessments(course_id,created_by,title,settings,publication_status) values (v_course,v_edu,'T2','{}','published') returning id into v_test2;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_test,'multiple_choice','?','[{"id":"a","text":"A"},{"id":"b","text":"B"}]',1,0) returning id into q;
  insert into public.assessment_questions(assessment_id,question_type,prompt,options,points,position) values (v_test2,'multiple_choice','?','[{"id":"a","text":"A"},{"id":"b","text":"B"}]',1,0) returning id into q2;
  insert into public.assessment_question_keys(question_id,correct_answer) values (q,'"a"'),(q2,'"a"');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);

  -- The same submission sent twice is one attempt with one result, even if the second copy differs.
  r  := public.submit_assessment_attempt(v_test, jsonb_build_object(q,'a'), s1);
  r2 := public.submit_assessment_attempt(v_test, jsonb_build_object(q,'b'), s1);
  assert (r->>'score')::numeric = 100 and r2->>'attempt_id' = r->>'attempt_id' and r2->>'score' = r->>'score' and (r2->>'duplicate')::boolean, 'repeat returns the first result: ' || r2;
  assert (select count(*) from public.assessment_attempts where learner_id = v_learner) = 1, 'one attempt recorded';

  -- The dropped connection case: the server had it, and the device queues it as well.
  r := public.sync_submit('dev-ci-0001', jsonb_build_array(jsonb_build_object('id',e1,'type','assessment_submission','occurred_at',now(),
         'payload',jsonb_build_object('assessment_id',v_test,'submission_id',s1,'answers',jsonb_build_object(q,'a')))));
  assert r #>> '{results,0,status}' = 'applied' and (r #>> '{results,0,result,duplicate}')::boolean, 'queued copy matches the first: ' || r;
  assert (select count(*) from public.assessment_attempts where learner_id = v_learner) = 1, 'still one attempt';

  -- Finished offline and sent two days later: accepted, server time kept apart from the device's.
  r := public.sync_submit('dev-ci-0001', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','assessment_submission','occurred_at',now()-interval '2 days',
         'payload',jsonb_build_object('assessment_id',v_test,'submission_id',s2,'answers',jsonb_build_object(q,'b')))));
  assert r #>> '{results,0,status}' = 'applied', 'late submission accepted: ' || r;
  assert (select client_completed_at < now()-interval '1 day' and submitted_at >= now() from public.assessment_attempts where client_submission_id = s2), 'both times recorded';

  -- The attempt limit still holds, in the queue and directly, and a repeat of a recorded one still answers.
  r := public.sync_submit('dev-ci-0001', jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','assessment_submission','occurred_at',now(),
         'payload',jsonb_build_object('assessment_id',v_test,'submission_id',gen_random_uuid(),'answers',jsonb_build_object(q,'a')))));
  assert r #>> '{results,0,status}' = 'rejected' and r #>> '{results,0,result,error}' like '%limit%', 'limit holds: ' || r;
  assert (public.submit_assessment_attempt(v_test, jsonb_build_object(q,'a'), s2)->>'attempt_number') = '2', 'repeat answers at the limit';
  begin perform public.submit_assessment_attempt(v_test, jsonb_build_object(q,'a')); raise exception 'not refused';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg like '%limit%', v_msg; end;

  -- An id cannot be reused for another assessment, and another learner's id reveals nothing.
  begin perform public.submit_assessment_attempt(v_test2, jsonb_build_object(q2,'a'), s1); raise exception 'not refused';
  exception when others then get stacked diagnostics v_msg = message_text; assert v_msg like '%already used%', v_msg; end;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  r := public.submit_assessment_attempt(v_test, jsonb_build_object(q,'b'), s1);
  assert (r->>'score')::numeric = 0 and r->>'duplicate' is null, 'another learner gets their own attempt: ' || r;

  -- The current app's call still works; nobody can submit as someone else.
  assert public.submit_assessment_attempt(v_test2, jsonb_build_object(q2,'a'))->>'status' = 'graded', 'two-argument call';
  assert not has_function_privilege('authenticated','private.submit_assessment_core(uuid,uuid,jsonb,uuid,timestamptz)','execute'), 'core is private';
  assert not has_function_privilege('anon','public.submit_assessment_attempt(uuid,jsonb,uuid)','execute'), 'signed-in only';
  raise notice 'assessment submission checks passed';
end $t$;
rollback;
