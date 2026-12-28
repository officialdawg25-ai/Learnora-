-- Made-up data only, for measuring speed on a throwaway LOCAL database. :s = 1 gives 200,000 learners, 1,000,000 marked attempts,
-- 4,000,000 pieces of evidence. u(kind, n) names a row. Not curriculum content.
create or replace function public.u(k text, i integer) returns uuid language sql immutable as $$ select md5(k || i)::uuid $$;
set session_replication_role = replica;      -- no triggers or foreign-key checks while loading
set work_mem = '256MB';
select (200000 * :s)::int as m, greatest(200, (2000 * :s)::int) as c \gset
insert into auth.users (id, email) select u('u', i), 'l' || i || '@example.test' from generate_series(1, :m) i;
insert into public.profiles (id, display_name, date_of_birth, created_at) select u('u', i), 'Learner ' || i, date '2010-01-01', now() - random() * interval '500 days' from generate_series(1, :m) i on conflict (id) do nothing;
insert into public.user_roles (user_id, role, status, source) select u('u', i), case when i % 100 = 0 then 'educator' when i % 10 = 1 then 'parent_guardian' else 'learner' end, 'active', 'self_service' from generate_series(1, :m) i;
insert into public.organisations (id, name, slug, organisation_type, created_by, status) select u('o', i), 'School ' || i, 'load-school-' || i, 'school', u('u', 100 * i), 'active' from generate_series(1, greatest(5, :c / 20)) i;
insert into public.academies (id, owner_user_id, name, slug, status) select u('a', i), u('u', 100 * (1 + i % (:m / 100))), 'Academy ' || i, 'load-academy-' || i, 'published' from generate_series(1, :c / 10) i;
insert into public.courses (id, academy_id, created_by, title, slug, subject, access_type, price_minor, publication_status, published_at)
  select u('c', i), u('a', 1 + i % (:c / 10)), u('u', 100 * (1 + (1 + i % (:c / 10)) % (:m / 100))), 'Course ' || i, 'load-course-' || i, 'Mathematics', 'free', 0, 'published', now() from generate_series(1, :c) i;
insert into public.course_modules (id, course_id, title, position) select u('m', i), u('c', 1 + i % :c), 'Module ' || i, i / :c from generate_series(1, :c * 5) i;
insert into public.lessons (id, module_id, title, lesson_type, content, position, estimated_minutes) select u('l', i), u('m', 1 + i % (:c * 5)), 'Lesson ' || i, 'text', jsonb_build_object('body', repeat('Reading text. ', 60)), i / (:c * 5), 10 from generate_series(1, :c * 20) i;
insert into public.enrolments (course_id, learner_id, status, source) select distinct u('c', 1 + (random() * (:c - 1))::int), u('u', i), 'active', 'self_service' from generate_series(1, :m) i, generate_series(1, 3) j;
insert into public.enrolments (course_id, learner_id, status, source) select u('c', 1), u('u', i), 'active', 'self_service' from generate_series(1, least(:m, 20000)) i on conflict do nothing;
insert into public.assessments (id, course_id, created_by, title, assessment_type, settings, publication_status) select u('s', i), u('c', 1 + (i - 1) % :c), u('u', 100), 'Test ' || i, case when i % 2 = 0 then 'practice' else 'summative' end, '{"attempt_limit":50}', 'published' from generate_series(1, :c * 2) i;
insert into public.assessment_questions (id, assessment_id, question_type, prompt, options, points, position)
  select u('q', i), u('s', 1 + (i - 1) / 10), 'multiple_choice', 'Question ' || i, '[{"id":"a","text":"One"},{"id":"b","text":"Two"},{"id":"c","text":"Three"}]', 1, (i - 1) % 10 from generate_series(1, :c * 20) i;
insert into public.assessment_question_keys (question_id, correct_answer) select u('q', i), '"a"' from generate_series(1, :c * 20) i;
insert into public.competency_frameworks (id, code, name, status, subject, source_title, reviewed_at) values (u('f', 1), 'LOAD-1', 'Load framework', 'published', 'Mathematics', 'Made-up data, not a curriculum', now());
insert into public.competencies (id, framework_id, code, title, sort_order) select u('k', i), u('f', 1), 'K' || i, 'Topic ' || i, i from generate_series(1, 500) i;
insert into public.competency_prerequisites (competency_id, prerequisite_competency_id) select u('k', i), u('k', i - 1) from generate_series(2, 500) i;
insert into public.question_competencies (question_id, competency_id, weight, use_in_diagnostics) select u('q', i), u('k', 1 + i % 500), 1, true from generate_series(1, :c * 20) i;
insert into public.assessment_attempts (id, assessment_id, learner_id, attempt_number, status, answers, score, submitted_at, graded_at, created_at)
  select u('t', i), u('s', 1 + (random() * (:c * 2 - 1))::int), u('u', 1 + i % :m), i / :m + 1, case when i % 20 = 0 then 'submitted' else 'graded' end, '{}', (random() * 100)::int, d, d, d from (select i, now() - random() * interval '300 days' as d from generate_series(1, :m * 5) i) x on conflict do nothing;
