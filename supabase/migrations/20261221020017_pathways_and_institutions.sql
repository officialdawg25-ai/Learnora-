-- Learnora 2.0 Phases 6 and 7 (the parts that need no partner, hardware or reviewer).
--
-- Phase 6, academic pathways
--   1. Opportunity curation (O-01): a curator adds a record with its official
--      source; a different person verifies it; only then is it published.
--      Records are flagged for review 90 days after verification or 14 days
--      before the deadline, and hidden from learners 180 days after
--      verification, after the deadline, or when the source link is reported broken.
--   2. My Future Self (O-02): the learner's own aspiration and steps, private to
--      them, shown next to verified opportunity records only. Learnora does not
--      state admission requirements; it links to the official source.
--
-- Phase 7, institutional expansion
--   3. Roster CSV import and export (N-02): staff of an active organisation
--      invite existing Learnora accounts to a class by email. No accounts are
--      created and no email is sent. Limited to 500 rows a day, audited.
--   4. Institution coverage dashboard (N-01): topic mastery per class with
--      small-cell suppression (fewer than 5 learners is never shown).
--
-- Phase 5 shared-device profiles (R-03) and printable sheets (R-05) run on the
-- device and need no database change.
--
-- Additive except: the learner-facing select policies on learning_opportunities
-- now also require verification and a working source. Production has no
-- opportunity records, so nothing published disappears.
-- Rollback (manual; owner approval): recreate opportunities_select_published and
-- opportunities_select_published_anon from 20261122145700_role_aware_learning_experience.sql,
-- drop the columns, tables and functions created below; set verification_source and
-- verified_at back to not null only if no draft lacks them.

-- ---------------------------------------------------------------------------
-- 1. Opportunity curation
-- ---------------------------------------------------------------------------
alter table public.learning_opportunities
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists verified_by uuid references public.profiles(id) on delete set null,
  add column if not exists source_status text not null default 'unchecked' check (source_status in ('unchecked','ok','broken')),
  add column if not exists source_checked_at timestamptz,
  add column if not exists curation_notes text check (curation_notes is null or length(curation_notes) <= 2000);
-- A draft has not been checked yet, so it has no check note or check time.
-- The constraint below requires both on every published record instead.
alter table public.learning_opportunities
  alter column verification_source drop not null,
  alter column verified_at drop not null;
alter table public.learning_opportunities
  add constraint learning_opportunities_published_is_verified check (
    publication_status <> 'published'
    or (source_url ~ '^https://' and verified_at is not null and verified_by is not null
        and (created_by is null or verified_by <> created_by) and coalesce(btrim(verification_source), '') <> ''));

-- What learners may see: published, verified within 180 days, deadline not passed, source not broken.
create or replace function private.opportunity_is_current(o public.learning_opportunities)
returns boolean language sql stable set search_path = ''
as $$
  select o.publication_status = 'published' and o.verified_at > now() - interval '180 days'
     and (o.deadline is null or o.deadline >= (now() at time zone 'Africa/Johannesburg')::date)
     and o.source_status <> 'broken';
$$;
revoke all on function private.opportunity_is_current(public.learning_opportunities) from public, anon, authenticated;
-- The two select policies below repeat this condition inline (keep them in step).

drop policy if exists opportunities_select_published on public.learning_opportunities;
create policy opportunities_select_published on public.learning_opportunities for select to authenticated
using (publication_status = 'published' and verified_at > now() - interval '180 days'
  and (deadline is null or deadline >= (now() at time zone 'Africa/Johannesburg')::date) and source_status <> 'broken');
drop policy if exists opportunities_select_published_anon on public.learning_opportunities;
create policy opportunities_select_published_anon on public.learning_opportunities for select to anon
using (publication_status = 'published' and verified_at > now() - interval '180 days'
  and (deadline is null or deadline >= (now() at time zone 'Africa/Johannesburg')::date) and source_status <> 'broken');

