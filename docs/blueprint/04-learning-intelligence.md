# Learning Intelligence, knowledge graph, adaptive teaching, agents and AI governance

This file covers sections 7, 8, 9, 10 and 25.

## 7. Learning Intelligence architecture

### 7.1 What exists (VERIFIED)

- **Evidence.** `learner_competency_evidence` holds evidence with a type of `assessment`, `project`, `practical`, `educator_observation` or `portfolio`. Each row has a score and scale, plus a verification status.
- **Mastery.** `learner_competency_mastery` holds one mastery record per competency. The state is `introduced`, `developing`, `demonstrated` or `mastered`. Each record also stores `evidence_count`, a `confidence` from 0 to 1, a `rationale` and an `evaluator_version`.
- **Evaluation.** `private.evaluate_competency_mastery` is the rules-based evaluator. `compute_learner_risk_signals` and `learner_risk_overview` produce risk signals, and `my_study_focus` (`rules-v1`) produces study focus.
- **Tests.** Behaviour test 040 covers all of the above.

**Conclusion.** The engine's skeleton is already right. It is evidence-based, explainable and versioned. 2.0 extends it. It does not replace it.

### 7.2 Target design

```mermaid
flowchart TB
  subgraph Inputs["Evidence sources"]
    D[Diagnostic probes]
    P[Practice and quiz attempts]
    X[Exam simulator attempts]
    E[Explain Back evaluations]
    R[Memory Forge retrieval checks]
    O[Educator observations]
    J[Projects and portfolio]
  end
  Inputs --> EV[(learner_competency_evidence<br/>+ new types and item and misconception links)]
  EV --> ME["Mastery evaluator v2<br/>deterministic, versioned"]
  ME --> MA[(learner_competency_mastery<br/>+ retention and independence fields)]
  MA --> PR["Learning Intelligence Profile view"]
  MA --> RD["Readiness engine (PASS)"]
  MA --> NX["Next-activity recommender"]
  EV --> MC["Misconception detector"]
  MC --> PR
  NX --> TE["Adaptive Teaching Engine"]
  TE -- outcome of intervention --> IL[(intervention log)]
  IL --> NX
```

### 7.3 What each dimension is measured from

None of these dimensions is ever inferred from a single test.

| Dimension | Evidence used | Representation |
|---|---|---|
| Subject and foundational knowledge | Item responses mapped to competencies. Foundations are the low-`level` competencies that appear in prerequisite chains. | Mastery state and confidence per competency |
| Conceptual understanding | Explain Back, transfer items, "why" questions | An evidence type of `explanation` or `transfer` |
| Reading comprehension | Levelled passages with literal, inferential and evaluative items | Competencies inside the language frameworks |
| Numerical reasoning and maths fluency | Accuracy and time on fluency items, plus CAS step checks | Accuracy and a median-time band. Speed is never used alone. |
| Logic, critical thinking, problem solving | Multi-step items tagged with those skills, and project rubrics | Cross-cutting competencies, a proposed framework that must be cited or educator-defined |
| Application | Unfamiliar-context items | A transfer flag on the evidence |
| Retention | Delayed re-checks (Memory Forge) | `retention_strength` and `last_retrieved_at` on mastery |
| Independent learning | Share of attempts made without hints or AI help | `independence_ratio` |
| Progression | Mastery transitions over time | A history view taken from the evidence table |
| Exam readiness | See §11.5 | A band plus confidence |

### 7.4 How certainty is shown

Every profile item carries one of three labels:

- **Demonstrated:** enough recent, independent, verified evidence.
- **Provisional estimate:** some evidence, but too little, too old or assisted.
- **Not enough evidence:** nothing usable yet.

`confidence` is computed from three things: the number of evidence items, how recent they are, how independent they are (hints or AI used), and the reliability of the source. Reliability is weighted educator-verified > simulator > practice > self-report. The rationale text always states what evidence drove the label. Item reliability is tracked per question with classical statistics (facility and discrimination) once enough attempts exist.

### 7.5 The twelve elements of the Learning Intelligence Profile

1. Mastery: mastery table.
2. Foundational gaps: prerequisites below `demonstrated` under a goal topic.
3. Misconceptions: proposed `learner_misconceptions`.
4. Strengths: competencies above the learner's own median.
5. Areas needing intervention: risk signals.
6. Progression: history.
7. Retention: retention fields.
8. Assessment history: `assessment_attempts`.
9. Interventions attempted: proposed `teaching_interventions`.
10. Interventions that worked: intervention outcomes.
11. Goals: `learner_learning_goals`.
12. Next activities: the recommender.