insert into public.learner_competency_evidence (learner_user_id, competency_id, evidence_type, score_value, score_scale, created_at)
  select u('u', 1 + i % :m), u('k', 1 + (random() * 499)::int), (array['assessment','retrieval','retrieval','diagnostic'])[1 + i % 4], (random() * 100)::int, 'percent', now() - random() * interval '300 days' from generate_series(1, :m * 20) i;
insert into public.learner_competency_mastery (learner_user_id, competency_id, mastery_state, evidence_count, confidence, certainty)
  select distinct on (1, 2) u('u', 1 + i % :m), u('k', 1 + (random() * 499)::int), (array['introduced','developing','demonstrated','mastered'])[1 + i % 4], 3, .6, 'provisional' from generate_series(1, :m * 10) i;
insert into public.review_schedule (learner_user_id, competency_id, due_on, interval_days) select learner_user_id, competency_id, current_date + (random() * 40 - 20)::int, 5 from public.learner_competency_mastery;
insert into public.learning_progress (learner_id, lesson_id, status, progress_percent) select distinct u('u', 1 + i % :m), u('l', 1 + (random() * (:c * 20 - 1))::int), 'completed', 100 from generate_series(1, :m * 5) i;
insert into public.user_notifications (recipient_user_id, notification_type, title, body, resource_id, created_at, read_at) select u('u', 1 + i % :m), 'exam_marked', 'Marked', 'Your paper was marked.', u('t', i), now() - random() * interval '90 days', case when random() < .6 then now() end from generate_series(1, :m * 5) i;
insert into public.guardian_relationships (guardian_user_id, learner_user_id, relationship_type, status, consent_scopes, consent_version, verified_by, verified_at, learner_consent_status, learner_consent_at, learner_consent_version)
  select u('u', 10 * i + 1), u('u', 10 * i + j), 'parent', 'active', array['learning_progress','assessment_reports'], 'v1', u('u', 100), now(), 'approved', now(), 'v1' from generate_series(0, :m / 10 - 1) i, generate_series(2, 3) j;
insert into public.institution_classes (id, organisation_id, name, status, created_by) select u('g', i), u('o', 1 + i % greatest(5, :c / 20)), 'Class ' || i, 'active', u('u', 100) from generate_series(1, :m / 40) i;
insert into public.class_memberships (class_id, user_id, role, status, created_by) select u('g', 1 + i / 40), u('u', i), 'learner', 'active', u('u', 100) from generate_series(1, :m - 40) i on conflict do nothing;
insert into public.class_memberships (class_id, user_id, role, status, created_by) select u('g', i), u('u', 100 * (1 + i % (:m / 100))), 'educator', 'active', u('u', 100) from generate_series(1, :m / 40) i on conflict do nothing;
insert into public.class_courses (class_id, course_id, assigned_by) select u('g', i), u('c', 1 + i % :c), u('u', 100) from generate_series(1, :m / 40) i on conflict do nothing;
insert into public.family_attendance_records (learner_user_id, attendance_date, attendance_status) select u('u', i), current_date - d, 'present' from generate_series(2, :m, 10) i, generate_series(1, 200) d on conflict do nothing;
insert into public.live_class_sessions (class_id, educator_user_id, title, scheduled_start, scheduled_end, status, created_by) select u('g', 1 + i % (:m / 40)), u('u', 100), 'Class ' || i, now() - interval '200 days' + i % 210 * interval '1 day', now() - interval '200 days' + i % 210 * interval '1 day' + interval '1 hour', 'scheduled', u('u', 100) from generate_series(1, :m) i;
insert into public.organisation_memberships (organisation_id, user_id, role, status) select u('o', i), u('u', 100 * i + 5), 'admin', 'active' from generate_series(1, greatest(5, :c / 20)) i;
update public.user_roles set role = 'institution' where user_id in (select user_id from public.organisation_memberships);
set session_replication_role = default;
analyze;
