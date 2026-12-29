# Learnora — UES-360 engineering report

Starting commit: `d584323` (`main`). Work branch: `claude/laughing-carson-hv08ds`. Date: 2026-12-21.
Everything below was produced by commands run in this session. Nothing was measured on a physical phone.

## Baseline (measured)
- Build: pass.
- Unit tests: node:test 25/25 and vitest 84/84.
- Bundle budget: all 54 chunks within limits.
- `npm audit --omit=dev`: 0 vulnerabilities.

## Live database (Supabase `gkloowmlfxfrwcxggnzl`, read-only checks)
- **Advisors:**
  - 93 SECURITY DEFINER RPCs are callable by `authenticated`.
  - 8 tables have RLS but no policies, so they deny all API access.
  - Leaked-password protection is off.
  - 19 `auth_rls_initplan` warnings and 62 unindexed foreign keys.
- **RPC review:** all 93 pin `search_path`, and each either checks a permission or relationship helper or is scoped to `auth.uid()`. No privileged RPC without an authorisation check was found.
- **P0, schema drift:** production has six migrations that exist only on the unmerged branches `claude/relaxed-carson-mke8me` and `claude/stoic-clarke-ko83zo`: visual_registry, pass_exam_preparation, visual_catalogue, show_me_visual, learning_laboratory and pathways_and_institutions.
  - Live RPCs such as `exam_save`, `exam_submit` and `upsert_exam_paper` therefore have no source on `main`.
  - `learnora-ai` on `main` calls `exam_ai_lockout`, which a database rebuilt from `main` would lack.
  - **NEEDS APPROVAL:** bring those migration files onto `main` under their live version numbers. This is git-only; nothing is re-applied.

## Fixed in this change: learner progress must not be silently lost
| ID | Sev | Problem (evidence at d584323) | Fix | Status |
|---|---|---|---|---|
| F-03 | P0 (data loss) | `src/lib/offline.ts` `tx()` had no `onabort`. Storage full aborts the transaction, so `queueEvent` never settled and the queued answer was lost. | Rejects on abort or error, and catches synchronous transaction errors. | VERIFIED: test fails on d584323 (hangs), passes now |
| F-02 | P0 (data loss) | `src/chemlab/learning/store.ts` resolved "saved" on request success, before the commit; an aborted transaction still read as saved. | Resolves only on `oncomplete`; rejects on abort or error. | VERIFIED: test fails on d584323, passes now |
| F-04 | P1 | `LearningPlayer.tsx:79` swallowed queue failures (`.catch(()=>null)`) and still said "Saved on this device". | A failure now tells the learner it was **not** saved and what to do. | VERIFIED by code path and typecheck; UI not exercised with a full disk |
| F-05 (part) | P1 | Lesson completion was queued only when `!navigator.onLine`, so a request that failed mid-flight was discarded. | Network failures (`status 0`, fetch errors) are queued too. Safe because completion at 100% is idempotent. | VERIFIED (unit tests for `isNetworkFailure`) |
| F-05 (part) | P1 | Memory Forge showed a raw "TypeError: Failed to fetch". | Plain "not saved, please answer again". **Not** auto-queued: a direct `practice_answer` is not de-duplicated server-side, so a retry could record the answer twice. | PARTIAL: server-side dedupe or routing through `sync_submit` is PROPOSED |
| ChemLab | P1 | `ChemLabWorkspace.tsx:166,357` ignored the save result. | A visible alert when the device save fails. | VERIFIED by typecheck and build |
| F-15 | P1 | `ci.yml` replaced the public `android-preview` APK on a push to any `claude/**` branch. | Publishing only from `main`. | VERIFIED by reading the workflow |

## Evidence
- New tests: `src/lib/offline.test.ts` and `src/chemlab/learning/store.commit.test.ts` (fake-indexeddb). The abort is simulated after a successful write, which is what a full disk does.
- `npm test`: node:test 25/25; vitest 6 files, 90/90.
- `npm run build`: pass. `check:bundle`: 54 chunks within limits.
- `test:e2e`, built against the mocked Supabase host exactly as CI does: exit 0, 67 checks PASS and 0 FAIL, including "sync: queued events sent once reconnected".

