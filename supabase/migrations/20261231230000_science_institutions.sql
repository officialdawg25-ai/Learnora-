-- Science & Discovery for schools: assigning PhysicsLab, chemistry, applied and Grade 4-9 practicals to a class,
-- watching a class work, marking, teacher training, device reports, school laboratory access, and aggregated
-- views for a school and for a district or province.
--
-- Additive only: new science_* tables, private helpers and RPCs. No existing table, policy or function is changed.
--
-- Trust model: as for ChemLab. A learner's device runs the engine for feedback; what is stored as a result is
-- written only by the science-attempt Edge Function (service role) after replaying the learner's actions with the
-- same engine. Progress shown while a class is working comes from the devices and is not used for marks.
-- Privacy: work a learner does on their own is never sent. Counts of fewer than 5 learners are not shown in school,
-- district or province views, and those views never contain a learner's name or work.
--
-- Rollback (manual; owner approval): drop function public.science_assign, public.science_close_assignment,
--   public.science_my_assignments, public.science_checkin, public.science_class_overview, public.science_class_report,
--   public.science_give_feedback, public.science_guardian_summary, public.science_record_training, public.science_my_places,
--   public.science_report_device, public.science_save_site, public.science_school_overview, public.science_grant_region,
--   public.science_region_overview, private.science_can_view_attempt, private.science_school_numbers;
--   drop table public.science_attempts, public.science_assignments, public.science_training, public.science_device_reports,
--   public.science_sites, public.science_regions;

create table public.science_assignments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.institution_classes(id) on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  experiment_id text not null check (experiment_id ~ '^(PL|CH|EN|JR)-[0-9]{2}$'),
  mode text not null default 'guided' check (mode in ('guided','investigate','assess')),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  instructions text not null default '' check (length(instructions) <= 4000),
  created_at timestamptz not null default now(),
  check (closes_at > opens_at)
);
create index science_assignments_class_idx on public.science_assignments(class_id, created_at desc);
create index science_assignments_by_idx on public.science_assignments(assigned_by);

create table public.science_attempts (
  id uuid primary key default gen_random_uuid(),
  client_attempt_id uuid not null unique,
  assignment_id uuid not null references public.science_assignments(id) on delete cascade,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  experiment_id text not null,
  engine_version text not null check (length(engine_version) <= 80),
  seed bigint not null check (seed between 0 and 4294967295),
  status text not null default 'in_progress' check (status in ('in_progress','verified','unverified')),
  -- said by the device while the learner works; never used for marks
  steps_done smallint not null default 0 check (steps_done between 0 and 60),
  readings smallint not null default 0 check (readings between 0 and 5000),
  hints smallint not null default 0 check (hints between 0 and 500),
  help_requested_at timestamptz,
  last_seen_at timestamptz not null default now(),
  -- written by the server after the replay
  actions jsonb check (actions is null or jsonb_typeof(actions) = 'array'),
  answer double precision,
  plan jsonb check (plan is null or jsonb_typeof(plan) = 'object'),
  conclusion text not null default '' check (length(conclusion) <= 20000),
  rubric jsonb check (rubric is null or jsonb_typeof(rubric) = 'array'),
  auto_awarded smallint, auto_max smallint, answer_ok boolean,
  unverified_reason text,
  submitted_at timestamptz,
  -- from the educator
  feedback text check (feedback is null or length(feedback) <= 4000),
  teacher_awarded numeric(5,1), teacher_max numeric(5,1),
  feedback_by uuid references public.profiles(id) on delete set null,
  feedback_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'in_progress') = (submitted_at is null)),
  check (teacher_awarded is null or (teacher_max between 1 and 200 and teacher_awarded between 0 and teacher_max))
);
create index science_attempts_assignment_idx on public.science_attempts(assignment_id, learner_user_id, created_at desc);
create index science_attempts_learner_idx on public.science_attempts(learner_user_id, created_at desc);
create index science_attempts_feedback_by_idx on public.science_attempts(feedback_by) where feedback_by is not null;
create unique index science_attempts_one_open on public.science_attempts(assignment_id, learner_user_id) where status = 'in_progress';

