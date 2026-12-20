-- =====================================================================
-- DRAFT ONLY. NOT A MIGRATION. DO NOT APPLY.
-- Learnora DVIE: curriculum spine extensions, visual registry, academic
-- resource library, exam question bank and interaction telemetry.
--
-- Preconditions before converting this into supabase/migrations/:
--   1. Repository/remote migration drift resolved (docs/dvie/01-platform-audit.md §7).
--   2. Owner approval of the data model and the official-content licence posture.
--   3. Reviewed against the remote-only schema (feature_entitlements,
--      learning_intelligence, ...) once that source is committed.
-- Conventions follow existing Learnora migrations: RLS on every table,
-- privileged logic in schema `private`, SECURITY DEFINER with empty search_path.
-- =====================================================================

-- ---------- 0. Permission helper (none exists in SQL today) ----------
create or replace function private.has_platform_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_administrators pa
    where pa.user_id = (select auth.uid()) and pa.status = 'active'
      and (pa.role = 'platform_owner' or p_permission = any(pa.permissions))
  );
$$;
revoke all on function private.has_platform_permission(text) from public, anon;

-- ---------- 1. Academic resource library ----------
create table public.academic_resources (
  id uuid primary key default gen_random_uuid(),
  resource_type text not null check (resource_type in (
    'caps_document','nsc_paper','nsc_memorandum','exam_guideline','dbe_workbook',
    'mind_the_gap','pat','sba','tertiary_resource','educator_resource')),
  title text not null,
  issuing_body text not null,                 -- e.g. 'Department of Basic Education'
  subject text, grade text, exam_year smallint, exam_session text, paper_number smallint,
  language_code text not null default 'en',
  canonical_url text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.academic_resource_versions (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.academic_resources(id) on delete cascade,
  version_label text not null,
  storage_path text,                          -- private bucket learnora-academic-resources
  sha256 text not null,
  page_count integer,
  retrieved_at timestamptz,
  licence_status text not null default 'unknown'
    check (licence_status in ('unknown','link_only','permission_requested','cleared','refused')),
  licence_terms text,
  licence_evidence_path text,
  verification_status text not null default 'imported'
    check (verification_status in ('imported','in_review','approved','published','withdrawn')),
  withdrawn_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (resource_id, sha256)
);

-- ---------- 2. Curriculum spine: extend existing competency graph ----------
alter table public.competencies
  add column node_kind text check (node_kind in ('qualification','phase','subject','topic','subtopic','objective')),
  add column grade text,
  add column official_reference text,
  add column source_version_id uuid references public.academic_resource_versions(id),
  add column alignment_status text not null default 'proposed'
    check (alignment_status in ('proposed','specialist_verified','withdrawn'));

alter table public.learning_objectives
  add column competency_id uuid references public.competencies(id);
create index on public.learning_objectives (competency_id);

create table public.resource_competency_links (
  resource_version_id uuid not null references public.academic_resource_versions(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  page_from integer, page_to integer, section_ref text,
  primary key (resource_version_id, competency_id)
);

-- ---------- 3. Concepts and misconceptions ----------
create table public.visual_concepts (
  id uuid primary key default gen_random_uuid(),
  concept_key text not null unique check (concept_key ~ '^[a-z0-9]+(\.[a-z0-9_]+)+$'),
  title text not null,
  definition text,
  affordances text[] not null default '{}' check (affordances <@ array[
    'causal_dynamic','parametric','structural','relational_quantitative','procedural',
    'contrastive','spatial_3d','temporal_historical','linguistic_structural']::text[]),
  status text not null default 'draft' check (status in ('draft','approved','withdrawn')),
  created_at timestamptz not null default now()
);

create table public.concept_competencies (
  concept_id uuid not null references public.visual_concepts(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  depth_note text,
  primary key (concept_id, competency_id)
);

create table public.misconceptions (
  id uuid primary key default gen_random_uuid(),
  concept_id uuid not null references public.visual_concepts(id) on delete cascade,
  code text not null,
  description text not null,
  diagnostic_cue text,
  source_note text,
  unique (concept_id, code)
);

-- ---------- 4. Visual registry ----------
create table public.visual_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null,
  semver text not null,
  modes text[] not null,                       -- A..I teaching modes
  grade_bands text[] not null default '{}',
  provenance_class text not null check (provenance_class in (
    'official_source','educator_reviewed','programmatic_diagram','interactive_simulation','ai_illustration')),
  param_schema_sha256 text not null,
  assumptions text[] not null default '{}',
  bundle_kb integer not null check (bundle_kb > 0),
  min_device_tier smallint not null default 0 check (min_device_tier between 0 and 2),
  has_fallback boolean not null default true,
  review_status text not null default 'draft' check (review_status in ('draft','in_review','approved','withdrawn')),
  created_at timestamptz not null default now(),
  unique (template_key, semver),
  check (provenance_class <> 'official_source')  -- templates are Learnora code, never "official"
);

create table public.template_concepts (
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  concept_id uuid not null references public.visual_concepts(id) on delete cascade,
  targets_misconception_ids uuid[] not null default '{}',
  primary key (template_id, concept_id)
);

create table public.visual_resources (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.visual_templates(id),
  concept_id uuid not null references public.visual_concepts(id),
  lesson_id uuid references public.lessons(id) on delete set null,
  academy_id uuid references public.academies(id) on delete cascade,  -- null = platform library
  spec jsonb not null,
  content_hash text not null,
  language_code text not null default 'en',
  provenance_class text not null,
  source_version_id uuid references public.academic_resource_versions(id),
  verifier_result jsonb not null,              -- {passed, failed_checks[], assumptions[]}
  review_status text not null default 'draft' check (review_status in ('draft','in_review','approved','withdrawn')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check ((verifier_result->>'passed')::boolean or review_status in ('draft','withdrawn')),
  check (provenance_class <> 'official_source' or source_version_id is not null)
);
create index on public.visual_resources (concept_id) where review_status = 'approved';
create unique index on public.visual_resources (content_hash, language_code);

create table public.visual_reviews (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid references public.visual_resources(id) on delete cascade,
  template_id uuid references public.visual_templates(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  reviewer_role text not null,
  decision text not null check (decision in ('approve','request_changes','withdraw')),
  checklist jsonb not null,  -- relevance, accuracy, terminology, labels_units, grade, curriculum, misleading, a11y, traceability
  cited_source text,
  notes text,
  created_at timestamptz not null default now(),
  check (num_nonnulls(resource_id, template_id) = 1)
);

create table public.visual_coverage_gaps (
  concept_id uuid references public.visual_concepts(id) on delete cascade,
  competency_id uuid references public.competencies(id) on delete cascade,
  requested_mode text,
  request_count integer not null default 1,
  last_requested_at timestamptz not null default now(),
  unique nulls not distinct (concept_id, competency_id, requested_mode)
);

-- Guard: official_source only if the source version is licence-cleared.
create or replace function private.guard_official_provenance()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provenance_class = 'official_source' and not exists (
       select 1 from public.academic_resource_versions v
       where v.id = new.source_version_id and v.licence_status = 'cleared') then
    raise exception 'official_source provenance requires a licence-cleared source version';
  end if;
  return new;
end $$;
create trigger visual_resources_official_guard before insert or update on public.visual_resources
  for each row execute function private.guard_official_provenance();

-- ---------- 5. Exam question bank (PASS) ----------
create table public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  resource_version_id uuid not null references public.academic_resource_versions(id) on delete cascade,
  question_number text not null,
  marks numeric(6,2) not null check (marks >= 0),
  question_kind text not null,
  prompt_text text,                 -- only populated when licence_status = 'cleared'
  memo_reference text,
  memo_text text,                   -- never selectable directly by learners (column privileges + RPC)
  needs_diagram boolean not null default false,
  typical_mark_loss text[] not null default '{}',
  unique (resource_version_id, question_number)
);
create table public.exam_question_competencies (
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  primary key (question_id, competency_id)
);
create table public.exam_question_visuals (
  question_id uuid not null references public.exam_questions(id) on delete cascade,
  visual_resource_id uuid not null references public.visual_resources(id) on delete cascade,
  primary key (question_id, visual_resource_id)
);
revoke select (memo_text) on public.exam_questions from anon, authenticated;

-- ---------- 6. Interaction telemetry ----------
create table public.visual_interaction_events (
  id bigint generated always as identity,
  learner_id uuid not null references public.profiles(id) on delete cascade,
  visual_resource_id uuid references public.visual_resources(id) on delete set null,
  concept_id uuid references public.visual_concepts(id) on delete set null,
  event_type text not null check (event_type in (
    'shown','scene_viewed','param_changed','prediction_made','prediction_checked',
    'replayed','check_answered','support_requested','reported_error','fallback_used')),
  support_level smallint check (support_level between 0 and 3),
  payload jsonb not null default '{}' check (pg_column_size(payload) < 2048),
  device_tier smallint,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (id, occurred_at)
) partition by range (occurred_at);
-- Monthly partitions created by a scheduled job; partitions older than the
-- approved retention window (proposal: 18 months) are dropped, aggregates kept.

-- ---------- 7. RLS (outline; every table enabled) ----------
alter table public.academic_resources enable row level security;
alter table public.academic_resource_versions enable row level security;
alter table public.resource_competency_links enable row level security;
alter table public.visual_concepts enable row level security;
alter table public.concept_competencies enable row level security;
alter table public.misconceptions enable row level security;
alter table public.visual_templates enable row level security;
alter table public.template_concepts enable row level security;
alter table public.visual_resources enable row level security;
alter table public.visual_reviews enable row level security;
alter table public.visual_coverage_gaps enable row level security;
alter table public.exam_questions enable row level security;
alter table public.exam_question_competencies enable row level security;
alter table public.exam_question_visuals enable row level security;
alter table public.visual_interaction_events enable row level security;

create policy concepts_read on public.visual_concepts for select to anon, authenticated using (status = 'approved');
create policy templates_read on public.visual_templates for select to anon, authenticated using (review_status = 'approved');
create policy visual_resources_read on public.visual_resources for select to authenticated
  using (review_status = 'approved'
         or (academy_id is not null and private.can_manage_academy(academy_id)));
create policy visual_resources_educator_draft on public.visual_resources for insert to authenticated
  with check (academy_id is not null and private.can_manage_academy(academy_id)
              and review_status = 'draft' and provenance_class <> 'official_source');
create policy curriculum_admin_all on public.visual_concepts for all to authenticated
  using (private.has_platform_permission('curriculum.manage'))
  with check (private.has_platform_permission('curriculum.manage'));
create policy library_admin_all on public.academic_resource_versions for all to authenticated
  using (private.has_platform_permission('resources.manage'))
  with check (private.has_platform_permission('resources.manage'));
create policy events_read_own on public.visual_interaction_events for select to authenticated
  using (learner_id = (select auth.uid()));
-- Inserts only via RPC public.record_visual_events(jsonb) (SECURITY INVOKER wrapper over a
-- private SECURITY DEFINER routine) that validates types, caps batch size, sets learner_id = auth.uid().
revoke insert, update, delete on public.visual_interaction_events from anon, authenticated;
