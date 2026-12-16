-- Live classroom (LiveKit) access control and attendance.
--
-- The livekit-token Edge Function asks private.live_session_access() what a
-- user may do in a session, then signs a short-lived LiveKit token with exactly
-- those grants. The livekit-webhook function records joins/leaves. Clients can
-- read their own attendance and staff can read their class's attendance; no
-- client can write attendance.

alter table public.live_class_sessions
  add column if not exists provider text not null default 'external' check (provider in ('external','livekit')),
  add column if not exists allow_guardian_observers boolean not null default false,
  add column if not exists recording_enabled boolean not null default false,
  add column if not exists started_at timestamptz,
  add column if not exists ended_at timestamptz;

comment on column public.live_class_sessions.allow_guardian_observers is
  'When true, verified guardians of enrolled learners may join as view-only observers. Off by default because observers can see other learners.';
comment on column public.live_class_sessions.recording_enabled is
  'Reserved. Recording is not implemented; it requires documented consent from every participant (and guardians of minors) before it can be enabled.';

create table public.live_session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.live_class_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  participant_role text not null check (participant_role in ('host','participant','observer')),
  token_issued_count integer not null default 0 check (token_issued_count >= 0),
  first_joined_at timestamptz,
  last_joined_at timestamptz,
  last_left_at timestamptz,
  connected_seconds integer not null default 0 check (connected_seconds >= 0),
  join_count integer not null default 0 check (join_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, user_id)
);
create index live_session_attendance_user_idx on public.live_session_attendance(user_id);
create trigger live_session_attendance_set_updated_at before update on public.live_session_attendance
  for each row execute function private.set_updated_at();

alter table public.live_session_attendance enable row level security;
create policy live_attendance_select_self_or_staff on public.live_session_attendance
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.live_class_sessions s
               where s.id = session_id
                 and (s.educator_user_id = (select auth.uid()) or private.is_class_staff(s.class_id)))
  );
revoke all on public.live_session_attendance from anon, authenticated;
grant select on public.live_session_attendance to authenticated;
grant all on public.live_session_attendance to service_role;

-- Webhook idempotency for LiveKit events.
create table public.livekit_webhook_events (
  event_id text primary key,
  event_type text not null,
  room_name text,
  received_at timestamptz not null default now()
);
alter table public.livekit_webhook_events enable row level security;
revoke all on public.livekit_webhook_events from anon, authenticated;
grant all on public.livekit_webhook_events to service_role;

-- What may p_user_id do in p_session_id right now?
create or replace function private.live_session_access(p_session_id uuid, p_user_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.live_class_sessions%rowtype;
  v_role text;
  v_open_from timestamptz;
  v_open_until timestamptz;
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'authentication_required');
  end if;
  select * into s from public.live_class_sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('allowed', false, 'reason', 'not_found');
  end if;

  if s.educator_user_id = p_user_id or exists (
      select 1 from public.class_memberships cm
      where cm.class_id = s.class_id and cm.user_id = p_user_id and cm.status = 'active'
        and cm.role in ('educator','assistant')) then
    v_role := 'host';
  elsif exists (
      select 1 from public.class_memberships cm
      where cm.class_id = s.class_id and cm.user_id = p_user_id and cm.status = 'active' and cm.role = 'learner') then
    v_role := 'participant';
  elsif s.allow_guardian_observers and exists (
      select 1 from public.guardian_relationships g
      join public.class_memberships cm on cm.user_id = g.learner_user_id
      where g.guardian_user_id = p_user_id and g.status = 'active'
        and g.learner_consent_status = 'approved' and g.revoked_at is null
        and cm.class_id = s.class_id and cm.status = 'active' and cm.role = 'learner') then
    v_role := 'observer';
  else
    return jsonb_build_object('allowed', false, 'reason', 'not_a_member');
  end if;

  if s.status in ('cancelled','completed') then
    return jsonb_build_object('allowed', false, 'reason', 'session_' || s.status, 'role', v_role);
  end if;
  -- Hosts may open the room 30 minutes early; others 15 minutes early.
  -- Everyone may stay up to 60 minutes past the scheduled end.
  v_open_from := s.scheduled_start - case when v_role = 'host' then interval '30 minutes' else interval '15 minutes' end;
  v_open_until := s.scheduled_end + interval '60 minutes';
  if now() < v_open_from then
    return jsonb_build_object('allowed', false, 'reason', 'not_open_yet', 'opens_at', v_open_from, 'role', v_role);
  end if;
  if now() > v_open_until then
    return jsonb_build_object('allowed', false, 'reason', 'session_window_closed', 'role', v_role);
  end if;
  -- Learners and observers wait until a host has started the class.
  if v_role <> 'host' and s.started_at is null then
    return jsonb_build_object('allowed', false, 'reason', 'waiting_for_host', 'role', v_role);
  end if;

  return jsonb_build_object(
    'allowed', true,
    'role', v_role,
    'room', 'learnora-session-' || s.id::text,
    'session_id', s.id,
    'title', s.title,
    'class_id', s.class_id,
    'scheduled_end', s.scheduled_end,
    'can_publish', v_role in ('host','participant'),
    'can_publish_data', v_role in ('host','participant'),
    'room_admin', v_role = 'host');
