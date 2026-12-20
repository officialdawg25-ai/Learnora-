-- Learnora feature entitlement engine.
--
-- Every paid or metered capability has a feature code. A user's entitlement is
-- the union of (a) the free plan for each of their active roles and (b) any
-- active, unexpired paid subscription. Checks run server-side only:
--   * public.check_entitlement(feature)             -- read-only, for the UI
--   * public.consume_entitlement(user, feature, n)  -- service role only, atomic
-- Usage is recorded in feature_usage, which doubles as the audit trail.
--
-- Purchased course enrolments are NOT governed here: a lapsed subscription never
-- removes access to content a learner bought (see enrolments).

create table public.subscription_plans (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{2,40}$'),
  audience text not null check (audience in ('learner','parent_guardian','educator','institution')),
  tier text not null check (tier in ('free','plus','pro','family','family_plus','starter','professional','academy','essential','enterprise')),
  name text not null,
  description text not null default '',
  billing_interval text check (billing_interval in ('month','year')),
  amount_minor bigint not null default 0 check (amount_minor >= 0),
  currency char(3) not null default 'ZAR',
  is_default_free boolean not null default false,
  self_serve boolean not null default true,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((is_default_free and amount_minor = 0 and billing_interval is null) or not is_default_free),
  check (amount_minor = 0 or billing_interval is not null)
);
create unique index subscription_plans_one_default_free_per_audience
  on public.subscription_plans(audience) where is_default_free;

create table public.platform_features (
  code text primary key check (code ~ '^[a-z][a-z0-9_.]{2,60}$'),
  audience text not null check (audience in ('learner','parent_guardian','educator','institution','any')),
  name text not null,
  description text not null default '',
  unit text not null default 'use',
  created_at timestamptz not null default now()
);

create table public.plan_features (
  plan_code text not null references public.subscription_plans(code) on delete cascade,
  feature_code text not null references public.platform_features(code) on delete cascade,
  usage_limit integer check (usage_limit is null or usage_limit >= 0),
  limit_period text check (limit_period in ('day','month')),
  primary key (plan_code, feature_code),
  check ((usage_limit is null) = (limit_period is null))
);
create index plan_features_feature_idx on public.plan_features(feature_code);

create table public.feature_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature_code text not null references public.platform_features(code),
  quantity integer not null default 1 check (quantity > 0),
  allowed boolean not null,
  plan_code text references public.subscription_plans(code),
  context jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index feature_usage_user_feature_time_idx on public.feature_usage(user_id, feature_code, created_at desc);
create index feature_usage_plan_idx on public.feature_usage(plan_code);

alter table public.billing_subscriptions
  add constraint billing_subscriptions_plan_code_fkey
  foreign key (plan_code) references public.subscription_plans(code) not valid;
alter table public.billing_subscriptions
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists cancelled_at timestamptz,
  add column if not exists last_payment_at timestamptz,
  add column if not exists merchant_reference text unique;
create index if not exists billing_subscriptions_user_status_idx on public.billing_subscriptions(user_id, status);

create trigger subscription_plans_set_updated_at before update on public.subscription_plans
  for each row execute function private.set_updated_at();

alter table public.subscription_plans enable row level security;
alter table public.platform_features enable row level security;
alter table public.plan_features enable row level security;
alter table public.feature_usage enable row level security;

create policy subscription_plans_select_active on public.subscription_plans
  for select to anon, authenticated using (active);
create policy platform_features_select_all on public.platform_features
  for select to anon, authenticated using (true);
create policy plan_features_select_active_plans on public.plan_features
  for select to anon, authenticated
  using (exists (select 1 from public.subscription_plans p where p.code = plan_code and p.active));
create policy feature_usage_select_self on public.feature_usage
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.subscription_plans, public.platform_features, public.plan_features, public.feature_usage from anon, authenticated;
grant select on public.subscription_plans, public.platform_features, public.plan_features to anon, authenticated;
grant select on public.feature_usage to authenticated;
grant all on public.subscription_plans, public.platform_features, public.plan_features, public.feature_usage to service_role;

