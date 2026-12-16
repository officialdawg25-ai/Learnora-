-- Subscription billing through PayFast recurring payments.
--
-- A subscription row is created as 'pending' by the subscription-checkout Edge
-- Function. It becomes 'active' ONLY when subscription-notify has verified a
-- PayFast ITN (signature, merchant, PayFast server validation, amount) and calls
-- process_verified_subscription_payment. Browser redirects never grant access.
-- Each recurring charge has its own pf_payment_id, recorded once in
-- payment_webhook_events, so retries are idempotent.

create index if not exists billing_subscriptions_pending_idx
  on public.billing_subscriptions(user_id, plan_code) where status = 'pending';

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.billing_subscriptions(id) on delete restrict,
  provider_reference text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null default 'ZAR',
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now(),
  check (period_end > period_start)
);
create index subscription_payments_subscription_idx on public.subscription_payments(subscription_id, created_at desc);
alter table public.subscription_payments enable row level security;
create policy subscription_payments_select_own on public.subscription_payments
  for select to authenticated
  using (exists (select 1 from public.billing_subscriptions s where s.id = subscription_id and s.user_id = (select auth.uid())));
revoke all on public.subscription_payments from anon, authenticated;
grant select on public.subscription_payments to authenticated;
grant all on public.subscription_payments to service_role;

create or replace function public.process_verified_subscription_payment(
  p_merchant_reference text, p_provider_reference text, p_token text,
  p_amount_minor bigint, p_payload_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  s public.billing_subscriptions%rowtype;
  v_interval text;
  v_start timestamptz;
  v_end timestamptz;
  v_event uuid;
begin
  insert into public.payment_webhook_events(provider, provider_event_id, payload_hash, processing_status)
  values ('payfast', 'sub:' || p_provider_reference, p_payload_hash, 'processing')
  on conflict (provider, provider_event_id) do nothing
  returning id into v_event;
  if v_event is null then
    return jsonb_build_object('result', 'duplicate');
  end if;

  select * into s from public.billing_subscriptions where merchant_reference = p_merchant_reference for update;
  if not found then
    update public.payment_webhook_events set processing_status = 'failed', failure_reason = 'unknown_subscription', processed_at = now() where id = v_event;
    return jsonb_build_object('result', 'unknown_subscription');
  end if;
  if p_amount_minor <> s.amount_minor or s.currency <> 'ZAR' then
    update public.payment_webhook_events set processing_status = 'failed', failure_reason = 'amount_mismatch', processed_at = now() where id = v_event;
    return jsonb_build_object('result', 'amount_mismatch');
  end if;
  if s.provider_subscription_id is not null and p_token is not null and s.provider_subscription_id <> p_token then
    update public.payment_webhook_events set processing_status = 'failed', failure_reason = 'token_mismatch', processed_at = now() where id = v_event;
    return jsonb_build_object('result', 'token_mismatch');
  end if;

  select billing_interval into v_interval from public.subscription_plans where code = s.plan_code;
  -- Renewals extend from the end of the paid period; a first or lapsed payment starts now.
  v_start := case when s.current_period_end is not null and s.current_period_end > now() then s.current_period_end else now() end;
  v_end := v_start + case when v_interval = 'year' then interval '1 year' else interval '1 month' end;

  insert into public.subscription_payments(subscription_id, provider_reference, amount_minor, currency, period_start, period_end)
  values (s.id, p_provider_reference, p_amount_minor, s.currency, v_start, v_end);

  update public.billing_subscriptions
     set status = case when status = 'cancelled' then 'cancelled' else 'active' end,
         provider_subscription_id = coalesce(provider_subscription_id, p_token),
         current_period_start = case when current_period_end is not null and current_period_end > now() then current_period_start else v_start end,
         current_period_end = v_end,
         last_payment_at = now(),
         updated_at = now()
   where id = s.id;

  update public.payment_webhook_events set processing_status = 'processed', processed_at = now() where id = v_event;
  return jsonb_build_object('result', 'processed', 'subscription_id', s.id, 'period_end', v_end);
end;
$$;
revoke all on function public.process_verified_subscription_payment(text, text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.process_verified_subscription_payment(text, text, text, bigint, text) to service_role;

-- Cancellation keeps access until the end of the paid period (user_plan_codes
-- already honours cancelled subscriptions until current_period_end).
create or replace function public.mark_subscription_cancelled(p_subscription_id uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.billing_subscriptions
     set status = case when status = 'pending' then 'expired' else 'cancelled' end,
         cancel_at_period_end = true,
         cancelled_at = coalesce(cancelled_at, now()),
         updated_at = now()
   where id = p_subscription_id and status in ('pending','active','past_due');
$$;
revoke all on function public.mark_subscription_cancelled(uuid) from public, anon, authenticated;
grant execute on function public.mark_subscription_cancelled(uuid) to service_role;
