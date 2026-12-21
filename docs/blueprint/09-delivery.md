# Delivery: roadmap, QA, risks, PRD, backlog, acceptance criteria

This file covers blueprint sections 30, 31, 34, 36, 37 and 40.

## 30. Roadmap

### 30.1 Sequencing decision

The directive's phase list is a starting point. I keep its phase names and change two things:

1. **Phase 0 becomes "Audit and readiness".** The audit is done (§4). The readiness work is not: providers, consent, signing keys and staging isolation are all blockers that sit in front of any real learner.
2. **A rural minimum moves into Phase 2.** The pilot is in Giyani, so offline packs, data-saver mode and one home language cannot wait for Phase 5. The rest of the rural infrastructure (hubs, shared devices, full multilingual support) stays in Phase 5.

**Smallest viable release (SVR = Phases 0 + 1 + 2).** One subject band for the pilot (e.g. Grade 10–11 Mathematics, to be confirmed with the partner) includes:

- diagnostic placement
- a Learning Intelligence Profile with certainty labels
- Foundation Recovery pathways
- a guided tutor with the five signature controls, CAS-checked
- Memory Forge
- offline packs with sync
- data-saver mode
- an English interface, plus a Xitsonga glossary and explanations (Beta)
- a parent Coach Card
- educator class insights

It contains nothing else. **Do not build every feature at once.**

```mermaid
gantt
  title Proposed sequence (durations are indicative for 1–2 engineers; not commitments)
  dateFormat  YYYY-MM-DD
  axisFormat  %b
  section SVR
  Phase 0 Readiness            :p0, 2027-01-11, 3w
  Phase 1 Intelligence foundation :p1, after p0, 6w
  Phase 2 Adaptive + rural minimum :p2, after p1, 6w
  Pilot term (Giyani)          :pilot, after p2, 10w
  section Expansion
  Phase 3 PASS                 :p3, after p2, 8w
  Phase 4 Learning Laboratory  :p4, after p3, 8w
  Phase 5 Rural-first infrastructure :p5, after pilot, 8w
  Phase 6 Academic pathways    :p6, after p5, 6w
  Phase 7 Institutional expansion :p7, after p6, 8w
```

### 30.2 Phase specifications

#### Phase 0: Audit and readiness

- **Objectives:** make the existing platform safe and real enough to put a learner on it.
- **Scope:**
  - configure the Cloudflare AI, LiveKit and PayFast sandbox secrets, then run real end-to-end tests
  - turn on leaked-password protection
  - finalise the consent versions (legal)
  - set up a release keystore and a signed AAB
  - staging isolation (D5)
  - make a hosting decision and deploy (D3)
  - fix the inert Teacher Intelligence button
- **Dependencies:** owner credentials and decisions D2, D3 and D5, plus legal text.
- **Database:** none.
- **Backend:** none. Rate limits already exist (S5, corrected).
- **Frontend:** the button fix, and consent screens wired to the final versions.
- **AI:** first real provider calls, plus an evaluation baseline (20–50 items per mode).
- **Infra:** static host, CI secrets, signing.
- **Cost:** provider plans only. Workers AI has a free daily allowance.
- **Risks:** credentials delayed; legal text delayed (this blocks the pilot).
- **Testing:**
  - real-provider smoke tests: an AI call, a LiveKit token and a join, a PayFast sandbox payment, and the notify webhook
  - the advisors are clean
- **Acceptance criteria:** AC-0 (§40).
- **Deployment:** web to the chosen host; signed APK to internal testers.

#### Phase 1: Intelligence foundation

- **Objectives:** a curriculum graph with real, licensed content; diagnostics; the profile; Foundation Recovery.
- **Scope:**
  - I-01 to I-06, P-01, AD-01 and F-12, with content for the one pilot subject band
  - competency import tooling (CSV → frameworks, competencies, prerequisites) with a reviewer workflow
  - pgvector plus hybrid retrieval
- **Dependencies:** **D1 content source** (BLOCKED), and subject reviewers.
- **Database:** `misconceptions`, `question_competencies`, `question_misconceptions`, `competency_equivalences`, `learner_misconceptions`; new columns on objectives, evidence, mastery and knowledge_*; the `vector` extension. All additive, each with a down-script.
- **Backend:**
  - evaluator v2 (versioned)
  - a diagnostic function (deterministic)
  - recovery-path generation
  - ingestion with embeddings
