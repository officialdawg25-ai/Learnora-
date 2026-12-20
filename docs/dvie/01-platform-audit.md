# Deliverable 1 — Existing Learnora platform audit (evidence-based)

> **Correction (20 Dec 2026, later the same day).** This audit covers `staging/learnora-platform-v1` only. The statement that the 16 Dec migrations and four functions "exist on no branch" is **wrong**: they are on `claude/stoic-clarke-ko83zo`. That branch also already has a PWA shell, a Capacitor Android project, routing with deep links, e2e tests and a curriculum-graph migration (not yet applied). The ABSENT findings for PWA, Android, routing and tests are true of staging, not of that branch. Migrations and functions are now reconciled with the live project; see [00-reconciliation-2026-12-20.md](./00-reconciliation-2026-12-20.md). That branch has since been merged here (merge `1a1252f`) and its curriculum-graph migration is **applied in production** (`20261220012438_intelligence_foundation`). On the merged branch the entry JS chunk is 114.9 kB gzip with 22 lazy routes; see [07 §5](./07-blueprint-alignment.md).

**Audited:** 20 December 2026
**Repository:** `officialdawg25-ai/Learnora-`
**Branch audited:** `staging/learnora-platform-v1` (head `343bff2`, 259 commits), merged into the working branch `claude/relaxed-carson-mke8me` for this work.
**Live infrastructure inspected (read-only):** Supabase project `gkloowmlfxfrwcxggnzl`.
**Method:** I read the source code, ran a local build, and ran read-only SQL and Edge Function inventory calls. I made no writes to the database, storage, functions or deployments.

Status legend: **VERIFIED** = seen in code or live system this session · **PARTIAL** = exists but incomplete · **ABSENT** = searched for and not found · **NOT VERIFIED** = documented elsewhere but not re-checked this session · **BLOCKED** = could not be checked.

---

## 1. Headline findings

1. **No visual learning capability exists today.** **ABSENT.** The repository has no SVG diagram components, no canvas rendering, no graphing, no maths notation, no simulation code, and no animation or 3D library. The only dependencies are React, `supabase-js` and `lucide-react` icons. The DVIE is new work, not an extension of an existing visual system.
2. **Lessons render as plain text.** **VERIFIED.** `LearningPlayer.tsx` shows `content.body`, or else a raw `JSON.stringify` of the content, inside a `<div>`. `CourseBuilder.tsx` only writes `{format:'plain_text', body}`, and only for `text` and `activity` lessons. The schema already allows `video`, `audio` and `interactive` lesson types, plus a `resource_path` column, but nothing uses them. **This is the main place the DVIE plugs in.**
3. **The production database holds no learning content.** **VERIFIED.** It has 0 courses, 0 lessons, 0 learning objectives, 0 competency frameworks, 0 competencies, 0 knowledge sources and 0 assessments. There are 4 Auth users. That means no content migration is needed, but there is also nothing to demonstrate against until curriculum data exists.
4. **The repository and the live system have drifted apart.** **VERIFIED.** This must be fixed before any DVIE migration is written (see §7).
   - The live ledger has 83 migrations; the repository has 75 files. Seven migrations applied on 16 Dec 2026 exist on no branch: `learner_username_login_throttle`, `feature_entitlements`, `live_classroom`, `subscription_billing`, `learning_intelligence`, `credit_bank_access_and_pricing` and `pricing_unit_economics`. Another 20 migrations have matching names but different version timestamps.
   - Four deployed Edge Functions have no source in the repository: `livekit-token`, `livekit-webhook`, `subscription-checkout` and `subscription-notify`.
   - The deployed `learnora-ai` (v6) is a materially different program from the repository copy (see §4).
