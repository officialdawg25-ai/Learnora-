#!/bin/bash
# Times what each screen asks the database for, as a signed-in person, with the 8-second limit Supabase sets. Usage: pages.sh [database]
export PGHOST=${PGHOST:-127.0.0.1} PGUSER=${PGUSER:-postgres} PGOPTIONS='-c statement_timeout=8000 -c jit=off'
db=${1:-learnora}
t() { # who, name, query
  local out; out=$(psql -d "$db" -qAt -v ON_ERROR_STOP=0 <<Q 2>&1
begin; select set_config('request.jwt.claim.sub', public.u('u',$1)::text, true) as x \gset
select set_config('request.jwt.claims', json_build_object('sub',public.u('u',$1),'role','authenticated')::text, true) as x \gset
set local role authenticated;
select count(*) from (select 1) w \g /dev/null
\timing on
$3;
\timing off
rollback;
Q
  ); printf '%9s ms  %-9s %-34s %s\n' "$(grep -oP 'Time: \K[0-9.]+' <<<"$out" | tail -1)" "u$1" "$2" "$(grep -m1 ERROR <<<"$out" | cut -c1-110)$(grep -v '^Time' <<<"$out" | wc -c | awk '{printf " %d KB", $1/1024}')"; }
f() { t "$1" "$2" "select public.$2($3)"; }
c="u('c',1)"
L=2 P=1 E=100
for fn in my_learning_profile my_knowledge_map memory_forge_due my_study_focus my_learning_rhythm my_calibration my_future_self my_entitlements my_credit_bank my_exam_papers list_diagnostic_targets discoverable_learning_connections chemlab_my_assignments; do f $L $fn; done
f $L diagnostic_start "public.u('k',250)"; f $L practice_question "public.u('k',9),'retrieval'"; f $L record_lesson_progress "(select l.id from public.lessons l join public.course_modules m on m.id=l.module_id where m.course_id=public.$c limit 1),100"
t $L 'my courses'        "select e.course_id, c.title from public.enrolments e join public.courses c on c.id=e.course_id where e.learner_id=public.u('u',$L)"
t $L 'course catalogue'  "select id,title,summary from public.courses where publication_status='published' order by published_at desc limit 100"
t $L 'modules'           "select * from public.course_modules where course_id=public.$c order by position"
t $L 'lessons of a course' "select l.* from public.lessons l where l.module_id in (select id from public.course_modules where course_id=public.$c) order by position"
t $L 'my progress'       "select lesson_id,status from public.learning_progress where learner_id=public.u('u',$L)"
t $L 'assessment questions' "select id,prompt,options from public.assessment_questions where assessment_id=public.u('s',1) order by position"
t $L 'my attempts'       "select id,score from public.assessment_attempts where assessment_id=public.u('s',1) and learner_id=public.u('u',$L)"
t $L 'notifications'     "select * from public.user_notifications where recipient_user_id=public.u('u',$L) order by created_at desc limit 50"
f $P guardian_portal_snapshot; f $P guardian_parent_workspace "public.u('u',2)"; f $P guardian_coach_card "public.u('u',2)"; f $P learner_risk_overview "public.u('u',2)"
T=300   # teaches course 1, which has 20,000 learners
f $T get_educator_course_roster "public.$c"; f $T get_educator_learner_progress "public.$c,public.u('u',$L)"
cls=$(psql -d $db -Atc "select quote_literal(class_id) from public.class_memberships where user_id=public.u('u',$E) and role='educator' limit 1")
for fn in get_educator_class_roster class_mastery_insights class_intervention_groups; do f $E $fn "$cls"; done
t $L 'live classes'      "select id,title from public.live_class_sessions order by scheduled_start limit 50"
t $E 'classes'           "select id,name from public.institution_classes order by created_at desc limit 50"
t $T 'marking count'     "$(psql -d $db -Atc "select case when to_regprocedure('public.my_marking_count()') is null then 'select count(*) from public.assessment_attempts where status=''submitted''' else 'select public.my_marking_count()' end")"
t $E 'institutions'      "select id,name from public.organisations order by created_at desc"
t $E 'competencies'      "select id,code,title from public.competencies order by sort_order"