- **Frontend:** onboarding, the diagnostic flow, the profile with certainty labels, the recovery path view, and the admin content review queue.
- **AI:** only for embeddings and for phrasing feedback.
- **Infra:** the storage bucket for content media.
- **Cost:** mainly reviewer time. Embedding cost is one-off per chunk.
- **Risks:**
  - weak prerequisite mapping (mitigation: educator review, plus item statistics later)
  - content licence delays
- **Testing:**
  - behaviour tests 060 (graph and diagnostic) and 070 (evaluator v2)
  - RLS tests on the new tables
  - e2e for the diagnostic flow
  - curriculum correctness review sign-off
- **Acceptance criteria:** AC-1.
- **Deployment:** migrations applied after CI is green and the owner approves; feature hidden behind an unassigned `platform_features` flag until the pilot.

#### Phase 2: Adaptive learning plus the rural minimum

- **Objectives:** teach adaptively; work offline; support one home language in Beta.
- **Scope:**
  - A-01 to A-07, AG-01, AG-02 and L-16
  - L-05 Memory Forge, L-17, O-03
  - R-01 offline packs plus sync, R-04 data saver
  - the i18n layer with an English catalogue
  - the Xitsonga glossary and Beta explanations
  - G-01 Coach Card, E-01 insights
  - the shared component set
- **Dependencies:** Phase 1 content; native-speaker reviewers.
- **Database:** `teaching_interventions`, `offline_packs`, `device_sync_batches`, `glossary_terms`.
- **Backend:**
  - the orchestrator and routing in `learnora-ai`
  - a CAS validator (e.g. a server-side maths library in Deno, chosen after a spike)
  - the `sync_submit` and `pack-build` functions
- **Frontend:**
  - the signature controls
  - the IndexedDB data layer and pack manager
  - the data meter
  - the i18n layer
  - Capacitor Filesystem and Local Notifications
- **AI:** tier routing, an evaluation set per mode, and Xitsonga explanation evaluation by reviewers.
- **Infra:** a packs bucket and signed URLs.
- **Cost:** AI per the commercial model; reviewer time.
- **Risks:**
  - CAS coverage gaps (mitigation: withhold the answer rather than guess)
  - sync bugs (mitigation: event-sourced, idempotent design, plus heavy testing)
  - translation quality (mitigation: Beta label and review gate)
- **Testing:**
  - offline e2e: Playwright with the network off; Android emulator in airplane mode
  - sync conflict and duplicate tests
  - CAS unit tests
  - AI evaluation thresholds met
  - device test on at least one entry-level Android phone
- **Acceptance criteria:** AC-2.
- **Deployment:** to pilot users via a pilot plan or Access grants.

#### Phase 3: Learnora PASS

- **Objectives:** credible exam preparation without guarantees.
- **Scope:** P-02 (link-out and metadata unless permission is granted), P-03 original item bank, P-04 typed AI Examiner, P-06 simulator, P-07 readiness v1, L-18, L-26. P-05 (handwritten answers) only if the vision evaluation passes.
- **Dependencies:** item authors; rubric review; readiness components from Phases 1–2.
- **Database:** `exam_papers`, `exam_paper_items`; simulator mode on attempts.
- **Backend:** the examiner service, the readiness function, and server-side hint lockout.
- **Frontend:** the simulator UI, the readiness screen with explanations, and a dispute flow.
- **AI:** marking against rubrics; agreement study versus educators (target kappa set before launch).
- **Infra:** none new.
- **Cost:** per-attempt marking at about R0.02–0.06 per question (INFERRED; to measure).
- **Risks:** copyright (R3); over-trust in estimated marks (mitigation: labels, disputes).
- **Testing:** marking agreement study; timer and offline simulator tests; readiness explanation review.
- **Acceptance criteria:** AC-3.
- **Deployment:** behind entitlements (Plus and Pro).

#### Phase 4: Learning Laboratory

- **Objectives:** the highest-value lab tools.
- **Scope, in priority order:**
  1. L-06 Explain Back
  2. L-11 Maths Workspace
  3. L-04 Knowledge Mapper
  4. L-01 Scan & Understand
  5. L-25, L-27, L-28
  6. L-22 Misconception Radar
  7. L-15 Writing Studio
  8. L-02 Visualiser (first widget family)
  9. E-02, E-03, AD-03 notifications, AD-04 moderation
