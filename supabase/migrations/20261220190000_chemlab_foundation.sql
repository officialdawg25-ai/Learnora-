-- Learnora ChemLab foundation (docs/chemlab/07-data-and-security.md, M1 + M2).
--
-- Additive only: new chemlab_* tables, private helpers, RPCs and three
-- platform_features rows granted to no plan. No existing table is altered.
--
-- Trust model: the learner's device runs the deterministic engine for
-- feedback, but every stored result is written by the chemlab-attempt Edge
-- Function (service role) after it has replayed the learner's action log with
-- the same engine. Clients can read their own records; they cannot write
-- attempts, results, measurements or marks directly.
--
-- Rollback (manual; run only with owner approval; no other feature depends on these):
--   drop function public.chemlab_stage_release, public.chemlab_review_release, public.chemlab_set_release_status,
--     public.chemlab_assign, public.chemlab_my_assignments, public.chemlab_class_overview,
--     public.chemlab_mark_report, public.chemlab_guardian_summary,
--     private.chemlab_can_view_attempt, private.chemlab_staff_for_assignment, private.chemlab_has_permission;
--   drop table public.chemlab_interventions, public.chemlab_report_marks, public.chemlab_reports,
--     public.chemlab_measurements, public.chemlab_attempt_segments, public.chemlab_attempts,
--     public.chemlab_practical_assignments, public.chemlab_reviews, public.chemlab_content_releases;
--   delete from public.platform_features where code in ('chemlab.access','chemlab.assessed_practical','ai.chemlab.explain');

-- ---------------------------------------------------------------------------
-- 1. Content releases and reviews
-- ---------------------------------------------------------------------------
create table public.chemlab_content_releases (
  id uuid primary key default gen_random_uuid(),
  pack_version text not null check (pack_version ~ '^[0-9]+\.[0-9]+\.[0-9]+(-[a-z0-9.]+)?$'),
  pack_hash text not null unique check (pack_hash ~ '^[0-9a-f]{16,64}$'),
  engine_version text not null check (length(engine_version) between 3 and 60),
  -- staged: registered, not usable. pilot: usable by entitled pilot learners, results
  -- labelled as unreviewed. published: passed the review gates. withdrawn: retired.
  status text not null default 'staged' check (status in ('staged','pilot','published','withdrawn')),
  manifest jsonb not null default '{}'::jsonb,
  ci_run_url text check (ci_run_url is null or ci_run_url ~ '^https://'),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  published_by uuid references public.profiles(id),
  published_at timestamptz,
  withdrawn_at timestamptz,
  withdrawn_reason text check (withdrawn_reason is null or length(withdrawn_reason) <= 2000),
  check (status <> 'published' or (published_by is not null and published_at is not null and ci_run_url is not null)),
  check (status <> 'withdrawn' or withdrawn_at is not null)
);
create unique index chemlab_one_published_per_version on public.chemlab_content_releases(pack_version) where status = 'published';

