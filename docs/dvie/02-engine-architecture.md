# Deliverables 2, 3, 5, 6 — Dynamic Visual Intelligence Engine (DVIE)

> **Re-based 20 Dec 2026.** Read [07-blueprint-alignment.md](./07-blueprint-alignment.md) first: it overrides this document where they disagree (schema reuse of the live intelligence foundation, Grade 10–11 Maths pilot widgets, delivery inside the blueprint phases).

Covers: engine architecture (2), the visual decision and selection framework (3), visual accuracy and verification (5) and the rendering architecture (part of 6).

## 0. Core design principle

**The DVIE does not "draw" science. It picks, parameterises and verifies representations built from reviewed, deterministic components.**

Generative AI is allowed to *choose* among reviewed templates, *fill parameters* inside a validated schema, and *write explanatory text*. It is never allowed to invent a scientific diagram, a force arrow, a circuit reading or a graph value. Those come from code that is unit-tested against equations.

This is the only approach that can honestly meet the brief's "non-negotiable" accuracy requirement at a cost a South African learner platform can carry.

## 1. Architecture overview

```mermaid
flowchart LR
  subgraph Client[React client - lazy loaded]
    LP[Learning Player / Tutor / PASS] -->|"Show me visually"| VR[Visual Request]
    VR --> RS[Representation Selector - rules, runs offline]
    RS --> RK[Renderer Kit: SVG diagrams, Canvas sims, Graph, KaTeX]
    RK --> SIM[Simulation modules: pure model, view, controls]
    RK --> TEL[Interaction telemetry queue]
  end
  subgraph Server[Supabase + Cloudflare]
    CG[(Curriculum graph: competencies + concepts)]
    VREG[(Visual template registry + resources)]
    MIS[(Misconception catalogue)]
    PED[Pedagogy planner - Edge Function]
    VER[Verifier - schema + invariants]
    AI[learnora-ai gateway - constrained JSON]
    EV[(visual_interaction_events)]
    EFF[Effectiveness evaluator - scheduled]
  end
  VR -->|lesson_id, objective, mastery| PED
  PED --> CG & MIS & VREG
  PED -.->|only if no template matches| AI
  AI --> VER --> VREG
  TEL --> EV --> EFF --> PED
```

### 1.1 Components

| # | Component | Runs where | Responsibility |
|---|---|---|---|
| 1 | **Concept Resolver** | Server; cached on client | Maps lesson → learning objective → competency → `concept_key` (for example `phys.mech.newton1`). Requires the objective FK fix (Deliverable 7). |
| 2 | **Learner State Reader** | Server | Reads mastery state, recent attempts, tagged misconceptions and the representation history for this concept. No "learning style" labels. |
| 3 | **Pedagogy Planner** | Edge Function `learnora-visual` (new) | Decides the teaching move: explain, contrast a misconception, show a worked step, run an interactive check, or fade support. Uses the representation ladder (Deliverable 10 §3). |
| 4 | **Representation Selector** | Shared TS module, client and server | Scores the templates available for the concept against the decision framework (§2). Deterministic and explainable. Works offline. |
| 5 | **Template Registry** | DB metadata + code bundles | Each template is a versioned code module plus a DB row with provenance, review status, grade band, size and fallback. |
| 6 | **Parameteriser** | Client (deterministic) or AI (constrained) | Fills a template's parameter schema (mass, force, μ, resistor values, equation coefficients). AI output must pass JSON Schema validation and then the Verifier. |
| 7 | **Verifier** | Shared TS module (CI + server) | Checks the schema, model invariants, units and ranges, the grade lexicon and the label set. Blocks anything that fails. |
| 8 | **Renderer Kit** | Client | SVG diagram primitives, a Canvas 2D sim host, an SVG graph plotter, KaTeX notation, a timeline/stepper player, and an accessible description generator. |
| 9 | **Telemetry** | Client queue → DB | Records pedagogically meaningful events (§5 of Deliverable 12). Batched, offline-tolerant, consent-gated. |
| 10 | **Effectiveness Evaluator** | Scheduled job | Compares post-visual check performance, delayed retention and transfer per representation and concept. Feeds the Planner's priors. Never feeds a permanent learner label. |

### 1.2 The Visual Spec (single contract)

