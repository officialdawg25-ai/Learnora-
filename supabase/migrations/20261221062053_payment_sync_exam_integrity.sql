-- UES-360 integrity fixes (2026-12-21). Additive; no data is deleted.
--  1. Tuition payments: keep PayFast's merchant reference separately, and record an
--     overpayment (two tabs, a voided invoice) for refund instead of raising — raising made the
--     notification fail forever while the parent had already been charged.
--  2. sync_submit: transient database errors return 'retry' (the device keeps the event) instead
--     of a permanent rejection; lesson progress may arrive up to 180 days late.
--  3. exam_mark_item: only questions awaiting a marker, or under an open dispute, can be (re)marked.
--  0. Restore the family notification types (see section 0).

-- 0. Notifications: 20261221015808_learning_laboratory replaced the allowed types and dropped the six
--    that family features insert (private.notify_family_activity). Since then, publishing a family message,
--    invoice, attendance record, calendar event or meeting update, and confirming a tuition payment, failed.
alter table public.user_notifications drop constraint user_notifications_notification_type_check;
alter table public.user_notifications add constraint user_notifications_notification_type_check check (notification_type in (
  'guardian_request','guardian_invite_redeemed','guardian_learner_approved','guardian_learner_declined',
  'guardian_connection_revoked','guardian_connection_activated','guardian_connection_rejected',
  'exam_marked','exam_dispute_resolved','content_moderated',
  'family_message','attendance_update','financial_invoice','calendar_event','meeting_update','payment_confirmed'));

-- 1 ---------------------------------------------------------------------------------------------
alter table public.family_tuition_payments add column if not exists merchant_payment_id text;
update public.family_tuition_payments set merchant_payment_id = provider_reference
 where merchant_payment_id is null and status in ('initiated','pending');
create unique index if not exists family_tuition_payments_merchant_ref_uidx
  on public.family_tuition_payments(merchant_payment_id) where merchant_payment_id is not null;
alter table public.family_tuition_payments drop constraint family_tuition_payments_status_check;
alter table public.family_tuition_payments add constraint family_tuition_payments_status_check
  check (status = any (array['pending','initiated','confirmed','confirmed_overpaid','failed','cancelled','refunded']));

