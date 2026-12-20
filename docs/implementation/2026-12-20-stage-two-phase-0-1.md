# Learnora 2.0 Stage Two: Phase 0 and Phase 1 verification

Date: 20 December 2026. Branch: `claude/stoic-clarke-ko83zo`.
Plan: [blueprint section 9](../blueprint/09-delivery.md).

Status words: **VERIFIED** (tested and working), **PARTIAL** (works, with a named gap),
**BLOCKED** (needs something only the owner can provide), **BROKEN** (does not work).

## Phase 0: readiness

| Item | Status | Evidence |
|---|---|---|
| Delete 2 leftover credit-accrual rows (audit S3) | VERIFIED | Deleted with the owner's approval. `my_credit_bank` recreates the marker on first use. |
| Teacher Intelligence control in the assistant looked clickable but did nothing | VERIFIED | It is now a plain label (`LearnoraAssistant.tsx`). |
| Rate limits (audit S5) | VERIFIED, already present | `learnora-ai` allows 20 requests per minute per user. `family-identity` locks a username after 5 failed logins in 15 minutes. An earlier audit draft wrongly said there were none; that was corrected. Per-IP limits are still missing (Low). |
| Leaked-password protection | BLOCKED | A Supabase dashboard setting that only the owner can change. The security advisor still flags it. |

## Phase 1: intelligence foundation

The migration `supabase/migrations/20261220012438_intelligence_foundation.sql`:

- extends the existing competency graph and mastery engine, without adding parallel tables;
- is additive;
- lists its rollback steps in its header.

| Item | Status | Evidence |
|---|---|---|
| Curriculum provenance and review: source citation required, drafts hidden from learners, publish/return/archive with audit events | VERIFIED | Behaviour test `060`. CI database job passed. Applied to production on 20 Dec (ledger `20261220012438`). |
| Framework import (JSON): validates codes, parents, prerequisites and cycles; writes drafts only | VERIFIED | `060` checks that uncited and cyclic imports are refused, and that published frameworks cannot be re-imported. |
| Admin curriculum panel | VERIFIED (build and mocked UI) | `CurriculumPanel.tsx` is in the platform admin workspace. It has not been tried against production data, because there are no frameworks yet. |
| Educator question tagging (topic per question) | VERIFIED (build) | `AssessmentBuilder.tsx` calls `set_question_competencies`, which only course managers can use (tested in `060`). |
| Adaptive diagnostic: walks the prerequisite graph back from a target, stops a branch on a correct answer, limit of 12 questions, no AI | PARTIAL | `060` runs a 7-question diagnostic on CI demonstration data and gets the expected break points. Mocked e2e passes. **Production has no published framework or tagged questions, so learners see an empty state there.** |
| Foundation Recovery path: ordered steps from break points to the target, with lessons and misconceptions | PARTIAL | Same as above. It needs real curriculum content. |
| Mastery evaluator rules-v2: certainty labels, and confidence that weights independent and recent work | VERIFIED | `040` and `060` (independence 0.75, certainty labels). Production had 0 mastery rows, so nothing was re-scored. |
| Misconception detection and resolution | VERIFIED (CI) | `060`. |
| Learner "Starting point" page | VERIFIED (mocked e2e, desktop and 375px wide) | Offline banner, loading, error with retry, and empty states. No judgemental wording (checked by e2e). |
| Educator objective→competency mapping UI | PARTIAL | `link_objective_competency` exists. There is no screen for it yet. |
| pgvector and hybrid retrieval (B-013) | DEFERRED | Embeddings need Cloudflare Workers AI credentials, which have not been provided. |
| Real curriculum content (B-018) | BLOCKED (D1) | Needs a licensed, citable source chosen by the owner. No curriculum statements were invented. |

## Checks run

- **Local PostgreSQL 17:** clean replay of all migrations, the security invariants (102 public tables with RLS) and behaviour tests 010–060. All passed.
- **`npm run build`** (TypeScript): clean.
- **Mocked Playwright e2e:** all checks pass, including 6 new Starting point checks and "no page errors".
- **GitHub Actions on `1ab2de5`:** all passed (build, database, edge-functions, e2e, android).
- **Production security advisor after applying:** no new kinds of finding.
  - The new RPCs show up under the existing informational pattern "signed-in users can execute a SECURITY DEFINER function". This is intended: each checks permissions inside, and none can be called by anonymous users.
  - The tables with RLS but no policy are the same three as before, and they are service-only.

## Not caused by this work

The Cloudflare "Workers Builds: learnora" check also fails on the two earlier commits (`49fe799`, `16dce7f`). It is the owner's Cloudflare build integration. Its logs are on the Cloudflare dashboard, which this session cannot open.