Every visual, whether an authored lesson block, a tutor response or a PASS hint, is described by one JSON document:

```jsonc
{
  "spec_version": "1",
  "concept_key": "phys.mech.newton1",
  "objective_ref": "<learning_objectives.id>",
  "template_key": "sim.newton1.cart",      // must exist in registry
  "template_version": "1.2.0",
  "mode": "interactive_simulation",         // one of the 9 teaching modes
  "grade_band": "fet_11",
  "params": { "mass_kg": 2, "push_N": 10, "push_duration_s": 1.5,
              "surface": "frictionless|realistic", "mu_k": 0.2 },
  "scenes": ["at_rest", "push", "accelerate", "coast_compare"],
  "language": "en",
  "provenance": "programmatic_simulation",  // see §3.3
  "review": { "status": "approved", "reviewer_role": "physics_specialist", "reviewed_at": "…" },
  "checks": ["chk.newton1.coast_reason", "chk.newton1.fbd_rest"]
}
```

Specs are small (around 1 KB), so they are cacheable and work offline. The heavy part, the template code, is versioned with the app and cached once.

## 2. Visual decision and selection framework (Deliverable 3)

### 2.1 Selection is a two-stage process

**Stage A — What must be shown?** Comes from the concept's *affordance profile*, authored once per concept by a specialist:

| Affordance flag | Meaning | Example concepts |
|---|---|---|
| `causal_dynamic` | Change over time caused by something | Newton's laws, reaction rates, river erosion |
| `parametric` | An output depends on adjustable inputs | Ohm's law, function transformations, limiting factors |
| `structural` | Parts and their spatial relationships | Cell, heart, atom, plate boundary |
| `relational_quantitative` | Numeric relationships | Distance–time, statistics, proportion |
| `procedural` | An ordered sequence of valid steps | Solving equations, balancing equations, titration |
| `contrastive` | Typically confused with a neighbour | Mass vs weight, series vs parallel, mitosis vs meiosis |
| `spatial_3d` | Meaning depends on 3D form | Molecular geometry, crystal lattices |
| `temporal_historical` | Sequence or location of events | Timelines, maps |
| `linguistic_structural` | Structure within text | Grammar, sentence parts |

**Stage B — Which representation is best now?** Template candidates are scored:

```
score = w1·affordance_match      (does the template express the flagged affordances?)
      + w2·objective_match       (does the template target this objective/misconception?)
      + w3·ladder_fit            (right step on the learner's representation ladder?)
      + w4·evidence_prior        (measured effectiveness for similar learners on this concept)
      − w5·cognitive_load        (complexity vs grade band)
      − w6·device_cost           (bundle size, GPU need vs device tier, data saver)
      − w7·recent_repetition     (avoid showing the same visual that just failed)
```

Templates with `review.status != approved` are excluded from learner-facing results. Weights are versioned configuration and are logged with every decision, so any choice can be explained ("shown because…").

### 2.2 Default mapping (the brief's table, made operational)

| Teaching requirement | Primary representation | Mode | Renderer | Fallback (low-end / offline) |
|---|---|---|---|---|
| Physical principle | Free-body diagram + simulation | B, D | SVG + Canvas | Stepped SVG frames |
| Movement / change | Deterministic timeline animation | C | SVG/Canvas, rAF | Frame strip with captions |
| Mathematical relationship | Interactive graph / dynamic geometry | F, D | SVG plotter | Static graph + value table |
| Biological structure | Reviewed labelled cross-section | B | SVG asset | Same (SVG is cheap) |
| Chemical process | Particle model + atom ledger | C, D | SVG | Static before/after with counts |
| Geography | Map / cross-section | B, G | SVG / vector tiles | Static SVG map |
| Historical events | Timeline + map | B | SVG | Same |
| Grammar | Sentence highlighting / tree | B | HTML/CSS | Same |
| Abstract idea | Stepwise concept build | A, C | SVG stepper | Same |
| Procedure practice | Sequential demonstration + learner-performed steps | C, D | SVG + controls | Same |
| Compare concepts | Side-by-side synchronised panels | H | SVG | Same |
| Numerical relationships | Interactive chart | F | SVG plotter | Table |
| Retrieval | Blank-label diagram, concept map | I | SVG | Same |

