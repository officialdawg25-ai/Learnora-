-- sync_submit late lesson progress and exam re-marking guard (UES-360, 2026-12-21). CI-only, rolled back.
begin;
do $t$
declare v_def text;
begin
  -- Lesson progress may arrive up to 180 days late; other events keep the 30-day window.
  select pg_get_functiondef('public.sync_submit(text,jsonb)'::regprocedure) into v_def;
  assert v_def like '%180 days%' and v_def like '%''retry''%', 'sync_submit has the late-progress window and retry status';
  -- Auto-marked answers can no longer be overwritten outside a dispute.
  select pg_get_functiondef('public.exam_mark_item(uuid,numeric,text)'::regprocedure) into v_def;
  assert v_def like '%pending_educator%' and v_def like '%exam_disputes%', 'exam_mark_item is guarded';
  raise notice 'sync and marking guard checks passed';
end $t$;
rollback;
-- Every notification type that family features insert is allowed.
begin;
do $t$
declare v_def text := (select pg_get_constraintdef(oid) from pg_constraint where conname = 'user_notifications_notification_type_check');
declare t text;
begin
  foreach t in array array['family_message','attendance_update','financial_invoice','calendar_event','meeting_update','payment_confirmed','exam_marked','guardian_request'] loop
    assert v_def like '%''' || t || '''%', 'notification type allowed: ' || t;
  end loop;
  raise notice 'notification types complete';
end $t$;
rollback;
