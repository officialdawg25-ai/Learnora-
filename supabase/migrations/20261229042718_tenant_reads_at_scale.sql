-- Screens that read the whole platform and then filtered it now start from the signed-in person.
--   A. Class lists, institutions and live classes: access rules look up the person's own classes once and use the index, instead of
--      testing every row on the platform. Who can see what is unchanged, with one repair: educators and assistants see the classes they
--      teach again (lost in 20261122151446, when class membership became learner-only; their roster and live classes already worked).
--   B. my_marking_count(): how many submissions wait for the signed-in educator, without reading everyone else's.
--   C. my_entitlements works out the person's plans once, not once for each feature.
--   D. Practice picks the first suitable question instead of checking every question on the topic.
--   E. A parent's page carries the latest 400 attendance records. The totals still cover all of them.
--   F. Indexes for foreign keys on tables that grow with use, so deleting an account or a question does not read them end to end.
--   G. Family access rules read the signed-in id once per query.
-- Rollback: docs/engineering/rollback-2026-12-28.sql (tested). The indexes stay.

-- A ------------------------------------------------------------------------------------------------
-- Each list starts from the person's own memberships, then asks the existing rule, so the rules live in one place.
create or replace function private.my_organisation_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(m.organisation_id), '{}') from public.organisation_memberships m
   where m.user_id = auth.uid() and private.has_active_membership(m.organisation_id, null)
$$;
create or replace function private.my_class_ids(p_include_invited boolean) returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(distinct m.class_id), '{}') from public.class_memberships m
   where m.user_id = auth.uid()
     and (private.is_class_member(m.class_id) or private.is_class_staff(m.class_id) or (p_include_invited and private.has_class_invitation(m.class_id)))
$$;
revoke all on function private.my_organisation_ids(), private.my_class_ids(boolean) from public, anon;
grant execute on function private.my_organisation_ids(), private.my_class_ids(boolean) to authenticated;

alter policy institution_classes_select_members on public.institution_classes
  using (organisation_id = any ((select private.my_organisation_ids())::uuid[]) or id = any ((select private.my_class_ids(true))::uuid[]));
alter policy organisations_select_members on public.organisations
  using (id = any ((select private.my_organisation_ids())::uuid[]));
alter policy live_class_sessions_select_class_members on public.live_class_sessions
  using (class_id = any ((select private.my_class_ids(false))::uuid[])
         or (select exists (select 1 from public.platform_administrators pa where pa.user_id = auth.uid() and pa.status = 'active')));

-- B ------------------------------------------------------------------------------------------------
create index if not exists assessment_attempts_to_mark_idx on public.assessment_attempts(assessment_id) where status = 'submitted';
create or replace function public.my_marking_count() returns integer language sql stable security definer set search_path to '' as $$
  with my_academies as (
    select a.id from public.academies a
     where a.id in (select id from public.academies where owner_user_id = auth.uid()
                    union select academy_id from public.academy_memberships where user_id = auth.uid()
                    union select id from public.academies where organisation_id in (select organisation_id from public.organisation_memberships where user_id = auth.uid()))
       and private.can_manage_academy(a.id)),
  my_courses as (
    select c.id from public.courses c join my_academies a on a.id = c.academy_id
    union
    select cc.course_id from public.organisation_memberships m join public.institution_classes ic on ic.organisation_id = m.organisation_id
      join public.class_courses cc on cc.class_id = ic.id
     where m.user_id = auth.uid() and private.has_active_membership(m.organisation_id, array['owner','admin','academic_manager','department_head']))
  select count(*)::integer from my_courses c join public.assessments a on a.course_id = c.id
    join public.assessment_attempts t on t.assessment_id = a.id and t.status = 'submitted'
$$;
revoke all on function public.my_marking_count() from public, anon;
grant execute on function public.my_marking_count() to authenticated;