- **Dependencies:** Phase 2 orchestrator and CAS.
- **Database:** new evidence types only; `notification_preferences` (P).
- **Backend:** `scan` mode; `notify` function.
- **Frontend:** tool screens.
- **AI:** vision for Scan.
- **Infra:** email provider.
- **Cost:** scans are the main new cost.
- **Risks:** scope creep (mitigation: ship tools one at a time).
- **Testing:** per-tool e2e and accessibility.
- **Acceptance criteria:** AC-4.
- **Deployment:** tool by tool.

#### Phase 5: Rural-first infrastructure

- **Scope:**
  - R-02 hub sync box (1–2 sites), R-03 shared-device profiles, R-05 printables
  - L-19 audio lessons, L-23
  - full Xitsonga, then Sepedi, then isiZulu catalogues and glossaries
  - zero-rating outreach (BLOCKED)
- **Dependencies:** pilot learnings; partners; reviewers.
- **Database:** pool scoping for sponsors.
- **Backend:** batched hub upload.
- **Frontend:** profile switcher, PDF export.
- **Infra:** hub hardware.
- **Cost:** hardware and review.
- **Risks:** hub maintenance (mitigation: a simple static mirror plus a local champion).
- **Testing:** field tests at the hub.
- **Acceptance criteria:** AC-5.
- **Deployment:** staged by site.

#### Phase 6: Academic pathways

- **Scope:** B-01, O-01, O-02, the curation workflow, L-09, tertiary frameworks (institution-defined), and TVET companion L-29.
- **Database:** `opportunity_type` gains `programme`; a review-due job.
- **Risk:** stale information (mitigation: expiry hides records).
- **Acceptance criteria:** AC-6.

#### Phase 7: Institutional expansion

- **Scope:** N-01 and N-02; CSV roster, then OneRoster/LTI if partners need it; institution intervention planning; ledger and settlement go-live for academies (F-07); international frameworks (licence-gated).
- **Acceptance criteria:** AC-7.

## 31. QA strategy

| Layer | Tool | Exists? | Gate |
|---|---|---|---|
| Unit | Vitest for the TypeScript domain logic (CAS wrappers, scheduler, sync queue) | MISSING; add in Phase 2 | CI |
| Database and behaviour | SQL behaviour tests in a Postgres 17 replay (010–050) | VERIFIED | CI |
| RLS and security | `security_invariants.sql` plus per-table RLS tests | VERIFIED | CI |
| API and Edge Functions | Deno check, plus Deno tests per function with provider mocks | Partial (check only) | CI |
| Integration | Real local Postgres plus functions (TD9) | MISSING | CI (Phase 0/1) |
| End to end (web) | Playwright | VERIFIED (mocked Supabase) | CI |
| Offline and sync | Playwright `context.setOffline`, plus the Android emulator in airplane mode | MISSING | CI + manual |
| Android | assembleDebug in CI (VERIFIED); emulator smoke via Gradle connected tests; entry-level device matrix (manual) | Partial | Release checklist |
| Visual | Playwright screenshots at 320×568, 360×640, 412×915, 768×1024, 1440×900 | Partial (manual inspection done) | PR review |
| Accessibility | axe-core in Playwright; manual TalkBack and NVDA passes | MISSING automation | CI + release |
| AI accuracy | Evaluation set per subject, mode and language; examiner agreement | MISSING | Blocks release on regression |
| Curriculum and maths correctness | Reviewer sign-off per content release; CAS unit tests | MISSING | Content publish gate |
| Performance | Lighthouse (mobile, throttled 3G); bundle budget | MISSING | CI warning, then fail |
| Load | k6 against a branch database for sync and AI endpoints | MISSING | Before the pilot |
| Recovery | Restore drill from backup; migration down-scripts tested | MISSING | Quarterly |
| Regression | All of the above on every PR | VERIFIED pipeline | CI |

**Note on the directive:** it asks for "Expo testing workflows". Those don't apply here, because the app is Capacitor. The Android equivalents are listed above.

**No-fabrication policy:**
- Never seed fake learners, results, testimonials or partners in production.
- Demo data lives only in CI and preview, carries a `demo_` prefix, and is visibly labelled "Demo" in the UI.
- A feature is reported as VERIFIED only when a test or an inspection shows it working.

