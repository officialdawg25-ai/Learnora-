-- PASS behaviour: rights gate, review, simulator, AI lockout, marking, disputes,
-- readiness and the sprint planner. CI-only demonstration data, rolled back.
-- NOT examination content.
begin;
do $t$
declare
  v_author uuid := gen_random_uuid(); v_reviewer uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid();
  v_learner uuid := gen_random_uuid(); v_free uuid := gen_random_uuid(); v_other uuid := gen_random_uuid();
  v_fw uuid; c_a uuid; c_b uuid; v_paper uuid; v_link uuid; v_org uuid; v_class uuid;
  i_mc uuid; i_num uuid; i_expr uuid; i_long uuid; i_norub uuid;
  r jsonb; v_sim uuid; v_sim2 uuid; v_res uuid; v_disp uuid; ok boolean;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_author,'px-a@test.invalid','{"display_name":"Au","date_of_birth":"1980-01-01"}'),
    (v_reviewer,'px-r@test.invalid','{"display_name":"Re","date_of_birth":"1980-01-01"}'),
    (v_edu,'px-e@test.invalid','{"display_name":"Ed","date_of_birth":"1980-01-01"}'),
    (v_learner,'px-l@test.invalid','{"display_name":"Lerato Demo","date_of_birth":"2009-01-01"}'),
    (v_free,'px-f@test.invalid','{"display_name":"F","date_of_birth":"2009-01-01"}'),
    (v_other,'px-o@test.invalid','{"display_name":"O","date_of_birth":"2009-01-01"}');
  insert into public.profiles(id,display_name) values (v_author,'Au'),(v_reviewer,'Re'),(v_edu,'Ed'),(v_learner,'Lerato Demo'),(v_free,'F'),(v_other,'O')
    on conflict (id) do update set display_name=excluded.display_name;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_author,'academic_reviewer',array['exam:author','curriculum:import','curriculum:review'],'active'),
    (v_reviewer,'academic_reviewer',array['exam:review'],'active');
  insert into public.billing_subscriptions(user_id,plan_code,provider,status,amount_minor,current_period_start,current_period_end)
  values (v_learner,'learner_pro_monthly','payfast','active',14900,now(),now()+interval '30 days');

  perform set_config('request.jwt.claim.sub', v_author::text, true);
  r := public.import_competency_framework(jsonb_build_object('code','demo-px-'||substr(md5(random()::text),1,6),'name','PASS demo (CI only)',
    'source', jsonb_build_object('title','CI demonstration data, not a curriculum'),
    'competencies', jsonb_build_array(jsonb_build_object('code','A','title','Demo topic A'), jsonb_build_object('code','B','title','Demo topic B'))));
  v_fw := (r->>'framework_id')::uuid;
  perform public.review_competency_framework(v_fw,'publish','CI');
  select id into c_a from public.competencies where framework_id=v_fw and code='A';
  select id into c_b from public.competencies where framework_id=v_fw and code='B';

  -- 1. Rights gate -------------------------------------------------------------
  v_link := public.upsert_exam_paper(jsonb_build_object('title','Linked official paper (demo)','subject','Demo','rights_status','link_only',
              'source_url','https://example.org/official-paper'));
  begin
    perform public.upsert_exam_item(jsonb_build_object('paper_id',v_link,'position',1,'item_type','short_answer','prompt','x','marks',1));
    raise exception 'link-only paper accepted a stored question';
  exception when insufficient_privilege then null; end;
  begin
    perform public.upsert_exam_paper(jsonb_build_object('title','Unlicensed','subject','Demo','rights_status','licensed'));
    raise exception 'licensed paper without a licence note accepted';
  exception when check_violation then null; end;

  v_paper := public.upsert_exam_paper(jsonb_build_object('title','Original demo paper','subject','Demo','rights_status','original','duration_minutes',60,'framework_id',v_fw));
  i_mc := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',1,'item_type','multiple_choice','prompt','Pick 2','options',jsonb_build_array('1','2','3'),'marks',2,'competency_id',c_a,'answer','"2"'::jsonb));
  i_num := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',2,'item_type','numeric','prompt','Half of 7','marks',2,'competency_id',c_a,'answer','3.5'::jsonb,'tolerance',0.01));
  i_expr := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',3,'item_type','expression','prompt','Expand 2(x+3)','marks',3,'competency_id',c_b,'answer','"2x+6"'::jsonb));
  i_long := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',4,'item_type','long_answer','prompt','Explain','marks',4,'competency_id',c_b,
              'rubric',jsonb_build_array(jsonb_build_object('criterion','Names the idea','marks',2),jsonb_build_object('criterion','Gives a reason','marks',2))));
  i_norub := public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',5,'item_type','short_answer','prompt','Name one','marks',1));
  begin
    perform public.upsert_exam_item(jsonb_build_object('paper_id',v_paper,'position',6,'item_type','numeric','prompt','no key','marks',1));
    raise exception 'auto-marked item without a key accepted';
  exception when invalid_parameter_value then null; end;
  begin
    update public.exam_papers set rights_status='link_only', source_url='https://example.org/x' where id=v_paper;
    raise exception 'paper with questions became link-only';
  exception when insufficient_privilege then null; end;

  -- 2. Review: author cannot verify own rubric or approve own paper ------------
  begin perform public.verify_exam_rubric(i_long); raise exception 'author verified own rubric';
  exception when insufficient_privilege then null; end;
  perform public.submit_exam_paper_for_review(v_paper);
  begin perform public.review_exam_paper(v_paper,'approve'); raise exception 'author approved own paper';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  assert public.verify_exam_rubric(i_long)='verified', 'rubric verified';
  assert public.review_exam_paper(v_paper,'approve')='published', 'paper published';

  -- 3. Learner sees published papers but never keys ----------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.exam_papers where id=v_paper)=1, 'published paper visible';
  assert (select count(*) from public.exam_papers where id=v_link)=0, 'draft link paper hidden';
  assert not has_table_privilege('authenticated','public.exam_item_keys','select'), 'keys have no client grant';
  assert not has_table_privilege('authenticated','public.exam_paper_items','select'), 'items have no client grant';
  reset role;

  -- 4. Free learner: timed mode needs a plan; practice is free -----------------
  perform set_config('request.jwt.claim.sub', v_free::text, true);
  begin perform public.exam_start(v_paper,'timed'); raise exception 'free learner started a timed simulation';
  exception when raise_exception then
    if sqlerrm like 'free learner%' then raise; end if;
  end;
  r := public.exam_start(v_paper,'practice');
  assert r->>'mode'='practice' and r->>'label'='Estimated by Learnora. Not an official mark.', 'practice start: '||r::text;
  -- Clock times are taken out first: 23:34:23.595 contains "3.5" and failed this check by chance.
  assert r::text not like '%2x+6%' and regexp_replace(r::text, '\d{2}:\d{2}:\d{2}(\.\d+)?', '', 'g') not like '%3.5%', 'no keys in the simulation view';
  assert not public.exam_ai_lockout(v_free), 'practice does not lock AI';

  -- 5. Timed simulation with AI lockout ----------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.exam_start(v_paper,'timed');
  v_sim := (r->>'simulation_id')::uuid;
  assert r->>'deadline_at' is not null, 'timed has a deadline';
  assert public.exam_ai_lockout(v_learner), 'AI locked during a timed attempt';
  assert (public.my_exam_lockout()->>'locked')::boolean, 'learner sees lockout';
  assert (public.exam_start(v_paper,'timed')->>'resumed')::boolean, 'second start resumes';
  perform public.exam_save(v_sim, jsonb_build_object(i_mc::text,'2','not-an-item','x'));
  assert not ((select answers from public.exam_simulations where id=v_sim) ? 'not-an-item'), 'unknown keys dropped';
  r := public.exam_submit(v_sim, jsonb_build_object(i_num::text,'3,5', i_expr::text,'2(x+3)', i_long::text,'Because it is.'));
  assert r->>'status'='submitted', 'submitted with pending items: '||(r->>'status');
  assert not public.exam_ai_lockout(v_learner), 'lockout ends on submit';
  assert (select awarded_marks from public.exam_item_results where simulation_id=v_sim and item_id=i_mc)=2, 'mc marked';
  assert (select awarded_marks from public.exam_item_results where simulation_id=v_sim and item_id=i_num)=2, 'numeric with decimal comma marked';
  assert (select method from public.exam_item_results where simulation_id=v_sim and item_id=i_expr)='pending_cas', 'expression waits for CAS';
  assert (select method from public.exam_item_results where simulation_id=v_sim and item_id=i_long)='pending_educator', 'rubric item waits for an educator';
  assert (select method from public.exam_item_results where simulation_id=v_sim and item_id=i_norub)='unanswered', 'unanswered recorded';

  -- Examiner function path (service role)
  r := public.examiner_pending_cas(v_learner, v_sim);
  assert jsonb_array_length(r)=1 and r->0->>'key'='2x+6' and r->0->>'answer'='2(x+3)', 'pending CAS payload: '||r::text;
  assert jsonb_array_length(public.examiner_pending_cas(v_other, v_sim))=0, 'another user cannot read pending items';
  perform public.examiner_record_cas(v_learner, v_sim, jsonb_build_array(jsonb_build_object('result_id', r->0->>'result_id','verdict','equivalent')));
  assert (select awarded_marks from public.exam_item_results where simulation_id=v_sim and item_id=i_expr)=3, 'CAS awarded marks';

  -- 6. Educator marking: only an educator of the learner's class ---------------
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'PX School','px-school-'||substr(md5(random()::text),1,8),'school',v_edu,'active') returning id into v_org;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Demo class',v_edu) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values
    (v_class,v_edu,'educator','active',v_edu),(v_class,v_learner,'learner','active',v_edu);
  select id into v_res from public.exam_item_results where simulation_id=v_sim and item_id=i_long;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  assert jsonb_array_length(public.exam_marking_queue())=0, 'stranger sees no marking';
  begin perform public.exam_mark_item(v_res, 1); raise exception 'stranger marked';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  r := public.exam_marking_queue();
  assert jsonb_array_length(r)=1 and r->0->>'learner'='Lerato', 'educator queue: '||r::text;
  begin perform public.exam_mark_item(v_res, 9); raise exception 'over-marking accepted';
  exception when invalid_parameter_value then null; end;
  perform public.exam_mark_item(v_res, 2, 'Good idea, reason missing.');
  -- the unrubric'd short answer was unanswered, so nothing is pending now
  assert (select status from public.exam_simulations where id=v_sim)='marked', 'fully marked';
  assert (select estimated_marks from public.exam_simulations where id=v_sim)=9, 'estimated total 2+2+3+2';

  -- 7. Disputes ------------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  v_disp := public.exam_dispute(v_res, 'My answer gave a reason in the second sentence.');
  begin perform public.exam_dispute(v_res, 'Second dispute on the same answer.'); raise exception 'duplicate dispute';
  exception when raise_exception then if sqlerrm like 'duplicate%' then raise; end if; end;
  begin perform public.exam_resolve_dispute(v_disp,'upheld',4,'self'); raise exception 'learner resolved own dispute';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  assert public.exam_resolve_dispute(v_disp,'upheld',4,'Agreed: the reason is there.')='upheld', 'dispute upheld';
  assert (select estimated_marks from public.exam_simulations where id=v_sim)=11, 'marks corrected after dispute';

  -- 8. Readiness ----------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_free::text, true);
  r := public.exam_readiness(v_paper);
  assert r->>'level'='not_enough_evidence' and r->>'headline'='Not enough evidence yet', 'no evidence: '||r::text;
  assert r ? 'components' and r->>'label' like 'Estimated by Learnora%', 'components and label present';
  insert into public.learner_competency_mastery(learner_user_id,competency_id,mastery_state,evidence_count,certainty) values
    (v_learner,c_a,'demonstrated',4,'enough_evidence'),(v_learner,c_b,'developing',4,'enough_evidence');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.exam_readiness(v_paper);
  assert r->>'level' in ('developing','on_track','building') and (r#>>'{components,coverage,value}')::numeric=1, 'readiness with evidence: '||r::text;
  assert r->>'confidence' in ('medium','high'), 'confidence from evidence: '||r::text;

  -- 9. Sprint planner -------------------------------------------------------------
  r := public.exam_sprint_plan(v_paper, ((now() at time zone 'Africa/Johannesburg')::date + 10), 45);
  assert (r->>'days')::int=10 and jsonb_array_length(r->'plan')=10, 'ten-day plan';
  assert r#>>'{plan,0,tasks,1,title}'='Demo topic B', 'weakest high-mark topic first: '||(r->'plan'->0)::text;
  assert r#>>'{plan,9,tasks,0,kind}'='rest', 'last day is rest';
  begin perform public.exam_sprint_plan(v_paper, (now() at time zone 'Africa/Johannesburg')::date, 45); raise exception 'past date accepted';
  exception when invalid_parameter_value then null; end;

  -- 10. Deadline enforcement ------------------------------------------------------
  r := public.exam_start(v_paper,'timed');
  v_sim2 := (r->>'simulation_id')::uuid;
  update public.exam_simulations set deadline_at = now() - interval '10 minutes' where id = v_sim2;
  begin perform public.exam_save(v_sim2, jsonb_build_object(i_mc::text,'2')); raise exception 'save after deadline accepted';
  exception when raise_exception then if sqlerrm like 'save after%' then raise; end if; end;
  r := public.exam_submit(v_sim2, jsonb_build_object(i_mc::text,'2'));
  assert (r->>'submitted_late')::boolean and (select awarded_marks from public.exam_item_results where simulation_id=v_sim2 and item_id=i_mc)=0,
    'late answers not accepted: '||r::text;

  -- RLS: other learners cannot read attempts or results ----------------------------
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.exam_simulations where learner_user_id=v_learner)=0, 'attempts private';
  assert (select count(*) from public.exam_item_results where simulation_id=v_sim)=0, 'results private';
  assert (select count(*) from public.exam_disputes where learner_user_id=v_learner)=0, 'disputes private';
  reset role;
  raise notice 'PASS exam preparation behaviour passed';
end $t$;
rollback;
