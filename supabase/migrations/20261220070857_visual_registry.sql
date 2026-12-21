-- Visual widget registry (blueprint L-02 Concept Visualiser / L-03 Virtual
-- Experiment Studio; design in docs/dvie/). Widget CODE lives in src/visual/;
-- these tables record which versions exist, which live competencies and
-- misconceptions they serve, and the specialist reviews that release them.
--
-- Reuses the intelligence foundation (20261220012438): competencies,
-- misconceptions, private.has_platform_permission(uuid, text),
-- private.competency_is_visible(uuid). Adds permissions 'visual:author' and
-- 'visual:review'. Interacting with a widget writes no evidence.
--
-- Down-script:
--   drop function if exists public.list_visual_templates_for_review(), public.review_visual_template(uuid, text, jsonb, text, text),
--     public.register_visual_template(text, text, text, text[], text, text, text[], text[], integer, smallint),
--     public.set_visual_template_competency(uuid, uuid, jsonb), public.visuals_for_competency(uuid),
--     public.record_visual_gap(uuid, text), private.visual_preset_is_valid(jsonb, text[]);
--   drop table if exists public.visual_coverage_gaps, public.visual_reviews, public.visual_template_misconceptions,
--     public.visual_template_competencies, public.visual_templates;

create table public.visual_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null check (template_key ~ '^[a-z0-9]+(\.[a-z0-9_]+)+$'),
  semver text not null check (semver ~ '^\d+\.\d+\.\d+$'),
  kind text not null check (kind in ('widget','simulation','diagram')),
  teaching_modes text[] not null check (teaching_modes <@ array['visual','interactive']::text[] and cardinality(teaching_modes) > 0),
  -- 'official_source' and 'ai_illustration' are impossible by design: templates
  -- are Learnora code and must never be presented as DBE material.
  provenance_class text not null check (provenance_class in ('programmatic_diagram','interactive_simulation','educator_reviewed')),
  param_keys text[] not null check (cardinality(param_keys) > 0),
  param_schema_sha256 text not null check (param_schema_sha256 ~ '^[0-9a-f]{64}$'),
  assumptions text[] not null default '{}',
  bundle_kb integer not null check (bundle_kb between 1 and 30),
  min_device_tier smallint not null default 0 check (min_device_tier between 0 and 2),
  has_static_fallback boolean not null default true check (has_static_fallback),
  review_status text not null default 'draft' check (review_status in ('draft','in_review','approved','withdrawn')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (template_key, semver)
);

create table public.visual_template_competencies (
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  preset jsonb not null default '{}'::jsonb check (jsonb_typeof(preset) = 'object'),
  primary key (template_id, competency_id)
);
create index visual_template_competencies_competency_idx on public.visual_template_competencies(competency_id);

create table public.visual_template_misconceptions (
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  misconception_id uuid not null references public.misconceptions(id) on delete cascade,
  preset jsonb not null default '{}'::jsonb check (jsonb_typeof(preset) = 'object'),
  primary key (template_id, misconception_id)
);
create index visual_template_misconceptions_misconception_idx on public.visual_template_misconceptions(misconception_id);

create table public.visual_reviews (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  reviewer_id uuid references public.profiles(id) on delete set null,
  decision text not null check (decision in ('approve','request_changes','withdraw')),
  checklist jsonb not null check (jsonb_typeof(checklist) = 'object'),
  cited_source text not null check (length(trim(cited_source)) > 0),
  notes text,
  created_at timestamptz not null default now()
);
create index visual_reviews_template_idx on public.visual_reviews(template_id, created_at desc);
create index visual_reviews_reviewer_idx on public.visual_reviews(reviewer_id);

-- Aggregate only: no learner id is stored.
create table public.visual_coverage_gaps (
  competency_id uuid not null references public.competencies(id) on delete cascade,
  requested_mode text not null check (requested_mode in ('visual','interactive')),
  request_count integer not null default 1 check (request_count > 0),
  last_requested_at timestamptz not null default now(),
  primary key (competency_id, requested_mode)
);

