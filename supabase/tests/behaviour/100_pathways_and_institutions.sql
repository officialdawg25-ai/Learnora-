-- Pathways and institution behaviour: two-person opportunity verification,
-- expiry and broken-source hiding, My Future Self, roster CSV import and
-- export, and small-cell suppression. CI-only demonstration data, rolled back.
-- NOT real opportunities, institutions or requirements.
begin;
do $t$
declare
  v_cur uuid := gen_random_uuid(); v_ver uuid := gen_random_uuid(); v_mgr uuid := gen_random_uuid(); v_edu uuid := gen_random_uuid();
  v_learner uuid := gen_random_uuid(); v_out uuid := gen_random_uuid();
  v_opp uuid; v_old uuid; v_org uuid; v_pending_org uuid; v_class uuid; v_small uuid; v_fw uuid; c_a uuid;
  r jsonb; i int; v_ids uuid[] := '{}'; v_u uuid;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_cur,'pi-c@test.invalid','{"display_name":"Cur","date_of_birth":"1980-01-01"}'),
    (v_ver,'pi-v@test.invalid','{"display_name":"Ver","date_of_birth":"1980-01-01"}'),
    (v_mgr,'pi-m@test.invalid','{"display_name":"Mgr","date_of_birth":"1980-01-01"}'),
    (v_edu,'pi-e@test.invalid','{"display_name":"Edu","date_of_birth":"1980-01-01"}'),
    (v_learner,'Pi-L@Test.invalid','{"display_name":"Ayanda Demo","date_of_birth":"2009-01-01"}'),
    (v_out,'pi-o@test.invalid','{"display_name":"Out","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_cur,'Cur'),(v_ver,'Ver'),(v_mgr,'Mgr'),(v_edu,'Edu'),(v_learner,'Ayanda Demo'),(v_out,'Out')
    on conflict (id) do update set display_name=excluded.display_name;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_cur,'academic_reviewer',array['opportunity:curate','opportunity:verify'],'active'),
    (v_ver,'academic_reviewer',array['opportunity:verify'],'active');

  -- 1. Curation ---------------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_out::text, true);
  begin
    perform public.upsert_opportunity(jsonb_build_object('title','x','provider_name','y','opportunity_type','bursary','source_url','https://example.org'));
    raise exception 'a non-curator added an opportunity';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_cur::text, true);
  begin
    perform public.upsert_opportunity(jsonb_build_object('title','Demo','provider_name','Demo','opportunity_type','bursary','source_url','http://insecure.example.org'));
    raise exception 'non-https source accepted';
  exception when invalid_parameter_value then null; end;
  v_opp := public.upsert_opportunity(jsonb_build_object('title','Demo engineering bursary (CI)','provider_name','Demo provider','opportunity_type','bursary',
            'description','CI demonstration record','source_url','https://example.org/demo-bursary','deadline',(current_date + 10)::text));
  begin
    perform public.verify_opportunity(v_opp,'publish','Checked the official page');
    raise exception 'the curator verified their own record';
  exception when insufficient_privilege then null; end;
  begin
    update public.learning_opportunities set publication_status='published' where id=v_opp;
    raise exception 'published without verification';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', v_ver::text, true);
  begin
    perform public.verify_opportunity(v_opp,'publish','  ');
    raise exception 'verified without saying what was checked';
  exception when invalid_parameter_value then null; end;
  assert public.verify_opportunity(v_opp,'publish','Title, deadline and provider match the official page')='publish', 'verified';
  r := public.list_opportunities_for_curation();
  assert exists (select 1 from jsonb_array_elements(r) x where (x->>'id')::uuid=v_opp and (x->>'visible_to_learners')::boolean and x->'flags' ? 'deadline_soon'), 'deadline soon flag: '||r::text;
  -- a stale record is flagged and hidden
  insert into public.learning_opportunities(title,provider_name,opportunity_type,source_url,publication_status,created_by,verified_by,verified_at,verification_source,source_status)
    values ('Old demo record','Demo','competition','https://example.org/old','published',v_cur,v_ver,now()-interval '200 days','CI','ok') returning id into v_old;
  r := public.list_opportunities_for_curation();
  assert exists (select 1 from jsonb_array_elements(r) x where (x->>'id')::uuid=v_old and not (x->>'visible_to_learners')::boolean and x->'flags' ? 'review_due' and x->'flags' ? 'hidden_stale'), 'stale: '||r::text;

  -- 2. My Future Self -----------------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  r := public.save_my_aspiration('I want to build bridges', array['Engineering',' engineering ',''], jsonb_build_array(jsonb_build_object('text','Keep doing maths'), jsonb_build_object('text','  ')));
  assert r #>> '{aspiration,interests}' = '["engineering"]' and jsonb_array_length(r #> '{aspiration,steps}')=1, 'cleaned: '||r::text;
  assert jsonb_array_length(r->'related')=1 and r->'related'->0->>'title' like 'Demo engineering%', 'related verified record only: '||r::text;
  assert r->>'note' like 'Requirements change every year%', 'points to the official page';
  -- an edit sends the record back for verification and it disappears for learners
  perform set_config('request.jwt.claim.sub', v_cur::text, true);
  perform public.upsert_opportunity(jsonb_build_object('id',v_opp,'title','Demo engineering bursary (CI)','provider_name','Demo provider','opportunity_type','bursary','source_url','https://example.org/demo-bursary'));
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  assert jsonb_array_length(public.my_future_self()->'related')=0, 'edited record hidden until verified again';
  perform set_config('request.jwt.claim.sub', v_ver::text, true);
  perform public.verify_opportunity(v_opp,'publish','Rechecked');
  perform public.mark_opportunity_source(v_opp,'broken');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  assert jsonb_array_length(public.my_future_self()->'related')=0, 'broken source hidden';
  perform set_config('request.jwt.claim.sub', v_ver::text, true);
  perform public.mark_opportunity_source(v_opp,'ok');

  -- 3. Roster import and export -------------------------------------------------
  insert into public.user_roles(user_id,role,status) values (v_mgr,'institution','active'),(v_edu,'educator','active') on conflict do nothing;
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'PI School','pi-school-'||substr(md5(random()::text),1,8),'school',v_mgr,'active') returning id into v_org;
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'PI Pending','pi-pending-'||substr(md5(random()::text),1,8),'school',v_mgr,'pending') returning id into v_pending_org;
  insert into public.organisation_memberships(organisation_id,user_id,role,status) values (v_org,v_mgr,'admin','active'),(v_pending_org,v_mgr,'admin','active');
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Grade 10 A',v_mgr) returning id into v_class;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Small class',v_mgr) returning id into v_small;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  begin
    perform public.import_class_roster(v_class, jsonb_build_array(jsonb_build_object('email','pi-l@test.invalid')));
    raise exception 'an educator without a management role imported a roster';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  declare v_pclass uuid; begin
    insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_pending_org,'P',v_mgr) returning id into v_pclass;
    perform public.import_class_roster(v_pclass, jsonb_build_array(jsonb_build_object('email','pi-l@test.invalid')));
    raise exception 'a pending organisation imported a roster';
  exception when insufficient_privilege then null; end;
  r := public.import_class_roster(v_class, jsonb_build_array(
         jsonb_build_object('email',' PI-L@test.invalid ','role','learner'),
         jsonb_build_object('email','pi-e@test.invalid','role','educator'),
         jsonb_build_object('email','nobody@test.invalid'),
         jsonb_build_object('email','not-an-email'),
         jsonb_build_object('email','pi-o@test.invalid','role','headmaster')));
  assert (r->>'invited')::int=2 and (r->>'not_found')::int=1 and (r->>'rejected')::int=2, 'import counts: '||r::text;
  assert exists (select 1 from public.class_memberships where class_id=v_class and user_id=v_learner and role='learner' and status='invited'), 'invited, not joined';
  r := public.import_class_roster(v_class, jsonb_build_array(jsonb_build_object('email','pi-l@test.invalid')));
  assert (r->>'already_member')::int=1, 'second import is idempotent';
  assert exists (select 1 from public.audit_events where action='class_roster.imported' and resource_id=v_class), 'audited';
  r := public.export_class_roster(v_class);
  assert jsonb_array_length(r)=2 and r::text not like '%@%', 'export has no emails: '||r::text;
  begin
    perform public.import_class_roster(v_class, (select jsonb_agg(jsonb_build_object('email','x'||g||'@test.invalid')) from generate_series(1,201) g));
    raise exception '201 rows accepted';
  exception when invalid_parameter_value then null; end;

  -- 4. Coverage with small-cell suppression --------------------------------------
  perform set_config('request.jwt.claim.sub', v_cur::text, true);
  insert into public.platform_administrators(user_id,role,permissions,status) values (v_out,'academic_reviewer',array['curriculum:import','curriculum:review'],'active');
  perform set_config('request.jwt.claim.sub', v_out::text, true);
  r := public.import_competency_framework(jsonb_build_object('code','demo-pi-'||substr(md5(random()::text),1,6),'name','PI demo (CI only)',
    'source', jsonb_build_object('title','CI demonstration data, not a curriculum'),
    'competencies', jsonb_build_array(jsonb_build_object('code','A','title','PI topic A'))));
  v_fw := (r->>'framework_id')::uuid;
  select id into c_a from public.competencies where framework_id=v_fw and code='A';
  for i in 1..7 loop
    v_u := gen_random_uuid(); v_ids := v_ids || v_u;
    insert into auth.users(id,email,raw_user_meta_data) values (v_u,'pi-k'||i||'@test.invalid','{"date_of_birth":"2009-01-01"}');
    insert into public.profiles(id,display_name) values (v_u,'K'||i) on conflict (id) do nothing;
    insert into public.class_memberships(class_id,user_id,role,status,created_by) values (v_class,v_u,'learner','active',v_mgr);
    insert into public.learner_competency_mastery(learner_user_id,competency_id,mastery_state,certainty,confidence,evidence_count,evaluated_at)
      values (v_u,c_a,case when i<=5 then 'developing' else 'mastered' end,'enough_evidence',0.8,3,now());
  end loop;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values (v_small,v_ids[1],'learner','active',v_mgr),(v_small,v_ids[2],'learner','active',v_mgr);
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  begin
    perform public.institution_coverage(v_org);
    raise exception 'an educator saw organisation coverage';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_mgr::text, true);
  r := public.institution_coverage(v_org);
  assert exists (select 1 from jsonb_array_elements(r->'classes') c where c->>'name'='Small class' and (c->>'suppressed')::boolean and c->'learners'='null'::jsonb), 'small class suppressed: '||r::text;
  assert exists (select 1 from jsonb_array_elements(r->'classes') c where c->>'name'='Grade 10 A' and (c->>'learners')::int=7), 'big class shown';
  assert exists (select 1 from jsonb_array_elements(r->'topics') t where t->>'class'='Grade 10 A' and (t->>'learners_with_evidence')::int=7
                   and (t->>'split_suppressed')::boolean and t->'developing_or_below'='null'::jsonb and t->'demonstrated_or_mastered'='null'::jsonb),
         'split hidden because one side has 2: '||r::text;
  assert not exists (select 1 from jsonb_array_elements(r->'topics') t where t->>'class'='Small class'), 'small class topics not shown';
