-- Visual registry behaviour: who can see, map and review widgets; the review
-- checklist; author/reviewer separation; withdrawn versions; presets; gaps.
-- CI-only data, rolled back.
begin;
do $t$
declare
  v_author uuid := gen_random_uuid(); v_reviewer uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid();
  v_fw uuid; v_comp uuid; v_draft_comp uuid; v_tpl uuid; v_quad uuid; v_new uuid; r jsonb; n int; v_ok boolean;
  v_all_true jsonb := '{"accuracy":true,"terminology":true,"labels_units":true,"grade_fit":true,"curriculum_ref":true,"not_misleading":true,"accessibility":true,"fallback":true}';
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_author,'vr-a@test.invalid','{"display_name":"Author","date_of_birth":"1980-01-01"}'),
    (v_reviewer,'vr-r@test.invalid','{"display_name":"Reviewer","date_of_birth":"1980-01-01"}'),
    (v_learner,'vr-l@test.invalid','{"display_name":"Learner","date_of_birth":"2010-01-01"}');
  insert into public.profiles(id,display_name) values (v_author,'Author'),(v_reviewer,'Reviewer'),(v_learner,'Learner') on conflict (id) do nothing;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_author,'academic_reviewer',array['visual:author'],'active'),
    (v_reviewer,'academic_reviewer',array['visual:review'],'active');

  select id into v_tpl from public.visual_templates where template_key = 'math.equation_balance' and semver = '0.1.0';
  select id into v_quad from public.visual_templates where template_key = 'math.quadratic_transformer' and semver = '0.1.0';
  if v_tpl is null or v_quad is null then raise exception 'pilot templates were not seeded'; end if;

  -- Seeded drafts are invisible to learners, directly and through "Show me".
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.visual_templates;
  if n <> 0 then raise exception 'learner can see draft visuals (%)', n; end if;
  execute 'reset role';
  begin
    perform public.list_visual_templates_for_review();
    raise exception 'learner opened the review queue';
  exception when insufficient_privilege then null; end;
  begin
    perform public.review_visual_template(v_tpl, 'approve', v_all_true, 'x');
    raise exception 'learner reviewed a visual';
  exception when insufficient_privilege then null; end;

  -- A published framework for mapping (CI data, not curriculum).
  insert into public.competency_frameworks(code,name,status,source_title,reviewed_at) values ('vr-ci-'||substr(md5(random()::text),1,6),'CI only','published','CI data',now()) returning id into v_fw;
  insert into public.competencies(framework_id,code,title) values (v_fw,'LIN','Solve linear equations') returning id into v_comp;
  insert into public.competency_frameworks(code,name,status,source_title) values ('vr-ci-d-'||substr(md5(random()::text),1,6),'CI draft','draft','CI data') returning id into v_fw;
  insert into public.competencies(framework_id,code,title) values (v_fw,'X','Draft topic') returning id into v_draft_comp;

  -- Mapping needs visual:author, a published competency and a valid preset.
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  begin perform public.set_visual_template_competency(v_tpl, v_comp, '{"a":2}'); raise exception 'reviewer mapped a visual';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', v_author::text, true);
  begin perform public.set_visual_template_competency(v_tpl, v_draft_comp, '{"a":2}'); raise exception 'mapped to a draft framework';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_visual_template_competency(v_tpl, v_comp, '{"html":1}'); raise exception 'accepted an unknown preset key';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_visual_template_competency(v_tpl, v_comp, '{"a":"2"}'); raise exception 'accepted a non-numeric preset';
  exception when invalid_parameter_value then null; end;
  if not public.set_visual_template_competency(v_tpl, v_comp, '{"a":2,"b":3,"c":0,"d":11}') then raise exception 'mapping failed'; end if;

  -- An author cannot approve their own version.
  v_new := public.register_visual_template('math.equation_balance','0.2.0','widget',array['interactive'],'interactive_simulation',
             repeat('a',64), array['a','b','c','d'], array['CI'], 20, 0::smallint);
  begin
    perform public.register_visual_template('math.x','0.1.0','widget',array['visual'],'official_source', repeat('a',64), array['a'], null, 5, 0::smallint);
    raise exception 'official provenance was accepted';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claim.sub', v_author::text, true);
  insert into public.platform_administrators(user_id,role,permissions,status) values (v_author,'academic_reviewer',array['visual:author','visual:review'],'active')
    on conflict (user_id) do update set permissions = excluded.permissions;
  begin perform public.review_visual_template(v_new, 'approve', v_all_true, 'CAPS section'); raise exception 'author approved own visual';
  exception when insufficient_privilege then null; end;

  -- Checklist and source rules.
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  r := public.list_visual_templates_for_review();
  if jsonb_array_length(r) < 3 then raise exception 'review queue incomplete: %', r; end if;
  begin perform public.review_visual_template(v_tpl, 'approve', v_all_true - 'fallback', 'CAPS'); raise exception 'missing checklist item accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.review_visual_template(v_tpl, 'approve', v_all_true || '{"extra":true}', 'CAPS'); raise exception 'unknown checklist item accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.review_visual_template(v_tpl, 'approve', v_all_true || '{"accuracy":false}', 'CAPS'); v_ok := false;
  exception when raise_exception then v_ok := true; end;
  if not v_ok then raise exception 'failed checklist approved'; end if;
  begin perform public.review_visual_template(v_tpl, 'approve', v_all_true, '  '); raise exception 'approved without a source';
  exception when invalid_parameter_value then null; end;
  begin perform public.review_visual_template(v_tpl, 'request_changes', v_all_true || '{"accuracy":false}', 'CAPS'); raise exception 'request_changes without notes';
  exception when invalid_parameter_value then null; end;

  -- Request changes, then approve: two review rows, two audit events, status follows.
  r := public.review_visual_template(v_tpl, 'request_changes', v_all_true || '{"labels_units":false}', 'CAPS FET Mathematics', 'Label the pans.');
  if r->>'review_status' <> 'draft' then raise exception 'request_changes status: %', r; end if;
  r := public.review_visual_template(v_tpl, 'approve', v_all_true, 'CAPS FET Mathematics', null);
  if r->>'review_status' <> 'approved' then raise exception 'approve status: %', r; end if;
  select count(*) into n from public.visual_reviews where template_id = v_tpl;
  if n <> 2 then raise exception 'expected 2 reviews, got %', n; end if;
  select count(*) into n from public.audit_events where resource_id = v_tpl and action like 'visual.%' and actor_user_id = v_reviewer;
  if n <> 2 then raise exception 'expected 2 audit events, got %', n; end if;

  -- Approved and mapped: the learner now sees it, but not reviews; the other draft stays hidden.
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.visual_templates;
  if n <> 1 then raise exception 'learner should see exactly 1 approved visual, saw %', n; end if;
  r := public.visuals_for_competency(v_comp);
  if jsonb_array_length(r) <> 1 or r->0->>'template_key' <> 'math.equation_balance' or (r->0->'preset'->>'d')::int <> 11 then
    raise exception 'visuals_for_competency: %', r;
  end if;
  begin perform 1 from public.visual_reviews; raise exception 'learner can read reviews';
  exception when insufficient_privilege then null; end;
  begin insert into public.visual_templates(template_key,semver,kind,teaching_modes,provenance_class,param_keys,param_schema_sha256,bundle_kb)
        values ('math.y','1.0.0','widget',array['visual'],'programmatic_diagram',array['a'],repeat('b',64),1);
        raise exception 'learner inserted a template';
  exception when insufficient_privilege then null; end;
  execute 'reset role';

  -- Interacting with visuals writes no evidence; gaps are counted without a learner id.
  perform public.record_visual_gap(v_comp, 'visual');
  perform public.record_visual_gap(v_comp, 'visual');
  perform public.record_visual_gap(v_draft_comp, 'visual');
  select request_count into n from public.visual_coverage_gaps where competency_id = v_comp and requested_mode = 'visual';
  if n <> 2 then raise exception 'gap count %', n; end if;
  if exists (select 1 from public.visual_coverage_gaps where competency_id = v_draft_comp) then raise exception 'gap recorded for a draft framework'; end if;
  if exists (select 1 from public.learner_competency_evidence where learner_user_id = v_learner) then raise exception 'visual use created evidence'; end if;

  -- Withdrawn versions cannot be re-approved.
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  perform public.review_visual_template(v_tpl, 'withdraw', v_all_true || '{"accuracy":false}', 'CAPS FET Mathematics', 'Error found in step display.');
  begin perform public.review_visual_template(v_tpl, 'approve', v_all_true, 'CAPS'); v_ok := false;
  exception when raise_exception then v_ok := true; end;
  if not v_ok then raise exception 'withdrawn version re-approved'; end if;

  raise notice 'visual registry behaviour passed';
end;
$t$;
rollback;
