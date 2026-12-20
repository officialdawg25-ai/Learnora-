# Product requirements, functional and non-functional requirements, role integration

## 3. Product requirements document

### 3.1 Problem

Many South African learners study Physical Sciences in schools that cannot run some or all practicals, because of missing equipment, consumables, laboratory space or trained staff (INFERRED from the brief and the 2.0 blueprint's rural-first strategy; Learnora holds no national survey data and this blueprint cites none). These learners meet titration, rates and electrochemistry only as text and exam questions. They rarely practise the **procedural decisions** that practicals assess, such as apparatus choice, measurement, endpoint judgement and error analysis.

### 3.2 Users and jobs

| User | Job to be done | Success looks like |
|---|---|---|
| Grade 10–12 learner, low-end Android, intermittent data | "Practise the practical I'll be assessed on, and understand the calculation, without a lab." | Completes a practical offline, gets a correct concentration from their own data, and can explain an error source |
| Learner preparing for a real practical | "Rehearse so I don't waste the one attempt I get." | Fewer procedural errors in the real practical (educator-observed) |
| Educator without a full lab | "Assign a practical, see who struggled and why, and mark reports." | Sees class misconception patterns, marks reports in Learnora |
| Educator with a lab | "Prepare learners before lab time; demonstrate." | Uses instructor demonstration mode on a projector |
| Guardian | "Know what my child practised and where they need help." | Sees a plain-language summary within consent scope |
| Institution | "Know which classes cover which practicals." | Coverage report by class and experiment |
| Platform admin and scientific reviewer | "Only publish chemistry that has been checked." | Every published pack has review sign-off and passing tests |

### 3.3 Goals and non-goals

**Goals (first release):**
- 1 deep experiment (the prototype), then 5–8 curriculum-aligned experiments.
- Validated engines for the models those experiments need.
- Full lifecycle: brief → assembly → execution → measurement → notebook → report → assessment.
- Adaptive recovery for the top errors in each experiment.
- Educator assignment and review.
- Offline completion of deterministic experiments.

**Non-goals (first release):**
- A general reaction predictor.
- Organic synthesis.
- Multiplayer.
- University laboratories.
- Handwritten report marking.
- Any claim that virtual work satisfies formal practical assessment requirements.

### 3.4 Success metrics (measured, not vanity)

| Metric | Definition | Target for pilot (to set with educators) |
|---|---|---|
| Independent completion | Share of attempts that reach a valid result with hint level ≤ 2 | Baseline in pilot, then improvement across attempts |
| Procedural accuracy | Errors per attempt by `ErrorCode`, first vs third attempt | Downward trend per learner |
| Calculation transfer | Correctness on an unseen titration calculation after the practical (reassessment item) | Better than pre-practical diagnostic |
| Report quality | Rubric score, educator-marked | Distribution reported, no target invented |
| Scientific incidents | Published result that later proved wrong | **0.** Any occurrence triggers an incident review ([§12](04-science.md#12-scientific-validation-framework)) |
| Low-end viability | Share of sessions completed on the 2D workbench | Monitored. Not a target; it shows reach. |

Learnora does not reward time-on-task, clicks or streaks.

## 4. Functional requirements specification

IDs are referenced by the backlog ([§30](08-delivery.md#30-implementation-ready-development-backlog)) and the acceptance tests ([§26](08-delivery.md#26-acceptance-criteria)). **Priority:** P0 = prototype · P1 = first release · P2 = later.

### 4.1 Entry and navigation

| ID | Requirement | P |
|---|---|---|
| FR-NAV-1 | Learners with the `chemlab.access` entitlement see "ChemLab" in learner navigation; the route is `/learner/chemlab`. A URL never grants access (existing router rule). | P0 |
| FR-NAV-2 | The entry screen offers **Guided practical** and **Free exploration**, plus "Continue attempt" when an unfinished attempt exists, online or offline. | P0 |
| FR-NAV-3 | The lab view mode is chosen automatically by device capability ([§22](06-experience.md#22-accessibility-and-performance-strategy)): `2d` or `3d`. The learner can always switch to 2D; 3D is offered only if the capability check passes. | P0 (2D), P1 (3D) |
| FR-NAV-4 | A ChemLab practical embedded as a lesson (`lesson_type='interactive'`) opens in the same workspace and returns to the lesson on completion. | P1 |

### 4.2 Workbench and apparatus

| ID | Requirement | P |
|---|---|---|
| FR-APP-1 | The learner can browse the equipment catalogue (filtered by laboratory and experiment) and place items on the bench. | P0 |
| FR-APP-2 | Items can be selected, moved, rotated where `supportedOrientations` allows, inspected (properties panel) and removed. | P0 |
| FR-APP-3 | Connections are made only between compatible connection points ([§9](05-lab-and-learning.md#9-equipment-and-apparatus-interaction-specification)). Incompatible attempts are refused with a reason. **Proximity alone never connects.** | P0 |
| FR-APP-4 | The apparatus validator evaluates the configuration against the experiment's apparatus template and returns structured findings (missing role, wrong item, unsafe arrangement) **without revealing the full answer** at hint levels 1–2. | P0 |
| FR-APP-5 | Every drag interaction has an equivalent select-then-place interaction (keyboard, switch access, small screens). | P0 |

### 4.3 Substances and measurement

| ID | Requirement | P |
|---|---|---|
| FR-SUB-1 | The chemical inventory shows only substances approved for the current laboratory and experiment context. | P0 |
| FR-SUB-2 | Dispensing, transfer and disposal are engine actions with quantities. The engine tracks the amount transferred, the amount remaining and the uncertainty. | P0 |
| FR-SUB-3 | Instruments (burette, pipette, balance, thermometer, gas syringe, voltmeter) return readings with resolution and noise from their equipment record, seeded per attempt. | P0 (burette, pipette, balance), P1 (others) |
| FR-SUB-4 | The learner records readings themselves (e.g. burette initial and final). The engine stores the true value, the displayed value and the learner-recorded value separately. | P0 |

### 4.4 Simulation

| ID | Requirement | P |
|---|---|---|
| FR-SIM-1 | All outcomes come from the engine. The UI renders `ExperimentState` only. | P0 |
| FR-SIM-2 | Changing a variable (concentration, temperature, surface area, volume, catalyst) changes the result per the model, within its valid range. Out-of-range values are refused with an explanation. | P0 |
| FR-SIM-3 | Unsupported combinations return `NotModelled` with a learner-facing message. They never produce a fabricated result. | P0 |
| FR-SIM-4 | The learner can view **ideal / modelled / measured** results side by side after completion. | P1 |
| FR-SIM-5 | Hazard rules evaluate actions and configurations and emit `HazardEvent`s from the curated scenario catalogue only ([§13](04-science.md#13-hazard-and-safety-governance)). | P0 (titration hazards), P1 |

### 4.5 Notebook, report and assessment

| ID | Requirement | P |
|---|---|---|
| FR-NB-1 | A persistent notebook per attempt captures: aim, hypothesis, variables, apparatus (auto-captured from state), procedure, observations, raw readings, calculations, results, conclusion, error sources and safety reflection. | P0 |
| FR-NB-2 | Raw readings are immutable once recorded. Corrections are new entries that reference the original. | P0 |
| FR-NB-3 | A report builder produces a structured report at the learner's level from the notebook. The learner writes the conclusion and error analysis; the AI never writes them. | P0 |
| FR-NB-4 | Calculation steps the learner enters are checked by the stoichiometry engine against the learner's *own* recorded data, not against the ideal answer. | P0 |
| FR-AS-1 | Educators assign practicals to a class with open and close dates, a hint policy (`full`, `limited`, `none`) and an assessed flag. | P1 |
| FR-AS-2 | Assessed attempts are submitted, replayed server-side and locked. Educators mark the report against the rubric. AI marking suggestions, if enabled, are labelled "estimate, not a mark". | P1 |

### 4.6 Learning support

| ID | Requirement | P |
|---|---|---|
| FR-LRN-1 | The error classifier maps engine events to `ErrorCode`s with evidence and confidence ([§14](05-lab-and-learning.md#14-adaptive-learning-and-recovery-specification)). | P0 |
| FR-LRN-2 | Six-level intervention ladder, entered at the level the evidence justifies, with no forced progression. | P0 (levels 1–4, 6), P1 (level 5 demonstrations) |
| FR-LRN-3 | The learner can explain their reasoning in free text; the explanation is input to diagnosis. | P1 |
| FR-LRN-4 | Completion writes `simulation` evidence (with `assisted` set when hint level ≥ 3 or AI was used) to mapped competencies. | P1 (after DEP-1) |

## 5. Non-functional requirements

| ID | Category | Requirement | How it is verified |
|---|---|---|---|
| NFR-1 | Scientific correctness | Every engine output used in a published experiment matches reference cases within the stated tolerance | Vitest reference suite in CI; a release is blocked on failure |
| NFR-2 | Determinism | Same engine version + content-pack hash + seed + action log ⇒ byte-identical `ExperimentState` | Replay test in Node and in Deno (Edge Function) |
| NFR-3 | Performance (2D) | Interaction response < 100 ms; engine step < 16 ms p95 on the reference low-end device | Playwright with CPU throttling + on-device measurement |
| NFR-4 | Performance (3D) | ≥ 30 fps sustained, or automatic fallback to 2D | Frame-time probe in app; device lab |
| NFR-5 | Payload | ChemLab route JS ≤ 250 KB gzip (excluding 3D); 3D chunk ≤ 250 KB gzip; content pack ≤ 300 KB gzip; per-lab 3D assets ≤ 2 MB | CI bundle-size check |
| NFR-6 | Offline | Deterministic experiments complete fully offline after one download; sync is idempotent | Playwright offline-mode tests |
| NFR-7 | Accessibility | WCAG 2.2 AA; full keyboard and screen-reader operation; no information by colour alone | Automated axe checks + manual TalkBack/NVDA passes |
| NFR-8 | Security | RLS on every new table; no client-writable verified results; the replay function holds the only path to `verified` status | `security_invariants.sql` extension + behaviour test `070_chemlab.sql` |
| NFR-9 | Privacy | No learner identifiers sent to AI providers; local attempt data purged on sign-out | Code review checklist + e2e test |
| NFR-10 | Availability | ChemLab without AI works if every AI provider is down | Test with the provider unset (today's real state) |
| NFR-11 | Maintainability | The engine has no imports from `lab/`, `learning/`, React or Supabase | Dependency-boundary lint check in CI |
| NFR-12 | Auditability | Every published content pack has a release record, reviewer sign-offs and test evidence | Release workflow refuses to publish otherwise |

## 20. Educator, parent, institution and administrator integration

All access is through **existing** role and relationship checks. The table names the existing helper each capability relies on.

| Role | Capability | Data visible | Enforcement (existing helper → new policy) |
|---|---|---|---|
| **Learner** | Run practicals and exploration; notebook; submit reports; view own progress and interventions | Own attempts, reports, evidence | `learner_user_id = auth.uid()` |
| **Educator** | Assign practicals to own classes; inspect attempts (action timeline, readings, errors); mark reports; view class misconception radar; run demonstration mode | Attempts of learners in classes they teach, for assigned practicals only | Class teaching membership (pattern used by the existing `educator_class_roster` and `educator_learner_progress` RPCs) → `private.educator_teaches_learner_for_assignment()` |
| **Guardian** | See completed practicals, competencies practised, areas needing support | Summaries only: no raw notebook text unless `assessment_reports` scope is granted | `private.guardian_has_scope(learner, 'learning_progress')` for summaries; `'assessment_reports'` for marked reports |
| **Institution** | Approve which experiments classes may use; assign to groups; coverage and participation reports | Aggregates per class; no individual notebooks unless also the class educator | `private.has_active_membership(org, role)` |
| **Platform admin / scientific reviewer** | Review and approve content packs; manage curriculum mappings; review hazard scenarios; withdraw a pack version; inspect audit logs | Content and audit data; learner data only through existing admin safeguards | `platform_administrators` + new `chemlab_reviewers` role list (reviewer ≠ author enforced) |

**Educator surfaces (PROPOSED):**
1. **Assign:** pick an experiment (filtered by grade and competency) → class → dates → hint policy → assessed?
2. **Class view:** completion, median attempts, top 5 `ErrorCode`s with counts and the linked reteach activity. This is the 2.0 blueprint's L-22 *Teacher Misconception Radar*, fed by ChemLab.
3. **Attempt inspector:** an action timeline with apparatus snapshots, readings (true / displayed / recorded) and hints used. Read-only.
4. **Report marking:** rubric, comments, return for revision. AI suggestions are optional and labelled.
5. **Demonstration mode:** large-type, projector-friendly bench driven by the educator. No learner data is shown.

**Guardian surface:** a card in the existing Parent 360 learning view, for example: *"Practised: acid–base titration (3 attempts). Can now: read a burette correctly. Still practising: deciding the endpoint."* It is generated from evidence and `ErrorCode`s by templates, not by AI.