## Device memory (other apps being closed)
- `AndroidManifest.xml` has no `largeHeap`, services, receivers or wake locks, and `allowBackup="false"`.
- The 3D lab disposes geometries and materials and pauses when hidden; canvas textures are not disposed (P3).
- LiveKit uses `adaptiveStream` and `dynacast` and disconnects on unmount.
- The biggest memory users are the lazy LiveClassroom (168 KB gzipped JS) and LabScene (136 KB), plus their GPU and video buffers. They have not been measured on a 2–3 GB phone (PROPOSED device test with `adb shell dumpsys meminfo za.co.learnora.app`).

## Still open (PROPOSED, or NEEDS APPROVAL)
- **F-06, migration:** `sync_submit` permanently rejects events older than 30 days and treats transient errors as rejections.
- **F-07:** assessment answers live only in React state; no draft is kept and there is no `pagehide` flush.
- **F-08:** the exam client (on the unmerged branch only) is not flushed when the tab is hidden.
- **F-09, P0 before live tuition payments:**
  - Concurrent payments can overpay.
  - `provider_reference` is overwritten.
  - Migration M-2 is written out in the audit notes and has not been applied.
- **F-10/F-11, edge functions:**
  - The PayFast passphrase is allowed to be empty.
  - AI provider calls have no timeout.
  - The Gemini key is sent in the URL.
  - These need a deploy, which needs approval.
- **Accessibility, design sign-off:** muted-text contrast of 1.97–3.04:1 (needs 4.5:1) and about 250 font sizes under 12 px.
  *Update 29 December 2026:* all 316 declared sizes under 12 px raised to 12 px, and the six low-contrast greys replaced
  by `#5a6770` (5.2:1 or more on every portal background). axe `color-contrast` found 0 failures, and no visible text
  measured under 12 px, on the landing page and 11 learner views (measured with mocked data, so screens that only show
  with real data were not measured). The parent, educator, institution and admin portals were measured the same way
  afterwards: six more greys were replaced and their listed views then showed 0 failures. The design still needs
  a person's sign-off.
- **Auth setting:** turn on leaked-password protection.

## Rollback
Revert this commit. There is no database change, and the IndexedDB schema and keys are unchanged.

## Production changes, 2026-12-21

- Migration `20261221062053_payment_sync_exam_integrity` applied to the live project (`gkloowmlfxfrwcxggnzl`) after a full local replay (93 migrations, security invariants and behaviour tests 110/111 pass on PostgreSQL 16):
  - restores the six family notification types that `learning_laboratory` dropped (family messages, invoices, attendance, calendar, meetings and tuition confirmations were failing on insert);
  - tuition payments keep PayFast's merchant reference in `merchant_payment_id`; an overpayment is recorded as `confirmed_overpaid` and audited for refund instead of being refused after the parent was charged;
  - `sync_submit` returns `retry` for transient database errors (the app keeps the event); lesson progress accepted up to 180 days late;
  - `exam_mark_item` only re-marks questions awaiting a marker or under an open dispute.
- Edge functions deployed (existing `verify_jwt` kept): `family-tuition-checkout` v2, `family-tuition-notify` v2, `payfast-notify` v2. PayFast validation calls time out after 10 s and return 503 so PayFast retries.
- `learnora-ai`: 45 s provider timeout, Gemini key sent in the `x-goog-api-key` header instead of the URL, generic error text for learners. Deployed by CI on the push to `main`.
- Observed after deploy: both PayFast notification functions answer `503 not configured` — the PayFast merchant secrets are not set on the live project, so no PayFast payment can currently complete. This predates these changes.
- Not done: requiring `PAYFAST_PASSPHRASE` (its presence cannot be checked from here; requiring it blind could break a sandbox setup), leaked-password protection (Supabase dashboard only).

