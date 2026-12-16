-- Learnora credit bank, community pool, Learnora Access and launch pricing.
--
-- 1. CREDIT BANK. Unused daily AI allowance is not lost: at the end of each
--    South African day the unused part is banked as credits (capped per plan,
--    each day's credits expire after the plan's bank_expiry_days). When today's
--    allowance runs out, banked credits are spent oldest-expiry first.
--    Cloudflare's own free daily neuron allocation cannot be carried over, so
--    banking is done here, per learner, in Learnora's own credit units
--    (1 credit = one request of that feature).
-- 2. COMMUNITY POOL. Anyone can donate banked credits to a pool per feature.
--    Learners on plans with pool_daily_limit can draw from it once both their
--    allowance and their bank are empty. Nothing is added to the pool
--    automatically; it holds only what people donate or operators top up.
-- 3. LEARNORA ACCESS. Need-based, free Learner Plus-level access for 12 months.
--    Learners apply with a reason category (no income documents are collected);
--    a platform administrator with access:review approves or declines.
-- 4. FAMILY COVER. Family plans now include a learner plan for a number of
--    linked (verified, active) learners.
-- 5. PRICING. Recommended launch prices (see docs/strategy/commercial-model.md).
--
-- Rollback: drop the new tables/functions, restore the previous function
-- bodies from 20261216062848_feature_entitlements.sql, and re-run its catalogue
-- values. No existing rows are deleted by this migration.

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------
alter table public.subscription_plans drop constraint if exists subscription_plans_tier_check;
alter table public.subscription_plans add constraint subscription_plans_tier_check
  check (tier in ('free','plus','pro','access','family','family_plus','starter','professional','academy','essential','growth','enterprise'));
alter table public.subscription_plans
  add column if not exists covers_linked_learner_plan text references public.subscription_plans(code),
  add column if not exists max_linked_learners integer check (max_linked_learners is null or max_linked_learners between 1 and 10),
  add column if not exists marketplace_commission_bps integer check (marketplace_commission_bps is null or marketplace_commission_bps between 0 and 5000),
  add column if not exists highlights text[] not null default '{}'::text[];
alter table public.subscription_plans add constraint subscription_plans_cover_needs_limit
  check ((covers_linked_learner_plan is null) = (max_linked_learners is null));
comment on column public.subscription_plans.marketplace_commission_bps is
  'Proposed Learnora commission on paid course sales, in basis points. Policy data only: earnings posting does not apply it yet.';

alter table public.plan_features
  add column if not exists bank_cap integer check (bank_cap is null or bank_cap > 0),
  add column if not exists bank_expiry_days integer check (bank_expiry_days is null or bank_expiry_days between 1 and 365),
  add column if not exists pool_daily_limit integer check (pool_daily_limit is null or pool_daily_limit > 0);
alter table public.plan_features add constraint plan_features_bank_requires_daily_limit
  check (bank_cap is null or (limit_period = 'day' and usage_limit is not null and bank_expiry_days is not null));

alter table public.feature_usage
  add column if not exists source text not null default 'allowance' check (source in ('allowance','bank','pool')),
  add column if not exists released_at timestamptz;
create index if not exists feature_usage_pool_draws_idx on public.feature_usage(user_id, feature_code, created_at desc) where source = 'pool';

alter table public.billing_subscriptions drop constraint if exists billing_subscriptions_provider_check;
alter table public.billing_subscriptions add constraint billing_subscriptions_provider_check
  check (provider in ('payfast','learnora_access','sponsorship'));

create table public.feature_credit_lots (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature_code text not null references public.platform_features(code),
  source text not null check (source in ('rollover','refund','grant')),
  earned_on date not null,
  expires_at timestamptz not null,
  quantity integer not null check (quantity > 0),
  remaining integer not null check (remaining >= 0 and remaining <= quantity),
  created_at timestamptz not null default now()
);
create index feature_credit_lots_open_idx on public.feature_credit_lots(user_id, feature_code, expires_at) where remaining > 0;

create table public.feature_credit_accruals (
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature_code text not null references public.platform_features(code),
  last_accrued_on date not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, feature_code)
);

