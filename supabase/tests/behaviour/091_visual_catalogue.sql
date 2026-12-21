-- The Grades 1–12 catalogue is registered as drafts only, every row carries a
-- subject, grade range and title, and nothing is mapped to a competency, so no
-- learner can be served any of it before a specialist approves it.
do $$
declare v_n int;
begin
  select count(*) into v_n from public.visual_templates where semver = '0.1.0';
  if v_n < 22 then raise exception 'expected at least 22 registered visuals, found %', v_n; end if;
  if exists (select 1 from public.visual_templates where subject is null or grade_min is null or grade_max is null or title is null) then
    raise exception 'a visual is missing its subject, grades or title';
  end if;
  if exists (select 1 from public.visual_templates where review_status <> 'draft') then
    raise exception 'a seeded visual is not a draft';
  end if;
  if exists (select 1 from public.visual_template_competencies) then
    raise exception 'a seeded visual is mapped to a competency before review';
  end if;
  select count(distinct subject) into v_n from public.visual_templates;
  if v_n <> 4 then raise exception 'expected 4 subjects, found %', v_n; end if;
  begin
    insert into public.visual_templates(template_key, semver, kind, teaching_modes, provenance_class, param_keys, param_schema_sha256, assumptions, bundle_kb, subject, grade_min, grade_max, title)
    values ('test.bad', '0.1.0', 'widget', array['visual'], 'programmatic_diagram', array['a'], repeat('a', 64), array['x'], 3, 'mathematics', 9, 4, 'Bad grades');
    raise exception 'grade_min > grade_max was accepted';
  exception when check_violation then null;
  end;
end $$;
select 'visual catalogue ok';
