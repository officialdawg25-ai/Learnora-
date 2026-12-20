# 4. Existing system audit

**Audited on 16–20 December 2026** against the repository at `d13b0e6` and the live Supabase project `gkloowmlfxfrwcxggnzl`. The earlier audit, [docs/audit/2026-12-16-phase-1-platform-audit.md](../audit/2026-12-16-phase-1-platform-audit.md), still holds. Since it was written, LiveKit classes, subscriptions, the credit bank, Access grants, the Android build and the portal redesign have been added.

**Labels:** VERIFIED · PARTIAL · BROKEN · MISSING · INFERRED · PROPOSED (see the [legend](README.md#status-and-priority-legend)).

## 4.1 Architecture map (as built)

```mermaid
flowchart LR
  subgraph Client["Client: one React 19 + Vite codebase"]
    WEB["Web app (PWA, sw.js shell cache)"]
    APK["Android app (Capacitor 7, za.co.learnora.app)"]
  end
  subgraph Supabase["Supabase project (eu-west-1, Postgres 17)"]
    AUTH["Auth"]
    DB[("Postgres: 97 public tables, all RLS<br/>private schema SECURITY DEFINER functions")]
    EF["12 Edge Functions"]
  end
  subgraph Providers["External providers (none configured yet)"]
    CFAI["Cloudflare Workers AI"]
    LK["LiveKit Cloud"]
    PF["PayFast"]
  end
  WEB --> AUTH & DB & EF
  APK --> AUTH & DB & EF
  EF -- learnora-ai --> CFAI
  EF -- livekit-token / webhook --> LK
  EF -- checkout / notify --> PF
  GH["GitHub Actions CI: build, DB replay, deno, e2e, android"] -. publishes .-> REL["GitHub pre-release: android-preview APK"]
  CFW["Cloudflare Worker 'learnora': placeholder Hello world"]:::muted
  classDef muted fill:#eee,stroke:#999,color:#666
```

| Layer | Fact | Status |
|---|---|---|
| Frontend | React 19.1, Vite 6.4, TypeScript 5.8, supabase-js 2.58, lucide-react. Views are state-switched in `src/App.tsx` and synced to URLs by `src/lib/router.ts` (`/<role>/<view>[/<tab>]`). Workspaces are lazy-loaded. | VERIFIED |
| Mobile | Capacitor 7 Android wrapper around `dist/`. CI builds a debug APK and publishes it as the `android-preview` pre-release. **No Expo or React Native project exists.** | VERIFIED |
| Offline | `public/sw.js` caches the app shell and hashed assets only. It deliberately never caches Supabase data. | PARTIAL (shell only) |
| Database | 97 public tables, RLS on all of them. 83 migrations, matching the production ledger one-to-one. | VERIFIED |
| Edge Functions | learnora-ai, learnora-knowledge-ingest, payfast-checkout, payfast-notify, learnora-admin, family-identity, family-tuition-checkout, family-tuition-notify, livekit-token, livekit-webhook, subscription-checkout, subscription-notify | VERIFIED deployed; PARTIAL in use (provider secrets absent) |
| CI | Five jobs: build (with npm audit), database (PG17 replay plus `security_invariants.sql` plus behaviour tests 010–050), edge-functions (deno check), e2e (Playwright with mocked Supabase), android | VERIFIED green on `d13b0e6` |
| Storage | Three **private** buckets: `learnora-verification`, `learnora-family-documents`, `learnora-profile-media`. There is no bucket for learning media or offline packs. | VERIFIED |
| Triggers and extensions | 44 triggers in `public`. Extensions installed: plpgsql, pg_stat_statements, uuid-ossp, pgcrypto, supabase_vault. **pgvector is not installed.** | VERIFIED |
| Branch | The directive names `staging/learnora-platform-v1` as the current branch. That branch is an ancestor of `claude/stoic-clarke-ko83zo`, which is 25 commits ahead and holds all recent work. `main` is stale. | VERIFIED |
| Hosting | No production web host visible to me. The Cloudflare Worker `learnora` is a placeholder. There is no Learnora R2 bucket. | MISSING / not inspectable |

## 4.2 Feature inventory

| Area | Feature | Evidence | Status |
|---|---|---|---|
| Identity | Email auth, profiles, multi-role (`user_roles`), role applications for educators and institutions | Tables plus RoleApplicationsWorkspace | VERIFIED |
| Identity | Learner username login for younger learners (`learner_login_usernames`, `learner_login_attempts`) via `family-identity` | Function plus tables | VERIFIED code; not tested on devices |
| Family | Guardian relationships, invites, events; parent 360; family messages, calendar, documents, attendance, meeting and support requests; privacy preferences | `family_*` and `guardian_*` tables; Parent360Workspace | VERIFIED |
| Family | Tuition invoices and payments via PayFast | family-tuition-checkout and notify | PARTIAL (no PayFast credentials) |
| Learning | Courses, versions, modules, lessons, enrolments, progress, learning player | Tables, CourseBuilder, LearningPlayer | VERIFIED code; **0 rows of content** |
| Assessment | Assessments, questions, private answer keys, attempts, builder | Tables plus AssessmentBuilder | VERIFIED code; 0 rows |
| Intelligence | Competency frameworks, prerequisites, evidence, mastery evaluation, risk signals, study focus (rules-v1) | Functions plus behaviour test 040 | VERIFIED logic; no data |
| AI | Tutor, practice, study plan and teacher modes through `learnora-ai` on Workers AI, with retrieval from `knowledge_chunks` (English full-text search) | Edge Function v6 | PARTIAL (no Cloudflare credentials; retrieval corpus empty) |
| AI | Knowledge ingestion (`learnora-knowledge-ingest`) | Edge Function | PARTIAL (never run with real sources) |
| Live | Scheduled classes, LiveKit tokens, webhook attendance, in-app classroom | Functions, tables, LiveClassroom, behaviour test 020 | PARTIAL (no LiveKit credentials) |
| Commerce | Plans (19), features (12), plan_features (69), entitlement consumption, credit bank, community pool, Access applications, subscriptions | Behaviour tests 010, 030, 050 | VERIFIED logic; PARTIAL payments |
| Ledger | Double-entry journals and entries, settlements, payouts, refunds, educator earnings | Tables | VERIFIED schema; unexercised |
| Institutions | Organisations, campuses, departments, classes, memberships, directory, verification | Tables plus InstitutionWorkspace | VERIFIED code; 0 institutions |
| Discovery | Learning opportunities (source URL and verification required), saves, discovery profiles | Tables plus DiscoverWorkspace | VERIFIED schema; 0 rows |
| Credentials | Credentials with a verification index (platform_completion / institution_issued / accredited_qualification) | Tables | VERIFIED schema; 0 rows |
| Community | Learning spaces, memberships, posts | Tables plus CommunitiesWorkspace | VERIFIED code; no moderation tooling beyond safeguarding cases |
| Safety | Safeguarding cases, audit events, publication reviews | Tables plus admin workspace | VERIFIED |
| Admin | Platform admin workspace, Access review, pool top-up, AI usage panel | AccessAndAiPanels, PlatformAdminWorkspace | VERIFIED |
| Brand | Animated Lego-style splash (web and Android) | LearnoraBlocks plus Android splash | VERIFIED |
| i18n | Translated interface | None | MISSING |
| Offline content | Downloadable lessons and practice | None | MISSING |
| Notifications | `user_notifications` table | No push or email delivery found | PARTIAL |

**Live row counts (20 Dec 2026):**

| Table | Rows |
|---|---|
| profiles | 4 |
| user_roles | 5 |
| educator_profiles | 1 |
| platform_administrators | 1 |
| subscription_plans | 19 |
| platform_features | 12 |
| plan_features | 69 |
| ledger_accounts | 6 |
| credit_pools | 2 |
| feature_credit_accruals | 2 (see the disclosure in §4.5) |

Every other table is empty.

## 4.3 Database relationship map (existing objects only)

Proposed objects are kept apart, in [§39](07-platform.md#39-erds).

```mermaid
erDiagram
  profiles ||--o{ user_roles : has
  profiles ||--o{ guardian_relationships : "guardian or learner"
  profiles ||--o{ enrolments : enrols
  organisations ||--o{ organisation_memberships : has
  organisations ||--o{ institution_classes : runs
  academies ||--o{ academy_memberships : has
  courses ||--o{ course_versions : versions
  course_versions ||--o{ course_modules : contains
  course_modules ||--o{ lessons : contains
  courses ||--o{ learning_objectives : maps
  lessons ||--o{ learning_objectives : maps
  courses ||--o{ enrolments : "enrolled in"
  enrolments ||--o{ learning_progress : tracks
  assessments ||--o{ assessment_questions : has
  assessment_questions ||--|| assessment_question_keys : "private key"
  assessments ||--o{ assessment_attempts : attempted
  competency_frameworks ||--o{ competencies : defines
  competencies ||--o{ competency_prerequisites : requires
  competencies ||--o{ learner_competency_evidence : evidenced
  competencies ||--o{ learner_competency_mastery : "mastery of"
  profiles ||--o{ learner_competency_mastery : holds
  profiles ||--o{ learner_risk_signals : flagged
  knowledge_sources ||--o{ knowledge_chunks : chunked
  subscription_plans ||--o{ plan_features : grants
  platform_features ||--o{ plan_features : granted
  profiles ||--o{ billing_subscriptions : subscribes
  profiles ||--o{ feature_usage : consumes
  profiles ||--o{ feature_credit_lots : banks
  credit_pools ||--o{ credit_pool_ledger : moves
  live_class_sessions ||--o{ live_session_attendance : records
  ledger_journals ||--o{ ledger_entries : posts
  ledger_accounts ||--o{ ledger_entries : "debit or credit"
  ai_conversations ||--o{ ai_messages : contains
  learning_spaces ||--o{ learning_space_posts : contains
```

`learning_objectives.competency_code` links content to competencies **by code, not by foreign key**. Phase 1 should tighten this (see §8).

## 4.4 Technical-debt register

| ID | Debt | Impact | Fix (phase) |
|---|---|---|---|
| TD1 | Staging and production share one Supabase database | Any test write touches production (one example in §4.5) | Disposable branch or CI database per phase (Phase 0) |
| TD2 | Retrieval is English-only `tsvector`, with no embeddings | Poor recall for paraphrased questions and home languages | Add pgvector embeddings alongside full-text search (Phase 1) |
| TD3 | `learning_objectives.competency_code` is a text link, not a foreign key | Silent drift between content and the graph | Add `competency_id` foreign key and backfill (Phase 1) |
| TD4 | Dense one-line source style in large components (e.g. `App.tsx`, the portals) | Hard to review, risky to edit | Reformat touched files only, never a big-bang reformat |
| TD5 | No i18n layer; strings are inline | Blocks multilingual work | Introduce a message catalogue (Phase 3) |
| TD6 | Service worker caches the shell only | No offline learning | Offline pack store (Phase 3) |
| TD7 | No push or email delivery for `user_notifications` | Reminders and alerts never leave the app | Notification Edge Function (Phase 4) |
| TD8 | Debug-signed APK; no release keystore | Cannot ship to the Play Store | Owner-held keystore in CI secrets (Phase 0) |
| TD9 | e2e tests use a mocked Supabase | Real integration paths untested in CI | Add a CI job against a local Postgres or disposable branch (Phase 0/1) |
| TD10 | `main` is stale; the work lives on `claude/stoic-clarke-ko83zo` | Confusing release line | Owner decides the merge strategy (Phase 0) |

## 4.5 Security assessment

**Strengths (VERIFIED):**
- RLS on all 97 tables.
- SECURITY DEFINER functions sit in `private`, with thin public wrappers and a service-role guard.
- Answer keys live in a separate table (`assessment_question_keys`).
- Payment confirmation comes only from server-side webhooks (payfast-notify, subscription-notify, family-tuition-notify).
- The publishable key is the only key in the client.
- `security_invariants.sql` runs in CI.

**Open items:**

| ID | Finding | Severity | Status |
|---|---|---|---|
| S1 | Leaked-password protection is off in Supabase Auth | Medium | Open; dashboard setting for the owner (Phase 0) |
| S2 | Legal consent versions (terms, privacy, guardian consent) not finalised | High for a child-facing pilot | BLOCKED on legal review |
| S3 | Shared staging/production database (TD1). During pricing verification on 16 Dec, a `my_credit_bank()` call wrapped in begin/rollback through the SQL tool did **not** roll back. It left 2 rows in `feature_credit_accruals`. They were harmless `last_accrued_on` markers, but they were production writes I did not intend. | Low (data); process issue | **Fixed 20 Dec:** both rows deleted with the owner's approval. The function recreates them on first real use. |
| S4 | The public APK is a debug build from a public repository | Low; preview only | Label it clearly; release builds need a keystore |
| S5 | Rate limits exist per user (correction 20 Dec: an earlier draft wrongly said none). `learnora-ai` allows 20 requests a minute per user on top of entitlements. `family-identity` allows 5 failed learner logins per username per 15 minutes and caps learners per parent. Per-IP limits do not exist. | Low | Per-IP limits can be added later if abuse appears |
| S6 | Community posts have no automated content screening | Medium for minors | Moderation queue plus report button (Phase 4) |

## 4.6 UX and accessibility assessment

- **VERIFIED good:**
  - Semantic forms throughout.
  - 23 `aria-label`s in the source; no `<img>` without `alt`.
  - Type sizes at least 11px after the redesign (`src/portal-refresh.css`).
  - Overflow fix on content panes.
  - Mobile tab rows scroll instead of wrapping.
- **Minor:** the educator "Teacher Intelligence" control in `LearnoraAssistant.tsx:41` is a `<button>` with no action (a single selected mode). Screen readers announce a button that does nothing. It should be a label or status. This is the only inert control I found; all other handler-less buttons are form submits. **Fixed 20 Dec:** it is now a non-interactive label.
- **Not verified:**
  - Colour contrast across all themes.
  - Keyboard-only flows end to end.
  - Screen-reader passes with TalkBack and NVDA.
  - Low-end device performance.

  All four go into the QA plan (§31).
- **Bundle:** `dist/assets` is about 1.6 MB. LiveKit is lazy-loaded. On 2G/3G, the first load needs measuring (§27).

## 4.7 Preservation register (must not be duplicated or broken)

| Asset | Rule for 2.0 |
|---|---|
| Supabase Auth plus `profiles` plus `user_roles` | The only identity system. No second auth, no second profile table. |
| Family identity (guardians, learner usernames) | Extend it; never bypass it for minors. |
| Entitlement engine (`consume_entitlement`, plan_features, credit lots, pools) | Every new metered feature registers as a `platform_features` row. No feature-specific counters. |
| Ledger and payment webhooks | The only money path. New products become plans or orders. |
| Competency graph and mastery tables | The base of the knowledge graph (§8). Extend with columns and new evidence types; don't create parallel "skills" tables. |
| `knowledge_sources` / `knowledge_chunks` | The only retrieval store. Add embeddings and language columns. |
| `learning_opportunities` source and verification fields | Keep them mandatory. |
| RLS-everywhere and the `private` function pattern | Mandatory for every new table and function. |
| CI jobs and behaviour tests | Grow them; never skip or delete a test to get green. |
| Capacitor app | Keep it; add native plugins as needed. |

## 4.8 Evolution strategy

1. **Additive migrations only.** Each new table, column or function ships as a forward migration with a written rollback (drop or revert). Destructive changes need named owner approval.
2. **Challenge to the directive:** the directive assumes an Expo/React Native app. The Capacitor app shares 100% of the web code and already builds in CI. A React Native rewrite would duplicate every screen, so I do not recommend it. If native performance limits appear on low-end phones, measure them first, then move specific screens to native Capacitor plugins.
3. **Challenge to the directive:** a separate "knowledge graph database" (e.g. a graph DB) is unnecessary at pilot scale. Postgres with recursive CTEs over `competency_prerequisites` handles graphs with tens of thousands of nodes, and keeps RLS in one place.
4. **Content before cleverness.** Every AI feature depends on licensed, curriculum-mapped content. Phase 1 (content foundation) gates Phases 2–6.
5. **Feature flags via entitlements.** New features start as `platform_features` entries that no plan grants. Pilots get them through Access grants or a pilot plan, without code branches.