create table public.chemlab_reviews (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.chemlab_content_releases(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  item_ref text not null check (item_ref ~ '^(pack|model|experiment|hazard|curriculum|item):[A-Za-z0-9._:-]{1,120}$'),
  review_role text not null check (review_role in ('scientific','curriculum','safety','accessibility','educator')),
  kind text not null check (kind in ('approval','rejection','incident')),
  notes text not null default '' check (length(notes) <= 8000),
  -- clock_timestamp: reviews made in one transaction must still be ordered (incident, then re-approval)
  created_at timestamptz not null default clock_timestamp()
);
create index chemlab_reviews_release_idx on public.chemlab_reviews(release_id, item_ref);

-- ---------------------------------------------------------------------------
-- 2. Assignments, attempts and their records
-- ---------------------------------------------------------------------------
create table public.chemlab_practical_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.institution_classes(id) on delete cascade,
  assigned_by uuid not null references public.profiles(id),
  experiment_id text not null check (experiment_id ~ '^CL-[0-9]{2}$'),
  release_id uuid references public.chemlab_content_releases(id),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  hint_policy text not null default 'full' check (hint_policy in ('full','limited','none')),
  assessed boolean not null default false,
  instructions text not null default '' check (length(instructions) <= 4000),
  created_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index chemlab_assignments_class_idx on public.chemlab_practical_assignments(class_id);
create index chemlab_assignments_assigned_by_idx on public.chemlab_practical_assignments(assigned_by);

create table public.chemlab_attempts (
  id uuid primary key default gen_random_uuid(),
  client_attempt_id uuid not null unique,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  release_id uuid not null references public.chemlab_content_releases(id),
  assignment_id uuid references public.chemlab_practical_assignments(id) on delete set null,
  experiment_id text not null check (experiment_id ~ '^(CL-[0-9]{2}|EXPLORE)$'),
  engine_version text not null,
  seed bigint not null check (seed between 0 and 4294967295),
  seed_source text not null check (seed_source in ('client','server')),
  mode text not null check (mode in ('guided','explore','assessed')),
  status text not null default 'in_progress' check (status in ('in_progress','verified','unverified','abandoned')),
  action_count integer not null default 0 check (action_count between 0 and 20000),
  max_hint_level smallint not null default 0 check (max_hint_level between 0 and 6),
  ai_used boolean not null default false,
  final_state_hash text,
  verified_results jsonb,
  unverified_reason text check (unverified_reason is null or length(unverified_reason) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  verified_at timestamptz,
  check ((status = 'verified') = (verified_results is not null)),
  check (mode <> 'assessed' or seed_source = 'server')
);
create index chemlab_attempts_learner_idx on public.chemlab_attempts(learner_user_id, created_at desc);
create index chemlab_attempts_assignment_idx on public.chemlab_attempts(assignment_id);
create index chemlab_attempts_release_idx on public.chemlab_attempts(release_id);

create table public.chemlab_attempt_segments (
  attempt_id uuid not null references public.chemlab_attempts(id) on delete cascade,
  from_seq integer not null check (from_seq >= 1),
  to_seq integer not null,
  actions jsonb not null check (jsonb_typeof(actions) = 'array'),
  state_hash text,
  byte_size integer not null check (byte_size between 2 and 262144),
  created_at timestamptz not null default now(),
  primary key (attempt_id, from_seq),
  check (to_seq >= from_seq)
);

create table public.chemlab_measurements (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.chemlab_attempts(id) on delete cascade,
  seq integer not null,
  instrument_id text not null,
  quantity text not null,
  unit text not null,
  true_value double precision not null,
  displayed_value double precision not null,
  effects jsonb not null default '[]'::jsonb,
  unique (attempt_id, seq, instrument_id)
);
create index chemlab_measurements_attempt_idx on public.chemlab_measurements(attempt_id);

create table public.chemlab_reports (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.chemlab_attempts(id) on delete cascade,
  version integer not null default 1 check (version >= 1),
  body jsonb not null,
  submitted_at timestamptz not null default now(),
  unique (attempt_id, version)
);

create table public.chemlab_report_marks (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.chemlab_reports(id) on delete cascade,
  criterion_id text not null check (criterion_id ~ '^R[0-9]{1,2}$'),
  awarded numeric not null,
  max numeric not null check (max > 0),
  source text not null check (source in ('auto','educator')),
  marked_by uuid references public.profiles(id),
  evidence text not null default '' check (length(evidence) <= 4000),
  created_at timestamptz not null default now(),
  check (awarded >= 0 and awarded <= max),
  check (source <> 'educator' or marked_by is not null),
  unique (report_id, criterion_id, source)
);

create table public.chemlab_interventions (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.chemlab_attempts(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9:_-]{1,80}$'),
  level smallint not null check (level between 1 and 6),
  ai_used boolean not null default false,
  resolved boolean not null default false,
  misconception_id uuid references public.misconceptions(id) on delete set null,
  created_at timestamptz not null default now()
);
create index chemlab_interventions_attempt_idx on public.chemlab_interventions(attempt_id);

-- ---------------------------------------------------------------------------
-- 3. Access helpers
-- ---------------------------------------------------------------------------
-- The caller teaches the assignment's class and the learner is an active member of it.
create or replace function private.chemlab_staff_for_assignment(p_assignment uuid, p_learner uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chemlab_practical_assignments a
     where a.id = p_assignment
       and private.is_class_staff(a.class_id)
       and exists (select 1 from public.class_memberships m
                    where m.class_id = a.class_id and m.user_id = p_learner and m.role = 'learner' and m.status = 'active'));
$$;
revoke all on function private.chemlab_staff_for_assignment(uuid, uuid) from public, anon;
grant execute on function private.chemlab_staff_for_assignment(uuid, uuid) to authenticated;

create or replace function private.chemlab_can_view_attempt(p_attempt uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.chemlab_attempts t
     where t.id = p_attempt
       and (t.learner_user_id = auth.uid()
            or (t.assignment_id is not null and private.chemlab_staff_for_assignment(t.assignment_id, t.learner_user_id))));
$$;
revoke all on function private.chemlab_can_view_attempt(uuid) from public, anon;
grant execute on function private.chemlab_can_view_attempt(uuid) to authenticated;

-- Policy-safe wrapper: has_platform_permission is not executable by clients.
create or replace function private.chemlab_has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = ''
as $$ select p_permission in ('chemlab:release','chemlab:review') and private.has_platform_permission(auth.uid(), p_permission); $$;
revoke all on function private.chemlab_has_permission(text) from public, anon;
grant execute on function private.chemlab_has_permission(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row level security: read own (and taught) records; no direct client writes
-- ---------------------------------------------------------------------------
alter table public.chemlab_content_releases enable row level security;
alter table public.chemlab_reviews enable row level security;
alter table public.chemlab_practical_assignments enable row level security;
alter table public.chemlab_attempts enable row level security;
alter table public.chemlab_attempt_segments enable row level security;
alter table public.chemlab_measurements enable row level security;
alter table public.chemlab_reports enable row level security;
alter table public.chemlab_report_marks enable row level security;
alter table public.chemlab_interventions enable row level security;

revoke all on public.chemlab_content_releases, public.chemlab_reviews, public.chemlab_practical_assignments,
  public.chemlab_attempts, public.chemlab_attempt_segments, public.chemlab_measurements, public.chemlab_reports,
  public.chemlab_report_marks, public.chemlab_interventions from anon, authenticated;
grant select on public.chemlab_content_releases, public.chemlab_reviews, public.chemlab_practical_assignments,
  public.chemlab_attempts, public.chemlab_attempt_segments, public.chemlab_measurements, public.chemlab_reports,
  public.chemlab_report_marks, public.chemlab_interventions to authenticated;
grant all on public.chemlab_content_releases, public.chemlab_reviews, public.chemlab_practical_assignments,
  public.chemlab_attempts, public.chemlab_attempt_segments, public.chemlab_measurements, public.chemlab_reports,
  public.chemlab_report_marks, public.chemlab_interventions to service_role;

create policy chemlab_releases_select on public.chemlab_content_releases for select to authenticated
  using (status in ('pilot','published','withdrawn') or private.chemlab_has_permission('chemlab:release'));
create policy chemlab_reviews_select on public.chemlab_reviews for select to authenticated
  using (private.chemlab_has_permission('chemlab:review') or private.chemlab_has_permission('chemlab:release'));
create policy chemlab_assignments_select on public.chemlab_practical_assignments for select to authenticated
  using (private.is_class_member(class_id) or private.is_class_staff(class_id));
create policy chemlab_attempts_select on public.chemlab_attempts for select to authenticated
  using (learner_user_id = (select auth.uid())
         or (assignment_id is not null and private.chemlab_staff_for_assignment(assignment_id, learner_user_id)));
create policy chemlab_segments_select on public.chemlab_attempt_segments for select to authenticated
  using (private.chemlab_can_view_attempt(attempt_id));
create policy chemlab_measurements_select on public.chemlab_measurements for select to authenticated
  using (private.chemlab_can_view_attempt(attempt_id));
create policy chemlab_reports_select on public.chemlab_reports for select to authenticated
  using (private.chemlab_can_view_attempt(attempt_id));
create policy chemlab_marks_select on public.chemlab_report_marks for select to authenticated
  using (exists (select 1 from public.chemlab_reports r where r.id = report_id and private.chemlab_can_view_attempt(r.attempt_id)));
create policy chemlab_interventions_select on public.chemlab_interventions for select to authenticated
  using (private.chemlab_can_view_attempt(attempt_id));

-- ---------------------------------------------------------------------------
-- 5. Release governance RPCs (platform administrators with chemlab permissions)
-- ---------------------------------------------------------------------------
create or replace function public.chemlab_stage_release(p_pack_version text, p_pack_hash text, p_engine_version text, p_manifest jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.has_platform_permission(auth.uid(), 'chemlab:release') then
    raise exception 'Not authorised to stage ChemLab releases' using errcode = '42501';
  end if;
  insert into public.chemlab_content_releases(pack_version, pack_hash, engine_version, manifest, created_by)
  values (p_pack_version, lower(p_pack_hash), p_engine_version, coalesce(p_manifest, '{}'::jsonb), auth.uid())
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'chemlab.release.staged', 'chemlab_content_release', v_id, jsonb_build_object('pack_version', p_pack_version));
  return v_id;
end;
$$;
revoke all on function public.chemlab_stage_release(text, text, text, jsonb) from public, anon;
grant execute on function public.chemlab_stage_release(text, text, text, jsonb) to authenticated;

create or replace function public.chemlab_review_release(p_release uuid, p_item_ref text, p_role text, p_kind text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_author uuid;
begin
  if not private.has_platform_permission(auth.uid(), 'chemlab:review') then
    raise exception 'Not authorised to review ChemLab content' using errcode = '42501';
  end if;
  select created_by into v_author from public.chemlab_content_releases where id = p_release;
  if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if v_author = auth.uid() then raise exception 'Reviewers cannot approve their own release' using errcode = '42501'; end if;
  insert into public.chemlab_reviews(release_id, reviewer_id, item_ref, review_role, kind, notes)
  values (p_release, auth.uid(), p_item_ref, p_role, p_kind, coalesce(p_notes, ''))
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'chemlab.release.reviewed', 'chemlab_content_release', p_release, jsonb_build_object('item', p_item_ref, 'role', p_role, 'kind', p_kind));
  return v_id;
end;
$$;
revoke all on function public.chemlab_review_release(uuid, text, text, text, text) from public, anon;
grant execute on function public.chemlab_review_release(uuid, text, text, text, text) to authenticated;

-- Publishing requires approvals of the whole pack from a scientific, a curriculum and a
-- safety reviewer (none of them the author), no unresolved rejection or incident, and a
-- CI run link. 'pilot' only needs the chemlab:release permission and keeps results
-- labelled as unreviewed in the product.
create or replace function public.chemlab_set_release_status(p_release uuid, p_status text, p_ci_run_url text default null, p_reason text default null)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_rel public.chemlab_content_releases; v_missing text[];
begin
  if not private.has_platform_permission(auth.uid(), 'chemlab:release') then
    raise exception 'Not authorised to change ChemLab releases' using errcode = '42501';
  end if;
  select * into v_rel from public.chemlab_content_releases where id = p_release for update;
  if not found then raise exception 'Release not found' using errcode = 'P0002'; end if;
  if p_status not in ('pilot','published','withdrawn') then raise exception 'Unsupported status' using errcode = '22023'; end if;
  if v_rel.status = 'withdrawn' then raise exception 'A withdrawn release cannot be reinstated' using errcode = '22023'; end if;
  if p_status = 'published' then
    select array_agg(g.r) into v_missing from unnest(array['scientific','curriculum','safety']) as g(r)
     where not exists (select 1 from public.chemlab_reviews v
                        where v.release_id = p_release and v.review_role = g.r and v.kind = 'approval'
                          and v.item_ref = 'pack:' || v_rel.pack_version and v.reviewer_id <> v_rel.created_by);
    if v_missing is not null then
      raise exception 'Release gates not met: missing % approval(s)', array_to_string(v_missing, ', ') using errcode = '23514';
    end if;
    if exists (select 1 from public.chemlab_reviews v where v.release_id = p_release and v.kind in ('rejection','incident')
                 and v.created_at > coalesce((select max(a.created_at) from public.chemlab_reviews a
                                               where a.release_id = p_release and a.kind = 'approval' and a.review_role = v.review_role), '-infinity')) then
      raise exception 'Release gates not met: an unresolved rejection or incident exists' using errcode = '23514';
    end if;
    if p_ci_run_url is null or p_ci_run_url !~ '^https://' then raise exception 'A CI run link is required to publish' using errcode = '23514'; end if;
    update public.chemlab_content_releases set status = 'published', published_by = auth.uid(), published_at = now(), ci_run_url = p_ci_run_url where id = p_release;
  elsif p_status = 'withdrawn' then
    update public.chemlab_content_releases set status = 'withdrawn', withdrawn_at = now(), withdrawn_reason = left(coalesce(p_reason, ''), 2000) where id = p_release;
  else
    if v_rel.status = 'published' then raise exception 'A published release cannot return to pilot' using errcode = '22023'; end if;
    update public.chemlab_content_releases set status = 'pilot' where id = p_release;
  end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'chemlab.release.' || p_status, 'chemlab_content_release', p_release, jsonb_build_object('reason', p_reason));
  return p_status;
end;
$$;
revoke all on function public.chemlab_set_release_status(uuid, text, text, text) from public, anon;
grant execute on function public.chemlab_set_release_status(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Educator, learner and guardian RPCs
-- ---------------------------------------------------------------------------
create or replace function public.chemlab_assign(p_class_id uuid, p_experiment_id text, p_opens_at timestamptz, p_closes_at timestamptz,
  p_hint_policy text default 'full', p_assessed boolean default false, p_instructions text default '')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_class_staff(p_class_id) then raise exception 'Only the class educator can assign practicals' using errcode = '42501'; end if;
  insert into public.chemlab_practical_assignments(class_id, assigned_by, experiment_id, opens_at, closes_at, hint_policy, assessed, instructions)
  values (p_class_id, auth.uid(), p_experiment_id, p_opens_at, p_closes_at, p_hint_policy, p_assessed, left(coalesce(p_instructions, ''), 4000))
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'chemlab.assignment.created', 'chemlab_practical_assignment', v_id,
          jsonb_build_object('class_id', p_class_id, 'experiment', p_experiment_id, 'assessed', p_assessed));
  return v_id;
end;
$$;
revoke all on function public.chemlab_assign(uuid, text, timestamptz, timestamptz, text, boolean, text) from public, anon;
grant execute on function public.chemlab_assign(uuid, text, timestamptz, timestamptz, text, boolean, text) to authenticated;

create or replace function public.chemlab_my_assignments()
returns table (id uuid, class_id uuid, class_name text, experiment_id text, opens_at timestamptz, closes_at timestamptz,
               hint_policy text, assessed boolean, instructions text, attempt_status text)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.class_id, c.name, a.experiment_id, a.opens_at, a.closes_at, a.hint_policy, a.assessed, a.instructions,
         (select t.status from public.chemlab_attempts t where t.assignment_id = a.id and t.learner_user_id = auth.uid()
           order by t.created_at desc limit 1)
    from public.chemlab_practical_assignments a
    join public.institution_classes c on c.id = a.class_id
   where private.is_class_member(a.class_id)
   order by a.closes_at;
$$;
revoke all on function public.chemlab_my_assignments() from public, anon;
grant execute on function public.chemlab_my_assignments() to authenticated;

-- Educator view of one assignment: each learner's latest attempt, verified result and marks.
create or replace function public.chemlab_class_overview(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_class uuid;
begin
  select class_id into v_class from public.chemlab_practical_assignments where id = p_assignment;
  if v_class is null then raise exception 'Assignment not found' using errcode = 'P0002'; end if;
  if not private.is_class_staff(v_class) then raise exception 'Only the class educator can view this' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'learner_user_id', m.user_id, 'display_name', p.display_name,
      'attempt_id', t.id, 'status', coalesce(t.status, 'not_started'), 'submitted_at', t.submitted_at,
      'max_hint_level', t.max_hint_level, 'ai_used', t.ai_used,
      'hazards', coalesce(jsonb_array_length(t.verified_results->'hazards'), 0),
      'result', t.verified_results->'learner',
      'auto_marks', (select jsonb_build_object('awarded', sum(k.awarded), 'max', sum(k.max)) from public.chemlab_reports r
                      join public.chemlab_report_marks k on k.report_id = r.id and k.source = 'auto' where r.attempt_id = t.id),
      'educator_marks', (select jsonb_build_object('awarded', sum(k.awarded), 'max', sum(k.max)) from public.chemlab_reports r
                      join public.chemlab_report_marks k on k.report_id = r.id and k.source = 'educator' where r.attempt_id = t.id),
      'report_id', (select r.id from public.chemlab_reports r where r.attempt_id = t.id order by r.version desc limit 1)
    ) order by p.display_name)
    from public.class_memberships m
    join public.profiles p on p.id = m.user_id
    left join lateral (select * from public.chemlab_attempts x where x.assignment_id = p_assignment and x.learner_user_id = m.user_id
                        order by x.created_at desc limit 1) t on true
   where m.class_id = v_class and m.role = 'learner' and m.status = 'active'), '[]'::jsonb);