alter table public.visual_templates enable row level security;
alter table public.visual_template_competencies enable row level security;
alter table public.visual_template_misconceptions enable row level security;
alter table public.visual_reviews enable row level security;
alter table public.visual_coverage_gaps enable row level security;

revoke all on public.visual_templates, public.visual_template_competencies, public.visual_template_misconceptions,
  public.visual_reviews, public.visual_coverage_gaps from anon, authenticated;
grant select on public.visual_templates, public.visual_template_competencies, public.visual_template_misconceptions to authenticated;
grant all on public.visual_templates, public.visual_template_competencies, public.visual_template_misconceptions,
  public.visual_reviews, public.visual_coverage_gaps to service_role;

-- Only approved widgets are visible to signed-in users. Reviews and gaps have
-- no client policies: reviewers use the functions below.
create policy visual_templates_read_approved on public.visual_templates for select to authenticated
  using (review_status = 'approved');
create policy visual_template_competencies_read_approved on public.visual_template_competencies for select to authenticated
  using (exists (select 1 from public.visual_templates t where t.id = template_id and t.review_status = 'approved'));
create policy visual_template_misconceptions_read_approved on public.visual_template_misconceptions for select to authenticated
  using (exists (select 1 from public.visual_templates t where t.id = template_id and t.review_status = 'approved'));

-- A preset may only set the template's own parameters, each to a number.
create or replace function private.visual_preset_is_valid(p_preset jsonb, p_keys text[])
returns boolean language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_preset) = 'object'
     and not exists (select 1 from jsonb_each(p_preset) e
                     where not (e.key = any(p_keys)) or jsonb_typeof(e.value) <> 'number');
$$;
revoke all on function private.visual_preset_is_valid(jsonb, text[]) from public, anon, authenticated;

-- The review checklist: every item must be answered true or false.
create or replace function private.visual_checklist_items()
returns text[] language sql immutable set search_path = ''
as $$ select array['accuracy','terminology','labels_units','grade_fit','curriculum_ref','not_misleading','accessibility','fallback'] $$;
revoke all on function private.visual_checklist_items() from public, anon, authenticated;

create or replace function public.list_visual_templates_for_review()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.has_platform_permission(auth.uid(), 'visual:review') or private.has_platform_permission(auth.uid(), 'visual:author')) then
    raise exception 'You do not have permission to review visuals.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.id, 'template_key', t.template_key, 'semver', t.semver, 'kind', t.kind, 'teaching_modes', t.teaching_modes,
      'provenance_class', t.provenance_class, 'param_keys', t.param_keys, 'param_schema_sha256', t.param_schema_sha256,
      'assumptions', t.assumptions, 'bundle_kb', t.bundle_kb, 'min_device_tier', t.min_device_tier,
      'review_status', t.review_status, 'created_by', cp.display_name, 'created_at', t.created_at,
      'competencies', (select count(*) from public.visual_template_competencies c where c.template_id = t.id),
      'checklist_items', to_jsonb(private.visual_checklist_items()),
      'reviews', coalesce((select jsonb_agg(jsonb_build_object('decision', r.decision, 'reviewer', rp.display_name,
                    'cited_source', r.cited_source, 'notes', r.notes, 'checklist', r.checklist, 'created_at', r.created_at)
                    order by r.created_at desc)
                  from public.visual_reviews r left join public.profiles rp on rp.id = r.reviewer_id
                  where r.template_id = t.id), '[]'::jsonb))
      order by t.template_key, t.created_at desc)
    from public.visual_templates t left join public.profiles cp on cp.id = t.created_by), '[]'::jsonb);
end;
$$;
revoke all on function public.list_visual_templates_for_review() from public, anon;
grant execute on function public.list_visual_templates_for_review() to authenticated;

