-- Learnora 2.0 Phase 3: Learnora PASS (examination preparation without guarantees).
--
--   1. Exam papers with a rights gate: link-only papers hold metadata and a
--      link to the official source; questions are hosted only for original or
--      licensed papers (AC-3.5).
--   2. Original item bank with separate answer keys and reviewed rubrics.
--      Items without a verified rubric are never auto-marked (AC-3.2).
--   3. Paper review: a reviewer who is not the author publishes a paper.
--   4. Simulator: timed attempts with a server deadline; AI help is locked on
--      the server while a timed attempt runs (AC-3.3).
--   5. Marking: exact marking for multiple choice and numeric; expressions are
--      checked by the examiner function (CAS); everything else is marked by an
--      educator. Results are always labelled as estimates (AC-3.1).
--   6. Disputes.
--   7. Readiness v1 with components and confidence; "Not enough evidence yet"
--      below the coverage threshold (AC-3.4).
--   8. Exam Sprint Planner (L-18), deterministic.
--   9. Entitlement: timed simulator on Plus, Pro and Learnora Access.
--
-- Additive only. Rollback (manual; run only with owner approval):
--   delete from public.plan_features where feature_code = 'pass.simulator';
--   delete from public.platform_features where code = 'pass.simulator';
--   drop the functions created below;
--   drop table public.exam_disputes, public.exam_item_results, public.exam_simulations,
--     public.exam_item_keys, public.exam_paper_items, public.exam_papers;

-- ---------------------------------------------------------------------------
-- 1. Papers
-- ---------------------------------------------------------------------------
create table public.exam_papers (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 3 and 200),
  subject text not null check (length(btrim(subject)) between 2 and 80),
  grade_band text check (grade_band is null or length(grade_band) <= 40),
  exam_body text check (exam_body is null or length(exam_body) <= 120),
  exam_year integer check (exam_year is null or exam_year between 1990 and 2100),
  exam_session text check (exam_session is null or length(exam_session) <= 60),
  paper_number text check (paper_number is null or length(paper_number) <= 20),
  framework_id uuid references public.competency_frameworks(id) on delete set null,
  rights_status text not null check (rights_status in ('original','licensed','link_only')),
  rights_note text check (rights_note is null or length(rights_note) <= 1000),
  source_url text check (source_url is null or source_url ~ '^https://'),
  duration_minutes integer check (duration_minutes is null or duration_minutes between 5 and 360),
  instructions text check (instructions is null or length(instructions) <= 4000),
  status text not null default 'draft' check (status in ('draft','in_review','published','archived')),
  created_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exam_papers_licence_documented check (rights_status <> 'licensed' or coalesce(btrim(rights_note), '') <> ''),
  constraint exam_papers_link_only_has_source check (rights_status <> 'link_only' or source_url is not null),
  constraint exam_papers_reviewer_not_author check (status <> 'published' or (reviewed_by is not null and (created_by is null or reviewed_by <> created_by))),
  constraint exam_papers_timed_needs_duration check (status <> 'published' or rights_status = 'link_only' or duration_minutes is not null)
);
create index exam_papers_status_idx on public.exam_papers(status, subject);
alter table public.exam_papers enable row level security;
revoke all on public.exam_papers from anon, authenticated;
grant select on public.exam_papers to authenticated;
grant all on public.exam_papers to service_role;
create policy exam_papers_select_published on public.exam_papers for select to authenticated using (status = 'published');

-- ---------------------------------------------------------------------------
-- 2. Items, keys and rubrics (no direct learner access; served by functions)
-- ---------------------------------------------------------------------------
create table public.exam_paper_items (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.exam_papers(id) on delete cascade,
  position integer not null check (position between 1 and 500),
  section text check (section is null or length(section) <= 80),
  item_type text not null check (item_type in ('multiple_choice','numeric','expression','short_answer','long_answer')),
  prompt text not null check (length(btrim(prompt)) between 1 and 6000),
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  marks numeric(6,2) not null check (marks > 0 and marks <= 100),
  competency_id uuid references public.competencies(id) on delete set null,
  rubric jsonb check (rubric is null or jsonb_typeof(rubric) = 'array'),
  rubric_status text not null default 'none' check (rubric_status in ('none','draft','verified')),
  rubric_verified_by uuid references public.profiles(id) on delete set null,
  rubric_verified_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (paper_id, position),
  constraint exam_items_mc_has_options check (item_type <> 'multiple_choice' or jsonb_array_length(options) between 2 and 8),
  constraint exam_items_rubric_verified check (rubric_status <> 'verified' or (rubric is not null and rubric_verified_by is not null
                                               and (created_by is null or rubric_verified_by <> created_by)))
);
create index exam_paper_items_paper_idx on public.exam_paper_items(paper_id, position);
create index exam_paper_items_competency_idx on public.exam_paper_items(competency_id);

create table public.exam_item_keys (
  item_id uuid primary key references public.exam_paper_items(id) on delete cascade,
  answer jsonb not null,
  tolerance numeric check (tolerance is null or tolerance >= 0),
  marking_notes text check (marking_notes is null or length(marking_notes) <= 4000)
);

alter table public.exam_paper_items enable row level security;
alter table public.exam_item_keys enable row level security;
revoke all on public.exam_paper_items, public.exam_item_keys from anon, authenticated;
grant all on public.exam_paper_items, public.exam_item_keys to service_role;
-- No policies for authenticated users: items and keys are reached only through
-- the functions below, so keys never reach a learner's device.

-- Questions may only be hosted for original or licensed papers.
create or replace function private.exam_items_rights_gate()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_rights text;
begin
  select rights_status into v_rights from public.exam_papers where id = new.paper_id;
  if v_rights is distinct from 'original' and v_rights is distinct from 'licensed' then
    raise exception 'Questions can only be stored for original or licensed papers. Link to the official source instead.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.exam_items_rights_gate() from public, anon, authenticated;
create trigger exam_paper_items_rights_gate before insert or update on public.exam_paper_items
  for each row execute function private.exam_items_rights_gate();

