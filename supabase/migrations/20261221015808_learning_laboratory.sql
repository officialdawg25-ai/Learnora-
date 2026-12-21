-- Learnora 2.0 Phase 4: Learning Laboratory (the tools that need no AI).
--
--   1. Confidence Check (L-25): a confidence rating with each practice answer,
--      and a calibration summary.
--   2. Knowledge Mapper (L-04): the learner's topic graph with mastery states.
--   3. Recovery rhythm (L-27): returning after a break is celebrated; there is
--      no streak to lose.
--   4. Intervention planner (E-03): learners grouped by the topic to reteach.
--   5. Notifications (AD-03): preferences per category and in-app notices for
--      exam marking and disputes. Email and push are stored as preferences
--      but not delivered until a provider is configured.
--   6. Moderation (AD-04): report button, auto-hide after three reports,
--      a moderation queue and audit.
--
-- The Maths Workspace (L-11) and the daily question (L-28) run on the device
-- and need no database changes.
--
-- Additive except: public.practice_answer gains an optional p_confidence
-- argument (old 5-argument signature replaced; existing callers keep working
-- because the new argument has a default), and the community post select
-- policy now hides moderated posts from everyone except their author.
-- Also fixes a defect found while testing: the select policies on learning_spaces and
-- learning_space_memberships referred to each other, so every signed-in read of
-- spaces, memberships or posts failed with "infinite recursion detected in policy".
-- The same rules are now checked through two SECURITY DEFINER helpers (section 0).
-- Rollback (manual; owner approval): recreate practice_answer / practice_answer_core
-- and learning_space_posts_select_members from 20261220064953_adaptive_core.sql and
-- 20261122150152_learning_space_discussions.sql; drop the objects created below;
-- restore the previous user_notifications_notification_type_check.

-- ---------------------------------------------------------------------------
-- 0. Community space policies without recursion (same rules as before)
-- ---------------------------------------------------------------------------
create or replace function private.is_space_owner(p_space uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.learning_spaces s where s.id = p_space and s.owner_user_id = auth.uid()); $$;
create or replace function private.is_space_member(p_space uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.learning_space_memberships m where m.space_id = p_space and m.user_id = auth.uid() and m.status = 'active'); $$;
revoke all on function private.is_space_owner(uuid), private.is_space_member(uuid) from public, anon;
grant execute on function private.is_space_owner(uuid), private.is_space_member(uuid) to authenticated;

drop policy if exists learning_spaces_select_public_or_member on public.learning_spaces;
create policy learning_spaces_select_public_or_member on public.learning_spaces for select to authenticated
using ((status = 'active' and visibility = 'public') or owner_user_id = (select auth.uid()) or private.is_space_member(id));
drop policy if exists learning_space_memberships_select_self_or_owner on public.learning_space_memberships;
create policy learning_space_memberships_select_self_or_owner on public.learning_space_memberships for select to authenticated
using (user_id = (select auth.uid()) or private.is_space_owner(space_id));
drop policy if exists learning_space_posts_insert_members on public.learning_space_posts;
create policy learning_space_posts_insert_members on public.learning_space_posts for insert to authenticated
with check (author_user_id = (select auth.uid()) and (private.is_space_member(space_id) or private.is_space_owner(space_id)));
drop policy if exists learning_space_posts_delete_author_or_owner on public.learning_space_posts;
create policy learning_space_posts_delete_author_or_owner on public.learning_space_posts for delete to authenticated
using (author_user_id = (select auth.uid()) or private.is_space_owner(space_id));

-- ---------------------------------------------------------------------------
-- 1. Confidence Check
-- ---------------------------------------------------------------------------
alter table public.learner_competency_evidence
  add column if not exists confidence_rating smallint check (confidence_rating is null or confidence_rating between 1 and 3);

drop function if exists public.practice_answer(uuid, uuid, jsonb, text, uuid);
drop function if exists private.practice_answer_core(uuid, uuid, uuid, jsonb, text, uuid, timestamptz);

