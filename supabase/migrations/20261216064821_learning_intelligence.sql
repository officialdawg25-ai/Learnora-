-- Learning intelligence: explainable mastery, risk signals and study focus.
--
-- Everything here is rule-based and explainable. Each result records the
-- evidence and the rule that produced it in plain language. Signals are
-- prompts for a supportive conversation; they never decide progression,
-- exclusion, grading or certification, and they are not diagnoses.
--
-- Rule version: rules-v1. Thresholds are listed in the comments below and are
-- repeated in each rationale so learners, guardians and educators can see why.

-- ---------------------------------------------------------------------------
-- 1. Mastery from competency evidence
-- ---------------------------------------------------------------------------
-- Normalise a score to 0..1. Scales: null/'percent'/'%' => out of 100;
-- a plain number (e.g. '20') => out of that number; anything else => unscored.
create or replace function private.normalised_score(p_value numeric, p_scale text)
returns numeric language sql immutable set search_path = ''
as $$
  select case
    when p_value is null then null
    when p_scale is null or lower(trim(p_scale)) in ('percent','%','percentage') then least(greatest(p_value / 100.0, 0), 1)
    when trim(p_scale) ~ '^[0-9]+(\.[0-9]+)?$' and trim(p_scale)::numeric > 0 then least(greatest(p_value / trim(p_scale)::numeric, 0), 1)
    else null end;
$$;