create table public.science_training (
  user_id uuid not null references public.profiles(id) on delete cascade,
  module text not null check (module ~ '^[a-z0-9-]{2,40}$'),
  score smallint not null check (score >= 0), out_of smallint not null check (out_of between 1 and 100),
  completed_at timestamptz not null default now(),
  primary key (user_id, module), check (score <= out_of)
);

create table public.science_device_reports (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  reported_by uuid references public.profiles(id) on delete set null,
  display_level text not null check (display_level in ('high','medium','low','simple')),
  works_3d boolean not null, frames_per_second smallint check (frames_per_second between 0 and 240),
  offline_ready boolean not null, storage_ok boolean not null,
  connection text not null check (connection in ('offline','slow','ok','unknown')),
  issue text not null default '' check (length(issue) <= 500),
  created_at timestamptz not null default now()
);
create index science_device_reports_org_idx on public.science_device_reports(organisation_id, created_at desc);
create index science_device_reports_by_idx on public.science_device_reports(reported_by, created_at desc);

create table public.science_sites (
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  province text not null check (province in ('Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','Northern Cape','North West','Western Cape')),
  district text not null check (length(btrim(district)) between 2 and 80),
  laboratory text not null check (laboratory in ('none','partial','full')),
  electricity text not null check (electricity in ('none','unreliable','reliable')),
  internet text not null check (internet in ('none','unreliable','reliable')),
  learner_devices integer not null check (learner_devices between 0 and 20000),
  note text not null default '' check (length(note) <= 500),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index science_sites_place_idx on public.science_sites(province, lower(district));
create index science_sites_by_idx on public.science_sites(updated_by);

-- Who may see the aggregated view of a district, or of a whole province when district is empty.
create table public.science_regions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  province text not null, district text not null default '',
  granted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index science_regions_one_open on public.science_regions(user_id, province, lower(district)) where revoked_at is null;
create index science_regions_by_idx on public.science_regions(granted_by);

create or replace function private.science_can_view_attempt(p_assignment uuid, p_learner uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_learner = auth.uid() or exists (
    select 1 from public.science_assignments a where a.id = p_assignment and private.is_class_staff(a.class_id)
       and exists (select 1 from public.class_memberships m where m.class_id = a.class_id and m.user_id = p_learner and m.role = 'learner' and m.status = 'active'));
$$;
revoke all on function private.science_can_view_attempt(uuid, uuid) from public, anon;
grant execute on function private.science_can_view_attempt(uuid, uuid) to authenticated;

alter table public.science_assignments enable row level security;
alter table public.science_attempts enable row level security;
alter table public.science_training enable row level security;
alter table public.science_device_reports enable row level security;
alter table public.science_sites enable row level security;
alter table public.science_regions enable row level security;
revoke all on public.science_assignments, public.science_attempts, public.science_training, public.science_device_reports, public.science_sites, public.science_regions from anon, authenticated;
grant select on public.science_assignments, public.science_attempts, public.science_training, public.science_sites, public.science_regions to authenticated;
grant all on public.science_assignments, public.science_attempts, public.science_training, public.science_device_reports, public.science_sites, public.science_regions to service_role;
create policy science_assignments_select on public.science_assignments for select to authenticated using (private.is_class_member(class_id) or private.is_class_staff(class_id));
create policy science_attempts_select on public.science_attempts for select to authenticated using (private.science_can_view_attempt(assignment_id, learner_user_id));
create policy science_training_select on public.science_training for select to authenticated using (user_id = (select auth.uid()));
create policy science_sites_select on public.science_sites for select to authenticated using (private.has_active_membership(organisation_id, array['owner','admin','academic_manager','department_head']));
create policy science_regions_select on public.science_regions for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- A class
-- ---------------------------------------------------------------------------
create or replace function public.science_assign(p_class uuid, p_experiment text, p_mode text, p_opens timestamptz, p_closes timestamptz, p_instructions text default '')
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the class educator can assign practicals.' using errcode = '42501'; end if;
  insert into public.science_assignments(class_id, assigned_by, experiment_id, mode, opens_at, closes_at, instructions)
  values (p_class, auth.uid(), p_experiment, p_mode, p_opens, p_closes, left(coalesce(p_instructions, ''), 4000)) returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'science.assignment.created', 'science_assignment', v_id, jsonb_build_object('class_id', p_class, 'experiment', p_experiment, 'mode', p_mode));
  return v_id;
end;
$$;

-- Closes an assignment now, or moves its closing time. Work already handed in is kept.
create or replace function public.science_close_assignment(p_assignment uuid, p_closes timestamptz default now())
returns timestamptz language plpgsql volatile security definer set search_path = ''
as $$
declare a public.science_assignments%rowtype; v_at timestamptz;
begin
  select * into a from public.science_assignments where id = p_assignment;
  if not found then raise exception 'Assignment not found.' using errcode = 'P0002'; end if;
  if not private.is_class_staff(a.class_id) then raise exception 'Only the class educator can change this.' using errcode = '42501'; end if;
  v_at := greatest(coalesce(p_closes, now()), a.opens_at + interval '1 minute');
  update public.science_assignments set closes_at = v_at where id = p_assignment;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'science.assignment.closing', 'science_assignment', p_assignment, jsonb_build_object('closes_at', v_at));
  return v_at;