end;
$$;
revoke all on function public.chemlab_class_overview(uuid) from public, anon;
grant execute on function public.chemlab_class_overview(uuid) to authenticated;

create or replace function public.chemlab_mark_report(p_report uuid, p_criterion text, p_awarded numeric, p_max numeric, p_evidence text default '')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_attempt public.chemlab_attempts; v_id uuid;
begin
  select t.* into v_attempt from public.chemlab_reports r join public.chemlab_attempts t on t.id = r.attempt_id where r.id = p_report;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if v_attempt.assignment_id is null or not private.chemlab_staff_for_assignment(v_attempt.assignment_id, v_attempt.learner_user_id) then
    raise exception 'Only the learner''s class educator can mark this report' using errcode = '42501';
  end if;
  insert into public.chemlab_report_marks(report_id, criterion_id, awarded, max, source, marked_by, evidence)
  values (p_report, p_criterion, p_awarded, p_max, 'educator', auth.uid(), left(coalesce(p_evidence, ''), 4000))
  on conflict (report_id, criterion_id, source) do update set awarded = excluded.awarded, max = excluded.max,
    marked_by = excluded.marked_by, evidence = excluded.evidence, created_at = now()
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'chemlab.report.marked', 'chemlab_report', p_report, jsonb_build_object('criterion', p_criterion, 'awarded', p_awarded, 'max', p_max));
  return v_id;
