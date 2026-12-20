-- Learnora 2.0 Phase 1: intelligence foundation.
--
-- Extends the existing competency graph and mastery engine. It adds no
-- parallel "skills", "profile" or "assessment" tables. Everything here is
-- additive: new columns are nullable or have defaults, and the widened check
-- constraint still accepts every existing value.
--
-- Contents:
--   1. Curriculum provenance and review on competency_frameworks
--   2. Objective -> competency foreign key (it was a text code)
--   3. New evidence types, question links and an "assisted" flag
--   4. Certainty labels on mastery (evaluator rules-v2)
--   5. Misconceptions, and question <-> competency / misconception links
--   6. Adaptive diagnostic sessions (deterministic, no AI)
--   7. Learning profile and recovery path read functions
--   8. Curriculum import, review and educator tagging functions
--
-- Rollback (manual; run only with owner approval):
--   drop function public.diagnostic_start, public.diagnostic_answer,
--     public.diagnostic_result, public.my_learning_profile,
--     public.import_competency_framework, public.review_competency_framework,
--     public.list_competency_frameworks_for_review,
--     public.set_question_competencies, public.set_question_misconception,
--     public.link_objective_competency, public.list_diagnostic_targets;
--   drop the private.diagnostic_* and private.recovery_path functions;
--   drop table public.diagnostic_sessions, public.learner_misconceptions,
--     public.question_misconceptions, public.question_competencies,
--     public.misconceptions;
--   restore rules-v1 private.evaluate_competency_mastery from
--     20261216064821_learning_intelligence.sql;
--   alter table ... drop column for each column added below;
--   restore the original evidence_type check constraint.

-- ---------------------------------------------------------------------------
-- 1. Curriculum provenance and review
-- ---------------------------------------------------------------------------
alter table public.competency_frameworks
  add column if not exists subject text,
  add column if not exists education_level text,
  add column if not exists version_label text,
  add column if not exists source_title text,
  add column if not exists source_url text,
  add column if not exists source_retrieved_on date,
  add column if not exists imported_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text;

-- A platform-wide (non-organisation) framework can only be published with a
-- cited source document and a recorded review. Organisation frameworks belong
-- to that organisation and follow its own process.
alter table public.competency_frameworks
  add constraint competency_frameworks_published_needs_source
  check (status <> 'published' or organisation_id is not null
         or (source_title is not null and reviewed_at is not null));

alter table public.competencies add column if not exists sort_order integer not null default 0;
create index if not exists competencies_framework_idx on public.competencies(framework_id, sort_order);
create index if not exists competency_prerequisites_prereq_idx on public.competency_prerequisites(prerequisite_competency_id);

-- ---------------------------------------------------------------------------
-- 2. Objectives link to competencies by key, not only by text code
-- ---------------------------------------------------------------------------
alter table public.learning_objectives
  add column if not exists competency_id uuid references public.competencies(id) on delete set null;
create index if not exists learning_objectives_competency_idx on public.learning_objectives(competency_id);
-- Backfill only where the text code identifies exactly one competency.
update public.learning_objectives o set competency_id = c.id
  from public.competencies c
 where o.competency_id is null and o.competency_code is not null and c.code = o.competency_code
   and (select count(*) from public.competencies c2 where c2.code = o.competency_code) = 1;

-- ---------------------------------------------------------------------------
-- 3. Evidence: new types, question link, assisted flag
-- ---------------------------------------------------------------------------
alter table public.learner_competency_evidence drop constraint learner_competency_evidence_evidence_type_check;
alter table public.learner_competency_evidence add constraint learner_competency_evidence_evidence_type_check
  check (evidence_type in ('assessment','project','practical','educator_observation','portfolio',
                           'diagnostic','explanation','transfer','retrieval','simulation'));
alter table public.learner_competency_evidence
  add column if not exists question_id uuid references public.assessment_questions(id) on delete set null,
  add column if not exists assisted boolean not null default false;