-- One review = one row + one status change + one audit event, atomically.
create or replace function public.review_visual_template(p_template uuid, p_decision text, p_checklist jsonb, p_cited_source text, p_notes text default null)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); t public.visual_templates%rowtype; v_items text[] := private.visual_checklist_items(); v_new text; v_all boolean;
begin
  if not private.has_platform_permission(v_uid, 'visual:review') then
    raise exception 'You do not have permission to review visuals.' using errcode = '42501';
  end if;
  select * into t from public.visual_templates where id = p_template for update;
  if not found then raise exception 'Visual template not found.' using errcode = 'P0002'; end if;
  if t.created_by is not null and t.created_by = v_uid then
    raise exception 'The author of a visual cannot review it.' using errcode = '42501';
  end if;
  v_new := case p_decision when 'approve' then 'approved' when 'request_changes' then 'draft' when 'withdraw' then 'withdrawn' end;
  if v_new is null then raise exception 'Decision must be approve, request_changes or withdraw.' using errcode = '22023'; end if;
  if jsonb_typeof(p_checklist) is distinct from 'object'
     or exists (select 1 from unnest(v_items) i where jsonb_typeof(p_checklist -> i) is distinct from 'boolean')
     or exists (select 1 from jsonb_object_keys(p_checklist) k where not (k = any(v_items))) then
    raise exception 'Answer every checklist item (%) with true or false.', array_to_string(v_items, ', ') using errcode = '22023';
  end if;
  if coalesce(trim(p_cited_source), '') = '' then
    raise exception 'Name the source you checked the visual against.' using errcode = '22023';
  end if;
  select bool_and((p_checklist ->> i)::boolean) into v_all from unnest(v_items) i;
  if v_new = 'approved' and not v_all then
    raise exception 'Every checklist item must pass before a visual is approved.' using errcode = 'P0001';
  end if;
  if v_new = 'approved' and t.review_status = 'withdrawn' then
    raise exception 'A withdrawn visual needs a new version before it can be approved.' using errcode = 'P0001';
  end if;
  if p_decision <> 'approve' and coalesce(trim(p_notes), '') = '' then
    raise exception 'Say what needs to change, or why the visual is withdrawn.' using errcode = '22023';
  end if;
  insert into public.visual_reviews(template_id, reviewer_id, decision, checklist, cited_source, notes)
  values (t.id, v_uid, p_decision, p_checklist, trim(p_cited_source), nullif(trim(p_notes), ''));
  update public.visual_templates set review_status = v_new where id = t.id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'visual.' || p_decision, 'visual_template', t.id,
          jsonb_build_object('template_key', t.template_key, 'semver', t.semver, 'cited_source', trim(p_cited_source)));
  return jsonb_build_object('template_id', t.id, 'review_status', v_new);
end;
$$;
revoke all on function public.review_visual_template(uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.review_visual_template(uuid, text, jsonb, text, text) to authenticated;

create or replace function public.register_visual_template(p_key text, p_semver text, p_kind text, p_modes text[], p_provenance text,
  p_param_schema_sha256 text, p_param_keys text[], p_assumptions text[], p_bundle_kb integer, p_min_device_tier smallint default 0)
returns uuid language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if not private.has_platform_permission(v_uid, 'visual:author') then
    raise exception 'You do not have permission to register visuals.' using errcode = '42501';
  end if;
  insert into public.visual_templates(template_key, semver, kind, teaching_modes, provenance_class, param_schema_sha256, param_keys,
    assumptions, bundle_kb, min_device_tier, created_by)
  values (p_key, p_semver, p_kind, p_modes, p_provenance, p_param_schema_sha256, p_param_keys, coalesce(p_assumptions, '{}'),
    p_bundle_kb, coalesce(p_min_device_tier, 0), v_uid)
  returning id into v_id;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'visual.register', 'visual_template', v_id, jsonb_build_object('template_key', p_key, 'semver', p_semver));
  return v_id;
end;
$$;
revoke all on function public.register_visual_template(text, text, text, text[], text, text, text[], text[], integer, smallint) from public, anon;
grant execute on function public.register_visual_template(text, text, text, text[], text, text, text[], text[], integer, smallint) to authenticated;