5. **The AI has never been used.** **VERIFIED.** `ai_activity` has 0 rows. The deployed gateway defaults to Cloudflare Workers AI (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`). Whether its credentials are set is NOT VERIFIED (secrets are not readable).
6. **Useful foundations already exist and should be reused, not duplicated:**
   - competency frameworks with hierarchy and prerequisites
   - learning objectives
   - evidence and mastery tables
   - entitlement metering (`consume_entitlement`), which gives per-plan, per-feature limits
   - a `learning.exam_prep` feature code, which is the hook for Learnora PASS
   - `learner_risk_signals`
   - RLS on every table

## 2. Frontend

| Area | Finding | Status |
|---|---|---|
| Stack | React 19.1, TypeScript 5.8, Vite 6.4, `@supabase/supabase-js` 2.58, `lucide-react` | VERIFIED |
| Routing | No router. `App.tsx` (45 kB) switches views with `useState<View>` and `useState<Role>`, so there are no deep links to a lesson, visual or simulation | VERIFIED |
| Code style | Dense, minified-style TSX (many components are 1–3 long lines). Hard to review and diff. New DVIE code should use conventional formatting | VERIFIED |
| Bundle | One JS chunk of **648.9 kB (169 kB gzip)** plus 119 kB CSS. Vite warns about chunk size. No code splitting | VERIFIED (local build) |
| Design system | One global `styles.css` (109 kB). No component library or tokens file. Includes a `prefers-reduced-motion` rule | VERIFIED |
| Accessibility | `aria-` attributes appear in only 5 files. The AI chat uses `aria-live`. There is no audit evidence | PARTIAL |
| PWA / offline | No web manifest, no service worker, no offline storage | ABSENT |
| Android | No Capacitor, TWA or native wrapper in the repository. Architecture docs mention "Android / Web / PWA" as a target only | ABSENT |
| i18n | Language preference fields exist in family/learner settings. There is no translation framework | PARTIAL |

### Portals (from `App.tsx` and components)

These are all present: learner portal and learning player; discovery; communities; live classes; parent/family workspaces (Family, Parent360, ParentPortal); educator studio (overview, course builder, assessment builder, operations, live scheduler, family messages, application); institution workspace; academic workspace (goals, credentials, opportunities); platform admin; role applications; invitations; Learnora AI assistant. **VERIFIED as code.** I did not log in to test them; that needs real accounts (see prior audits).

## 3. Learning, content and assessment

| Capability | Finding | Status |
|---|---|---|
| Course → module → lesson hierarchy | Tables `courses`, `course_modules`, `lessons`, plus `course_versions` snapshots | VERIFIED |
| Lesson types | Schema check allows `text, video, audio, interactive, live_recording, resource, activity`. The authoring UI offers only `text` and `activity` | PARTIAL |
| Lesson content format | `content jsonb`, written as `{format:'plain_text', body}`. No block model, no media, no maths | PARTIAL |
| Learning objectives | `learning_objectives(course_id, lesson_id, title, competency_code text)`. `competency_code` is free text, not a foreign key | PARTIAL |
| Curriculum graph | `competency_frameworks` → `competencies` (with `parent_competency_id` and `level`) → `competency_prerequisites`. Generic, with no CAPS-specific fields (grade, official reference, source document). 0 rows | PARTIAL |
| Evidence and mastery | `learner_competency_evidence` and `learner_competency_mastery` (introduced → mastered, confidence, `evaluator_version`) | VERIFIED (schema); no automated mastery calculation |
| Assessments | MCQ, numeric, short and long answer. Deterministic objective marking through `submit_assessment_attempt`. Private answer keys. Manual grading. `file_upload` exists in the schema but the player does not support it. No diagram or interactive item types | PARTIAL |
| Progress | `record_lesson_progress`. The UI explicitly separates completion from mastery (good practice to keep) | VERIFIED |
| Video / media | Live classes use LiveKit (functions deployed; source not in repo). There is no media library, no lesson media upload and no learning-media bucket | PARTIAL / ABSENT |
| Past papers / NSC / CAPS / memoranda | No tables, content or code. Only mentioned in strategy docs | ABSENT |
| Learnora PASS | No PASS module. The live `platform_features` table includes `learning.exam_prep` (access unit) in the Plus, Pro and Access plans | ABSENT (feature flag only) |

## 4. AI and knowledge

**Repository `learnora-ai`:**
- providers: OpenAI-compatible, Anthropic, Gemini
- tutor and teacher modes
- a rate limit of 20 requests per minute per user
- under-18 accounts blocked unless a guardian consent version and `ai_tutor` scope are configured
- teacher mode needs a verified educator
- retrieval is English full-text search over `knowledge_chunks`, top 5

**Deployed `learnora-ai` v6** (fetched read-only) adds the following, none of it in the repository:
- `workers_ai` provider as the default (Cloudflare account and token)
- entitlement metering through `consume_entitlement` and `release_entitlement_usage`
- `mode` values: `practice`, `study_plan`
- `style` values: `simple`, `detailed`, `example`, **`visual`**, `step_by_step`, `exam`
- academic-integrity instructions

The **`visual` style only asks the LLM to "describe a diagram … in text (use simple ASCII or a markdown table)"**. That is the exact gap the DVIE closes. It must not be presented as a visual capability.

**Knowledge ingestion:**
- Plain text only, up to 200k characters, split into 10k-character chunks.
- Stored as private drafts; an admin publishes them.
- No PDF parsing, embeddings, licence or attribution fields, document version, checksum or page references.
- Full-text search uses the English config only, so isiZulu or Afrikaans content would retrieve poorly.

**Frontend `LearnoraAssistant`:**
- A text chat that shows source markers.
- It does not send `mode` or `style`, so the deployed visual and practice modes are unreachable from the UI on this branch.
- It has no link to the current lesson. The tutor does not know which lesson or concept the learner is on.

## 5. Supabase (live, read-only)

| Item | Value | Status |
|---|---|---|
| Public tables | 97, all with RLS enabled | VERIFIED |
| Migrations | 83 applied remotely, 75 in repo | VERIFIED |
| Storage buckets | `learnora-verification`, `learnora-family-documents`, `learnora-profile-media`. All private. None for learning media or visuals | VERIFIED |
| Edge Functions | 12 deployed: `learnora-ai`, `learnora-admin`, `learnora-knowledge-ingest`, `payfast-checkout`, `payfast-notify`, `family-identity`, `family-tuition-checkout`, `family-tuition-notify`, `livekit-token`, `livekit-webhook`, `subscription-checkout`, `subscription-notify` | VERIFIED |
| Entitlements | `platform_features` (12 codes), `plan_features`, `subscription_plans` (for example `learner_plus_monthly` R59 and `learner_pro_monthly` R119), `feature_usage`, credit lots, pools and banks | VERIFIED (remote-only schema) |
| Learning intelligence | `learner_risk_signals` with `compute_learner_risk_signals` and `learner_risk_overview` | VERIFIED (remote-only schema) |
| Data | 0 learning content rows; 4 Auth users | VERIFIED |

## 6. Cloudflare, CI, tests, deployment

- **CI** (`.github/workflows/ci.yml`): `npm install`, `npm audit --audit-level=high`, `tsc --noEmit && vite build`. **VERIFIED.**
- **Tests:** no unit, component, e2e or visual-regression framework. `supabase/tests/security_invariants.sql` exists as a SQL script but CI does not run it. **ABSENT/PARTIAL.** The DVIE needs a test harness first, because its accuracy claims depend on automated tests.
- **Cloudflare:** previous audits record a `learnora-staging` Pages project with production deployments disabled. **NOT VERIFIED this session.** The repo has no `wrangler.toml`, Workers or R2 configuration. The deployed AI function references a Cloudflare account for Workers AI. R2 is recorded as BLOCKED in the 23 Nov audit.
- **Local build:** `npm run build` succeeded on the merged branch on 20 Dec 2026. **VERIFIED.**

## 7. Risks that must be resolved before DVIE implementation

1. **Fix the migration and function drift.**
   - Export the 8 remote-only migrations into the repository under their exact remote versions.
   - Rename the 20 timestamp-mismatched files to their remote versions.
   - Commit the source of the 4 remote-only functions and the deployed `learnora-ai` v6.
   - Until this is done, any `supabase db push` risks failure or divergence.
   - **This is a precondition and needs owner approval because it changes repository history conventions.**
2. **Add a test harness.** Vitest for pure model maths; Playwright for interaction and mobile viewports. Without it, "scientifically accurate" cannot be shown.
3. **Code-split now.** Simulations must load on demand. Adding them to the current single 649 kB chunk would hurt entry-level Android devices.
4. **Isolate staging data.** Staging writes to the primary project (per STATUS.md). Learner interaction telemetry for visuals must not be collected from real minors until consent and an isolated environment are approved.
5. **Clear official-content rights.** See Deliverable 8. I could not reach the DBE site from this session.

## 8. What works, what is incomplete, what must be built

| Works (keep) | Incomplete (extend) | Must be built |
|---|---|---|
| Auth, roles and RLS everywhere; course/module/lesson model; deterministic objective marking; completion ≠ mastery separation; entitlement metering; draft→publish knowledge governance; AI gateway with child-safety gates | Lesson content model (plain text → blocks); learning objectives → competencies FK; competency graph → CAPS curriculum fields; knowledge ingestion (PDF, licence, version, embeddings); assessment item types (diagram/interactive); AI ↔ lesson context | Visual renderer kit; simulation registry and modules; concept and misconception registry; representation selector; verification pipeline; visual review workflow; interaction telemetry; official resource library; PASS question bank; PWA/offline; Android wrapper; test harness |
