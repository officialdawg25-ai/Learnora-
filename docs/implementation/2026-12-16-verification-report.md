# Learnora verification report: 16 December 2026

Branch: `claude/stoic-clarke-ko83zo`. Supabase project: `gkloowmlfxfrwcxggnzl`.

Every migration and Edge Function listed here has been applied or deployed to the live project. No production payment, AI or video traffic has run, because the provider credentials have not been supplied (see [Blockers](#outstanding-blockers)). No test users, payments, results or testimonials were inserted into production.

Status labels follow the brief:

- **Verified**: implemented and verified.
- **Partial**: implemented, partly verified.
- **Blocked**: implemented, blocked by external configuration.
- **Proposed**: not implemented.

## Evidence of tests

| Suite | Where | What it proves |
|---|---|---|
| `database` CI job | GitHub Actions, PostgreSQL 17 | All 81 migrations replay from empty. `security_invariants.sql`: 92 public tables, all with RLS, no anonymous writes. Four behaviour suites: entitlements, live classroom, subscription billing, learning intelligence |
| `edge-functions` CI job | Deno 2 | Type check of every function. Unit tests for PayFast signatures and LiveKit webhook verification. The two PayFast helper copies are byte-identical |
| `e2e` CI job | Playwright, Chromium, mocked Supabase | 10 checks: plans and usage meters, current plan, mastery, risk signal, live waiting room, AI answer, usage line, "explain differently", no page errors |
| `build` CI job | Node 22 | Type check, production build, `npm audit` high-severity gate (0 vulnerabilities after overriding `tar` to 8.1.9) |
| `android` CI job | ubuntu-latest, JDK 21 | `cap sync` and `assembleDebug`: BUILD SUCCESSFUL in run 49739325017. The debug APK is uploaded as artifact `learnora-debug-apk` |
| Live smoke tests | Production endpoints | `livekit-token`, `learnora-ai` and `subscription-checkout` return 401 without a JWT. `livekit-webhook` and `subscription-notify` return 503 "not configured" (no secrets yet). All five CI jobs passed on commit 2b1aa42 (run 49739325017). Anonymous users can read `subscription_plans`; `feature_usage` and `consume_entitlement` are denied (42501) |
| Supabase advisors | Production | No public table lacks RLS. The remaining WARNs are intentional definer RPCs that return only the caller's own data. Leaked-password protection is off (an owner toggle) |

## Deliverables

| # | Deliverable | Status | Notes |
|---|---|---|---|
| 1 | Initial technical audit | Verified | `docs/audit/2026-12-16-phase-1-platform-audit.md` |
| 2 | Architecture | Verified | `docs/architecture/*`. Server-side entitlements, private-schema definer functions, Edge Function gateways for each provider |
| 3 | Redesigned UI across all portals | Partial | New billing, insights, AI and live-classroom surfaces, and lazy-loaded workspaces. Existing portal screens were kept, not redesigned wholesale. Visual checks were done with Playwright screenshots on a mocked backend only |
| 4 | Design system | Partial | Arial everywhere, existing tokens in `src/styles.css`, extended for new components. There is no separate component library |
| 5 | Learner portal | Partial | Lessons, assessments, progress with mastery and risk signals, AI companion (tutor, practice, study plan), live classes, plans. Not exercised with real accounts |
| 6 | Parent portal | Partial | Family 360, academics with insights (risk alerts gated to Family Plus), tuition, plans. Guardian activation needs an approved consent version |
| 7 | Educator portal | Partial | Studio, assessments, rosters, live-class scheduling with built-in classroom, plans. Paid publishing is gated in the database |
| 8 | Institution portal | Partial | Classes, memberships, allocation, aggregate reports, plans |
| 9 | Administrator portal | Partial | Permission-scoped review queues. The first `platform_owner` has been assigned. Not yet exercised end to end |
| 10 | Learnora Intelligence | Partial (AI blocked) | Rules-based mastery (rules-v1) and explained risk signals are verified in CI. AI tutor, practice and study plans with entitlement metering are deployed, but blocked on Cloudflare credentials |
| 11 | Video classroom | Blocked | `livekit-token` and `livekit-webhook` are deployed. Classroom UI (waiting room, mic, camera, screen share, raise hand, chat, audio-only) and access windows are tested in CI. Needs LiveKit Cloud keys and webhook registration |
| 12 | Subscriptions and entitlements | Verified (server); billing blocked | The entitlement engine and usage metering are live and tested. PayFast recurring checkout and ITN are deployed, but blocked on sandbox credentials |
| 13 | Payment integration | Blocked | Course, tuition and subscription flows are sandbox-only. Known risk: `payfast-checkout` and `family-tuition-checkout` omit `merchant_key` and the documented field order |
| 14 | Educator monetisation | Partial | Paid course publication gating, orders, ledger and earnings records exist. Payouts are deliberately disabled pending legal and PayFast approval |
| 15 | Marketplace | Partial | Public discovery plus paid course checkout (sandbox). No commission policy has been approved |
| 16 | Android app and verified build | Partial | Capacitor project `za.co.learnora.app` with backups disabled and the camera and microphone permissions LiveKit needs. CI builds a debug APK. A signed release build is blocked on a signing keystore, and the APK has not been tested on a device |
| 17 | Database migrations | Verified | 81 files, matching the live ledger one-to-one (`supabase/README.md`) |
| 18 | Security and RLS audit | Verified | CI invariants, advisors, `docs/security/role-permission-matrix.md` |
| 19 | Automated test suite | Verified | The five CI jobs above |
| 20 | End-to-end testing report | Partial | Mocked-backend Playwright only. No real-account, real-device or provider-sandbox end-to-end run yet |
| 21 | Performance and infrastructure | Partial | Main JS bundle down from 660 KB to 392 KB. LiveKit (632 KB) is lazy-loaded. The PWA service worker caches the app shell. No load testing done |
| 22 | Pricing catalogue | Proposed (data live) | `docs/strategy/commercial-model.md`. The prices are in the database but not yet approved |
| 23 | Operating cost and profitability model | Proposed | Assumption-based formulas in the same document. No measured costs yet |
| 24 | Deployment documentation | Verified | `docs/operations/provider-configuration.md`, `platform-admin-bootstrap.md`, `supabase/README.md` |
| 25 | Blockers and recommendations | Verified | Below |

## Outstanding blockers

Each of these needs action from the owner. Credentials go into Supabase Edge Function secrets, never into chat or the repository.

1. **Cloudflare Workers AI**: set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_API_TOKEN`.
2. **LiveKit Cloud**: set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`, and register the webhook URL.
3. **PayFast sandbox**: set the merchant ID, key, passphrase and the return, cancel and notify URLs (see the provider doc). Then run the pre-activation checklist, including a full subscribe → renew → cancel cycle.
4. **Fix and retest** `payfast-checkout` and `family-tuition-checkout` signature field order and `merchant_key` against the sandbox.
5. **Legal approval** of the child AI consent version and the guardian consent version (POPIA, Children's Act). Until then, under-18 AI and guardian activation stay blocked by design.
6. **Android**: create a release keystore, store it as GitHub secrets, add a signed `assembleRelease` job, and test on physical devices.
7. **Supabase Auth**: turn on leaked-password protection in the dashboard.
8. **Offline learning**: only the app shell works offline. Offline lesson content and sync are not implemented.
9. **Staging isolation**: tests use CI Postgres because a paid Supabase branch was declined. Real-account testing therefore runs against the production project, so use clearly marked test accounts only.

## Recommendations

Configure the providers in the order above, because each one unlocks a verifiable end-to-end flow. Then run real-account journeys for each role, measure AI and video unit costs to confirm the plan limits, and get legal sign-off before onboarding minors or taking live payments.
