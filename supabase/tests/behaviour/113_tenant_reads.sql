-- Class, institution and live-class lists show exactly the signed-in person's own, and the marking count matches their courses.
-- CI-only data, rolled back.
begin;
do $t$
declare
  v_mgr uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid(); v_invited uuid := gen_random_uuid(); v_out uuid := gen_random_uuid();
  o1 uuid; o2 uuid; c1 uuid; c2 uuid; v_ac uuid; v_course uuid; v_test uuid; v_who uuid; v_got text; v_want text; r jsonb;
begin
  insert into auth.users(id,email) select x, x || '@test.invalid' from unnest(array[v_mgr,v_edu,v_learner,v_invited,v_out]) x;
  insert into public.profiles(id,display_name) select x, 'P' from unnest(array[v_mgr,v_edu,v_learner,v_invited,v_out]) x on conflict (id) do nothing;
  delete from public.user_roles where user_id in (v_mgr,v_edu,v_learner,v_invited,v_out);
  insert into public.user_roles(user_id,role,status) values (v_mgr,'institution','active'),(v_edu,'educator','active'),(v_learner,'learner','active'),(v_invited,'learner','active'),(v_out,'educator','active');
  insert into public.organisations(name,slug,organisation_type,created_by,status) values ('One','tr-1-'||substr(v_mgr::text,1,8),'school',v_mgr,'active') returning id into o1;
  insert into public.organisations(name,slug,organisation_type,created_by,status) values ('Two','tr-2-'||substr(v_mgr::text,1,8),'school',v_out,'active') returning id into o2;
  delete from public.organisation_memberships where organisation_id in (o1,o2);
  insert into public.organisation_memberships(organisation_id,user_id,role,status) values (o1,v_mgr,'owner','active');
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),o1,'C1',v_mgr) returning id into c1;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),o2,'C2',v_out) returning id into c2;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values (c1,v_edu,'educator','active',v_mgr),(c1,v_learner,'learner','active',v_mgr),(c1,v_invited,'learner','invited',v_mgr);
  insert into public.live_class_sessions(class_id,educator_user_id,title,scheduled_start,scheduled_end,created_by) values
    (c1,v_edu,'Live one',now(),now()+interval '1 hour',v_edu),(c2,v_out,'Live two',now(),now()+interval '1 hour',v_out);
  insert into public.academies(owner_user_id,name,slug,status) values (v_edu,'A','tr-'||substr(v_edu::text,1,8),'published') returning id into v_ac;
  insert into public.courses(academy_id,created_by,title,slug,publication_status) values (v_ac,v_edu,'K','tr-c','published') returning id into v_course;
  insert into public.class_courses(class_id,course_id,assigned_by) values (c1,v_course,v_mgr);
  insert into public.assessments(course_id,created_by,title,publication_status) values (v_course,v_edu,'T','published') returning id into v_test;
  insert into public.assessment_attempts(assessment_id,learner_id,attempt_number,status) values (v_test,v_learner,1,'submitted'),(v_test,v_learner,2,'graded'),(v_test,v_invited,1,'submitted');

  -- who | classes, institutions, live classes, submissions to mark
  for v_who, v_want in values (v_mgr,'C1|One||2'), (v_edu,'C1||Live one|2'), (v_learner,'C1||Live one|0'), (v_invited,'C1|||0'), (v_out,'|||0') loop
    perform set_config('request.jwt.claim.sub', v_who::text, true);
    set local role authenticated;
    select concat_ws('|', (select coalesce(string_agg(name, ','), '') from public.institution_classes), (select coalesce(string_agg(name, ','), '') from public.organisations),
                          (select coalesce(string_agg(title, ','), '') from public.live_class_sessions), public.my_marking_count()) into v_got;
    reset role;
    assert v_got = v_want, format('sees %s, expected %s', v_got, v_want);
  end loop;

  -- Losing the role or leaving the class closes the door at once.
  update public.user_roles set status = 'suspended' where user_id = v_edu;
  update public.class_memberships set status = 'left' where user_id = v_learner;
  foreach v_who in array array[v_edu, v_learner] loop
    perform set_config('request.jwt.claim.sub', v_who::text, true);
    set local role authenticated;
    select concat_ws('|', (select count(*) from public.institution_classes), (select count(*) from public.live_class_sessions), public.my_marking_count()) into v_got;
    reset role;
    assert v_got = '0|0|0', 'access ends: ' || v_got;
  end loop;

  -- Entitlements: the page and the single check agree for every feature.
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.my_entitlements();
  assert r->'plans' ? 'learner_free' and not exists (select 1 from public.platform_features f where r->'features'->f.code is distinct from private.resolve_entitlement(v_learner, f.code)), 'entitlements agree';
  perform set_config('request.jwt.claim.sub', '', true);
  assert public.my_entitlements() is null, 'signed out: nothing';
  assert not has_function_privilege('anon','public.my_marking_count()','execute') and not has_function_privilege('authenticated','private.resolve_entitlement(uuid,text,text[])','execute'), 'grants';
  raise notice 'tenant read checks passed';
end $t$;
rollback;