## 34. Risk register

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R1 | No licensed content, so AI features are empty | High | Critical | Decision D1 first; open licences; educator authoring | Owner |
| R2 | Child-safety or privacy incident | Medium | Critical | §26 controls, legal review before pilot, moderation | Owner + counsel |
| R3 | Copyright breach on past papers | Medium | High | Link-out plus original items until permission is granted | Owner |
| R4 | AI gives wrong maths or curriculum claims | Medium | High | CAS, approved sources, evaluation gates, "not sure" | Engineering |
| R5 | Provider credentials or costs delay launch | Medium | High | Phase 0; free tiers; budget alerts | Owner |
| R6 | Translation errors mislead learners | Medium | High | Review gate; Beta label; glossary | Content lead |
| R7 | Sync data loss | Low | High | Event-sourced, idempotent design; tests | Engineering |
| R8 | Pilot partner not secured | Medium | High | Approach several hub types; start with an educator-led group | Owner |
| R9 | Learners over-trust estimated marks or readiness | Medium | Medium | Labels, confidence, explanations, disputes | Product |
| R10 | Free tier costs exceed revenue | Low (capped at about R12.70 per learner per month) | Medium | Deterministic features; caps; sponsor pools | Owner |
| R11 | Shared production database is damaged by testing | Medium | High | D5 staging isolation | Engineering |
| R12 | Competition from free big-tech study modes | High | Medium | Differentiate on record, adults, offline, language (§5) | Product |
| R13 | Single-engineer bus factor | High | High | Docs, CI, runbooks (exist); small phases | Owner |
| R14 | Unhealthy comparison or anxiety from gamification | Low | Medium | No public leaderboards; no loss streaks | Product |

## 36. Product requirements document (SVR)

- **Problem.** Learners, especially rural learners, lack patient, curriculum-aware help that finds where their understanding breaks down, works offline and uses their language. Free tools answer questions, but don't remember the learner or involve the adults around them.
- **Users.** Grade 10–11 learners at the pilot sites (primary persona); their guardians; their educators; a Learnora admin and reviewer.
- **Goals.**
  - G1: locate and close prerequisite gaps.
  - G2: show honest, evidence-based progress.
  - G3: work offline on entry-level phones.
  - G4: involve guardians and educators safely.
- **Non-goals for the SVR:** past papers, handwriting marking, hubs, other grades, tertiary use, the opportunity network, institution dashboards.
- **Functional requirements:** FR-1 to FR-12 map to backlog items B-001 to B-030 (§37).
- **Non-functional requirements:**
  - Cold start under 4 seconds on the reference low-end device (to measure).
  - Offline loops work with no network.
  - WCAG 2.2 AA.
  - No personal identifiers are sent to the AI provider.
  - Every metered action goes through `consume_entitlement`.
  - Every new table has RLS.
- **Success metrics:** see §33. Primary: the share of diagnosed gaps that reach demonstrated within 4 weeks, plus a sync success rate of at least 95%.
- **Release criteria:** AC-0, AC-1 and AC-2 all pass; the owner signs off; a legal review has been done.

## 37. Backlog (SVR, ordered)