create table public.credit_pools (
  feature_code text primary key references public.platform_features(code),
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

create table public.credit_pool_ledger (
  id bigint generated always as identity primary key,
  feature_code text not null references public.credit_pools(feature_code),
  user_id uuid references public.profiles(id) on delete set null,
  delta integer not null check (delta <> 0),
  reason text not null check (reason in ('donation','draw','refund','operator_topup')),
  created_at timestamptz not null default now()
);
create index credit_pool_ledger_user_idx on public.credit_pool_ledger(user_id, created_at desc);
create index credit_pool_ledger_feature_idx on public.credit_pool_ledger(feature_code, created_at desc);

create table public.access_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  reason_category text not null check (reason_category in ('cannot_afford','school_referral','ngo_referral','other')),
  statement text check (statement is null or length(statement) <= 1000),
  referrer_name text check (referrer_name is null or length(referrer_name) <= 160),
  status text not null default 'pending' check (status in ('pending','approved','declined','withdrawn')),
  decision_note text check (decision_note is null or length(decision_note) <= 1000),
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  subscription_id uuid references public.billing_subscriptions(id),
  created_at timestamptz not null default now(),
  check (status in ('pending','withdrawn') or (reviewed_by is not null and reviewed_at is not null))
);
create unique index access_applications_one_pending on public.access_applications(user_id) where status = 'pending';
create index access_applications_status_idx on public.access_applications(status, created_at);
create index access_applications_reviewer_idx on public.access_applications(reviewed_by);
create index access_applications_subscription_idx on public.access_applications(subscription_id);
create index subscription_plans_cover_idx on public.subscription_plans(covers_linked_learner_plan);
create index credit_pool_ledger_feature_fk_idx on public.credit_pool_ledger(feature_code);
create index feature_credit_lots_feature_idx on public.feature_credit_lots(feature_code);
create index feature_credit_accruals_feature_idx on public.feature_credit_accruals(feature_code);

alter table public.feature_credit_lots enable row level security;
alter table public.feature_credit_accruals enable row level security;
alter table public.credit_pools enable row level security;
alter table public.credit_pool_ledger enable row level security;
alter table public.access_applications enable row level security;

create policy feature_credit_lots_select_self on public.feature_credit_lots for select to authenticated using (user_id = (select auth.uid()));
create policy credit_pools_select_all on public.credit_pools for select to authenticated using (true);
create policy credit_pool_ledger_select_self on public.credit_pool_ledger for select to authenticated using (user_id = (select auth.uid()));
create policy access_applications_select_self on public.access_applications for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.feature_credit_lots, public.feature_credit_accruals, public.credit_pools, public.credit_pool_ledger, public.access_applications from anon, authenticated;
grant select on public.feature_credit_lots, public.credit_pools, public.credit_pool_ledger, public.access_applications to authenticated;
grant all on public.feature_credit_lots, public.feature_credit_accruals, public.credit_pools, public.credit_pool_ledger, public.access_applications to service_role;

-- ---------------------------------------------------------------------------
-- Plans that apply to a user: free role plans, own paid/granted subscriptions,
-- and learner plans included in a verified guardian's family subscription.
-- ---------------------------------------------------------------------------
create or replace function private.user_plan_codes(p_user_id uuid)
returns table (plan_code text)
language sql stable security definer set search_path = ''
as $$
  select p.code
  from public.subscription_plans p
  join public.user_roles r on r.role = p.audience and r.status = 'active'
  where r.user_id = p_user_id and p.is_default_free and p.active
  union
  select s.plan_code
  from public.billing_subscriptions s
  where s.user_id = p_user_id
    and s.status in ('active','cancelled','past_due')
    and s.current_period_end is not null
    and s.current_period_end > now()
  union
  select gp.covers_linked_learner_plan
  from public.guardian_relationships g
  join public.billing_subscriptions s
    on s.user_id = g.guardian_user_id
   and s.status in ('active','cancelled','past_due')
   and s.current_period_end is not null and s.current_period_end > now()
  join public.subscription_plans gp on gp.code = s.plan_code and gp.covers_linked_learner_plan is not null
  where g.learner_user_id = p_user_id
    and g.status = 'active'
    and (select count(*) from public.guardian_relationships g2
         where g2.guardian_user_id = g.guardian_user_id and g2.status = 'active'
           and (g2.verified_at, g2.id) < (g.verified_at, g.id)) < gp.max_linked_learners
$$;
revoke all on function private.user_plan_codes(uuid) from public, anon, authenticated;

create or replace function private.credit_bank_balance(p_user_id uuid, p_feature_code text)
returns bigint
language sql stable security definer set search_path = ''
as $$
  select coalesce(sum(l.remaining), 0)
  from public.feature_credit_lots l
  where l.user_id = p_user_id and l.feature_code = p_feature_code and l.remaining > 0 and l.expires_at > now()
$$;
revoke all on function private.credit_bank_balance(uuid, text) from public, anon, authenticated;