-- C ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.resolve_entitlement(p_user_id uuid, p_feature_code text, p_plans text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_best record;
  v_used bigint := 0;
  v_window_start timestamptz;
  v_bank jsonb := '{}'::jsonb;
begin
  if p_user_id is null then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'authentication_required');
  end if;
  if not exists (select 1 from public.platform_features f where f.code = p_feature_code) then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'unknown_feature');
  end if;

  select pf.plan_code, pf.usage_limit, pf.limit_period, pf.bank_cap, pf.bank_expiry_days, pf.pool_daily_limit, sp.name as plan_name
    into v_best
  from public.plan_features pf
  join public.subscription_plans sp on sp.code = pf.plan_code
  where pf.feature_code = p_feature_code
    and pf.plan_code = any(p_plans)
  order by (pf.usage_limit is null) desc, pf.usage_limit desc nulls first,
           case pf.limit_period when 'month' then 0 else 1 end
  limit 1;

  if not found then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'not_in_plan',
      'upgrade_plans', coalesce((select jsonb_agg(pf.plan_code order by sp.sort_order)
        from public.plan_features pf join public.subscription_plans sp on sp.code = pf.plan_code
        where pf.feature_code = p_feature_code and sp.active and not sp.is_default_free and sp.self_serve), '[]'::jsonb));
  end if;

  if v_best.usage_limit is null then
    return jsonb_build_object('feature', p_feature_code, 'allowed', true, 'plan', v_best.plan_code,
      'plan_name', v_best.plan_name, 'limit', null, 'used', null, 'remaining', null);
  end if;

  v_window_start := case v_best.limit_period
    when 'day' then date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'
    else date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg' end;

  select coalesce(sum(u.quantity), 0) into v_used
  from public.feature_usage u
  where u.user_id = p_user_id and u.feature_code = p_feature_code
    and u.allowed and u.source = 'allowance' and u.created_at >= v_window_start;

  if v_best.bank_cap is not null then
    v_bank := jsonb_build_object('bank_cap', v_best.bank_cap, 'bank_expiry_days', v_best.bank_expiry_days,
      'banked', private.credit_bank_balance(p_user_id, p_feature_code));
  end if;
  if v_best.pool_daily_limit is not null then
    v_bank := v_bank || jsonb_build_object('pool_daily_limit', v_best.pool_daily_limit);
  end if;

  return jsonb_build_object('feature', p_feature_code,
    'allowed', v_used < v_best.usage_limit,
    'reason', case when v_used < v_best.usage_limit then null else 'limit_reached' end,
    'plan', v_best.plan_code, 'plan_name', v_best.plan_name,
    'limit', v_best.usage_limit, 'period', v_best.limit_period,
    'used', v_used, 'remaining', greatest(v_best.usage_limit - v_used, 0),
    'resets_at', case v_best.limit_period
      when 'day' then v_window_start + interval '1 day' else v_window_start + interval '1 month' end) || v_bank;
end;
$function$;
revoke all on function private.resolve_entitlement(uuid, text, text[]) from public, anon, authenticated;

create or replace function private.resolve_entitlement(p_user_id uuid, p_feature_code text) returns jsonb
language sql stable security definer set search_path to '' as $$
  select private.resolve_entitlement(p_user_id, p_feature_code, array(select plan_code from private.user_plan_codes(p_user_id)))
$$;

create or replace function public.my_entitlements() returns jsonb language sql stable security definer set search_path to '' as $$
  with mine as materialized (select array(select plan_code from private.user_plan_codes(auth.uid())) as plans)
  select jsonb_build_object('plans', to_jsonb(m.plans),
    'features', coalesce((select jsonb_object_agg(f.code, private.resolve_entitlement(auth.uid(), f.code, m.plans)) from public.platform_features f), '{}'::jsonb))
    from mine m where auth.uid() is not null
$$;

-- D ------------------------------------------------------------------------------------------------
create or replace function private.practice_pick_question(p_learner uuid, p_competency uuid, p_mode text) returns uuid
language sql stable security definer set search_path to '' as $$
  select o.id
    from (select q.id
            from public.question_competencies qc
            join public.assessment_questions q on q.id = qc.question_id
            left join lateral (select max(e.created_at) last_seen from public.learner_competency_evidence e
                                where e.learner_user_id = p_learner and e.question_id = q.id) seen on true
           where qc.competency_id = p_competency
             and (p_mode <> 'transfer' or (seen.last_seen is null
                  and not exists (select 1 from public.assessment_attempts a where a.learner_id = p_learner and a.answers ? (q.id::text))))
           order by seen.last_seen nulls first, qc.weight desc, q.created_at, q.id
          offset 0) o                                             -- offset 0: sort first, then check in order until one is suitable
   where private.practice_question_eligible(p_learner, o.id)
   limit 1
