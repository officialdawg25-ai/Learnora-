-- The same few learners send the same submission from many connections at once: one attempt each, and the same answer every time.
\set l random(20001, 20020)
\set n random(1, 40)
begin;
select set_config('request.jwt.claim.sub', public.u('u', :l)::text, true);
set local role authenticated;
select public.submit_assessment_attempt(public.u('s', 2), jsonb_build_object(public.u('q',11),'a'), public.u('sub', :l * 100 + :n));
commit;