create or replace function public.upsert_opportunity(p jsonb)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid := nullif(p->>'id', '')::uuid;
begin
  if not private.has_platform_permission(v_uid, 'opportunity:curate') then
    raise exception 'You do not have permission to curate opportunities.' using errcode = '42501';
  end if;
  if coalesce(p->>'source_url', '') !~ '^https://' then raise exception 'Add the official https source link.' using errcode = '22023'; end if;
  if v_id is null then
    insert into public.learning_opportunities(title, provider_name, opportunity_type, description, source_url, application_url, region, country_code,
                                              deadline, eligibility, publication_status, created_by, curation_notes)
    values (btrim(p->>'title'), btrim(p->>'provider_name'), p->>'opportunity_type', p->>'description', btrim(p->>'source_url'),
            nullif(btrim(p->>'application_url'), ''), p->>'region', coalesce(nullif(p->>'country_code', ''), 'ZA'),
            nullif(p->>'deadline', '')::date, coalesce(p->'eligibility', '{}'::jsonb), 'draft', v_uid, p->>'curation_notes')
    returning id into v_id;
  else
    -- any edit needs a fresh verification by someone else
    update public.learning_opportunities
       set title = btrim(p->>'title'), provider_name = btrim(p->>'provider_name'), opportunity_type = p->>'opportunity_type',
           description = p->>'description', source_url = btrim(p->>'source_url'), application_url = nullif(btrim(p->>'application_url'), ''),
           region = p->>'region', deadline = nullif(p->>'deadline', '')::date, eligibility = coalesce(p->'eligibility', '{}'::jsonb),
           curation_notes = p->>'curation_notes', publication_status = 'draft', verified_at = null, verified_by = null,
           verification_source = null, source_status = 'unchecked', created_by = v_uid, updated_at = now()
     where id = v_id;
    if not found then raise exception 'Opportunity not found.' using errcode = 'P0002'; end if;
  end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'opportunity.edited', 'learning_opportunity', v_id, jsonb_build_object('source_url', p->>'source_url'));
  return v_id;
end;
$$;

-- The verifier opens the official source, confirms each field and records what they checked.
create or replace function public.verify_opportunity(p_id uuid, p_decision text, p_checked text)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); o public.learning_opportunities%rowtype;
begin
  if not private.has_platform_permission(v_uid, 'opportunity:verify') then
    raise exception 'You do not have permission to verify opportunities.' using errcode = '42501';
  end if;
  select * into o from public.learning_opportunities where id = p_id for update;
  if not found then raise exception 'Opportunity not found.' using errcode = 'P0002'; end if;
  if p_decision not in ('publish','return','withdraw') then raise exception 'Decision must be publish, return or withdraw.' using errcode = '22023'; end if;
  if coalesce(btrim(p_checked), '') = '' then raise exception 'Say what you checked on the official source.' using errcode = '22023'; end if;
  if p_decision = 'publish' and o.created_by = v_uid then raise exception 'A different person must verify a record you added.' using errcode = '42501'; end if;
  update public.learning_opportunities
     set publication_status = case p_decision when 'publish' then 'published' when 'withdraw' then 'withdrawn' else 'draft' end,
         verified_by = case when p_decision = 'publish' then v_uid else verified_by end,
         verified_at = case when p_decision = 'publish' then now() else verified_at end,
         verification_source = case when p_decision = 'publish' then btrim(p_checked) else verification_source end,
         source_status = case when p_decision = 'publish' then 'ok' else source_status end,
         source_checked_at = case when p_decision = 'publish' then now() else source_checked_at end,
         curation_notes = case when p_decision = 'return' then btrim(p_checked) else curation_notes end, updated_at = now()
   where id = p_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'opportunity.' || p_decision, 'learning_opportunity', p_id, jsonb_build_object('checked', p_checked));
  return p_decision;
end;
$$;