Wording rules apply throughout. The profile never uses a fixed-ability word, and never says a learner "is" a type of learner.

## 8. Learner knowledge graph

### 8.1 Recommendation: extend the existing Postgres graph (options compared)

| Option | Pros | Cons | Verdict |
|---|---|---|---|
| **A. Extend `competencies` and `competency_prerequisites` in Postgres** | Already exists and is tested. One RLS model and one backup. Recursive CTEs are enough at curriculum scale. | Complex graph analytics would need care | **Recommended** |
| B. Separate graph database (e.g. Neo4j) | Native graph queries | A second datastore, duplicated auth and RLS, extra cost, sync complexity | Rejected. It is the kind of duplication the directive forbids. |
| C. Graph held only inside AI prompts | No schema work | Not inspectable, not explainable, not testable | Rejected |

### 8.2 Node and edge types

Existing objects are marked **E**; proposed ones are marked **P**.

- **Nodes:**
  - **E** `competency_frameworks`: subject plus curriculum version.
  - **E** `competencies`: topics, subtopics and concepts, through `level` and `parent_competency_id`.
  - **E** `learning_objectives`.
  - **E** `assessment_questions`.
  - **P** `misconceptions` (`competency_id`, description, diagnostic hint, reviewed_by).
- **Edges:**
  - **E** `competency_prerequisites`.
  - **E** objective → competency, which becomes a foreign key (TD3).
  - **P** `question_competencies` (question_id, competency_id, weight).
  - **P** `question_misconceptions` (question_id, option or answer pattern, misconception_id).
  - **P** `competency_equivalences` (across curriculum versions).
- **Learner overlay:**
  - **E** evidence and mastery.
  - **P** `learner_misconceptions` (learner, misconception, first_seen, last_seen, resolved_at, evidence ids).

### 8.3 Worked example: the Grade 10 quadratics case

The graph example below is illustrative. Real prerequisite edges must come from the cited curriculum and from educator review.

```mermaid
flowchart RL
  Q["Solve quadratic equations"] --> F["Factorise trinomials"]
  Q --> M["Manipulate equations"]
  F --> D["Distributive law and expansion"]
  M --> I["Integer operations incl. negatives"]
  M --> FR["Fraction operations"]
  D --> I
  Q --> S["Substitution"]
```

1. The learner gets quadratic items wrong.
2. **Prerequisite Detective** (L-16) asks 2–3 short items on each direct prerequisite, cheapest and most likely first. The order uses past error patterns, for example a sign error suggests integers.
3. Say the learner fails the integer items but passes factorising and substitution. The break point is **integer operations with negatives**.
4. **Recovery pathway:** a short targeted sequence covers the concept, a worked example, faded examples and practice. A re-check follows, and then a return to quadratics with a transfer item.
5. Mastery and intervention outcomes are logged. The profile shows: "Quadratics: provisional. Found that negative-number operations were the block; now demonstrated."

### 8.4 The diagnostic algorithm

- **Start:** at the target topic, not at Grade 1.
- **Search:** walk the prerequisite DAG backwards with a bounded budget (for example at most 12 items per sitting), choosing nodes by expected information gain. In practice: unknown nodes with many dependants come first.
- **Stop:** when every path from the target has a known failing node or all of its prerequisites are known to pass.
- **Implementation:** deterministic SQL and TypeScript. No LLM is needed to choose items. The LLM is used only to phrase feedback.

## 9. Adaptive teaching methodology

### 9.1 Modes as strategies, not labels

The 12 modes are **teaching strategies** that the engine tries and evaluates. They are never traits of the learner:

| Mode | When the engine tries it |
|---|---|
| Explain it simply | First try, for concepts the learner hasn't met |
| Teach me from zero | When the prerequisite check shows gaps |
| Visual | Concepts that have a Visualiser widget |
| Audio | Low-literacy context, offline audio pack, or the learner asks |
| Interactive | Manipulatives and simulations available |
| Read, write and understand | Text-heavy subjects; summarising tasks |
| Conversational | Learner is asking open questions |
| Real-world examples | The abstraction did not land |
| Step-by-step | Procedural skills |
| Challenge me | Learner is mastered and has headroom |
| Exam-oriented | Close to the exam; readiness gaps |
| Advanced exploration | Beyond the curriculum, on request |

### 9.2 Choosing the next mode