-- Core resolver (allowance only). Bank and pool are applied by consume_entitlement.
create or replace function private.resolve_entitlement(p_user_id uuid, p_feature_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_best record;
  v_used bigint := 0;
  v_window_start timestamptz;
  v_bank jsonb := '{}'::jsonb;
begin
  if p_user_id is null then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'authentication_required');
  end if;
  if not exists (select 1 from public.platform_features f where f.code = p_feature_code) then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'unknown_feature');
  end if;

  select pf.plan_code, pf.usage_limit, pf.limit_period, pf.bank_cap, pf.bank_expiry_days, pf.pool_daily_limit, sp.name as plan_name
    into v_best
  from public.plan_features pf
  join public.subscription_plans sp on sp.code = pf.plan_code
  where pf.feature_code = p_feature_code
    and pf.plan_code in (select u.plan_code from private.user_plan_codes(p_user_id) u)
  order by (pf.usage_limit is null) desc, pf.usage_limit desc nulls first,
           case pf.limit_period when 'month' then 0 else 1 end
  limit 1;

  if not found then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'not_in_plan',
      'upgrade_plans', coalesce((select jsonb_agg(pf.plan_code order by sp.sort_order)
        from public.plan_features pf join public.subscription_plans sp on sp.code = pf.plan_code
        where pf.feature_code = p_feature_code and sp.active and not sp.is_default_free and sp.self_serve), '[]'::jsonb));
  end if;

  if v_best.usage_limit is null then
    return jsonb_build_object('feature', p_feature_code, 'allowed', true, 'plan', v_best.plan_code,
      'plan_name', v_best.plan_name, 'limit', null, 'used', null, 'remaining', null);
  end if;

  v_window_start := case v_best.limit_period
    when 'day' then date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'
    else date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg' end;

  select coalesce(sum(u.quantity), 0) into v_used
  from public.feature_usage u
  where u.user_id = p_user_id and u.feature_code = p_feature_code
    and u.allowed and u.source = 'allowance' and u.created_at >= v_window_start;

  if v_best.bank_cap is not null then
    v_bank := jsonb_build_object('bank_cap', v_best.bank_cap, 'bank_expiry_days', v_best.bank_expiry_days,
      'banked', private.credit_bank_balance(p_user_id, p_feature_code));
  end if;
  if v_best.pool_daily_limit is not null then
    v_bank := v_bank || jsonb_build_object('pool_daily_limit', v_best.pool_daily_limit);
  end if;

  return jsonb_build_object('feature', p_feature_code,
    'allowed', v_used < v_best.usage_limit,
    'reason', case when v_used < v_best.usage_limit then null else 'limit_reached' end,
    'plan', v_best.plan_code, 'plan_name', v_best.plan_name,
    'limit', v_best.usage_limit, 'period', v_best.limit_period,
    'used', v_used, 'remaining', greatest(v_best.usage_limit - v_used, 0),
    'resets_at', case v_best.limit_period
      when 'day' then v_window_start + interval '1 day' else v_window_start + interval '1 month' end) || v_bank;
end;
$$;
revoke all on function private.resolve_entitlement(uuid, text) from public, anon, authenticated;

