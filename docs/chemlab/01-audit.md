# 2. Existing Learnora technical audit

**Audited 20 December 2026.** Sources:
- every branch of `officialdawg25-ai/Learnora-`;
- the live Supabase project `gkloowmlfxfrwcxggnzl` (read-only listing tools and one read-only `select`);
- the Cloudflare account (read-only lists of Workers and R2 buckets).

No writes were made anywhere.

## 2.1 Which code is "Learnora"? (branch audit)

The brief names `staging/learnora-platform-v1` as the branch used before. That branch exists, but it is **not** the newest code.

| Branch | Head | Relation | Files |
|---|---|---|---|
| `main` (and this session's branch `claude/quirky-planck-4u39o5`) | `c48841d`, 23 Nov | Stale: one SQL migration and one audit note | 3 |
| `staging/learnora-platform-v1` | `343bff2`, 23 Nov | Integrated platform foundation; deployed to the Cloudflare Pages preview per its README | 144 |
| `claude/stoic-clarke-ko83zo` | `1ab2de5`, 20 Dec | **staging + 28 commits.** Adds LiveKit, billing, the credit bank, Android CI, the Learnora 2.0 blueprint and the Phase 1 intelligence foundation | 267 |
| `claude/relaxed-carson-mke8me` | `5112f8b`, 20 Dec | staging + 5 commits | 154 |
| `preview/*`, `foundation/*` | Nov | Earlier feature lines, diverged from staging | 17–144 |

**VERIFIED:** `git rev-list --left-right --count staging...stoic-clarke` returns `0 28`, so stoic-clarke strictly contains staging.

**This audit therefore describes `claude/stoic-clarke-ko83zo`.** ChemLab implementation should branch from whichever line the owner chooses as the release line (decision **D1**, [§28](08-delivery.md#28-outstanding-decisions-and-dependencies)).

This blueprint is committed to the session branch, which is based on the stale `main`. That is documentation only and does not affect code.

## 2.2 Audit findings by area

| # | Area | Finding | Status |
|---|---|---|---|
| 1 | **Repository structure** | Single Vite app: `src/` (React components by role), `supabase/` (migrations, 12 functions, SQL tests), `android/` (Capacitor), `tests/e2e/` (Playwright scripts), `docs/` (audits, architecture, a 40-section 2.0 blueprint). No monorepo or packages. | VERIFIED |
| 2 | **Frontend architecture** | React 19.1, Vite 6.4, TypeScript 5.8, `@supabase/supabase-js` 2.58, `lucide-react`, `livekit-client` (lazy). Workspaces are `React.lazy` chunks switched in `src/App.tsx` (175 lines, dense one-line style). No state library, no CSS framework. **No 3D, Canvas or simulation code of any kind.** | VERIFIED |
| 3 | **Routing** | Custom History API router in `src/lib/router.ts`. URL shape `/<role>/<view>[/<tab>]`, with view and tab validated by `/^[a-z][a-z0-9-]{0,40}$/`. Every route is re-checked against authorised roles in `App.tsx`. `/learner/chemlab/<tab>` fits this without changes to the router's logic. | VERIFIED |
| 4 | **Authentication** | Supabase Auth (email). Learner username login for younger learners through the `family-identity` function, throttled at 5 failures per username per 15 minutes. | VERIFIED code; device UAT not done |
| 5 | **Roles and permissions** | `user_roles` with `learner`, `parent_guardian`, `educator`, `institution`, `platform_admin`. Role applications, guardian consent scopes (`learning_progress`, `assessment_reports`), `private.*` SECURITY DEFINER helpers (`can_manage_academy`, `has_active_membership`, `guardian_has_scope`). | VERIFIED |
| 6 | **Supabase schema** | Live: **97 public tables, 97 with RLS**, **83 migrations**, and the ledger matches the repo one to one up to `20261216111746`. The branch adds `20261220120000_intelligence_foundation`, which is **not applied live** (it is absent from `list_migrations`). | VERIFIED |
| 7 | **Educational content structures** | `courses` → `course_versions` → `course_modules` → `lessons` (`lesson_type` includes `'interactive'` and `'activity'`, with `content jsonb`). `learning_objectives` link to competencies. `class_courses` assigns courses to `institution_classes`. **Live counts: 0 courses, 0 competency frameworks, 0 competencies, 0 assessments, 0 knowledge sources.** | VERIFIED (empty) |
| 8 | **Lesson and assessment engines** | `record_lesson_progress`, assessment attempts with private keys (`assessment_question_keys`), server-side marking, `LearningPlayer`, `AssessmentBuilder`. | VERIFIED code; unexercised with real content |
| 9 | **Curriculum integration** | Competency frameworks and prerequisites (live). On the branch only: framework provenance and review, an `import_competency_framework` RPC, a `misconceptions` model, adaptive diagnostics and a recovery path, and evidence types extended with `simulation`, `explanation`, `diagnostic` and others, plus an `assisted` flag. **No CAPS framework has been imported.** | Live PARTIAL; branch PROPOSED-and-coded |
| 10 | **AI tutor** | Edge Function `learnora-ai` (live v6) with modes tutor, teacher, practice and study_plan. Each call is entitlement-checked (`consume_entitlement`). Retrieval uses English `tsvector` over `knowledge_chunks`. Supports the Workers AI, Anthropic, Gemini and OpenAI-compatible providers. **No provider credential is configured** (per prior audit; the code returns 503 when no model is set). | PARTIAL |
| 11 | **File and media storage** | Three private buckets: `learnora-verification`, `learnora-family-documents`, `learnora-profile-media`. There is no learning-media bucket. Cloudflare R2 has **no Learnora bucket** (the account's three buckets belong to other projects). Cloudflare Stream was not inspectable. | VERIFIED |
| 12 | **Cloudflare deployment** | Per the repo README, a Pages project `learnora-staging` serves `staging/learnora-platform-v1` with production deployments disabled. I could not inspect Pages with the available tools. The Workers list shows a `learnora` Worker last modified 22 Nov, described by the prior audit as a "Hello world" placeholder. | Pages INFERRED from docs; Worker VERIFIED as present |
| 13 | **Android** | Capacitor 7 (`za.co.learnora.app`). CI builds a **debug** APK and publishes the `android-preview` pre-release (the tag exists on the remote). No release keystore. The WebView has `allowMixedContent: false`. | VERIFIED |
| 14 | **Design system** | Plain CSS with tokens in `src/styles.css` (`--ink #22231f`, `--paper #f6f5f1`, `--line`, accent `#77709e`) and a later `portal-refresh.css` layer. Arial/Helvetica, restrained, editorial, no gradients-as-decoration. Icons from `lucide-react`. Type floor 11–12 px. This fits ChemLab's "premium, restrained" direction. | VERIFIED |
| 15 | **Testing and CI** | GitHub Actions, five jobs: build plus `npm audit`; PG17 migration replay plus `security_invariants.sql` plus behaviour tests `010`–`060`; Deno check and tests; Playwright e2e against a **mocked** Supabase; Android build. **There is no unit-test runner for TypeScript** (no vitest or jest). | VERIFIED |

**Further facts relevant to ChemLab:**
- **Evidence types live today:** `assessment`, `project`, `practical`, `educator_observation`, `portfolio` (VERIFIED by reading the live CHECK constraint). `simulation` exists only on the branch.
- **Extensions available but not installed:** `vector` (0.8.2), `pg_cron`, `pgmq`, `pg_jsonschema`, `pgtap`. Installed: `pgcrypto`, `uuid-ossp`, `pg_stat_statements`, `supabase_vault` (VERIFIED).
- **Service worker:** `public/sw.js` caches only the app shell and hashed `/assets/`, `/icons/` and `/brand/` files. It *deliberately never caches Supabase data*, so nothing personal is left on shared devices. ChemLab must respect this principle (VERIFIED).
- **Entitlement pattern:** every metered feature is a `platform_features` row with code `^[a-z][a-z0-9_.]{2,60}$`, granted through `plan_features` (VERIFIED). ChemLab features must follow it.

## 2.3 What ChemLab extends, and what is genuinely new

| Need | Reuse (existing) | New (PROPOSED) | Why new is unavoidable |
|---|---|---|---|
| Identity, roles, consent | `auth.users`, `profiles`, `user_roles`, guardian scopes | none | n/a |
| Curriculum mapping | `competency_frameworks`, `competencies`, `learning_objectives` | `chemlab_experiment_competencies` (link table) | Experiments live in content packs, not in `lessons` alone |
| Placing a practical in a course | `lessons` (`lesson_type='interactive'`, `content = {chemlab_experiment_id, pack_range}`) | none | n/a |
| Assigning to a class | `class_courses`, `institution_classes`, `class_memberships` | `chemlab_practical_assignments` (open/close dates, hint policy, assessed flag) | `class_courses` has no due dates or assessment conditions |
| Learner evidence | `learner_competency_evidence` (`simulation` type, `assisted` flag) | none | Requires the branch migration to land first (dependency **DEP-1**) |
| Misconceptions | `misconceptions`, `learner_misconceptions` (branch) | `chemlab_error_codes` in content packs, mapped to `misconceptions.id` | Practical errors (e.g. "unrinsed burette") are not question-answer pairs |
| AI | `learnora-ai`, `ai_conversations`, `ai_messages`, `ai_activity`, entitlements | a new `chemlab` mode; feature `ai.chemlab.explain` | n/a |
| Metering and access | `platform_features`, `plan_features`, Access grants | features `chemlab.access`, `chemlab.assessed_practical` | n/a |
| Audit | `audit_events` | none | n/a |
| Scientific content | none | content packs (Git) + `chemlab_content_releases` + `chemlab_reviews` | Nothing like it exists |
| Attempts and reports | none | `chemlab_attempts`, `chemlab_attempt_segments`, `chemlab_measurements`, `chemlab_notebook_entries`, `chemlab_reports`, `chemlab_interventions` | Nothing like it exists |
| Simulation, rendering | none | engine, 2D workbench, optional 3D | Nothing like it exists |

## 2.4 Architectural risks found in the audit

| ID | Risk | Effect on ChemLab | Mitigation |
|---|---|---|---|
| A1 | No curriculum content and no CAPS framework live | ChemLab cannot map to competencies until a framework is imported | ChemLab ships its own reviewed competency list for its experiments, imported through the existing `import_competency_framework` RPC (branch). Dependency **DEP-2**. |
| A2 | The intelligence-foundation migration is not live | `simulation` evidence and misconceptions are unavailable | Land the branch migration first (**DEP-1**), or ship the prototype with no evidence write-back |
| A3 | Staging and production share one database (prior audit TD1) | ChemLab migrations tested on production | Use a disposable Supabase branch or the CI replay database for all ChemLab migrations (decision **D5**) |
| A4 | No TypeScript unit-test runner | The engine cannot be regression-tested | Add `vitest` as a dev dependency. It is the one new tool the engine strictly needs ([§21](08-delivery.md#21-testing-and-quality-assurance-strategy)). |
| A5 | No production web host or R2 bucket for learning assets | Nowhere to serve content packs and 3D assets | The prototype serves packs as hashed files in `dist/` (they are small). R2 is needed only when 3D assets grow (decision **D3**). |
| A6 | Main bundle is about 1.6 MB (prior audit) | Adding Three.js to the main chunk would hurt 2G/3G users | ChemLab and especially 3D load only on `/learner/chemlab` routes, with separate chunks and budgets ([§22](06-experience.md#22-accessibility-and-performance-strategy)) |
| A7 | AI provider not configured | AI hints are unavailable | Every hint level has an authored, offline, deterministic fallback. AI is enrichment only ([§15](03-architecture.md#15-ai-tutor-integration-architecture)). |
| A8 | Dense one-line source style (TD4) | Risky edits to `App.tsx` | ChemLab touches `App.tsx` with three small additions only (lazy import, nav item, view case) |
| A9 | Debug-only APK | No Play Store distribution | Outside ChemLab scope; already on the platform roadmap |

## 2.5 Estimated complexity and cost implications (summary)

ChemLab is the largest single feature Learnora has proposed. Its cost is dominated by **people time**, especially scientific and curriculum review, not infrastructure. [§23](08-delivery.md#23-infrastructure-and-cost-assessment) gives the infrastructure estimate: near-zero marginal cost per attempt without AI, and the existing Workers AI unit cost when AI is used. [§24](08-delivery.md#24-phased-development-roadmap) gives effort ranges with their assumptions.

## 2.6 What I could not inspect (BLOCKED)

| Item | Reason | Consequence |
|---|---|---|
| Official CAPS Physical Sciences FET document | `www.education.gov.za` is not reachable from this session's network | **Every CAPS mapping in §11 is AWAITING VERIFICATION.** Candidate mappings come from search results that quote the document, and are cited. |
| Cloudflare Pages configuration and Stream | Not available through the connected Cloudflare tools | Hosting facts come from the repo README (INFERRED) |
| Real Android devices | None attached | Performance targets in §22 are budgets to verify, not measurements |
| Provider dashboards (Workers AI, LiveKit) | No credentials configured | AI cost uses the unit costs already documented in `docs/strategy/commercial-model.md` on the stoic-clarke branch |
