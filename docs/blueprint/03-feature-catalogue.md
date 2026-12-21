# Features, PASS, Learning Laboratory and Opportunity Network

This file covers sections 6, 11, 12 and 20.

Every feature has a priority (P0 to P3) and a status (VERIFIED, PARTIAL, INFERRED, PROPOSED or BLOCKED). The full legend is in [README.md](README.md#status-and-priority-legend). The "Phase" column refers to the roadmap in [§30](09-delivery.md#30-roadmap).

## 6. Feature catalogue

### 6.1 Foundations (existing features that must stay working)

| ID | Feature | Priority | Status | Phase |
|---|---|---|---|---|
| F-01 | One identity: Supabase Auth with profiles and multiple roles | P0 | VERIFIED | — |
| F-02 | Learner usernames and guardian-managed accounts for minors | P0 | VERIFIED (code); device testing not done | 0 |
| F-03 | Guardian links, consent events and parent 360 view | P0 | VERIFIED | — |
| F-04 | Row-level security on every table, plus CI security invariants | P0 | VERIFIED | — |
| F-05 | Entitlement engine, credit bank, community pool and Learnora Access grants | P0 | VERIFIED | — |
| F-06 | Subscriptions and PayFast checkout, confirmed only by webhook | P0 | PARTIAL: no merchant credentials | 0 |
| F-07 | Double-entry ledger, settlements, payouts and refunds | P1 | VERIFIED schema; never exercised | 7 |
| F-08 | Courses, lessons, enrolments, progress and the learning player | P0 | VERIFIED code; no content | 1 |
| F-09 | Assessment builder, private answer keys and attempts | P0 | VERIFIED code; no content | 1 |
| F-10 | Live classes on LiveKit with webhook attendance | P1 | PARTIAL: no LiveKit credentials | 0 |
| F-11 | AI tutor, practice, study-plan and teacher modes on Workers AI | P0 | PARTIAL: no Cloudflare credentials, retrieval corpus empty | 0 |
| F-12 | Knowledge ingestion into `knowledge_chunks` | P0 | PARTIAL | 1 |
| F-13 | Safeguarding cases, audit events and publication review | P0 | VERIFIED | — |
| F-14 | Android app (Capacitor) and PWA shell | P0 | VERIFIED debug build; release signing missing | 0 |
| F-15 | Page-to-page URL routing | P0 | VERIFIED | — |

### 6.2 Learning intelligence and adaptive teaching

| ID | Feature | Priority | Status | Phase |
|---|---|---|---|---|
| I-01 | Curriculum graph: subjects → topics → concepts → competencies, with prerequisites. Extends `competencies` and `competency_prerequisites` | P0 | PARTIAL: schema exists, no data | 1 |
| I-02 | Diagnostic placement: an adaptive probe that walks prerequisites backwards (see §8.4) | P0 | PROPOSED | 1 |
| I-03 | Learning Intelligence Profile: mastery, gaps, misconceptions, retention, interventions tried, evidence | P0 | PARTIAL: mastery and risk exist | 1 |
| I-04 | Misconception catalogue, linked to questions and distractors | P1 | PROPOSED | 1 |
| I-05 | Foundation Recovery pathway: missing prerequisite → short recovery sequence → re-test | P0 | PROPOSED | 1 |
| I-06 | Confidence and evidence-sufficiency display ("demonstrated", "provisional", "not enough evidence") | P0 | PARTIAL: `confidence` column exists | 1 |
| A-01 | Adaptive Teaching Engine with 12 teaching modes | P1 | PROPOSED | 2 |
| A-02 | "What if I don't understand?" control | P0 | PROPOSED | 2 |
| A-03 | "Why am I wrong?" misconception diagnosis | P1 | PROPOSED | 2 |
| A-04 | "Teach me from zero" prerequisite rebuild | P1 | PROPOSED | 2 |
| A-05 | "Explain it another way" | P0 | PROPOSED | 2 |
| A-06 | "Test whether I really understand": a fresh transfer problem | P0 | PROPOSED | 2 |
| A-07 | Intervention-effectiveness log, tracking which approaches worked for this learner on this concept | P1 | PROPOSED | 2 |
| AG-01 | Agent orchestrator with specialist agents (§10) | P1 | PROPOSED | 2 |
| AG-02 | Deterministic maths checker using a CAS (computer algebra system) | P0 | PROPOSED | 2 |

### 6.3 PASS, Laboratory, reach and pathways

These features are specified in detail below and in [05-frameworks-and-reach.md](05-frameworks-and-reach.md).

| ID | Feature | Priority | Status | Phase |
|---|---|---|---|---|
| P-01 | Curriculum Intelligence: mapping, versioning, coverage | P0 | PROPOSED, on top of existing tables | 1 |
| P-02 | Past Paper Library, rights-cleared | P1 | BLOCKED: licensing decision (D1) | 3 |
| P-03 | Original exam-style item bank, educator-authored and reviewed | P0 | PARTIAL: authoring, review and item bank VERIFIED (20 Dec, production); no reviewed items loaded yet | 3 |
| P-04 | AI Examiner for typed answers | P1 | PARTIAL: expression answers marked by the deterministic checker (deployed); AI rubric marking BLOCKED on AI credentials and an agreement study | 3 |
| P-05 | AI Examiner for photographed and handwritten answers | P2 | PROPOSED: needs a vision-model evaluation first | 3 |
| P-06 | Examination Simulator: timed, no hints | P1 | VERIFIED (20 Dec, production): timed, no hints, AI lockout during attempts | 3 |
| P-07 | Examination Readiness Engine, transparent and with confidence levels | P1 | VERIFIED (20 Dec, production): readiness with confidence levels; no grade predictions | 3 |
| L-01 to L-30 | Learning Laboratory (§12) | P1–P3 | PROPOSED | 4 and later |
| R-01 | Offline lesson and practice packs, with sync | P0 for the pilot | PROPOSED | 2 (pulled forward; see §30) |
| R-02 | Community Wi-Fi hub content cache | P2 | PROPOSED | 5 |
| R-03 | Shared-device profiles with a quick switch | P1 | VERIFIED (21 Dec): names only on the device; switching signs out | 5 |
| R-04 | Data-saver controls and a data meter | P0 | PROPOSED | 2 |
| R-05 | Printable revision sheets | P1 | PARTIAL (21 Dec): print and save-as-PDF in browsers VERIFIED; not available inside the Android app yet | 5 |
| M-01 | Interface in English, Sepedi, Xitsonga and isiZulu | P1 | PROPOSED | 3 to 5 |
| M-02 | Bilingual explanations plus a reviewed terminology glossary | P1 | PROPOSED | 5 |
| B-01 | Academic Bridge: aspiration → subjects → gaps → verified pathways | P2 | PROPOSED | 6 |
| O-01 | Opportunity Network, curated and source-verified | P2 | VERIFIED workflow (21 Dec, production): two-person check, expiry hides records; no records loaded | 6 |
| O-02 | My Future Self milestones | P2 | VERIFIED (21 Dec, production) | 6 |
| O-03 | Growth Intelligence: personal bests, consistency; no leaderboards of humiliation | P1 | PROPOSED | 2 |

### 6.4 Adults, institutions and governance

| ID | Feature | Priority | Status | Phase |
|---|---|---|---|---|
| E-01 | Educator class insights based on mastery evidence | P1 | PARTIAL: `learner_risk_overview` | 4 |
| E-02 | Educator curriculum mapping and lesson planning with AI drafts | P1 | PARTIAL: teacher AI mode | 4 |
| E-03 | Intervention planner: group learners by missing prerequisite | P1 | VERIFIED (21 Dec, production) | 4 |
| G-01 | Parent guidance: "how to help this week", age-appropriate privacy | P1 | PROPOSED | 4 |
| N-01 | Institution curriculum coverage and risk dashboards | P2 | PARTIAL (21 Dec, production): topic coverage with suppression of groups under 5; risk dashboard not built | 7 |
| N-02 | Roster import and export (CSV first; OneRoster and LTI later) | P2 | PARTIAL (21 Dec, production): CSV import/export VERIFIED; OneRoster and LTI BLOCKED on a partner | 7 |
| AD-01 | Admin content verification queue, extending `publication_reviews` | P0 | PARTIAL | 1 |
| AD-02 | AI monitoring: usage (exists), flagged outputs, evaluation results | P0 | PARTIAL | 0–2 |
| AD-03 | Notification delivery: push, email, offline reminders | P1 | PARTIAL (21 Dec, production): preferences and in-app notices VERIFIED; email and push BLOCKED on a provider | 4 |
| AD-04 | Community moderation queue and report button | P0 before communities are opened to minors | VERIFIED (21 Dec, production): report button, auto-hide after 3 reports, queue, audit | 4 |

## 11. Learnora PASS (Personalised Academic Success System)

PASS is the main product pillar for exam candidates. It is **not** a past-paper dump. It turns curriculum structure and evidence of mastery into preparation the learner can see. **Learnora will never promise or imply a guaranteed pass.**

### 11.1 Curriculum Intelligence (P0, PROPOSED, built on existing tables)

- **Structure.** Each curriculum is stored as follows:
  - Each curriculum is one row in `competency_frameworks`, with a code, a country and a version. One row per curriculum *version*, for example "CAPS FET Mathematics, a named version".
  - Topics and subtopics are `competencies` rows, using `parent_competency_id` and `level`.
  - Prerequisites go in `competency_prerequisites`.
  - Objectives go in `learning_objectives`, which gains a `competency_id` foreign key (TD3).
- **Versioning.** A new curriculum version creates a new framework row. A proposed `competency_equivalences` table maps old competencies to new ones, so a learner's evidence carries over.
- **Alignment.** Each `assessment_questions` row gains links to competencies (a proposed `question_competencies` join table) and a cognitive-level tag.
- **Source rule.** Only curriculum statements taken from an official, cited document enter the graph. Each framework row records its source document and the date it was retrieved. **I have not loaded or summarised CAPS content, and the blueprint invents none.**

### 11.2 Past Paper Intelligence (P1, BLOCKED on D1)

- **Copyright.** The DBE site marks its past-paper pages "Copyright: Department of Basic Education" and links to its Terms of Use ([DBE NSC past papers](https://www.education.gov.za/Curriculum/NationalSeniorCertificate(NSC)Examinations/NSCPastExaminationpapers.aspx)). I could not read the terms themselves. Until the DBE grants written permission or the terms are confirmed to allow it, Learnora should do one of two things:
  - **(a) Link out.** Provide links to official papers, plus Learnora's own metadata: year, paper, topic tags and mark allocation, typed in by reviewers.
  - **(b) Write original items.** Have educators write original, exam-*style* items under Learnora's own copyright.
- **Recommendation:** do (a) and (b) now, and request permission from the DBE for (c) hosting papers and memoranda.
- **Data model (PROPOSED).** Two new tables:
  - `exam_papers`: authority, qualification, subject, year, session, paper number, source URL, rights status, verification fields.
  - `exam_paper_items`: question number, marks, competency links, difficulty, and the memo reference where rights allow.
- **Similar-question generation.** AI drafts variants of an item's *structure*. A reviewer approves each variant before it reaches learners (`publication_reviews`). Generated items are labelled "Learnora practice item", never "past paper".
- **Historical analysis.** Shows which topics carry the most marks over the years, computed from the reviewers' metadata. This is a deterministic count, not AI.

### 11.3 AI Examiner (P1 for typed answers, P2 for handwritten)

**Flow:**
1. The learner submits a typed answer, or a photo or PDF of handwritten work.
2. A vision step converts the image to text. It is **tested against a labelled set before use**, because handwriting OCR quality on Workers AI vision models is unverified (INFERRED risk).
3. The learner sees the transcription and can correct it.
4. The examiner compares the answer with the item's *verified rubric* (`assessment_questions.rubric` plus `assessment_question_keys`).
5. Numeric and algebraic steps are checked with the deterministic CAS (AG-02).
6. Output:
   - marks awarded per rubric line, with reasons;
   - the misconception detected (I-04);
   - the next practice to do.
7. A permanent label reads: **"Estimated by Learnora. Not an official mark."**
8. A disagreement button sends the case to educator review.

**Guardrails:**
- The examiner never marks items that have no verified rubric.
- Its confidence comes from rubric match and CAS agreement. Below a threshold, it says it is unsure and gives no mark.

### 11.4 Examination Simulator (P1)

- Timed sessions follow the paper's structure. Navigation shows answered, flagged and unanswered questions.
- No-hint mode: tutor and AI controls are disabled server-side for the attempt. The `assessment_attempts` row records the mode.
- The simulator works offline from a downloaded pack. The attempt syncs later and is re-marked on the server (§27).
- Analytics: time per mark, questions skipped, accuracy by topic, and what was left unanswered when time ran out.

### 11.5 Examination Readiness Engine (P1)

**Model.** A transparent, documented score per subject, computed on the server as `readiness_v1`. It is never a completion percentage.

| Component | Evidence used | Weight (v1 hypothesis, to calibrate in the pilot) |
|---|---|---|
| Independent mastery | Share of the subject's mark-weighted competencies in `demonstrated` or `mastered` state from unaided attempts | 30% |
| Retention | Correct on delayed re-checks, 7 days or more after first mastery | 20% |
| Application and variety | Correct on unfamiliar and transfer items across question types | 15% |
| Timed performance | Simulator accuracy within time | 15% |
| Consistency | Variance across recent attempts | 10% |
| Coverage | Mark-weighted share of the curriculum with *any* evidence | 10% |

**Output** has four parts:
- a band ("Building", "Developing", "Approaching readiness", "Ready on current evidence");
- a **confidence level** based on the amount and recency of evidence;
- the three actions that would raise readiness most;
- plain text explaining exactly how the band was reached.

When coverage is below a threshold, the output says **"Not enough evidence yet"** instead of a band. These weights are hypotheses. They must be calibrated against real outcomes, with consent, before anyone calls them predictive (§33).

## 12. Learning Laboratory

The Laboratory holds **tools**, not separate apps. Each tool writes evidence into the same learner profile and draws on the same curriculum graph.

**Complexity:** S = under 2 weeks, M = 2 to 6 weeks, L = more than 6 weeks, each for one engineer. **Cost per use** is based on the Workers AI unit costs in [commercial-model.md](../strategy/commercial-model.md): about R0.023 per tutor exchange and about R0.063 per generated practice set. Every tool uses the shared accessibility baseline:
- WCAG 2.2 AA;
- works with a screen reader;
- 44 px touch targets;
- captions and transcripts for any audio;
- no information conveyed by colour alone.

Extra accessibility needs are listed per tool.

### 12.1 The 15 directed capabilities

**L-01 Scan & Understand** (P1)
- **Problem:** learners are stuck on a textbook page or worksheet with no one to ask.
- **Target:** Grades 4–12.
- **Value:** contextual explanation linked to the curriculum.
- **How it works:**
  - Photo, then OCR or vision, then curriculum concept match (retrieval), then a guided explanation.
  - For graded homework, it never returns final answers. It switches to hint mode.
- **Journey:** camera → crop → "What do you want help with?" → steps.
- **AI:** a vision model plus the tutor model.
- **Architecture:** the image is uploaded to a private bucket and deleted after processing. Edge Function `learnora-ai` gains a `scan` mode.
- **Accessibility:** voice input; the extracted text is read aloud.
- **Complexity:** M. **Cost:** about R0.05 to R0.10 per scan (vision tokens; INFERRED, to measure).
- **Differentiation:** Photomath solves the problem. Learnora teaches it, against CAPS concepts.

**L-02 Concept Visualiser** (P2)
- **Problem:** abstract ideas such as functions, vectors and cells are hard to picture.
- **Value:** you can manipulate the idea yourself.
- **How it works:** a library of parameterised visual widgets (SVG or Canvas), each tied to competencies. The AI picks a widget and its parameters but **does not generate code at runtime**.
- **Journey:** "Show me" → interactive view → prediction question.
- **Accessibility:** a text description of every state, and keyboard sliders.
- **Complexity:** M per widget family. **Cost:** almost nothing (no AI at render).
- **Differentiation:** Brilliant-style interaction mapped to the SA curriculum.

**L-03 Virtual Experiment Studio** (P2)
- **Problem:** many schools lack laboratories.
- **Value:** practise the investigation method and see variables at work.
- **How it works:** deterministic simulations (titration, circuits, pendulum, projectile) with guided worksheets: hypothesis → variables → results table → conclusion. The AI only gives feedback on the write-up.
- **Accessibility:** a data-table mode alongside the visuals.
- **Complexity:** L. **Cost:** low.
- **Differentiation:** offline-capable and linked to practical-assessment competencies. Make no claim that it replaces required practicals.

**L-04 Knowledge Mapper** (P1)
- **Problem:** learners see topics as islands.
- **How it works:** renders the learner's own slice of the graph, coloured by mastery state with text labels, and shows the "why" chain for weak nodes.
- **Accessibility:** a list or tree view as an alternative to the graph.
- **Complexity:** M. **Cost:** none.
- **Differentiation:** shows the learner's actual graph, not a generic mind map.

**L-05 Memory Forge** (P1)
- **Problem:** forgetting between learning and the exam.
- **How it works:** spaced retrieval scheduling per competency, using an open algorithm (FSRS or SM-2 family), with items from the item bank. It works offline and syncs later.
- **Accessibility:** audio mode.
- **Complexity:** M. **Cost:** none (deterministic).
- **Differentiation:** feeds retention evidence into readiness (§11.5). Quizlet's scheduling is not linked to a curriculum graph.

**L-06 Explain Back** (P1)
- **Problem:** "I think I understand" is unreliable.
- **How it works:**
  - The learner explains the concept by text or voice.
  - An evaluator compares the explanation with a concept checklist and flags missing or wrong ideas.
  - It writes `learner_competency_evidence` of type `explanation`, a new evidence type.
- **Accessibility:** voice input with transcript editing.
- **Complexity:** M. **Cost:** about R0.03 per check.
- **Differentiation:** builds evidence of understanding, not only answers.

**L-07 Project Studio** (P2)
- **Problem:** knowledge isn't applied.
- **How it works:** templated, offline-friendly projects with milestones, rubric self-assessment and educator review. The output becomes a portfolio item (existing evidence type `portfolio`).
- **Complexity:** M. **Cost:** low.

**L-08 Knowledge Arena** (P3)
- **Problem:** motivation.
- **How it works:** a cooperative or opt-in adaptive quiz where each learner plays at their own level. Learners are matched by level, there is no public ranking of low scores, and classroom teams are possible.
- **Complexity:** M. **Cost:** low.
- **Risk:** unhealthy comparison. Leaderboards stay off by default.

**L-09 Research Companion** (P2, tertiary)
- **How it works:**
  - Finds sources only from connected open indexes (to be chosen; INFERRED feasibility).
  - Every citation shown must resolve to a real record.
  - Coaches citation formatting.
  - **Never fabricates references.** An unresolved citation is shown as unverified.
- **Complexity:** L. **Cost:** medium.

**L-10 Language Bridge** (P1)
- Explains a concept in the home language alongside the English academic term.
- Builds a personal bilingual glossary.
- Uses only reviewed glossary entries for key terms (§14).
- **Complexity:** L (mostly review effort). **Cost:** low.

**L-11 Mathematical Workspace** (P1)
- Step-by-step input with notation (MathLive or similar). Each step is checked by the CAS, with immediate feedback on the *first* wrong step.
- **Accessibility:** MathML output and speech rendering of maths.
- **Complexity:** L. **Cost:** none.
- **Differentiation:** step-level diagnosis feeds misconception detection.

**L-12 Coding Laboratory** (P2)
- An in-browser sandbox (Pyodide for Python, a JS runner) with test cases and hints. It runs locally, so it works offline after download.
- **Complexity:** M. **Cost:** none for running code; AI only for hints.

**L-13 Engineering Simulator** (P3, tertiary)
- Deterministic statics, circuits and signals simulations with parameter sweeps.
- **Complexity:** L.

**L-14 Reading Intelligence** (P1, primary)
- Levelled passages, comprehension questions, and optional read-aloud fluency practice: on-device speech recognition where available, otherwise educator review.
- **Privacy:** voice recordings of children are not stored by default.
- **Complexity:** L. **Cost:** low to medium.

**L-15 Writing Studio** (P1)
- Gives feedback on structure, argument and language against a rubric.
- **Does not write the essay.** An "AI assistance log" can be shared with the educator (§25).
- **Complexity:** M. **Cost:** about R0.05 per draft review.

### 12.2 Fifteen additional capabilities (invented for Learnora)

| ID | Capability | Problem it solves, and how it works | Target | Priority | Complexity |
|---|---|---|---|---|---|
| L-16 | **Prerequisite Detective** | A wrong answer triggers 2 or 3 micro-questions on the item's prerequisites, which locate the break point. It is the engine behind "Why am I wrong?" and uses the graph plus the item bank. No AI needed. | Grades 4–12 | P0 | M |
| L-17 | **Worked-Example Fader** | Moves from a full worked example to a partly completed one to independent solving. The steps fade as accuracy rises (a well-documented instructional technique). | All | P1 | S |
| L-18 | **Exam Sprint Planner** | Turns the exam date, readiness gaps and available hours into a daily plan that adjusts after each session. Extends the existing study_plan mode with deterministic scheduling. | Grades 10–12, tertiary | P1 | S |
| L-19 | **Offline Voice Lessons** | Short audio explanations (3–5 min) in English and the home language, downloadable at low bitrate (Opus, about 16–24 kbps). Recorded by reviewed educators, not synthetic for core content. | Rural, low literacy | P1 | M |
| L-20 | **Study Buddy Pairing** | Opt-in pairing of learners at a similar level in the same school or hub, with guided peer-explanation tasks. No direct private messaging for minors; they work in a moderated space. | Grades 7–12 | P3 | M |
| L-21 | **Parent Coach Cards** | One weekly card per child in the parent's language: "This week ___ is practising ___. Ask them to explain ___." No marks are shown to parents unless the learner's age and consent settings allow it. | Parents | P1 | S |
| L-22 | **Teacher Misconception Radar** | Shows the educator the top misconceptions across the class, from L-16 and I-04 data, with ready-made reteach activities. | Educators | P1 | M |
| L-23 | **Hub Sync Box** | A low-cost local server (e.g. a single-board computer) at a school or library that mirrors approved packs over Wi-Fi and syncs evidence later (§13). | Rural hubs | P2 | L |
| L-24 | **Formula & Fact Sheets Builder** | Builds a personal summary sheet from mastered and weak concepts, ready to print or keep offline. | Grades 8–12 | P2 | S |
| L-25 | **Confidence Check** | Before answering, the learner rates their confidence. Calibration over time teaches self-assessment. The confidence-versus-accuracy gap becomes a signal. | All | P1 | S |
| L-26 | **Question Decoder** | Breaks exam command words ("explain", "justify", "calculate") and mark allocations into what the examiner expects, using reviewed guidance only. | Grades 10–12 | P1 | S |
| L-27 | **Recovery Streak (no shame)** | Celebrates returning after a break and personal improvement. There is no loss-based streak penalty, which avoids anxiety mechanics. | All | P1 | S |
| L-28 | **Data-Free Daily Question** | A daily retrieval question delivered via the cached pack and a local notification, needing no network. | Rural | P1 | S |
| L-29 | **TVET Practical Companion** | Checklists, safety steps and theory recaps for workshop practicals, available offline. | TVET | P2 | M |
| L-30 | **Learning Journal & Reflection** | A 30-second end-of-session reflection ("What clicked? What's still fuzzy?"). This feeds what the tutor does next and is private to the learner by default. | All | P2 | S |

The common fields for each of L-16 to L-30 are:
- **AI:** none, or the tutor model only, except L-19 (human-recorded).
- **Architecture:** a client module plus existing tables, with new evidence types where noted.
- **Accessibility:** the baseline above.
- **Cost:** negligible, except L-23 (hardware, about one device per hub; price to be confirmed with suppliers).
- **Differentiation:** each tool writes evidence into the same profile, which standalone tools cannot do.

**Removed after review:** an "AI avatar teacher" with synthetic video. It is costly in data and compute, of low proven value, and a deepfake risk with minors.

## 20. Future and Opportunity Network

- **My Future Self (O-02, P2).**
  - The learner states an aspiration in their own words. The system shows age-appropriate milestones: subjects to keep, skills to build, things to explore.
  - Requirements appear only from verified opportunity records. Otherwise it says *"Check the institution's current requirements"* and links to the official page.
  - It never infers an aspiration from performance, and never steers a learner away from one.
- **Growth Intelligence (O-03, P1).**
  - Shows personal improvement, consistency, personal bests and demonstrated capabilities.
  - Comparisons are with the learner's own past only.
  - No public ranking. Badges are tied to evidence, not to screen time.
- **Opportunity Network (O-01, P2).**
  - Built on the existing `learning_opportunities` table (source URL, verification source, verified_at, deadline, eligibility).
  - **Curation workflow:**
    1. A curator adds a record with its official URL.
    2. A second person verifies it.
    3. It is published.
    4. An automated check flags the record when it is 90 days past its verification date or within 14 days of its deadline.
    5. If the source link fails, the record is hidden.
  - **Matching:** uses only the eligibility fields and the learner's grade, province and stated interests.
  - **Discoverability for learners without networks:** offline digest packs, Parent Coach Cards (L-21) and hub notice boards.
  - **Never invent** deadlines, amounts or eligibility rules. No record is published without a source.
