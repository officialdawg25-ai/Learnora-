# DVIE re-based on the Learnora blueprint — 20 December 2026

**Why this exists.** The DVIE deliverables (01–06) were written against `staging/learnora-platform-v1`. The branch `claude/stoic-clarke-ko83zo` has since been merged into this branch (merge `1a1252f`). It carries the product blueprint (`docs/blueprint/`), and its Phase 1 intelligence foundation is **live in production** as migration `20261220012438_intelligence_foundation`.

**This document overrides 01–06 wherever they disagree.** The DVIE is no longer a separate engine with its own roadmap. It is the detailed design for some blueprint features, and it is delivered inside the blueprint's phases.

## 1. Where the DVIE sits in the blueprint

| Blueprint item | What the DVIE contributes | Blueprint phase |
|---|---|---|
| **L-02 Concept Visualiser** (P2): "a library of parameterised visual widgets (SVG or Canvas), each tied to competencies. The AI picks a widget and its parameters but does not generate code at runtime." | The Visual Spec contract, model/view/describe/fallback structure, verification layers L1–L5, provenance, device tiers ([02](./02-engine-architecture.md), [03 §A](./03-subject-examples.md)) | The first widgets back the **Visual** and **Interactive** teaching modes in **Phase 2**. The full library comes in **Phase 4** |
| **L-03 Virtual Experiment Studio** (P2): deterministic simulations with guided worksheets | Simulation architecture (fixed timestep, invariants), Newton's First Law, circuits, chemical reactions ([03 §B](./03-subject-examples.md)) | **Phase 4** |
| §9.1 teaching modes **Visual** and **Interactive** | The selection scoring becomes an **eligibility filter**: it lists which widgets exist and are approved for a competency. The blueprint's Thompson-sampling bandit chooses the mode | Phase 2 |
| §9.3 five signature controls | Visual responses for each control (§3 below) | Phase 2 |
| L-17, P-04/P-06 (PASS) | Visual support with fading S3→S0 levels; exam-condition mocks show no visuals ([04 §3](./04-curriculum-resources-pass.md)) | Phase 3 |
| R-01 offline packs, R-04 data saver | A Visual Spec is about 1 KB and widgets are code, so they ship inside offline packs. Data saver selects the static fallback | Phase 2 (rural minimum) |
| AG-02 CAS checker | The equation-balance model uses exact rational arithmetic and can be the reference for linear equations in CAS tests | Phase 2 |

## 2. What changes in the DVIE design

| Area | Before (01–06) | Now |
|---|---|---|
| Concepts | New `visual_concepts`, `concept_competencies` | **Dropped.** A widget is mapped directly to live `competencies` |
| Misconceptions | New table per concept | **Dropped.** Reuse the live `misconceptions` (per competency), `question_misconceptions`, `learner_misconceptions` |
| Evidence from visuals | "Visuals are never evidence" | Kept, with the live columns: a check answered while a visual was visible is recorded as `learner_competency_evidence.assisted = true`. Only unaided, transfer and retrieval checks count fully, under the live rules-v2 evaluator (`certainty`, `independence_ratio`). A **predict-then-run** simulation check may record `evidence_type = 'simulation'`, assisted |
| Interaction telemetry | New partitioned `visual_interaction_events` | **Dropped for now.** Use the blueprint's `teaching_interventions` (mode = `visual` or `interactive`, outcome). Finer events wait for the consent review |
| Permissions | New `private.has_platform_permission(text)` | **Dropped.** Use the live `private.has_platform_permission(uuid, text)` with new permissions `visual:author` and `visual:review`, in the same style as `curriculum:import` / `curriculum:review` |
| Official resource library | `academic_resources` + versions | **Deferred to blueprint P-02**: `exam_papers` / `exam_paper_items` with `rights_status` (link_only, licensed, original). DBE terms remain BLOCKED ([04 §2](./04-curriculum-resources-pass.md)) |
| Exam question bank | `exam_questions` + links | **Dropped.** Use the live `assessment_questions` with `question_competencies`; P-02 links paper items to them |
| Pilot concepts | Newton's First Law + linear equations | **Grade 10–11 Mathematics** (the blueprint's pilot band, Giyani): **equation balance** (linear equations) and **quadratic transformer** (y = a(x − p)² + q). Newton's First Law and circuits move to Phase 4 with L-03 |
| Roadmap | DVIE Phases 0–8 | Replaced by §4 below |

Still kept from 01–06: deterministic templates, the Visual Spec, the Verifier for AI-filled parameters, provenance classes and the rule "never represent AI or Learnora visuals as official DBE illustrations", WCAG 2.2 AA and the representation ladder, device tiers and budgets, no new paid service.

## 3. Signature controls and "Show me"

