-- Behaviour test: AI credit bank, community pool, Learnora Access, family cover
-- and the recommended catalogue. CI-only, rolled back.
begin;
do $t$
declare
  v_a uuid := gen_random_uuid();      -- free learner
  v_b uuid := gen_random_uuid();      -- donor learner
  v_admin uuid := gen_random_uuid();  -- access reviewer
  v_parent uuid := gen_random_uuid();
  v_kids uuid[] := array[gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid()];
  v_today date := (now() at time zone 'Africa/Johannesburg')::date;
  v_r jsonb;
  v_app uuid;
  v_usage bigint;
  i int;
begin
  insert into auth.users(id,email,raw_user_meta_data)
  select u, 'u'||substr(md5(u::text),1,8)||'@test.invalid', '{"display_name":"Test","date_of_birth":"1990-01-01"}'::jsonb
  from unnest(array[v_a,v_b,v_admin,v_parent] || v_kids) u;
  insert into public.profiles(id,display_name)
  select u,'Test' from unnest(array[v_a,v_b,v_admin,v_parent] || v_kids) u on conflict (id) do nothing;
  insert into public.user_roles(user_id,role,status)
  select u,'learner','active' from unnest(array[v_a,v_b] || v_kids) u
  on conflict (user_id,role) do update set status='active';
  insert into public.user_roles(user_id,role,status) values (v_parent,'parent_guardian','active')
  on conflict (user_id,role) do update set status='active';

  -- Catalogue sanity: recommended prices and accessible free tier.
  assert (select amount_minor from public.subscription_plans where code='learner_plus_monthly')=5900, 'plus price';
  assert (select amount_minor from public.subscription_plans where code='learner_pro_monthly')=11900, 'pro price';
  assert (select amount_minor from public.subscription_plans where code='parent_family_monthly')=8900, 'family price';
  assert (select count(*) from public.subscription_plans where amount_minor>0 and billing_interval='year')>=6, 'annual options';
  assert (select amount_minor from public.subscription_plans where code='educator_professional_monthly')=19900, 'educator professional price';
  -- Unit economics: practice sets and hosted classes stay within the price at the limit.
  assert (select usage_limit from public.plan_features where plan_code='learner_plus_monthly' and feature_code='ai.practice.generate')=8, 'plus practice cap';
  assert (select usage_limit from public.plan_features where plan_code='learner_pro_monthly' and feature_code='ai.practice.generate')=12, 'pro practice cap';
  assert (select usage_limit from public.plan_features where plan_code='institution_professional_monthly' and feature_code='live.session.host')=60, 'institution fair use';
  assert not (select self_serve from public.subscription_plans where code='learner_access'), 'access is by application';

  -- 1. Banking: yesterday the learner used 3 of 10, so 7 are banked tonight.
  insert into public.feature_usage(user_id,feature_code,quantity,allowed,plan_code,created_at)
  select v_a,'ai.tutor.message',1,true,'learner_free',((v_today-1)::timestamp at time zone 'Africa/Johannesburg')+interval '10 hours'
  from generate_series(1,3);
  insert into public.feature_credit_accruals(user_id,feature_code,last_accrued_on) values (v_a,'ai.tutor.message',v_today-2);
  for i in 1..10 loop
    v_r := public.consume_entitlement(v_a,'ai.tutor.message');
    assert (v_r->>'allowed')::boolean and v_r->>'source'='allowance', 'allowance use '||i||': '||v_r;
  end loop;
  v_r := public.consume_entitlement(v_a,'ai.tutor.message');
  assert (v_r->>'allowed')::boolean and v_r->>'source'='bank' and (v_r->>'banked')::int=6, 'bank draw: '||v_r;
  v_usage := (v_r->>'usage_id')::bigint;
  -- Accrual is idempotent: running it again adds nothing.
  assert private.accrue_feature_credits(v_a,'ai.tutor.message')=0, 'accrual idempotent';
  -- Releasing a bank use (provider failure) gives the credit back.
  assert (public.release_entitlement_usage(v_usage,'provider_error')->>'released')::boolean;
  assert private.credit_bank_balance(v_a,'ai.tutor.message')=7, 'refund restored the credit';
  assert not (public.release_entitlement_usage(v_usage,'again')->>'released')::boolean, 'release idempotent';
  -- Refunds do not count against today's allowance either.
  assert (private.resolve_entitlement(v_a,'ai.tutor.message')->>'remaining')::int=0;

  -- 2. Cap: ten idle days bank at most the plan cap (30).
  insert into public.feature_credit_accruals(user_id,feature_code,last_accrued_on) values (v_b,'ai.tutor.message',v_today-11);
  perform private.accrue_feature_credits(v_b,'ai.tutor.message');
  assert private.credit_bank_balance(v_b,'ai.tutor.message')=30, 'bank cap: '||private.credit_bank_balance(v_b,'ai.tutor.message');
  -- Expired credits are not spendable.
  update public.feature_credit_lots set expires_at=now()-interval '1 second' where user_id=v_b and earned_on=v_today-10;
  assert private.credit_bank_balance(v_b,'ai.tutor.message')<30, 'expired lot excluded';

  -- 3. Community pool: A empties the bank; pool is empty so the next use is refused.
  for i in 1..7 loop
    v_r := public.consume_entitlement(v_a,'ai.tutor.message');
    assert v_r->>'source'='bank', 'bank use '||i||': '||v_r;
  end loop;
  v_r := public.consume_entitlement(v_a,'ai.tutor.message');
  assert not (v_r->>'allowed')::boolean, 'no bank, empty pool: '||v_r;
  -- B donates 6 banked credits.
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  v_r := public.donate_banked_credits('ai.tutor.message', 6);
  assert (v_r->>'donated')::int=6 and (v_r->>'pool_balance')::int=6, 'donation: '||v_r;
  assert (public.donate_banked_credits('ai.tutor.message', 1000)->>'reason')='not_enough_banked';
  v_r := public.my_credit_bank();
  assert jsonb_array_length(v_r->'features')>=1, 'my_credit_bank lists features: '||v_r;
  perform set_config('request.jwt.claim.sub', '', true);
  -- A may draw up to 5 a day from the pool.
  for i in 1..5 loop
    v_r := public.consume_entitlement(v_a,'ai.tutor.message');
    assert (v_r->>'allowed')::boolean and v_r->>'source'='pool', 'pool draw '||i||': '||v_r;
  end loop;
  v_r := public.consume_entitlement(v_a,'ai.tutor.message');
  assert not (v_r->>'allowed')::boolean, 'pool daily limit: '||v_r;
  assert (select balance from public.credit_pools where feature_code='ai.tutor.message')=1, 'pool balance after draws';
  -- Paid plans do not draw from the pool (pool is for free learners).
  assert (select pool_daily_limit from public.plan_features where plan_code='learner_plus_monthly' and feature_code='ai.tutor.message') is null;

  -- 4. Learnora Access: apply, cannot self-approve, reviewer approves.
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  v_r := public.apply_for_learnora_access('cannot_afford','My family cannot pay right now.',null);
  assert v_r->>'result'='submitted', 'applied: '||v_r;
  v_app := (v_r->>'id')::uuid;
  assert public.apply_for_learnora_access('other',null,null)->>'result'='already_pending';
  begin
    perform public.review_access_application(v_app,'approved',null);
    raise exception 'learner approved their own application';
  exception when insufficient_privilege then null;
  end;
  insert into public.platform_administrators(user_id,role,permissions,status) values (v_admin,'academic_reviewer',array['access:review'],'active');
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  assert jsonb_array_length(public.list_access_applications('pending'))>=1, 'reviewer sees queue';
  v_r := public.review_access_application(v_app,'approved','Welcome to Learnora Access.');
  assert v_r->>'result'='approved' and v_r->>'subscription_id' is not null, 'approved: '||v_r;
  perform set_config('request.jwt.claim.sub', '', true);
  v_r := private.resolve_entitlement(v_a,'learning.exam_prep');
  assert (v_r->>'allowed')::boolean and v_r->>'plan'='learner_access', 'access grants Plus features: '||v_r;
  assert (private.resolve_entitlement(v_a,'ai.tutor.message')->>'limit')::int=40, 'access AI limit';

  -- 5. Family cover: Family covers the first 3 verified children, not the 4th.
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,consent_version,verified_by,verified_at,
    learner_consent_status,learner_consent_at,learner_consent_version)
  select v_parent, v_kids[k], 'parent', 'active', 'test-v1', v_admin, now() + make_interval(secs => k), 'approved', now(), 'test-v1'
  from generate_series(1,4) k;
  insert into public.billing_subscriptions(user_id,plan_code,provider,status,amount_minor,current_period_start,current_period_end)
  values (v_parent,'parent_family_monthly','payfast','active',8900,now(),now()+interval '30 days');
  for i in 1..3 loop
    assert private.resolve_entitlement(v_kids[i],'learning.exam_prep')->>'plan'='learner_plus_monthly', 'child '||i||' covered';
  end loop;
  assert not (private.resolve_entitlement(v_kids[4],'learning.exam_prep')->>'allowed')::boolean, '4th child not covered by Family';
  update public.billing_subscriptions set plan_code='parent_family_plus_monthly' where user_id=v_parent;
  assert private.resolve_entitlement(v_kids[3],'learning.analytics.advanced')->>'plan'='learner_pro_monthly', 'Family Plus covers 3 with Pro';
  assert not (private.resolve_entitlement(v_kids[4],'learning.analytics.advanced')->>'allowed')::boolean, '4th child not covered by Family Plus';
  update public.guardian_relationships set status='revoked',revoked_at=now(),revoked_by=v_admin where learner_user_id=v_kids[1];
  assert not (private.resolve_entitlement(v_kids[1],'learning.exam_prep')->>'allowed')::boolean, 'revoked link loses cover';

  raise notice 'credit bank and access behaviour tests passed';
end
$t$;
rollback;
