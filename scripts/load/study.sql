-- One learner opens the app and studies: overview, knowledge map, reviews, a lesson, notifications.
\set l random(1, 100000)
begin;
select set_config('request.jwt.claim.sub', public.u('u', :l)::text, true);
set local role authenticated;
select public.my_learning_profile();
select public.my_study_focus();
select public.my_entitlements();
select public.memory_forge_due();
select c.id, c.title from public.enrolments e join public.courses c on c.id = e.course_id where e.learner_id = public.u('u', :l);
select lesson_id, status from public.learning_progress where learner_id = public.u('u', :l);
select * from public.user_notifications where recipient_user_id = public.u('u', :l) order by created_at desc limit 50;
commit;