create or replace function private.practice_answer_core(p_uid uuid, p_competency uuid, p_question uuid, p_answer jsonb,
                                                        p_mode text, p_event uuid, p_occurred_at timestamptz, p_confidence smallint default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_key jsonb; v_correct boolean; v_mis jsonb; v_ref text; v_prev public.learner_competency_evidence%rowtype; v_due date;
begin
  if p_mode not in ('retrieval','transfer') then raise exception 'Unknown practice mode.' using errcode = '22023'; end if;
  if p_answer is null or p_answer = 'null'::jsonb then raise exception 'Choose or enter an answer.' using errcode = '22023'; end if;
  if p_confidence is not null and p_confidence not between 1 and 3 then raise exception 'Confidence must be 1, 2 or 3.' using errcode = '22023'; end if;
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
                                                 score_value, score_scale, question_id, assisted, created_at, confidence_rating)
  values (p_uid, p_competency, p_mode, v_ref, case when v_correct then 100 else 0 end, 'percent', p_question, false,
          least(now(), greatest(coalesce(p_occurred_at, now()), now() - interval '30 days')), p_confidence);
  v_mis := private.note_misconception(p_uid, p_question, p_answer, p_competency, v_correct);
  select due_on into v_due from public.review_schedule where learner_user_id = p_uid and competency_id = p_competency;
  return jsonb_build_object('correct', v_correct, 'duplicate', false, 'competency_id', p_competency,
    'topic', (select title from public.competencies where id = p_competency), 'next_review_on', v_due, 'misconception', v_mis,
    'calibration', case when p_confidence = 3 and not v_correct then 'You felt sure but this was not right yet. Worth a second look.'
                        when p_confidence = 1 and v_correct then 'You were unsure but got it right. You may know more than you think.' end);
end;
$$;
revoke all on function private.practice_answer_core(uuid, uuid, uuid, jsonb, text, uuid, timestamptz, smallint) from public, anon, authenticated;

create or replace function public.practice_answer(p_competency uuid, p_question uuid, p_answer jsonb,
                                                  p_mode text default 'retrieval', p_client_event_id uuid default null, p_confidence smallint default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  return private.practice_answer_core(auth.uid(), p_competency, p_question, p_answer, p_mode, p_client_event_id, now(), p_confidence);
end;
$$;
revoke all on function public.practice_answer(uuid, uuid, jsonb, text, uuid, smallint) from public, anon;
grant execute on function public.practice_answer(uuid, uuid, jsonb, text, uuid, smallint) to authenticated;

-- Calibration over the last 90 days. Needs at least 5 rated answers per level
-- before it says anything about a level.
create or replace function public.my_calibration()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with r as (
    select confidence_rating c, count(*) n, count(*) filter (where score_value >= 70) right_n
      from public.learner_competency_evidence
     where learner_user_id = auth.uid() and confidence_rating is not null and created_at > now() - interval '90 days'
     group by confidence_rating)
  select jsonb_build_object(
    'levels', coalesce((select jsonb_agg(jsonb_build_object('confidence', c, 'label', case c when 1 then 'Guessing' when 2 then 'Unsure' else 'Sure' end,
                         'answers', n, 'correct', right_n, 'accuracy', round(right_n::numeric / n, 2)) order by c) from r), '[]'::jsonb),
    'insight', case
      when (select n from r where c = 3) >= 5 and (select right_n::numeric / n from r where c = 3) < 0.6
        then 'When you feel sure, you are right less often than you expect. Try checking one step before you answer.'
      when (select n from r where c = 1) >= 5 and (select right_n::numeric / n from r where c = 1) >= 0.7
        then 'When you think you are guessing, you are usually right. Trust your first method a little more.'
      when (select sum(n) from r) >= 10 then 'Your confidence matches your results well. Keep rating your confidence: it is a useful habit.'
      else 'Rate your confidence on a few more answers to see your pattern.' end)
  where auth.uid() is not null;
$$;
revoke all on function public.my_calibration() from public, anon;
grant execute on function public.my_calibration() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Knowledge Mapper
-- ---------------------------------------------------------------------------
create or replace function public.my_knowledge_map(p_framework uuid default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_fw uuid := p_framework;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if v_fw is null then
    -- the framework the learner has most evidence in, else none
    select c.framework_id into v_fw from public.learner_competency_evidence e join public.competencies c on c.id = e.competency_id
     where e.learner_user_id = v_uid and private.competency_is_visible(c.id)
     group by c.framework_id order by count(*) desc limit 1;
  end if;
  return jsonb_build_object(
    'frameworks', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'subject', f.subject) order by f.name)
                   from public.competency_frameworks f where f.status = 'published'
                    and (f.organisation_id is null or private.has_active_membership(f.organisation_id, null))), '[]'::jsonb),
    'framework_id', v_fw,
    'nodes', coalesce((with recursive depth(id, d) as (
                 select c.id, 0 from public.competencies c where c.framework_id = v_fw
                    and not exists (select 1 from public.competency_prerequisites p where p.competency_id = c.id)
                 union all
                 select p.competency_id, depth.d + 1 from public.competency_prerequisites p join depth on depth.id = p.prerequisite_competency_id
                  where depth.d < 30)
               select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title,
                        'depth', coalesce((select max(d) from depth where depth.id = c.id), 0),
                        'state', coalesce(m.mastery_state, 'not_started'), 'certainty', m.certainty) order by c.sort_order, c.code)
                 from public.competencies c left join public.learner_competency_mastery m on m.competency_id = c.id and m.learner_user_id = v_uid
                where c.framework_id = v_fw and private.competency_is_visible(c.id)), '[]'::jsonb),
    'edges', coalesce((select jsonb_agg(jsonb_build_object('from', p.prerequisite_competency_id, 'to', p.competency_id))
                 from public.competency_prerequisites p join public.competencies c on c.id = p.competency_id
                where c.framework_id = v_fw and private.competency_is_visible(c.id)), '[]'::jsonb));
