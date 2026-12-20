# Stage Two, Phase 2: adaptive core, offline and the answer checker

Date: 20 December 2026. Branch: `claude/stoic-clarke-ko83zo`.

## What was built

| Unit | Where | Status |
|---|---|---|
| Practice-only question pool (integrity fix) | `private.practice_question_eligible`, `private.diagnostic_pick_question` | VERIFIED |
| Per-topic evidence from assessment attempts | `private.record_attempt_evidence` + trigger | VERIFIED |
| Per-question results for the learner, never the key | `public.attempt_question_results` | VERIFIED |
| Prerequisite Detective ("Why am I wrong?") | `public.prerequisite_check_start`, `CheckPanel.tsx` | VERIFIED |
| Teach me from zero, Test whether I really understand | `AttemptFeedback.tsx`, `practice_question` (transfer) | VERIFIED |
| Explain it another way | `AttemptFeedback.tsx` → assistant prefill | PARTIAL: depends on Cloudflare AI credentials. Only the question prompt is sent |
| Teaching intervention log with measured outcome | `teaching_interventions`, `log_intervention`, `my_intervention_summary` | VERIFIED. "Best so far" is a simple rule, not a bandit |
| Memory Forge spaced review | `review_schedule`, `memory_forge_due`, `practice_answer`, `MemoryForgeWorkspace.tsx` | VERIFIED |
| Educator class insights | `class_mastery_insights`, `ClassInsights.tsx` | DB VERIFIED; screen not in e2e |
| Parent Coach Card | `guardian_coach_card`, `CoachCard.tsx` | DB VERIFIED; screen not in e2e |
| Reviewed glossary (author cannot approve own term) | `glossary_terms`, `upsert_/review_glossary_term`, `GlossaryPanel.tsx` | VERIFIED in DB tests |
| Offline sync, idempotent | `device_sync_*`, `sync_submit`, `src/lib/offline.ts` | VERIFIED |
| Offline course packs and app shell | `offline.ts` packs, `public/sw.js` v3, `offline-manifest.json` | PARTIAL: client side only, no server `pack-build` |
| Data saver and data meter | `src/lib/dataSaver.ts`, `DataAndOfflineSettings.tsx` | VERIFIED |
| i18n layer | `src/lib/i18n.ts` (English catalogue only) | PARTIAL: home-language catalogues wait for native-speaker review |
| Answer checker (CAS) spike | `supabase/functions/_shared/cas.ts` | PARTIAL: 45 tests pass; not wired into marking |

## Evidence

- Local Postgres 17 replay: 85 migrations, security invariants (107 RLS tables), behaviour tests 010 to 070 all pass, twice in a row.
- CI on `f5bd09a`: build, database, edge-functions, e2e and android all succeeded.
- e2e (mocked Supabase, Chromium): 37 PASS, 0 FAIL. Covers the signature controls, explain-another-way prefill, saving a course for offline and opening it offline, queuing answers offline and syncing on reconnect, Memory Forge, and settings. Phone width (375 px) screenshots reviewed.
- Edge functions: `deno test */*_test.ts`, 50 passed, of which 45 are answer-checker cases.
- Production: migration `20261220064953_adaptive_core` applied after checking that production had no diagnostic sessions, attempts, competencies or questions. Verified afterwards: 5 new tables with RLS, 13 RPCs, 4 triggers, no anon execute. The security advisor shows only the expected "signed-in users can execute SECURITY DEFINER" warnings (each function checks its own permission), 3 older service-only tables, and leaked-password protection being disabled (an owner setting).

## Notable fixes found while testing

- **Integrity:** diagnostics could previously pick formative or summative questions, letting a learner probe graded answers. Only practice and diagnostic assessments are used now.
- **Offline chunks:** lazy screens failed offline because chunks were never precached, and because `Vary: Origin` stopped cache matches. Fixed with a build-time offline manifest and `ignoreVary`. A view error boundary now shows a clear message instead of a blank app.
- **Flaky tests:** two assertions depended on the order of checks finishing in the same instant; both now accept either correct starting point.

## The answer checker

Three verdicts only: `equivalent`, `not_equivalent`, `undetermined`. `undetermined` means the checker does not guess and a person marks the answer. Exact rational arithmetic for numbers; seeded sample-point comparison for algebra; equations compared up to a non-zero multiple. Ambiguous input such as `1,000` (a thousand, or 1 with a decimal comma) is withheld. Known limit: expressions that differ only at isolated points, such as (x²−1)/(x−1) and x+1, are reported equivalent. Next step: call it from the marking path for `numeric` and a new `expression` question type, with `undetermined` routed to manual marking.

## Rollback

The steps are in the header of `supabase/migrations/20261220064953_adaptive_core.sql`. Run them only with owner approval.

## Still needs the owner

Cloudflare Workers AI credentials (explain-another-way, orchestrator), LiveKit and PayFast credentials, turning on leaked-password protection, reviewed legal consent text, a release keystore, hosting choice (D3), a pilot partner (D4), curriculum content (D1), and native-speaker reviewers for home-language terms.
