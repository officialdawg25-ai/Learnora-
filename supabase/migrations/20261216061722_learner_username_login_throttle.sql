-- Server-only record of username sign-in attempts so the family-identity
-- function can throttle password guessing against learner accounts.
-- Readable and writable only by the service role (no client policies).
create table if not exists public.learner_login_attempts (
  id bigint generated always as identity primary key,
  username_normalized text not null check (char_length(username_normalized) between 1 and 64),
  succeeded boolean not null,
  attempted_at timestamptz not null default now()
);

create index if not exists learner_login_attempts_username_time_idx
  on public.learner_login_attempts (username_normalized, attempted_at desc);

alter table public.learner_login_attempts enable row level security;
revoke all on public.learner_login_attempts from public, anon, authenticated;
grant select, insert, delete on public.learner_login_attempts to service_role;

comment on table public.learner_login_attempts is
  'Service-role-only throttle log for learner username sign-in. Holds no passwords or IP addresses. Rows older than 30 days can be deleted.';