Mode letters follow the brief: A Concept Illustration · B Labelled Diagram · C Step Animation · D Interactive Simulation · E Real-world Demonstration · F Mathematical Visualisation · G Spatial/3D · H Comparative · I Memory Reinforcement.

**Mode E (real-world)** uses reviewed photographs or short licensed clips with programmatic overlays (vectors, labels) drawn by the Renderer Kit. It does not use AI photorealism, which could show physically impossible scenes.

**Mode G (3D)** is used only when `spatial_3d` is flagged. It is lazy-loaded and always has a 2D equivalent.

### 2.3 How the modes work together

A visual is a sequence of *scenes*, and modes can chain inside one spec. For example: B (labelled diagram at rest) → C (push animation) → D (learner adjusts friction) → H (frictionless vs realistic side by side) → I (blank free-body diagram retrieval). The player shows a scene stepper, so this is one coherent object, not four attachments.

### 2.4 When the engine refuses

If no approved template covers the concept, the engine does **not** generate an image. In order, it:
1. uses the closest approved representation of a prerequisite concept and labels it as such
2. offers a structured text explanation, using the deployed tutor's `step_by_step` style
3. logs a `coverage_gap` record so content teams can prioritise authoring

## 3. Visual accuracy and verification framework (Deliverable 5)

### 3.1 Verification layers

| Layer | When | What | Who / how |
|---|---|---|---|
| L1 Model correctness | CI, every commit | Pure model functions (`model.ts`) tested against analytic solutions and conservation laws | Vitest property tests (§3.2) |
| L2 Template contract | CI | Params schema, label vocabulary, units on every quantity, required a11y description, fallback exists, bundle budget | Registry linter |
| L3 Instance verification | Runtime (server and client) | Every spec instance: schema, ranges, invariants for these params, grade-lexicon check on text | Shared Verifier |
| L4 Specialist review | Before `approved` | Subject specialist checks pedagogy, terminology and CAPS alignment against the cited source document and page | Admin review workflow |
| L5 Field monitoring | Production | Learner "this looks wrong" reports, anomalous check failure after a visual, educator flags | Review queue; auto-withdraw on confirmed error |

### 3.2 Invariant examples (executable, not aspirational)

- **Newton 1, frictionless:** after the push ends, `|v(t) − v_end| < 1e-9` for all t. Net force = 0 → acceleration = 0.
- **Newton 1, realistic:** after the push ends with v > 0, deceleration = μk·g (g = 9.8 m·s⁻², as on the NSC data sheet; *to confirm against the current sheet*). The object stops at `t = v_end/(μk·g)` and stays stopped (no reversal).
- **At rest on a horizontal surface:** |N| = |w| = m·g, opposite directions. The diagram's arrow lengths are proportional within 1 px.
- **Circuits:** Kirchhoff current law at every node and voltage law around every loop, within 1e-9. Power balance: Σ source power = Σ dissipated power.
- **Chemical equation balancer:** the atom count of every element is equal on both sides. Coefficients are the smallest positive integers (checked with a null-space computation).
- **Linear equation balance:** every learner operation is applied to both sides; the solution set is unchanged after each step (checked by substitution).
- **Geometry:** measured angles come from coordinates, never from authored labels. Each theorem is checked on 1,000 random configurations.
- **Atomic structure (Z ≤ 20):** shell and orbital filling are checked against a reviewed configuration table, including Hund's rule for orbital box diagrams.

### 3.3 Provenance classes (always shown to the learner)

| Class | Badge text | Rules |
|---|---|---|
| `official_source` | "From DBE source: <document, page>" | Only with a recorded licence or permission (Deliverable 8). Never applied to anything Learnora generated |
| `educator_reviewed` | "Reviewed by a Learnora educator" | Human-authored or adapted, with a review record |
| `programmatic_diagram` | "Generated from verified rules" | Rendered from a template plus verified params |
| `interactive_simulation` | "Simulation — model: <name>, assumptions: …" | Must list simplifying assumptions (e.g. "no air resistance") |
| `ai_illustration` | "AI-generated illustration — decorative/context only" | Never used for scientific structure, data or labels. Needs review before reuse |

The DB enforces that `official_source` can only be set by the admin import workflow. A check constraint plus RLS stops educators from setting it.

### 3.4 Confidence handling