-- Bank yesterday's (and earlier) unused allowance. Looks back at most 30 days,
-- uses the plan the user holds now, and never exceeds the plan's bank cap.
create or replace function private.accrue_feature_credits(p_user_id uuid, p_feature_code text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_pf record;
  v_plan text;
  v_today date := (now() at time zone 'Africa/Johannesburg')::date;
  v_last date;
  v_day date;
  v_used bigint;
  v_balance bigint;
  v_add integer;
  v_total integer := 0;
begin
  v_plan := private.resolve_entitlement(p_user_id, p_feature_code)->>'plan';
  if v_plan is null then return 0; end if;
  select pf.usage_limit, pf.bank_cap, pf.bank_expiry_days into v_pf
  from public.plan_features pf where pf.plan_code = v_plan and pf.feature_code = p_feature_code;
  if not found or v_pf.bank_cap is null then return 0; end if;

  insert into public.feature_credit_accruals(user_id, feature_code, last_accrued_on)
  values (p_user_id, p_feature_code, v_today - 1)
  on conflict (user_id, feature_code) do nothing;
  select a.last_accrued_on into v_last from public.feature_credit_accruals a
  where a.user_id = p_user_id and a.feature_code = p_feature_code for update;

  v_day := greatest(v_last + 1, v_today - 30);
  while v_day < v_today loop
    select coalesce(sum(u.quantity), 0) into v_used
    from public.feature_usage u
    where u.user_id = p_user_id and u.feature_code = p_feature_code and u.allowed and u.source = 'allowance'
      and u.created_at >= (v_day::timestamp at time zone 'Africa/Johannesburg')
      and u.created_at < ((v_day + 1)::timestamp at time zone 'Africa/Johannesburg');
    v_balance := private.credit_bank_balance(p_user_id, p_feature_code);
    v_add := least(greatest(v_pf.usage_limit - v_used, 0), greatest(v_pf.bank_cap - v_balance, 0))::integer;
    if v_add > 0 and ((v_day + 1 + v_pf.bank_expiry_days)::timestamp at time zone 'Africa/Johannesburg') > now() then
      insert into public.feature_credit_lots(user_id, feature_code, source, earned_on, expires_at, quantity, remaining)
      values (p_user_id, p_feature_code, 'rollover', v_day,
              (v_day + 1 + v_pf.bank_expiry_days)::timestamp at time zone 'Africa/Johannesburg', v_add, v_add);
      v_total := v_total + v_add;
    end if;
    v_day := v_day + 1;
  end loop;

  update public.feature_credit_accruals
     set last_accrued_on = greatest(last_accrued_on, v_today - 1), updated_at = now()
   where user_id = p_user_id and feature_code = p_feature_code;
  return v_total;
end;
$$;
revoke all on function private.accrue_feature_credits(uuid, text) from public, anon, authenticated;

-- Spend banked credits, soonest-expiring first. Returns how many were spent.
create or replace function private.spend_banked_credits(p_user_id uuid, p_feature_code text, p_quantity integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_lot record;
  v_left integer := p_quantity;
  v_take integer;
begin
  for v_lot in
    select l.id, l.remaining from public.feature_credit_lots l
    where l.user_id = p_user_id and l.feature_code = p_feature_code and l.remaining > 0 and l.expires_at > now()
    order by l.expires_at, l.id
    for update
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_lot.remaining);
    update public.feature_credit_lots set remaining = remaining - v_take where id = v_lot.id;
    v_left := v_left - v_take;
  end loop;
  return p_quantity - v_left;
end;
$$;
revoke all on function private.spend_banked_credits(uuid, text, integer) from public, anon, authenticated;

-- Atomic check-and-record, for Edge Functions running as service role.
-- Order: today's allowance, then banked credits, then the community pool.
create or replace function public.consume_entitlement(
  p_user_id uuid, p_feature_code text, p_quantity integer default 1, p_context jsonb default '{}'::jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_result jsonb;
  v_allowed boolean;
  v_source text := 'allowance';
  v_usage_id bigint;
  v_pool_used bigint;
begin
  if coalesce(auth.role(), '') <> 'service_role' and session_user <> 'postgres' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 10000 then
    raise exception 'Invalid quantity' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text || ':' || p_feature_code, 0));
  v_result := private.resolve_entitlement(p_user_id, p_feature_code);
  v_allowed := coalesce((v_result->>'allowed')::boolean, false)
    and (v_result->>'remaining' is null or (v_result->>'remaining')::bigint >= p_quantity);

  if not v_allowed and (v_result->>'reason') is not distinct from 'limit_reached' or
     (not v_allowed and v_result ? 'remaining' and (v_result->>'remaining')::bigint < p_quantity) then
    -- 1) banked credits
    if v_result ? 'bank_cap' then
      perform private.accrue_feature_credits(p_user_id, p_feature_code);
      if private.credit_bank_balance(p_user_id, p_feature_code) >= p_quantity then
        perform private.spend_banked_credits(p_user_id, p_feature_code, p_quantity);
        v_allowed := true; v_source := 'bank';
      end if;
    end if;
    -- 2) community pool
    if not v_allowed and v_result ? 'pool_daily_limit' then
      select coalesce(sum(u.quantity), 0) into v_pool_used from public.feature_usage u
      where u.user_id = p_user_id and u.feature_code = p_feature_code and u.allowed and u.source = 'pool'
        and u.created_at >= date_trunc('day', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
      if v_pool_used + p_quantity <= (v_result->>'pool_daily_limit')::bigint then
        update public.credit_pools set balance = balance - p_quantity, updated_at = now()
         where feature_code = p_feature_code and balance >= p_quantity;
        if found then
          insert into public.credit_pool_ledger(feature_code, user_id, delta, reason) values (p_feature_code, p_user_id, -p_quantity, 'draw');
          v_allowed := true; v_source := 'pool';
        end if;
      end if;
    end if;
  end if;

  if (v_result->>'reason') is distinct from 'unknown_feature' and (v_result->>'reason') is distinct from 'authentication_required' then
    insert into public.feature_usage(user_id, feature_code, quantity, allowed, plan_code, context, source)
    values (p_user_id, p_feature_code, p_quantity, v_allowed, v_result->>'plan', coalesce(p_context, '{}'::jsonb), v_source)
    returning id into v_usage_id;
  end if;

  return v_result || jsonb_build_object('allowed', v_allowed, 'source', v_source, 'usage_id', v_usage_id,
    'reason', case when v_allowed then null else coalesce(v_result->>'reason', 'limit_reached') end,
    'banked', case when v_result ? 'bank_cap' then private.credit_bank_balance(p_user_id, p_feature_code) else null end);
end;
$$;
revoke all on function public.consume_entitlement(uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.consume_entitlement(uuid, text, integer, jsonb) to service_role;

-- Give back a recorded use (e.g. the AI provider failed). Returns credits to
-- wherever they came from. Service role only. Idempotent.
create or replace function public.release_entitlement_usage(p_usage_id bigint, p_reason text default 'released')
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row record;
  v_expiry integer;
begin
  if coalesce(auth.role(), '') <> 'service_role' and session_user <> 'postgres' then
    raise exception 'Service role required' using errcode = '42501';
  end if;
  select * into v_row from public.feature_usage where id = p_usage_id for update;
  if not found then return jsonb_build_object('released', false, 'reason', 'not_found'); end if;
  if not v_row.allowed or v_row.released_at is not null then return jsonb_build_object('released', false, 'reason', 'already_released'); end if;
  update public.feature_usage
     set allowed = false, released_at = now(), context = context || jsonb_build_object('released', left(coalesce(p_reason,'released'), 60))
   where id = p_usage_id;
  if v_row.source = 'bank' then
    select coalesce(max(pf.bank_expiry_days), 7) into v_expiry from public.plan_features pf
    where pf.plan_code = v_row.plan_code and pf.feature_code = v_row.feature_code;
    insert into public.feature_credit_lots(user_id, feature_code, source, earned_on, expires_at, quantity, remaining)
    values (v_row.user_id, v_row.feature_code, 'refund', (now() at time zone 'Africa/Johannesburg')::date,
            now() + make_interval(days => v_expiry), v_row.quantity, v_row.quantity);
  elsif v_row.source = 'pool' then
    update public.credit_pools set balance = balance + v_row.quantity, updated_at = now() where feature_code = v_row.feature_code;
    insert into public.credit_pool_ledger(feature_code, user_id, delta, reason) values (v_row.feature_code, v_row.user_id, v_row.quantity, 'refund');
  end if;
  return jsonb_build_object('released', true, 'source', v_row.source);
end;
$$;
revoke all on function public.release_entitlement_usage(bigint, text) from public, anon, authenticated;
grant execute on function public.release_entitlement_usage(bigint, text) to service_role;

-- ---------------------------------------------------------------------------
-- Signed-in user: credit bank and donations
-- ---------------------------------------------------------------------------
create or replace function public.my_credit_bank()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_feature record;
  v_out jsonb := '[]'::jsonb;
  v_r jsonb;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  for v_feature in
    select distinct f.code, f.name from public.platform_features f
    join public.plan_features pf on pf.feature_code = f.code and (pf.bank_cap is not null or pf.pool_daily_limit is not null)
    where pf.plan_code in (select u.plan_code from private.user_plan_codes(v_uid) u)
    order by f.code
  loop
    perform private.accrue_feature_credits(v_uid, v_feature.code);
    v_r := private.resolve_entitlement(v_uid, v_feature.code);
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'feature', v_feature.code, 'name', v_feature.name,
      'plan_name', v_r->>'plan_name', 'daily_limit', v_r->'limit', 'remaining_today', v_r->'remaining',
      'banked', private.credit_bank_balance(v_uid, v_feature.code),
      'bank_cap', v_r->'bank_cap', 'bank_expiry_days', v_r->'bank_expiry_days',
      'expiring_within_7_days', (select coalesce(sum(l.remaining), 0) from public.feature_credit_lots l
         where l.user_id = v_uid and l.feature_code = v_feature.code and l.remaining > 0
           and l.expires_at > now() and l.expires_at <= now() + interval '7 days'),
      'next_expiry', (select min(l.expires_at) from public.feature_credit_lots l
         where l.user_id = v_uid and l.feature_code = v_feature.code and l.remaining > 0 and l.expires_at > now()),
      'pool_balance', (select p.balance from public.credit_pools p where p.feature_code = v_feature.code),
      'pool_daily_limit', v_r->'pool_daily_limit',
      'donated_total', (select coalesce(sum(g.delta), 0) from public.credit_pool_ledger g
         where g.user_id = v_uid and g.feature_code = v_feature.code and g.reason = 'donation')));
  end loop;
  return jsonb_build_object('features', v_out,
    'note', 'Unused daily AI allowance is banked each night (South African time), up to your plan''s cap. Each day''s credits expire after the number of days shown.');
