-- Pilot numbers from Learnora's own records. Run by the platform owner in the SQL editor. Read only.
-- Set the schools and the dates in `pilot` first. Groups under 5 learners come out empty on purpose.
with pilot as (
  select o.id, o.name from public.organisations o where o.name = any (array['REPLACE WITH THE SCHOOL NAMES'])
), span as (select timestamptz '2027-01-18' as from_at, timestamptz '2027-03-20' as to_at),
classes as (select c.id, p.name school from public.institution_classes c join pilot p on p.id = c.organisation_id where c.status = 'active'),
members as (select distinct c.school, m.user_id, m.role from public.class_memberships m join classes c on c.id = m.class_id where m.status = 'active'),
work as (select c.school, a.id, a.assigned_by from public.science_assignments a join classes c on c.id = a.class_id, span where a.opens_at >= span.from_at and a.opens_at < span.to_at),
tries as (select w.school, t.* from public.science_attempts t join work w on w.id = t.assignment_id)
select s.school,
  case when s.learners >= 5 then s.learners end as learners,
  case when s.active >= 5 then s.active end as learners_who_started,                                       -- participation
  case when s.active >= 5 then round(s.finished::numeric / nullif(s.active, 0), 2) end as handed_in_each,  -- experiments completed per learner
  case when s.active >= 5 then round(100.0 * s.finished / nullif(s.begun, 0)) end as percent_finished,     -- successful sessions
  case when s.active >= 5 then round(100.0 * s.checked / nullif(s.finished, 0)) end as percent_checked,    -- the server could repeat the work: synchronisation reliability
  case when s.active >= 5 then s.technique end as average_technique,
  s.educators, s.educators_setting_work, s.educators_trained,                                              -- adoption and training
  s.devices_reported, s.devices_with_3d, s.devices_ready_offline, s.problems_reported
from (
  select x.school,
    (select count(*) from members m where m.school = x.school and m.role = 'learner') learners,
    (select count(distinct learner_user_id) from tries t where t.school = x.school) active,
    (select count(*) from tries t where t.school = x.school) begun,
    (select count(*) from tries t where t.school = x.school and t.status <> 'in_progress') finished,
    (select count(*) from tries t where t.school = x.school and t.status = 'verified') checked,
    (select round(avg(100.0 * t.auto_awarded / nullif(t.auto_max, 0))) from tries t where t.school = x.school and t.status = 'verified') technique,
    (select count(*) from members m where m.school = x.school and m.role in ('educator', 'assistant')) educators,
    (select count(distinct assigned_by) from work w where w.school = x.school) educators_setting_work,
    (select count(distinct r.user_id) from public.science_training r join members m on m.user_id = r.user_id and m.school = x.school and m.role in ('educator', 'assistant')) educators_trained,
    d.reports devices_reported, d.works devices_with_3d, d.ready devices_ready_offline, d.problems problems_reported
  from (select name school, id from pilot) x
  left join lateral (select count(*) reports, count(*) filter (where works_3d) works, count(*) filter (where offline_ready) ready, count(*) filter (where issue <> '') problems from public.science_device_reports r, span where r.organisation_id = x.id and r.created_at >= span.from_at and r.created_at < span.to_at) d on true
) s order by s.school;
