-- =====================================================================
-- SUPERSEDED: the applied version is supabase/migrations/20261220070857_visual_registry.sql.
-- Learnora DVIE (blueprint L-02 / L-03): visual widget registry.
-- Revised 20 Dec 2026 to sit on the LIVE intelligence foundation
-- (migration 20261220012438_intelligence_foundation). See
-- docs/dvie/07-blueprint-alignment.md §2 for what was dropped and why.
--
-- Reused, not recreated:
--   competencies, misconceptions (per competency), question_misconceptions,
--   learner_misconceptions, learner_competency_evidence (evidence_type
--   'simulation', assisted), learner_competency_mastery (certainty,
--   independence_ratio), assessment_questions + question_competencies,
--   private.has_platform_permission(uuid, text).
-- Deferred to other blueprint items:
--   official resources  -> P-02 exam_papers / exam_paper_items (rights_status)
--   interaction logging -> Phase 2 teaching_interventions (mode 'visual' / 'interactive')
--
-- Target: blueprint Phase 2. Preconditions: owner approval, pilot
-- competencies imported (D1), specialist reviewers named.
-- Conventions: RLS on every table; writes only through SECURITY DEFINER
-- functions in public that check private.has_platform_permission(auth.uid(), ...)
-- (that helper is revoked from `authenticated`, so it cannot be used
-- inside RLS policies directly); empty search_path; down-script below.
-- New permissions: 'visual:author', 'visual:review'.
-- =====================================================================

-- ---------- 1. Widget registry (code lives in src/visual/; this records versions and review) ----------
create table public.visual_templates (
  id uuid primary key default gen_random_uuid(),
  template_key text not null check (template_key ~ '^[a-z0-9]+(\.[a-z0-9_]+)+$'),  -- e.g. 'math.equation_balance'
  semver text not null check (semver ~ '^\d+\.\d+\.\d+$'),
  kind text not null check (kind in ('widget','simulation','diagram')),   -- L-02 widget / L-03 simulation / static diagram
  teaching_modes text[] not null check (teaching_modes <@ array['visual','interactive']::text[] and cardinality(teaching_modes) > 0),
  provenance_class text not null check (provenance_class in ('programmatic_diagram','interactive_simulation','educator_reviewed')),
  -- 'official_source' and 'ai_illustration' are impossible here by design:
  -- templates are Learnora code and must never be presented as DBE material.
  param_schema_sha256 text not null,
  assumptions text[] not null default '{}',
  bundle_kb integer not null check (bundle_kb between 1 and 30),          -- matches scripts/check-bundle-budget.mjs
  min_device_tier smallint not null default 0 check (min_device_tier between 0 and 2),
  has_static_fallback boolean not null default true check (has_static_fallback),
  review_status text not null default 'draft' check (review_status in ('draft','in_review','approved','withdrawn')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (template_key, semver)
);

-- ---------- 2. Widget <-> live competencies (and the misconceptions it targets) ----------
create table public.visual_template_competencies (
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  competency_id uuid not null references public.competencies(id) on delete cascade,
  preset jsonb not null default '{}'::jsonb,       -- validated against the template's param schema by the authoring function
  primary key (template_id, competency_id)
);
create index on public.visual_template_competencies (competency_id);

create table public.visual_template_misconceptions (
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  misconception_id uuid not null references public.misconceptions(id) on delete cascade,
  preset jsonb not null default '{}'::jsonb,       -- the state that shows the error (used by "Why am I wrong?")
  primary key (template_id, misconception_id)
);

-- ---------- 3. Specialist review (append-only) ----------
create table public.visual_reviews (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.visual_templates(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('approve','request_changes','withdraw')),
  checklist jsonb not null,   -- accuracy, terminology, labels_units, grade_fit, curriculum_ref, misleading, a11y, fallback
  cited_source text not null check (length(trim(cited_source)) > 0),  -- e.g. the CAPS section the reviewer checked against
  notes text,
  created_at timestamptz not null default now()
);
create index on public.visual_reviews (template_id, created_at desc);

-- ---------- 4. Coverage gaps (learner asked for a visual that does not exist) ----------
create table public.visual_coverage_gaps (
  competency_id uuid not null references public.competencies(id) on delete cascade,
  requested_mode text not null check (requested_mode in ('visual','interactive')),
  request_count integer not null default 1 check (request_count > 0),
  last_requested_at timestamptz not null default now(),
  primary key (competency_id, requested_mode)
);  -- aggregate only: no learner id is stored

-- ---------- 5. RLS ----------
alter table public.visual_templates enable row level security;
alter table public.visual_template_competencies enable row level security;
alter table public.visual_template_misconceptions enable row level security;
alter table public.visual_reviews enable row level security;
alter table public.visual_coverage_gaps enable row level security;

-- Approved widgets are readable by signed-in users (needed to show "Show me").
create policy visual_templates_read on public.visual_templates for select to authenticated
  using (review_status = 'approved');
create policy visual_template_competencies_read on public.visual_template_competencies for select to authenticated
  using (exists (select 1 from public.visual_templates t where t.id = template_id and t.review_status = 'approved'));
create policy visual_template_misconceptions_read on public.visual_template_misconceptions for select to authenticated
  using (exists (select 1 from public.visual_templates t where t.id = template_id and t.review_status = 'approved'));
-- visual_reviews and visual_coverage_gaps: no policies, so no direct access.
-- Reviewers and authors use the functions below.

-- ---------- 6. Functions (signatures; bodies follow the import/review pattern of 20261220012438) ----------
-- public.register_visual_template(p_key, p_semver, p_kind, p_modes, p_provenance, p_schema_sha, p_assumptions, p_bundle_kb, p_min_tier)
--   requires 'visual:author'; inserts as draft.
-- public.set_visual_template_competency(p_template_id, p_competency_id, p_preset)  requires 'visual:author'.
-- public.review_visual_template(p_template_id, p_decision, p_checklist, p_cited_source, p_notes)
--   requires 'visual:review'; reviewer may not be the template's created_by;
--   'approve' sets review_status = 'approved' only when every checklist item is true,
--   in the same transaction as the review row (atomic, audited).
-- public.visuals_for_competency(p_competency_id) returns approved templates + presets (security invoker).
-- public.record_visual_gap(p_competency_id, p_mode)  any signed-in user; upserts the counter.
--
-- Evidence rule (no new table): a check answered while a widget is visible is written
-- through the existing evidence path with assisted = true. Interacting with a widget
-- writes no evidence at all.

-- ---------- Down-script ----------
-- drop table if exists public.visual_coverage_gaps, public.visual_reviews,
--   public.visual_template_misconceptions, public.visual_template_competencies,
--   public.visual_templates;