-- A paper cannot become link-only while it still holds questions.
create or replace function private.exam_paper_rights_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.rights_status = 'link_only' and exists (select 1 from public.exam_paper_items where paper_id = new.id) then
    raise exception 'Remove the stored questions before marking this paper as link-only.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.exam_paper_rights_change() from public, anon, authenticated;
create trigger exam_papers_rights_change before update of rights_status on public.exam_papers
  for each row execute function private.exam_paper_rights_change();

create or replace function private.can_author_exams(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_platform_permission(p_user, 'exam:author') or private.has_platform_permission(p_user, 'curriculum:import'); $$;
create or replace function private.can_review_exams(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.has_platform_permission(p_user, 'exam:review') or private.has_platform_permission(p_user, 'curriculum:review'); $$;
revoke all on function private.can_author_exams(uuid), private.can_review_exams(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Authoring and review
-- ---------------------------------------------------------------------------
create or replace function public.upsert_exam_paper(p_paper jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid := nullif(p_paper->>'id', '')::uuid; v_status text;
begin
  if not private.can_author_exams(v_uid) then raise exception 'You do not have permission to author exam papers.' using errcode = '42501'; end if;
  if v_id is null then
    insert into public.exam_papers(title, subject, grade_band, exam_body, exam_year, exam_session, paper_number, framework_id,
                                   rights_status, rights_note, source_url, duration_minutes, instructions, created_by)
    values (btrim(p_paper->>'title'), btrim(p_paper->>'subject'), p_paper->>'grade_band', p_paper->>'exam_body',
            nullif(p_paper->>'exam_year', '')::int, p_paper->>'exam_session', p_paper->>'paper_number',
            nullif(p_paper->>'framework_id', '')::uuid, p_paper->>'rights_status', p_paper->>'rights_note',
            nullif(btrim(p_paper->>'source_url'), ''), nullif(p_paper->>'duration_minutes', '')::int, p_paper->>'instructions', v_uid)
    returning id into v_id;
  else
    select status into v_status from public.exam_papers where id = v_id for update;
    if v_status is null then raise exception 'Paper not found.' using errcode = 'P0002'; end if;
    update public.exam_papers
       set title = btrim(p_paper->>'title'), subject = btrim(p_paper->>'subject'), grade_band = p_paper->>'grade_band',
           exam_body = p_paper->>'exam_body', exam_year = nullif(p_paper->>'exam_year', '')::int, exam_session = p_paper->>'exam_session',
           paper_number = p_paper->>'paper_number', framework_id = nullif(p_paper->>'framework_id', '')::uuid,
           rights_status = p_paper->>'rights_status', rights_note = p_paper->>'rights_note',
           source_url = nullif(btrim(p_paper->>'source_url'), ''), duration_minutes = nullif(p_paper->>'duration_minutes', '')::int,
           instructions = p_paper->>'instructions',
           status = 'draft', reviewed_by = null, reviewed_at = null, updated_at = now()
     where id = v_id;
  end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'exam_paper.edited', 'exam_paper', v_id, jsonb_build_object('rights_status', p_paper->>'rights_status'));
  return v_id;
end;
$$;

-- Any change to an item sends the paper back to draft, so published papers
-- are always the reviewed version.
create or replace function public.upsert_exam_item(p_item jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid := nullif(p_item->>'id', '')::uuid; v_paper uuid := (p_item->>'paper_id')::uuid; v_type text := p_item->>'item_type';
begin
  if not private.can_author_exams(v_uid) then raise exception 'You do not have permission to author exam questions.' using errcode = '42501'; end if;
  if v_id is not null and not exists (select 1 from public.exam_paper_items where id = v_id and paper_id = v_paper) then
    raise exception 'Question not found on this paper.' using errcode = 'P0002';
  end if;
  if v_type in ('multiple_choice','numeric','expression') and (p_item -> 'answer') is null then
    raise exception 'Auto-marked questions need an answer key.' using errcode = '22023';
  end if;
  if v_id is null then
    insert into public.exam_paper_items(paper_id, position, section, item_type, prompt, options, marks, competency_id, rubric, rubric_status, created_by)
    values (v_paper, (p_item->>'position')::int, p_item->>'section', v_type, p_item->>'prompt', coalesce(p_item->'options', '[]'::jsonb),
            (p_item->>'marks')::numeric, nullif(p_item->>'competency_id', '')::uuid, p_item->'rubric',
            case when p_item->'rubric' is null or p_item->'rubric' = 'null'::jsonb then 'none' else 'draft' end, v_uid)
    returning id into v_id;
  else
    update public.exam_paper_items
       set position = (p_item->>'position')::int, section = p_item->>'section', item_type = v_type, prompt = p_item->>'prompt',
           options = coalesce(p_item->'options', '[]'::jsonb), marks = (p_item->>'marks')::numeric,
           competency_id = nullif(p_item->>'competency_id', '')::uuid, rubric = p_item->'rubric',
           rubric_status = case when p_item->'rubric' is null or p_item->'rubric' = 'null'::jsonb then 'none' else 'draft' end,
           rubric_verified_by = null, rubric_verified_at = null, created_by = v_uid, updated_at = now()
     where id = v_id;
  end if;
  if (p_item -> 'answer') is not null and p_item->'answer' <> 'null'::jsonb then
    insert into public.exam_item_keys(item_id, answer, tolerance, marking_notes)
    values (v_id, p_item->'answer', nullif(p_item->>'tolerance', '')::numeric, p_item->>'marking_notes')
    on conflict (item_id) do update set answer = excluded.answer, tolerance = excluded.tolerance, marking_notes = excluded.marking_notes;
  else
    delete from public.exam_item_keys where item_id = v_id;
  end if;
  update public.exam_papers set status = 'draft', reviewed_by = null, reviewed_at = null, updated_at = now()
   where id = v_paper and status <> 'draft';
  return v_id;
end;
$$;

create or replace function public.verify_exam_rubric(p_item uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); i public.exam_paper_items%rowtype;
begin
  if not private.can_review_exams(v_uid) then raise exception 'You do not have permission to verify rubrics.' using errcode = '42501'; end if;
  select * into i from public.exam_paper_items where id = p_item for update;
  if not found then raise exception 'Question not found.' using errcode = 'P0002'; end if;
  if i.rubric is null or jsonb_array_length(i.rubric) = 0 then raise exception 'This question has no rubric to verify.' using errcode = '22023'; end if;
  if i.created_by = v_uid then raise exception 'A different reviewer must verify a rubric you wrote.' using errcode = '42501'; end if;
  update public.exam_paper_items set rubric_status = 'verified', rubric_verified_by = v_uid, rubric_verified_at = now() where id = p_item;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'exam_rubric.verified', 'exam_paper_item', p_item, '{}'::jsonb);
  return 'verified';
end;
$$;

create or replace function public.submit_exam_paper_for_review(p_paper uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare p public.exam_papers%rowtype;
begin
  if not private.can_author_exams(auth.uid()) then raise exception 'You do not have permission to author exam papers.' using errcode = '42501'; end if;
  select * into p from public.exam_papers where id = p_paper for update;
  if not found then raise exception 'Paper not found.' using errcode = 'P0002'; end if;
  if p.rights_status <> 'link_only' and not exists (select 1 from public.exam_paper_items where paper_id = p_paper) then
    raise exception 'Add at least one question first.' using errcode = '22023';
  end if;
  update public.exam_papers set status = 'in_review', updated_at = now() where id = p_paper;
  return 'in_review';
end;
$$;

create or replace function public.review_exam_paper(p_paper uuid, p_decision text, p_notes text default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); p public.exam_papers%rowtype; v_new text;
begin
  if not private.can_review_exams(v_uid) then raise exception 'You do not have permission to review exam papers.' using errcode = '42501'; end if;
  select * into p from public.exam_papers where id = p_paper for update;
  if not found then raise exception 'Paper not found.' using errcode = 'P0002'; end if;
  v_new := case p_decision when 'approve' then 'published' when 'return' then 'draft' when 'archive' then 'archived' end;
  if v_new is null then raise exception 'Decision must be approve, return or archive.' using errcode = '22023'; end if;
  if v_new = 'published' and p.status <> 'in_review' then raise exception 'Only papers in review can be approved.' using errcode = '22023'; end if;
  if v_new = 'published' and p.created_by = v_uid then raise exception 'A different reviewer must approve a paper you wrote.' using errcode = '42501'; end if;
  if v_new = 'published' and exists (select 1 from public.exam_paper_items i left join public.exam_item_keys k on k.item_id = i.id
                                      where i.paper_id = p_paper and i.item_type in ('multiple_choice','numeric','expression') and k.item_id is null) then
    raise exception 'Every auto-marked question needs an answer key.' using errcode = '22023';
  end if;
  if v_new = 'draft' and coalesce(btrim(p_notes), '') = '' then raise exception 'Say what needs to change.' using errcode = '22023'; end if;
  update public.exam_papers set status = v_new, reviewed_by = case when v_new = 'published' then v_uid else reviewed_by end,
         reviewed_at = case when v_new = 'published' then now() else reviewed_at end, review_notes = nullif(btrim(p_notes), ''), updated_at = now()
   where id = p_paper;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'exam_paper.' || p_decision, 'exam_paper', p_paper, jsonb_build_object('notes', p_notes));
  return v_new;
end;
$$;

create or replace function public.list_exam_papers_for_authoring()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.can_author_exams(auth.uid()) or private.can_review_exams(auth.uid())) then
    raise exception 'You do not have permission to manage exam papers.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(p) || jsonb_build_object(
      'author', a.display_name,
      'items', coalesce((select jsonb_agg(to_jsonb(i) || jsonb_build_object('answer', k.answer, 'tolerance', k.tolerance, 'marking_notes', k.marking_notes) order by i.position)
                           from public.exam_paper_items i left join public.exam_item_keys k on k.item_id = i.id where i.paper_id = p.id), '[]'::jsonb))
      order by p.updated_at desc)
    from public.exam_papers p left join public.profiles a on a.id = p.created_by), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Simulator
