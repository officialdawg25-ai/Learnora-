-- Behaviour test for the entitlement engine. CI-only: runs on a throwaway
-- database, inside a transaction that is rolled back.
begin;
do $t$
declare
  v_learner uuid := gen_random_uuid();
  v_educator uuid := gen_random_uuid();
  v_r jsonb;
  i int;
  v_academy uuid;
  v_course uuid;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_learner,'learner@test.invalid','{"display_name":"Test Learner","date_of_birth":"2009-01-01"}'),
    (v_educator,'educator@test.invalid','{"display_name":"Test Educator","date_of_birth":"1985-01-01"}');
  insert into public.profiles(id,display_name) values (v_learner,'Test Learner'),(v_educator,'Test Educator') on conflict (id) do nothing;
  insert into public.user_roles(user_id,role,status) values (v_learner,'learner','active') on conflict (user_id,role) do update set status='active';

  -- Free learner: tutor allowed with a daily limit of 10; exam prep not in plan.
  v_r := private.resolve_entitlement(v_learner,'ai.tutor.message');
  assert (v_r->>'allowed')::boolean and (v_r->>'limit')::int = 10 and v_r->>'plan'='learner_free', 'free tutor limit: '||v_r;
  v_r := private.resolve_entitlement(v_learner,'learning.exam_prep');
  assert not (v_r->>'allowed')::boolean and v_r->>'reason'='not_in_plan', 'exam prep should be paid: '||v_r;
  assert v_r->'upgrade_plans' ? 'learner_plus_monthly', 'upgrade plans listed: '||v_r;

  -- Consuming up to the limit, then being refused (and the refusal recorded).
  for i in 1..10 loop
    v_r := public.consume_entitlement(v_learner,'ai.tutor.message');
    assert (v_r->>'allowed')::boolean, 'use '||i||' should pass: '||v_r;
  end loop;
  v_r := public.consume_entitlement(v_learner,'ai.tutor.message');
  assert not (v_r->>'allowed')::boolean and v_r->>'reason'='limit_reached', '11th use refused (bank and pool empty): '||v_r;
  assert (select count(*) from public.feature_usage where user_id=v_learner and not allowed)=1, 'refusal audited';

  -- Unknown features are refused and not recorded.
  v_r := public.consume_entitlement(v_learner,'does.not.exist');
  assert not (v_r->>'allowed')::boolean and v_r->>'reason'='unknown_feature';

  -- Active paid subscription upgrades limits immediately.
  insert into public.billing_subscriptions(user_id,plan_code,provider,status,amount_minor,current_period_start,current_period_end)
  values (v_learner,'learner_pro_monthly','payfast','active',14900,now(),now()+interval '30 days');
  v_r := private.resolve_entitlement(v_learner,'ai.tutor.message');
  assert v_r->>'plan'='learner_pro_monthly' and (v_r->>'limit')::int=120 and (v_r->>'remaining')::int=110, 'pro upgrade: '||v_r;
  assert (private.resolve_entitlement(v_learner,'learning.exam_prep')->>'allowed')::boolean, 'pro has exam prep';
  assert (private.resolve_entitlement(v_learner,'ai.study_plan.generate')->>'limit') is null, 'pro study plans unlimited';

  -- Expired subscription: access falls back to the free plan.
  update public.billing_subscriptions set current_period_end=now()-interval '1 minute' where user_id=v_learner;
  v_r := private.resolve_entitlement(v_learner,'learning.exam_prep');
  assert not (v_r->>'allowed')::boolean, 'expired sub loses exam prep: '||v_r;
  assert private.resolve_entitlement(v_learner,'ai.tutor.message')->>'plan'='learner_free', 'falls back to free';

  -- Cancelled-but-paid-up subscription keeps access until period end.
  update public.billing_subscriptions set status='cancelled',current_period_end=now()+interval '5 days' where user_id=v_learner;
  assert (private.resolve_entitlement(v_learner,'learning.exam_prep')->>'allowed')::boolean, 'cancelled keeps access to period end';

  -- No role, no entitlement.
  assert not (private.resolve_entitlement(v_educator,'ai.teacher.assistant')->>'allowed')::boolean, 'no role no access';

  -- Paid course publication needs an educator plan: blocked while the educator
  -- role is pending (no plan), allowed once Starter applies (20% commission).
  insert into public.user_roles(user_id,role,status) values (v_educator,'educator','pending') on conflict do nothing;
  insert into public.educator_profiles(user_id,verification_status) values (v_educator,'verified') on conflict (user_id) do update set verification_status='verified';
  insert into public.academies(id,name,slug,owner_user_id,status) values (gen_random_uuid(),'Test Academy','test-academy-'||substr(md5(random()::text),1,8),v_educator,'published') returning id into v_academy;
  insert into public.courses(id,academy_id,title,slug,created_by,access_type,price_minor,publication_status)
    values (gen_random_uuid(),v_academy,'Paid Course','paid-course-'||substr(md5(random()::text),1,8),v_educator,'paid',10000,'draft') returning id into v_course;
  begin
    update public.courses set publication_status='published' where id=v_course;
    raise exception 'educator without a plan published a paid course';
  exception when insufficient_privilege then null;
  end;
  update public.user_roles set status='active' where user_id=v_educator and role='educator';
  update public.courses set publication_status='published' where id=v_course;
  assert (select publication_status from public.courses where id=v_course)='published', 'starter can publish paid';
  assert (select marketplace_commission_bps from public.subscription_plans where code='educator_starter')=2000, 'starter commission policy';

  raise notice 'entitlement behaviour tests passed';
end
$t$;
rollback;