$$;

-- E ------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.guardian_parent_workspace(p_learner_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_result jsonb;
begin
 if auth.uid() is null or not private.is_verified_guardian(p_learner_id) then
  raise exception 'Verified guardian access is required';
 end if;
 select jsonb_build_object(
  'learner',jsonb_build_object('id',p.id,'display_name',p.display_name,'avatar_path',p.avatar_path,'date_of_birth',p.date_of_birth,'grade_label',ld.grade_label,'class_label',ld.class_label,'academic_year',ld.academic_year,'institution_id',ld.institution_id),
  'institution',case when o.id is null then null else jsonb_build_object('id',o.id,'name',o.name,'organisation_type',o.organisation_type,'status',o.status) end,
  'attendance',coalesce((select jsonb_agg(to_jsonb(a) order by a.attendance_date desc) from (select * from public.family_attendance_records r where r.learner_user_id=p_learner_id order by r.attendance_date desc limit 400) a),'[]'::jsonb),
  'invoices',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'invoice_number',i.invoice_number,'description',i.description,'currency',i.currency,'total_minor',i.total_minor,'amount_paid_minor',i.amount_paid_minor,'balance_minor',i.total_minor-i.amount_paid_minor,'due_date',i.due_date,'status',case when i.status='issued' and i.due_date<current_date and i.amount_paid_minor<i.total_minor then 'overdue' else i.status end,'issued_at',i.issued_at,'items',coalesce((select jsonb_agg(to_jsonb(it) order by it.created_at) from public.family_tuition_invoice_items it where it.invoice_id=i.id),'[]'::jsonb)) order by i.due_date nulls last) from public.family_tuition_invoices i where i.learner_user_id=p_learner_id and i.status<>'draft'),'[]'::jsonb),
  'attendance_summary',(select jsonb_build_object('total',count(*),'present',count(*) filter(where attendance_status='present'),'absent',count(*) filter(where attendance_status='absent'),'late',count(*) filter(where attendance_status='late'),'excused',count(*) filter(where attendance_status='excused')) from public.family_attendance_records where learner_user_id=p_learner_id),
  'calendar',coalesce((select jsonb_agg(to_jsonb(e) order by e.starts_at) from public.family_calendar_events e where e.learner_user_id=p_learner_id and e.starts_at>=now()-interval '30 days'),'[]'::jsonb),
  'documents',coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at desc) from public.family_documents d where d.learner_user_id=p_learner_id and d.parent_visible=true),'[]'::jsonb),
  'educators',coalesce((select jsonb_agg(distinct jsonb_build_object('user_id',ec.educator_id,'display_name',coalesce(ep.public_display_name,pr.display_name),'bio',ep.professional_bio,'subjects',ep.subjects,'region',ep.public_region,'course_title',ec.course_title)) from (
   select c.created_by educator_id,c.id course_id,c.title course_title from public.enrolments en join public.courses c on c.id=en.course_id where en.learner_id=p_learner_id and en.status in ('active','completed')
   union
   select c.created_by educator_id,c.id course_id,c.title course_title from public.learning_progress lp join public.lessons le on le.id=lp.lesson_id join public.course_modules cm on cm.id=le.module_id join public.courses c on c.id=cm.course_id where lp.learner_id=p_learner_id
  ) ec left join public.educator_profiles ep on ep.user_id=ec.educator_id left join public.profiles pr on pr.id=ec.educator_id),'[]'::jsonb)
 ) into v_result
 from public.profiles p left join public.family_learner_details ld on ld.learner_user_id=p.id left join public.organisations o on o.id=ld.institution_id where p.id=p_learner_id;
 return coalesce(v_result,'{}'::jsonb);
end;
$function$;