end;
$$;

create or replace function public.science_my_assignments()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'class_name', c.name, 'experiment_id', a.experiment_id, 'mode', a.mode, 'opens_at', a.opens_at, 'closes_at', a.closes_at,
           'instructions', a.instructions, 'status', t.status, 'attempt_id', t.id, 'submitted_at', t.submitted_at, 'auto_awarded', t.auto_awarded, 'auto_max', t.auto_max,
           'feedback', t.feedback, 'teacher_awarded', t.teacher_awarded, 'teacher_max', t.teacher_max) order by a.closes_at), '[]'::jsonb)
    from public.class_memberships m
    join public.science_assignments a on a.class_id = m.class_id
    join public.institution_classes c on c.id = a.class_id and c.status = 'active'
    left join lateral (select * from public.science_attempts x where x.assignment_id = a.id and x.learner_user_id = m.user_id order by x.created_at desc limit 1) t on true
   where m.user_id = auth.uid() and m.role = 'learner' and m.status = 'active' and a.closes_at > now() - interval '60 days';
$$;

create or replace function public.science_checkin(p_attempt uuid, p_steps integer, p_readings integer, p_hints integer, p_help boolean)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.science_attempts
     set steps_done = least(greatest(coalesce(p_steps, 0), 0), 60), readings = least(greatest(coalesce(p_readings, 0), 0), 5000), hints = least(greatest(coalesce(p_hints, 0), 0), 500),
         help_requested_at = case when p_help then coalesce(help_requested_at, now()) end, last_seen_at = now()
   where id = p_attempt and learner_user_id = auth.uid() and status = 'in_progress';
end;
$$;