-- Curators and verifiers mark a source link broken (hides it) or working again.
create or replace function public.mark_opportunity_source(p_id uuid, p_status text)
returns text language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if not (private.has_platform_permission(v_uid, 'opportunity:curate') or private.has_platform_permission(v_uid, 'opportunity:verify')) then
    raise exception 'You do not have permission to check sources.' using errcode = '42501';
  end if;
  if p_status not in ('ok','broken') then raise exception 'Status must be ok or broken.' using errcode = '22023'; end if;
  update public.learning_opportunities set source_status = p_status, source_checked_at = now(), updated_at = now() where id = p_id;
  if not found then raise exception 'Opportunity not found.' using errcode = 'P0002'; end if;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'opportunity.source_' || p_status, 'learning_opportunity', p_id, '{}'::jsonb);
  return p_status;
end;
$$;

create or replace function public.list_opportunities_for_curation()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_today date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if not (private.has_platform_permission(auth.uid(), 'opportunity:curate') or private.has_platform_permission(auth.uid(), 'opportunity:verify')) then
    raise exception 'You do not have permission to curate opportunities.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(o) || jsonb_build_object(
      'added_by', a.display_name, 'verified_by_name', v.display_name,
      'visible_to_learners', private.opportunity_is_current(o),
      'flags', to_jsonb(array_remove(array[
         case when o.publication_status = 'published' and o.verified_at < now() - interval '90 days' then 'review_due' end,
         case when o.publication_status = 'published' and o.verified_at < now() - interval '180 days' then 'hidden_stale' end,
         case when o.deadline is not null and o.deadline >= v_today and o.deadline <= v_today + 14 then 'deadline_soon' end,
         case when o.deadline is not null and o.deadline < v_today then 'deadline_passed' end,
         case when o.source_status = 'broken' then 'source_broken' end], null)))
      order by (o.publication_status = 'draft') desc, o.updated_at desc)
    from public.learning_opportunities o
    left join public.profiles a on a.id = o.created_by left join public.profiles v on v.id = o.verified_by), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. My Future Self
-- ---------------------------------------------------------------------------
create table public.learner_aspirations (
  learner_user_id uuid primary key references public.profiles(id) on delete cascade,
  statement text not null check (length(btrim(statement)) between 3 and 500),
  interests text[] not null default '{}' check (cardinality(interests) <= 10),
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 20),
  updated_at timestamptz not null default now()
);
alter table public.learner_aspirations enable row level security;
revoke all on public.learner_aspirations from anon, authenticated;
grant select on public.learner_aspirations to authenticated;
grant all on public.learner_aspirations to service_role;
create policy learner_aspirations_select_self on public.learner_aspirations for select to authenticated using (learner_user_id = (select auth.uid()));

create or replace function public.save_my_aspiration(p_statement text, p_interests text[], p_steps jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_steps jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('text', left(btrim(x->>'text'), 200), 'done', coalesce((x->>'done')::boolean, false))), '[]'::jsonb)
    into v_steps from jsonb_array_elements(coalesce(p_steps, '[]'::jsonb)) x where coalesce(btrim(x->>'text'), '') <> '';
  insert into public.learner_aspirations(learner_user_id, statement, interests, steps)
  values (auth.uid(), btrim(p_statement),
          coalesce((select array_agg(distinct lower(left(btrim(i), 40))) from unnest(p_interests) i where btrim(i) <> ''), '{}'), v_steps)
  on conflict (learner_user_id) do update set statement = excluded.statement, interests = excluded.interests, steps = excluded.steps, updated_at = now();
  return public.my_future_self();
end;
$$;

create or replace function public.my_future_self()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'aspiration', (select to_jsonb(a) - 'learner_user_id' from public.learner_aspirations a where a.learner_user_id = auth.uid()),
    'related', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'provider_name', o.provider_name, 'type', o.opportunity_type,
                   'deadline', o.deadline, 'source_url', o.source_url, 'application_url', o.application_url, 'verified_at', o.verified_at) order by o.deadline nulls last)
       from public.learning_opportunities o, public.learner_aspirations a
      where a.learner_user_id = auth.uid() and private.opportunity_is_current(o)
        and exists (select 1 from unnest(a.interests) i where o.title ilike '%' || i || '%' or o.description ilike '%' || i || '%' or o.opportunity_type ilike '%' || i || '%')), '[]'::jsonb),
    'note', 'Requirements change every year. Always check the institution''s official page before you decide. Learnora shows only records a person has checked against the official source.')
  where auth.uid() is not null;