| ID | Item | Feature | Priority | Phase | Status |
|---|---|---|---|---|---|
| B-001 | Configure Cloudflare AI secrets; real tutor smoke test | F-11 | P0 | 0 | BLOCKED (credentials) |
| B-002 | Configure LiveKit secrets; join test with two devices | F-10 | P1 | 0 | BLOCKED |
| B-003 | PayFast sandbox payment, notify, entitlement test | F-06 | P0 | 0 | BLOCKED |
| B-004 | Enable leaked-password protection | S1 | P0 | 0 | Owner action |
| B-005 | Final consent versions wired | S2 | P0 | 0 | BLOCKED (legal) |
| B-006 | Release keystore and signed AAB in CI | F-14 | P0 | 0 | BLOCKED (keystore) |
| B-007 | Staging isolation (branch or CI database for all tests) | TD1 | P0 | 0 | PROPOSED |
| B-008 | Hosting deploy | D3 | P0 | 0 | BLOCKED |
| B-009 | Rate limits on `learnora-ai` and `family-identity` | S5 | P0 | 0 | VERIFIED (already present) |
| B-010 | Replace the inert Teacher Intelligence button with a label | §4.6 | P0 | 0 | VERIFIED (done 20 Dec) |
| B-011 | Competency import tool plus reviewer workflow | I-01 | P0 | 1 | VERIFIED (20 Dec: CI + production) |
| B-012 | Migration: graph extension tables and columns | I-01, I-04 | P0 | 1 | VERIFIED (20 Dec: applied to production) |
| B-013 | pgvector plus hybrid retrieval | F-12 | P0 | 1 | DEFERRED (needs Cloudflare AI credentials for embeddings) |
| B-014 | Diagnostic function plus UI | I-02 | P0 | 1 | PARTIAL (works in CI; no real questions in production yet) |
| B-015 | Mastery evaluator v2 with certainty labels | I-03, I-06 | P0 | 1 | VERIFIED (20 Dec) |
| B-016 | Foundation Recovery path | I-05 | P0 | 1 | PARTIAL (works in CI; needs curriculum content) |
| B-017 | Admin content review queue | AD-01 | P0 | 1 | VERIFIED (20 Dec: curriculum review panel) |
| B-018 | Pilot content load (one subject band) | — | P0 | 1 | BLOCKED (D1) |
| B-019 | Orchestrator routing plus minimal context builder | AG-01 | P1 | 2 | DEFERRED (needs Cloudflare AI credentials; explain-another-way sends only the question text) |
| B-020 | CAS validator spike and integration | AG-02 | P0 | 2 | PARTIAL (spike VERIFIED by 45 Deno tests; not yet wired into marking) |
| B-021 | Five signature controls | A-02 to A-06 | P0 | 2 | PARTIAL (four deterministic controls VERIFIED; explain-another-way needs AI credentials) |
| B-022 | Intervention log plus bandit | A-07 | P1 | 2 | VERIFIED (log and measured outcome; best-so-far rule, not a bandit yet) |
| B-023 | Prerequisite Detective | L-16 | P0 | 2 | VERIFIED (applied to prod) |
| B-024 | Memory Forge | L-05 | P1 | 2 | VERIFIED (applied to prod) |
| B-025 | IndexedDB layer, pack manager, `pack-build` | R-01 | P0 | 2 | PARTIAL (client packs and precache VERIFIED; no server `pack-build` or storage bucket) |
| B-026 | `sync_submit` plus offline e2e tests | R-01 | P0 | 2 | VERIFIED (applied to prod) |
| B-027 | Data saver and data meter | R-04 | P0 | 2 | VERIFIED |
| B-028 | i18n layer plus Xitsonga glossary (Beta) | M-01, M-02 | P1 | 2 | PARTIAL (layer and reviewed-glossary workflow done; Xitsonga BLOCKED on native-speaker reviewers) |
| B-029 | Parent Coach Card | G-01 | P1 | 2 | PARTIAL (DB VERIFIED; screen not covered by e2e) |
| B-030 | Educator class insights on mastery | E-01 | P1 | 2 | PARTIAL (DB VERIFIED; screen not covered by e2e) |
| B-031 | PASS: papers, item bank, simulator, readiness, disputes, sprint planner | P-03, P-06, P-07 | P0 | 3 | VERIFIED (20 Dec: applied to production; no reviewed items loaded) |
| B-032 | Examiner: deterministic marking of expression answers | P-04 | P1 | 3 | PARTIAL (deployed; AI rubric marking BLOCKED on credentials and an agreement study) |
| B-033 | Confidence Check and calibration | L-25 | P1 | 4 | VERIFIED (21 Dec: production) |
| B-034 | Knowledge map, learning rhythm (no streaks), daily question | L-04, L-27, L-28 | P1 | 4 | VERIFIED (21 Dec: production) |
| B-035 | Maths workspace: line-by-line checking on the device | L-11 | P1 | 4 | VERIFIED (unit and e2e tests) |
| B-036 | Intervention groups for educators | E-03 | P1 | 4 | VERIFIED (21 Dec: production) |
| B-037 | Notification preferences and in-app notices | AD-03 | P1 | 4 | PARTIAL (in-app VERIFIED; email and push BLOCKED on a provider) |
| B-038 | Report button, auto-hide, moderation queue | AD-04 | P0 | 4 | VERIFIED (21 Dec: production; also fixed the community policy recursion) |
| B-039 | Shared-device profiles | R-03 | P1 | 5 | VERIFIED (e2e; no tokens or passwords stored) |
| B-040 | Printable revision sheet | R-05 | P1 | 5 | PARTIAL (browsers VERIFIED; Android app has no print screen yet) |
| B-041 | Hub sync box, audio lessons, home-language catalogues, zero-rating | R-02, L-19, M-01, M-02 | P2 | 5 | BLOCKED (hardware, reviewed recordings, native-speaker reviewers, network partners) |
| B-042 | Opportunity curation with two-person check and expiry | O-01 | P2 | 6 | VERIFIED (21 Dec: production; no records loaded) |
| B-043 | My Future Self | O-02 | P2 | 6 | VERIFIED (21 Dec: production) |
| B-044 | Roster CSV import and export | N-02 | P2 | 7 | VERIFIED (21 Dec: production); OneRoster/LTI BLOCKED on a partner |
| B-045 | Institution coverage with small-cell suppression | N-01 | P2 | 7 | PARTIAL (coverage VERIFIED; risk dashboard not built) |
| B-046 | Academy ledger and settlement go-live | F-07 | P1 | 7 | BLOCKED (PayFast credentials and owner decision) |