create or replace function public.science_class_overview(p_assignment uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare a public.science_assignments%rowtype;
begin
  select * into a from public.science_assignments where id = p_assignment;
  if not found then raise exception 'Assignment not found.' using errcode = 'P0002'; end if;
  if not private.is_class_staff(a.class_id) then raise exception 'Only the class educator can view this.' using errcode = '42501'; end if;
  return jsonb_build_object('assignment', to_jsonb(a) - 'assigned_by', 'now', now(),
    'learners', coalesce((select jsonb_agg(jsonb_build_object('learner_user_id', m.user_id, 'name', coalesce(nullif(btrim(p.display_name), ''), 'Learner'), 'attempt_id', t.id, 'status', coalesce(t.status, 'not_started'),
         'attempts', (select count(*) from public.science_attempts x where x.assignment_id = a.id and x.learner_user_id = m.user_id),
         'steps_done', t.steps_done, 'readings', t.readings, 'hints', t.hints, 'help_requested_at', t.help_requested_at, 'last_seen_at', t.last_seen_at, 'submitted_at', t.submitted_at,
         'auto_awarded', t.auto_awarded, 'auto_max', t.auto_max, 'answer_ok', t.answer_ok, 'teacher_awarded', t.teacher_awarded, 'teacher_max', t.teacher_max, 'has_feedback', t.feedback is not null)
         order by (t.help_requested_at is null), p.display_name)
       from public.class_memberships m join public.profiles p on p.id = m.user_id
       left join lateral (select * from public.science_attempts x where x.assignment_id = a.id and x.learner_user_id = m.user_id order by x.created_at desc limit 1) t on true
      where m.class_id = a.class_id and m.role = 'learner' and m.status = 'active'), '[]'::jsonb),
    -- each technique check, and how many of the learners' latest verified attempts did not meet it in full
    'missed', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'description', q.description, 'missed', q.missed, 'of', q.n) order by q.missed desc, q.id) from (
        select r->>'id' id, max(r->>'description') description, count(*) n, count(*) filter (where (r->>'awarded')::numeric < (r->>'marks')::numeric) missed
          from (select distinct on (x.learner_user_id) x.rubric from public.science_attempts x
                  join public.class_memberships m on m.class_id = a.class_id and m.user_id = x.learner_user_id and m.role = 'learner' and m.status = 'active'
                 where x.assignment_id = a.id and x.status = 'verified' order by x.learner_user_id, x.created_at desc) l, jsonb_array_elements(l.rubric) r
         group by r->>'id') q), '[]'::jsonb));
end;
$$;

-- Every assignment of a class, and every learner across them: for comparing topics and seeing who needs support.
create or replace function public.science_class_report(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.is_class_staff(p_class) then raise exception 'Only the class educator can view this.' using errcode = '42501'; end if;
  return (with learners as (select m.user_id, coalesce(nullif(btrim(p.display_name), ''), 'Learner') as name from public.class_memberships m join public.profiles p on p.id = m.user_id where m.class_id = p_class and m.role = 'learner' and m.status = 'active'),
    last as (select distinct on (t.assignment_id, t.learner_user_id) t.assignment_id, t.learner_user_id, t.status, t.auto_awarded, t.auto_max, t.hints
               from public.science_attempts t join public.science_assignments a on a.id = t.assignment_id join learners l on l.user_id = t.learner_user_id
              where a.class_id = p_class order by t.assignment_id, t.learner_user_id, (t.status = 'verified') desc, t.created_at desc)
    select jsonb_build_object('learner_count', (select count(*) from learners),
      'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'experiment_id', a.experiment_id, 'mode', a.mode, 'opens_at', a.opens_at, 'closes_at', a.closes_at,
           'started', (select count(*) from last x where x.assignment_id = a.id), 'handed_in', (select count(*) from last x where x.assignment_id = a.id and x.status <> 'in_progress'),
           'average', (select round(avg(100.0 * x.auto_awarded / nullif(x.auto_max, 0))) from last x where x.assignment_id = a.id and x.status = 'verified')) order by a.opens_at desc)
         from public.science_assignments a where a.class_id = p_class), '[]'::jsonb),
      'learners', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'learner_user_id', l.user_id,
           'handed_in', (select count(*) from last x where x.learner_user_id = l.user_id and x.status <> 'in_progress'),
           'overdue', (select count(*) from public.science_assignments a where a.class_id = p_class and a.closes_at < now() and not exists (select 1 from last x where x.assignment_id = a.id and x.learner_user_id = l.user_id and x.status <> 'in_progress')),
           'average', (select round(avg(100.0 * x.auto_awarded / nullif(x.auto_max, 0))) from last x where x.learner_user_id = l.user_id and x.status = 'verified')) order by l.name) from learners l), '[]'::jsonb)));
end;
$$;

