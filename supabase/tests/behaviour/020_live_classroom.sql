-- Behaviour test for live classroom access and attendance. CI-only, rolled back.
begin;
do $t$
declare
  v_edu uuid := gen_random_uuid(); v_learner uuid := gen_random_uuid();
  v_parent uuid := gen_random_uuid(); v_outsider uuid := gen_random_uuid();
  v_org uuid; v_class uuid; v_session uuid; v_r jsonb; v_room text;
begin
  insert into auth.users(id,email) values (v_edu,'e@t.invalid'),(v_learner,'l@t.invalid'),(v_parent,'p@t.invalid'),(v_outsider,'o@t.invalid');
  insert into public.profiles(id,display_name) values (v_edu,'Edu'),(v_learner,'Learner'),(v_parent,'Parent'),(v_outsider,'Outsider') on conflict (id) do nothing;
  insert into public.organisations(id,name,slug,organisation_type,created_by,status)
    values (gen_random_uuid(),'Test School','test-school-'||substr(md5(random()::text),1,8),'school',v_edu,'active') returning id into v_org;
  insert into public.institution_classes(id,organisation_id,name,created_by) values (gen_random_uuid(),v_org,'Grade 12 Maths',v_edu) returning id into v_class;
  insert into public.class_memberships(class_id,user_id,role,status,created_by) values
    (v_class,v_edu,'educator','active',v_edu),(v_class,v_learner,'learner','active',v_edu);
  insert into public.live_class_sessions(id,class_id,educator_user_id,title,scheduled_start,scheduled_end,created_by)
    values (gen_random_uuid(),v_class,v_edu,'Trigonometry revision',now()+interval '10 minutes',now()+interval '70 minutes',v_edu) returning id into v_session;
  v_room := 'learnora-session-'||v_session;

  -- Outsider is refused; learner waits for the host; host may open early.
  assert private.live_session_access(v_session,v_outsider)->>'reason'='not_a_member', 'outsider refused';
  v_r := private.live_session_access(v_session,v_learner);
  assert not (v_r->>'allowed')::boolean and v_r->>'reason'='waiting_for_host', 'learner waits: '||v_r;
  v_r := private.live_session_access(v_session,v_edu);
  assert (v_r->>'allowed')::boolean and v_r->>'role'='host' and (v_r->>'room_admin')::boolean and v_r->>'room'=v_room, 'host allowed: '||v_r;

  -- Host token starts the session; learner then joins as a publishing participant.
  perform public.record_live_session_token(v_session,v_edu,'host');
  assert (select status from public.live_class_sessions where id=v_session)='live', 'session live';
  v_r := private.live_session_access(v_session,v_learner);
  assert (v_r->>'allowed')::boolean and v_r->>'role'='participant' and (v_r->>'can_publish')::boolean and not (v_r->>'room_admin')::boolean, 'participant: '||v_r;

  -- Guardian: refused unless the session allows observers; then view-only.
  insert into public.guardian_relationships(guardian_user_id,learner_user_id,relationship_type,status,consent_scopes,consent_version,verified_by,verified_at,learner_consent_status,learner_consent_at,learner_consent_version)
    values (v_parent,v_learner,'parent','active',array['learning_progress'],'v1',v_edu,now(),'approved',now(),'v1');
  assert private.live_session_access(v_session,v_parent)->>'reason'='not_a_member', 'observer off by default';
  update public.live_class_sessions set allow_guardian_observers=true where id=v_session;
  v_r := private.live_session_access(v_session,v_parent);
  assert (v_r->>'allowed')::boolean and v_r->>'role'='observer' and not (v_r->>'can_publish')::boolean, 'observer view-only: '||v_r;

  -- Webhook events: idempotent, attendance duration accumulates, room end completes.
  perform public.record_live_session_token(v_session,v_learner,'participant');
  assert public.record_livekit_event('ev1','participant_joined',v_room,v_learner::text,now()-interval '20 minutes')='participant_joined';
  assert public.record_livekit_event('ev1','participant_joined',v_room,v_learner::text,now()-interval '20 minutes')='duplicate', 'idempotent';
  perform public.record_livekit_event('ev2','participant_left',v_room,v_learner::text,now()-interval '5 minutes');
  assert (select connected_seconds from public.live_session_attendance where session_id=v_session and user_id=v_learner) between 899 and 901, 'duration ~15 min';
  assert (select join_count from public.live_session_attendance where session_id=v_session and user_id=v_learner)=1;
  perform public.record_livekit_event('ev3','room_finished',v_room,null,now());
  assert (select status from public.live_class_sessions where id=v_session)='completed', 'room_finished completes session';
  assert private.live_session_access(v_session,v_learner)->>'reason'='session_completed', 'no rejoin after completion';
  assert public.record_livekit_event('ev4','participant_joined','other-room',v_learner::text,now())='ignored_room';

  -- Entitlement: starter educator can host 2 sessions per month.
  insert into public.user_roles(user_id,role,status) values (v_edu,'educator','pending');
  insert into public.educator_profiles(user_id,verification_status) values (v_edu,'verified') on conflict (user_id) do update set verification_status='verified';
  update public.user_roles set status='active' where user_id=v_edu and role='educator';
  assert (private.resolve_entitlement(v_edu,'live.session.host')->>'limit')::int=2, 'starter host limit';

  raise notice 'live classroom behaviour tests passed';
end
$t$;
rollback;
