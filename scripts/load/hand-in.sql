-- A whole course hands in the same test together.
\set l random(1, 20000)
begin;
select set_config('request.jwt.claim.sub', public.u('u', :l)::text, true);
set local role authenticated;
select public.submit_assessment_attempt(public.u('s', 1), jsonb_build_object(public.u('q',1),'a',public.u('q',2),'a',public.u('q',3),'b',public.u('q',4),'a',public.u('q',5),'c',public.u('q',6),'a',public.u('q',7),'a',public.u('q',8),'b',public.u('q',9),'a',public.u('q',10),'a'));
commit;