-- F ------------------------------------------------------------------------------------------------
create index if not exists device_sync_events_batch_id_fk_idx on public.device_sync_events(batch_id);
create index if not exists learner_competency_evidence_question_id_fk_idx on public.learner_competency_evidence(question_id) where question_id is not null;
create index if not exists teaching_interventions_outcome_evidence_id_fk_idx on public.teaching_interventions(outcome_evidence_id) where outcome_evidence_id is not null;
create index if not exists learner_misconceptions_misconception_id_fk_idx on public.learner_misconceptions(misconception_id);
create index if not exists exam_simulations_paper_id_fk_idx on public.exam_simulations(paper_id);
create index if not exists exam_item_results_item_id_fk_idx on public.exam_item_results(item_id);
create index if not exists exam_item_results_marked_by_fk_idx on public.exam_item_results(marked_by) where marked_by is not null;
create index if not exists exam_disputes_result_id_fk_idx on public.exam_disputes(result_id);
create index if not exists exam_disputes_learner_user_id_fk_idx on public.exam_disputes(learner_user_id);
create index if not exists content_reports_reporter_user_id_fk_idx on public.content_reports(reporter_user_id);
create index if not exists access_applications_user_id_fk_idx on public.access_applications(user_id);
create index if not exists feature_credit_lots_user_id_fk_idx on public.feature_credit_lots(user_id);
create index if not exists family_attendance_records_institution_id_fk_idx on public.family_attendance_records(institution_id) where institution_id is not null;
create index if not exists family_attendance_records_recorded_by_fk_idx on public.family_attendance_records(recorded_by) where recorded_by is not null;
create index if not exists family_audit_events_actor_user_id_fk_idx on public.family_audit_events(actor_user_id);
create index if not exists family_audit_events_subject_user_id_fk_idx on public.family_audit_events(subject_user_id) where subject_user_id is not null;
create index if not exists family_calendar_events_created_by_fk_idx on public.family_calendar_events(created_by) where created_by is not null;
create index if not exists family_calendar_events_institution_id_fk_idx on public.family_calendar_events(institution_id) where institution_id is not null;
create index if not exists family_conversations_educator_user_id_fk_idx on public.family_conversations(educator_user_id);
create index if not exists family_conversations_learner_user_id_fk_idx on public.family_conversations(learner_user_id);
create index if not exists family_conversations_parent_user_id_fk_idx on public.family_conversations(parent_user_id);
create index if not exists family_documents_uploaded_by_fk_idx on public.family_documents(uploaded_by);
create index if not exists family_learner_details_created_by_parent_fk_idx on public.family_learner_details(created_by_parent) where created_by_parent is not null;
create index if not exists family_learner_details_institution_id_fk_idx on public.family_learner_details(institution_id) where institution_id is not null;
create index if not exists family_meeting_requests_educator_user_id_fk_idx on public.family_meeting_requests(educator_user_id);
create index if not exists family_meeting_requests_parent_user_id_fk_idx on public.family_meeting_requests(parent_user_id);
create index if not exists family_messages_sender_user_id_fk_idx on public.family_messages(sender_user_id);
create index if not exists family_support_requests_requester_user_id_fk_idx on public.family_support_requests(requester_user_id);
create index if not exists family_tuition_invoice_items_invoice_id_fk_idx on public.family_tuition_invoice_items(invoice_id);
create index if not exists family_tuition_invoices_institution_id_fk_idx on public.family_tuition_invoices(institution_id) where institution_id is not null;
create index if not exists family_tuition_payments_payer_user_id_fk_idx on public.family_tuition_payments(payer_user_id);
create index if not exists learner_login_usernames_issued_by_parent_fk_idx on public.learner_login_usernames(issued_by_parent);

-- G ------------------------------------------------------------------------------------------------
do $$
declare p record; v_using text; v_check text;
  once constant text := '( SELECT auth.uid() AS uid)';
begin
  for p in select * from pg_policies where schemaname = 'public' and tablename like 'family\_%' loop
    v_using := replace(replace(replace(p.qual, once, '@@'), 'auth.uid()', once), '@@', once);
    v_check := replace(replace(replace(p.with_check, once, '@@'), 'auth.uid()', once), '@@', once);
    if v_using is distinct from p.qual or v_check is distinct from p.with_check then
      execute format('alter policy %I on public.%I', p.policyname, p.tablename)
        || coalesce(' using (' || v_using || ')', '') || coalesce(' with check (' || v_check || ')', '');
    end if;
  end loop;
end $$;
