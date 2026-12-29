-- Puts back every function and access rule that 20261228150000, 20261228160000 and 20261228170000 changed.
-- Put the previous version of the app live first: the new app calls functions that this removes.
-- No learner data is removed: the two attempt columns, the daily AI totals and all indexes stay.
-- Generated from the schema as it was before those updates, and tested on a local copy.
begin;
CREATE OR REPLACE FUNCTION private.submit_assessment_attempt(p_assessment_id uuid, p_answers jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_learner uuid; v_assessment public.assessments%rowtype; v_attempt_number integer; v_limit integer;
 v_question record; v_answer jsonb; v_total numeric:=0; v_earned numeric:=0; v_auto_count integer:=0; v_needs_review boolean:=false;
 v_question_count integer:=0; v_unknown_count integer:=0; v_attempt_id uuid; v_status text; v_score numeric; v_feedback jsonb;
begin
 v_learner:=auth.uid();
 if v_learner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if coalesce(jsonb_typeof(p_answers),'')<>'object' then raise exception 'Answers must be a JSON object'; end if;
 if octet_length(p_answers::text)>50000 then raise exception 'Assessment submission is too large'; end if;
 select * into v_assessment from public.assessments where id=p_assessment_id and publication_status='published' for update;
 if not found then raise exception 'Published assessment not found'; end if;
 if not exists(select 1 from public.enrolments e where e.course_id=v_assessment.course_id and e.learner_id=v_learner and e.status='active') then
  raise exception 'An active course enrolment is required' using errcode='42501';
 end if;
 v_limit:=coalesce(nullif(v_assessment.settings->>'attempt_limit','')::integer,3);
 if v_limit<1 then v_limit:=3; end if;
 select count(*)+1 into v_attempt_number from public.assessment_attempts where assessment_id=p_assessment_id and learner_id=v_learner;
 if v_attempt_number>v_limit then raise exception 'Assessment attempt limit reached'; end if;
 select count(*) into v_question_count from public.assessment_questions where assessment_id=p_assessment_id;
 if v_question_count<1 then raise exception 'Assessment has no questions'; end if;
 select count(*) into v_unknown_count
 from jsonb_object_keys(p_answers) as keys(key)
 where not exists(select 1 from public.assessment_questions q where q.assessment_id=p_assessment_id and q.id::text=keys.key);
 if v_unknown_count>0 then raise exception 'Submission contains unknown question identifiers'; end if;
 for v_question in
  select q.id,q.question_type,q.points,k.correct_answer
  from public.assessment_questions q
  left join public.assessment_question_keys k on k.question_id=q.id
  where q.assessment_id=p_assessment_id order by q.position
 loop
  v_total:=v_total+v_question.points;
  v_answer:=p_answers->v_question.id::text;
  if v_question.question_type in ('multiple_choice','numeric') and v_question.correct_answer is not null then
   v_auto_count:=v_auto_count+1;
   if v_answer is not null and v_answer=v_question.correct_answer then v_earned:=v_earned+v_question.points; end if;
  else
   v_needs_review:=true;
  end if;
 end loop;
 if v_total<=0 then raise exception 'Assessment total points must be greater than zero'; end if;
 if not v_needs_review and v_auto_count=v_question_count then
  v_status:='graded';v_score:=round((v_earned/v_total)*100,2);
  v_feedback:=jsonb_build_object('marking','deterministic_objective','earned_points',v_earned,'total_points',v_total,'score_percent',v_score,'human_review_required',false);
 else
  v_status:='submitted';v_score:=null;
  v_feedback:=jsonb_build_object('marking','pending_human_review','objective_points',v_earned,'total_points',v_total,'human_review_required',true);
 end if;
 insert into public.assessment_attempts(assessment_id,learner_id,attempt_number,status,answers,score,feedback,submitted_at,graded_at)
 values(p_assessment_id,v_learner,v_attempt_number,v_status,p_answers,v_score,v_feedback,now(),case when v_status='graded' then now() else null end)
 returning id into v_attempt_id;
 return jsonb_build_object('attempt_id',v_attempt_id,'attempt_number',v_attempt_number,'status',v_status,'score',v_score,'feedback',v_feedback);
end;
$function$;

CREATE OR REPLACE FUNCTION public.sync_submit(p_device_id text, p_events jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid(); v_batch uuid; e jsonb; v_id uuid; v_type text; v_at timestamptz; v_prev public.device_sync_events%rowtype;
  v_status text; v_result jsonb; v_results jsonb := '[]'::jsonb; v_applied int := 0; v_dup int := 0; v_rej int := 0; v_retry boolean;
begin
  if v_uid is null then raise exception 'Sign in to sync.' using errcode = '42501'; end if;
  if coalesce(length(p_device_id), 0) not between 8 and 100 then raise exception 'Invalid device id.' using errcode = '22023'; end if;
  if jsonb_typeof(p_events) <> 'array' then raise exception 'Events must be a list.' using errcode = '22023'; end if;
  if jsonb_array_length(p_events) > 200 then raise exception 'Send at most 200 events at a time.' using errcode = '22023'; end if;
  if octet_length(p_events::text) > 262144 then raise exception 'Sync batch is too large.' using errcode = '22023'; end if;
  if (select count(*) from public.device_sync_batches where learner_user_id = v_uid and received_at > now() - interval '1 hour') >= 120 then
    raise exception 'Too many sync attempts. Please wait a few minutes.' using errcode = 'P0001';
  end if;
  insert into public.device_sync_batches(learner_user_id, device_id, event_count) values (v_uid, p_device_id, jsonb_array_length(p_events))
  returning id into v_batch;

  for e in select x from jsonb_array_elements(p_events) x loop
    v_result := null; v_retry := false;
    begin
      v_id := (e->>'id')::uuid;
    exception when others then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', e->>'id', 'status', 'rejected', 'error', 'Invalid event id.'));
      v_rej := v_rej + 1; continue;
    end;
    if v_id is null then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', null, 'status', 'rejected', 'error', 'Missing event id.'));
      v_rej := v_rej + 1; continue;
    end if;
    select * into v_prev from public.device_sync_events where client_event_id = v_id;
    if found then
      if v_prev.learner_user_id <> v_uid then
        v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'rejected', 'error', 'Event id already used.'));
        v_rej := v_rej + 1;
      else
        v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'duplicate', 'original_status', v_prev.status, 'result', v_prev.result));
        v_dup := v_dup + 1;
      end if;
      continue;
    end if;
    v_type := e->>'type';
    begin
      v_at := coalesce((e->>'occurred_at')::timestamptz, now());
    exception when others then v_at := null; end;
    begin
      if v_at is null or v_at > now() + interval '5 minutes'
         or v_at < now() - (case when v_type = 'lesson_progress' then interval '180 days' else interval '30 days' end) then
        raise exception 'Event time is missing or too old.' using errcode = '22023';
      end if;
      if v_type = 'lesson_progress' then
        v_result := private.record_lesson_progress((e #>> '{payload,lesson_id}')::uuid, (e #>> '{payload,progress_percent}')::numeric);
      elsif v_type = 'practice_answer' then
        v_result := private.practice_answer_core(v_uid, (e #>> '{payload,competency_id}')::uuid, (e #>> '{payload,question_id}')::uuid,
                                                 e #> '{payload,answer}', coalesce(e #>> '{payload,mode}', 'retrieval'), v_id, v_at);
      else
        raise exception 'Unsupported event type.' using errcode = '22023';
      end if;
      v_status := 'applied'; v_applied := v_applied + 1;
    exception
      when serialization_failure or deadlock_detected or lock_not_available or query_canceled then
        v_retry := true;  -- transient: nothing recorded; the device keeps the event and sends it again
      when others then
        v_status := 'rejected'; v_rej := v_rej + 1; v_result := jsonb_build_object('error', sqlerrm);
    end;
    if v_retry then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'retry'));
      continue;
    end if;
    insert into public.device_sync_events(client_event_id, learner_user_id, batch_id, event_type, occurred_at, status, result)
    values (v_id, v_uid, v_batch, coalesce(left(v_type, 40), 'unknown'), v_at, v_status, v_result);
    v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', v_status, 'result', v_result));
  end loop;

  update public.device_sync_batches set applied = v_applied, duplicates = v_dup, rejected = v_rej where id = v_batch;
  return jsonb_build_object('batch_id', v_batch, 'applied', v_applied, 'duplicates', v_dup, 'rejected', v_rej, 'results', v_results);
end;
$function$;

CREATE OR REPLACE FUNCTION private.resolve_entitlement(p_user_id uuid, p_feature_code text)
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
    and pf.plan_code in (select u.plan_code from private.user_plan_codes(p_user_id) u)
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

CREATE OR REPLACE FUNCTION public.my_entitlements()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'plans', coalesce((select jsonb_agg(u.plan_code) from private.user_plan_codes(auth.uid()) u), '[]'::jsonb),
    'features', coalesce((select jsonb_object_agg(f.code, private.resolve_entitlement(auth.uid(), f.code))
                          from public.platform_features f), '{}'::jsonb))
  where auth.uid() is not null;
$function$;

CREATE OR REPLACE FUNCTION private.practice_pick_question(p_learner uuid, p_competency uuid, p_mode text)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select q.id
    from public.question_competencies qc
    join public.assessment_questions q on q.id = qc.question_id
    left join lateral (select max(e.created_at) last_seen from public.learner_competency_evidence e
                        where e.learner_user_id = p_learner and e.question_id = q.id) seen on true
   where qc.competency_id = p_competency
     and private.practice_question_eligible(p_learner, q.id)
     and (p_mode <> 'transfer' or (seen.last_seen is null
          and not exists (select 1 from public.assessment_attempts a where a.learner_id = p_learner and a.answers ? (q.id::text))))
   order by seen.last_seen nulls first, qc.weight desc, q.created_at, q.id
   limit 1;
$function$;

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
  'attendance',coalesce((select jsonb_agg(to_jsonb(a) order by a.attendance_date desc) from public.family_attendance_records a where a.learner_user_id=p_learner_id),'[]'::jsonb),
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

alter policy institution_classes_select_members on public.institution_classes using ((private.has_active_membership(organisation_id, NULL::text[]) OR private.is_class_member(id) OR private.has_class_invitation(id)));
alter policy organisations_select_members on public.organisations using (private.has_active_membership(id, NULL::text[]));
alter policy live_class_sessions_select_class_members on public.live_class_sessions using ((private.is_class_member(class_id) OR private.is_class_staff(class_id) OR (EXISTS ( SELECT 1
   FROM platform_administrators pa
  WHERE ((pa.user_id = ( SELECT auth.uid() AS uid)) AND (pa.status = 'active'::text))))));

drop function public.submit_assessment_attempt(uuid, jsonb, uuid);
drop function private.submit_assessment_attempt(uuid, jsonb, uuid);
drop function private.submit_assessment_core(uuid, uuid, jsonb, uuid, timestamptz);
drop function public.my_marking_count();
drop function private.resolve_entitlement(uuid, text, text[]);
drop function private.my_organisation_ids();
drop function private.my_class_ids(boolean);
drop trigger ai_activity_daily_total on public.ai_activity;
drop function private.add_ai_daily_total();
drop function public.ai_tokens_today();
commit;