end;
$$;
revoke all on function public.my_knowledge_map(uuid) from public, anon;
grant execute on function public.my_knowledge_map(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Recovery rhythm (no streak to lose)
-- ---------------------------------------------------------------------------
create or replace function public.my_learning_rhythm()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with days as (
    select distinct (created_at at time zone 'Africa/Johannesburg')::date d from public.learner_competency_evidence
     where learner_user_id = auth.uid() and created_at > now() - interval '60 days'
    union
    select distinct (completed_at at time zone 'Africa/Johannesburg')::date from public.learning_progress
     where learner_id = auth.uid() and completed_at > now() - interval '60 days'),
  today as (select (now() at time zone 'Africa/Johannesburg')::date t),
  prev as (select max(d) p from days, today where d < today.t),
  improved as (
    select c.title from public.learner_competency_evidence e join public.competencies c on c.id = e.competency_id
     where e.learner_user_id = auth.uid() and e.created_at > now() - interval '14 days' and e.score_value is not null
     group by c.id, c.title
    having (array_agg(e.score_value order by e.created_at desc))[1] > (array_agg(e.score_value order by e.created_at))[1]
     limit 3)
  select jsonb_build_object(
    'active_days_28', (select count(*) from days, today where d > today.t - 28),
    'active_today', exists (select 1 from days, today where d = today.t),
    'days_since_previous', (select today.t - prev.p from today, prev),
    'improved_topics', coalesce((select jsonb_agg(title) from improved), '[]'::jsonb),
    'message', case
      when exists (select 1 from days, today where d = today.t) and coalesce((select today.t - prev.p from today, prev), 0) >= 3
        then 'Welcome back. Coming back after a break is what matters.'
      when exists (select 1 from improved) then 'You have improved on a topic in the last two weeks.'
      when exists (select 1 from days, today where d = today.t) then 'You learned something today.'
      else 'A short session today counts. Even five minutes helps.' end,
    'note', 'Learnora does not count streaks you can lose. Every return is progress.')
  where auth.uid() is not null;
$$;
revoke all on function public.my_learning_rhythm() from public, anon;
grant execute on function public.my_learning_rhythm() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Intervention planner
-- ---------------------------------------------------------------------------
-- Groups the class's learners by the topic to reteach: starting points from
-- checks in the last 30 days, and unresolved misconceptions.
create or replace function public.class_intervention_groups(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then
    raise exception 'Only the educators of this class can plan interventions.' using errcode = '42501';
  end if;
  return (with learners as (
      select cm.user_id, coalesce(nullif(btrim(p.display_name), ''), 'Learner') display_name
        from public.class_memberships cm left join public.profiles p on p.id = cm.user_id
       where cm.class_id = p_class and cm.role = 'learner' and cm.status = 'active'),
    needs as (
      select bp competency_id, l.user_id, l.display_name, 'Starting point from a recent check' reason
        from (select distinct on (s.learner_user_id) s.learner_user_id, s.break_points from public.diagnostic_sessions s
               where s.status = 'completed' and s.completed_at > now() - interval '30 days' and coalesce(array_length(s.break_points, 1), 0) > 0
               order by s.learner_user_id, s.completed_at desc) d
        join learners l on l.user_id = d.learner_user_id, unnest(d.break_points) bp
      union
      select mi.competency_id, l.user_id, l.display_name, 'Mix-up: ' || mi.title
        from public.learner_misconceptions lm join learners l on l.user_id = lm.learner_user_id
        join public.misconceptions mi on mi.id = lm.misconception_id
       where lm.resolved_at is null)
    select jsonb_build_object('groups', coalesce((select jsonb_agg(g order by (g->>'size')::int desc, g->>'topic') from (
        select jsonb_build_object('competency_id', n.competency_id, 'topic', c.title, 'size', count(distinct n.user_id),
                 'learners', jsonb_agg(distinct jsonb_build_object('learner_user_id', n.user_id, 'name', n.display_name)),
                 'reasons', jsonb_agg(distinct n.reason),
                 'hints', coalesce((select jsonb_agg(distinct m.diagnostic_hint) from public.misconceptions m
                                     where m.competency_id = n.competency_id and m.diagnostic_hint is not null), '[]'::jsonb)) g
          from needs n join public.competencies c on c.id = n.competency_id
         group by n.competency_id, c.title) x), '[]'::jsonb),
      'note', 'Groups are for planning a reteach. A learner can be in more than one group. Group membership is not shown to learners.'));
end;
$$;
revoke all on function public.class_intervention_groups(uuid) from public, anon;
grant execute on function public.class_intervention_groups(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Notifications
-- ---------------------------------------------------------------------------
alter table public.user_notifications drop constraint if exists user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check check (notification_type in (
  'guardian_request','guardian_invite_redeemed','guardian_learner_approved','guardian_learner_declined',
  'guardian_connection_revoked','guardian_connection_activated','guardian_connection_rejected',
  'exam_marked','exam_dispute_resolved','content_moderated'));

create table public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('learning','exam_results','family','community')),
  in_app boolean not null default true,
  email boolean not null default false,
  push boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);
alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select on public.notification_preferences to authenticated;
grant all on public.notification_preferences to service_role;
create policy notification_preferences_select_self on public.notification_preferences for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.my_notification_preferences()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'preferences', (select jsonb_agg(jsonb_build_object('category', c, 'in_app', coalesce(p.in_app, true), 'email', coalesce(p.email, false), 'push', coalesce(p.push, false)) order by o)
                      from unnest(array['learning','exam_results','family','community']) with ordinality as x(c, o)
                      left join public.notification_preferences p on p.user_id = auth.uid() and p.category = x.c),
    'delivery', jsonb_build_object('in_app', true, 'email', false, 'push', false),
    'note', 'Email and push delivery are not switched on yet. Your choices are saved and will apply when they are.')
  where auth.uid() is not null;
