# Learnora — Phase 1 platform audit (16 December 2026)

Scope: Phase 1 of the "Next-Generation Education Ecosystem" brief. This audit inspects what exists today, before any redesign or new feature work. Every statement below is marked with one of these labels:

- **VERIFIED**: checked directly in this audit.
- **PARTIAL**: exists but incomplete.
- **BROKEN**: exists but does not work.
- **MISSING**: does not exist.
- **INFERRED**: an assumption still to be confirmed.

No data was written to the live database during this audit. The only change was the migration-file sync described in §2.

Sources checked:

- Git: every remote branch of `officialdawg25-ai/Learnora-`.
- Supabase project `gkloowmlfxfrwcxggnzl`: migration ledger, schema catalogue, advisors, Edge Functions, storage and row counts.
- Cloudflare account: Workers and R2 listing.
- Local checks: `npm run build` and the repository's `supabase/tests/security_invariants.sql`.

## 1. Headline findings

1. **The application lives on `staging/learnora-platform-v1`, not `main`.** `main` holds three files and is not an ancestor of staging. CI is green on staging's latest commits. *VERIFIED*
2. **There is no LiveKit implementation.** The brief assumes one exists. The live-class feature schedules sessions (`live_class_sessions`) and stores an external meeting URL. The educator UI states that "a native LiveKit room/token service is not configured". Video calling is therefore *MISSING*, not something that only needs auditing. *VERIFIED*
3. **There is no Android app, PWA manifest, service worker or offline support.** *MISSING*
4. **Payments are deliberately sandbox-only.** The PayFast ITN handler is well built: signature check, PayFast server validation, merchant/amount/currency match and an idempotent posting RPC. There is no subscription or entitlement engine: `billing_subscriptions` exists but no flow writes to it. *PARTIAL*
5. **Three Edge Functions are in the repo but not deployed:** `family-identity`, `family-tuition-checkout` and `family-tuition-notify`. Parent-created learner accounts and guardian tuition checkout cannot work against the live project. *BROKEN (deployment gap)*
6. **The staging frontend writes to the only Supabase project, which is effectively production.** There is no isolated staging database. *VERIFIED (from STATUS.md, consistent with config)*. This is a risk for any testing involving minors' data.
7. **The database foundation is strong and security-minded.**
   - 83 public tables (plus 2 views), all with RLS.
   - The repository security-invariant suite passes against the live database.
   - Server-only financial, safeguarding and review workflows.
   - Consent-scoped guardian access.

   *VERIFIED*

## 2. Migration sync (completed in this phase)

The repository's migration files had drifted from the remote ledger. They are now one-to-one with the 76 applied migrations; see `supabase/README.md` for the method and details.

Notable drift that was fixed:

- 18 files used placeholder versions that were never applied.
- One applied migration was missing from staging.
- Two files held SQL that differed from what was actually run.

Every live table, function, trigger, policy and bucket is created by a repository migration, with two exceptions:

- `public.rls_auto_enable()`, which the Supabase platform creates.
- The default extensions `pg_stat_statements` and `uuid-ossp`.

A replay on stock Postgres needs PostgreSQL 17, because migration `105740` uses the `MAINTAIN` privilege. A full replay against a local Supabase stack was not run (Docker was not available here). It remains a recommended CI step.

## 3. Implementation inventory