create or replace function public.process_verified_tuition_payment(p_payment_id uuid, p_provider_reference text, p_amount_minor bigint, p_event_id text, p_payload_hash text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_payment public.family_tuition_payments%rowtype; v_invoice public.family_tuition_invoices%rowtype; v_receipt text; v_over boolean;
begin
 if auth.role()<>'service_role' then raise exception 'Service role required'; end if;
 select * into v_payment from public.family_tuition_payments where id=p_payment_id for update;
 if not found then raise exception 'Tuition payment not found'; end if;
 if v_payment.status in ('confirmed','confirmed_overpaid') then
  if v_payment.provider_reference=p_provider_reference then return jsonb_build_object('status','already_confirmed','receipt_number',v_payment.receipt_number); end if;
  raise exception 'Payment already confirmed against another provider reference';
 end if;
 if v_payment.status not in ('pending','initiated') then raise exception 'Payment is not payable'; end if;
 if v_payment.amount_minor<>p_amount_minor or v_payment.currency<>'ZAR' then raise exception 'Payment amount mismatch'; end if;
 select * into v_invoice from public.family_tuition_invoices where id=v_payment.invoice_id for update;
 if not found then raise exception 'Invoice is unavailable'; end if;
 -- Money has already moved at PayFast: never refuse it. Record it, and flag it for refund when it does not fit the invoice.
 v_over := v_invoice.status='void' or v_payment.amount_minor>(v_invoice.total_minor-v_invoice.amount_paid_minor);
 v_receipt:='LRN-FEE-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 update public.family_tuition_payments
    set status=case when v_over then 'confirmed_overpaid' else 'confirmed' end,
        merchant_payment_id=coalesce(merchant_payment_id, provider_reference),
        provider_reference=p_provider_reference, receipt_number=v_receipt, confirmed_at=now()
  where id=p_payment_id;
 if not v_over then
  update public.family_tuition_invoices set amount_paid_minor=amount_paid_minor+v_payment.amount_minor,
   status=case when amount_paid_minor+v_payment.amount_minor>=total_minor then 'paid' else 'partially_paid' end,updated_at=now()
   where id=v_invoice.id;
  -- Other unpaid attempts that would now overpay are closed, so the parent cannot be charged twice.
  update public.family_tuition_payments set status='cancelled'
   where invoice_id=v_invoice.id and status='initiated' and id<>p_payment_id
     and amount_minor>(select total_minor-amount_paid_minor from public.family_tuition_invoices where id=v_invoice.id);
 end if;
 insert into public.family_audit_events(actor_user_id,subject_user_id,action,resource_type,resource_id,metadata)
 values(v_payment.payer_user_id,v_invoice.learner_user_id,
        case when v_over then 'tuition_payment_overpaid_refund_required' else 'tuition_payment_confirmed' end,
        'tuition_payment',p_payment_id,jsonb_build_object('provider_reference',p_provider_reference,'amount_minor',p_amount_minor,'event_id',p_event_id,'payload_hash',p_payload_hash,'receipt_number',v_receipt));
 return jsonb_build_object('status',case when v_over then 'confirmed_overpaid' else 'confirmed' end,'receipt_number',v_receipt);
end;
$function$;
revoke all on function public.process_verified_tuition_payment(uuid,text,bigint,text,text) from public, anon, authenticated;
grant execute on function public.process_verified_tuition_payment(uuid,text,bigint,text,text) to service_role;

-- 2 ---------------------------------------------------------------------------------------------
create or replace function public.sync_submit(p_device_id text, p_events jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_uid uuid := auth.uid(); v_batch uuid; e jsonb; v_id uuid; v_type text; v_at timestamptz; v_prev public.device_sync_events%rowtype;
  v_status text; v_result jsonb; v_results jsonb := '[]'::jsonb; v_applied int := 0; v_dup int := 0; v_rej int := 0; v_retry boolean;
begin
  if v_uid is null then raise exception 'Sign in to sync.' using errcode = '42501'; end if;
  if coalesce(length(p_device_id), 0) not between 8 and 100 then raise exception 'Invalid device id.' using errcode = '22023'; end if;
  if jsonb_typeof(p_events) <> 'array' then raise exception 'Events must be a list.' using errcode = '22023'; end if;
  if jsonb_array_length(p_events) > 200 then raise exception 'Send at most 200 events at a time.' using errcode = '22023'; end if;
  if octet_length(p_events::text) > 262144 then raise exception 'Sync batch is too large.' using errcode = '22023'; end if;
  if (select count(*) from public.device_sync_batches where learner_user_id = v_uid and received_at > now() - interval '1 hour') >= 120 then
    raise exception 'Too many sync attempts. Please wait a few minutes.' using errcode = 'P0001';
  end if;
  insert into public.device_sync_batches(learner_user_id, device_id, event_count) values (v_uid, p_device_id, jsonb_array_length(p_events))
  returning id into v_batch;

  for e in select x from jsonb_array_elements(p_events) x loop
    v_result := null; v_retry := false;
    begin
      v_id := (e->>'id')::uuid;
    exception when others then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', e->>'id', 'status', 'rejected', 'error', 'Invalid event id.'));
      v_rej := v_rej + 1; continue;
    end;
    if v_id is null then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', null, 'status', 'rejected', 'error', 'Missing event id.'));
      v_rej := v_rej + 1; continue;
    end if;
    select * into v_prev from public.device_sync_events where client_event_id = v_id;
    if found then
      if v_prev.learner_user_id <> v_uid then
        v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'rejected', 'error', 'Event id already used.'));
        v_rej := v_rej + 1;
      else
        v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'duplicate', 'original_status', v_prev.status, 'result', v_prev.result));
        v_dup := v_dup + 1;
      end if;
      continue;
    end if;
    v_type := e->>'type';
    begin
      v_at := coalesce((e->>'occurred_at')::timestamptz, now());
    exception when others then v_at := null; end;
    begin
      if v_at is null or v_at > now() + interval '5 minutes'
         or v_at < now() - (case when v_type = 'lesson_progress' then interval '180 days' else interval '30 days' end) then
        raise exception 'Event time is missing or too old.' using errcode = '22023';
      end if;
      if v_type = 'lesson_progress' then
        v_result := private.record_lesson_progress((e #>> '{payload,lesson_id}')::uuid, (e #>> '{payload,progress_percent}')::numeric);
      elsif v_type = 'practice_answer' then
        v_result := private.practice_answer_core(v_uid, (e #>> '{payload,competency_id}')::uuid, (e #>> '{payload,question_id}')::uuid,
                                                 e #> '{payload,answer}', coalesce(e #>> '{payload,mode}', 'retrieval'), v_id, v_at);
      else
        raise exception 'Unsupported event type.' using errcode = '22023';
      end if;
      v_status := 'applied'; v_applied := v_applied + 1;
    exception
      when serialization_failure or deadlock_detected or lock_not_available or query_canceled then
        v_retry := true;  -- transient: nothing recorded; the device keeps the event and sends it again
      when others then
        v_status := 'rejected'; v_rej := v_rej + 1; v_result := jsonb_build_object('error', sqlerrm);
    end;
    if v_retry then
      v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', 'retry'));
      continue;
    end if;
    insert into public.device_sync_events(client_event_id, learner_user_id, batch_id, event_type, occurred_at, status, result)
    values (v_id, v_uid, v_batch, coalesce(left(v_type, 40), 'unknown'), v_at, v_status, v_result);
    v_results := v_results || jsonb_build_array(jsonb_build_object('id', v_id, 'status', v_status, 'result', v_result));
  end loop;

  update public.device_sync_batches set applied = v_applied, duplicates = v_dup, rejected = v_rej where id = v_batch;
  return jsonb_build_object('batch_id', v_batch, 'applied', v_applied, 'duplicates', v_dup, 'rejected', v_rej, 'results', v_results);
end;
$function$;

-- 3 ---------------------------------------------------------------------------------------------
create or replace function public.exam_mark_item(p_result uuid, p_awarded numeric, p_feedback text default null::text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_uid uuid := auth.uid(); r public.exam_item_results%rowtype; v_learner uuid;
begin
  select r2.* into r from public.exam_item_results r2 where r2.id = p_result for update;
  if not found then raise exception 'Result not found.' using errcode = 'P0002'; end if;
  select learner_user_id into v_learner from public.exam_simulations where id = r.simulation_id;
  if not private.can_mark_for(v_uid, v_learner) then raise exception 'You cannot mark this learner''s work.' using errcode = '42501'; end if;
  if r.method not in ('pending_educator', 'pending_cas')
     and not exists (select 1 from public.exam_disputes d where d.result_id = r.id and d.status = 'open') then
    raise exception 'Only questions awaiting a marker, or under dispute, can be re-marked.' using errcode = 'P0001';
  end if;
  if p_awarded is null or p_awarded < 0 or p_awarded > r.max_marks then
    raise exception 'Marks must be between 0 and %.', r.max_marks using errcode = '22023';
  end if;
  update public.exam_item_results set awarded_marks = p_awarded, method = 'educator', feedback = nullif(btrim(p_feedback), ''),
         marked_by = v_uid, marked_at = now() where id = p_result;
  perform private.exam_recompute(r.simulation_id);
  return jsonb_build_object('result_id', p_result, 'awarded', p_awarded);
end;
$function$;