create or replace function public.science_give_feedback(p_attempt uuid, p_feedback text, p_awarded numeric default null, p_max numeric default null)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare t public.science_attempts%rowtype;
begin
  select * into t from public.science_attempts where id = p_attempt for update;
  if not found then raise exception 'Attempt not found.' using errcode = 'P0002'; end if;
  if t.learner_user_id = auth.uid() or not private.science_can_view_attempt(t.assignment_id, t.learner_user_id) then raise exception 'Only the learner''s class educator can do this.' using errcode = '42501'; end if;
  if t.status = 'in_progress' then raise exception 'This learner has not handed in yet.' using errcode = '22023'; end if;
  if (p_awarded is null) <> (p_max is null) then raise exception 'Give both the mark and what it is out of.' using errcode = '22023'; end if;
  update public.science_attempts set feedback = nullif(btrim(coalesce(p_feedback, '')), ''), teacher_awarded = p_awarded, teacher_max = p_max, feedback_by = auth.uid(), feedback_at = now() where id = p_attempt;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), 'science.attempt.marked', 'science_attempt', p_attempt, jsonb_build_object('awarded', p_awarded, 'max', p_max));
end;
$$;

create or replace function public.science_guardian_summary(p_learner uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.guardian_has_scope(p_learner, 'assessment_reports') then raise exception 'No consent to view this learner''s assessment reports.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('experiment_id', t.experiment_id, 'status', t.status, 'submitted_at', t.submitted_at, 'auto_awarded', t.auto_awarded, 'auto_max', t.auto_max,
             'teacher_awarded', t.teacher_awarded, 'teacher_max', t.teacher_max, 'feedback', t.feedback) order by t.submitted_at desc)
           from public.science_attempts t where t.learner_user_id = p_learner and t.status <> 'in_progress'), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Teacher training and devices
-- ---------------------------------------------------------------------------
create or replace function public.science_record_training(p_module text, p_score integer, p_out_of integer)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role in ('educator','institution') and r.status = 'active') then raise exception 'Training is for educators.' using errcode = '42501'; end if;
  insert into public.science_training(user_id, module, score, out_of) values (auth.uid(), p_module, p_score, p_out_of)
  on conflict (user_id, module) do update set score = greatest(public.science_training.score, excluded.score), out_of = excluded.out_of, completed_at = now();
end;
$$;

-- The schools the caller belongs to, for choosing where a device report goes.
create or replace function public.science_my_places()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name), '[]'::jsonb) from public.organisations o
   where auth.uid() is not null and o.status = 'active' and (
     exists (select 1 from public.class_memberships m join public.institution_classes c on c.id = m.class_id where c.organisation_id = o.id and m.user_id = auth.uid() and m.status = 'active')
     or exists (select 1 from public.organisation_memberships m where m.organisation_id = o.id and m.user_id = auth.uid() and m.status = 'active'));
$$;