1. Begin with the mode that has worked best for *this concept type* across learners, using pooled evidence.
2. After each explanation, run a **quick check**: one item, or an Explain Back prompt.
3. If the check fails, or the learner presses **"What if I don't understand?"**, choose a *different* mode. Never repeat the same explanation.
4. Log `(learner, competency, mode, outcome)` to `teaching_interventions`.
5. Use a simple multi-armed bandit (Thompson sampling) per learner and concept family, with a prior from pooled data. Expire preferences over time so no learner is locked into one mode.

### 9.3 The five signature controls

| Control | Behaviour | Technique |
|---|---|---|
| What if I don't understand? | Always visible. Switches mode, lowers the step size, offers a prerequisite check. | Bandit plus L-16 |
| Why am I wrong? | Finds the first wrong step (CAS) or the matching misconception, then explains *that specific* error | AG-02 plus `question_misconceptions` |
| Teach me from zero | Runs the diagnostic downward, then teaches the chain in order | §8.4 |
| Explain it another way | Same concept, different mode or example; also logged | Bandit |
| Test whether I really understand | A **new** item the learner has not seen, in an unfamiliar context, with no hints. A pass records `transfer` evidence. | Item bank, transfer-tagged |

## 10. Specialist AI agent architecture

### 10.1 Pushing back on the brief

The directive lists 16 agents. Running 16 separately prompted chatbots would create inconsistency and cost, and would amount to "different chatbot names". The recommended design is **one orchestrator plus a small set of capability services**. Subject "mentors" become *configurations*: a retrieval scope, tools, rubrics and style guidance. They are not separate models.

```mermaid
flowchart TB
  U[Learner or educator request] --> OR["Orchestrator (Edge Function learnora-ai)<br/>intent, safety screen, entitlement, routing"]
  OR --> CT["Context builder<br/>minimal profile slice: grade, language, target competencies, mastery states<br/>NO name, email, IDs"]
  OR --> TU["Tutor service<br/>(subject configs: Maths, Science, Language, Reading, Writing, Coding)"]
  OR --> EX["Examiner service<br/>(rubric marking, CAS)"]
  OR --> DG["Diagnostic and recovery service<br/>(deterministic)"]
  OR --> RV["Revision service<br/>(Memory Forge scheduler, deterministic)"]
  OR --> PL["Planner service<br/>(study plan, exam strategy)"]
  OR --> PW["Pathways service<br/>(verified opportunities only)"]
  OR --> WB["Wellbeing screen<br/>(detect distress, escalate; not counselling)"]
  TU & EX --> VA["Validators: CAS, citation resolver, curriculum-claim check, safety filter"]
  VA --> OUT[Response + logged decision]
  CT --> TU & EX & PL
```

### 10.2 Mapping the 16 named agents

**Cost tiers:**

| Tier | What it uses | Approximate cost |
|---|---|---|
| T0 | Deterministic code | No AI |
| T1 | Small model, e.g. Llama 3.1 8B on Workers AI | Under R0.005 per call (INFERRED) |
| T2 | Llama 3.3 70B fast | About R0.023 per tutor exchange (from the commercial model) |
| T3 | Vision model | To measure |

**The 16 agents:**

