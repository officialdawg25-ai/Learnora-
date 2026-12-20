-- ChemLab foundation behaviour: release gates, assignments, row-level access,
-- educator marking and the guardian summary. CI-only data, rolled back.
begin;
do $t$
declare
  v_owner uuid := gen_random_uuid(); v_sci uuid := gen_random_uuid(); v_cur uuid := gen_random_uuid(); v_saf uuid := gen_random_uuid();
  v_edu uuid := gen_random_uuid(); v_other_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid(); v_other uuid := gen_random_uuid();
  v_parent uuid := gen_random_uuid(); v_stranger uuid := gen_random_uuid();
  v_rel uuid; v_org uuid; v_class uuid; v_asg uuid; v_att uuid; v_other_att uuid; v_report uuid; r jsonb; n int;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_owner,'cl-o@test.invalid','{"display_name":"O","date_of_birth":"1980-01-01"}'),
    (v_sci,'cl-s@test.invalid','{"display_name":"S","date_of_birth":"1980-01-01"}'),
    (v_cur,'cl-c@test.invalid','{"display_name":"C","date_of_birth":"1980-01-01"}'),
    (v_saf,'cl-f@test.invalid','{"display_name":"F","date_of_birth":"1980-01-01"}'),
    (v_edu,'cl-e@test.invalid','{"display_name":"E","date_of_birth":"1980-01-01"}'),
    (v_other_edu,'cl-x@test.invalid','{"display_name":"X","date_of_birth":"1980-01-01"}'),
    (v_learner,'cl-l@test.invalid','{"display_name":"Lerato Demo","date_of_birth":"2009-01-01"}'),
    (v_other,'cl-m@test.invalid','{"display_name":"M","date_of_birth":"2009-01-01"}'),
    (v_parent,'cl-p@test.invalid','{"display_name":"P","date_of_birth":"1980-01-01"}'),
    (v_stranger,'cl-q@test.invalid','{"display_name":"Q","date_of_birth":"1980-01-01"}');
  insert into public.profiles(id,display_name) values (v_owner,'O'),(v_sci,'S'),(v_cur,'C'),(v_saf,'F'),(v_edu,'E'),(v_other_edu,'X'),
    (v_learner,'Lerato Demo'),(v_other,'M'),(v_parent,'P'),(v_stranger,'Q') on conflict (id) do update set display_name=excluded.display_name;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_owner,'academic_reviewer',array['chemlab:release'],'active'),
    (v_sci,'academic_reviewer',array['chemlab:review'],'active'),
    (v_cur,'academic_reviewer',array['chemlab:review'],'active'),
    (v_saf,'academic_reviewer',array['chemlab:review','chemlab:release'],'active');
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','active'),(v_other_edu,'educator','active'),
    (v_learner,'learner','active'),(v_other,'learner','active') on conflict (user_id,role) do update set status='active';

  -- 1. Release governance -----------------------------------------------------
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  begin
    perform public.chemlab_stage_release('0.1.0-draft','abcdef0123456789','chemlab-engine/0.1.0','{}');
    raise exception 'a learner must not stage releases';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  v_rel := public.chemlab_stage_release('0.1.0-draft','abcdef0123456789','chemlab-engine/0.1.0','{"review_status":"draft"}');
  begin
    perform public.chemlab_set_release_status(v_rel,'published','https://ci.example/run/1');
    raise exception 'publishing without reviews must fail';
  exception when check_violation then null; end;
  perform public.chemlab_set_release_status(v_rel,'pilot');
  -- the author cannot review their own release
  update public.platform_administrators set permissions = array['chemlab:release','chemlab:review'] where user_id = v_owner;
  begin
    perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','scientific','approval','self');
    raise exception 'author self-review must fail';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_sci::text, true);
  perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','scientific','approval','pH model checked');
  perform set_config('request.jwt.claim.sub', v_cur::text, true);
  perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','curriculum','approval','CAPS link checked');
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  begin
    perform public.chemlab_set_release_status(v_rel,'published','https://ci.example/run/1');
    raise exception 'publishing without a safety approval must fail';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', v_saf::text, true);
  perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','safety','approval','hazards checked');
  perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','scientific','incident','titre drift reported');
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  begin
    perform public.chemlab_set_release_status(v_rel,'published','https://ci.example/run/1');
    raise exception 'an open incident must block publishing';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', v_sci::text, true);
  perform pg_sleep(0.01);
  perform public.chemlab_review_release(v_rel,'pack:0.1.0-draft','scientific','approval','incident resolved');
  perform set_config('request.jwt.claim.sub', v_owner::text, true);
  begin
    perform public.chemlab_set_release_status(v_rel,'published',null);
    raise exception 'publishing without a CI link must fail';
  exception when check_violation then null; end;
  assert public.chemlab_set_release_status(v_rel,'published','https://ci.example/run/1')='published', 'publish';
  assert (select count(*) from public.audit_events where resource_id=v_rel)>=6, 'release actions audited';

  -- 2. Assignments ----------------------------------------------------------------
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'CL School','cl-school-'||substr(md5(random()::text),1,8),'school',v_edu,'active') returning id into v_org;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'12A',v_edu) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values
    (v_class,v_edu,'educator','active',v_edu),(v_class,v_learner,'learner','active',v_edu);
  perform set_config('request.jwt.claim.sub', v_other_edu::text, true);
  begin
    perform public.chemlab_assign(v_class,'CL-01',now(),now()+interval '7 days');
    raise exception 'an educator outside the class must not assign';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  v_asg := public.chemlab_assign(v_class,'CL-01',now(),now()+interval '7 days','limited',true,'Bring your calculator.');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  assert (select count(*) from public.chemlab_my_assignments())=1, 'learner sees the class assignment';
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  assert (select count(*) from public.chemlab_my_assignments())=0, 'non-member sees no assignment';

  -- 3. Attempts are written by the service role (the replaying Edge Function) -------
  insert into public.chemlab_attempts(client_attempt_id,learner_user_id,release_id,assignment_id,experiment_id,engine_version,seed,seed_source,mode,status,action_count,verified_results,submitted_at,verified_at)
    values (gen_random_uuid(),v_learner,v_rel,v_asg,'CL-01','chemlab-engine/0.1.0',12345,'server','assessed','verified',120,
            '{"learner":{"c-naoh":0.1012},"hazards":[{"scenario":"HZ-SPILL-1"}]}',now(),now()) returning id into v_att;
  insert into public.chemlab_attempts(client_attempt_id,learner_user_id,release_id,experiment_id,engine_version,seed,seed_source,mode)
    values (gen_random_uuid(),v_other,v_rel,'CL-02','chemlab-engine/0.1.0',7,'client','guided') returning id into v_other_att;
  begin
    insert into public.chemlab_attempts(client_attempt_id,learner_user_id,release_id,experiment_id,engine_version,seed,seed_source,mode)
      values (gen_random_uuid(),v_learner,v_rel,'CL-01','chemlab-engine/0.1.0',1,'client','assessed');
    raise exception 'assessed attempts must use a server seed';
  exception when check_violation then null; end;
  begin
    update public.chemlab_attempts set status='verified' where id=v_other_att;
    raise exception 'verified needs verified results';
  exception when check_violation then null; end;
  insert into public.chemlab_measurements(attempt_id,seq,instrument_id,quantity,unit,true_value,displayed_value) values (v_att,40,'balance-1','mass','g',1.2606,1.26);
  insert into public.chemlab_reports(attempt_id,body) values (v_att,'{"calcs":{"c-naoh":0.1012}}') returning id into v_report;
  insert into public.chemlab_report_marks(report_id,criterion_id,awarded,max,source,evidence) values (v_report,'R4',2,2,'auto','concordant');
  begin
    insert into public.chemlab_report_marks(report_id,criterion_id,awarded,max,source) values (v_report,'R5',3,2,'auto');
    raise exception 'marks above the maximum must fail';
  exception when check_violation then null; end;

  -- Row-level access as the authenticated role
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.chemlab_attempts)=1, 'learner sees only their own attempt';
  assert (select count(*) from public.chemlab_measurements)=1 and (select count(*) from public.chemlab_report_marks)=1, 'own measurements and marks';
  begin
    insert into public.chemlab_attempts(client_attempt_id,learner_user_id,release_id,experiment_id,engine_version,seed,seed_source,mode)
      values (gen_random_uuid(),v_learner,v_rel,'CL-01','x.y.z',1,'client','guided');
    raise exception 'clients must not insert attempts';
  exception when insufficient_privilege then null; end;
  begin
    update public.chemlab_attempts set verified_results='{"learner":{"c-naoh":0.1}}' where id=v_att;
    raise exception 'clients must not change results';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.chemlab_report_marks(report_id,criterion_id,awarded,max,source,marked_by) values (v_report,'R8',3,3,'educator',v_learner);
    raise exception 'learners must not write marks';
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claim.sub', v_other::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.chemlab_attempts where learner_user_id=v_learner)=0, 'other learners cannot read the attempt';
  assert (select count(*) from public.chemlab_reports)=0, 'other learners cannot read the report';
  reset role;
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.chemlab_attempts)=1, 'class educator sees the assigned attempt only';
  reset role;
  perform set_config('request.jwt.claim.sub', v_other_edu::text, true);
  execute 'set local role authenticated';
  assert (select count(*) from public.chemlab_attempts)=0, 'an unrelated educator sees nothing';
  assert (select count(*) from public.chemlab_content_releases where status='published')=1, 'published releases are readable';
  assert (select count(*) from public.chemlab_reviews)=0, 'reviews are not visible to educators';
  reset role;

  -- 4. Educator overview and marking --------------------------------------------
  perform set_config('request.jwt.claim.sub', v_edu::text, true);
  r := public.chemlab_class_overview(v_asg);
  assert jsonb_array_length(r)=1 and r->0->>'status'='verified' and (r->0->>'hazards')::int=1, 'overview: '||r::text;
  perform public.chemlab_mark_report(v_report,'R8',2,3,'Good error analysis');
  perform public.chemlab_mark_report(v_report,'R8',3,3,'Re-marked after moderation');
  assert (select awarded from public.chemlab_report_marks where report_id=v_report and criterion_id='R8' and source='educator')=3, 'mark updated in place';
  assert (select count(*) from public.audit_events where resource_id=v_report and action='chemlab.report.marked')=2, 'marks audited';
  perform set_config('request.jwt.claim.sub', v_other_edu::text, true);
  begin
    perform public.chemlab_mark_report(v_report,'R8',0,3,'');
    raise exception 'an unrelated educator must not mark';
  exception when insufficient_privilege then null; end;
  begin
    perform public.chemlab_class_overview(v_asg);
    raise exception 'an unrelated educator must not see the overview';
  exception when insufficient_privilege then null; end;

  -- 5. Guardian summary needs consent --------------------------------------------
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,consent_scopes,consent_version,verified_by,verified_at,learner_consent_status,learner_consent_at,learner_consent_version)
    values (v_parent,v_learner,'parent','active',array['assessment_reports'],'v1',v_edu,now(),'approved',now(),'v1');
  perform set_config('request.jwt.claim.sub', v_stranger::text, true);
  begin
    perform public.chemlab_guardian_summary(v_learner);
    raise exception 'an unconnected adult must not see the summary';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_parent::text, true);
  r := public.chemlab_guardian_summary(v_learner);
  assert jsonb_array_length(r)=1 and (r->0->'educator_marks'->>'awarded')::numeric=3, 'guardian summary: '||r::text;
  assert r::text not like '%seed%' and r::text not like '%actions%', 'no raw logs for guardians';

  -- 6. Entitlement features exist and are granted to no plan --------------------------
  select count(*) into n from public.platform_features where code in ('chemlab.access','chemlab.assessed_practical','ai.chemlab.explain');
  assert n=3, 'chemlab feature codes';
  assert not exists (select 1 from public.plan_features where feature_code like 'chemlab.%' or feature_code='ai.chemlab.explain'), 'granted to no plan';
  raise notice 'chemlab behaviour passed';
end $t$;
rollback;
