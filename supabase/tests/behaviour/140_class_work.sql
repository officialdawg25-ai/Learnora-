-- Class work, the register and the topic plan: who can set, see, answer, mark and count. CI-only data, rolled back.
begin;
do $t$
declare
  v_edu uuid := gen_random_uuid(); v_other uuid := gen_random_uuid(); v_head uuid := gen_random_uuid(); v_out uuid := gen_random_uuid(); v_parent uuid := gen_random_uuid();
  v_l uuid[] := array(select gen_random_uuid() from generate_series(1,3)); v_org uuid; v_class uuid; v_class2 uuid; v_fw uuid; v_draft_fw uuid; v_c uuid; v_dc uuid; v_w uuid; v_w2 uuid; v_sub uuid; r jsonb; u uuid; q1 text; q2 text; q3 text; v_today date := (now() at time zone 'Africa/Johannesburg')::date; v_client uuid := gen_random_uuid();
  v_work jsonb;
begin
  foreach u in array v_l || array[v_edu,v_other,v_head,v_out,v_parent] loop
    insert into auth.users(id,email,raw_user_meta_data) values (u,'cw-'||u||'@test.invalid','{"display_name":"P","date_of_birth":"1990-01-01"}');
    insert into public.profiles(id,display_name) values (u,'Person '||left(u::text,4)) on conflict (id) do update set display_name=excluded.display_name;
  end loop;
  insert into public.user_roles(user_id,role,status) select x,'learner','active' from unnest(v_l||v_out) x on conflict (user_id,role) do update set status='active';
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','active'),(v_other,'educator','active'),(v_head,'institution','active') on conflict (user_id,role) do update set status='active';
  insert into public.organisations(name,slug,organisation_type,created_by,status) values ('CW School','cw-'||substr(md5(random()::text),1,8),'school',v_head,'active') returning id into v_org;
  insert into public.institution_classes(organisation_id,name,created_by) values (v_org,'11B',v_head) returning id into v_class;
  insert into public.institution_classes(organisation_id,name,created_by) values (v_org,'11C',v_head) returning id into v_class2;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) select v_class,x,'learner','active',v_head from unnest(v_l) x;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values (v_class,v_edu,'educator','active',v_head),(v_class2,v_other,'educator','active',v_head);
  insert into public.competency_frameworks(code,name,status,source_title,reviewed_at) values ('cw-'||substr(md5(random()::text),1,8),'F','published','Source',now()) returning id into v_fw;
  insert into public.competency_frameworks(code,name,status) values ('cwd-'||substr(md5(random()::text),1,8),'D','draft') returning id into v_draft_fw;
  insert into public.competencies(framework_id,code,title,sort_order) values (v_fw,'T1','Fractions',1) returning id into v_c;
  insert into public.competencies(framework_id,code,title,sort_order) values (v_draft_fw,'T1','Draft topic',1) returning id into v_dc;
  v_work := jsonb_build_object('title','Adding fractions','notes','Read this first.','competency_id',v_c,'show_answers','handed_in','links',jsonb_build_array(jsonb_build_object('title','A page','url','https://www.example.org/a')),
    'questions',jsonb_build_array(jsonb_build_object('kind','choice','prompt','1/2 + 1/4 = ?','options',jsonb_build_array('2/6','3/4','1/8'),'answer','B','marks',2,'explanation','Use quarters.','option_notes',jsonb_build_object('A','Added tops and bottoms.','B','ignored')),
      jsonb_build_object('kind','number','prompt','Write 3/4 as a decimal.','answer','0,75','tolerance',0.01,'marks',2),jsonb_build_object('kind','written','prompt','Explain why.','marks',4,'explanation','Same-sized parts.')));

  -- Writing and setting
  foreach u in array array[v_other,v_l[1],v_head] loop
    perform set_config('request.jwt.claim.sub',u::text,true);
    begin perform public.class_work_save(v_class,null,v_work); raise exception 'only the class educator may write'; exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',v_edu::text,true);
  begin perform public.class_work_save(v_class,null,v_work||jsonb_build_object('competency_id',v_dc)); raise exception 'an unpublished topic'; exception when invalid_parameter_value then null; end;
  begin perform public.class_work_save(v_class,null,v_work||'{"links":[{"title":"x","url":"javascript:alert(1)"}]}'); raise exception 'a link that is not https'; exception when invalid_parameter_value then null; end;
  begin perform public.class_work_save(v_class,null,v_work||'{"questions":[{"kind":"choice","prompt":"Pick one","options":["a","b"],"answer":"C","marks":1}]}'); raise exception 'no such answer'; exception when invalid_parameter_value then null; end;
  begin perform public.class_work_save(v_class,null,v_work||'{"questions":[{"kind":"number","prompt":"How many","answer":"lots","marks":1}]}'); raise exception 'not a number'; exception when invalid_parameter_value then null; end;
  v_w := public.class_work_save(v_class,null,v_work); assert public.class_work_save(v_class,v_w,v_work)=v_w and (select count(*) from public.class_work_questions where work_id=v_w)=3, 'a draft is replaced, not added to';
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); assert public.my_class_work()='[]'::jsonb, 'learners do not see drafts';
  begin perform public.my_class_work_open(v_w); raise exception 'drafts are closed'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_edu::text,true);
  begin perform public.class_work_set(v_w,now(),now()-interval '1 hour'); raise exception 'closes in the past'; exception when invalid_parameter_value then null; end;
  perform public.class_work_set(v_w,null,now()+interval '2 days');
  assert (select count(*) from public.user_notifications where resource_id=v_w and notification_type='class_work')=3, 'each learner is told once';
  begin perform public.class_work_save(v_class,v_w,v_work); raise exception 'set work is fixed'; exception when invalid_parameter_value then null; end;
  begin perform public.class_work_delete_draft(v_w); raise exception 'set work stays'; exception when invalid_parameter_value then null; end;

  -- Answering
  perform set_config('request.jwt.claim.sub',v_out::text,true);
  begin perform public.my_class_work_open(v_w); raise exception 'another class'; exception when insufficient_privilege then null; end;
  begin perform public.class_work_hand_in(v_w,'{}',gen_random_uuid()); raise exception 'another class'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); r := public.my_class_work_open(v_w);
  assert r::text not like '%quarters%' and r::text not like '%tops and bottoms%' and not (r->'questions'->0) ? 'answer' and (r->>'answers_shown')::boolean=false, 'no answers before handing in';
  q1:=r->'questions'->0->>'id'; q2:=r->'questions'->1->>'id'; q3:=r->'questions'->2->>'id';
  r := public.class_work_hand_in(v_w,jsonb_build_object(q1,'A',q2,' 0,75',q3,'Same size parts'),v_client);
  assert r->'mine'->>'status'='to_mark' and r->'questions'->0->>'note'='Added tops and bottoms.' and r->'questions'->0->>'explanation'='Use quarters.' and (r->'questions'->1->>'awarded')::numeric=2, 'the answer, the reason and the mix-up come after handing in';
  r := public.class_work_hand_in(v_w,jsonb_build_object(q1,'B'),gen_random_uuid()); assert r->'mine'->'answers'->>q1='A' and (select count(*) from public.class_work_submissions where work_id=v_w)=1, 'handed in once';
  assert not exists (select 1 from public.learner_competency_evidence where learner_user_id=v_l[1]), 'no evidence until it is marked';
  perform set_config('request.jwt.claim.sub',v_l[2]::text,true); perform public.class_work_hand_in(v_w,jsonb_build_object(q1,'B',q2,'1e9999',q3,''),gen_random_uuid());
  assert (select status='marked' and awarded=2 and out_of=8 from public.class_work_submissions where work_id=v_w and learner_user_id=v_l[2]), 'an unanswered written question needs no marking';
  assert (select score_value=25 from public.learner_competency_evidence where learner_user_id=v_l[2] and competency_id=v_c), 'topic evidence';

  -- Marking and results
  select id into v_sub from public.class_work_submissions where work_id=v_w and learner_user_id=v_l[1];
  foreach u in array array[v_other,v_l[1],v_l[2],v_head] loop perform set_config('request.jwt.claim.sub',u::text,true);
    begin perform public.class_work_mark(v_sub,jsonb_build_object(q3,4)); raise exception 'only the class educator may mark'; exception when insufficient_privilege then null; end;
    begin perform public.class_work_results(v_w); raise exception 'only the class educator may read results'; exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',v_edu::text,true);
  begin perform public.class_work_mark(v_sub,jsonb_build_object(q3,5)); raise exception 'above the maximum'; exception when invalid_parameter_value then null; end;
  r := public.class_work_mark(v_sub,jsonb_build_object(q3,4),'Clear reason.'); assert r->>'status'='marked' and (r->>'awarded')::numeric=6, 'marked';
  assert (select score_value=75 from public.learner_competency_evidence where learner_user_id=v_l[1] and competency_id=v_c), 'evidence follows the mark';
  perform public.class_work_mark(v_sub,jsonb_build_object(q3,2),'Checked again.'); assert (select count(*)=1 and max(score_value)=50 from public.learner_competency_evidence where learner_user_id=v_l[1]), 'marking again corrects the same evidence';
  assert (select count(*) from public.user_notifications where resource_id=v_w and recipient_user_id=v_l[1])=2, 'told once that it was marked';
  r := public.class_work_results(v_w); assert jsonb_array_length(r->'learners')=3 and (r->'items'->0->'chosen'->>'A')::int=1 and (r->'items'->0->>'full')::int=1 and r->'before'='null'::jsonb, 'results by question';
  r := public.class_work_list(v_class)->'work'->0; assert (r->>'handed_in')::int=2 and (r->>'to_mark')::int=0 and (r->>'average')::int=38, 'the list counts';

  -- A follow-up compares only learners who did both; answers held back until closing
  v_w2 := public.class_work_save(v_class,null,v_work||jsonb_build_object('follows_id',v_w,'show_answers','closed','questions',jsonb_build_array(v_work->'questions'->0))); perform public.class_work_set(v_w2,null,now()+interval '1 day');
  perform set_config('request.jwt.claim.sub',v_l[3]::text,true); q1:=public.my_class_work_open(v_w2)->'questions'->0->>'id'; perform public.class_work_hand_in(v_w2,jsonb_build_object(q1,'A'),gen_random_uuid());
  perform set_config('request.jwt.claim.sub',v_l[2]::text,true); r := public.class_work_hand_in(v_w2,jsonb_build_object(q1,'B'),gen_random_uuid());
  assert (r->>'answers_shown')::boolean=false and r->'mine'->'awarded'='null'::jsonb and not (r->'questions'->0) ? 'answer', 'marks wait for closing';
  perform set_config('request.jwt.claim.sub',v_edu::text,true); r := public.class_work_results(v_w2)->'before'; assert (r->>'learners')::int=1 and (r->>'first')::int=25 and (r->>'second')::int=100 and (r->>'improved')::int=1, 'before and after, same learner';
  update public.class_work set opens_at=now()-interval '2 days' where id=v_w2; perform public.class_work_close(v_w2);
  perform set_config('request.jwt.claim.sub',v_l[2]::text,true); assert (public.my_class_work_open(v_w2)->>'answers_shown')::boolean, 'shown after closing';
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); begin perform public.class_work_hand_in(v_w2,'{}',gen_random_uuid()); raise exception 'closed'; exception when invalid_parameter_value then null; end;

  -- Families
  perform set_config('request.jwt.claim.sub',v_parent::text,true); begin perform public.class_work_guardian(v_l[1]); raise exception 'no consent'; exception when insufficient_privilege then null; end;
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,learner_consent_status,consent_scopes,consent_version,learner_consent_at,learner_consent_version,verified_by,verified_at) values (v_parent,v_l[1],'parent','active','approved',array['assessment_reports'],'v1',now(),'v1',v_head,now());
  r := public.class_work_guardian(v_l[1]); assert jsonb_array_length(r)=2 and r::text like '%Checked again.%', 'a guardian with consent sees results';

  -- The register
  perform set_config('request.jwt.claim.sub',v_other::text,true); begin perform public.class_register(v_class,v_today); raise exception 'another class'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_edu::text,true); assert jsonb_array_length(public.class_register(v_class,v_today))=3, 'everyone is listed';
  begin perform public.class_register_save(v_class,v_today,jsonb_build_array(jsonb_build_object('learner_user_id',v_out,'status','absent'))); raise exception 'not in the class'; exception when insufficient_privilege then null; end;
  begin perform public.class_register_save(v_class,v_today+1,'[]'); raise exception 'the future'; exception when invalid_parameter_value then null; end;
  assert public.class_register_save(v_class,v_today,(select jsonb_agg(jsonb_build_object('learner_user_id',x,'status','present')) from unnest(v_l) x))=3, 'saved';
  assert not exists (select 1 from public.user_notifications where recipient_user_id=v_parent and notification_type='attendance_update'), 'no message for an ordinary day';
  assert public.class_register_save(v_class,v_today,jsonb_build_array(jsonb_build_object('learner_user_id',v_l[1],'status','absent','note','No message from home'),jsonb_build_object('learner_user_id',v_l[2],'status','present')))=1, 'only changes are written';
  assert (select count(*) from public.user_notifications where recipient_user_id=v_parent and notification_type='attendance_update')=1, 'an absence reaches the family';
  assert (select x->>'absent_30' from jsonb_array_elements(public.class_register(v_class,v_today)) x where x->>'learner_user_id'=v_l[1]::text)='1', 'absences are counted';

  -- The topic plan
  perform public.class_topic_save(v_class,v_c,v_today,v_today,'Used strips.'); r := public.class_topic_plan(v_class,v_fw)->0;
  assert (r->>'taught_on')::date=v_today and (r->>'evidence')::int=3, 'taught, beside what was shown';
  begin perform public.class_topic_save(v_class,v_c,null,v_today+2); raise exception 'taught in the future'; exception when invalid_parameter_value then null; end;
  begin perform public.class_topic_plan(v_class,v_draft_fw); raise exception 'a draft curriculum'; exception when invalid_parameter_value then null; end;

  -- Practicals tell the class
  perform public.science_assign(v_class,'PL-05','guided',now(),now()+interval '1 day'); assert (select count(*) from public.user_notifications where resource_type='science_assignments' and recipient_user_id=any(v_l))=3, 'a practical is announced';

  -- Invitations by email
  insert into public.academies(owner_user_id,name,slug) values (v_edu,'CW Academy','cwa-'||substr(md5(random()::text),1,8)) returning id into v_sub;
  assert public.academy_invite(v_sub,' CW-'||upper(v_other::text)||'@test.invalid','editor')='invited' and public.academy_invite(v_sub,'cw-'||v_other||'@test.invalid','editor')='already_member' and public.academy_invite(v_sub,'nobody@test.invalid','editor')='not_found', 'invited by email, once';
  assert (select count(*) from public.user_notifications where recipient_user_id=v_other and notification_type='invitation')=1, 'the person is told';
  assert public.academy_team(v_sub)->0->>'status'='invited' and public.academy_team(v_sub)->0->>'name' like 'Person %', 'the team has names';
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); begin perform public.academy_team(v_sub); raise exception 'team only'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_other::text,true); begin perform public.academy_invite(v_sub,'cw-'||v_head||'@test.invalid','admin'); raise exception 'only administrators'; exception when insufficient_privilege then null; end;

  -- Direct access as a signed-in person
  execute 'set local role authenticated'; perform set_config('request.jwt.claim.sub',v_l[1]::text,true);
  foreach q1 in array array['class_work','class_work_questions','class_work_keys','class_work_submissions','class_topics'] loop
    begin execute 'select 1 from public.'||q1; raise exception 'tables are closed'; exception when insufficient_privilege then null; end;
  end loop;
end $t$;
rollback;
