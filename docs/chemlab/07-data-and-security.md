# 18. Supabase data model and security design

All objects below are **PROPOSED**. They follow the existing conventions (VERIFIED in the migrations):
- `public` tables with RLS enabled and `revoke all … from anon, authenticated` before targeted grants;
- privileged logic in `private.*` SECURITY DEFINER functions behind thin `public` wrappers;
- `gen_random_uuid()` keys, `timestamptz` audit columns, CHECK constraints on enumerations;
- foreign-key indexes on every FK;
- behaviour tests in `supabase/tests/behaviour/` replayed in CI.

**What is deliberately not stored in Postgres:** scientific content (it lives in Git content packs, [§8](04-science.md#8-chemical-knowledge-and-data-model)), 3D assets and media (static hosting or R2), and raw action logs as one row per action (compacted segments are used instead, for cost).

## 18.1 Entity relationship diagram

```mermaid
erDiagram
  profiles ||--o{ chemlab_attempts : "learner"
  chemlab_content_releases ||--o{ chemlab_attempts : "pack used"
  chemlab_content_releases ||--o{ chemlab_reviews : "reviewed in"
  chemlab_content_releases ||--o{ chemlab_experiment_competencies : maps
  competencies ||--o{ chemlab_experiment_competencies : "mapped to"
  institution_classes ||--o{ chemlab_practical_assignments : "assigned to"
  chemlab_practical_assignments ||--o{ chemlab_attempts : "attempted under"
  lessons ||--o{ chemlab_attempts : "launched from"
  chemlab_attempts ||--o{ chemlab_attempt_segments : "log"
  chemlab_attempts ||--o{ chemlab_measurements : "verified readings"
  chemlab_attempts ||--o{ chemlab_notebook_entries : notebook
  chemlab_attempts ||--o| chemlab_reports : report
  chemlab_attempts ||--o{ chemlab_interventions : "support given"
  chemlab_reports ||--o{ chemlab_report_marks : marked
  chemlab_attempts ||--o{ learner_competency_evidence : "evidence (simulation)"
  misconceptions ||--o{ chemlab_interventions : "linked"
```

Existing tables in the diagram (`profiles`, `competencies`, `institution_classes`, `lessons`, `learner_competency_evidence`, `misconceptions`) are **not altered**. Evidence rows reference an attempt through the existing `evidence_reference text` column (`chemlab_attempt:<uuid>`), so no column is added to an existing table.

## 18.2 Table specifications

### `chemlab_content_releases`
| Aspect | Specification |
|---|---|
| Purpose | Registry of content-pack versions: what is published, by whom, with which evidence |
| PK | `id uuid` |
| Required | `pack_hash text unique` (sha256), `pack_version text` (semver), `engine_range text`, `status text check in ('staged','published','withdrawn')`, `manifest jsonb` (items + review status), `ci_run_url text`, `created_by uuid → profiles` |
| Optional | `published_at`, `published_by`, `withdrawn_at`, `withdrawn_reason`, `supersedes uuid → self` |
| Constraints | At most one `published` row per `pack_id` (partial unique index); `published` requires `published_by` and a non-null `ci_run_url` |
| RLS | `select` for `authenticated` where `status in ('published','withdrawn')`; all writes only through `private.chemlab_publish_release` / `private.chemlab_withdraw_release` (platform admin) |
| Retention | Permanent (needed for replaying and auditing historical attempts) |
| Audit | Publish and withdraw write `audit_events` |

### `chemlab_reviews`
| Aspect | Specification |
|---|---|
| Purpose | Reviewer sign-offs and scientific incidents for release items |
| PK | `id uuid` |
| FK | `release_id → chemlab_content_releases`, `reviewer_id → profiles` |
| Required | `item_ref text` (e.g. `model:analytical.ph.charge-balance.v1`), `review_role text check in ('scientific','curriculum','safety','accessibility','educator')`, `kind text check in ('approval','rejection','incident')`, `notes text` |
| Constraints | `reviewer_id` ≠ the item author (checked in the private function against the manifest's `author`) |
| Indexes | `(release_id, item_ref)` |
| RLS | Reviewers (`chemlab_reviewers` list) and platform admins only |
| Retention | Permanent |

### `chemlab_experiment_competencies`
| Aspect | Specification |
|---|---|
| Purpose | Links an experiment id in a release to existing `competencies` |
| PK | `(release_id, experiment_id, competency_id)` |
| FK | `release_id → chemlab_content_releases`, `competency_id → competencies` |
| Required | `weight numeric check (weight > 0 and weight <= 1)`, `verification text check in ('verified','awaiting_verification')` |
| RLS | `select` to `authenticated` when the release is published and the competency's framework is visible (reuses the branch helper `private.competency_is_visible`) |

### `chemlab_practical_assignments`
| Aspect | Specification |
|---|---|
| Purpose | An educator assigns an experiment to a class with conditions |
| PK | `id uuid` |
| FK | `class_id → institution_classes`, `assigned_by → profiles`, `lesson_id → lessons` (nullable) |
| Required | `experiment_id text`, `pack_range text`, `opens_at`, `closes_at`, `hint_policy text check in ('full','limited','none')`, `assessed boolean` |
| Constraints | `closes_at > opens_at` |
| Indexes | `class_id`, `assigned_by` |
| RLS | `select`: class members and class educators (existing membership helpers); `insert/update`: only through `public.chemlab_assign` (checks the caller teaches the class) |
| Retention | Same as institution class records |
| Audit | Create and change write `audit_events` |

### `chemlab_attempts`
| Aspect | Specification |
|---|---|
| Purpose | One run of an experiment by one learner |
| PK | `id uuid` |
| FK | `learner_user_id → profiles`, `release_id → chemlab_content_releases`, `assignment_id → chemlab_practical_assignments` (nullable), `lesson_id → lessons` (nullable) |
| Required | `client_attempt_id uuid unique`, `experiment_id text`, `engine_version text`, `seed bigint`, `mode text check in ('guided','explore','assessed','demo')`, `status text check in ('in_progress','submitted','verified','unverified','abandoned')`, `max_hint_level smallint check between 1 and 6`, `ai_used boolean` |
| Optional | `final_state_hash`, `verified_results jsonb` (written only by the replay function), `unverified_reason`, `started_at`, `submitted_at`, `verified_at` |
| Constraints | `verified_results` non-null ⇔ `status='verified'`; seed issued by the server when `mode='assessed'` |
| Indexes | `(learner_user_id, created_at desc)`, `assignment_id`, `release_id` |
| RLS | `select`: own; educators via `private.educator_teaches_learner_for_assignment(assignment_id, learner_user_id)`; guardians **not** directly (they use the summary RPC). `insert`: own, only through the `chemlab-attempt` function. **No client `update` of `status`, `verified_results` or `seed`**: column privileges are revoked and changes are made by the service role only. |
| Retention | See §18.4 |

### `chemlab_attempt_segments`
| Aspect | Specification |
|---|---|
| Purpose | The compacted action log: chunks of up to 200 actions with their state hashes |
| PK | `(attempt_id, from_seq)` (idempotent upload) |
| Required | `to_seq int`, `actions jsonb`, `hashes jsonb`, `byte_size int check (byte_size <= 262144)` |
| RLS | `select`: own + teaching educator; `insert`: through the function only |
| Retention | Raw segments are deleted 12 months after the end of the academic year of the attempt (proposal for legal review); the summary and verified results remain |

### `chemlab_measurements`
| Aspect | Specification |
|---|---|
| Purpose | Verified readings for inspection and analytics (written by replay, not the client) |
| PK | `id uuid` |
| Required | `attempt_id`, `seq`, `instrument_id`, `quantity`, `unit`, `true_value`, `displayed_value`, `recorded_value` (nullable), `uncertainty`, `effects jsonb` |
| Indexes | `attempt_id` |
| RLS | As `chemlab_attempts` |

### `chemlab_notebook_entries`
| Aspect | Specification |
|---|---|
| Purpose | Learner notebook sections with revision history |
| PK | `id uuid`; unique `(attempt_id, section, revision)` |
| Required | `section text check in (…12 sections…)`, `revision int`, `body text check (length(body) <= 20000)`, `corrects_entry uuid` (nullable) |
| RLS | `select`: own + teaching educator. `insert`: own (direct insert allowed; content is learner-authored, not scientific truth). No update or delete: new revisions only. |
| Retention | With the attempt |

### `chemlab_reports` and `chemlab_report_marks`
| Aspect | Specification |
|---|---|
| Purpose | The submitted report snapshot, and educator marks per rubric criterion |
| PK | `chemlab_reports.id`; unique `(attempt_id, version)`. `chemlab_report_marks.id` |
| Required | reports: `body jsonb` (the `ExperimentReport` shape), `submitted_at`. Marks: `report_id`, `criterion_id`, `awarded numeric`, `max numeric`, `source text check in ('auto','educator','ai_estimate')`, `marked_by uuid` (null for auto) |
| Constraints | `awarded between 0 and max`; `source='educator'` requires `marked_by` |
| RLS | Reports: own + teaching educator; guardian through `guardian_has_scope(learner,'assessment_reports')`. Marks: written only through `public.chemlab_mark_report` (educator) or the replay function (auto). |
| Audit | Every mark change writes `audit_events` |

### `chemlab_interventions`
| Aspect | Specification |
|---|---|
| Purpose | The support given: error code, level, AI used, outcome. Feeds diagnosis confidence and the class radar. |
| PK | `id uuid` |
| Required | `attempt_id`, `error_code text`, `level smallint check between 1 and 6`, `ai_used boolean`, `resolved boolean`, `confidence text check in ('low','medium','high')` |
| FK | `misconception_id → misconceptions` (nullable) |
| RLS | Own + teaching educator; aggregates through `chemlab_class_overview` |

**Entitlement rows (data, not schema):** the `platform_features` codes `chemlab.access`, `chemlab.assessed_practical` and `ai.chemlab.explain`, granted to no plan at first (the 2.0 blueprint's feature-flag rule). Pilots get them through Access grants or a pilot plan.

## 18.3 Representative migration (sketch, not applied)

```sql
-- 2027xxxx_chemlab_foundation.sql  (additive only)
create table public.chemlab_attempts (
  id uuid primary key default gen_random_uuid(),
  client_attempt_id uuid not null unique,
  learner_user_id uuid not null references public.profiles(id) on delete cascade,
  release_id uuid not null references public.chemlab_content_releases(id),
  assignment_id uuid references public.chemlab_practical_assignments(id) on delete set null,
  lesson_id uuid references public.lessons(id) on delete set null,
  experiment_id text not null check (experiment_id ~ '^CL-[0-9]{2}$'),
  engine_version text not null,
  seed bigint not null,
  mode text not null check (mode in ('guided','explore','assessed','demo')),
  status text not null default 'in_progress' check (status in ('in_progress','submitted','verified','unverified','abandoned')),
  max_hint_level smallint not null default 1 check (max_hint_level between 1 and 6),
  ai_used boolean not null default false,
  final_state_hash text,
  verified_results jsonb,
  unverified_reason text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz, verified_at timestamptz,
  check ((status = 'verified') = (verified_results is not null))
);
create index chemlab_attempts_learner_idx on public.chemlab_attempts(learner_user_id, created_at desc);
create index chemlab_attempts_assignment_idx on public.chemlab_attempts(assignment_id);
create index chemlab_attempts_release_idx on public.chemlab_attempts(release_id);
alter table public.chemlab_attempts enable row level security;
revoke all on public.chemlab_attempts from anon, authenticated;
grant select on public.chemlab_attempts to authenticated;
grant all on public.chemlab_attempts to service_role;
create policy chemlab_attempts_select_self on public.chemlab_attempts for select to authenticated
  using (learner_user_id = (select auth.uid()));
create policy chemlab_attempts_select_educator on public.chemlab_attempts for select to authenticated
  using (assignment_id is not null and private.educator_teaches_learner_for_assignment(assignment_id, learner_user_id));
-- inserts and status changes: only the chemlab-attempt Edge Function (service role)
```

## 18.4 Migration, rollback and environments

| Step | Action | Rollback |
|---|---|---|
| M0 | Prerequisite: the branch migration `20261220120000_intelligence_foundation` is applied (owner decision, DEP-1) | Its own documented rollback |
| M1 | `chemlab_foundation`: releases, reviews, attempts, segments, measurements, notebook, reports, marks, interventions, experiment competencies, assignments; private helpers; RPCs | `drop` the new functions and tables in reverse dependency order. They hold no data from other features, so dropping them is safe before launch. After launch, export first. |
| M2 | Seed `platform_features` rows (granted to no plan) | `delete from platform_features where code like 'chemlab.%' or code = 'ai.chemlab.explain'` (no plan references at that point) |
| M3 | Behaviour test `070_chemlab.sql` + `security_invariants.sql` additions | n/a |

**Environment:** every migration is first replayed in the existing CI database job, then applied to a **disposable Supabase branch or an isolated staging project** (decision **D5**). It is never first applied to the shared production database, which the prior audit flagged as TD1.

## 18.5 Security, privacy and safety governance

| Concern | Control |
|---|---|
| **POPIA, data minimisation** | Store only what learning needs. No location, device fingerprinting or behavioural telemetry beyond engine actions. Analytics use aggregates. |
| **Children's information** | ChemLab inherits Learnora's age-appropriate onboarding and guardian consent. The handling of children's personal information under POPIA, including the conditions for processing it, must be confirmed by the legal review already listed as a production gate (prior audit item S2). ChemLab adds no new category of personal data. |
| **Educator access** | Only for learners in classes the educator teaches, and only for assigned practicals (an `explore` attempt is private to the learner unless the learner shares it) |
| **Parent permissions** | Summaries under `learning_progress`; marked reports under `assessment_reports`. No raw notebook access by default. |
| **Institution permissions** | Aggregates only, unless the institution user is also the class educator |
| **AI data handling** | Structured engine facts only, with no identifiers; learner free text is capped at 1 000 characters and is not used for provider training (provider terms to be confirmed per provider at configuration time); AI messages stored under the existing `ai_messages` rules |
| **Experiment history access** | RLS per table as specified; no client-writable verified fields |
| **Data retention** | Raw segments: 12 months after the academic year (proposal). Summaries, reports and marks: with the learner's academic record under the platform retention policy (to be set by legal review). Deletion follows account deletion through existing `on delete cascade`. |
| **Audit trails** | `audit_events` for assignment changes, marks, releases, withdrawals and reviewer actions |
| **Integrity of assessed work** | Server-issued seeds, server replay and hash chains; unverifiable attempts are labelled, never silently accepted |
| **Multiplayer safeguarding (Phase 6)** | Teacher-created sessions only, class members only, no private messaging for minors, session logs retained for safeguarding review under the existing `safeguarding_cases` process |
| **Content moderation** | Notebook and report text is visible only to the learner, their teaching educator and scoped guardians, so it is not public. The report button routes to the existing safeguarding process. |
| **Abuse prevention** | Per-user rate limits on `chemlab-attempt` (same pattern as `learnora-ai`: per minute plus entitlement); a maximum segment size; schema validation of actions before replay |
| **AI authority** | The AI has no write path to scientific records, attempts, marks or evidence. AI-estimated rubric marks are stored with `source='ai_estimate'` and never count until an educator accepts them. |
| **Controlled publishing** | Only `chemlab_publish_release` can publish, and it enforces G1–G7 evidence ([§12.4](04-science.md#124-release-gates)) |