-- ---------------------------------------------------------------------------
create table public.exam_simulations (
  id uuid primary key default gen_random_uuid(),
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  paper_id uuid not null references public.exam_papers(id) on delete restrict,
  mode text not null check (mode in ('timed','practice')),
  status text not null default 'in_progress' check (status in ('in_progress','submitted','marked','abandoned')),
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  submitted_late boolean not null default false,
  answers jsonb not null default '{}'::jsonb,
  entitlement_usage_id bigint,
  estimated_marks numeric(8,2),
  marked_out_of numeric(8,2),
  total_marks numeric(8,2),
  constraint exam_simulations_timed_deadline check (mode <> 'timed' or deadline_at is not null)
);
create index exam_simulations_learner_idx on public.exam_simulations(learner_user_id, started_at desc);
create unique index exam_simulations_one_timed_idx on public.exam_simulations(learner_user_id) where mode = 'timed' and status = 'in_progress';

create table public.exam_item_results (
  id uuid primary key default gen_random_uuid(),
  simulation_id uuid not null references public.exam_simulations(id) on delete cascade,
  item_id uuid not null references public.exam_paper_items(id) on delete restrict,
  max_marks numeric(6,2) not null,
  awarded_marks numeric(6,2) check (awarded_marks is null or (awarded_marks >= 0 and awarded_marks <= max_marks)),
  method text not null check (method in ('auto_exact','auto_cas','educator','pending_cas','pending_educator','unanswered')),
  feedback text check (feedback is null or length(feedback) <= 4000),
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz,
  unique (simulation_id, item_id)
);
create index exam_item_results_pending_idx on public.exam_item_results(method) where method in ('pending_cas','pending_educator');

alter table public.exam_simulations enable row level security;
alter table public.exam_item_results enable row level security;
revoke all on public.exam_simulations, public.exam_item_results from anon, authenticated;
grant select on public.exam_simulations, public.exam_item_results to authenticated;
grant all on public.exam_simulations, public.exam_item_results to service_role;
create policy exam_simulations_select_self on public.exam_simulations for select to authenticated
using (learner_user_id = (select auth.uid()));
create policy exam_simulations_select_guardian on public.exam_simulations for select to authenticated
using (private.guardian_has_scope(learner_user_id, 'learning_progress'));
create policy exam_item_results_select_self on public.exam_item_results for select to authenticated
using (exists (select 1 from public.exam_simulations s where s.id = simulation_id and s.learner_user_id = (select auth.uid())));