create or replace function public.science_report_device(p_org uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not exists (select 1 from jsonb_array_elements(public.science_my_places()) x where (x->>'id')::uuid = p_org) then raise exception 'You do not belong to this school.' using errcode = '42501'; end if;
  if (select count(*) from public.science_device_reports where reported_by = auth.uid() and created_at > now() - interval '1 day') >= 40 then raise exception 'That is enough device reports for today.' using errcode = 'P0001'; end if;
  insert into public.science_device_reports(organisation_id, reported_by, display_level, works_3d, frames_per_second, offline_ready, storage_ok, connection, issue)
  values (p_org, auth.uid(), p->>'display_level', (p->>'works_3d')::boolean, nullif(p->>'frames_per_second', '')::smallint, (p->>'offline_ready')::boolean, (p->>'storage_ok')::boolean, coalesce(p->>'connection', 'unknown'), left(btrim(coalesce(p->>'issue', '')), 500));
end;
$$;

-- ---------------------------------------------------------------------------
-- A school, and a district or province
-- ---------------------------------------------------------------------------
create or replace function public.science_save_site(p_org uuid, p jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.has_active_membership(p_org, array['owner','admin','academic_manager','department_head']) then raise exception 'Only the managers of this school can change this.' using errcode = '42501'; end if;
  insert into public.science_sites(organisation_id, province, district, laboratory, electricity, internet, learner_devices, note, updated_by)
  values (p_org, p->>'province', btrim(p->>'district'), p->>'laboratory', p->>'electricity', p->>'internet', (p->>'learner_devices')::integer, left(btrim(coalesce(p->>'note', '')), 500), auth.uid())
  on conflict (organisation_id) do update set province = excluded.province, district = excluded.district, laboratory = excluded.laboratory, electricity = excluded.electricity, internet = excluded.internet,
    learner_devices = excluded.learner_devices, note = excluded.note, updated_by = excluded.updated_by, updated_at = now();
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'science.site.saved', 'organisation', p_org, '{}'::jsonb);
end;
$$;

-- The numbers for one school. A group of fewer than 5 learners is returned as null.
create or replace function private.science_school_numbers(p_org uuid)
returns table (classes bigint, learners bigint, active_learners bigint, learners_handed_in bigint, assigned bigint, handed_in bigint, average numeric, educators bigint, educators_assigning bigint, educators_trained bigint)
language sql stable security definer set search_path = ''
as $$
  with c as (select id from public.institution_classes where organisation_id = p_org and status = 'active'),
  m as (select distinct x.class_id, x.user_id, x.role from public.class_memberships x join c on c.id = x.class_id where x.status = 'active'),
  a as (select s.id, s.class_id, s.assigned_by from public.science_assignments s join c on c.id = s.class_id),
  t as (select distinct on (x.assignment_id, x.learner_user_id) x.* from public.science_attempts x join a on a.id = x.assignment_id join m on m.class_id = a.class_id and m.user_id = x.learner_user_id and m.role = 'learner'
         order by x.assignment_id, x.learner_user_id, (x.status = 'verified') desc, x.created_at desc),
  n as (select (select count(distinct user_id) from m where role = 'learner') l, (select count(distinct learner_user_id) from t where last_seen_at > now() - interval '30 days') act, (select count(distinct learner_user_id) from t where status = 'verified') ver),
  e as (select distinct user_id from m where role in ('educator','assistant'))
  select (select count(*) from c), case when n.l >= 5 then n.l end, case when n.act >= 5 then n.act end, case when n.ver >= 5 then n.ver end,
         case when n.l >= 5 then (select count(*) from a join m on m.class_id = a.class_id and m.role = 'learner') end,
         case when n.ver >= 5 then (select count(*) from t where status <> 'in_progress') end,
         case when n.ver >= 5 then (select round(avg(100.0 * auto_awarded / nullif(auto_max, 0))) from t where status = 'verified') end,
         (select count(*) from e), (select count(distinct assigned_by) from a where assigned_by in (select user_id from e)), (select count(distinct r.user_id) from public.science_training r join e on e.user_id = r.user_id)
    from n;
$$;
revoke all on function private.science_school_numbers(uuid) from public, anon, authenticated;

create or replace function public.science_school_overview(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_active_membership(p_org, array['owner','admin','academic_manager','department_head']) then raise exception 'Only the managers of this school can see this.' using errcode = '42501'; end if;
  return jsonb_build_object('min_group', 5, 'numbers', (select to_jsonb(x) from private.science_school_numbers(p_org) x),
    'site', (select to_jsonb(s) - 'updated_by' - 'organisation_id' from public.science_sites s where s.organisation_id = p_org),
    'practicals', coalesce((select jsonb_agg(jsonb_build_object('experiment_id', q.experiment_id, 'classes', q.classes, 'learners_handed_in', case when q.n >= 5 then q.n end, 'average', case when q.n >= 5 then q.average end) order by q.experiment_id) from (
        select a.experiment_id, count(distinct a.class_id) classes, count(distinct t.learner_user_id) n, round(avg(100.0 * t.auto_awarded / nullif(t.auto_max, 0))) average
          from public.science_assignments a join public.institution_classes c on c.id = a.class_id and c.organisation_id = p_org and c.status = 'active'
          left join public.science_attempts t on t.assignment_id = a.id and t.status = 'verified' group by a.experiment_id) q), '[]'::jsonb),
    'devices', (select jsonb_build_object('reports', count(*), 'works_3d', count(*) filter (where works_3d), 'offline_ready', count(*) filter (where offline_ready), 'storage_full', count(*) filter (where not storage_ok), 'slow_or_offline', count(*) filter (where connection in ('slow','offline')),
         'high', count(*) filter (where display_level = 'high'), 'medium', count(*) filter (where display_level = 'medium'), 'low', count(*) filter (where display_level = 'low'), 'simple', count(*) filter (where display_level = 'simple'))
         from public.science_device_reports where organisation_id = p_org and created_at > now() - interval '90 days'),
    'issues', coalesce((select jsonb_agg(jsonb_build_object('issue', i.issue, 'on', i.created_at::date, 'display_level', i.display_level) order by i.created_at desc) from (select * from public.science_device_reports where organisation_id = p_org and issue <> '' order by created_at desc limit 20) i), '[]'::jsonb));
end;
$$;

-- p_email: the official's existing Learnora account. An empty district gives the whole province.
create or replace function public.science_grant_region(p_email text, p_province text, p_district text default '', p_revoke boolean default false)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_user uuid;
begin
  if not private.has_platform_permission(auth.uid(), 'science:region') then raise exception 'You do not have permission to give this access.' using errcode = '42501'; end if;
  select id into v_user from auth.users where lower(email) = lower(btrim(p_email)) limit 1;
  if v_user is null then raise exception 'No Learnora account uses this email.' using errcode = 'P0002'; end if;
  if p_province not in ('Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','Northern Cape','North West','Western Cape') then raise exception 'Choose a province.' using errcode = '22023'; end if;
  if p_revoke then update public.science_regions set revoked_at = now() where user_id = v_user and province = p_province and lower(district) = lower(btrim(coalesce(p_district, ''))) and revoked_at is null;
  else insert into public.science_regions(user_id, province, district, granted_by) values (v_user, p_province, btrim(coalesce(p_district, '')), auth.uid()) on conflict do nothing; end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (auth.uid(), case when p_revoke then 'science.region.revoked' else 'science.region.granted' end, 'profile', v_user, jsonb_build_object('province', p_province, 'district', p_district));
end;
$$;

-- What a district or province official sees: schools and totals, never a class, a learner or a teacher's name.
-- Only schools that saved their own details appear. Every look is recorded.
create or replace function public.science_region_overview()
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v jsonb;
begin
  if not exists (select 1 from public.science_regions r where r.user_id = auth.uid() and r.revoked_at is null) then raise exception 'You have not been given a district or province.' using errcode = '42501'; end if;
  select jsonb_build_object('min_group', 5,
    'regions', (select jsonb_agg(jsonb_build_object('province', r.province, 'district', r.district) order by r.province, r.district) from public.science_regions r where r.user_id = auth.uid() and r.revoked_at is null),
    'schools', coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'province', s.province, 'district', s.district, 'laboratory', s.laboratory, 'electricity', s.electricity, 'internet', s.internet, 'learner_devices', s.learner_devices, 'updated_at', s.updated_at,
        'active_learners', n.active_learners, 'learners', n.learners, 'assigned', n.assigned, 'handed_in', n.handed_in, 'average', n.average, 'educators', n.educators, 'educators_trained', n.educators_trained) order by s.province, s.district, o.name), '[]'::jsonb)) into v
    from public.science_sites s join public.organisations o on o.id = s.organisation_id and o.status = 'active' cross join lateral private.science_school_numbers(o.id) n
   where exists (select 1 from public.science_regions r where r.user_id = auth.uid() and r.revoked_at is null and r.province = s.province and (r.district = '' or lower(r.district) = lower(s.district)));
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata) values (auth.uid(), 'science.region.viewed', 'science_region', null, jsonb_build_object('schools', jsonb_array_length(v->'schools')));
  return v;
end;
$$;

do $grants$
declare f text;
begin
  foreach f in array array['science_assign(uuid,text,text,timestamptz,timestamptz,text)','science_close_assignment(uuid,timestamptz)','science_my_assignments()','science_checkin(uuid,integer,integer,integer,boolean)','science_class_overview(uuid)','science_class_report(uuid)',
    'science_give_feedback(uuid,text,numeric,numeric)','science_guardian_summary(uuid)','science_record_training(text,integer,integer)','science_my_places()','science_report_device(uuid,jsonb)','science_save_site(uuid,jsonb)','science_school_overview(uuid)',
    'science_grant_region(text,text,text,boolean)','science_region_overview()'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end
$grants$;