end;
$$;
revoke all on function public.my_credit_bank() from public, anon;
grant execute on function public.my_credit_bank() to authenticated;

create or replace function public.donate_banked_credits(p_feature_code text, p_quantity integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_spent integer;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000 then raise exception 'Choose between 1 and 1000 credits' using errcode = '22023'; end if;
  if not exists (select 1 from public.credit_pools p where p.feature_code = p_feature_code) then
    raise exception 'This feature has no community pool' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_feature_code, 0));
  perform private.accrue_feature_credits(v_uid, p_feature_code);
  if private.credit_bank_balance(v_uid, p_feature_code) < p_quantity then
    return jsonb_build_object('donated', 0, 'reason', 'not_enough_banked', 'banked', private.credit_bank_balance(v_uid, p_feature_code));
  end if;
  v_spent := private.spend_banked_credits(v_uid, p_feature_code, p_quantity);
  update public.credit_pools set balance = balance + v_spent, updated_at = now() where feature_code = p_feature_code;
  insert into public.credit_pool_ledger(feature_code, user_id, delta, reason) values (p_feature_code, v_uid, v_spent, 'donation');
  return jsonb_build_object('donated', v_spent, 'banked', private.credit_bank_balance(v_uid, p_feature_code),
    'pool_balance', (select p.balance from public.credit_pools p where p.feature_code = p_feature_code));