-- Disputes (functions in section 6)
create table public.exam_disputes (
  id uuid primary key default gen_random_uuid(),
  result_id uuid not null references public.exam_item_results(id) on delete cascade,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null check (length(btrim(reason)) between 10 and 2000),
  status text not null default 'open' check (status in ('open','upheld','rejected')),
  resolution text check (resolution is null or length(resolution) <= 2000),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index exam_disputes_one_open_idx on public.exam_disputes(result_id) where status = 'open';
alter table public.exam_disputes enable row level security;
revoke all on public.exam_disputes from anon, authenticated;
grant select on public.exam_disputes to authenticated;
grant all on public.exam_disputes to service_role;
create policy exam_disputes_select_self on public.exam_disputes for select to authenticated using (learner_user_id = (select auth.uid()));

-- Timed attempts lock AI help until the deadline plus two minutes' grace.
create or replace function private.exam_ai_locked(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.exam_simulations
                  where learner_user_id = p_user and mode = 'timed' and status = 'in_progress'
                    and deadline_at + interval '2 minutes' > now());
$$;
revoke all on function private.exam_ai_locked(uuid) from public, anon, authenticated;

-- For the AI edge function (service role).
create or replace function public.exam_ai_lockout(p_user_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select private.exam_ai_locked(p_user_id); $$;
revoke all on function public.exam_ai_lockout(uuid) from public, anon, authenticated;
grant execute on function public.exam_ai_lockout(uuid) to service_role;

-- For the learner's own screens.
create or replace function public.my_exam_lockout()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('locked', private.exam_ai_locked(auth.uid()),
    'until', (select max(deadline_at) from public.exam_simulations where learner_user_id = auth.uid() and mode = 'timed' and status = 'in_progress'))
  where auth.uid() is not null;
$$;

-- What the learner sees while sitting a paper: prompts and options, never keys.
create or replace function private.exam_simulation_view(p_sim uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'simulation_id', s.id, 'paper_id', p.id, 'title', p.title, 'subject', p.subject, 'mode', s.mode, 'status', s.status,
    'started_at', s.started_at, 'deadline_at', s.deadline_at, 'submitted_at', s.submitted_at, 'submitted_late', s.submitted_late,
    'server_now', now(), 'instructions', p.instructions, 'answers', s.answers,
    'total_marks', (select sum(marks) from public.exam_paper_items where paper_id = p.id),
    'estimated_marks', s.estimated_marks, 'marked_out_of', s.marked_out_of,
    'label', 'Estimated by Learnora. Not an official mark.',
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', i.id, 'position', i.position, 'section', i.section, 'type', i.item_type, 'prompt', i.prompt, 'options', i.options,
        'marks', i.marks, 'topic', c.title,
        'result', case when s.status in ('submitted','marked') then (select jsonb_build_object('result_id', r.id, 'awarded', r.awarded_marks, 'method', r.method,
                     'feedback', r.feedback, 'dispute', (select d.status from public.exam_disputes d where d.result_id = r.id order by d.created_at desc limit 1))
                   from public.exam_item_results r where r.simulation_id = s.id and r.item_id = i.id) end)
        order by i.position)
      from public.exam_paper_items i left join public.competencies c on c.id = i.competency_id where i.paper_id = p.id), '[]'::jsonb))
  from public.exam_simulations s join public.exam_papers p on p.id = s.paper_id where s.id = p_sim;
$$;
revoke all on function private.exam_simulation_view(uuid) from public, anon, authenticated;

create or replace function public.exam_start(p_paper uuid, p_mode text default 'timed')
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); p public.exam_papers%rowtype; v_id uuid; v_ent jsonb;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_mode not in ('timed','practice') then raise exception 'Mode must be timed or practice.' using errcode = '22023'; end if;
  select * into p from public.exam_papers where id = p_paper and status = 'published';
  if not found then raise exception 'Paper not found.' using errcode = 'P0002'; end if;
  if p.rights_status = 'link_only' then raise exception 'This paper is available from its official source only.' using errcode = '22023'; end if;
  -- Resume an unfinished attempt on the same paper and mode.
  select id into v_id from public.exam_simulations
   where learner_user_id = v_uid and paper_id = p_paper and mode = p_mode and status = 'in_progress'
     and (mode = 'practice' or deadline_at + interval '2 minutes' > now())
   order by started_at desc limit 1;
  if v_id is not null then return private.exam_simulation_view(v_id) || jsonb_build_object('resumed', true); end if;
  if p_mode = 'timed' then
    if exists (select 1 from public.exam_simulations where learner_user_id = v_uid and mode = 'timed' and status = 'in_progress'
                 and deadline_at + interval '2 minutes' > now()) then
      raise exception 'Finish your other timed paper first.' using errcode = 'P0001';
    end if;
    -- Expired attempts that were never submitted are closed with what was saved.
    perform private.exam_finalise(s.id, false) from public.exam_simulations s
      where s.learner_user_id = v_uid and s.mode = 'timed' and s.status = 'in_progress';
    v_ent := public.consume_entitlement(v_uid, 'pass.simulator', 1, jsonb_build_object('paper_id', p_paper));
    if not coalesce((v_ent->>'allowed')::boolean, false) then
      raise exception '%', case when v_ent->>'reason' = 'not_in_plan' then 'Timed exam simulations are part of Learner Plus, Pro and Learnora Access. Practice mode is free.'
                                else 'You have used your timed simulations for this period. Practice mode is still available.' end
        using errcode = 'P0001';
    end if;
  end if;
  insert into public.exam_simulations(learner_user_id, paper_id, mode, deadline_at, entitlement_usage_id, total_marks)
  values (v_uid, p_paper, p_mode, case when p_mode = 'timed' then now() + make_interval(mins => p.duration_minutes) end,
          nullif(v_ent->>'usage_id', '')::bigint, (select sum(marks) from public.exam_paper_items where paper_id = p_paper))
  returning id into v_id;
  return private.exam_simulation_view(v_id) || jsonb_build_object('resumed', false);
end;
$$;