-- mastered:     >= 3 pieces of evidence, recency-weighted average >= 80%, latest >= 70%
-- demonstrated: >= 2 pieces of evidence, recency-weighted average >= 65%
-- developing:   recency-weighted average >= 40%, or evidence without scores
-- introduced:   otherwise
create or replace function private.evaluate_competency_mastery(p_learner uuid, p_competency uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count int; v_weighted numeric; v_latest numeric; v_state text; v_scored int;
begin
  select count(*) into v_count from public.learner_competency_evidence e
   where e.learner_user_id = p_learner and e.competency_id = p_competency and e.verification_status <> 'rejected';
  if v_count = 0 then
    delete from public.learner_competency_mastery where learner_user_id = p_learner and competency_id = p_competency;
    return;
  end if;
  with scored as (
    select private.normalised_score(e.score_value, e.score_scale) s,
           row_number() over (order by e.created_at desc) rn
      from public.learner_competency_evidence e
     where e.learner_user_id = p_learner and e.competency_id = p_competency
       and e.verification_status <> 'rejected'
       and private.normalised_score(e.score_value, e.score_scale) is not null)
  select count(*), sum(s * (6 - rn)) / nullif(sum(6 - rn), 0), max(s) filter (where rn = 1)
    into v_scored, v_weighted, v_latest
    from scored where rn <= 5;

  v_state := case
    when v_count >= 3 and v_weighted >= 0.80 and v_latest >= 0.70 then 'mastered'
    when v_count >= 2 and v_weighted >= 0.65 then 'demonstrated'
    when v_weighted is null or v_weighted >= 0.40 then 'developing'
    else 'introduced' end;

  insert into public.learner_competency_mastery(learner_user_id, competency_id, mastery_state, evidence_count, confidence, rationale, evaluated_at, evaluator_version)
  values (p_learner, p_competency, v_state, v_count, round(least(1.0, v_count / 5.0), 2),
    format('Based on %s piece(s) of evidence%s. %s',
      v_count,
      case when v_weighted is null then ' with no scores yet'
           else format('; recent weighted average %s%%, most recent %s%%', round(v_weighted * 100), round(v_latest * 100)) end,
      case v_state
        when 'mastered' then 'Mastered needs at least 3 pieces of evidence, an average of 80% or more and a latest result of at least 70%.'
        when 'demonstrated' then 'Demonstrated needs at least 2 pieces of evidence and an average of 65% or more. Mastered needs 3 or more pieces averaging 80%.'
        when 'developing' then 'Developing: keep practising. Demonstrated needs at least 2 pieces of evidence averaging 65% or more.'
        else 'Introduced: this topic needs more practice and support before the next step.' end),
    now(), 'rules-v1')
  on conflict (learner_user_id, competency_id) do update
    set mastery_state = excluded.mastery_state, evidence_count = excluded.evidence_count,
        confidence = excluded.confidence, rationale = excluded.rationale,
        evaluated_at = excluded.evaluated_at, evaluator_version = excluded.evaluator_version;
end;
$$;
revoke all on function private.evaluate_competency_mastery(uuid, uuid) from public, anon, authenticated;

create or replace function private.on_competency_evidence_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op in ('UPDATE','DELETE') then perform private.evaluate_competency_mastery(old.learner_user_id, old.competency_id); end if;
  if tg_op in ('INSERT','UPDATE') then perform private.evaluate_competency_mastery(new.learner_user_id, new.competency_id); end if;
  return null;
end;
$$;
revoke all on function private.on_competency_evidence_change() from public, anon, authenticated;
create trigger learner_competency_evidence_mastery
  after insert or update or delete on public.learner_competency_evidence
  for each row execute function private.on_competency_evidence_change();

-- Guardians with learning_progress consent may read mastery (previously learner-only).
create policy competency_mastery_select_guardian on public.learner_competency_mastery
  for select to authenticated using (private.guardian_has_scope(learner_user_id, 'learning_progress'));

-- ---------------------------------------------------------------------------
-- 2. Explainable risk signals
-- ---------------------------------------------------------------------------
create table public.learner_risk_signals (
  id uuid primary key default gen_random_uuid(),
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  signal_type text not null check (signal_type in ('inactivity','low_scores','falling_scores','attendance','missed_live_classes')),
  severity text not null check (severity in ('low','medium','high')),
  explanation text not null,
  suggested_action text not null,
  evidence jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','acknowledged','resolved')),
  detected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  rule_version text not null default 'rules-v1'
);
create unique index learner_risk_signals_one_open_per_type
  on public.learner_risk_signals(learner_user_id, signal_type) where status <> 'resolved';
create index learner_risk_signals_learner_idx on public.learner_risk_signals(learner_user_id, detected_at desc);
alter table public.learner_risk_signals enable row level security;
-- Reads go through learner_risk_overview(), which applies the guardian plan
-- entitlement; direct table reads are limited to the learner themself.
create policy learner_risk_signals_select_self on public.learner_risk_signals
  for select to authenticated using (learner_user_id = (select auth.uid()));
revoke all on public.learner_risk_signals from anon, authenticated;
grant select on public.learner_risk_signals to authenticated;
grant all on public.learner_risk_signals to service_role;

create or replace function private.upsert_risk_signal(p_learner uuid, p_type text, p_applies boolean, p_severity text, p_explanation text, p_action text, p_evidence jsonb)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_applies then
    insert into public.learner_risk_signals(learner_user_id, signal_type, severity, explanation, suggested_action, evidence)
    values (p_learner, p_type, p_severity, p_explanation, p_action, p_evidence)
    on conflict (learner_user_id, signal_type) where status <> 'resolved' do update
      set severity = excluded.severity, explanation = excluded.explanation, suggested_action = excluded.suggested_action,
          evidence = excluded.evidence, updated_at = now();
  else
    update public.learner_risk_signals set status = 'resolved', resolved_at = now(), updated_at = now()
     where learner_user_id = p_learner and signal_type = p_type and status <> 'resolved';
  end if;
end;
$$;
revoke all on function private.upsert_risk_signal(uuid, text, boolean, text, text, text, jsonb) from public, anon, authenticated;

-- Rules (rules-v1):
--  inactivity:          active enrolment but no lesson activity for 14+ days (medium; 28+ days high)
--  low_scores:          average of the last 3 graded assessments below 50% (high)
--  falling_scores:      last 3 graded average at least 15 points below the previous 3 (medium)
--  attendance:          3+ recorded absences in the last 30 days (medium; 5+ high)
--  missed_live_classes: missed 2+ of the last 4 completed live classes in their classes (low)
create or replace function private.compute_learner_risk_signals(p_learner uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_enrolled boolean; v_last_activity timestamptz; v_days int;
  v_recent numeric; v_previous numeric; v_recent_n int; v_previous_n int;
  v_absences int; v_missed int; v_completed int;
begin
  -- Inactivity
  select exists(select 1 from public.enrolments e where e.learner_id = p_learner and e.status = 'active') into v_enrolled;
  select max(coalesce(lp.last_activity_at, lp.updated_at)) into v_last_activity from public.learning_progress lp where lp.learner_id = p_learner;
  v_last_activity := coalesce(v_last_activity, (select min(e.enrolled_at) from public.enrolments e where e.learner_id = p_learner and e.status = 'active'));
  v_days := floor(extract(epoch from (now() - v_last_activity)) / 86400);
  perform private.upsert_risk_signal(p_learner, 'inactivity', v_enrolled and v_days >= 14,
    case when v_days >= 28 then 'high' else 'medium' end,
    format('No lesson activity for %s days while enrolled in at least one active course.', v_days),
    'Agree on a small, specific next lesson and a time to do it this week.',
    jsonb_build_object('days_since_activity', v_days, 'last_activity_at', v_last_activity));

  -- Scores: graded attempts normalised by the assessment's total points (or treated as % when no points are set).
  with graded as (
    select aa.graded_at,
           case when tp.total > 0 then least(aa.score / tp.total, 1) when aa.score <= 100 then aa.score / 100.0 end * 100 as pct,
           row_number() over (order by aa.graded_at desc) rn
      from public.assessment_attempts aa
      left join lateral (select sum(q.points)::numeric total from public.assessment_questions q where q.assessment_id = aa.assessment_id) tp on true
     where aa.learner_id = p_learner and aa.status <> 'voided' and aa.score is not null and aa.graded_at is not null)
  select avg(pct) filter (where rn <= 3), count(*) filter (where rn <= 3),
         avg(pct) filter (where rn between 4 and 6), count(*) filter (where rn between 4 and 6)
    into v_recent, v_recent_n, v_previous, v_previous_n from graded where pct is not null;
  perform private.upsert_risk_signal(p_learner, 'low_scores', v_recent_n >= 3 and v_recent < 50, 'high',
    format('The average of the last 3 graded assessments is %s%%.', round(v_recent)),
    'Review the topics from these assessments with the educator and use practice questions on the weakest one.',
    jsonb_build_object('recent_average', round(v_recent, 1), 'assessments', v_recent_n));
  perform private.upsert_risk_signal(p_learner, 'falling_scores', v_recent_n >= 3 and v_previous_n >= 3 and v_previous - v_recent >= 15, 'medium',
    format('Recent assessment average (%s%%) is %s points lower than the three before it (%s%%).', round(v_recent), round(v_previous - v_recent), round(v_previous)),
    'Check in about what changed recently: workload, understanding of a new topic, or circumstances at home or school.',
    jsonb_build_object('recent_average', round(v_recent, 1), 'previous_average', round(v_previous, 1)));

  -- Attendance
  select count(*) into v_absences from public.family_attendance_records r
   where r.learner_user_id = p_learner and r.attendance_status = 'absent' and r.attendance_date >= current_date - 30;
  perform private.upsert_risk_signal(p_learner, 'attendance', v_absences >= 3, case when v_absences >= 5 then 'high' else 'medium' end,
    format('%s absences recorded in the last 30 days.', v_absences),
    'Talk with the learner and the school about the reasons and a plan to catch up on missed work.',
    jsonb_build_object('absences_30_days', v_absences));

  -- Live classes
  with recent as (
    select s.id from public.live_class_sessions s
      join public.class_memberships cm on cm.class_id = s.class_id and cm.user_id = p_learner and cm.role = 'learner' and cm.status = 'active'
     where s.status = 'completed' and s.provider = 'livekit'
     order by s.scheduled_start desc limit 4)
  select count(*), count(*) filter (where not exists (select 1 from public.live_session_attendance a where a.session_id = r.id and a.user_id = p_learner and a.join_count > 0))
    into v_completed, v_missed from recent r;
  perform private.upsert_risk_signal(p_learner, 'missed_live_classes', v_completed >= 2 and v_missed >= 2, 'low',
    format('Missed %s of the last %s live classes.', v_missed, v_completed),
    'Check whether the class times work and whether connectivity or data costs are a barrier; audio-only mode uses less data.',
    jsonb_build_object('missed', v_missed, 'of_last', v_completed));
end;
$$;
revoke all on function private.compute_learner_risk_signals(uuid) from public, anon, authenticated;

-- Who may see a learner's signals, and in what capacity.
create or replace function private.risk_viewer_capacity(p_learner uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when auth.uid() is null then null
    when auth.uid() = p_learner then 'learner'
    when exists (select 1 from public.class_memberships staff
                   join public.class_memberships l on l.class_id = staff.class_id and l.user_id = p_learner and l.role = 'learner' and l.status = 'active'
                  where staff.user_id = auth.uid() and staff.status = 'active' and staff.role in ('educator','assistant')) then 'educator'
    when private.guardian_has_scope(p_learner, 'learning_progress') then 'guardian'
    else null end;
$$;
revoke all on function private.risk_viewer_capacity(uuid) from public, anon;

-- Recompute and return a learner's open signals. Guardians need the
-- parent.risk_alerts plan feature (Family Plus); learners and their
-- educators always see them.
create or replace function public.learner_risk_overview(p_learner uuid)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_capacity text; v_ent jsonb;
begin
  v_capacity := private.risk_viewer_capacity(p_learner);
  if v_capacity is null then
    return jsonb_build_object('allowed', false, 'reason', 'not_authorised');
  end if;
  if v_capacity = 'guardian' then
    v_ent := private.resolve_entitlement(auth.uid(), 'parent.risk_alerts');
    if not coalesce((v_ent->>'allowed')::boolean, false) then
      return jsonb_build_object('allowed', false, 'reason', 'not_in_plan', 'upgrade_plans', v_ent->'upgrade_plans');
    end if;
  end if;
  perform private.compute_learner_risk_signals(p_learner);
  return jsonb_build_object('allowed', true, 'capacity', v_capacity, 'rule_version', 'rules-v1',
    'note', 'These signals are prompts for a supportive conversation. They are not judgements and do not affect grades or progression.',
    'signals', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'type', s.signal_type, 'severity', s.severity,
        'explanation', s.explanation, 'suggested_action', s.suggested_action, 'evidence', s.evidence,
        'status', s.status, 'detected_at', s.detected_at) order by case s.severity when 'high' then 0 when 'medium' then 1 else 2 end, s.detected_at desc)
      from public.learner_risk_signals s where s.learner_user_id = p_learner and s.status <> 'resolved'), '[]'::jsonb));
