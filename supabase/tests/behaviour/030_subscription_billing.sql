-- Subscription billing behaviour. CI-only, rolled back.
begin;
do $t$
declare
  v_user uuid := gen_random_uuid(); v_sub uuid; v_ref text := gen_random_uuid()::text; r jsonb; v_end timestamptz;
begin
  insert into auth.users(id,email,raw_user_meta_data) values (v_user,'sub@test.invalid','{"display_name":"Sub Learner","date_of_birth":"2000-01-01"}');
  insert into public.profiles(id,display_name) values (v_user,'Sub Learner') on conflict (id) do nothing;
  insert into public.user_roles(user_id,role,status) values (v_user,'learner','active') on conflict (user_id,role) do update set status='active';
  insert into public.billing_subscriptions(user_id,plan_code,provider,status,amount_minor,currency,merchant_reference)
    values (v_user,'learner_plus_monthly','payfast','pending',7900,'ZAR',v_ref) returning id into v_sub;

  -- Pending subscription grants nothing.
  assert (private.resolve_entitlement(v_user,'ai.tutor.message')->>'limit')::int = 10, 'pending = free';

  -- Wrong amount is refused and changes nothing.
  r := public.process_verified_subscription_payment(v_ref,'PF-0',null,100,'h0');
  assert r->>'result'='amount_mismatch', 'amount mismatch: '||r;
  assert (select status from public.billing_subscriptions where id=v_sub)='pending';

  -- Verified first payment activates for one month.
  r := public.process_verified_subscription_payment(v_ref,'PF-1','tok-1',7900,'h1');
  assert r->>'result'='processed', 'processed: '||r;
  select current_period_end into v_end from public.billing_subscriptions where id=v_sub;
  assert (select status from public.billing_subscriptions where id=v_sub)='active';
  assert v_end between now()+interval '27 days' and now()+interval '32 days', 'one month';
  assert (private.resolve_entitlement(v_user,'ai.tutor.message')->>'limit')::int = 40, 'plus limits';
  assert (private.resolve_entitlement(v_user,'learning.exam_prep')->>'allowed')::boolean, 'exam prep unlocked';

  -- Replayed ITN is idempotent; a different token is refused.
  assert public.process_verified_subscription_payment(v_ref,'PF-1','tok-1',7900,'h1')->>'result'='duplicate';
  assert public.process_verified_subscription_payment(v_ref,'PF-X','tok-other',7900,'hx')->>'result'='token_mismatch';

  -- Renewal extends from the end of the paid period.
  perform public.process_verified_subscription_payment(v_ref,'PF-2','tok-1',7900,'h2');
  assert (select current_period_end from public.billing_subscriptions where id=v_sub) > v_end + interval '27 days', 'renewal extends';
  assert (select count(*) from public.subscription_payments where subscription_id=v_sub)=2;

  -- Cancellation keeps access until period end; expiry returns to free.
  perform public.mark_subscription_cancelled(v_sub);
  assert (select status from public.billing_subscriptions where id=v_sub)='cancelled';
  assert (private.resolve_entitlement(v_user,'ai.tutor.message')->>'limit')::int = 60, 'access until period end';
  update public.billing_subscriptions set current_period_end=now()-interval '1 minute' where id=v_sub;
  assert (private.resolve_entitlement(v_user,'ai.tutor.message')->>'limit')::int = 15, 'expired = free';

  -- Unknown reference.
  assert public.process_verified_subscription_payment('nope','PF-9',null,7900,'h9')->>'result'='unknown_subscription';
  raise notice 'subscription billing behaviour tests passed';
end
$t$;
rollback;