-- Plans that currently apply to a user: default free plans for active roles,
-- plus paid subscriptions that are active (or cancelled but still inside the
-- paid period) and not past their period end.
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
    and s.current_period_end > now()  -- no grace period: paid access ends at period end
$$;
revoke all on function private.user_plan_codes(uuid) from public, anon, authenticated;

-- Core resolver. Picks the most generous applicable plan for the feature.
create or replace function private.resolve_entitlement(p_user_id uuid, p_feature_code text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_best record;
  v_used bigint := 0;
  v_window_start timestamptz;
begin
  if p_user_id is null then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'authentication_required');
  end if;
  if not exists (select 1 from public.platform_features f where f.code = p_feature_code) then
    return jsonb_build_object('feature', p_feature_code, 'allowed', false, 'reason', 'unknown_feature');
  end if;

  select pf.plan_code, pf.usage_limit, pf.limit_period, sp.name as plan_name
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
        where pf.feature_code = p_feature_code and sp.active and not sp.is_default_free), '[]'::jsonb));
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
    and u.allowed and u.created_at >= v_window_start;

  return jsonb_build_object('feature', p_feature_code,
    'allowed', v_used < v_best.usage_limit,
    'reason', case when v_used < v_best.usage_limit then null else 'limit_reached' end,
    'plan', v_best.plan_code, 'plan_name', v_best.plan_name,
    'limit', v_best.usage_limit, 'period', v_best.limit_period,
    'used', v_used, 'remaining', greatest(v_best.usage_limit - v_used, 0),
    'resets_at', case v_best.limit_period
      when 'day' then v_window_start + interval '1 day' else v_window_start + interval '1 month' end);
end;
$$;
revoke all on function private.resolve_entitlement(uuid, text) from public, anon, authenticated;

-- UI-facing, read-only check for the signed-in user.
create or replace function public.check_entitlement(p_feature_code text)
returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.resolve_entitlement(auth.uid(), p_feature_code); $$;
revoke all on function public.check_entitlement(text) from public, anon;
grant execute on function public.check_entitlement(text) to authenticated;

-- All entitlements for the signed-in user (for plan/usage screens).
create or replace function public.my_entitlements()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'plans', coalesce((select jsonb_agg(u.plan_code) from private.user_plan_codes(auth.uid()) u), '[]'::jsonb),
    'features', coalesce((select jsonb_object_agg(f.code, private.resolve_entitlement(auth.uid(), f.code))
                          from public.platform_features f), '{}'::jsonb))
  where auth.uid() is not null;
$$;
revoke all on function public.my_entitlements() from public, anon;
grant execute on function public.my_entitlements() to authenticated;

