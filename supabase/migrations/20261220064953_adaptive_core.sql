-- Learnora 2.0 Phase 2a: adaptive core (no AI, no outside services).
--
-- Builds on the Phase 1 graph, diagnostic and mastery engine. Additive: new
-- tables, new columns with defaults, new functions, two new triggers, and a
-- narrower question pool for diagnostics (see 0b).
--
--   0. Diagnostic modes; practice-only question pool
--   1. Assessment attempts record per-topic evidence and misconceptions
--   2. Prerequisite Detective ("Why am I wrong?")
--   3. Memory Forge: spaced review schedule and retrieval/transfer practice
--   4. Teaching intervention log with measured outcomes
--   5. Educator class insights (mastery and misconception radar)
--   6. Parent Coach Card
--   7. Reviewed multilingual glossary
--   8. Offline sync (idempotent event submission)
--
-- Rollback (manual; run only with owner approval):
--   drop trigger assessment_attempts_competency_evidence on public.assessment_attempts;
--   drop trigger learner_competency_evidence_review, learner_competency_evidence_intervention_outcome
--     on public.learner_competency_evidence;
--   drop trigger diagnostic_sessions_log_intervention on public.diagnostic_sessions;
--   drop the public and private functions created below;
--   drop table public.device_sync_events, public.device_sync_batches, public.glossary_terms,
--     public.teaching_interventions, public.review_schedule;
--   alter table public.diagnostic_sessions drop column mode, drop column source_question_id;
--   restore private.diagnostic_pick_question and public.diagnostic_result from
--     20261220012438_intelligence_foundation.sql.

-- ---------------------------------------------------------------------------
-- 0. Diagnostic modes and the question pool
-- ---------------------------------------------------------------------------
alter table public.diagnostic_sessions
  add column if not exists mode text not null default 'diagnostic' check (mode in ('diagnostic','prerequisite_check')),
  add column if not exists source_question_id uuid references public.assessment_questions(id) on delete set null;

-- 0b. Questions that tell a learner right or wrong outside an assessment
-- attempt (diagnostics, practice) come only from practice or diagnostic
-- assessments. Formative and summative questions stay out, so practice can
-- never be used to work out a graded assessment's answers.
create or replace function private.practice_question_eligible(p_learner uuid, p_question uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.assessment_questions q
      join public.assessment_question_keys k on k.question_id = q.id
      join public.assessments a on a.id = q.assessment_id
      join public.courses c on c.id = a.course_id
     where q.id = p_question
       and q.question_type in ('multiple_choice','numeric')
       and a.assessment_type in ('practice','diagnostic')
       and a.publication_status = 'published' and c.publication_status = 'published'
       and (c.access_type = 'free'
            or exists (select 1 from public.enrolments e where e.course_id = c.id and e.learner_id = p_learner and e.status = 'active')));
$$;
revoke all on function private.practice_question_eligible(uuid, uuid) from public, anon, authenticated;

create or replace function private.diagnostic_pick_question(p_competency uuid, p_exclude uuid[])
returns uuid language sql stable security definer set search_path = ''
as $$
  select q.id
    from public.question_competencies qc
    join public.assessment_questions q on q.id = qc.question_id
    join public.assessment_question_keys k on k.question_id = q.id
    join public.assessments a on a.id = q.assessment_id
    join public.courses c on c.id = a.course_id
   where qc.competency_id = p_competency and qc.use_in_diagnostics
     and q.question_type in ('multiple_choice','numeric')
     and a.assessment_type in ('practice','diagnostic')
     and a.publication_status = 'published' and c.publication_status = 'published' and c.access_type = 'free'
     and not (q.id = any(coalesce(p_exclude, '{}')))
   order by qc.weight desc, q.created_at, q.id
   limit 1;
$$;
revoke all on function private.diagnostic_pick_question(uuid, uuid[]) from public, anon, authenticated;

-- Records (or resolves) a misconception for an answer. Shared by the
-- diagnostic, assessment evidence and practice.
create or replace function private.note_misconception(p_learner uuid, p_question uuid, p_answer jsonb, p_competency uuid, p_correct boolean)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_mis uuid; v_out jsonb;
begin
  select misconception_id into v_mis from public.question_misconceptions where question_id = p_question and answer = p_answer;
  if v_mis is not null then
    insert into public.learner_misconceptions(learner_user_id, misconception_id) values (p_learner, v_mis)
    on conflict (learner_user_id, misconception_id) do update
      set last_seen = now(), times_seen = public.learner_misconceptions.times_seen + 1, resolved_at = null;
    select jsonb_build_object('title', m.title, 'hint', m.diagnostic_hint) into v_out from public.misconceptions m where m.id = v_mis;
    return v_out;
  elsif p_correct and p_competency is not null then
    update public.learner_misconceptions lm set resolved_at = now()
      from public.misconceptions m
     where m.id = lm.misconception_id and m.competency_id = p_competency
       and lm.learner_user_id = p_learner and lm.resolved_at is null;
  end if;
  return null;