## Sign-in recovery, onboarding, intro and landing (2026-12-21)

### Android sign-in: root cause (VERIFIED in browser emulation and live auth logs; not on a device)
- Live auth logs on 2026-12-21 14:05–14:06 show four password sign-ins from an Android WebView
  (SM-A055F) to the live project, all answered `400 invalid_credentials`.
- The app wrote every auth error to `notice`, which only renders inside the signed-in shell. A
  rejected password therefore showed "Please wait…" and then nothing. There was no password reset.
- Fix: errors and info now render inside the dialog (`role="alert"` / `role="status"`) with plain
  messages (`src/lib/authFlow.ts`); `authenticate()` releases the button in `finally` and ignores a
  second submit while busy; auth and REST requests stop after 25 s / 30 s
  (`src/lib/fetchDeadline.ts`; Edge Functions and storage are untouched, nothing is retried);
  "Forgot your password?" sends a reset email and `PASSWORD_RECOVERY` opens "Choose a new password".
- Re-checked against the live project in a Pixel 7 emulation: the wrong-password message is shown
  and the button is usable again within 2 s. `tests/e2e/auth-flows.cjs` covers error, retry,
  persistence, reset and recovery with mocked traffic.
- Not verifiable here: behaviour on a physical Android phone, and whether the Supabase Auth redirect
  allow-list contains `https://learnora-staging.pages.dev/` (reset links from the app point there).

### Onboarding by account type
`src/lib/onboarding.ts` + `src/components/onboarding/OnboardingFlow.tsx`. Chosen from the sign-up
intent and the roles the server recorded; shown once after the first sign-in; skippable; saved to
`user_metadata.onboarding`. Learners → Starting Point / exam practice / ChemLab / courses; parents →
Children, with the learner-issued code and verification explained; educators → verification (or
Educator Studio once approved); institutions → application (or workspace once approved).
`tests/e2e/onboarding.cjs`.

### Book intro
`src/components/public/BookIntro.tsx`: three page turns on a spine, about 3.6 s on first visit,
1.7 s for returning visitors, a still version with reduced motion or on 2-core / 1 GB devices, never
replayed in the same session, skippable, and independent of the network. The cover uses the static
mark: the brick animation already plays in the Android splash. `tests/e2e/intro.cjs`.

### Landing page
`src/components/public/LearnoraLanding.tsx`: nine sections as specified. Only shipped features are
described; no statistics, testimonials or partners. Offline claims are limited to what exists
(course packs, queued progress, ChemLab resume, data saver), with a note that data is still used
online. Photographs are the two existing Unsplash images, labelled illustrative; new photography
could not be sourced from this environment (images.unsplash.com is blocked here). A failed photo
hides its frame. `tests/e2e/landing.cjs`.

## Android app updates from main (live site)

- The installed app now shows the live site `https://learnora.officialdawg25.workers.dev` (`capacitor.config.ts`
  `server.url`). Verified from this environment on 2026-12-22: that Worker is redeployed by Cloudflare Workers Builds
  on each push to main (check run "Workers Builds: learnora"), serves the current main build with the live Supabase
  project, and answers deep links. `learnora-staging.pages.dev` serves an older build and is no longer used by the app.
- Every build writes `/version.json`; an open app checks it on return to the front, on reconnect and every 30 minutes,
  and reloads onto a new deploy only when nobody is typing, in a dialog or playing media (`src/lib/appUpdate.ts`).
- `offline.html` (bundled in the APK) is shown when the site cannot be reached and nothing is cached. The service
  worker now also runs in the app; whether its offline cache works inside the Android WebView is **not verified on a
  device**.
- Not verified: whether the Supabase auth redirect allow-list includes the workers.dev address (if not, emailed links
  fall back to the project's Site URL).
- A native-shell change (Capacitor, `android/`) still needs a new APK. APKs install over earlier ones only once the
  stable signing-key secrets (`ANDROID_KEYSTORE_*`) exist; without them each build is signed with a one-off key.