create or replace function public.exam_view(p_sim uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.exam_simulations where id = p_sim and learner_user_id = auth.uid()) then
    raise exception 'Attempt not found.' using errcode = '42501';
  end if;
  return private.exam_simulation_view(p_sim);
end;
$$;

-- Clean an answers object: only this paper's item ids, string or number values, bounded size.
create or replace function private.exam_clean_answers(p_paper uuid, p_answers jsonb)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
    from jsonb_each(case when jsonb_typeof(p_answers) = 'object' then p_answers else '{}'::jsonb end) e
   where exists (select 1 from public.exam_paper_items i where i.paper_id = p_paper and i.id::text = e.key)
     and jsonb_typeof(e.value) in ('string','number') and length(e.value::text) <= 20000;
$$;
revoke all on function private.exam_clean_answers(uuid, jsonb) from public, anon, authenticated;

create or replace function public.exam_save(p_sim uuid, p_answers jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare s public.exam_simulations%rowtype;
begin
  select * into s from public.exam_simulations where id = p_sim and learner_user_id = auth.uid() for update;
  if not found then raise exception 'Attempt not found.' using errcode = '42501'; end if;
  if s.status <> 'in_progress' then raise exception 'This attempt has been submitted.' using errcode = 'P0001'; end if;
  if s.mode = 'timed' and now() > s.deadline_at + interval '2 minutes' then
    raise exception 'Time is up. Submit to see your estimated result.' using errcode = 'P0001';
  end if;
  update public.exam_simulations set answers = answers || private.exam_clean_answers(s.paper_id, p_answers) where id = p_sim;
  return jsonb_build_object('saved', true, 'server_now', now());
end;
$$;

-- Mark a submitted attempt. Multiple choice and numeric are marked exactly;
-- expressions wait for the examiner function; every other type, and any item
-- without a key, waits for an educator.
create or replace function private.exam_mark_item_auto(p_type text, p_answer jsonb, p_key jsonb, p_tolerance numeric)
returns boolean language plpgsql immutable set search_path = ''
as $$
declare a numeric; k numeric;
begin
  if p_type = 'multiple_choice' then return p_answer = p_key; end if;
  if p_type = 'numeric' then
    begin
      a := replace(btrim(p_answer #>> '{}'), ',', '.')::numeric;
      k := (p_key #>> '{}')::numeric;
    exception when others then return false; end;
    return abs(a - k) <= coalesce(p_tolerance, 0);
  end if;
  return null;
end;
$$;
revoke all on function private.exam_mark_item_auto(text, jsonb, jsonb, numeric) from public, anon, authenticated;

create or replace function private.exam_recompute(p_sim uuid)
returns void language sql volatile security definer set search_path = ''
as $$
  update public.exam_simulations s
     set estimated_marks = x.awarded, marked_out_of = x.out_of,
         status = case when x.pending = 0 then 'marked' else 'submitted' end
    from (select coalesce(sum(awarded_marks) filter (where awarded_marks is not null), 0) awarded,
                 coalesce(sum(max_marks) filter (where awarded_marks is not null), 0) out_of,
                 count(*) filter (where method in ('pending_cas','pending_educator')) pending
            from public.exam_item_results where simulation_id = p_sim) x
   where s.id = p_sim and s.status in ('submitted','marked');
$$;
revoke all on function private.exam_recompute(uuid) from public, anon, authenticated;

create or replace function private.exam_finalise(p_sim uuid, p_late boolean)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare s public.exam_simulations%rowtype;
begin
  select * into s from public.exam_simulations where id = p_sim for update;
  if s.status <> 'in_progress' then return; end if;
  update public.exam_simulations set status = 'submitted', submitted_at = now(), submitted_late = p_late where id = p_sim;
  insert into public.exam_item_results(simulation_id, item_id, max_marks, awarded_marks, method, marked_at)
  select p_sim, i.id, i.marks,
         case when not (s.answers ? (i.id::text)) or btrim(s.answers ->> (i.id::text)) = '' then 0
              when i.item_type in ('multiple_choice','numeric') and k.item_id is not null
                then case when private.exam_mark_item_auto(i.item_type, s.answers -> (i.id::text), k.answer, k.tolerance) then i.marks else 0 end end,
         case when not (s.answers ? (i.id::text)) or btrim(s.answers ->> (i.id::text)) = '' then 'unanswered'
              when i.item_type in ('multiple_choice','numeric') and k.item_id is not null then 'auto_exact'
              when i.item_type = 'expression' and k.item_id is not null then 'pending_cas'
              else 'pending_educator' end,
         case when not (s.answers ? (i.id::text)) or btrim(s.answers ->> (i.id::text)) = ''
                   or (i.item_type in ('multiple_choice','numeric') and k.item_id is not null) then now() end
    from public.exam_paper_items i left join public.exam_item_keys k on k.item_id = i.id
   where i.paper_id = s.paper_id
  on conflict (simulation_id, item_id) do nothing;
  perform private.exam_recompute(p_sim);
end;
$$;
revoke all on function private.exam_finalise(uuid, boolean) from public, anon, authenticated;

create or replace function public.exam_submit(p_sim uuid, p_answers jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare s public.exam_simulations%rowtype; v_late boolean := false;
begin
  select * into s from public.exam_simulations where id = p_sim and learner_user_id = auth.uid() for update;
  if not found then raise exception 'Attempt not found.' using errcode = '42501'; end if;
  if s.status = 'in_progress' then
    if s.mode = 'timed' and now() > s.deadline_at + interval '2 minutes' then
      v_late := true; -- answers sent after the deadline are not accepted; the saved answers are marked
    else
      update public.exam_simulations set answers = answers || private.exam_clean_answers(s.paper_id, p_answers) where id = p_sim;
    end if;
    perform private.exam_finalise(p_sim, v_late);
  end if;
  return private.exam_simulation_view(p_sim);
end;
$$;

create or replace function public.exam_abandon(p_sim uuid)
returns text language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.exam_simulations set status = 'abandoned', submitted_at = now()
   where id = p_sim and learner_user_id = auth.uid() and status = 'in_progress' and mode = 'practice';
  if not found then raise exception 'Only an unfinished practice attempt can be abandoned. Submit a timed paper instead.' using errcode = 'P0001'; end if;
  return 'abandoned';
end;
$$;

create or replace function public.my_exam_papers()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'title', p.title, 'subject', p.subject, 'grade_band', p.grade_band, 'exam_body', p.exam_body, 'exam_year', p.exam_year,
      'exam_session', p.exam_session, 'paper_number', p.paper_number, 'rights_status', p.rights_status, 'source_url', p.source_url,
      'duration_minutes', p.duration_minutes,
      'items', (select count(*) from public.exam_paper_items i where i.paper_id = p.id),
      'total_marks', (select sum(marks) from public.exam_paper_items i where i.paper_id = p.id),
      'attempts', (select coalesce(jsonb_agg(jsonb_build_object('simulation_id', s.id, 'mode', s.mode, 'status', s.status, 'started_at', s.started_at,
                     'estimated_marks', s.estimated_marks, 'marked_out_of', s.marked_out_of, 'deadline_at', s.deadline_at) order by s.started_at desc), '[]'::jsonb)
                   from (select * from public.exam_simulations s where s.paper_id = p.id and s.learner_user_id = auth.uid() order by started_at desc limit 5) s))
      order by p.subject, p.exam_year desc nulls last, p.title), '[]'::jsonb)
    from public.exam_papers p where p.status = 'published' and auth.uid() is not null;
$$;

-- ---------------------------------------------------------------------------
-- 5. Examiner function support (service role) and educator marking
-- ---------------------------------------------------------------------------
create or replace function public.examiner_pending_cas(p_user_id uuid, p_sim uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('result_id', r.id, 'answer', s.answers ->> (r.item_id::text), 'key', k.answer #>> '{}')), '[]'::jsonb)
    from public.exam_item_results r
    join public.exam_simulations s on s.id = r.simulation_id
    join public.exam_item_keys k on k.item_id = r.item_id
   where r.simulation_id = p_sim and s.learner_user_id = p_user_id and r.method = 'pending_cas';
$$;
revoke all on function public.examiner_pending_cas(uuid, uuid) from public, anon, authenticated;
grant execute on function public.examiner_pending_cas(uuid, uuid) to service_role;

-- p_results: [{result_id, verdict: equivalent|not_equivalent|undetermined, reason}]
create or replace function public.examiner_record_cas(p_user_id uuid, p_sim uuid, p_results jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare e jsonb; v_n int := 0;
begin
  if not exists (select 1 from public.exam_simulations where id = p_sim and learner_user_id = p_user_id) then
    raise exception 'Attempt not found.' using errcode = '42501';
  end if;
  for e in select x from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) x loop
    update public.exam_item_results r
       set method = case e->>'verdict' when 'undetermined' then 'pending_educator' else 'auto_cas' end,
           awarded_marks = case e->>'verdict' when 'equivalent' then r.max_marks when 'not_equivalent' then 0 end,
           feedback = case e->>'verdict' when 'undetermined' then 'The answer checker could not decide, so an educator will mark this.' end,
           marked_at = case when e->>'verdict' in ('equivalent','not_equivalent') then now() end
     where r.id = (e->>'result_id')::uuid and r.simulation_id = p_sim and r.method = 'pending_cas'
       and e->>'verdict' in ('equivalent','not_equivalent','undetermined');
    if found then v_n := v_n + 1; end if;
  end loop;
  perform private.exam_recompute(p_sim);
  return jsonb_build_object('recorded', v_n);
end;
$$;
revoke all on function public.examiner_record_cas(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.examiner_record_cas(uuid, uuid, jsonb) to service_role;

-- Markers: platform permission exam:mark, or an educator of a class the learner belongs to.
create or replace function private.can_mark_for(p_marker uuid, p_learner uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_marker is not null and p_marker <> p_learner and (private.has_platform_permission(p_marker, 'exam:mark')
    or exists (select 1 from public.class_memberships l join public.class_memberships t on t.class_id = l.class_id
                where l.user_id = p_learner and l.role = 'learner' and l.status = 'active'
                  and t.user_id = p_marker and t.status = 'active' and t.role in ('educator','assistant')));
$$;
revoke all on function private.can_mark_for(uuid, uuid) from public, anon, authenticated;

create or replace function public.exam_marking_queue(p_limit integer default 50)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(q order by q->>'submitted_at'), '[]'::jsonb) from (
    select jsonb_build_object('result_id', r.id, 'simulation_id', s.id, 'paper', p.title, 'position', i.position, 'type', i.item_type,
             'prompt', i.prompt, 'max_marks', r.max_marks, 'answer', s.answers ->> (i.id::text), 'rubric', i.rubric, 'rubric_status', i.rubric_status,
             'key', k.answer, 'marking_notes', k.marking_notes, 'submitted_at', s.submitted_at,
             'learner', coalesce(nullif(split_part(btrim(pr.display_name), ' ', 1), ''), 'Learner'),
             'dispute', (select jsonb_build_object('id', d.id, 'reason', d.reason) from public.exam_disputes d where d.result_id = r.id and d.status = 'open' limit 1)) q
      from public.exam_item_results r
      join public.exam_simulations s on s.id = r.simulation_id
      join public.exam_papers p on p.id = s.paper_id
      join public.exam_paper_items i on i.id = r.item_id
      left join public.exam_item_keys k on k.item_id = i.id
      left join public.profiles pr on pr.id = s.learner_user_id
     where (r.method = 'pending_educator' or exists (select 1 from public.exam_disputes d where d.result_id = r.id and d.status = 'open'))
       and private.can_mark_for(auth.uid(), s.learner_user_id)
     order by s.submitted_at limit least(greatest(coalesce(p_limit, 50), 1), 200)) x;
$$;

create or replace function public.exam_mark_item(p_result uuid, p_awarded numeric, p_feedback text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); r public.exam_item_results%rowtype; v_learner uuid;
begin
  select r2.* into r from public.exam_item_results r2 where r2.id = p_result for update;
  if not found then raise exception 'Result not found.' using errcode = 'P0002'; end if;
  select learner_user_id into v_learner from public.exam_simulations where id = r.simulation_id;
  if not private.can_mark_for(v_uid, v_learner) then raise exception 'You cannot mark this learner''s work.' using errcode = '42501'; end if;
  if p_awarded is null or p_awarded < 0 or p_awarded > r.max_marks then
    raise exception 'Marks must be between 0 and %.', r.max_marks using errcode = '22023';
  end if;
  update public.exam_item_results set awarded_marks = p_awarded, method = 'educator', feedback = nullif(btrim(p_feedback), ''),
         marked_by = v_uid, marked_at = now() where id = p_result;
  perform private.exam_recompute(r.simulation_id);
  return jsonb_build_object('result_id', p_result, 'awarded', p_awarded);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Disputes
-- ---------------------------------------------------------------------------

create or replace function public.exam_dispute(p_result uuid, p_reason text)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid; r public.exam_item_results%rowtype;
begin
  select r2.* into r from public.exam_item_results r2 join public.exam_simulations s on s.id = r2.simulation_id
   where r2.id = p_result and s.learner_user_id = v_uid;
  if not found then raise exception 'Result not found.' using errcode = '42501'; end if;
  if r.awarded_marks is null then raise exception 'This answer has not been marked yet.' using errcode = 'P0001'; end if;
  if (select count(*) from public.exam_disputes where learner_user_id = v_uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have opened many disputes today. Please try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.exam_disputes(result_id, learner_user_id, reason) values (p_result, v_uid, btrim(p_reason)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'There is already an open dispute for this answer.' using errcode = 'P0001';
end;
$$;

create or replace function public.exam_resolve_dispute(p_dispute uuid, p_decision text, p_awarded numeric default null, p_note text default null)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); d public.exam_disputes%rowtype; r public.exam_item_results%rowtype;
begin
  select * into d from public.exam_disputes where id = p_dispute for update;
  if not found or d.status <> 'open' then raise exception 'Open dispute not found.' using errcode = 'P0002'; end if;
  if not private.can_mark_for(v_uid, d.learner_user_id) then raise exception 'You cannot resolve this dispute.' using errcode = '42501'; end if;
  if p_decision not in ('upheld','rejected') then raise exception 'Decision must be upheld or rejected.' using errcode = '22023'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'Explain the decision to the learner.' using errcode = '22023'; end if;
  select * into r from public.exam_item_results where id = d.result_id for update;
  if p_decision = 'upheld' then
    if p_awarded is null or p_awarded < 0 or p_awarded > r.max_marks then raise exception 'Give the corrected marks.' using errcode = '22023'; end if;
    update public.exam_item_results set awarded_marks = p_awarded, method = 'educator', feedback = btrim(p_note), marked_by = v_uid, marked_at = now()
     where id = r.id;
    perform private.exam_recompute(r.simulation_id);
  end if;
  update public.exam_disputes set status = p_decision, resolution = btrim(p_note), resolved_by = v_uid, resolved_at = now() where id = p_dispute;
  return p_decision;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Readiness v1
-- ---------------------------------------------------------------------------
-- Components: coverage (topics on the paper with enough evidence), topic
-- mastery, and the latest fully marked attempt on this paper. Below 60%
-- coverage the answer is "Not enough evidence yet". Never a predicted mark.
create or replace function public.exam_readiness(p_paper uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_topics int; v_covered int; v_coverage numeric; v_mastery numeric; v_sim numeric; v_sim_at timestamptz;
  v_evidence int; v_score numeric; v_level text; v_conf text; v_topic_rows jsonb;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (select 1 from public.exam_papers where id = p_paper and status = 'published') then
    raise exception 'Paper not found.' using errcode = 'P0002';
  end if;
  with t as (
    select i.competency_id, sum(i.marks) marks from public.exam_paper_items i where i.paper_id = p_paper and i.competency_id is not null group by i.competency_id),
  m as (
    select t.competency_id, t.marks, c.title, lm.mastery_state, lm.certainty, coalesce(lm.evidence_count, 0) evidence_count,
           case lm.mastery_state when 'introduced' then 0.25 when 'developing' then 0.5 when 'demonstrated' then 0.8 when 'mastered' then 1.0 end state_score
      from t join public.competencies c on c.id = t.competency_id
      left join public.learner_competency_mastery lm on lm.competency_id = t.competency_id and lm.learner_user_id = v_uid)
  select count(*), count(*) filter (where mastery_state is not null and coalesce(certainty, 'enough_evidence') <> 'not_enough_evidence'),
         sum(state_score * marks) filter (where state_score is not null) / nullif(sum(marks) filter (where state_score is not null), 0),
         coalesce(sum(evidence_count), 0),
         coalesce(jsonb_agg(jsonb_build_object('topic', title, 'marks', marks, 'state', coalesce(mastery_state, 'no_evidence'),
                    'certainty', coalesce(certainty, case when mastery_state is null then 'not_enough_evidence' end)) order by marks desc, title), '[]'::jsonb)
    into v_topics, v_covered, v_mastery, v_evidence, v_topic_rows from m;
  select s.estimated_marks / nullif(s.marked_out_of, 0), s.submitted_at into v_sim, v_sim_at
    from public.exam_simulations s where s.learner_user_id = v_uid and s.paper_id = p_paper and s.status = 'marked' and s.marked_out_of > 0
   order by s.submitted_at desc limit 1;
  v_coverage := case when v_topics > 0 then v_covered::numeric / v_topics end;
  if v_topics = 0 or v_coverage < 0.6 then
    v_level := 'not_enough_evidence';
  else
    v_score := case when v_sim is null then v_mastery else 0.6 * v_mastery + 0.4 * v_sim end;
    v_level := case when v_score >= 0.75 then 'on_track' when v_score >= 0.5 then 'developing' else 'building' end;
  end if;
  v_conf := case when v_level = 'not_enough_evidence' then 'low'
                 when v_evidence >= 4 * v_topics and v_sim is not null then 'high'
                 when v_evidence >= 2 * v_topics then 'medium' else 'low' end;
  return jsonb_build_object(
    'paper_id', p_paper, 'level', v_level, 'confidence', v_conf,
    'headline', case v_level when 'not_enough_evidence' then 'Not enough evidence yet'
                             when 'on_track' then 'On track on the evidence so far'
                             when 'developing' then 'Developing: some topics need more work'
                             else 'Building: start with the topics below' end,
    'components', jsonb_build_object(
      'coverage', jsonb_build_object('value', round(coalesce(v_coverage, 0), 2), 'topics', v_topics, 'covered', v_covered,
                   'explanation', 'Share of the topics on this paper where Learnora has enough evidence of your work.'),
      'mastery', jsonb_build_object('value', round(v_mastery, 2), 'explanation', 'Your topic mastery, weighted by the marks each topic carries on this paper.'),
      'simulation', jsonb_build_object('value', round(v_sim, 2), 'at', v_sim_at, 'explanation', 'Your latest fully marked attempt at this paper.')),
    'topics', v_topic_rows,
    'thresholds', jsonb_build_object('min_coverage', 0.6, 'developing', 0.5, 'on_track', 0.75),
    'label', 'Estimated by Learnora. Not an official mark or a prediction of your exam result.');
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Exam Sprint Planner (L-18)
-- ---------------------------------------------------------------------------
-- A day-by-day plan from today to the exam date. Weakest, highest-mark topics
-- first; Memory Forge review every day; a timed paper in the last week.
-- Recomputed from current evidence each time, so it adjusts after every session.
create or replace function public.exam_sprint_plan(p_paper uuid, p_exam_date date, p_minutes_per_day integer default 45)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); v_today date := (now() at time zone 'Africa/Johannesburg')::date; v_days int; v_topics jsonb; v_n int;
  v_plan jsonb := '[]'::jsonb; v_day date; v_i int := 0; v_topic jsonb; v_minutes int; v_tasks jsonb;
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not exists (select 1 from public.exam_papers where id = p_paper and status = 'published') then raise exception 'Paper not found.' using errcode = 'P0002'; end if;
  v_days := p_exam_date - v_today;
  if v_days < 1 then raise exception 'Choose an exam date after today.' using errcode = '22023'; end if;
  if v_days > 180 then raise exception 'Plans cover up to 180 days.' using errcode = '22023'; end if;
  v_minutes := least(greatest(coalesce(p_minutes_per_day, 45), 15), 240);
  select coalesce(jsonb_agg(jsonb_build_object('competency_id', competency_id, 'topic', title, 'state', coalesce(mastery_state, 'no_evidence')) order by priority desc, title), '[]'::jsonb)
    into v_topics
    from (select t.competency_id, c.title, lm.mastery_state,
                 t.marks * case lm.mastery_state when 'mastered' then 0.1 when 'demonstrated' then 0.4 when 'developing' then 0.8 when 'introduced' then 1.0 else 1.2 end priority
            from (select competency_id, sum(marks) marks from public.exam_paper_items where paper_id = p_paper and competency_id is not null group by competency_id) t
            join public.competencies c on c.id = t.competency_id
            left join public.learner_competency_mastery lm on lm.competency_id = t.competency_id and lm.learner_user_id = v_uid) x;
  v_n := jsonb_array_length(v_topics);
  for v_i in 0 .. v_days - 1 loop
    v_day := v_today + v_i;
    v_tasks := jsonb_build_array(jsonb_build_object('kind', 'review', 'minutes', least(10, v_minutes / 4), 'title', 'Memory Forge reviews'));
    if v_days - v_i <= 7 and (v_days - v_i) in (7, 3) then
      v_tasks := v_tasks || jsonb_build_array(jsonb_build_object('kind', 'simulation', 'minutes', v_minutes - least(10, v_minutes / 4), 'title', 'Timed paper, then go through the marking'));
    elsif v_days - v_i = 1 then
      v_tasks := jsonb_build_array(jsonb_build_object('kind', 'rest', 'minutes', 15, 'title', 'Light review only, and rest'));
    elsif v_n > 0 then
      v_topic := v_topics -> (v_i % v_n);
      v_tasks := v_tasks || jsonb_build_array(jsonb_build_object('kind', case when v_topic->>'state' in ('no_evidence','introduced') then 'learn' else 'practise' end,
                   'minutes', v_minutes - least(10, v_minutes / 4), 'title', v_topic->>'topic', 'competency_id', v_topic->>'competency_id'));
    end if;
    v_plan := v_plan || jsonb_build_array(jsonb_build_object('date', v_day, 'tasks', v_tasks));
  end loop;
  return jsonb_build_object('paper_id', p_paper, 'exam_date', p_exam_date, 'days', v_days, 'minutes_per_day', v_minutes, 'plan', v_plan,
    'note', case when v_n = 0 then 'This paper''s questions are not linked to topics yet, so the plan uses reviews and timed papers only.'
                 else 'Weakest, highest-mark topics come first. The plan updates as you practise.' end);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Entitlement and grants
-- ---------------------------------------------------------------------------
insert into public.platform_features(code, audience, name, description, unit)
values ('pass.simulator', 'learner', 'Timed exam simulator', 'A timed, no-hints attempt at an exam paper with estimated marking.', 'attempt')
on conflict (code) do nothing;
insert into public.plan_features(plan_code, feature_code, usage_limit, limit_period)
select v.plan, 'pass.simulator', v.lim, v.per
  from (values ('learner_plus_monthly', 8, 'month'), ('learner_plus_annual', 8, 'month'), ('learner_access', 8, 'month'),
               ('learner_pro_monthly', null::int, null::text), ('learner_pro_annual', null, null)) v(plan, lim, per)
 where exists (select 1 from public.subscription_plans sp where sp.code = v.plan)
on conflict (plan_code, feature_code) do nothing;

do $$
declare f text;
begin
  foreach f in array array[
    'upsert_exam_paper(jsonb)','upsert_exam_item(jsonb)','verify_exam_rubric(uuid)','submit_exam_paper_for_review(uuid)',
    'review_exam_paper(uuid,text,text)','list_exam_papers_for_authoring()','my_exam_lockout()','exam_start(uuid,text)','exam_view(uuid)',
    'exam_save(uuid,jsonb)','exam_submit(uuid,jsonb)','exam_abandon(uuid)','my_exam_papers()','exam_marking_queue(integer)',
    'exam_mark_item(uuid,numeric,text)','exam_dispute(uuid,text)','exam_resolve_dispute(uuid,text,numeric,text)',
    'exam_readiness(uuid)','exam_sprint_plan(uuid,date,integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