Every AI-parameterised instance carries `verifier_result` with fields `{passed, failed_checks[], model_assumptions[]}`. If any check fails, the instance is dropped and the next candidate is tried. After two failures the engine falls back (§2.4). The learner never sees a partially verified diagram.

## 4. Rendering architecture (Deliverable 6, technical part)

| Need | Choice | Why | Rejected / deferred |
|---|---|---|---|
| Labelled diagrams | **Hand-built React SVG primitives** (`Vector`, `Body`, `Label`, `Axis`, `Dimension`, `Surface`, `Callout`) | Precise, scalable, accessible (SVG `<title>`/`<desc>`), tiny, themeable, deterministic | Raster images for diagrams |
| 2D dynamic sims | **Canvas 2D** with a fixed-timestep model loop; SVG overlay for labels | Fast on low-end GPUs; keeps model and view separate | WebGL for 2D (unnecessary) |
| Graphs / geometry | **Own SVG plotter** for function sampling first. Evaluate **Mafs** (React, MIT licence) for dynamic geometry | Small, React-native. Licence and size to be confirmed before adoption | Heavy charting suites for teaching graphs |
| Notation | **KaTeX** (MIT), lazy-loaded with its CSS and fonts subset | Fast, server- or client-renderable, accessible MathML output | MathJax (heavier) |
| Animation | `requestAnimationFrame` driven by model time; CSS transitions for UI only | Animation *is* the simulation, so there is no drift between "pretty" and "correct" motion | GSAP / Lottie / Rive: not needed for deterministic science. Lottie/Rive could be reconsidered for non-scientific UI moments |
| 3D | **Three.js** via dynamic import, only for `spatial_3d` templates, behind a device-tier gate | Industry standard; lazy loading keeps the base bundle small | React Three Fiber adds React reconciliation cost; reconsider if 3D grows |
| AI illustrations | Off by default. If enabled, Workers AI image model (already on the Cloudflare account), admin-only generation, cached in R2, always reviewed | Low cost, no new vendor | Per-learner on-demand image generation |
| Video | Only for real-world demonstrations (licensed), via existing media infra once chosen | Bandwidth heavy | AI video generation |

### 4.1 Code layout (proposed)

```
src/visual/
  kit/            SVG primitives, CanvasHost, Graph, MathText, ScenePlayer, a11y/
  registry.ts     template_key → lazy import, metadata, fallback
  selector.ts     scoring (shared with server via Deno-compatible TS)
  verifier/       schema validators, invariant runners
  sims/
    newton1-cart/ model.ts  model.test.ts  view.tsx  controls.tsx  describe.ts  fallback.tsx  manifest.json
    equation-balance/ …
  telemetry.ts    batched, consent-gated event queue
supabase/functions/learnora-visual/   planner + server-side verify + AI parameterisation
```

Each `sims/<key>/manifest.json` declares `concept_keys`, `modes`, `grade_bands`, `param_schema`, `assumptions`, `bundle_budget_kb`, `min_device_tier` and the `fallback` component. The registry linter enforces all of them.

### 4.2 Integration points with existing code

1. **Lesson content blocks.** Extend `lessons.content` to `{format:'blocks', blocks:[…]}` with block types `text` (markdown + KaTeX), `visual` (Visual Spec), `check` (an inline question that reuses the assessment item shape). `plain_text` stays supported, so nothing breaks.
2. **LearningPlayer.** Render blocks. Add the control bar (Deliverable 10). "Show me visually" is enabled when the lesson resolves to a concept that has an approved template.
3. **CourseBuilder.** Add a block editor with "Insert visual" (search the registry by concept), a parameter form generated from `param_schema`, and a live preview.
4. **learnora-ai.** Add a `visual` *tool path*: the model returns `{template_key, params, explanation}` as JSON, which goes through the Verifier. This replaces the ASCII "visual" style. The tutor receives `lesson_id`/`concept_key` context from the player.
5. **Assessments.** Add item types `diagram_label`, `fbd_construct`, `graph_point`, `sim_predict`. They are marked deterministically against the same models, so answers stay private server-side.
6. **Entitlements.** Add feature code `visual.ai_parameterise` (server-metered) only for AI-assisted paths. Template visuals cost nothing to serve and **are not metered**: core understanding is not paywalled.
