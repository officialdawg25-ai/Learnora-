-- Science & Discovery for schools: who can assign, see, mark and count what. CI-only data, rolled back.
begin;
do $t$
declare
  v_edu uuid := gen_random_uuid(); v_other_edu uuid := gen_random_uuid(); v_head uuid := gen_random_uuid(); v_official uuid := gen_random_uuid(); v_admin uuid := gen_random_uuid(); v_stranger uuid := gen_random_uuid(); v_parent uuid := gen_random_uuid();
  v_l uuid[] := array(select gen_random_uuid() from generate_series(1,6)); v_org uuid; v_org2 uuid; v_class uuid; v_a uuid; v_t uuid; r jsonb; i int; u uuid;
begin
  foreach u in array v_l || array[v_edu,v_other_edu,v_head,v_official,v_admin,v_stranger,v_parent] loop
    insert into auth.users(id,email,raw_user_meta_data) values (u,'sc-'||u||'@test.invalid','{"display_name":"P","date_of_birth":"1990-01-01"}');
    insert into public.profiles(id,display_name) values (u,'Person '||left(u::text,4)) on conflict (id) do update set display_name=excluded.display_name;
  end loop;
  insert into public.user_roles(user_id,role,status) select x,'learner','active' from unnest(v_l) x on conflict (user_id,role) do update set status='active';
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','active'),(v_other_edu,'educator','active'),(v_head,'institution','active') on conflict (user_id,role) do update set status='active';
  insert into public.platform_administrators(user_id,role,permissions,status) values (v_admin,'academic_reviewer',array['science:region'],'active');
  insert into public.organisations(name,slug,organisation_type,created_by,status) values ('SC School','sc-'||substr(md5(random()::text),1,8),'school',v_head,'active') returning id into v_org;
  insert into public.organisations(name,slug,organisation_type,created_by,status) values ('SC Far','sc-'||substr(md5(random()::text),1,8),'school',v_stranger,'active') returning id into v_org2;
  insert into public.organisation_memberships(organisation_id,user_id,role,status) values (v_org,v_head,'admin','active');
  insert into public.institution_classes(organisation_id,name,created_by) values (v_org,'10A',v_head) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) select v_class,x,'learner','active',v_head from unnest(v_l) x;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values (v_class,v_edu,'educator','active',v_head);

  -- Assigning
  foreach u in array array[v_other_edu,v_l[1],v_head] loop
    perform set_config('request.jwt.claim.sub',u::text,true);
    begin perform public.science_assign(v_class,'PL-05','guided',now(),now()+interval '1 day'); raise exception 'only the class educator may assign'; exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub',v_edu::text,true);
  begin perform public.science_assign(v_class,'CL-01','guided',now(),now()+interval '1 day'); raise exception 'ChemLab practicals have their own route'; exception when check_violation then null; end;
  begin perform public.science_assign(v_class,'PL-05','guided',now(),now()-interval '1 day'); raise exception 'must close after opening'; exception when check_violation then null; end;
  v_a := public.science_assign(v_class,'PL-05','assess',now()-interval '1 hour',now()+interval '1 day','Work alone.');
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); assert jsonb_array_length(public.science_my_assignments())=1, 'the learner sees it';
  perform set_config('request.jwt.claim.sub',v_stranger::text,true); assert jsonb_array_length(public.science_my_assignments())=0, 'others do not';

  -- Attempts come from the server only; the device may only say how far it is
  insert into public.science_attempts(client_attempt_id,assignment_id,learner_user_id,experiment_id,engine_version,seed) values (gen_random_uuid(),v_a,v_l[1],'PL-05','e/1',5) returning id into v_t;
  begin insert into public.science_attempts(client_attempt_id,assignment_id,learner_user_id,experiment_id,engine_version,seed) values (gen_random_uuid(),v_a,v_l[1],'PL-05','e/1',6); raise exception 'one open attempt at a time'; exception when unique_violation then null; end;
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); perform public.science_checkin(v_t,3,4,1,true);
  perform set_config('request.jwt.claim.sub',v_l[2]::text,true); perform public.science_checkin(v_t,60,99,9,false);
  assert (select steps_done=3 and readings=4 and help_requested_at is not null from public.science_attempts where id=v_t), 'only the owner can report progress';
  begin perform public.science_class_overview(v_a); raise exception 'learners must not see the class'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_edu::text,true); r := public.science_class_overview(v_a);
  assert jsonb_array_length(r->'learners')=6 and r->'learners'->0->>'attempt_id'=v_t::text, 'a raised hand comes first';
  begin perform public.science_give_feedback(v_t,'Well done',5,5); raise exception 'nothing to mark yet'; exception when invalid_parameter_value then null; end;
  update public.science_attempts set status='verified',submitted_at=now(),auto_awarded=6,auto_max=8,actions='[]',rubric='[{"id":"range","description":"Range","marks":2,"awarded":0},{"id":"a","description":"Answer","marks":2,"awarded":2}]' where id=v_t;
  r := public.science_class_overview(v_a); assert (r->'missed'->0->>'id')='range' and (r->'missed'->0->>'missed')::int=1 and (r->'missed'->1->>'missed')::int=0, 'missed checks are counted';
  perform public.science_give_feedback(v_t,'Spread your readings.',7,10); begin perform public.science_give_feedback(v_t,'x',11,10); raise exception 'a mark above the maximum'; exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub',v_other_edu::text,true);
  begin perform public.science_give_feedback(v_t,'x'); raise exception 'other educators must not mark'; exception when insufficient_privilege then null; end;
  begin perform public.science_class_report(v_class); raise exception 'other educators must not see the report'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_l[1]::text,true); begin perform public.science_give_feedback(v_t,'x',10,10); raise exception 'learners must not mark themselves'; exception when insufficient_privilege then null; end;
  assert public.science_my_assignments()->0->>'feedback'='Spread your readings.', 'the learner reads the feedback';
  perform set_config('request.jwt.claim.sub',v_edu::text,true); r := public.science_class_report(v_class);
  assert (r->'assignments'->0->>'handed_in')::int=1 and (r->'assignments'->0->>'average')::int=75 and (r->>'learner_count')::int=6, 'class report';

  -- Row level access as the authenticated role
  execute 'set local role authenticated';
  assert (select count(*) from public.science_attempts)=1, 'staff read the attempt';
  perform set_config('request.jwt.claim.sub',v_l[2]::text,true); assert (select count(*) from public.science_attempts)=0, 'classmates do not'; assert (select count(*) from public.science_assignments)=1, 'members read the assignment';
  begin insert into public.science_attempts(client_attempt_id,assignment_id,learner_user_id,experiment_id,engine_version,seed) values (gen_random_uuid(),v_a,v_l[2],'PL-05','e/1',5); raise exception 'clients must not write attempts'; exception when insufficient_privilege then null; end;
  begin update public.science_attempts set auto_awarded=8; raise exception 'clients must not change marks'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.science_device_reports; raise exception 'device reports are read through the school view'; exception when insufficient_privilege then null; end;
  begin perform private.science_school_numbers(v_org); raise exception 'the helper is private'; exception when insufficient_privilege then null; end;
  reset role;

  -- Guardian
  perform set_config('request.jwt.claim.sub',v_parent::text,true); begin perform public.science_guardian_summary(v_l[1]); raise exception 'needs consent'; exception when insufficient_privilege then null; end;

  -- School view: small groups are hidden
  perform set_config('request.jwt.claim.sub',v_edu::text,true); begin perform public.science_school_overview(v_org); raise exception 'managers only'; exception when insufficient_privilege then null; end;
  perform public.science_record_training('first-lesson',3,5); perform public.science_record_training('first-lesson',2,5);
  perform set_config('request.jwt.claim.sub',v_l[3]::text,true); begin perform public.science_record_training('first-lesson',5,5); raise exception 'educators only'; exception when insufficient_privilege then null; end;
  perform public.science_report_device(v_org,'{"display_level":"low","works_3d":true,"frames_per_second":24,"offline_ready":true,"storage_ok":true,"connection":"slow","issue":"Gets warm"}');
  begin perform public.science_report_device(v_org2,'{"display_level":"low","works_3d":true,"offline_ready":true,"storage_ok":true,"connection":"slow"}'); raise exception 'only your own school'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_head::text,true); r := public.science_school_overview(v_org);
  assert (r->'numbers'->>'learners')::int=6 and r->'numbers'->>'active_learners' is null and r->'numbers'->>'average' is null and r->'practicals'->0->>'learners_handed_in' is null, 'one learner''s work is not shown';
  assert (r->'numbers'->>'educators_trained')::int=1 and (select score from public.science_training where user_id=v_edu)=3, 'the best training score is kept'; assert r->'issues'->0->>'issue'='Gets warm' and not (r->'issues'->0 ? 'reported_by'), 'issues have no name';
  for i in 2..5 loop insert into public.science_attempts(client_attempt_id,assignment_id,learner_user_id,experiment_id,engine_version,seed,status,submitted_at,auto_awarded,auto_max,rubric,actions) values (gen_random_uuid(),v_a,v_l[i],'PL-05','e/1',5,'verified',now(),8,8,'[]','[]'); end loop;
  r := public.science_school_overview(v_org); assert (r->'numbers'->>'active_learners')::int=5 and (r->'numbers'->>'average')::int=95, 'five learners are shown';

  -- District view
  perform public.science_save_site(v_org,'{"province":"Limpopo","district":"Mopani East","laboratory":"none","electricity":"unreliable","internet":"unreliable","learner_devices":30}');
  begin perform public.science_save_site(v_org2,'{"province":"Limpopo","district":"Mopani East","laboratory":"none","electricity":"none","internet":"none","learner_devices":0}'); raise exception 'not their school'; exception when insufficient_privilege then null; end;
  begin perform public.science_grant_region('sc-'||v_official||'@test.invalid','Limpopo'); raise exception 'needs the permission'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_official::text,true); begin perform public.science_region_overview(); raise exception 'no region yet'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',v_admin::text,true); perform public.science_grant_region('sc-'||v_official||'@test.invalid','Limpopo','Vhembe');
  perform set_config('request.jwt.claim.sub',v_official::text,true); assert jsonb_array_length(public.science_region_overview()->'schools')=0, 'another district''s school is not shown';
  perform set_config('request.jwt.claim.sub',v_admin::text,true); perform public.science_grant_region('sc-'||v_official||'@test.invalid','Limpopo','mopani east');
  perform set_config('request.jwt.claim.sub',v_official::text,true); r := public.science_region_overview(); assert jsonb_array_length(r->'schools')=1 and r::text not like '%Person %' and r::text not like '%10A%', 'schools only, no people or classes';
  assert (select count(*) from public.audit_events where action='science.region.viewed' and actor_user_id=v_official)=2, 'every look is recorded';
  perform set_config('request.jwt.claim.sub',v_admin::text,true); perform public.science_grant_region('sc-'||v_official||'@test.invalid','Limpopo','Mopani East',true); perform public.science_grant_region('sc-'||v_official||'@test.invalid','Limpopo','Vhembe',true);
  perform set_config('request.jwt.claim.sub',v_official::text,true); begin perform public.science_region_overview(); raise exception 'access ends when it is taken back'; exception when insufficient_privilege then null; end;
  raise notice 'science institutions behaviour: all checks passed';
end
$t$;
rollback;