end;
$$;
revoke all on function public.donate_banked_credits(text, integer) from public, anon;
grant execute on function public.donate_banked_credits(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Platform permissions (owner has every permission)
-- ---------------------------------------------------------------------------
create or replace function private.has_platform_permission(p_user_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.platform_administrators a
                 where a.user_id = p_user_id and a.status = 'active'
                   and (a.role = 'platform_owner' or p_permission = any(a.permissions)))
$$;
revoke all on function private.has_platform_permission(uuid, text) from public, anon, authenticated;

create or replace function public.topup_credit_pool(p_feature_code text, p_quantity integer)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.has_platform_permission(auth.uid(), 'finance:credit_pool') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000000 then raise exception 'Invalid quantity' using errcode = '22023'; end if;
  update public.credit_pools set balance = balance + p_quantity, updated_at = now() where feature_code = p_feature_code;
  if not found then raise exception 'Unknown pool' using errcode = '22023'; end if;
  insert into public.credit_pool_ledger(feature_code, user_id, delta, reason) values (p_feature_code, auth.uid(), p_quantity, 'operator_topup');
  return jsonb_build_object('pool_balance', (select balance from public.credit_pools where feature_code = p_feature_code));
end;
$$;
revoke all on function public.topup_credit_pool(text, integer) from public, anon;
grant execute on function public.topup_credit_pool(text, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Learnora Access (need-based free access)
-- ---------------------------------------------------------------------------
create or replace function public.apply_for_learnora_access(p_reason_category text, p_statement text default null, p_referrer_name text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if not exists (select 1 from public.user_roles r where r.user_id = v_uid and r.role = 'learner' and r.status = 'active') then
    raise exception 'Learnora Access is for learner accounts' using errcode = '42501';
  end if;
  if exists (select 1 from public.billing_subscriptions s where s.user_id = v_uid and s.provider = 'learnora_access'
             and s.status = 'active' and s.current_period_end > now()) then
    return jsonb_build_object('result', 'already_active');
  end if;
  if exists (select 1 from public.access_applications a where a.user_id = v_uid and a.status = 'pending') then
    return jsonb_build_object('result', 'already_pending');
  end if;
  insert into public.access_applications(user_id, reason_category, statement, referrer_name)
  values (v_uid, p_reason_category, nullif(btrim(p_statement), ''), nullif(btrim(p_referrer_name), ''))
  returning id into v_id;
  return jsonb_build_object('result', 'submitted', 'id', v_id);
end;
$$;
revoke all on function public.apply_for_learnora_access(text, text, text) from public, anon;
grant execute on function public.apply_for_learnora_access(text, text, text) to authenticated;

create or replace function public.withdraw_access_application(p_id uuid)
returns boolean
language sql volatile security definer set search_path = ''
as $$
  update public.access_applications set status = 'withdrawn'
  where id = p_id and user_id = auth.uid() and status = 'pending'
  returning true;
$$;
revoke all on function public.withdraw_access_application(uuid) from public, anon;
grant execute on function public.withdraw_access_application(uuid) to authenticated;

create or replace function public.list_access_applications(p_status text default 'pending')
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_platform_permission(auth.uid(), 'access:review') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.id, 'user_id', a.user_id, 'display_name', p.display_name, 'reason_category', a.reason_category,
      'statement', a.statement, 'referrer_name', a.referrer_name, 'status', a.status,
      'created_at', a.created_at, 'reviewed_at', a.reviewed_at, 'decision_note', a.decision_note) order by a.created_at)
    from public.access_applications a join public.profiles p on p.id = a.user_id
    where a.status = coalesce(p_status, a.status)), '[]'::jsonb);
end;
$$;
revoke all on function public.list_access_applications(text) from public, anon;
grant execute on function public.list_access_applications(text) to authenticated;

create or replace function public.review_access_application(p_id uuid, p_decision text, p_note text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_app record;
  v_sub uuid;
begin
  if not private.has_platform_permission(auth.uid(), 'access:review') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_decision not in ('approved','declined') then raise exception 'Decision must be approved or declined' using errcode = '22023'; end if;
  select * into v_app from public.access_applications where id = p_id for update;
  if not found or v_app.status <> 'pending' then return jsonb_build_object('result', 'not_pending'); end if;
  if p_decision = 'approved' then
    insert into public.billing_subscriptions(user_id, plan_code, provider, status, amount_minor, currency,
      current_period_start, current_period_end, merchant_reference)
    values (v_app.user_id, 'learner_access', 'learnora_access', 'active', 0, 'ZAR', now(), now() + interval '12 months', 'access:' || v_app.id)
    returning id into v_sub;
  end if;
  update public.access_applications
     set status = p_decision, decision_note = nullif(btrim(p_note), ''), reviewed_by = auth.uid(), reviewed_at = now(), subscription_id = v_sub
   where id = p_id;
  return jsonb_build_object('result', p_decision, 'subscription_id', v_sub);
end;
$$;
revoke all on function public.review_access_application(uuid, text, text) from public, anon;
grant execute on function public.review_access_application(uuid, text, text) to authenticated;

-- AI usage and estimated Workers AI cost per day, for operators. Neuron rates
-- are for @cf/meta/llama-3.3-70b-instruct-fp8-fast (26 668 neurons per million
-- input tokens, 204 805 per million output tokens; 10 000 free neurons per day;
-- USD 0.011 per 1 000 neurons thereafter) as published by Cloudflare in 2026.
create or replace function public.platform_ai_usage_summary(p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_platform_permission(auth.uid(), 'platform:dashboard') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(row_to_json(d) order by d.day desc) from (
    select (a.created_at at time zone 'UTC')::date as day,
           count(*) filter (where a.outcome = 'success') as requests,
           sum(a.input_tokens) as input_tokens, sum(a.output_tokens) as output_tokens,
           round(sum(a.input_tokens) * 0.026668 + sum(a.output_tokens) * 0.204805) as estimated_neurons,
           round(greatest(sum(a.input_tokens) * 0.026668 + sum(a.output_tokens) * 0.204805 - 10000, 0) * 0.011 / 1000, 4) as estimated_usd_after_free_allocation
    from public.ai_activity a
    where a.provider = 'workers_ai' and a.created_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365))
    group by 1) d), '[]'::jsonb);