-- Atomic check-and-record, for Edge Functions running as service role.
create or replace function public.consume_entitlement(
  p_user_id uuid, p_feature_code text, p_quantity integer default 1, p_context jsonb default '{}'::jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_result jsonb;
  v_allowed boolean;
begin
  -- Executable only by service_role (see grants); session_user check also
  -- allows trusted operator sessions such as migrations and CI tests.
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
  if (v_result->>'reason') is distinct from 'unknown_feature' and (v_result->>'reason') is distinct from 'authentication_required' then
    insert into public.feature_usage(user_id, feature_code, quantity, allowed, plan_code, context)
    values (p_user_id, p_feature_code, p_quantity, v_allowed, v_result->>'plan', coalesce(p_context, '{}'::jsonb));
  end if;
  return v_result || jsonb_build_object('allowed', v_allowed,
    'reason', case when v_allowed then null else coalesce(v_result->>'reason', 'limit_reached') end);
end;
$$;
revoke all on function public.consume_entitlement(uuid, text, integer, jsonb) from public, anon, authenticated;
grant execute on function public.consume_entitlement(uuid, text, integer, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- Catalogue. Prices are PROPOSED launch prices (see docs/strategy/commercial-model.md)
-- and are data, not code: change them here or via the service role.
-- ---------------------------------------------------------------------------
insert into public.subscription_plans(code,audience,tier,name,description,billing_interval,amount_minor,is_default_free,self_serve,sort_order) values
 ('learner_free','learner','free','Learner Free','Core lessons, enrolled courses, limited AI help.',null,0,true,true,10),
 ('learner_plus_monthly','learner','plus','Learner Plus','Study planner, exam preparation and more AI help.','month',7900,false,true,20),
 ('learner_plus_annual','learner','plus','Learner Plus (annual)','Learner Plus billed yearly (2 months free).','year',79000,false,true,21),
 ('learner_pro_monthly','learner','pro','Learner Pro','Unlimited study plans, advanced analytics, highest AI limits.','month',14900,false,true,30),
 ('learner_pro_annual','learner','pro','Learner Pro (annual)','Learner Pro billed yearly (2 months free).','year',149000,false,true,31),
 ('parent_free','parent_guardian','free','Parent Free','Linked-learner overview and notifications.',null,0,true,true,10),
 ('parent_family_monthly','parent_guardian','family','Family','Academic insights, progress reports and family controls.','month',9900,false,true,20),
 ('parent_family_plus_monthly','parent_guardian','family_plus','Family Plus','Everything in Family plus risk alerts and intervention plans.','month',17900,false,true,30),
 ('educator_starter','educator','starter','Educator Starter','Teach classes with core tools.',null,0,true,true,10),
 ('educator_professional_monthly','educator','professional','Educator Professional','Paid courses, more live classes, AI teaching assistant.','month',19900,false,true,20),
 ('educator_academy_monthly','educator','academy','Educator Academy','Unlimited live classes, analytics and team academy tools.','month',44900,false,true,30),
 ('institution_essential','institution','essential','Institution Essential','Core institution management.',null,0,true,true,10),
 ('institution_professional_monthly','institution','professional','Institution Professional','Expanded academic operations and analytics.','month',650000,false,false,20),
 ('institution_enterprise','institution','enterprise','Institution Enterprise','Integrations, governance and custom terms. Quoted.',null,0,false,false,30);

insert into public.platform_features(code,audience,name,description,unit) values
 ('ai.tutor.message','learner','AI learning companion','A message to the AI learning companion.','message'),
 ('ai.practice.generate','learner','AI practice questions','Generate a set of practice questions.','set'),
 ('ai.study_plan.generate','learner','AI study plan','Generate or regenerate a personal study plan.','plan'),
 ('learning.exam_prep','learner','Examination preparation','Timed practice examinations and weak-topic review.','access'),
 ('learning.analytics.advanced','learner','Advanced learning analytics','Detailed mastery trends and retention analysis.','access'),
 ('parent.insights','parent_guardian','Academic insights','Trend reports and subject insights for linked learners.','access'),
 ('parent.risk_alerts','parent_guardian','Academic risk alerts','Explained early warnings with intervention suggestions.','access'),
 ('ai.teacher.assistant','educator','AI teaching assistant','Lesson plans, rubrics and differentiated materials.','request'),
 ('educator.course.publish_paid','educator','Publish paid courses','Sell courses through the Learnora marketplace.','access'),
 ('live.session.host','educator','Host live classes','Start a live video class.','session'),
 ('live.session.join','any','Join live classes','Join a live class you are a member of.','session'),
 ('institution.analytics','institution','Institution analytics','Cross-class academic reporting.','access');

insert into public.plan_features(plan_code,feature_code,usage_limit,limit_period) values
 -- learners
 ('learner_free','ai.tutor.message',15,'day'),
 ('learner_free','ai.practice.generate',3,'day'),
 ('learner_free','ai.study_plan.generate',1,'month'),
 ('learner_free','live.session.join',null,null),
 ('learner_plus_monthly','ai.tutor.message',60,'day'),
 ('learner_plus_monthly','ai.practice.generate',20,'day'),
 ('learner_plus_monthly','ai.study_plan.generate',8,'month'),
 ('learner_plus_monthly','learning.exam_prep',null,null),
 ('learner_plus_monthly','live.session.join',null,null),
 ('learner_plus_annual','ai.tutor.message',60,'day'),
 ('learner_plus_annual','ai.practice.generate',20,'day'),
 ('learner_plus_annual','ai.study_plan.generate',8,'month'),
 ('learner_plus_annual','learning.exam_prep',null,null),
 ('learner_plus_annual','live.session.join',null,null),
 ('learner_pro_monthly','ai.tutor.message',250,'day'),
 ('learner_pro_monthly','ai.practice.generate',100,'day'),
 ('learner_pro_monthly','ai.study_plan.generate',null,null),
 ('learner_pro_monthly','learning.exam_prep',null,null),
 ('learner_pro_monthly','learning.analytics.advanced',null,null),
 ('learner_pro_monthly','live.session.join',null,null),
 ('learner_pro_annual','ai.tutor.message',250,'day'),
 ('learner_pro_annual','ai.practice.generate',100,'day'),
 ('learner_pro_annual','ai.study_plan.generate',null,null),
 ('learner_pro_annual','learning.exam_prep',null,null),
 ('learner_pro_annual','learning.analytics.advanced',null,null),
 ('learner_pro_annual','live.session.join',null,null),
 -- parents
 ('parent_free','live.session.join',null,null),
 ('parent_family_monthly','parent.insights',null,null),
 ('parent_family_monthly','live.session.join',null,null),
 ('parent_family_plus_monthly','parent.insights',null,null),
 ('parent_family_plus_monthly','parent.risk_alerts',null,null),
 ('parent_family_plus_monthly','live.session.join',null,null),
 -- educators
 ('educator_starter','ai.teacher.assistant',10,'day'),
 ('educator_starter','live.session.host',8,'month'),
 ('educator_starter','live.session.join',null,null),
 ('educator_professional_monthly','ai.teacher.assistant',100,'day'),
 ('educator_professional_monthly','live.session.host',60,'month'),
 ('educator_professional_monthly','educator.course.publish_paid',null,null),
 ('educator_professional_monthly','live.session.join',null,null),
 ('educator_academy_monthly','ai.teacher.assistant',400,'day'),
 ('educator_academy_monthly','live.session.host',null,null),
 ('educator_academy_monthly','educator.course.publish_paid',null,null),
 ('educator_academy_monthly','live.session.join',null,null),
 -- institutions
 ('institution_essential','live.session.join',null,null),
 ('institution_professional_monthly','institution.analytics',null,null),
 ('institution_professional_monthly','live.session.host',null,null),
 ('institution_professional_monthly','live.session.join',null,null),
 ('institution_enterprise','institution.analytics',null,null),
 ('institution_enterprise','live.session.host',null,null),
 ('institution_enterprise','live.session.join',null,null);

alter table public.billing_subscriptions validate constraint billing_subscriptions_plan_code_fkey;

-- Paid course publication requires the course creator to hold
-- educator.course.publish_paid. Enforced in the database so it cannot be
-- bypassed by editing browser requests or calling RPCs directly.
create or replace function private.guard_paid_course_publication()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.publication_status = 'published'
     and coalesce(new.access_type, 'free') <> 'free'
     and (tg_op = 'INSERT' or old.publication_status is distinct from 'published' or old.access_type is distinct from new.access_type)
     and not coalesce((private.resolve_entitlement(new.created_by, 'educator.course.publish_paid')->>'allowed')::boolean, false)
  then
    raise exception 'Publishing a paid course requires an Educator Professional or Academy plan.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_paid_course_publication() from public, anon, authenticated;
create trigger courses_guard_paid_publication
  before insert or update of publication_status, access_type on public.courses
  for each row execute function private.guard_paid_course_publication();