| # | Area | Status | Evidence / notes |
|---|---|---|---|
| 1 | Repository & branches | VERIFIED | 9 remote branches. `staging/learnora-platform-v1` (259 commits) is the app. `preview/*` and `foundation/*` branches have diverged and contain synced copies of staging work. `main` is stale. |
| 2 | React/Vite frontend | VERIFIED / PARTIAL | React 19.1, Vite 6.4, TS 5.8, supabase-js 2.58, lucide-react. Type-check and build pass. Single 649 KB JS bundle (169 KB gzip) with no code-splitting. One 109 KB global stylesheet. No router library: 23 views switched by state in `App.tsx`. Source is written in dense one-line style, which hurts reviewability. |
| 3 | Portal architecture | PARTIAL | Learner, parent/family, educator, institution and platform-admin workspaces exist. No portal was exercised end to end in a browser in this audit. |
| 4 | Supabase schema | VERIFIED | 83 public tables plus 2 analytics views, PostgreSQL 17.12, eu-west-1. Data: 4 auth users; roles are 2 active learners, 1 active parent/guardian and 1 pending educator. 0 platform administrators. 0 stored objects. |
| 5 | Authentication & authorisation | VERIFIED / PARTIAL | Supabase email/password. `user_roles` with server guards: an educator role needs verified credentials, and platform admin needs a separate `platform_administrators` record. **Leaked-password protection is OFF** (advisor WARN). No platform admin is assigned, so all review queues are unworkable until the bootstrap in `docs/operations/platform-admin-bootstrap.md` is done. |
| 6 | Relationships & RLS | VERIFIED | RLS on all tables. `security_invariants.sql` passes. The advisor shows 5 WARN findings for educator RPCs that are `SECURITY DEFINER` and callable by authenticated users. Each checks `is_class_staff` or `can_manage_academy` internally, so they appear intentional, but they need adversarial tests. No automated cross-tenant or cross-role RLS tests exist. |
| 7 | Storage | VERIFIED | 3 private buckets (`learnora-verification`, `learnora-family-documents`, `learnora-profile-media`) with owner-folder policies. No media library or video storage. |
| 8 | Cloudflare | PARTIAL / INFERRED | A `learnora` Worker exists, created and last modified 22 November 2026. STATUS.md documents a Pages project `learnora-staging` with production deployments disabled. No Wrangler or Pages config in the repo. No Learnora R2 bucket and no Cloudflare Stream usage. |
| 9 | Payments | PARTIAL | PayFast once-off course checkout plus ITN (sandbox-only by design). Double-entry ledger, refunds, settlement batches and reconciliation RPCs exist. Subscriptions, renewals, failed-renewal handling and educator payouts are not implemented. Whether merchant secrets are configured cannot be checked from here. |
| 10 | Video / real-time | MISSING | Scheduling plus an external meeting link only. No room or token service and no Supabase Realtime usage. |
| 11 | AI | PARTIAL | `learnora-ai` gateway: provider-agnostic (Anthropic, OpenAI and Gemini env vars), curriculum retrieval over `knowledge_chunks`, Tutor and Teacher modes, and age/consent gating. STATUS.md says no provider key is configured. Not verified live. No usage limits or metering beyond `ai_activity`. |
| 12 | Navigation & responsive layout | PARTIAL | Collapsible sidebar and responsive CSS exist. Arial is already the only font family. Not visually inspected on devices in this audit. |
| 13 | APIs / Edge Functions | VERIFIED | 5 deployed: `learnora-ai`, `learnora-knowledge-ingest`, `payfast-checkout`, `payfast-notify` (no JWT, signature-verified) and `learnora-admin`. Deployed `payfast-notify` and `learnora-admin` match the repo source. 3 family functions are not deployed (see §1.5). |
| 14 | Mobile / Android | MISSING | No Capacitor or React Native, no web manifest, no service worker. |
| 15 | Testing | PARTIAL | One read-only SQL invariant script. No unit, component, end-to-end or RLS behavioural tests. |
| 16 | CI/CD | VERIFIED | GitHub Actions on `main`, `foundation/**` and `staging/**`: `npm install`, `npm audit --audit-level=high` and `npm run build`. No database or migration checks in CI. Cloudflare Pages deploys previews (per STATUS.md). |

## 4. Critical risks (ranked)

1. **Children's data on a shared production database during development.** There is no isolated staging project or Supabase branch. Recommendation: create a Supabase branch or a second project before any test accounts are created. This incurs cost and needs the owner's approval.
2. **No platform administrator.** Educator, institution, guardian and course-publication reviews are all blocked by design until an operator assigns one.
3. **Brief assumptions that don't hold.** "Existing LiveKit implementation", "existing PayFast integration" (for subscriptions) and "existing branch to reuse for Android" are not present. These are new builds with new costs and new external accounts (LiveKit Cloud or self-hosted, PayFast merchant, Google Play developer account).
4. **Single-bundle, state-routed frontend written in one-line style.** Redesigning every portal (Phase B) on top of this is high-risk without first introducing routing, code-splitting and formatted source.
5. **Undeployed family functions.** Features visible in the parent UI cannot complete.
6. **Legal and consent gates.**
   - Guardian activation needs a server-configured approved consent version.
   - AI for under-18 users needs `LEARNORA_CHILD_AI_CONSENT_VERSION`.
   - Both depend on POPIA-reviewed consent text that does not exist yet.
7. **Leaked-password protection disabled.** This is a one-click Auth setting.

## 5. Recommended implementation order

This follows the brief's Phases A–I, re-sequenced by what the audit found.

1. **Baseline and safety (Phase A/H, small).** Each of these is small and reversible.
   - Isolated staging database (owner approval).
   - Enable leaked-password protection.
   - Deploy the 3 family functions.
   - Add migration replay and `security_invariants.sql` to CI.
   - Bootstrap one platform administrator.
2. **Frontend foundation (Phase B prerequisite).** Format the source, introduce a router with per-portal code-splitting, and extract a design-token layer: Arial hierarchy, colours and spacing. Behaviour stays the same; this gives the redesign a safe base.
3. **Design system and portal redesign (Phase B).** One portal at a time, learner first. Browser-verified at desktop and mobile widths.
4. **Entitlements before monetisation (Phase F core).** A server-side `feature_entitlements` model checked in RLS and Edge Functions. Then PayFast subscriptions (sandbox) on top of the existing ledger.
5. **Live classroom (Phase E).** Choose LiveKit Cloud vs self-hosted (cost decision). Add a token Edge Function tied to `live_class_sessions` membership, then a classroom UI. Must be tested with two real devices.
6. **Learnora Intelligence (Phase D).** Builds on the existing competency, mastery and evidence tables and the AI gateway. It needs a provider key and a cost ceiling.
7. **Android (Phase G).** Capacitor around the existing React app. It is the most code-reusing route; native WebRTC through the LiveKit SDK works in a Capacitor WebView.
8. **Commercial model and pricing (Phase 15).** A document deliverable, labelled as assumptions, that can be produced in parallel.

## 6. Decisions needed from the owner

- Approve a separate staging Supabase project or branch (paid).
- LiveKit Cloud account vs self-hosting, and a monthly video budget.
- AI provider and monthly AI budget ceiling.
- Which user to bootstrap as the first platform administrator.
- PayFast merchant account (sandbox credentials are enough to start).
- Whether `main` should be fast-forwarded to staging, or staging should remain the integration branch.
