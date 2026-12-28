-- Assessment submissions: never lost, never counted twice, never queued behind other learners.
--   1. Each submission carries an id made on the device. Sending it again returns the first result and uses no extra attempt.
--   2. sync_submit accepts finished assessments that could not be sent at the time (event type assessment_submission).
--   3. Submitting used to lock the assessment row, so a class handing in together went through one at a time. The lock is now
--      per learner and assessment.
-- Works with the current app: the two-argument submit_assessment_attempt stays.
-- Rollback: docs/engineering/rollback-2026-12-28.sql (tested). The two columns stay: they only record where an attempt came from.

alter table public.assessment_attempts
  add column if not exists client_submission_id uuid,
  add column if not exists client_completed_at timestamptz;
comment on column public.assessment_attempts.client_completed_at is 'When the learner finished, by their device clock. Information only: submitted_at is the server time.';
create unique index if not exists assessment_attempts_submission_key
  on public.assessment_attempts(learner_id, client_submission_id) where client_submission_id is not null;

CREATE OR REPLACE FUNCTION private.submit_assessment_core(p_learner uuid, p_assessment_id uuid, p_answers jsonb, p_submission_id uuid, p_completed_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_learner uuid; v_assessment public.assessments%rowtype; v_attempt_number integer; v_used integer; v_limit integer;
 v_question record; v_answer jsonb; v_total numeric:=0; v_earned numeric:=0; v_auto_count integer:=0; v_needs_review boolean:=false;
 v_previous public.assessment_attempts%rowtype; v_question_count integer:=0; v_unknown_count integer:=0; v_attempt_id uuid; v_status text; v_score numeric; v_feedback jsonb;
begin
 v_learner:=p_learner;
 if v_learner is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if coalesce(jsonb_typeof(p_answers),'')<>'object' then raise exception 'Answers must be a JSON object'; end if;
 if octet_length(p_answers::text)>50000 then raise exception 'Assessment submission is too large'; end if;
 -- One learner's submissions to one assessment go one at a time; other learners never wait for them.
 perform pg_advisory_xact_lock(hashtextextended('assessment_submit:'||v_learner||':'||p_assessment_id,0));
 if p_submission_id is not null then
  select * into v_previous from public.assessment_attempts where learner_id=v_learner and client_submission_id=p_submission_id;
  if found then
   if v_previous.assessment_id<>p_assessment_id then raise exception 'Submission id already used' using errcode='22023'; end if;
   return jsonb_build_object('attempt_id',v_previous.id,'attempt_number',v_previous.attempt_number,'status',v_previous.status,'score',v_previous.score,'feedback',v_previous.feedback,'duplicate',true);
  end if;
 end if;
 select * into v_assessment from public.assessments where id=p_assessment_id and publication_status='published' for key share;
 if not found then raise exception 'Published assessment not found'; end if;
 if not exists(select 1 from public.enrolments e where e.course_id=v_assessment.course_id and e.learner_id=v_learner and e.status='active') then
  raise exception 'An active course enrolment is required' using errcode='42501';
 end if;
 v_limit:=coalesce(nullif(v_assessment.settings->>'attempt_limit','')::integer,3);
 if v_limit<1 then v_limit:=3; end if;
 -- The limit counts attempts; the number follows the last one, so a removed attempt cannot make the next one clash.
 select count(*),coalesce(max(attempt_number),0)+1 into v_used,v_attempt_number from public.assessment_attempts where assessment_id=p_assessment_id and learner_id=v_learner;
 if v_used>=v_limit then raise exception 'Assessment attempt limit reached'; end if;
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
 insert into public.assessment_attempts(assessment_id,learner_id,attempt_number,status,answers,score,feedback,submitted_at,graded_at,client_submission_id,client_completed_at)
 values(p_assessment_id,v_learner,v_attempt_number,v_status,p_answers,v_score,v_feedback,now(),case when v_status='graded' then now() else null end,p_submission_id,least(p_completed_at,now()))
 returning id into v_attempt_id;
 return jsonb_build_object('attempt_id',v_attempt_id,'attempt_number',v_attempt_number,'status',v_status,'score',v_score,'feedback',v_feedback);
end;
$function$;
revoke all on function private.submit_assessment_core(uuid, uuid, jsonb, uuid, timestamptz) from public, anon, authenticated;

create or replace function private.submit_assessment_attempt(p_assessment_id uuid, p_answers jsonb) returns jsonb
language sql security definer set search_path to '' as $$ select private.submit_assessment_core(auth.uid(), p_assessment_id, p_answers, null, now()) $$;

create or replace function private.submit_assessment_attempt(p_assessment_id uuid, p_answers jsonb, p_submission_id uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
begin
  if p_submission_id is null then raise exception 'Missing submission id' using errcode = '22023'; end if;
  return private.submit_assessment_core(auth.uid(), p_assessment_id, p_answers, p_submission_id, now());
end;
$$;
create or replace function public.submit_assessment_attempt(p_assessment_id uuid, p_answers jsonb, p_submission_id uuid) returns jsonb
language sql security invoker set search_path to '' as $$ select private.submit_assessment_attempt(p_assessment_id, p_answers, p_submission_id) $$;
revoke all on function private.submit_assessment_attempt(uuid, jsonb, uuid), public.submit_assessment_attempt(uuid, jsonb, uuid) from public, anon;
grant execute on function private.submit_assessment_attempt(uuid, jsonb, uuid), public.submit_assessment_attempt(uuid, jsonb, uuid) to authenticated;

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
         or v_at < now() - (case when v_type in ('lesson_progress', 'assessment_submission') then interval '180 days' else interval '30 days' end) then
        raise exception 'Event time is missing or too old.' using errcode = '22023';
      end if;
      if v_type = 'lesson_progress' then
        v_result := private.record_lesson_progress((e #>> '{payload,lesson_id}')::uuid, (e #>> '{payload,progress_percent}')::numeric);
      elsif v_type = 'practice_answer' then
        v_result := private.practice_answer_core(v_uid, (e #>> '{payload,competency_id}')::uuid, (e #>> '{payload,question_id}')::uuid,
                                                 e #> '{payload,answer}', coalesce(e #>> '{payload,mode}', 'retrieval'), v_id, v_at);
      elsif v_type = 'assessment_submission' then
        v_result := private.submit_assessment_core(v_uid, (e #>> '{payload,assessment_id}')::uuid, e #> '{payload,answers}',
                                                   coalesce((e #>> '{payload,submission_id}')::uuid, v_id), v_at);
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