$$;
revoke all on function public.my_notification_preferences() from public, anon;
grant execute on function public.my_notification_preferences() to authenticated;

create or replace function public.set_notification_preference(p_category text, p_in_app boolean, p_email boolean, p_push boolean)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.notification_preferences(user_id, category, in_app, email, push)
  values (auth.uid(), p_category, coalesce(p_in_app, true), coalesce(p_email, false), coalesce(p_push, false))
  on conflict (user_id, category) do update set in_app = excluded.in_app, email = excluded.email, push = excluded.push, updated_at = now();
  return public.my_notification_preferences();
end;
$$;
revoke all on function public.set_notification_preference(text, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_notification_preference(text, boolean, boolean, boolean) to authenticated;

create or replace function private.notify(p_user uuid, p_category text, p_type text, p_title text, p_body text, p_resource_type text, p_resource uuid, p_meta jsonb default '{}'::jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if coalesce((select in_app from public.notification_preferences where user_id = p_user and category = p_category), true) then
    insert into public.user_notifications(recipient_user_id, notification_type, title, body, resource_type, resource_id, metadata)
    values (p_user, p_type, left(p_title, 140), left(p_body, 500), p_resource_type, p_resource, coalesce(p_meta, '{}'::jsonb));
  end if;
end;
$$;
revoke all on function private.notify(uuid, text, text, text, text, text, uuid, jsonb) from public, anon, authenticated;

-- An attempt that waited for an educator is fully marked.
create or replace function private.on_exam_simulation_marked()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- Not when the learner's own submit marks everything at once: they are looking at the result.
  if new.status = 'marked' and old.status = 'submitted' and auth.uid() is distinct from new.learner_user_id then
    perform private.notify(new.learner_user_id, 'exam_results', 'exam_marked', 'Your exam paper is marked',
      'Every answer on your paper now has an estimated mark. Open Exam practice to see feedback.', 'exam_simulation', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_exam_simulation_marked() from public, anon, authenticated;
create trigger exam_simulations_notify_marked after update of status on public.exam_simulations
  for each row execute function private.on_exam_simulation_marked();

create or replace function private.on_exam_dispute_resolved()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status <> 'open' and old.status = 'open' then
    perform private.notify(new.learner_user_id, 'exam_results', 'exam_dispute_resolved',
      case new.status when 'upheld' then 'Your mark was changed' else 'Your mark was reviewed' end,
      coalesce(new.resolution, 'An educator reviewed your dispute.'), 'exam_dispute', new.id);
  end if;
  return null;
end;
$$;
revoke all on function private.on_exam_dispute_resolved() from public, anon, authenticated;
create trigger exam_disputes_notify_resolved after update of status on public.exam_disputes
  for each row execute function private.on_exam_dispute_resolved();

-- ---------------------------------------------------------------------------
-- 6. Moderation
-- ---------------------------------------------------------------------------
alter table public.learning_space_posts
  add column if not exists moderation_status text not null default 'visible' check (moderation_status in ('visible','hidden')),
  add column if not exists moderated_at timestamptz;

drop policy if exists learning_space_posts_select_members on public.learning_space_posts;
create policy learning_space_posts_select_members on public.learning_space_posts for select to authenticated
using ((moderation_status = 'visible' or author_user_id = (select auth.uid()))
  and (private.is_space_member(space_id) or private.is_space_owner(space_id)));

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('community_post')),
  content_id uuid not null,
  reporter_user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('harassment','unsafe','personal_information','spam','other')),
  details text check (details is null or length(details) <= 1000),
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  resolution text check (resolution is null or length(resolution) <= 1000),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index content_reports_one_open_idx on public.content_reports(content_type, content_id, reporter_user_id) where status = 'open';
create index content_reports_open_idx on public.content_reports(status, created_at) where status = 'open';
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;
grant select on public.content_reports to authenticated;
grant all on public.content_reports to service_role;
create policy content_reports_select_reporter on public.content_reports for select to authenticated using (reporter_user_id = (select auth.uid()));

create or replace function private.can_moderate_post(p_user uuid, p_post uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select private.has_platform_permission(p_user, 'community:moderate')
      or exists (select 1 from public.learning_space_posts p join public.learning_spaces s on s.id = p.space_id
                  where p.id = p_post and s.owner_user_id = p_user);
$$;
revoke all on function private.can_moderate_post(uuid, uuid) from public, anon, authenticated;

create or replace function public.report_content(p_type text, p_id uuid, p_category text, p_details text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_reports int; v_hidden boolean := false;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_type <> 'community_post' then raise exception 'This content cannot be reported here.' using errcode = '22023'; end if;
  if not exists (select 1 from public.learning_space_posts p where p.id = p_id
                   and (exists (select 1 from public.learning_space_memberships m where m.space_id = p.space_id and m.user_id = v_uid and m.status = 'active')
                        or exists (select 1 from public.learning_spaces s where s.id = p.space_id and s.owner_user_id = v_uid))) then
    raise exception 'Post not found.' using errcode = 'P0002';
  end if;
  if (select count(*) from public.content_reports where reporter_user_id = v_uid and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You have sent many reports today. A moderator will look at them.' using errcode = 'P0001';
  end if;
  insert into public.content_reports(content_type, content_id, reporter_user_id, category, details)
  values (p_type, p_id, v_uid, p_category, nullif(btrim(p_details), ''))
  on conflict (content_type, content_id, reporter_user_id) where status = 'open' do nothing;
  -- Three different people reporting a post hides it until a moderator decides.
  select count(distinct reporter_user_id) into v_reports from public.content_reports where content_type = p_type and content_id = p_id and status = 'open';
  if v_reports >= 3 then
    update public.learning_space_posts set moderation_status = 'hidden', moderated_at = now() where id = p_id and moderation_status = 'visible';
    v_hidden := found;
  end if;
  return jsonb_build_object('reported', true, 'hidden_pending_review', v_hidden,
    'message', 'Thank you. A moderator will review this post. If someone is in danger, contact a trusted adult or emergency services now.');
end;
$$;
revoke all on function public.report_content(text, uuid, text, text) from public, anon;
grant execute on function public.report_content(text, uuid, text, text) to authenticated;

create or replace function public.moderation_queue()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(q order by q->>'first_reported'), '[]'::jsonb) from (
    select jsonb_build_object('post_id', p.id, 'content', p.content, 'space', s.title, 'moderation_status', p.moderation_status,
             'author', coalesce(nullif(split_part(btrim(a.display_name), ' ', 1), ''), 'Member'),
             'reports', count(r.id), 'categories', jsonb_agg(distinct r.category),
             'details', jsonb_agg(r.details) filter (where r.details is not null), 'first_reported', min(r.created_at)) q
      from public.content_reports r
      join public.learning_space_posts p on p.id = r.content_id
      join public.learning_spaces s on s.id = p.space_id
      left join public.profiles a on a.id = p.author_user_id
     where r.status = 'open' and r.content_type = 'community_post' and private.can_moderate_post(auth.uid(), p.id)
     group by p.id, p.content, s.title, p.moderation_status, a.display_name) x;
$$;
revoke all on function public.moderation_queue() from public, anon;
grant execute on function public.moderation_queue() to authenticated;

create or replace function public.moderate_post(p_post uuid, p_action text, p_note text default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_author uuid;
begin
  if not private.can_moderate_post(v_uid, p_post) then raise exception 'You cannot moderate this post.' using errcode = '42501'; end if;
  if p_action not in ('hide','restore','dismiss') then raise exception 'Action must be hide, restore or dismiss.' using errcode = '22023'; end if;
  select author_user_id into v_author from public.learning_space_posts where id = p_post;
  if v_author = v_uid and p_action <> 'hide' then raise exception 'Another moderator must review reports on your own post.' using errcode = '42501'; end if;
  if p_action = 'hide' then
    update public.learning_space_posts set moderation_status = 'hidden', moderated_at = now() where id = p_post;
    perform private.notify(v_author, 'community', 'content_moderated', 'Your post was hidden',
      coalesce(nullif(btrim(p_note), ''), 'A moderator hid one of your posts because it did not follow the community guidelines.'), 'community_post', p_post);
  else
    update public.learning_space_posts set moderation_status = 'visible', moderated_at = now() where id = p_post;
  end if;
  update public.content_reports set status = case when p_action = 'hide' then 'actioned' else 'dismissed' end,
         resolution = nullif(btrim(p_note), ''), resolved_by = v_uid, resolved_at = now()
   where content_type = 'community_post' and content_id = p_post and status = 'open';
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'community_post.' || p_action, 'learning_space_post', p_post, jsonb_build_object('note', p_note));
  return p_action;
end;
$$;
revoke all on function public.moderate_post(uuid, text, text) from public, anon;
grant execute on function public.moderate_post(uuid, text, text) to authenticated;