$$;

-- ---------------------------------------------------------------------------
-- 3. Roster CSV import and export
-- ---------------------------------------------------------------------------
create table public.roster_imports (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.institution_classes(id) on delete cascade,
  imported_by uuid not null references public.profiles(id) on delete cascade,
  rows_total integer not null, invited integer not null, already_member integer not null, not_found integer not null, rejected integer not null,
  created_at timestamptz not null default now()
);
create index roster_imports_by_idx on public.roster_imports(imported_by, created_at);
alter table public.roster_imports enable row level security;
revoke all on public.roster_imports from anon, authenticated;
grant all on public.roster_imports to service_role;

create or replace function private.can_manage_class(p_class uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.institution_classes c join public.organisations o on o.id = c.organisation_id
                  where c.id = p_class and o.status = 'active'
                    and private.has_active_membership(c.organisation_id, array['owner','admin','academic_manager','department_head']));
$$;
revoke all on function private.can_manage_class(uuid) from public, anon, authenticated;

-- p_rows: [{"email": "...", "role": "learner"|"educator"|"assistant"}]. Only existing accounts are invited.
create or replace function public.import_class_roster(p_class uuid, p_rows jsonb)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid(); e jsonb; v_email text; v_role text; v_user uuid; v_res jsonb := '[]'::jsonb;
  n_inv int := 0; n_mem int := 0; n_nf int := 0; n_rej int := 0; v_total int;
begin
  if not private.can_manage_class(p_class) then raise exception 'Only the managers of an active organisation can import a roster.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Send a list of rows.' using errcode = '22023'; end if;
  v_total := jsonb_array_length(p_rows);
  if v_total = 0 or v_total > 200 then raise exception 'Import between 1 and 200 rows at a time.' using errcode = '22023'; end if;
  if coalesce((select sum(rows_total) from public.roster_imports where imported_by = v_uid and created_at > now() - interval '1 day'), 0) + v_total > 500 then
    raise exception 'You can import up to 500 rows a day.' using errcode = 'P0001';
  end if;
  for e in select x from jsonb_array_elements(p_rows) x loop
    v_email := lower(btrim(coalesce(e->>'email', ''))); v_role := coalesce(nullif(lower(btrim(e->>'role')), ''), 'learner');
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or v_role not in ('learner','educator','assistant') then
      n_rej := n_rej + 1; v_res := v_res || jsonb_build_array(jsonb_build_object('email', left(v_email, 120), 'result', 'rejected', 'reason', 'Check the email and role')); continue;
    end if;
    select id into v_user from auth.users where lower(email) = v_email limit 1;
    if v_user is null then
      n_nf := n_nf + 1; v_res := v_res || jsonb_build_array(jsonb_build_object('email', v_email, 'result', 'not_found', 'reason', 'No Learnora account uses this email yet. Ask them to sign up, then import again.'));
    elsif exists (select 1 from public.class_memberships where class_id = p_class and user_id = v_user and role = v_role and status in ('invited','active')) then
      n_mem := n_mem + 1; v_res := v_res || jsonb_build_array(jsonb_build_object('email', v_email, 'result', 'already_member'));
    else
      insert into public.class_memberships(class_id, user_id, role, status, created_by) values (p_class, v_user, v_role, 'invited', v_uid)
      on conflict (class_id, user_id, role) do update set status = 'invited';
      n_inv := n_inv + 1; v_res := v_res || jsonb_build_array(jsonb_build_object('email', v_email, 'result', 'invited'));
    end if;
  end loop;
  insert into public.roster_imports(class_id, imported_by, rows_total, invited, already_member, not_found, rejected)
  values (p_class, v_uid, v_total, n_inv, n_mem, n_nf, n_rej);
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'class_roster.imported', 'institution_class', p_class, jsonb_build_object('rows', v_total, 'invited', n_inv, 'not_found', n_nf, 'rejected', n_rej));
  return jsonb_build_object('invited', n_inv, 'already_member', n_mem, 'not_found', n_nf, 'rejected', n_rej, 'rows', v_res,
    'note', 'Invited people accept the invitation in Learnora before they join the class. No email was sent.');
