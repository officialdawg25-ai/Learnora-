-- Tuition payment integrity (UES-360, 2026-12-21). CI-only, rolled back.
-- Two payment attempts for one invoice both complete at PayFast: the second must be
-- recorded for refund, not refused (refusing left a charged parent with nothing recorded).
begin;
do $t$
declare
  v_parent uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid(); v_inv uuid; v_p1 uuid := gen_random_uuid(); v_p2 uuid := gen_random_uuid(); v_p3 uuid := gen_random_uuid(); r jsonb;
begin
  insert into auth.users(id,email,raw_user_meta_data) values
    (v_parent,'parent@test.invalid','{"display_name":"Parent","date_of_birth":"1980-01-01"}'),
    (v_learner,'learner@test.invalid','{"display_name":"Learner","date_of_birth":"2012-01-01"}');
  insert into public.family_tuition_invoices(learner_user_id,invoice_number,description,total_minor)
    values (v_learner,'INV-T-1','Term fees',10000) returning id into v_inv;
  insert into public.family_tuition_payments(id,invoice_id,payer_user_id,provider,provider_reference,merchant_payment_id,amount_minor,currency,status) values
    (v_p1,v_inv,v_parent,'payfast','m-1','m-1',10000,'ZAR','initiated'),
    (v_p2,v_inv,v_parent,'payfast','m-2','m-2',10000,'ZAR','initiated'),
    (v_p3,v_inv,v_parent,'payfast','m-3','m-3',10000,'ZAR','initiated');
  perform set_config('request.jwt.claim.role','service_role',true);

  r := public.process_verified_tuition_payment(v_p1,'pf-1',10000,'pf-1','h1');
  assert r->>'status'='confirmed', 'first payment confirmed: '||r;
  assert (select status from public.family_tuition_invoices where id=v_inv)='paid', 'invoice paid';
  assert (select merchant_payment_id from public.family_tuition_payments where id=v_p1)='m-1', 'merchant reference kept';
  assert (select provider_reference from public.family_tuition_payments where id=v_p1)='pf-1', 'provider reference stored';
  -- A third attempt that was never paid is closed so it cannot charge the parent again.
  assert (select status from public.family_tuition_payments where id=v_p3)='cancelled', 'other open attempt cancelled';

  -- Re-delivered notification is idempotent.
  r := public.process_verified_tuition_payment(v_p1,'pf-1',10000,'pf-1','h1');
  assert r->>'status'='already_confirmed', 'replay idempotent: '||r;

  -- The second attempt had already been paid at PayFast (it was cancelled locally only if still initiated;
  -- here it is processed before any cancellation reached it): recorded for refund, invoice unchanged.
  update public.family_tuition_payments set status='initiated' where id=v_p2;
  r := public.process_verified_tuition_payment(v_p2,'pf-2',10000,'pf-2','h2');
  assert r->>'status'='confirmed_overpaid', 'overpayment recorded: '||r;
  assert (select amount_paid_minor from public.family_tuition_invoices where id=v_inv)=10000, 'invoice not over-credited';
  assert exists(select 1 from public.family_audit_events where resource_id=v_p2 and action='tuition_payment_overpaid_refund_required'), 'refund flagged';

  -- Amount mismatch is still refused.
  begin
    perform public.process_verified_tuition_payment(v_p3,'pf-3',1,'pf-3','h3');
    assert false, 'mismatch must raise';
  exception when others then null; end;
  raise notice 'tuition payment integrity behaviour passed';
end $t$;
rollback;