end;
$$;
revoke all on function private.live_session_access(uuid, uuid) from public, anon, authenticated;

create or replace function public.live_session_access(p_session_id uuid, p_user_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.live_session_access(p_session_id, p_user_id); $$;
revoke all on function public.live_session_access(uuid, uuid) from public, anon, authenticated;
grant execute on function public.live_session_access(uuid, uuid) to service_role;

-- Read-only status for the signed-in user (drives the "waiting" UI).
create or replace function public.my_live_session_access(p_session_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select private.live_session_access(p_session_id, auth.uid()) - 'room';
$$;
revoke all on function public.my_live_session_access(uuid) from public, anon;
grant execute on function public.my_live_session_access(uuid) to authenticated;

-- Called by livekit-token after a token is issued.
create or replace function public.record_live_session_token(p_session_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  insert into public.live_session_attendance(session_id, user_id, participant_role, token_issued_count)
  values (p_session_id, p_user_id, p_role, 1)
  on conflict (session_id, user_id) do update
    set token_issued_count = public.live_session_attendance.token_issued_count + 1,
        participant_role = excluded.participant_role;
  if p_role = 'host' then
    update public.live_class_sessions
       set started_at = coalesce(started_at, now()),
           status = case when status in ('scheduled','rescheduled') then 'live' else status end,
           provider = 'livekit'
     where id = p_session_id;
  end if;
end;
$$;
revoke all on function public.record_live_session_token(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_live_session_token(uuid, uuid, text) to service_role;

-- Called by livekit-webhook for verified participant/room events.
create or replace function public.record_livekit_event(
  p_event_id text, p_event_type text, p_room_name text, p_identity text, p_event_at timestamptz)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_session uuid;
  v_user uuid;
  v_inserted text;
begin
  insert into public.livekit_webhook_events(event_id, event_type, room_name)
  values (p_event_id, p_event_type, p_room_name)
  on conflict (event_id) do nothing returning event_id into v_inserted;
  if v_inserted is null then return 'duplicate'; end if;

  if p_room_name is null or p_room_name !~ '^learnora-session-[0-9a-f-]{36}$' then return 'ignored_room'; end if;
  v_session := substring(p_room_name from 18)::uuid;

  if p_event_type = 'room_finished' then
    update public.live_class_sessions
       set status = 'completed', ended_at = coalesce(ended_at, p_event_at)
     where id = v_session and status = 'live';
    update public.live_session_attendance
       set connected_seconds = connected_seconds + greatest(0, extract(epoch from (p_event_at - last_joined_at))::int),
           last_left_at = p_event_at
     where session_id = v_session and last_joined_at is not null
       and (last_left_at is null or last_left_at < last_joined_at);
    return 'room_finished';
  end if;

  if p_identity is null or p_identity !~ '^[0-9a-f-]{36}$' then return 'ignored_identity'; end if;
  v_user := p_identity::uuid;

  if p_event_type = 'participant_joined' then
    update public.live_session_attendance
       set first_joined_at = coalesce(first_joined_at, p_event_at),
           last_joined_at = p_event_at,
           join_count = join_count + 1
     where session_id = v_session and user_id = v_user;
  elsif p_event_type = 'participant_left' then
    update public.live_session_attendance
       set connected_seconds = connected_seconds
             + case when last_joined_at is not null and (last_left_at is null or last_left_at < last_joined_at)
                    then greatest(0, extract(epoch from (p_event_at - last_joined_at))::int) else 0 end,
           last_left_at = p_event_at
     where session_id = v_session and user_id = v_user;
  end if;
  return p_event_type;
end;
$$;
revoke all on function public.record_livekit_event(text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_livekit_event(text, text, text, text, timestamptz) to service_role;