-- Map a widget to a competency of a published framework. p_preset = null removes the link.
create or replace function public.set_visual_template_competency(p_template uuid, p_competency uuid, p_preset jsonb)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_keys text[];
begin
  if not private.has_platform_permission(v_uid, 'visual:author') then
    raise exception 'You do not have permission to map visuals.' using errcode = '42501';
  end if;
  select param_keys into v_keys from public.visual_templates where id = p_template;
  if v_keys is null then raise exception 'Visual template not found.' using errcode = 'P0002'; end if;
  if p_preset is null then
    delete from public.visual_template_competencies where template_id = p_template and competency_id = p_competency;
    return found;
  end if;
  if not private.competency_is_visible(p_competency) then
    raise exception 'The competency must belong to a published framework.' using errcode = '22023';
  end if;
  if not private.visual_preset_is_valid(p_preset, v_keys) then
    raise exception 'A preset may only set these numeric parameters: %.', array_to_string(v_keys, ', ') using errcode = '22023';
  end if;
  insert into public.visual_template_competencies(template_id, competency_id, preset) values (p_template, p_competency, p_preset)
  on conflict (template_id, competency_id) do update set preset = excluded.preset;
  insert into public.audit_events(actor_user_id, action, resource_type, resource_id, metadata)
  values (v_uid, 'visual.map_competency', 'visual_template', p_template, jsonb_build_object('competency_id', p_competency, 'preset', p_preset));
  return true;
end;
$$;
revoke all on function public.set_visual_template_competency(uuid, uuid, jsonb) from public, anon;
grant execute on function public.set_visual_template_competency(uuid, uuid, jsonb) to authenticated;

-- What "Show me" may offer for a competency. Runs as the caller, so RLS
-- limits it to approved widgets.
create or replace function public.visuals_for_competency(p_competency uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('template_key', t.template_key, 'semver', t.semver, 'teaching_modes', t.teaching_modes,
           'provenance_class', t.provenance_class, 'min_device_tier', t.min_device_tier, 'preset', c.preset)
           order by t.template_key), '[]'::jsonb)
    from public.visual_template_competencies c join public.visual_templates t on t.id = c.template_id
   where c.competency_id = p_competency and t.review_status = 'approved';
$$;
revoke all on function public.visuals_for_competency(uuid) from public, anon;
grant execute on function public.visuals_for_competency(uuid) to authenticated;

-- A learner asked for a visual that does not exist yet. Counted, not attributed.
create or replace function public.record_visual_gap(p_competency uuid, p_mode text)
returns void language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_mode not in ('visual','interactive') then raise exception 'Mode must be visual or interactive.' using errcode = '22023'; end if;
  if not private.competency_is_visible(p_competency) then return; end if;
  insert into public.visual_coverage_gaps(competency_id, requested_mode) values (p_competency, p_mode)
  on conflict (competency_id, requested_mode)
  do update set request_count = public.visual_coverage_gaps.request_count + 1, last_requested_at = now();
end;
$$;
revoke all on function public.record_visual_gap(uuid, text) from public, anon;
grant execute on function public.record_visual_gap(uuid, text) to authenticated;

-- The two pilot widgets, as drafts awaiting specialist review. param_schema_sha256
-- is sha256(JSON.stringify(TEMPLATES[key].params)) from src/visual/spec.ts and is
-- checked by tests/unit/registry.test.ts.
insert into public.visual_templates(template_key, semver, kind, teaching_modes, provenance_class, param_keys, param_schema_sha256, assumptions, bundle_kb, min_device_tier)
values
  ('math.equation_balance', '0.1.0', 'widget', array['visual','interactive'], 'interactive_simulation', array['a','b','c','d'],
   'c5ae0aeae5bd3e5a36ed1bbc61929871fc816f84a0d5cc280b60be588f354523',
   array['Linear equations of the form ax + b = cx + d with integer starting values and exactly one solution',
         'The balance is a model of equality: pans show expressions, not physical masses'], 6, 0),
  ('math.quadratic_transformer', '0.1.0', 'widget', array['visual','interactive'], 'interactive_simulation', array['a','p','q'],
   'd35b01590a950213d04b3ca3fccfbd795e3868c8021e3bdf7ef80c1423bd671c',
   array['Uses the form y = a(x + p)² + q; notation to be confirmed by the reviewing specialist',
         'Graph window is -10 to 10 on both axes; key values are exact, the drawn curve is sampled'], 6, 0)
on conflict (template_key, semver) do nothing;