end;
$$;
revoke all on function public.learner_risk_overview(uuid) from public, anon;
grant execute on function public.learner_risk_overview(uuid) to authenticated;

create or replace function public.acknowledge_risk_signal(p_signal_id uuid)
returns void language plpgsql volatile security definer set search_path = ''
as $$
declare v_learner uuid;
begin
  select learner_user_id into v_learner from public.learner_risk_signals where id = p_signal_id;
  if v_learner is null or private.risk_viewer_capacity(v_learner) is null then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  update public.learner_risk_signals set status = 'acknowledged', updated_at = now() where id = p_signal_id and status = 'open';
end;
$$;
revoke all on function public.acknowledge_risk_signal(uuid) from public, anon;
grant execute on function public.acknowledge_risk_signal(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Study focus (feeds the AI study planner with topic names only)
-- ---------------------------------------------------------------------------
create or replace function public.my_study_focus()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'weak_topics', coalesce((select jsonb_agg(jsonb_build_object('competency', c.title, 'state', m.mastery_state, 'rationale', m.rationale)
                                              order by case m.mastery_state when 'introduced' then 0 else 1 end, m.evaluated_at desc)
                              from public.learner_competency_mastery m join public.competencies c on c.id = m.competency_id
                             where m.learner_user_id = auth.uid() and m.mastery_state in ('introduced','developing')), '[]'::jsonb),
    'strong_topics', coalesce((select jsonb_agg(c.title order by c.title)
                              from public.learner_competency_mastery m join public.competencies c on c.id = m.competency_id
                             where m.learner_user_id = auth.uid() and m.mastery_state in ('demonstrated','mastered')), '[]'::jsonb),
    'active_courses', coalesce((select jsonb_agg(co.title order by co.title)
                              from public.enrolments e join public.courses co on co.id = e.course_id
                             where e.learner_id = auth.uid() and e.status = 'active'), '[]'::jsonb))
  where auth.uid() is not null;
$$;
revoke all on function public.my_study_focus() from public, anon;
grant execute on function public.my_study_focus() to authenticated;