create index if not exists learner_competency_evidence_learner_idx
  on public.learner_competency_evidence(learner_user_id, competency_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Mastery certainty (rules-v2)
-- ---------------------------------------------------------------------------
alter table public.learner_competency_mastery
  add column if not exists certainty text check (certainty is null or certainty in ('enough_evidence','provisional','not_enough_evidence')),
  add column if not exists independence_ratio numeric check (independence_ratio is null or independence_ratio between 0 and 1);

-- rules-v2 keeps the rules-v1 mastery states unchanged and adds:
--   certainty  not_enough_evidence: fewer than 2 pieces of evidence, or none scored
--              provisional:         fewer than 2 scored pieces done without help,
--                                   or the latest evidence is over 180 days old
--              enough_evidence:     otherwise
--   confidence = min(1, unassisted scored pieces / 5) x recency
--                (recency 1.0 within 60 days, 0.7 within 180 days, else 0.4)
--   independence_ratio = share of evidence recorded without hints or AI help
create or replace function private.evaluate_competency_mastery(p_learner uuid, p_competency uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count int; v_weighted numeric; v_latest numeric; v_state text; v_scored int;
  v_unassisted int; v_unassisted_scored int; v_latest_at timestamptz; v_recency numeric;
  v_certainty text; v_confidence numeric;
begin
  select count(*), count(*) filter (where not e.assisted),
         count(*) filter (where not e.assisted and private.normalised_score(e.score_value, e.score_scale) is not null),
         max(e.created_at)
    into v_count, v_unassisted, v_unassisted_scored, v_latest_at
    from public.learner_competency_evidence e
   where e.learner_user_id = p_learner and e.competency_id = p_competency and e.verification_status <> 'rejected';
  if v_count = 0 then
    delete from public.learner_competency_mastery where learner_user_id = p_learner and competency_id = p_competency;
    return;
  end if;
  with scored as (
    select private.normalised_score(e.score_value, e.score_scale) s,
           row_number() over (order by e.created_at desc) rn
      from public.learner_competency_evidence e
     where e.learner_user_id = p_learner and e.competency_id = p_competency
       and e.verification_status <> 'rejected'
       and private.normalised_score(e.score_value, e.score_scale) is not null)
  select count(*), sum(s * (6 - rn)) / nullif(sum(6 - rn), 0), max(s) filter (where rn = 1)
    into v_scored, v_weighted, v_latest
    from scored where rn <= 5;

  v_state := case
    when v_count >= 3 and v_weighted >= 0.80 and v_latest >= 0.70 then 'mastered'
    when v_count >= 2 and v_weighted >= 0.65 then 'demonstrated'
    when v_weighted is null or v_weighted >= 0.40 then 'developing'
    else 'introduced' end;

  v_recency := case when v_latest_at >= now() - interval '60 days' then 1.0
                    when v_latest_at >= now() - interval '180 days' then 0.7 else 0.4 end;
  v_certainty := case
    when v_count < 2 or v_scored = 0 then 'not_enough_evidence'
    when v_unassisted_scored < 2 or v_latest_at < now() - interval '180 days' then 'provisional'
    else 'enough_evidence' end;
  v_confidence := round(least(1.0, v_unassisted_scored / 5.0) * v_recency, 2);

  insert into public.learner_competency_mastery(learner_user_id, competency_id, mastery_state, evidence_count, confidence,
                                                rationale, evaluated_at, evaluator_version, certainty, independence_ratio)
  values (p_learner, p_competency, v_state, v_count, v_confidence,
    format('Based on %s piece(s) of evidence%s. %s %s',
      v_count,
      case when v_weighted is null then ' with no scores yet'
           else format('; recent weighted average %s%%, most recent %s%%', round(v_weighted * 100), round(v_latest * 100)) end,
      case v_state
        when 'mastered' then 'Mastered needs at least 3 pieces of evidence, an average of 80% or more and a latest result of at least 70%.'
        when 'demonstrated' then 'Demonstrated needs at least 2 pieces of evidence and an average of 65% or more. Mastered needs 3 or more pieces averaging 80%.'
        when 'developing' then 'Developing: keep practising. Demonstrated needs at least 2 pieces of evidence averaging 65% or more.'
        else 'Introduced: this topic needs more practice and support before the next step.' end,
      case v_certainty
        when 'not_enough_evidence' then 'There is not enough evidence yet to be sure.'
        when 'provisional' then 'This is a provisional estimate: it needs more recent work done without hints.'
        else 'There is enough recent, independent evidence for this estimate.' end),
    now(), 'rules-v2', v_certainty, round(v_unassisted::numeric / v_count, 2))
  on conflict (learner_user_id, competency_id) do update
    set mastery_state = excluded.mastery_state, evidence_count = excluded.evidence_count,
        confidence = excluded.confidence, rationale = excluded.rationale,
        evaluated_at = excluded.evaluated_at, evaluator_version = excluded.evaluator_version,
        certainty = excluded.certainty, independence_ratio = excluded.independence_ratio;
end;
$$;
revoke all on function private.evaluate_competency_mastery(uuid, uuid) from public, anon, authenticated;

-- Re-evaluate any existing mastery rows under rules-v2.
do $$
declare r record;
begin
  for r in select learner_user_id, competency_id from public.learner_competency_mastery loop
    perform private.evaluate_competency_mastery(r.learner_user_id, r.competency_id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Misconceptions and question links
-- ---------------------------------------------------------------------------
create table public.misconceptions (
  id uuid primary key default gen_random_uuid(),
  competency_id uuid not null references public.competencies(id) on delete cascade,
  title text not null check (length(title) between 3 and 200),
  description text,
  diagnostic_hint text,
  created_at timestamptz not null default now()
);
create index misconceptions_competency_idx on public.misconceptions(competency_id);

create table public.question_competencies (
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  weight numeric not null default 1 check (weight > 0 and weight <= 1),
  use_in_diagnostics boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (question_id, competency_id)
);
create index question_competencies_competency_idx on public.question_competencies(competency_id);

-- An answer (exactly as submitted) that indicates a known misconception.
create table public.question_misconceptions (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.assessment_questions(id) on delete cascade,
  answer jsonb not null,
  misconception_id uuid not null references public.misconceptions(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (question_id, answer)
);

create table public.learner_misconceptions (
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  misconception_id uuid not null references public.misconceptions(id) on delete cascade,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  times_seen integer not null default 1 check (times_seen > 0),
  resolved_at timestamptz,
  primary key (learner_user_id, misconception_id)
);

alter table public.misconceptions enable row level security;
alter table public.question_competencies enable row level security;
alter table public.question_misconceptions enable row level security;
alter table public.learner_misconceptions enable row level security;
revoke all on public.misconceptions, public.question_competencies, public.question_misconceptions, public.learner_misconceptions from anon, authenticated;
grant select on public.misconceptions, public.question_competencies, public.question_misconceptions, public.learner_misconceptions to authenticated;
grant all on public.misconceptions, public.question_competencies, public.question_misconceptions, public.learner_misconceptions to service_role;

create policy misconceptions_select_framework_access on public.misconceptions for select to authenticated
using (exists (select 1 from public.competencies c join public.competency_frameworks f on f.id = c.framework_id
               where c.id = competency_id and f.status = 'published'
                 and (f.organisation_id is null or private.has_active_membership(f.organisation_id, null))));
-- Question links can reveal answers (misconceptions) or assessment design, so
-- only the people who manage the course can read them directly.
create policy question_competencies_select_manager on public.question_competencies for select to authenticated
using (exists (select 1 from public.assessment_questions q join public.assessments a on a.id = q.assessment_id
               join public.courses c on c.id = a.course_id
               where q.id = question_id and private.can_manage_academy(c.academy_id)));
create policy question_misconceptions_select_manager on public.question_misconceptions for select to authenticated
using (exists (select 1 from public.assessment_questions q join public.assessments a on a.id = q.assessment_id
               join public.courses c on c.id = a.course_id
               where q.id = question_id and private.can_manage_academy(c.academy_id)));
create policy learner_misconceptions_select_self on public.learner_misconceptions for select to authenticated
using (learner_user_id = (select auth.uid()));
create policy learner_misconceptions_select_guardian on public.learner_misconceptions for select to authenticated
using (private.guardian_has_scope(learner_user_id, 'learning_progress'));

-- ---------------------------------------------------------------------------
-- 6. Adaptive diagnostic sessions
-- ---------------------------------------------------------------------------
-- The diagnostic walks the prerequisite graph backwards from a target topic:
--   * ask one question on the target;
--   * if it is answered wrongly, queue that topic's direct prerequisites,
--     the ones most other topics depend on first;
--   * stop a branch when a prerequisite is answered correctly;
--   * stop when nothing is left to ask or the item budget (12) is used.
-- A break point is a topic answered wrongly whose prerequisites were not
-- answered wrongly. Results describe what to learn next; they never label
-- the learner.
create table public.diagnostic_sessions (
  id uuid primary key default gen_random_uuid(),
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  target_competency_id uuid not null references public.competencies(id) on delete cascade,
  status text not null default 'in_progress' check (status in ('in_progress','completed','abandoned')),
  max_items integer not null default 12 check (max_items between 1 and 30),
  items_asked integer not null default 0 check (items_asked >= 0),
  node_results jsonb not null default '{}'::jsonb,
  queue uuid[] not null default '{}',
  asked_question_ids uuid[] not null default '{}',
  current_competency_id uuid references public.competencies(id) on delete set null,
  current_question_id uuid references public.assessment_questions(id) on delete set null,
  break_points uuid[] not null default '{}',
  budget_exhausted boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create index diagnostic_sessions_learner_idx on public.diagnostic_sessions(learner_user_id, started_at desc);
alter table public.diagnostic_sessions enable row level security;
revoke all on public.diagnostic_sessions from anon, authenticated;
grant select on public.diagnostic_sessions to authenticated;
grant all on public.diagnostic_sessions to service_role;
create policy diagnostic_sessions_select_self on public.diagnostic_sessions for select to authenticated
using (learner_user_id = (select auth.uid()));

-- A topic is reachable when its framework is published and visible to the user.
create or replace function private.competency_is_visible(p_competency uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.competencies c join public.competency_frameworks f on f.id = c.framework_id
                 where c.id = p_competency and f.status = 'published'
                   and (f.organisation_id is null or private.has_active_membership(f.organisation_id, null)));
$$;
revoke all on function private.competency_is_visible(uuid) from public, anon, authenticated;

-- Eligible probe: tagged for diagnostics, auto-markable, has a key, and comes
-- from a published, free course's published assessment.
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
     and a.publication_status = 'published' and c.publication_status = 'published' and c.access_type = 'free'
     and not (q.id = any(coalesce(p_exclude, '{}')))
   order by qc.weight desc, q.created_at, q.id
   limit 1;
$$;
revoke all on function private.diagnostic_pick_question(uuid, uuid[]) from public, anon, authenticated;

-- Move to the next topic that has a question, or finish the session.
create or replace function private.diagnostic_advance(p_session uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  s public.diagnostic_sessions%rowtype; v_next uuid; v_q uuid; v_breaks uuid[];
begin
  select * into s from public.diagnostic_sessions where id = p_session for update;
  loop
    if s.items_asked >= s.max_items then
      s.budget_exhausted := coalesce(array_length(s.queue, 1), 0) > 0;
      exit;
    end if;
    exit when coalesce(array_length(s.queue, 1), 0) = 0;
    v_next := s.queue[1];
    s.queue := s.queue[2:];
    continue when s.node_results ? v_next::text;
    v_q := private.diagnostic_pick_question(v_next, s.asked_question_ids);
    if v_q is null then
      s.node_results := s.node_results || jsonb_build_object(v_next::text, 'no_items');
      continue;
    end if;
    update public.diagnostic_sessions
       set queue = s.queue, node_results = s.node_results, current_competency_id = v_next, current_question_id = v_q
     where id = p_session;
    return;
  end loop;

  select coalesce(array_agg(key::uuid), '{}') into v_breaks
    from jsonb_each_text(s.node_results) n
   where n.value = 'fail'
     and not exists (select 1 from public.competency_prerequisites p
                      where p.competency_id = n.key::uuid
                        and s.node_results ->> p.prerequisite_competency_id::text = 'fail');
  update public.diagnostic_sessions
     set queue = s.queue, node_results = s.node_results, current_competency_id = null, current_question_id = null,
         break_points = v_breaks, budget_exhausted = s.budget_exhausted, status = 'completed', completed_at = now()
   where id = p_session;
end;
$$;
revoke all on function private.diagnostic_advance(uuid) from public, anon, authenticated;

-- What the learner sees for the current step. Never includes the answer key.
create or replace function private.diagnostic_view(p_session uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case when s.status = 'in_progress' then
    jsonb_build_object('session_id', s.id, 'status', s.status, 'items_asked', s.items_asked, 'max_items', s.max_items,
      'question', jsonb_build_object('id', q.id, 'type', q.question_type, 'prompt', q.prompt, 'options', q.options),
      'topic', c.title)
  else jsonb_build_object('session_id', s.id, 'status', s.status, 'items_asked', s.items_asked, 'max_items', s.max_items) end
  from public.diagnostic_sessions s
  left join public.assessment_questions q on q.id = s.current_question_id
  left join public.competencies c on c.id = s.current_competency_id
  where s.id = p_session;
$$;
revoke all on function private.diagnostic_view(uuid) from public, anon, authenticated;

create or replace function public.diagnostic_start(p_target_competency uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_today int;
begin
  if v_uid is null then raise exception 'Sign in to start a diagnostic.' using errcode = '42501'; end if;
  if not private.competency_is_visible(p_target_competency) then
    raise exception 'This topic is not available.' using errcode = '42501';
  end if;
  select count(*) into v_today from public.diagnostic_sessions
   where learner_user_id = v_uid and started_at > now() - interval '1 day';
  if v_today >= 20 then raise exception 'You have started 20 diagnostics today. Please try again tomorrow.' using errcode = 'P0001'; end if;
  update public.diagnostic_sessions set status = 'abandoned', completed_at = now()
   where learner_user_id = v_uid and target_competency_id = p_target_competency and status = 'in_progress';
  insert into public.diagnostic_sessions(learner_user_id, target_competency_id, queue)
  values (v_uid, p_target_competency, array[p_target_competency]) returning id into v_id;
  perform private.diagnostic_advance(v_id);
  return private.diagnostic_view(v_id);
end;
$$;
revoke all on function public.diagnostic_start(uuid) from public, anon;
grant execute on function public.diagnostic_start(uuid) to authenticated;

create or replace function public.diagnostic_answer(p_session uuid, p_answer jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); s public.diagnostic_sessions%rowtype; v_key jsonb; v_correct boolean;
  v_prereqs uuid[]; v_mis uuid;
begin
  select * into s from public.diagnostic_sessions where id = p_session for update;
  if not found or s.learner_user_id is distinct from v_uid then
    raise exception 'Diagnostic not found.' using errcode = '42501';
  end if;
  if s.status <> 'in_progress' or s.current_question_id is null then
    raise exception 'This diagnostic has finished.' using errcode = 'P0001';
  end if;
  if p_answer is null or p_answer = 'null'::jsonb then raise exception 'Choose or enter an answer.' using errcode = '22023'; end if;
  select correct_answer into v_key from public.assessment_question_keys where question_id = s.current_question_id;
  v_correct := v_key is not null and p_answer = v_key;

  insert into public.learner_competency_evidence(learner_user_id, competency_id, evidence_type, evidence_reference,
                                                 score_value, score_scale, question_id, assisted)
  values (v_uid, s.current_competency_id, 'diagnostic', 'diagnostic:' || s.id, case when v_correct then 100 else 0 end,
          'percent', s.current_question_id, false);

  -- Known misconception behind this answer?
  select misconception_id into v_mis from public.question_misconceptions
   where question_id = s.current_question_id and answer = p_answer;
  if v_mis is not null then
    insert into public.learner_misconceptions(learner_user_id, misconception_id)
    values (v_uid, v_mis)
    on conflict (learner_user_id, misconception_id) do update
      set last_seen = now(), times_seen = public.learner_misconceptions.times_seen + 1, resolved_at = null;
  elsif v_correct then
    update public.learner_misconceptions lm set resolved_at = now()
      from public.misconceptions m
     where m.id = lm.misconception_id and m.competency_id = s.current_competency_id
       and lm.learner_user_id = v_uid and lm.resolved_at is null;
  end if;

  s.node_results := s.node_results || jsonb_build_object(s.current_competency_id::text, case when v_correct then 'pass' else 'fail' end);
  if not v_correct then
    select coalesce(array_agg(p.prerequisite_competency_id order by
             (select count(*) from public.competency_prerequisites d where d.prerequisite_competency_id = p.prerequisite_competency_id) desc,
             c.sort_order, c.code), '{}')
      into v_prereqs
      from public.competency_prerequisites p join public.competencies c on c.id = p.prerequisite_competency_id
     where p.competency_id = s.current_competency_id
       and not (s.node_results ? p.prerequisite_competency_id::text);
    s.queue := s.queue || v_prereqs;
  end if;
  update public.diagnostic_sessions
     set node_results = s.node_results, queue = s.queue, items_asked = s.items_asked + 1,
         asked_question_ids = s.asked_question_ids || s.current_question_id
   where id = p_session;
  perform private.diagnostic_advance(p_session);
  return private.diagnostic_view(p_session) || jsonb_build_object('last_answer_correct', v_correct);
end;
$$;
revoke all on function public.diagnostic_answer(uuid, jsonb) from public, anon;
grant execute on function public.diagnostic_answer(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Recovery path, results and the learning profile
-- ---------------------------------------------------------------------------
-- Lessons that teach a topic: objectives mapped to it in published courses
-- that are free or that the learner is enrolled in.
create or replace function private.lessons_for_competency(p_learner uuid, p_competency uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(distinct jsonb_build_object('lesson_id', l.id, 'lesson', l.title, 'course_id', co.id, 'course', co.title)), '[]'::jsonb)
    from public.learning_objectives o
    join public.courses co on co.id = o.course_id
    left join public.lessons l on l.id = o.lesson_id
   where o.competency_id = p_competency and co.publication_status = 'published'
     and (co.access_type = 'free' or exists (select 1 from public.enrolments e where e.course_id = co.id and e.learner_id = p_learner and e.status = 'active'));
$$;
revoke all on function private.lessons_for_competency(uuid, uuid) from public, anon, authenticated;

-- Steps in teaching order: break points first (deepest first), then each
-- failed topic between them and the target, ending with the target.
create or replace function private.recovery_path(p_session uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with recursive s as (select * from public.diagnostic_sessions where id = p_session),
  failed as (select key::uuid id from s, jsonb_each_text(s.node_results) n where n.value = 'fail'),
  -- depth = longest chain of failed prerequisites below a failed topic
  chain(id, depth) as (
    select f.id, 0 from failed f where exists (select 1 from s where f.id = any(s.break_points))
    union all
    select p.competency_id, ch.depth + 1 from chain ch
      join public.competency_prerequisites p on p.prerequisite_competency_id = ch.id
      join failed f on f.id = p.competency_id
     where ch.depth < 30),
  steps as (select id, max(depth) depth from chain group by id)
  select coalesce(jsonb_agg(jsonb_build_object(
           'competency_id', c.id, 'code', c.code, 'topic', c.title,
           'is_break_point', exists (select 1 from s where c.id = any(s.break_points)),
           'misconceptions', coalesce((select jsonb_agg(jsonb_build_object('title', m.title, 'hint', m.diagnostic_hint))
                                         from public.learner_misconceptions lm join public.misconceptions m on m.id = lm.misconception_id
                                        where lm.learner_user_id = (select learner_user_id from s) and m.competency_id = c.id and lm.resolved_at is null), '[]'::jsonb),
           'lessons', private.lessons_for_competency((select learner_user_id from s), c.id),
           'practice_available', (select count(*) from public.question_competencies qc where qc.competency_id = c.id))
         order by st.depth, c.sort_order, c.code), '[]'::jsonb)
    from steps st join public.competencies c on c.id = st.id;
$$;
revoke all on function private.recovery_path(uuid) from public, anon, authenticated;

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
    when s.status <> 'completed' then 'This diagnostic is not finished yet.'
    when s.node_results ->> s.target_competency_id::text = 'pass' then
      format('You answered the %s question correctly, so no gaps were found on this path. One question is a first sign, not proof: keep practising to confirm it.', v_target)
    when s.node_results ->> s.target_competency_id::text = 'no_items' then
      format('There are no diagnostic questions for %s yet, so nothing could be checked.', v_target)
    when coalesce(array_length(s.break_points, 1), 0) = 0 then
      format('We could not find a single starting point for %s. Work through the steps below with your teacher.', v_target)
    else format('We found where to start before %s. Begin with the first step below.', v_target) end;
  return jsonb_build_object(
    'session_id', s.id, 'status', s.status, 'target', v_target, 'items_asked', s.items_asked,
    'budget_exhausted', s.budget_exhausted, 'summary', v_summary,
    'checked', (select coalesce(jsonb_agg(jsonb_build_object('topic', c.title, 'result', n.value) order by c.sort_order, c.code), '[]'::jsonb)
                  from jsonb_each_text(s.node_results) n join public.competencies c on c.id = n.key::uuid),
    'steps', case when s.status = 'completed' then private.recovery_path(s.id) else '[]'::jsonb end,
    'note', 'Each topic was checked with one question. Results are a starting point for learning, not a mark or a judgement.');
end;
$$;
revoke all on function public.diagnostic_result(uuid) from public, anon;
grant execute on function public.diagnostic_result(uuid) to authenticated;

-- Topics a learner can run a diagnostic on: published, visible, with at least
-- one eligible question somewhere in their prerequisite chain or on themselves.
create or replace function public.list_diagnostic_targets()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('framework_id', f.id, 'framework', f.name, 'subject', f.subject,
                                               'education_level', f.education_level, 'competency_id', c.id,
                                               'code', c.code, 'topic', c.title)
                            order by f.name, c.sort_order, c.code), '[]'::jsonb)
    from public.competencies c join public.competency_frameworks f on f.id = c.framework_id
   where auth.uid() is not null and f.status = 'published'
     and (f.organisation_id is null or private.has_active_membership(f.organisation_id, null))
     and private.diagnostic_pick_question(c.id, '{}') is not null;
$$;
revoke all on function public.list_diagnostic_targets() from public, anon;
grant execute on function public.list_diagnostic_targets() to authenticated;

create or replace function public.my_learning_profile()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'mastery', coalesce((select jsonb_agg(jsonb_build_object(
        'competency_id', c.id, 'topic', c.title, 'framework', f.name, 'state', m.mastery_state,
        'certainty', m.certainty, 'confidence', m.confidence, 'evidence_count', m.evidence_count,
        'independence_ratio', m.independence_ratio, 'rationale', m.rationale, 'evaluated_at', m.evaluated_at)
        order by f.name, c.sort_order, c.code)
      from public.learner_competency_mastery m join public.competencies c on c.id = m.competency_id
      join public.competency_frameworks f on f.id = c.framework_id
      where m.learner_user_id = auth.uid()), '[]'::jsonb),
    'misconceptions', coalesce((select jsonb_agg(jsonb_build_object('topic', c.title, 'title', mi.title, 'hint', mi.diagnostic_hint,
        'times_seen', lm.times_seen, 'last_seen', lm.last_seen) order by lm.last_seen desc)
      from public.learner_misconceptions lm join public.misconceptions mi on mi.id = lm.misconception_id
      join public.competencies c on c.id = mi.competency_id
      where lm.learner_user_id = auth.uid() and lm.resolved_at is null), '[]'::jsonb),
    'diagnostics', coalesce((select jsonb_agg(jsonb_build_object('session_id', d.id, 'topic', c.title, 'status', d.status,
        'started_at', d.started_at, 'break_points', coalesce(array_length(d.break_points, 1), 0)) order by d.started_at desc)
      from (select * from public.diagnostic_sessions where learner_user_id = auth.uid() and status <> 'abandoned'
            order by started_at desc limit 10) d
      join public.competencies c on c.id = d.target_competency_id), '[]'::jsonb),
    'goals', coalesce((select jsonb_agg(to_jsonb(g) - 'learner_user_id') from public.learner_learning_goals g
                       where g.learner_user_id = auth.uid()), '[]'::jsonb))
  where auth.uid() is not null;
$$;
revoke all on function public.my_learning_profile() from public, anon;
grant execute on function public.my_learning_profile() to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Curriculum import and review; educator tagging
-- ---------------------------------------------------------------------------
-- Imports (or replaces) a DRAFT platform framework from JSON:
-- { code, name, description?, subject?, education_level?, country_code?, version_label?,
--   source: { title, url?, retrieved_on? },
--   competencies: [ { code, title, description?, parent_code?, level?, sort_order?,
--                     prerequisites?: [code], misconceptions?: [ { title, description?, diagnostic_hint? } ] } ] }
-- Needs the curriculum:import permission. Content is never published by import.
create or replace function public.import_competency_framework(p_payload jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_fw uuid; v_status text; c jsonb; v_code text; v_cycle boolean; v_count int;
begin
  if not private.has_platform_permission(v_uid, 'curriculum:import') then
    raise exception 'You do not have permission to import curricula.' using errcode = '42501';
  end if;
  if coalesce(trim(p_payload->>'code'), '') !~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,80}$' then
    raise exception 'Framework code must be 2 to 81 letters, numbers, dots, dashes or underscores.' using errcode = '22023';
  end if;
  if coalesce(trim(p_payload->>'name'), '') = '' then raise exception 'Framework name is required.' using errcode = '22023'; end if;
  if coalesce(trim(p_payload #>> '{source,title}'), '') = '' then
    raise exception 'Cite the source document (source.title). Learnora does not publish uncited curriculum statements.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_payload->'competencies') <> 'array' or jsonb_array_length(p_payload->'competencies') = 0 then
    raise exception 'Add at least one competency.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_payload->'competencies') > 2000 then raise exception 'At most 2000 competencies per import.' using errcode = '22023'; end if;
  if (select count(distinct x->>'code') <> count(*) or bool_or(coalesce(trim(x->>'code'), '') = '' or coalesce(trim(x->>'title'), '') = '')
        from jsonb_array_elements(p_payload->'competencies') x) then
    raise exception 'Every competency needs a unique code and a title.' using errcode = '22023';
  end if;

  select id, status into v_fw, v_status from public.competency_frameworks where code = p_payload->>'code' for update;
  if v_fw is not null and v_status <> 'draft' then
    raise exception 'Framework % is %; only drafts can be re-imported. Import a new version with a new code.', p_payload->>'code', v_status using errcode = 'P0001';
  end if;
  if v_fw is not null and (select organisation_id from public.competency_frameworks where id = v_fw) is not null then
    raise exception 'That code belongs to an organisation framework.' using errcode = '42501';
  end if;
  if v_fw is null then
    insert into public.competency_frameworks(code, name, status) values (p_payload->>'code', p_payload->>'name', 'draft') returning id into v_fw;
  else
    delete from public.competencies where framework_id = v_fw;
  end if;
  update public.competency_frameworks set
    name = p_payload->>'name', description = p_payload->>'description', subject = p_payload->>'subject',
    education_level = p_payload->>'education_level', country_code = upper(nullif(p_payload->>'country_code', ''))::char(2),
    version_label = p_payload->>'version_label', source_title = p_payload #>> '{source,title}',
    source_url = nullif(p_payload #>> '{source,url}', ''), source_retrieved_on = nullif(p_payload #>> '{source,retrieved_on}', '')::date,
    imported_by = v_uid, reviewed_by = null, reviewed_at = null, review_notes = null
  where id = v_fw;

  for c in select x from jsonb_array_elements(p_payload->'competencies') x loop
    insert into public.competencies(framework_id, code, title, description, level, sort_order)
    values (v_fw, trim(c->>'code'), trim(c->>'title'), c->>'description', c->>'level', coalesce((c->>'sort_order')::int, 0));
  end loop;
  for c in select x from jsonb_array_elements(p_payload->'competencies') x loop
    v_code := trim(c->>'code');
    if coalesce(c->>'parent_code', '') <> '' then
      update public.competencies set parent_competency_id = (select id from public.competencies where framework_id = v_fw and code = c->>'parent_code')
       where framework_id = v_fw and code = v_code;
      if not exists (select 1 from public.competencies where framework_id = v_fw and code = c->>'parent_code') then
        raise exception 'Competency % has unknown parent_code %.', v_code, c->>'parent_code' using errcode = '22023';
      end if;
    end if;
    if jsonb_typeof(c->'prerequisites') = 'array' then
      if exists (select 1 from jsonb_array_elements_text(c->'prerequisites') p
                  where not exists (select 1 from public.competencies where framework_id = v_fw and code = p)) then
        raise exception 'Competency % lists a prerequisite that is not in this framework.', v_code using errcode = '22023';
      end if;
      insert into public.competency_prerequisites(competency_id, prerequisite_competency_id)
      select me.id, pre.id from public.competencies me, jsonb_array_elements_text(c->'prerequisites') p
        join public.competencies pre on pre.framework_id = v_fw and pre.code = p
       where me.framework_id = v_fw and me.code = v_code
      on conflict do nothing;
    end if;
    if jsonb_typeof(c->'misconceptions') = 'array' then
      insert into public.misconceptions(competency_id, title, description, diagnostic_hint)
      select me.id, m->>'title', m->>'description', m->>'diagnostic_hint'
        from public.competencies me, jsonb_array_elements(c->'misconceptions') m
       where me.framework_id = v_fw and me.code = v_code;
    end if;
  end loop;

  -- Prerequisites must form a graph without cycles.
  with recursive walk(start_id, id, depth) as (
    select p.competency_id, p.prerequisite_competency_id, 1 from public.competency_prerequisites p
      join public.competencies c on c.id = p.competency_id where c.framework_id = v_fw
    union all
    select w.start_id, p.prerequisite_competency_id, w.depth + 1 from walk w
      join public.competency_prerequisites p on p.competency_id = w.id where w.depth < 200)
  select exists (select 1 from walk where start_id = id) into v_cycle;
  if v_cycle then raise exception 'The prerequisites contain a cycle (a topic that eventually requires itself).' using errcode = '22023'; end if;

  select count(*) into v_count from public.competencies where framework_id = v_fw;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'curriculum.imported', 'competency_framework', v_fw, jsonb_build_object('code', p_payload->>'code', 'competencies', v_count));
  return jsonb_build_object('framework_id', v_fw, 'status', 'draft', 'competencies', v_count);
end;
$$;
revoke all on function public.import_competency_framework(jsonb) from public, anon;
grant execute on function public.import_competency_framework(jsonb) to authenticated;

create or replace function public.list_competency_frameworks_for_review()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.has_platform_permission(auth.uid(), 'curriculum:review') or private.has_platform_permission(auth.uid(), 'curriculum:import')) then
    raise exception 'You do not have permission to review curricula.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', f.id, 'code', f.code, 'name', f.name, 'status', f.status, 'subject', f.subject, 'education_level', f.education_level,
      'version_label', f.version_label, 'source_title', f.source_title, 'source_url', f.source_url,
      'source_retrieved_on', f.source_retrieved_on, 'imported_by', ip.display_name, 'reviewed_by', rp.display_name,
      'reviewed_at', f.reviewed_at, 'review_notes', f.review_notes,
      'competencies', (select count(*) from public.competencies c where c.framework_id = f.id),
      'prerequisites', (select count(*) from public.competency_prerequisites p join public.competencies c on c.id = p.competency_id where c.framework_id = f.id),
      'misconceptions', (select count(*) from public.misconceptions m join public.competencies c on c.id = m.competency_id where c.framework_id = f.id),
      'tagged_questions', (select count(distinct qc.question_id) from public.question_competencies qc join public.competencies c on c.id = qc.competency_id where c.framework_id = f.id))
      order by f.status, f.created_at desc)
    from public.competency_frameworks f
    left join public.profiles ip on ip.id = f.imported_by left join public.profiles rp on rp.id = f.reviewed_by
    where f.organisation_id is null), '[]'::jsonb);
end;
$$;
revoke all on function public.list_competency_frameworks_for_review() from public, anon;
grant execute on function public.list_competency_frameworks_for_review() to authenticated;

create or replace function public.review_competency_framework(p_framework uuid, p_decision text, p_notes text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); f public.competency_frameworks%rowtype; v_new text;
begin
  if not private.has_platform_permission(v_uid, 'curriculum:review') then
    raise exception 'You do not have permission to review curricula.' using errcode = '42501';
  end if;
  select * into f from public.competency_frameworks where id = p_framework and organisation_id is null for update;
  if not found then raise exception 'Framework not found.' using errcode = 'P0002'; end if;
  v_new := case p_decision when 'publish' then 'published' when 'archive' then 'archived' when 'return_to_draft' then 'draft' end;
  if v_new is null then raise exception 'Decision must be publish, archive or return_to_draft.' using errcode = '22023'; end if;
  if v_new = 'published' and not exists (select 1 from public.competencies where framework_id = f.id) then
    raise exception 'A framework needs at least one competency before it is published.' using errcode = 'P0001';
  end if;
  if v_new = 'draft' and coalesce(trim(p_notes), '') = '' then
    raise exception 'Say what needs to change when returning a framework to draft.' using errcode = '22023';
  end if;
  update public.competency_frameworks
     set status = v_new, reviewed_by = v_uid, reviewed_at = now(), review_notes = nullif(trim(p_notes), '')
   where id = f.id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'curriculum.' || p_decision, 'competency_framework', f.id, jsonb_build_object('code', f.code, 'notes', p_notes));
  return jsonb_build_object('framework_id', f.id, 'status', v_new);
end;
$$;
revoke all on function public.review_competency_framework(uuid, text, text) from public, anon;
grant execute on function public.review_competency_framework(uuid, text, text) to authenticated;

-- Educators tag their own questions with competencies: [{ competency_id, weight?, use_in_diagnostics? }]
create or replace function public.set_question_competencies(p_question uuid, p_links jsonb)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare v_academy uuid; v_count int;
begin
  select c.academy_id into v_academy from public.assessment_questions q join public.assessments a on a.id = q.assessment_id
    join public.courses c on c.id = a.course_id where q.id = p_question;
  if v_academy is null or not private.can_manage_academy(v_academy) then
    raise exception 'You can only tag questions in courses you manage.' using errcode = '42501';
  end if;
  if jsonb_typeof(coalesce(p_links, '[]'::jsonb)) <> 'array' then raise exception 'Links must be a list.' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) x
              where not private.competency_is_visible((x->>'competency_id')::uuid)) then
    raise exception 'Every competency must belong to a published framework you can use.' using errcode = '22023';
  end if;
  delete from public.question_competencies where question_id = p_question;
  insert into public.question_competencies(question_id, competency_id, weight, use_in_diagnostics)
  select p_question, (x->>'competency_id')::uuid, coalesce((x->>'weight')::numeric, 1), coalesce((x->>'use_in_diagnostics')::boolean, true)
    from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) x
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.set_question_competencies(uuid, jsonb) from public, anon;
grant execute on function public.set_question_competencies(uuid, jsonb) to authenticated;