end;
$$;
revoke all on function private.note_misconception(uuid, uuid, jsonb, uuid, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Assessment attempts -> per-topic evidence
-- ---------------------------------------------------------------------------
-- One evidence row per topic per attempt, scored over the auto-marked
-- questions tagged with that topic (weighted by points x tag weight).
-- Unanswered questions count as not correct.
create or replace function private.record_attempt_evidence(p_attempt uuid)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare v_learner uuid; v_assessment uuid; v_answers jsonb; v_count int; qr record;
begin
  select learner_id, assessment_id, answers into v_learner, v_assessment, v_answers
    from public.assessment_attempts where id = p_attempt;
  if v_learner is null then return 0; end if;
  insert into public.learner_competency_evidence(learner_user_id, competency_id, assessment_attempt_id, evidence_type,
                                                 evidence_reference, score_value, score_scale, assisted)
  select v_learner, qc.competency_id, p_attempt, 'assessment', 'attempt:' || p_attempt,
         round(100.0 * sum(case when v_answers -> (q.id::text) = k.correct_answer then q.points * qc.weight else 0 end)
                     / nullif(sum(q.points * qc.weight), 0), 2),
         'percent', false
    from public.assessment_questions q
    join public.assessment_question_keys k on k.question_id = q.id
    join public.question_competencies qc on qc.question_id = q.id
   where q.assessment_id = v_assessment and q.question_type in ('multiple_choice','numeric')
   group by qc.competency_id
  having sum(q.points * qc.weight) > 0
  on conflict (learner_user_id, competency_id, assessment_attempt_id) do nothing;
  get diagnostics v_count = row_count;

  for qr in select q.id, k.correct_answer, (select qc.competency_id from public.question_competencies qc where qc.question_id = q.id order by qc.weight desc, qc.competency_id limit 1) competency_id
             from public.assessment_questions q join public.assessment_question_keys k on k.question_id = q.id
            where q.assessment_id = v_assessment and q.question_type in ('multiple_choice','numeric')
              and v_answers ? (q.id::text) loop
    perform private.note_misconception(v_learner, qr.id, v_answers -> (qr.id::text), qr.competency_id, v_answers -> (qr.id::text) = qr.correct_answer);
  end loop;
  return v_count;
end;
$$;
revoke all on function private.record_attempt_evidence(uuid) from public, anon, authenticated;

create or replace function private.on_assessment_attempt_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform private.record_attempt_evidence(new.id);
  return null;
end;
$$;
revoke all on function private.on_assessment_attempt_insert() from public, anon, authenticated;
create trigger assessment_attempts_competency_evidence
  after insert on public.assessment_attempts
  for each row when (new.status in ('submitted','graded'))
  execute function private.on_assessment_attempt_insert();

-- Which questions in the learner's own attempt were right. Never returns
-- the answer key. An assessment can turn this off with
-- settings.reveal_question_results = false.
create or replace function public.attempt_question_results(p_attempt uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_att public.assessment_attempts%rowtype; v_settings jsonb;
begin
  select * into v_att from public.assessment_attempts where id = p_attempt;
  if not found or v_att.learner_id is distinct from auth.uid() then
    raise exception 'Attempt not found.' using errcode = '42501';
  end if;
  select settings into v_settings from public.assessments where id = v_att.assessment_id;
  if coalesce(v_settings ->> 'reveal_question_results', 'true') = 'false' then
    return jsonb_build_object('attempt_id', v_att.id, 'hidden', true, 'questions', '[]'::jsonb);
  end if;
  return jsonb_build_object('attempt_id', v_att.id, 'hidden', false, 'questions', coalesce((
    select jsonb_agg(jsonb_build_object(
             'question_id', q.id, 'position', q.position, 'prompt', q.prompt, 'type', q.question_type,
             'correct', case when q.question_type in ('multiple_choice','numeric') and k.correct_answer is not null
                             then coalesce(v_att.answers -> (q.id::text) = k.correct_answer, false) end,
             'topic', (select c.title from public.question_competencies qc join public.competencies c on c.id = qc.competency_id
                        where qc.question_id = q.id and private.competency_is_visible(qc.competency_id) order by qc.weight desc, qc.competency_id limit 1),
             'competency_id', (select qc.competency_id from public.question_competencies qc
                        where qc.question_id = q.id and private.competency_is_visible(qc.competency_id) order by qc.weight desc, qc.competency_id limit 1),
             'can_check_prerequisites', exists (select 1 from public.question_competencies qc where qc.question_id = q.id
                                                  and private.competency_is_visible(qc.competency_id)))
           order by q.position)
      from public.assessment_questions q
      left join public.assessment_question_keys k on k.question_id = q.id
     where q.assessment_id = v_att.assessment_id), '[]'::jsonb));
end;
$$;
revoke all on function public.attempt_question_results(uuid) from public, anon;
grant execute on function public.attempt_question_results(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4 (first, used below). Teaching interventions
-- ---------------------------------------------------------------------------
create table public.teaching_interventions (
  id uuid primary key default gen_random_uuid(),
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  competency_id uuid references public.competencies(id) on delete cascade,
  intervention_type text not null check (intervention_type in
    ('diagnostic','prerequisite_check','recovery_path','explain_another_way','worked_example','teach_from_zero')),
  source_ref text check (source_ref is null or length(source_ref) <= 200),
  started_at timestamptz not null default now(),
  outcome text check (outcome is null or outcome in ('helped','no_change')),
  outcome_evidence_id uuid references public.learner_competency_evidence(id) on delete set null,
  measured_at timestamptz
);
create index teaching_interventions_learner_idx on public.teaching_interventions(learner_user_id, competency_id, started_at desc);
alter table public.teaching_interventions enable row level security;
revoke all on public.teaching_interventions from anon, authenticated;
grant select on public.teaching_interventions to authenticated;
grant all on public.teaching_interventions to service_role;
create policy teaching_interventions_select_self on public.teaching_interventions for select to authenticated
using (learner_user_id = (select auth.uid()));

create or replace function private.on_diagnostic_session_insert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.teaching_interventions(learner_user_id, competency_id, intervention_type, source_ref, started_at)
  values (new.learner_user_id, new.target_competency_id,
          case new.mode when 'prerequisite_check' then 'prerequisite_check' else 'diagnostic' end,
          'diagnostic:' || new.id, new.started_at);
  return null;
end;
$$;
revoke all on function private.on_diagnostic_session_insert() from public, anon, authenticated;
create trigger diagnostic_sessions_log_intervention
  after insert on public.diagnostic_sessions
  for each row execute function private.on_diagnostic_session_insert();

-- The first scored, non-diagnostic piece of evidence on the same topic within
-- 14 days measures whether an intervention helped (70% or more).
create or replace function private.on_evidence_intervention_outcome()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_score numeric := private.normalised_score(new.score_value, new.score_scale);
begin
  if v_score is null or new.evidence_type = 'diagnostic' or new.verification_status = 'rejected' then return null; end if;
  update public.teaching_interventions t
     set outcome = case when v_score >= 0.70 then 'helped' else 'no_change' end,
         outcome_evidence_id = new.id, measured_at = now()
   where t.learner_user_id = new.learner_user_id and t.competency_id = new.competency_id
     and t.outcome is null and t.started_at < new.created_at and t.started_at > new.created_at - interval '14 days';
  return null;
end;
$$;
revoke all on function private.on_evidence_intervention_outcome() from public, anon, authenticated;
create trigger learner_competency_evidence_intervention_outcome
  after insert on public.learner_competency_evidence
  for each row execute function private.on_evidence_intervention_outcome();

-- Learner-initiated approaches (the AI-backed ones are logged when used).
create or replace function public.log_intervention(p_type text, p_competency uuid, p_source text default null)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_type not in ('recovery_path','explain_another_way','worked_example','teach_from_zero') then
    raise exception 'Unsupported approach.' using errcode = '22023';
  end if;
  if p_competency is not null and not private.competency_is_visible(p_competency) then
    raise exception 'This topic is not available.' using errcode = '42501';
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

-- Which approaches have helped this learner. "Best so far" needs at least two
-- measured uses; it is a simple rule, not a prediction.
create or replace function public.my_intervention_summary(p_competency uuid default null)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with s as (
    select intervention_type, count(*) used, count(*) filter (where outcome = 'helped') helped,
           count(*) filter (where outcome is not null) measured
      from public.teaching_interventions
     where learner_user_id = auth.uid() and (p_competency is null or competency_id = p_competency)
     group by intervention_type)
  select jsonb_build_object(
    'approaches', coalesce((select jsonb_agg(jsonb_build_object('type', intervention_type, 'used', used, 'measured', measured, 'helped', helped) order by used desc) from s), '[]'::jsonb),
    'best_so_far', (select intervention_type from s where measured >= 2 order by helped::numeric / measured desc, measured desc, intervention_type limit 1),
    'note', 'An approach counts as helping when your next independent answer on that topic within 14 days is 70% or more.')
  where auth.uid() is not null;
$$;
revoke all on function public.my_intervention_summary(uuid) from public, anon;
grant execute on function public.my_intervention_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Prerequisite Detective
-- ---------------------------------------------------------------------------
-- After a wrong answer, up to 3 short questions on the topic's direct
-- prerequisites find whether the gap is earlier or in the topic itself.
-- Uses the learner's own latest submitted answer for misconception detection.
create or replace function public.prerequisite_check_start(p_question uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_comp uuid; v_assessment uuid; v_answer jsonb; v_key jsonb; v_prereqs uuid[]; v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select q.assessment_id, k.correct_answer into v_assessment, v_key
    from public.assessment_questions q left join public.assessment_question_keys k on k.question_id = q.id where q.id = p_question;
  if v_assessment is null then raise exception 'Question not found.' using errcode = 'P0002'; end if;
  select a.answers -> (p_question::text) into v_answer from public.assessment_attempts a
   where a.assessment_id = v_assessment and a.learner_id = v_uid order by a.attempt_number desc limit 1;
  if v_answer is null and not private.practice_question_eligible(v_uid, p_question) then
    raise exception 'Answer this question first.' using errcode = '42501';
  end if;
  select qc.competency_id into v_comp from public.question_competencies qc
   where qc.question_id = p_question and private.competency_is_visible(qc.competency_id)
   order by qc.weight desc, qc.competency_id limit 1;
  if v_comp is null then raise exception 'This question is not linked to a topic yet.' using errcode = 'P0001'; end if;
  if (select count(*) from public.diagnostic_sessions where learner_user_id = v_uid and started_at > now() - interval '1 day') >= 40 then
    raise exception 'You have run many checks today. Please try again tomorrow.' using errcode = 'P0001';
  end if;
  if v_answer is not null then
    perform private.note_misconception(v_uid, p_question, v_answer, v_comp, v_key is not null and v_answer = v_key);
  end if;
  select coalesce(array_agg(p.prerequisite_competency_id order by
           (select count(*) from public.competency_prerequisites d where d.prerequisite_competency_id = p.prerequisite_competency_id) desc,
           c.sort_order, c.code), '{}')
    into v_prereqs
    from public.competency_prerequisites p join public.competencies c on c.id = p.prerequisite_competency_id
   where p.competency_id = v_comp;
  update public.diagnostic_sessions set status = 'abandoned', completed_at = now()
   where learner_user_id = v_uid and status = 'in_progress' and mode = 'prerequisite_check';
  insert into public.diagnostic_sessions(learner_user_id, target_competency_id, mode, source_question_id, max_items,
                                         node_results, queue, asked_question_ids)
  values (v_uid, v_comp, 'prerequisite_check', p_question, 3,
          jsonb_build_object(v_comp::text, 'fail'), v_prereqs, array[p_question])
  returning id into v_id;
  perform private.diagnostic_advance(v_id);
  return private.diagnostic_view(v_id) || jsonb_build_object('mode', 'prerequisite_check');
end;
$$;
revoke all on function public.prerequisite_check_start(uuid) from public, anon;
grant execute on function public.prerequisite_check_start(uuid) to authenticated;

-- diagnostic_result gains wording for the prerequisite check.
create or replace function public.diagnostic_result(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare s public.diagnostic_sessions%rowtype; v_target text; v_summary text;
begin
  select * into s from public.diagnostic_sessions where id = p_session;
  if not found or s.learner_user_id is distinct from auth.uid() then
    raise exception 'Diagnostic not found.' using errcode = '42501';
  end if;
  select title into v_target from public.competencies where id = s.target_competency_id;
  v_summary := case
    when s.status <> 'completed' then 'This check is not finished yet.'
    when s.mode = 'prerequisite_check' and s.break_points = array[s.target_competency_id] and s.items_asked = 0 then
      format('There are no earlier topics to check for %s, so start with %s itself.', v_target, v_target)
    when s.mode = 'prerequisite_check' and s.break_points = array[s.target_competency_id] then
      format('The earlier topics you were asked about look secure, so the gap is in %s itself. Start with the first step below.', v_target)
    when s.mode = 'prerequisite_check' then
      format('An earlier topic needs strengthening before %s. Begin with the first step below.', v_target)
    when s.node_results ->> s.target_competency_id::text = 'pass' then
      format('You answered the %s question correctly, so no gaps were found on this path. One question is a first sign, not proof: keep practising to confirm it.', v_target)
    when s.node_results ->> s.target_competency_id::text = 'no_items' then
      format('There are no diagnostic questions for %s yet, so nothing could be checked.', v_target)
    when coalesce(array_length(s.break_points, 1), 0) = 0 then
      format('We could not find a single starting point for %s. Work through the steps below with your teacher.', v_target)
    else format('We found where to start before %s. Begin with the first step below.', v_target) end;
  return jsonb_build_object(
    'session_id', s.id, 'status', s.status, 'mode', s.mode, 'target', v_target, 'target_competency_id', s.target_competency_id,
    'items_asked', s.items_asked, 'budget_exhausted', s.budget_exhausted, 'summary', v_summary,
    'checked', (select coalesce(jsonb_agg(jsonb_build_object('topic', c.title, 'result', n.value) order by c.sort_order, c.code), '[]'::jsonb)
                  from jsonb_each_text(s.node_results) n join public.competencies c on c.id = n.key::uuid
                 where not (s.mode = 'prerequisite_check' and c.id = s.target_competency_id)),
    'steps', case when s.status = 'completed' then private.recovery_path(s.id) else '[]'::jsonb end,
    'note', case when s.mode = 'prerequisite_check'
                 then 'Each earlier topic was checked with one question. This is a starting point for learning, not a mark or a judgement.'
                 else 'Each topic was checked with one question. Results are a starting point for learning, not a mark or a judgement.' end);
end;
$$;
revoke all on function public.diagnostic_result(uuid) from public, anon;
grant execute on function public.diagnostic_result(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Memory Forge
-- ---------------------------------------------------------------------------
-- A simple expanding-interval schedule (1, 3, 7 days, then x ease) per topic.
-- A topic joins the schedule after its first correct scored evidence; a wrong
-- answer brings it back to tomorrow.
create table public.review_schedule (
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  due_on date not null,
  interval_days integer not null default 1 check (interval_days between 1 and 365),
  ease numeric not null default 2.5 check (ease between 1.3 and 3.0),
  repetitions integer not null default 0 check (repetitions >= 0),
  last_reviewed_on date,
  last_result text check (last_result is null or last_result in ('correct','incorrect')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (learner_user_id, competency_id)
);
create index review_schedule_due_idx on public.review_schedule(learner_user_id, due_on);
alter table public.review_schedule enable row level security;
revoke all on public.review_schedule from anon, authenticated;
grant select on public.review_schedule to authenticated;
grant all on public.review_schedule to service_role;
create policy review_schedule_select_self on public.review_schedule for select to authenticated
using (learner_user_id = (select auth.uid()));
create policy review_schedule_select_guardian on public.review_schedule for select to authenticated
using (private.guardian_has_scope(learner_user_id, 'learning_progress'));

create or replace function private.schedule_review(p_learner uuid, p_competency uuid, p_correct boolean, p_on date default current_date)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare r public.review_schedule%rowtype; v_interval int; v_reps int; v_ease numeric;
begin
  select * into r from public.review_schedule where learner_user_id = p_learner and competency_id = p_competency for update;
  if not found then
    if p_correct then
      insert into public.review_schedule(learner_user_id, competency_id, due_on, interval_days, repetitions, last_reviewed_on, last_result)
      values (p_learner, p_competency, p_on + 1, 1, 1, p_on, 'correct');
    end if;
    return;
  end if;
  if p_correct and r.last_reviewed_on is not null and r.last_reviewed_on >= p_on then
    return; -- one step forward per day at most
  end if;
  if p_correct then
    v_reps := r.repetitions + 1;
    v_interval := case v_reps when 1 then 1 when 2 then 3 when 3 then 7 else least(365, ceil(r.interval_days * r.ease)::int) end;
    v_ease := least(3.0, r.ease + 0.1);
  else
    v_reps := 0; v_interval := 1; v_ease := greatest(1.3, r.ease - 0.2);
  end if;
  update public.review_schedule
     set due_on = p_on + v_interval, interval_days = v_interval, repetitions = v_reps, ease = v_ease,
         last_reviewed_on = p_on, last_result = case when p_correct then 'correct' else 'incorrect' end, updated_at = now()
   where learner_user_id = p_learner and competency_id = p_competency;
end;
$$;
revoke all on function private.schedule_review(uuid, uuid, boolean, date) from public, anon, authenticated;

create or replace function private.on_evidence_schedule_review()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_score numeric := private.normalised_score(new.score_value, new.score_scale);
begin
  if v_score is null or new.verification_status = 'rejected' then return null; end if;
  perform private.schedule_review(new.learner_user_id, new.competency_id, v_score >= 0.70, (new.created_at at time zone 'Africa/Johannesburg')::date);
  return null;
end;
$$;
revoke all on function private.on_evidence_schedule_review() from public, anon, authenticated;
create trigger learner_competency_evidence_review
  after insert on public.learner_competency_evidence
  for each row execute function private.on_evidence_schedule_review();

-- Pick a practice question: retrieval prefers the least recently practised
-- question; transfer needs one this learner has never answered.
create or replace function private.practice_pick_question(p_learner uuid, p_competency uuid, p_mode text)
returns uuid language sql stable security definer set search_path = ''
as $$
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
$$;
revoke all on function private.practice_pick_question(uuid, uuid, text) from public, anon, authenticated;

create or replace function private.question_view(p_question uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', q.id, 'type', q.question_type, 'prompt', q.prompt, 'options', q.options)
    from public.assessment_questions q where q.id = p_question;
$$;
revoke all on function private.question_view(uuid) from public, anon, authenticated;

create or replace function public.memory_forge_due(p_limit integer default 10)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with due as (
    select r.*, c.title from public.review_schedule r join public.competencies c on c.id = r.competency_id
     where r.learner_user_id = auth.uid() and r.due_on <= (now() at time zone 'Africa/Johannesburg')::date
       and private.competency_is_visible(r.competency_id)
     order by r.due_on, r.repetitions, c.sort_order, c.code
     limit least(greatest(coalesce(p_limit, 10), 1), 30))
  select jsonb_build_object(
    'due', coalesce((select jsonb_agg(jsonb_build_object(
              'competency_id', d.competency_id, 'topic', d.title, 'due_on', d.due_on, 'repetitions', d.repetitions,
              'question', private.question_view(private.practice_pick_question(auth.uid(), d.competency_id, 'retrieval'))))
            from due d), '[]'::jsonb),
    'due_count', (select count(*) from public.review_schedule r where r.learner_user_id = auth.uid()
                   and r.due_on <= (now() at time zone 'Africa/Johannesburg')::date),
    'scheduled_count', (select count(*) from public.review_schedule r where r.learner_user_id = auth.uid()),
    'next_due_on', (select min(due_on) from public.review_schedule r where r.learner_user_id = auth.uid()
                     and r.due_on > (now() at time zone 'Africa/Johannesburg')::date))
  where auth.uid() is not null;
$$;
revoke all on function public.memory_forge_due(integer) from public, anon;
grant execute on function public.memory_forge_due(integer) to authenticated;

-- A question for "Test whether I really understand" (transfer) or extra
-- retrieval practice on one topic.
create or replace function public.practice_question(p_competency uuid, p_mode text default 'retrieval')
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_q uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_mode not in ('retrieval','transfer') then raise exception 'Unknown practice mode.' using errcode = '22023'; end if;
  if not private.competency_is_visible(p_competency) then raise exception 'This topic is not available.' using errcode = '42501'; end if;
  v_q := private.practice_pick_question(auth.uid(), p_competency, p_mode);
  return jsonb_build_object('competency_id', p_competency, 'mode', p_mode,
    'topic', (select title from public.competencies where id = p_competency),
    'question', private.question_view(v_q),
    'message', case when v_q is null and p_mode = 'transfer' then 'You have already answered every practice question on this topic. Ask your teacher for a new problem.'
                    when v_q is null then 'There are no practice questions on this topic yet.' end);
end;
$$;
revoke all on function public.practice_question(uuid, text) from public, anon;
grant execute on function public.practice_question(uuid, text) to authenticated;

create or replace function private.practice_answer_core(p_uid uuid, p_competency uuid, p_question uuid, p_answer jsonb,
                                                        p_mode text, p_event uuid, p_occurred_at timestamptz)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_key jsonb; v_correct boolean; v_mis jsonb; v_ref text; v_prev public.learner_competency_evidence%rowtype; v_due date;
begin
  if p_mode not in ('retrieval','transfer') then raise exception 'Unknown practice mode.' using errcode = '22023'; end if;
  if p_answer is null or p_answer = 'null'::jsonb then raise exception 'Choose or enter an answer.' using errcode = '22023'; end if;
  v_ref := case when p_event is not null then 'event:' || p_event end;
  if v_ref is not null then
    select * into v_prev from public.learner_competency_evidence where learner_user_id = p_uid and evidence_reference = v_ref;
    if found then
      return jsonb_build_object('correct', v_prev.score_value >= 70, 'duplicate', true, 'competency_id', v_prev.competency_id);
    end if;
  end if;
  if not exists (select 1 from public.question_competencies where question_id = p_question and competency_id = p_competency)
     or not private.competency_is_visible(p_competency) or not private.practice_question_eligible(p_uid, p_question) then
    raise exception 'This question is not available for practice.' using errcode = '42501';
  end if;
  if (select count(*) from public.learner_competency_evidence where learner_user_id = p_uid
        and evidence_type in ('retrieval','transfer') and created_at > now() - interval '1 day') >= 300 then
    raise exception 'You have answered 300 practice questions today. Please rest and continue tomorrow.' using errcode = 'P0001';
  end if;
  select correct_answer into v_key from public.assessment_question_keys where question_id = p_question;
  v_correct := v_key is not null and p_answer = v_key;
  insert into public.learner_competency_evidence(learner_user_id, competency_id, evidence_type, evidence_reference,
                                                 score_value, score_scale, question_id, assisted, created_at)
  values (p_uid, p_competency, p_mode, v_ref, case when v_correct then 100 else 0 end, 'percent', p_question, false,
          least(now(), greatest(coalesce(p_occurred_at, now()), now() - interval '30 days')));
  v_mis := private.note_misconception(p_uid, p_question, p_answer, p_competency, v_correct);
  select due_on into v_due from public.review_schedule where learner_user_id = p_uid and competency_id = p_competency;
  return jsonb_build_object('correct', v_correct, 'duplicate', false, 'competency_id', p_competency,
    'topic', (select title from public.competencies where id = p_competency), 'next_review_on', v_due, 'misconception', v_mis);
end;
$$;
revoke all on function private.practice_answer_core(uuid, uuid, uuid, jsonb, text, uuid, timestamptz) from public, anon, authenticated;

create or replace function public.practice_answer(p_competency uuid, p_question uuid, p_answer jsonb,
                                                  p_mode text default 'retrieval', p_client_event_id uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  return private.practice_answer_core(auth.uid(), p_competency, p_question, p_answer, p_mode, p_client_event_id, now());
end;
$$;
revoke all on function public.practice_answer(uuid, uuid, jsonb, text, uuid) from public, anon;
grant execute on function public.practice_answer(uuid, uuid, jsonb, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Educator class insights
-- ---------------------------------------------------------------------------
create or replace function public.class_mastery_insights(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then
    raise exception 'Only the educators of this class can see its insights.' using errcode = '42501';
  end if;
  return (
    with learners as (
      select cm.user_id, coalesce(nullif(btrim(p.display_name), ''), 'Learner') display_name
        from public.class_memberships cm left join public.profiles p on p.id = cm.user_id
       where cm.class_id = p_class and cm.role = 'learner' and cm.status = 'active'),
    mastery as (
      select m.*, c.title, c.sort_order, c.code from public.learner_competency_mastery m
        join learners l on l.user_id = m.learner_user_id join public.competencies c on c.id = m.competency_id)
    select jsonb_build_object(
      'class_size', (select count(*) from learners),
      'learners_with_evidence', (select count(distinct learner_user_id) from mastery),
      'topics', coalesce((select jsonb_agg(t order by (t->>'needs_support')::int desc, t->>'topic') from (
          select jsonb_build_object('competency_id', competency_id, 'topic', title,
            'learners', count(*),
            'introduced', count(*) filter (where mastery_state = 'introduced'),
            'developing', count(*) filter (where mastery_state = 'developing'),
            'demonstrated', count(*) filter (where mastery_state = 'demonstrated'),
            'mastered', count(*) filter (where mastery_state = 'mastered'),
            'not_enough_evidence', count(*) filter (where certainty = 'not_enough_evidence'),
            'needs_support', count(*) filter (where mastery_state in ('introduced','developing'))) t
          from mastery group by competency_id, title) x), '[]'::jsonb),
      'misconceptions', coalesce((select jsonb_agg(jsonb_build_object('title', title, 'topic', topic, 'hint', hint, 'learners', n) order by n desc, title) from (
          select mi.title, c.title topic, mi.diagnostic_hint hint, count(distinct lm.learner_user_id) n
            from public.learner_misconceptions lm join learners l on l.user_id = lm.learner_user_id
            join public.misconceptions mi on mi.id = lm.misconception_id join public.competencies c on c.id = mi.competency_id
           where lm.resolved_at is null
           group by mi.id, mi.title, c.title, mi.diagnostic_hint order by n desc, mi.title limit 10) y), '[]'::jsonb),
      'start_here', coalesce((select jsonb_agg(jsonb_build_object('learner', l.display_name, 'learner_user_id', l.user_id,
            'target', tc.title, 'start_with', (select string_agg(c.title, ', ' order by c.sort_order, c.code) from public.competencies c where c.id = any(d.break_points)),
            'checked_on', d.completed_at) order by d.completed_at desc)
          from (select distinct on (s.learner_user_id) s.* from public.diagnostic_sessions s join learners l2 on l2.user_id = s.learner_user_id
                 where s.status = 'completed' and coalesce(array_length(s.break_points, 1), 0) > 0 and s.completed_at > now() - interval '30 days'
                 order by s.learner_user_id, s.completed_at desc) d
          join learners l on l.user_id = d.learner_user_id join public.competencies tc on tc.id = d.target_competency_id), '[]'::jsonb),
      'note', 'Built from mastery evidence, diagnostics and recorded misconceptions. Use it to plan teaching, not to rank learners.'));
end;
$$;
revoke all on function public.class_mastery_insights(uuid) from public, anon;
grant execute on function public.class_mastery_insights(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Parent Coach Card
-- ---------------------------------------------------------------------------
-- Plain guidance for the week from recent activity. Shows topics and states,
-- never marks. Requires the guardian's learning_progress consent scope.
create or replace function public.guardian_coach_card(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_name text; v_days int; v_evidence int; v_lessons int; v_due int; v_focus jsonb; v_celebrate jsonb; v_tips jsonb := '[]'::jsonb;
begin
  if not private.guardian_has_scope(p_learner, 'learning_progress') then
    raise exception 'You need the learner''s consent to see learning progress.' using errcode = '42501';
  end if;
  select coalesce(nullif(split_part(btrim(display_name), ' ', 1), ''), 'your learner') into v_name from public.profiles where id = p_learner;
  select count(distinct (created_at at time zone 'Africa/Johannesburg')::date), count(*) into v_days, v_evidence
    from public.learner_competency_evidence where learner_user_id = p_learner and created_at > now() - interval '7 days';
  select count(*) into v_lessons from public.learning_progress
   where learner_id = p_learner and status = 'completed' and completed_at > now() - interval '7 days';
  select count(*) into v_due from public.review_schedule
   where learner_user_id = p_learner and due_on <= (now() at time zone 'Africa/Johannesburg')::date;

  -- Focus: the latest diagnostic's starting points, else topics still developing.
  select coalesce(jsonb_agg(jsonb_build_object('topic', c.title, 'reason', 'Starting point found in a recent check')), '[]'::jsonb) into v_focus
    from (select break_points from public.diagnostic_sessions where learner_user_id = p_learner and status = 'completed'
            and completed_at > now() - interval '30 days' and coalesce(array_length(break_points, 1), 0) > 0
          order by completed_at desc limit 1) d
    join public.competencies c on c.id = any(d.break_points);
  if jsonb_array_length(v_focus) = 0 then
    select coalesce(jsonb_agg(jsonb_build_object('topic', title, 'reason', 'Still developing')), '[]'::jsonb) into v_focus
      from (select c.title from public.learner_competency_mastery m join public.competencies c on c.id = m.competency_id
             where m.learner_user_id = p_learner and m.mastery_state in ('introduced','developing')
             order by m.evaluated_at desc limit 3) x;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('topic', title)), '[]'::jsonb) into v_celebrate
    from (select c.title from public.learner_competency_mastery m join public.competencies c on c.id = m.competency_id
           where m.learner_user_id = p_learner and m.mastery_state in ('demonstrated','mastered')
             and m.evaluated_at > now() - interval '14 days'
           order by m.evaluated_at desc limit 3) x;

  if jsonb_array_length(v_focus) > 0 then
    v_tips := v_tips || jsonb_build_array(format('Ask %s to show you one problem on "%s" and explain each step out loud. You do not need to know the answer: listening helps them find their own gaps.', v_name, v_focus->0->>'topic'));
  end if;
  if v_days < 3 then
    v_tips := v_tips || jsonb_build_array('Agree on a short, regular study time together, for example 20 minutes on three days this week.');
  end if;
  if v_due > 0 then
    v_tips := v_tips || jsonb_build_array(format('%s quick review%s %s due in Memory Forge. Short, regular recall practice helps learning last.', v_due, case when v_due = 1 then '' else 's' end, case when v_due = 1 then 'is' else 'are' end));
  end if;
  if jsonb_array_length(v_celebrate) > 0 then
    v_tips := v_tips || jsonb_build_array(format('Notice the effort behind "%s". Praise the work and the strategies, not only the result.', v_celebrate->0->>'topic'));
  end if;
  if jsonb_array_length(v_tips) = 0 then
    v_tips := jsonb_build_array(format('Ask %s what they learned this week and what felt hardest. Curiosity helps more than checking up.', v_name));
  end if;

  return jsonb_build_object('learner_name', v_name,
    'this_week', jsonb_build_object('active_days', v_days, 'practice_items', v_evidence, 'lessons_completed', v_lessons, 'reviews_due', v_due),
    'focus', v_focus, 'celebrate', v_celebrate, 'tips', v_tips,
    'note', 'This card is guidance from recent learning activity. It is not a mark or a report card.');
end;
$$;
revoke all on function public.guardian_coach_card(uuid) from public, anon;
grant execute on function public.guardian_coach_card(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Reviewed multilingual glossary
-- ---------------------------------------------------------------------------
-- Terms in a home language are shown only after a reviewer who is not the
-- author approves them. Learnora does not ship unreviewed translations.
create table public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  concept_key text not null check (concept_key ~ '^[a-z0-9][a-z0-9._-]{1,80}$'),
  language_code text not null check (language_code in ('en','af','nr','nso','ss','st','tn','ts','ve','xh','zu')),
  term text not null check (length(btrim(term)) between 1 and 200),
  definition text check (definition is null or length(definition) <= 2000),
  subject text,
  competency_id uuid references public.competencies(id) on delete set null,
  source_note text check (source_note is null or length(source_note) <= 500),
  status text not null default 'draft' check (status in ('draft','reviewed','retired')),
  review_notes text,
  created_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (concept_key, language_code),
  constraint glossary_reviewed_needs_reviewer check (status <> 'reviewed' or (reviewed_by is not null and reviewed_at is not null)),
  constraint glossary_reviewer_not_author check (status <> 'reviewed' or created_by is null or reviewed_by <> created_by)
);
alter table public.glossary_terms enable row level security;
revoke all on public.glossary_terms from anon, authenticated;
grant select on public.glossary_terms to authenticated;
grant all on public.glossary_terms to service_role;
create policy glossary_terms_select_reviewed on public.glossary_terms for select to authenticated
using (status = 'reviewed');

create or replace function public.upsert_glossary_term(p_term jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if not (private.has_platform_permission(v_uid, 'glossary:edit') or private.has_platform_permission(v_uid, 'curriculum:import')) then
    raise exception 'You do not have permission to edit the glossary.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_term->>'source_note'), '') = '' and coalesce(p_term->>'language_code', '') <> 'en' then
    raise exception 'Say where the term comes from or who proposed it (source_note).' using errcode = '22023';
  end if;
  insert into public.glossary_terms(concept_key, language_code, term, definition, subject, competency_id, source_note, created_by)
  values (lower(btrim(p_term->>'concept_key')), p_term->>'language_code', btrim(p_term->>'term'), p_term->>'definition',
          p_term->>'subject', nullif(p_term->>'competency_id', '')::uuid, p_term->>'source_note', v_uid)
  on conflict (concept_key, language_code) do update
    set term = excluded.term, definition = excluded.definition, subject = excluded.subject, competency_id = excluded.competency_id,
        source_note = excluded.source_note, created_by = excluded.created_by, status = 'draft',
        reviewed_by = null, reviewed_at = null, review_notes = null, updated_at = now()
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'glossary.edited', 'glossary_term', v_id, jsonb_build_object('concept_key', p_term->>'concept_key', 'language', p_term->>'language_code'));
  return v_id;
end;
$$;
revoke all on function public.upsert_glossary_term(jsonb) from public, anon;
grant execute on function public.upsert_glossary_term(jsonb) to authenticated;

create or replace function public.review_glossary_term(p_id uuid, p_decision text, p_notes text default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); g public.glossary_terms%rowtype; v_new text;
begin
  if not (private.has_platform_permission(v_uid, 'glossary:review') or private.has_platform_permission(v_uid, 'curriculum:review')) then
    raise exception 'You do not have permission to review the glossary.' using errcode = '42501';
  end if;
  select * into g from public.glossary_terms where id = p_id for update;
  if not found then raise exception 'Term not found.' using errcode = 'P0002'; end if;
  v_new := case p_decision when 'approve' then 'reviewed' when 'retire' then 'retired' when 'return' then 'draft' end;
  if v_new is null then raise exception 'Decision must be approve, retire or return.' using errcode = '22023'; end if;
  if v_new = 'reviewed' and g.created_by = v_uid then
    raise exception 'A different reviewer must approve a term you wrote.' using errcode = '42501';
  end if;
  if v_new = 'draft' and coalesce(btrim(p_notes), '') = '' then
    raise exception 'Say what needs to change.' using errcode = '22023';
  end if;
  update public.glossary_terms set status = v_new, reviewed_by = v_uid, reviewed_at = now(), review_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'glossary.' || p_decision, 'glossary_term', p_id, jsonb_build_object('notes', p_notes));
  return v_new;
end;
$$;
revoke all on function public.review_glossary_term(uuid, text, text) from public, anon;
grant execute on function public.review_glossary_term(uuid, text, text) to authenticated;

create or replace function public.list_glossary_for_review(p_language text default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.has_platform_permission(auth.uid(), 'glossary:edit') or private.has_platform_permission(auth.uid(), 'glossary:review')
          or private.has_platform_permission(auth.uid(), 'curriculum:review') or private.has_platform_permission(auth.uid(), 'curriculum:import')) then
    raise exception 'You do not have permission to review the glossary.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('author', a.display_name, 'reviewer', r.display_name) order by g.status, g.concept_key, g.language_code)
    from public.glossary_terms g left join public.profiles a on a.id = g.created_by left join public.profiles r on r.id = g.reviewed_by
   where p_language is null or g.language_code = p_language), '[]'::jsonb);
end;
$$;
revoke all on function public.list_glossary_for_review(text) from public, anon;
grant execute on function public.list_glossary_for_review(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Offline sync
-- ---------------------------------------------------------------------------
-- Devices queue events while offline and send them in batches. Each event has
-- a client-generated UUID, so a resend is recognised and never applied twice.
create table public.device_sync_batches (
  id uuid primary key default gen_random_uuid(),
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  device_id text not null check (length(device_id) between 8 and 100),
  received_at timestamptz not null default now(),
  event_count integer not null default 0,
  applied integer not null default 0,
  duplicates integer not null default 0,
  rejected integer not null default 0
);
create index device_sync_batches_learner_idx on public.device_sync_batches(learner_user_id, received_at desc);
create table public.device_sync_events (
  client_event_id uuid primary key,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  batch_id uuid not null references public.device_sync_batches(id) on delete cascade,
  event_type text not null,
  occurred_at timestamptz,
  status text not null check (status in ('applied','rejected')),
  result jsonb,
  received_at timestamptz not null default now()
);
create index device_sync_events_learner_idx on public.device_sync_events(learner_user_id, received_at desc);
alter table public.device_sync_batches enable row level security;
alter table public.device_sync_events enable row level security;
revoke all on public.device_sync_batches, public.device_sync_events from anon, authenticated;
grant select on public.device_sync_batches, public.device_sync_events to authenticated;
grant all on public.device_sync_batches, public.device_sync_events to service_role;
create policy device_sync_batches_select_self on public.device_sync_batches for select to authenticated
using (learner_user_id = (select auth.uid()));
create policy device_sync_events_select_self on public.device_sync_events for select to authenticated
using (learner_user_id = (select auth.uid()));

create or replace function public.sync_submit(p_device_id text, p_events jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_batch uuid; e jsonb; v_id uuid; v_type text; v_at timestamptz; v_prev public.device_sync_events%rowtype;
  v_status text; v_result jsonb; v_results jsonb := '[]'::jsonb; v_applied int := 0; v_dup int := 0; v_rej int := 0;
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
    v_result := null;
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
      if v_at is null or v_at > now() + interval '5 minutes' or v_at < now() - interval '30 days' then
        raise exception 'Event time is missing or outside the last 30 days.' using errcode = '22023';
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
    exception when others then
      v_status := 'rejected'; v_rej := v_rej + 1; v_result := jsonb_build_object('error', sqlerrm);
    end;
    insert into public.device_sync_events(client_event_id, learner_user_id, batch_id, event_type, occurred_at, status, result)
    values (v_id, v_uid, v_batch, coalesce(left(v_type, 40), 'unknown'), v_at, v_status, v_result);
    v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', v_status, 'result', v_result));
  end loop;

  update public.device_sync_batches set applied = v_applied, duplicates = v_dup, rejected = v_rej where id = v_batch;
  return jsonb_build_object('batch_id', v_batch, 'applied', v_applied, 'duplicates', v_dup, 'rejected', v_rej, 'results', v_results);
end;
$$;
revoke all on function public.sync_submit(text, jsonb) from public, anon;
grant execute on function public.sync_submit(text, jsonb) to authenticated;