end;
$$;

-- Export: names, roles and status only. Emails are not exported.
create or replace function public.export_class_roster(p_class uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.can_manage_class(p_class) or private.is_class_staff(p_class)) then
    raise exception 'Only the staff of this class can export its roster.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(nullif(btrim(p.display_name), ''), 'Member'), 'role', cm.role, 'status', cm.status,
                    'added_on', (cm.created_at at time zone 'Africa/Johannesburg')::date) order by cm.role, p.display_name)
            from public.class_memberships cm left join public.profiles p on p.id = cm.user_id
           where cm.class_id = p_class and cm.status in ('invited','active')), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Institution coverage dashboard with small-cell suppression
-- ---------------------------------------------------------------------------
create or replace function public.institution_coverage(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_min int := 5;
begin
  if not private.has_active_membership(p_org, array['owner','admin','academic_manager','department_head']) then
    raise exception 'Only organisation managers can see coverage.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'min_group', v_min,
    'classes', coalesce((select jsonb_agg(jsonb_build_object('class_id', c.id, 'name', c.name, 'grade_or_level', c.grade_or_level,
         'learners', case when x.n >= v_min then x.n end, 'suppressed', x.n < v_min) order by c.name)
       from public.institution_classes c
       cross join lateral (select count(*) n from public.class_memberships cm where cm.class_id = c.id and cm.role = 'learner' and cm.status = 'active') x
      where c.organisation_id = p_org and c.status <> 'archived'), '[]'::jsonb),
    'topics', coalesce((select jsonb_agg(t order by t->>'class', t->>'topic') from (
       -- the split is shown only when both parts have at least 5 learners; otherwise one part would reveal the other
       select jsonb_build_object('class', c.name, 'topic', co.title, 'learners_with_evidence', count(*),
                'split_suppressed', least(count(*) filter (where m.mastery_state in ('introduced','developing')),
                                          count(*) filter (where m.mastery_state in ('demonstrated','mastered'))) < v_min,
                'developing_or_below', case when least(count(*) filter (where m.mastery_state in ('introduced','developing')),
                                          count(*) filter (where m.mastery_state in ('demonstrated','mastered'))) >= v_min
                                       then count(*) filter (where m.mastery_state in ('introduced','developing')) end,
                'demonstrated_or_mastered', case when least(count(*) filter (where m.mastery_state in ('introduced','developing')),
                                          count(*) filter (where m.mastery_state in ('demonstrated','mastered'))) >= v_min
                                       then count(*) filter (where m.mastery_state in ('demonstrated','mastered')) end) t
         from public.institution_classes c
         join public.class_memberships cm on cm.class_id = c.id and cm.role = 'learner' and cm.status = 'active'
         join public.learner_competency_mastery m on m.learner_user_id = cm.user_id
         join public.competencies co on co.id = m.competency_id
        where c.organisation_id = p_org
        group by c.id, c.name, co.id, co.title
       having count(*) >= v_min) z), '[]'::jsonb),
    'note', 'Groups smaller than 5 learners are not shown, so no individual can be identified. Figures describe evidence so far, not ability.');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'upsert_opportunity(jsonb)','verify_opportunity(uuid,text,text)','mark_opportunity_source(uuid,text)','list_opportunities_for_curation()',
    'save_my_aspiration(text,text[],jsonb)','my_future_self()','import_class_roster(uuid,jsonb)','export_class_roster(uuid)','institution_coverage(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