| Named agent | Implemented as | Purpose and permitted actions | Knowledge | Learner data access | Validation and failure handling | Tier |
|---|---|---|---|---|---|---|
| Learnora Intelligence Agent | Orchestrator plus mastery evaluator (deterministic) | Routes requests; updates evidence and mastery. Cannot change grades or marks set by educators. | Graph, evidence | Full profile, server-side only | Rules are versioned and tested. If unsure, it records "insufficient evidence". | T0 |
| Personal AI Tutor | Tutor service, default config | Guided explanation, hints, quick checks. No final answers in graded-homework mode. | Approved `knowledge_chunks` | Grade, language, target competencies, mastery states | Unsure or no source: says so and suggests an educator | T2 |
| Foundation Recovery Agent | Diagnostic and recovery service | Picks probes and builds the recovery path | Graph, items | Mastery states | Deterministic. Falls back to the educator when items are missing. | T0 (+T1 for phrasing) |
| Mathematics Mentor | Tutor config + CAS + Math Workspace | Step checking, worked examples | Maths sources | Same as Tutor | Every numeric claim checked by CAS. On disagreement, it withholds the answer. | T2 + T0 |
| Science Mentor | Tutor config + simulations | Concept explanation, practical method | Science sources | Same | Numeric checks by CAS. Unit checks. | T2 |
| Language Mentor | Tutor config + glossary | Grammar, vocabulary, bilingual support | Reviewed glossaries | Same + home language | Only reviewed terms for key vocabulary | T2 |
| Reading and Comprehension Mentor | Tutor config + levelled passages | Questions, fluency support | Passages | Reading level | Answer keys come from reviewed items | T1–T2 |
| Writing Mentor | Tutor config + rubric | Feedback only, never authoring | Rubrics | Same | Assistance log. Refuses ghost-writing. | T2 |
| Critical Thinking Coach | Tutor config + argument rubric | Socratic questioning | Rubrics | Same | Must not grade beliefs | T2 |
| Examination Strategist | Planner service | Time plans, question selection strategy | Paper metadata | Readiness, timetable | Deterministic schedule; T1 for the text | T0–T1 |
| AI Examiner | Examiner service | Rubric marking (estimated) | Verified rubric only | Attempt content | Rubric required. CAS check. Confidence threshold. Labelled "not official". | T2/T3 |
| Memory and Revision Coach | Revision service | Spaced scheduling | Items | Retention fields | Deterministic | T0 |
| Research Companion | Tutor config + citation resolver | Search coaching, citation format | Connected open indexes | Level only | Unresolved citations flagged; never invented | T2 |
| Coding and Engineering Mentor | Tutor config + sandbox tests | Hints, debugging guidance | Docs, tests | Same | Test results are ground truth | T1–T2 |
| Career Navigator | Pathways service | Shows verified opportunities and the subjects linked to aspirations | `learning_opportunities` | Grade, province, interests | Shows nothing without a source; "check official requirements" | T0–T1 |
| Wellbeing Support Companion | Wellbeing screen | Detects distress or a safety risk, responds supportively, shows verified help resources, escalates via `safeguarding_cases` | Admin-maintained, verified help list | Message content only | **Not counselling or therapy.** On a risk signal, a fixed safe response plus human escalation. | T1 + rules |

### 10.3 Preventing contradictions, and controlling cost

- **One explanation history per learner and concept.** The orchestrator passes the last explanation summary to whichever service answers next, so services build on each other instead of contradicting.
- **Facts versus generation.** Curriculum facts, marks and requirements come only from retrieved, approved sources. Generated text is labelled as explanation.
- **Model routing.** Use T0 where possible, T1 for classifying and phrasing, T2 only for tutoring and marking. Cache responses for identical item and hint pairs.
- **Retrieval.** Add multilingual embeddings: candidate `bge-m3` on Workers AI, availability to be verified, stored with **pgvector** (not installed today). Combine them with the existing full-text search into a hybrid ranker.
- **Limits.** Existing entitlements and daily caps; per-request token budgets; a per-feature cost meter (`platform_ai_usage_summary` exists).
- **Fallback.** If the provider is down, deterministic practice, offline packs and cached explanations keep working. The tutor shows an honest "AI unavailable" state.

## 25. AI governance and academic trust

### 25.1 Content verification record

Every curriculum-aligned resource carries this record. It is PROPOSED as columns on `knowledge_sources` and `courses`, plus `publication_reviews`:

- curriculum reference (framework plus competency ids);
- learning objectives;
- subject;
- grade or level;
- version;
- author;
- reviewer;
- review date;
- supporting sources;
- assessment alignment;
- licence and rights status.

Unreviewed content can be used by educators in their own classes, but **is never used by the AI as "official"**.

### 25.2 AI reliability controls

| Requirement | Control |
|---|---|
| Approved sources | Retrieval only from `publication_status = published` sources with the right `access_scope` (exists) |
| Check maths | CAS validator (AG-02) |
| Fact vs explanation | Response sections tagged "From source: …" or "Explanation" |
| Admit uncertainty | Low retrieval score or validator disagreement produces an "I'm not sure" template plus an escalation option |
| No fabricated citations | Citation resolver; unresolved references are removed or flagged |
| No invented curriculum or exam rules | Claims about requirements must cite a graph node or an opportunity record; otherwise blocked |
| Ambiguous questions | A clarifying question before answering |
| Escalation | "Ask my teacher" creates an educator task; safety issues open safeguarding cases |
| Decision log | `ai_activity` records model, version, sources used, validator results and cost, with no raw personal data beyond what is needed |
| Human review | Admin AI-monitoring queue for flagged outputs and examiner disputes |
| Evaluation | A fixed evaluation set per subject and mode, run before any model or prompt change. Release is blocked if accuracy regresses. |

### 25.3 Academic integrity

- Guided mode is the default, and in graded contexts final answers are withheld.
- Writing Studio gives feedback but never authors, and keeps an assistance log the learner can share.
- Tertiary users get plagiarism awareness, citation coaching, and a "how I used AI" statement generator.
- Learnora does not sell or claim AI-text detection. Its accuracy is contested, and false accusations harm learners.