end $t$;

-- RLS: aspirations are private; learners see only current, verified opportunities.
do $t$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,raw_user_meta_data) values (a,'pi-ra@test.invalid','{"date_of_birth":"2009-01-01"}'),(b,'pi-rb@test.invalid','{"date_of_birth":"2009-01-01"}');
  insert into public.profiles(id,display_name) values (a,'RA'),(b,'RB') on conflict (id) do nothing;
  insert into public.learner_aspirations(learner_user_id,statement) values (a,'A private hope');
  insert into public.learning_opportunities(title,provider_name,opportunity_type,source_url,publication_status) values ('Draft demo','Demo','bursary','https://example.org/d','draft');
  perform set_config('pi.b', b::text, true);
end $t$;
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('pi.b'), true);
do $t$ begin
  assert (select count(*) from public.learner_aspirations)=0, 'no one else''s aspiration';
  assert (select count(*) from public.learning_opportunities where title='Draft demo')=0, 'drafts hidden';
  assert (select count(*) from public.learning_opportunities where title='Old demo record')=0, 'stale hidden';
  assert not has_table_privilege('authenticated','public.learner_aspirations','insert'), 'writes only through the function';
  assert not has_table_privilege('authenticated','public.roster_imports','select'), 'import log is not readable';
end $t$;
reset role;
set local role anon;
do $t$ begin
  -- anon has no table grant after the anonymous-grant hardening; if one is ever added, drafts must still be hidden
  if has_table_privilege('anon','public.learning_opportunities','select') then
    assert (select count(*) from public.learning_opportunities where title='Draft demo')=0, 'anon: drafts hidden';
  end if;
  assert not has_function_privilege('anon','public.my_future_self()','execute'), 'anon cannot call learner functions';
  assert not has_function_privilege('anon','public.import_class_roster(uuid,jsonb)','execute'), 'anon cannot import';
  raise notice 'Pathways and institutions behaviour passed';
end $t$;
reset role;
rollback;
