-- The day's AI total counts answered requests only, and people cannot read or change it. CI-only data, rolled back.
begin;
do $t$
declare v uuid := gen_random_uuid(); v_before bigint;
begin
  insert into auth.users(id,email) values (v,'ai-total@test.invalid');
  insert into public.profiles(id,display_name) values (v,'A') on conflict (id) do nothing;
  v_before := public.ai_tokens_today();
  insert into public.ai_activity(user_id,capability,provider,model,input_tokens,output_tokens,outcome) values
    (v,'tutor','p','m',100,50,'success'),(v,'tutor','p','m',10,5,'success'),(v,'tutor','p','m',900,900,'error');
  assert public.ai_tokens_today() = v_before + 165, 'answered requests are added up';
  assert not has_function_privilege('authenticated','public.ai_tokens_today()','execute') and not has_table_privilege('authenticated','public.ai_daily_totals','select')
     and has_function_privilege('service_role','public.ai_tokens_today()','execute'), 'service only';
  raise notice 'ai daily total checks passed';
end $t$;
rollback;