-- Link (or with p_misconception null, unlink) an answer to a misconception.
create or replace function public.set_question_misconception(p_question uuid, p_answer jsonb, p_misconception uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_academy uuid;
begin
  select c.academy_id into v_academy from public.assessment_questions q join public.assessments a on a.id = q.assessment_id
    join public.courses c on c.id = a.course_id where q.id = p_question;
  if v_academy is null or not private.can_manage_academy(v_academy) then
    raise exception 'You can only edit questions in courses you manage.' using errcode = '42501';
  end if;
  if p_answer is null then raise exception 'Give the answer that shows the misconception.' using errcode = '22023'; end if;
  if p_misconception is null then
    delete from public.question_misconceptions where question_id = p_question and answer = p_answer;
    return;
  end if;
  if not exists (select 1 from public.misconceptions m where m.id = p_misconception and private.competency_is_visible(m.competency_id)) then
    raise exception 'Misconception not found.' using errcode = 'P0002';
  end if;
  insert into public.question_misconceptions(question_id, answer, misconception_id) values (p_question, p_answer, p_misconception)
  on conflict (question_id, answer) do update set misconception_id = excluded.misconception_id;
end;
$$;
revoke all on function public.set_question_misconception(uuid, jsonb, uuid) from public, anon;
grant execute on function public.set_question_misconception(uuid, jsonb, uuid) to authenticated;

create or replace function public.link_objective_competency(p_objective uuid, p_competency uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_academy uuid;
begin
  select c.academy_id into v_academy from public.learning_objectives o join public.courses c on c.id = o.course_id where o.id = p_objective;
  if v_academy is null or not private.can_manage_academy(v_academy) then
    raise exception 'You can only map objectives in courses you manage.' using errcode = '42501';
  end if;
  if p_competency is not null and not private.competency_is_visible(p_competency) then
    raise exception 'That competency is not in a published framework you can use.' using errcode = '22023';
  end if;
  update public.learning_objectives
     set competency_id = p_competency, competency_code = (select code from public.competencies where id = p_competency)
   where id = p_objective;
end;
$$;
revoke all on function public.link_objective_competency(uuid, uuid) from public, anon;
grant execute on function public.link_objective_competency(uuid, uuid) to authenticated;