end;
$$;
revoke all on function public.platform_ai_usage_summary(integer) from public, anon;
grant execute on function public.platform_ai_usage_summary(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Recommended launch catalogue (ZAR, VAT-inclusive targets; owner to review)
-- ---------------------------------------------------------------------------
insert into public.subscription_plans(code,audience,tier,name,description,billing_interval,amount_minor,is_default_free,self_serve,sort_order) values
 ('learner_access','learner','access','Learnora Access','Free Learner Plus for learners who cannot pay. Apply in the app; renewable yearly.','year',0,false,false,15),
 ('parent_family_annual','parent_guardian','family','Family (annual)','Family billed yearly (2 months free).','year',89000,false,true,21),
 ('parent_family_plus_annual','parent_guardian','family_plus','Family Plus (annual)','Family Plus billed yearly (2 months free).','year',169000,false,true,31),
 ('educator_professional_annual','educator','professional','Educator Professional (annual)','Educator Professional billed yearly (2 months free).','year',149000,false,true,21),
 ('educator_academy_annual','educator','academy','Educator Academy (annual)','Educator Academy billed yearly (2 months free).','year',399000,false,true,31)
on conflict (code) do nothing;

update public.subscription_plans set amount_minor = v.amount, description = v.descr, name = v.nm,
  tier = coalesce(v.tier, public.subscription_plans.tier), covers_linked_learner_plan = v.covers, max_linked_learners = v.maxl,
  marketplace_commission_bps = v.bps, highlights = v.hl
from (values
 ('learner_free',0,'Learner Free','Every lesson you enrol in, assessments, live classes and daily AI help, free for good.',null::text,null::text,null::int,null::int,
   array['10 AI tutor messages a day','Unused AI help is banked for later','Free courses, lessons and assessments','Join your live classes']),
 ('learner_access',0,'Learnora Access','Everything in Learner Plus at no cost for learners who cannot pay.',null,null,null,null,
   array['Learner Plus features, free for 12 months','Simple application, no income documents','Renewable each year']),
 ('learner_plus_monthly',5900,'Learner Plus','More AI help, exam preparation and a study planner.',null,null,null,null,
   array['40 AI tutor messages a day, banked when unused','15 practice sets a day','Exam preparation','8 study plans a month']),
 ('learner_plus_annual',59000,'Learner Plus (annual)','Learner Plus billed yearly (2 months free).',null,null,null,null,
   array['Everything in Learner Plus','2 months free']),
 ('learner_pro_monthly',11900,'Learner Pro','The highest AI limits, unlimited study plans and advanced analytics.',null,null,null,null,
   array['120 AI tutor messages a day, banked when unused','50 practice sets a day','Unlimited study plans','Advanced learning analytics']),
 ('learner_pro_annual',119000,'Learner Pro (annual)','Learner Pro billed yearly (2 months free).',null,null,null,null,
   array['Everything in Learner Pro','2 months free']),
 ('parent_free',0,'Parent Free','See linked learners'' progress and get notifications.',null,null,null,null,
   array['Linked-learner overview','Notifications','Join live classes as an observer where allowed']),
 ('parent_family_monthly',8900,'Family','Academic insights, plus Learner Plus for up to 3 linked children.',null,'learner_plus_monthly',3,null,
   array['Learner Plus for up to 3 linked children','Academic insights and progress reports']),
 ('parent_family_annual',89000,'Family (annual)','Family billed yearly (2 months free).',null,'learner_plus_monthly',3,null,
   array['Everything in Family','2 months free']),
 ('parent_family_plus_monthly',16900,'Family Plus','Everything in Family plus explained risk alerts, and Learner Pro for up to 4 linked children.',null,'learner_pro_monthly',4,null,
   array['Learner Pro for up to 4 linked children','Explained academic risk alerts','Academic insights']),
 ('parent_family_plus_annual',169000,'Family Plus (annual)','Family Plus billed yearly (2 months free).',null,'learner_pro_monthly',4,null,
   array['Everything in Family Plus','2 months free']),
 ('educator_starter',0,'Educator Starter','Teach classes and sell courses with core tools.',null,null,null,2000,
   array['Host 4 live classes a month','5 AI teaching requests a day, banked when unused','Sell courses (20% Learnora commission)']),
 ('educator_professional_monthly',14900,'Educator Professional','More live classes, the AI teaching assistant and lower commission.',null,null,null,1000,
   array['Host 20 live classes a month','30 AI teaching requests a day, banked when unused','10% commission on course sales']),
 ('educator_professional_annual',149000,'Educator Professional (annual)','Educator Professional billed yearly (2 months free).',null,null,null,1000,
   array['Everything in Educator Professional','2 months free']),
 ('educator_academy_monthly',39900,'Educator Academy','For teams and academies: high limits, analytics and the lowest commission.',null,null,null,500,
   array['Host 80 live classes a month','80 AI teaching requests a day, banked when unused','5% commission on course sales']),
 ('educator_academy_annual',399000,'Educator Academy (annual)','Educator Academy billed yearly (2 months free).',null,null,null,500,
   array['Everything in Educator Academy','2 months free']),
 ('institution_essential',0,'Institution Essential','Core institution management for any school, free.',null,null,null,null,
   array['Classes, memberships and course allocation','Aggregate class reports']),
 ('institution_professional_monthly',195000,'Institution Growth','Analytics and unlimited live classes for up to 150 learners (about R13 per learner). Invoiced.','growth',null,null,null,
   array['Up to 150 learners','Cross-class analytics','Unlimited live classes']),
 ('institution_enterprise',0,'Institution Enterprise','Integrations, governance and custom terms for districts and networks. Quoted.',null,null,null,null,
   array['Integrations and governance','Custom terms'])
) as v(code,amount,nm,descr,tier,covers,maxl,bps,hl)
where public.subscription_plans.code = v.code;

-- Educators may sell on every plan (commission falls as the plan rises).
insert into public.plan_features(plan_code,feature_code,usage_limit,limit_period)
values ('educator_starter','educator.course.publish_paid',null,null)
on conflict (plan_code, feature_code) do nothing;

-- Learner Access and the new annual plans copy their monthly equivalents.
insert into public.plan_features(plan_code,feature_code,usage_limit,limit_period)
select v.dst, pf.feature_code, pf.usage_limit, pf.limit_period
from (values ('learner_access','learner_plus_monthly'),('parent_family_annual','parent_family_monthly'),
             ('parent_family_plus_annual','parent_family_plus_monthly'),
             ('educator_professional_annual','educator_professional_monthly'),
             ('educator_academy_annual','educator_academy_monthly')) v(dst, src)
join public.plan_features pf on pf.plan_code = v.src
on conflict (plan_code, feature_code) do nothing;

-- New limits, bank caps (3 days of allowance, 30-day expiry) and pool access.
update public.plan_features pf set usage_limit = v.lim, limit_period = v.period, bank_cap = v.cap,
  bank_expiry_days = case when v.cap is null then null else 30 end, pool_daily_limit = v.pool
from (values
 ('learner_free','ai.tutor.message',10,'day',30,5),
 ('learner_free','ai.practice.generate',3,'day',9,2),
 ('learner_free','ai.study_plan.generate',1,'month',null,null),
 ('learner_access','ai.tutor.message',40,'day',120,null),
 ('learner_access','ai.practice.generate',15,'day',45,null),
 ('learner_plus_monthly','ai.tutor.message',40,'day',120,null),
 ('learner_plus_monthly','ai.practice.generate',15,'day',45,null),
 ('learner_plus_annual','ai.tutor.message',40,'day',120,null),
 ('learner_plus_annual','ai.practice.generate',15,'day',45,null),
 ('learner_pro_monthly','ai.tutor.message',120,'day',360,null),
 ('learner_pro_monthly','ai.practice.generate',50,'day',150,null),
 ('learner_pro_annual','ai.tutor.message',120,'day',360,null),
 ('learner_pro_annual','ai.practice.generate',50,'day',150,null),
 ('educator_starter','ai.teacher.assistant',5,'day',15,null),
 ('educator_starter','live.session.host',4,'month',null,null),
 ('educator_professional_monthly','ai.teacher.assistant',30,'day',90,null),
 ('educator_professional_monthly','live.session.host',20,'month',null,null),
 ('educator_professional_annual','ai.teacher.assistant',30,'day',90,null),
 ('educator_professional_annual','live.session.host',20,'month',null,null),
 ('educator_academy_monthly','ai.teacher.assistant',80,'day',240,null),
 ('educator_academy_monthly','live.session.host',80,'month',null,null),
 ('educator_academy_annual','ai.teacher.assistant',80,'day',240,null),
 ('educator_academy_annual','live.session.host',80,'month',null,null)
) as v(plan, feature, lim, period, cap, pool)
where pf.plan_code = v.plan and pf.feature_code = v.feature;

insert into public.credit_pools(feature_code) values ('ai.tutor.message'), ('ai.practice.generate')
on conflict (feature_code) do nothing;
