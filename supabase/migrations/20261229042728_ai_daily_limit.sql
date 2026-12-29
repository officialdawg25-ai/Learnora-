-- A running total of the AI tokens used each day, so the AI gateway can stop at a daily limit for the whole platform.
-- Each person's own limits stay as they are; this one caps the bill if many people reach theirs on the same day.
-- The gateway only applies it when LEARNORA_AI_DAILY_TOKEN_LIMIT is set.
-- Rollback: docs/engineering/rollback-2026-12-28.sql (tested). The totals stay.
create table if not exists public.ai_daily_totals (
  day date primary key,
  requests bigint not null default 0,
  tokens bigint not null default 0
);
comment on table public.ai_daily_totals is 'AI use for the whole platform by day (UTC). Totals only, nothing about any person. Written by a trigger on ai_activity.';
alter table public.ai_daily_totals enable row level security;
revoke all on public.ai_daily_totals from public, anon, authenticated;

create or replace function private.add_ai_daily_total() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  insert into public.ai_daily_totals as t (day, requests, tokens)
  values ((now() at time zone 'UTC')::date, 1, coalesce(new.input_tokens, 0) + coalesce(new.output_tokens, 0))
  on conflict (day) do update set requests = t.requests + 1, tokens = t.tokens + excluded.tokens;
  return null;
end;
$$;
revoke all on function private.add_ai_daily_total() from public, anon, authenticated;
create or replace trigger ai_activity_daily_total after insert on public.ai_activity
  for each row when (new.outcome = 'success') execute function private.add_ai_daily_total();

create or replace function public.ai_tokens_today() returns bigint language sql stable security definer set search_path to '' as $$
  select coalesce((select tokens from public.ai_daily_totals where day = (now() at time zone 'UTC')::date), 0)
$$;
revoke all on function public.ai_tokens_today() from public, anon, authenticated;
grant execute on function public.ai_tokens_today() to service_role;