end;
$$;
revoke all on function public.chemlab_mark_report(uuid, text, numeric, numeric, text) from public, anon;
grant execute on function public.chemlab_mark_report(uuid, text, numeric, numeric, text) to authenticated;

-- Guardians see a summary only (no action logs, no raw readings), and only with the
-- learner's 'assessment_reports' consent scope.
create or replace function public.chemlab_guardian_summary(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.guardian_has_scope(p_learner, 'assessment_reports') then
    raise exception 'No consent to view this learner''s assessment reports' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'experiment_id', t.experiment_id, 'status', t.status, 'submitted_at', t.submitted_at,
      'safety_incidents', coalesce(jsonb_array_length(t.verified_results->'hazards'), 0),
      'auto_marks', (select jsonb_build_object('awarded', sum(k.awarded), 'max', sum(k.max)) from public.chemlab_reports r
                      join public.chemlab_report_marks k on k.report_id = r.id where r.attempt_id = t.id and k.source = 'auto'),
      'educator_marks', (select jsonb_build_object('awarded', sum(k.awarded), 'max', sum(k.max)) from public.chemlab_reports r
                      join public.chemlab_report_marks k on k.report_id = r.id where r.attempt_id = t.id and k.source = 'educator')
    ) order by t.submitted_at desc)
    from public.chemlab_attempts t where t.learner_user_id = p_learner and t.status in ('verified','unverified')), '[]'::jsonb);
end;
$$;
revoke all on function public.chemlab_guardian_summary(uuid) from public, anon;
grant execute on function public.chemlab_guardian_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Entitlement feature codes (granted to no plan; pilots receive access grants)
-- ---------------------------------------------------------------------------
insert into public.platform_features(code, audience, name, description, unit) values
  ('chemlab.access', 'learner', 'ChemLab verified attempts', 'Server-verified ChemLab attempts and reports.', 'attempt'),
  ('chemlab.assessed_practical', 'educator', 'ChemLab assessed practicals', 'Assign assessed ChemLab practicals to a class.', 'assignment'),
  ('ai.chemlab.explain', 'learner', 'ChemLab AI explanations', 'AI explanations of ChemLab results, grounded in engine output.', 'message')
on conflict (code) do nothing;