The brief listed nine visual controls. They become the blueprint's journey and its five controls; no separate control bar is added.

| Brief control | Blueprint home | Visual behaviour |
|---|---|---|
| Show me visually | L-02 journey "**Show me**" → interactive view → prediction question | Appears only when an approved widget exists for the current competency |
| Explain it another way | Signature control (bandit) | May switch into or out of Visual/Interactive mode |
| Teach me from zero | Signature control (§8.4 diagnostic downward) | A widget at its simplest preset for each prerequisite in the chain |
| What if I don't understand? | Signature control | Lowers the step size: animate → step-through → static labelled view |
| Why am I wrong? | Signature control (AG-02 + `question_misconceptions`) | Shows the learner's own wrong step in the widget (for example, the side of the balance they forgot) |
| Test whether I really understand | Signature control | **No visual.** New unaided item; a pass records `transfer` evidence |
| Step / Animate / Interact | Widget controls inside the interactive view | Every control changes model state, with an automated test per control |
| Compare / Real-world | Real-world examples mode | Phase 4 |

## 4. Delivery inside the blueprint phases

| Blueprint phase | DVIE work | Exit criteria | Needs approval |
|---|---|---|---|
| **0 Readiness** (current) | ✅ Migration/function reconciliation. ✅ Unit-test harness for model maths (`npm test`, Node's built-in runner; no new dependency). ✅ Bundle budget check in CI. ✅ Visual Spec types + validator. ✅ Pure models for the two pilot widgets, with invariant tests | `npm test` green in CI; entry chunk within budget | Done on this branch; merge strategy is the owner's call (blueprint TD10) |
| **1 Intelligence foundation** (live in production) | No DVIE work. Widgets must map to the competencies imported for the pilot band, so they wait for content (blueprint **D1, BLOCKED**) | — | — |
| **2 Adaptive + rural minimum** | React views for the two widgets (SVG, keyboard sliders, `describe()` live region, static fallback); "Show me" entry from the Visual/Interactive modes; `visual_templates` + `visual_template_competencies` + reviews (subset of [proposed-schema.sql](./proposed-schema.sql)); widgets inside offline packs; assisted-evidence recording | Definition of done ([06 §4.1](./06-cost-security-roadmap-acceptance.md)); specialist sign-off for both widgets; offline e2e | DB migration; specialist review |
| **3 PASS** | Fading visual support in practice; no visuals in exam-condition mocks; links to `exam_paper_items` only where `rights_status` allows | Memo-protection and S0 tests | DBE permission + legal review |
| **4 Learning Laboratory** | (Started early at the owner's request: 20 Grades 1–12 widgets and 4 simulations are built and in review; see §6.) Full L-02 library and L-03 Studio: Newton's First Law, circuits, waves, cell, photosynthesis, atom, chemical reactions, geometry; the `learnora-visual` AI parameter-filling function with the Verifier | Per-template DoD; Verifier rejects 100% of invalid AI output | AI spend; specialist reviews |
| **5+** | Selective 3D on T2 devices; effectiveness studies | Pre-registered analysis | Ethics |

## 5. Measured state after the merge (VERIFIED, 20 Dec 2026)

- `npm ci && npm run build` passes on the merged branch.
- Code splitting already exists: 22 `lazy()` routes. Entry chunk `index-*.js` is **398.6 kB raw / 114.9 kB gzip**. `LiveClassroom` (LiveKit) is a lazy chunk of 631 kB raw / 169 kB gzip, loaded only for live classes.
- The budget check (`npm run check:bundle`, run in CI after the build) fails if the entry chunk exceeds **125 kB gzip**, a `visual-*` widget chunk exceeds **30 kB**, `LiveClassroom` exceeds **180 kB**, or any other route chunk exceeds **60 kB**. It measures gzip level 9, so it reports 112.2 kB for the entry chunk where Vite reports 114.9 kB.
- The widget models are not imported by any screen yet, so the shipped bundle is unchanged (same entry-chunk hash before and after).
- **Visual Spec v2** (`src/visual/spec.ts`): `competency_id` (a live `competencies.id`, or null) replaces `concept_key`; `mode` is `visual` or `interactive`; `provenance` cannot be `official_source`; unknown fields and parameters are rejected; 4 KB limit.
- Live database: 84 migrations in the ledger and in the repository; the intelligence-foundation tables exist with 0 rows of curriculum content.

## 6. Status of DVIE features (updated 20 Dec 2026, after the owner approved Phase 2 work)

| Feature | Status | Evidence |
|---|---|---|
| Visual Spec v2 (types + validator) | **VERIFIED** | `tests/unit/spec.test.ts` |
| Equation-balance and quadratic models | **VERIFIED** | `tests/unit/*` incl. a 2,000-step invariant test |
| Visual registry in the database | **VERIFIED, live** | Migration `20261220070857_visual_registry` applied to production; live SQL is byte-identical to the file (md5 `f83d9603…`). 5 tables, all RLS; both widgets seeded as **draft**. Behaviour test `090_visual_registry.sql` passes on a fresh replay of all migrations (PostgreSQL 17); a mutation check confirms it fails if the author-cannot-self-approve rule is removed |
| Widget screens | **VERIFIED, reviewer-only** | Shown only in Administration → *Visual widget review*, behind `visual:review` / `visual:author`. Lazy chunks of about 3 kB gzip each, downloaded only when a reviewer opens a preview. `tests/e2e/visual-widgets.cjs`: 30 checks covering every control, keyboard use, text-only mode, axe (WCAG 2.0/2.1/2.2 A/AA tags, 0 serious or critical), no sideways scroll at 360 px, and the review request |
| Grades 1–12 catalogue: 20 more widgets (7 Mathematics, 5 Physical Sciences, 4 Life Sciences, 4 Geography) | **VERIFIED (behaviour), reviewer-only** | Models in `src/visual/models/{mathematics,physicalSciences,lifeSciences,geography}.ts`, closed-form where physics is involved (no numerical drift). `tests/unit/catalogue.test.ts` and `subjects.test.ts` check the physics, maths and genetics (constant velocity without friction, friction never reverses motion, Kirchhoff's laws, h_max = v₀²/2g, a 1:2:1 genotype ratio, 15° per hour, the noon Sun at Johannesburg in June). They also check that no state produces NaN or ∞, and that every control changes the output. Migration `20261220190319_visual_catalogue` (applied to production; live md5 matches the file) adds subject, grade range and title, and registers all 20 widgets as **drafts** with parameter hashes that the unit tests compare against the code. Behaviour test `091_visual_catalogue.sql`. `tests/e2e/visual-catalogue.cjs`: 130 checks at a 360 px phone width. Each widget opens; every slider changes the picture or text; simulations step and play; the live region is quiet during play; text-only mode keeps the description; axe finds 0 serious or critical issues; no sideways scroll; no script errors. Each view is a lazy chunk under 1 kB gzip. A screenshot review found a formatting bug: whole numbers lost their zeros, so 600 kg/m³ showed as "6". It is fixed, and a regression test now checks the displayed text |
| Grade ranges of the catalogue | **UNVERIFIED** | The ranges are Learnora's intended use, and every widget says "not yet checked against CAPS". The photosynthesis widget is labelled an illustrative model in arbitrary units. A specialist must confirm each grade, term and notation |
| Learner access to the widgets | **Not released, by design** | Learners see a widget only after a specialist approves it *and* an author maps it to a published competency. Until then the database hides it (`visual_templates_read_approved`) |
| Curriculum alignment of the widgets | **UNVERIFIED** | Needs a specialist review; the (x + p) notation must be confirmed |
| "Show me" entry in learner screens | **VERIFIED (code + database), dormant until approval** | After an assessment, a question answered wrongly shows **Show me visually** only when `visuals_for_competency` returns an approved widget mapped to that topic. Today it returns none, so no learner sees the button. The widget opens at its mapped preset, labelled "Not an official DBE illustration". Opening it is logged as `show_me_visual` in `teaching_interventions` (migration `20261220192351_show_me_visual`, applied; live md5 matches), so the existing 14-day outcome rule measures whether it helped. The server refuses a log that names a draft widget, an unmapped widget, or another topic. Behaviour test `092_show_me_visual.sql`; a mutation check confirms it fails if the approval condition is removed. Browser checks in `tests/e2e/mocked-flows.cjs` |
| Intervention logging from the learner screen (pre-existing) | **Fixed** | "Explain it another way" and "Teach me from zero" called `void supabase.rpc('log_intervention', …)`. supabase-js never sends a request that is not awaited, so these approaches were not being recorded. All three logs now send, and a browser check confirms it |
| Official DBE resources | **BLOCKED** | Licence terms not obtained |

### What a specialist needs to do

1. A platform owner grants the reviewer `visual:review` (in `platform_administrators.permissions`).
2. The reviewer opens Administration → Visual widget review → *Open preview and review*, tries the widget, ticks the eight checklist items, cites the source checked against, and approves, requests changes or withdraws.
3. An author with `visual:author` maps the approved widget to a published competency (`set_visual_template_competency`). Only then can learners be offered it.

### Coordination note

The other active session's branch (`claude/stoic-clarke-ko83zo`) was merged again at its commit `5b8a174`. It contains `20261220140000_pass_exam_preparation`, which is **not applied** in production; that is that branch's work and was left for it to apply.
