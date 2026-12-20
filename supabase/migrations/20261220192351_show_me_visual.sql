-- "Show me" (blueprint L-02 journey, signature control "Show me visually").
-- A learner opening an approved widget for a topic is recorded as a teaching
-- intervention, so the existing 14-day outcome rule measures whether it helped,
-- alongside "Explain it another way" and "Teach me from zero".
-- The widget must be approved AND mapped to that competency; anything else is
-- refused, so the log cannot name a draft widget or an unrelated topic.
--
-- Down-script:
--   delete from public.teaching_interventions where intervention_type = 'show_me_visual';
--   alter table public.teaching_interventions drop constraint teaching_interventions_intervention_type_check,
--     add constraint teaching_interventions_intervention_type_check check (intervention_type in
--     ('diagnostic','prerequisite_check','recovery_path','explain_another_way','worked_example','teach_from_zero'));
--   then re-create public.log_intervention from 20261220064953_adaptive_core.

alter table public.teaching_interventions drop constraint teaching_interventions_intervention_type_check;
alter table public.teaching_interventions add constraint teaching_interventions_intervention_type_check check (intervention_type in
  ('diagnostic','prerequisite_check','recovery_path','explain_another_way','worked_example','teach_from_zero','show_me_visual'));

create or replace function public.log_intervention(p_type text, p_competency uuid, p_source text default null)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_type not in ('recovery_path','explain_another_way','worked_example','teach_from_zero','show_me_visual') then
    raise exception 'Unsupported approach.' using errcode = '22023';
  end if;
  if p_competency is not null and not private.competency_is_visible(p_competency) then
    raise exception 'This topic is not available.' using errcode = '42501';
  end if;
  if p_type = 'show_me_visual' and (p_competency is null or not exists (
       select 1 from public.visual_template_competencies c join public.visual_templates t on t.id = c.template_id
        where c.competency_id = p_competency and t.review_status = 'approved'
          and p_source = 'visual:' || t.template_key || '@' || t.semver)) then
    raise exception 'No approved picture for this topic.' using errcode = '22023';
  end if;
  if (select count(*) from public.teaching_interventions where learner_user_id = v_uid and started_at > now() - interval '1 day') >= 200 then
    raise exception 'Daily limit reached.' using errcode = 'P0001';
  end if;
  insert into public.teaching_interventions(learner_user_id, competency_id, intervention_type, source_ref)
  values (v_uid, p_competency, p_type, left(p_source, 200)) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.log_intervention(text, uuid, text) from public, anon;
grant execute on function public.log_intervention(text, uuid, text) to authenticated;