## 40. Acceptance criteria

These are written so that a test, or a named reviewer, can decide pass or fail.

**AC-0: Readiness**
1. A real Workers AI tutor call succeeds from the deployed app. It is logged in `ai_activity` with cost, and the entitlement is consumed (or released on failure).
2. Two devices join one LiveKit class, and attendance rows appear through the webhook.
3. A PayFast sandbox payment activates a subscription *only* after the server notify call, never from the client return URL.
4. Leaked-password protection is on, and the advisors show no new warnings.
5. Consent versions are stored and accepted at sign-up; a guardian consent record exists for a minor.
6. A signed release build installs on a physical entry-level Android device and passes a smoke checklist.
7. No CI test touches the production database.

**AC-1: Intelligence foundation**
1. A reviewer-approved framework for the pilot subject band exists. Every competency cites its source document.
2. The diagnostic finishes in 12 items or fewer and returns at least one identified break point, or "no gaps found", with a stated reason.
3. Every profile item shows one of: Demonstrated, Provisional or Not enough evidence, plus a rationale.
4. RLS tests prove that a learner cannot read another learner's misconceptions, evidence or interventions, and that guardians and educators see only what the policy allows.
5. Hybrid retrieval returns approved sources only. A test inserts an unpublished source and confirms it is never retrieved.

**AC-2: Adaptive learning plus rural minimum**
1. "What if I don't understand?" never returns the same mode twice in a row for the same concept. Tested.
2. "Why am I wrong?" identifies the first wrong step on a CAS-checkable item set with at least the agreed accuracy (threshold set before testing).
3. A learner can download a pack, complete practice in airplane mode, and sync later. Evidence appears once (no duplicates), server re-marking wins, and corrections are shown.
4. Data saver blocks downloads above the cap and shows sizes before download.
5. Xitsonga content is labelled Beta until reviewers approve the evaluation set. Key terms match the glossary.
6. No AI request payload contains a name, email or user ID. Verified by a logging test.
7. Axe shows no critical issues on the SVR screens; TalkBack completes the diagnostic.

**AC-3: PASS**
1. Every examiner result shows "Estimated by Learnora. Not an official mark."
2. Items without a verified rubric cannot be auto-marked.
3. Simulator no-hint mode is enforced server-side: AI calls are rejected during the attempt.
4. Readiness shows "Not enough evidence yet" below the coverage threshold, and always shows its components and confidence.
5. No past paper content is hosted unless `rights_status` is `licensed`.

**AC-4 to AC-7.** Each Laboratory tool, rural infrastructure item, pathway and institutional feature needs:
- its own end-to-end test;
- an accessibility pass;
- an RLS test for every new table;
- no unsourced requirement, deadline or eligibility rule (pathways);
- small-cell suppression (institution aggregates hide groups smaller than 5);
- a verified hub sync of at least 95% in a field test (Phase 5).

**Applies to every phase:**
- Every button does what its label says.
- Loading, empty, error, offline, success and recovery states exist for every new screen.
- CI is green on all jobs.
- The verification report lists each item as VERIFIED, PARTIAL, BLOCKED or BROKEN, with evidence.
