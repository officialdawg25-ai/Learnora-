-- "Show me": a learner can log opening a widget only when it is approved and
-- mapped to that topic; the log then feeds the existing outcome rule.
-- CI-only data, rolled back.
begin;
do $t$
declare
  v_author uuid := gen_random_uuid(); v_reviewer uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid();
  v_fw uuid; v_comp uuid; v_other uuid; v_tpl uuid; v_id uuid; r jsonb; v_ok boolean;
  v_all_true jsonb := '{"accuracy":true,"terminology":true,"labels_units":true,"grade_fit":true,"curriculum_ref":true,"not_misleading":true,"accessibility":true,"fallback":true}';
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_author,'sm-a@test.invalid','{"display_name":"Author","date_of_birth":"1980-01-01"}'),
    (v_reviewer,'sm-r@test.invalid','{"display_name":"Reviewer","date_of_birth":"1980-01-01"}'),
    (v_learner,'sm-l@test.invalid','{"display_name":"Learner","date_of_birth":"2010-01-01"}');
  insert into public.profiles(id,display_name) values (v_author,'Author'),(v_reviewer,'Reviewer'),(v_learner,'Learner') on conflict (id) do nothing;
  insert into public.platform_administrators(user_id,role,permissions,status) values
    (v_author,'academic_reviewer',array['visual:author'],'active'),
    (v_reviewer,'academic_reviewer',array['visual:review'],'active');
  insert into public.competency_frameworks(code,name,status,source_title,reviewed_at) values ('sm-ci-'||substr(md5(random()::text),1,6),'CI only','published','CI data',now()) returning id into v_fw;
  insert into public.competencies(framework_id,code,title) values (v_fw,'DEN','Density') returning id into v_comp;
  insert into public.competencies(framework_id,code,title) values (v_fw,'OTH','Other topic') returning id into v_other;
  select id into v_tpl from public.visual_templates where template_key = 'phys.density_float_sink' and semver = '0.1.0';

  -- Mapped but still a draft: the learner cannot log it and sees nothing.
  perform set_config('request.jwt.claim.sub', v_author::text, true);
  perform public.set_visual_template_competency(v_tpl, v_comp, '{"mass":600,"vol":1000}');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  if jsonb_array_length(public.visuals_for_competency(v_comp)) <> 0 then raise exception 'learner sees a draft visual'; end if;
  v_ok := false;
  begin perform public.log_intervention('show_me_visual', v_comp, 'visual:phys.density_float_sink@0.1.0');
  exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'logged a draft visual'; end if;
  execute 'reset role';

  -- Approved: the learner sees it with its preset and can log it, for that topic only.
  perform set_config('request.jwt.claim.sub', v_reviewer::text, true);
  perform public.review_visual_template(v_tpl, 'approve', v_all_true, 'CI source');
  perform set_config('request.jwt.claim.sub', v_learner::text, true);
  execute 'set local role authenticated';
  r := public.visuals_for_competency(v_comp);
  if jsonb_array_length(r) <> 1 or r->0->>'template_key' <> 'phys.density_float_sink' or (r->0->'preset'->>'mass')::int <> 600 then
    raise exception 'approved visual not offered correctly: %', r;
  end if;
  v_id := public.log_intervention('show_me_visual', v_comp, 'visual:phys.density_float_sink@0.1.0');
  if v_id is null then raise exception 'show_me_visual not logged'; end if;
  v_ok := false;
  begin perform public.log_intervention('show_me_visual', v_other, 'visual:phys.density_float_sink@0.1.0');
  exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'logged a visual for a topic it is not mapped to'; end if;
  v_ok := false;
  begin perform public.log_intervention('show_me_visual', v_comp, 'visual:math.unit_circle@0.1.0');
  exception when sqlstate '22023' then v_ok := true; end;
  if not v_ok then raise exception 'logged an unmapped widget'; end if;
  -- The other approaches still work unchanged.
  if public.log_intervention('explain_another_way', v_comp, 'question:x') is null then raise exception 'explain_another_way broke'; end if;
  if (select count(*) from public.teaching_interventions where learner_user_id = v_learner) <> 2 then raise exception 'unexpected intervention count'; end if;
  if (public.my_intervention_summary(v_comp)->'approaches') @> '[{"type":"show_me_visual"}]' is not true then raise exception 'summary misses show_me_visual'; end if;
  execute 'reset role';
  raise notice 'show me visual behaviour passed';
end $t$;
rollback;
