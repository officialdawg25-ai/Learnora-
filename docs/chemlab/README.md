# Learnora ChemLab: Product, Science and Implementation Blueprint

**Stage: research, audit and architecture (Stages A to G of the brief).** Written 20 December 2026. For what has since been built and what is still open, see [09-implementation-status.md](09-implementation-status.md).

This blueprint changes no production code, database object, Edge Function, secret or deployment setting. Every audit query against the live Supabase project was read-only. Implementation starts only after the owner explicitly approves it (see [§28](08-delivery.md#28-outstanding-decisions-and-dependencies)).

## How to read this blueprint

| File | Sections |
|---|---|
| This file | 1 Executive product vision · 29 Final recommended architecture · the answer to the brief's final question |
| [01-audit.md](01-audit.md) | 2 Existing Learnora technical audit |
| [02-product.md](02-product.md) | 3 Product requirements · 4 Functional requirements · 5 Non-functional requirements · 20 Educator, parent, institution and administrator integration |
| [03-architecture.md](03-architecture.md) | 6 System architecture · 7 Scientific simulation architecture · 15 AI tutor integration · 17 Mobile and offline · 19 API and TypeScript contracts |
| [04-science.md](04-science.md) | 8 Chemical knowledge and data model · 12 Scientific validation framework (with reference test cases) · 13 Hazard and safety governance |
| [05-lab-and-learning.md](05-lab-and-learning.md) | 9 Equipment and apparatus specification · 10 Experiment framework · 11 Initial CAPS experiment catalogue · 14 Adaptive learning and recovery |
| [06-experience.md](06-experience.md) | 16 3D environment and UX · 22 Accessibility and performance |
| [07-data-and-security.md](07-data-and-security.md) | 18 Supabase data model and security design |
| [08-delivery.md](08-delivery.md) | 21 Testing and QA · 23 Infrastructure and cost · 24 Roadmap · 25 Prototype specification · 26 Acceptance criteria · 27 Risk register · 28 Outstanding decisions · 30 Development backlog |

## Evidence labels

Every claim about Learnora is labelled. The labels match the existing [Learnora 2.0 blueprint](https://github.com/officialdawg25-ai/Learnora-/tree/claude/stoic-clarke-ko83zo/docs/blueprint):

| Label | Meaning |
|---|---|
| **VERIFIED** | Checked directly in the repository, the live Supabase project, or Cloudflare. |
| **PARTIAL** | Exists, but is incomplete, unconfigured or untested end to end. |
| **INFERRED** | Probably true from indirect evidence; not confirmed. |
| **PROPOSED** | New in this blueprint; does not exist. |
| **BLOCKED** | Needs access, a decision or an outside dependency. |
| **AWAITING VERIFICATION** | A curriculum or scientific reference that I could not check against its official source. It must not be published until it is checked. |

---

## 1. Executive product vision

### 1.1 What ChemLab is

Learnora ChemLab is a virtual chemistry laboratory inside Learnora. In it, learners:
- choose and assemble real apparatus;
- handle curated, school-appropriate substances;
- run investigations whose outcomes come from **validated scientific models**;
- collect measurements that carry realistic uncertainty;
- make mistakes and see why they were mistakes;
- write a structured laboratory report that feeds their Learnora competency record.

It has two modes:
- **Free Exploration:** an open workbench, limited to the substances and reactions ChemLab can model honestly.
- **Guided Practical:** an experiment brief with decisions the learner must make and justify.

### 1.2 The governing principle, made concrete

> The laboratory environment displays the science. The scientific simulation engine determines the science. The educational intelligence system helps learners understand the science.

In this blueprint that sentence becomes three code boundaries that are enforced by tests:

| System | Code location (PROPOSED) | May depend on | Must never |
|---|---|---|---|
| **Scientific engine** | `src/chemlab/engine/`: pure TypeScript with no React, DOM, network or randomness outside a seeded generator | Versioned content packs only | Import rendering or AI code. CI fails the build if it does. |
| **Laboratory presentation** | `src/chemlab/lab/` (React, SVG and optional React Three Fiber) | Engine *state* (read only) and engine *actions* (dispatch) | Compute a scientific outcome. It only renders `ExperimentState`. |
| **Educational intelligence** | `src/chemlab/learning/` plus a new `chemlab` mode in the existing `learnora-ai` Edge Function | Engine events and learner input | Write scientific records or change marks. The AI only explains. |

The same engine runs in three places:
- in a **Web Worker** in the browser and the Android app, which is what makes offline use possible;
- in **CI**, for scientific regression tests;
- in a **Supabase Edge Function** (Deno), which **replays** a submitted attempt's action log to confirm the results of assessed practicals. A learner cannot submit a fabricated titre, because the server recomputes it.

### 1.3 Why this matters for Learnora specifically

- Learnora already has a competency graph, mastery evidence, misconceptions, guardian scopes, institution classes, entitlements and a Capacitor Android app (VERIFIED, [§2](01-audit.md)). ChemLab is a **new evidence source** for systems that already exist. It is not a separate product.
- The existing Learnora 2.0 blueprint already plans an **L-03 Virtual Experiment Studio** in Phase 4 ("deterministic simulations (titration, …) … make no claim that it replaces required practicals"). ChemLab is the full specification of L-03 for chemistry. It keeps L-03's commitments and adds the depth this brief asks for.

### 1.4 What ChemLab will not do

- It will not invent reactions. Any combination outside the curated reaction set returns *"ChemLab does not model this combination"*, never a guess.
- It will not present a visual effect as a measurement.
- It will not give hazardous recipes, ignition conditions or operating parameters for dangerous reactions ([§13](04-science.md#13-hazard-and-safety-governance)).
- It will not claim to replace a real practical. Virtual work is recorded as `simulation` evidence, which is kept separate from `practical` evidence (real, educator-observed work).
- It will not need a powerful device. The 2D workbench is the baseline, and 3D is a progressive enhancement.

### 1.5 Recommended first prototype

**Acid–base titration: standardising a sodium hydroxide solution against an oxalic acid standard solution** (candidate CAPS Grade 12 Term 2 prescribed practical, AWAITING VERIFICATION). It best satisfies all seven selection criteria at once. The comparison against separation techniques, the heating curve, and indicators and pH is in [§25](08-delivery.md#25-prototype-specification).

---

## 29. Final recommended architecture

```mermaid
flowchart TB
  subgraph Client["Learnora client (React 19 + Vite; web PWA and Capacitor Android)"]
    direction TB
    UI["ChemLab presentation<br/>2D SVG workbench (baseline)<br/>3D R3F room (optional, lazy)"]
    INT["Interaction layer<br/>select / place / connect / dispense / read"]
    LRN["Learning layer<br/>error classifier, hint ladder, notebook, report builder"]
    subgraph Worker["Web Worker"]
      ENG["Scientific engine (pure TS)<br/>knowledge · reaction · stoichiometry · thermo · kinetics<br/>equilibrium · analytical · electrochem · gases · state"]
    end
    IDB[("IndexedDB<br/>attempt logs, notebook, sync queue")]
    SW["Service worker<br/>shell + content-pack cache"]
  end
  subgraph CDN["Static hosting (decision D3)"]
    PACK["Signed content packs<br/>substances, equipment, models, experiments, hazards"]
    ASSETS["glTF assets (meshopt) per lab"]
  end
  subgraph Supabase["Existing Supabase project"]
    AUTH["Auth + profiles + user_roles (unchanged)"]
    DB[("Postgres + RLS<br/>new chemlab_* tables<br/>existing evidence, misconceptions, classes")]
    EFV["Edge Function chemlab-attempt<br/>replays log with the same engine"]
    EFA["Edge Function learnora-ai<br/>new 'chemlab' mode (explain only)"]
  end
  UI <--> INT --> ENG
  ENG -- ExperimentState --> UI
  ENG -- events --> LRN
  LRN --> EFA
  ENG --> IDB --> EFV
  EFV --> DB
  PACK --> SW --> ENG
  ASSETS --> SW --> UI
  AUTH --- DB
```

**Final decisions (each justified in the linked section):**

1. **One codebase.** ChemLab is a lazy-loaded learner workspace at `/learner/chemlab/...` inside the existing React app and the existing Capacitor Android app. It is not a separate app. ([§6](03-architecture.md#6-complete-system-architecture))
2. **The engine is a pure TypeScript library** with deterministic outputs and a seeded random generator for uncertainty. It runs in a Web Worker, in CI and in Deno. ([§7](03-architecture.md#7-scientific-simulation-architecture))
3. **Scientific content lives in Git-reviewed, versioned content packs** (JSON plus TypeScript validators), compiled into a hashed static bundle. Supabase holds the *registry* of published pack versions and review sign-offs, not editable chemistry. Chemistry cannot be changed from an admin screen without review. ([§8](04-science.md#8-chemical-knowledge-and-data-model), [§12](04-science.md#12-scientific-validation-framework))
4. **2D first, 3D second.** The 2D SVG workbench is complete on its own. The React Three Fiber room is an enhancement that loads only on capable devices. Both render the same `ExperimentState`. ([§16](06-experience.md#16-3d-environment-and-ux-specification))
5. **Server replay for assessed work.** Attempts are recorded as action logs, offline if needed. When submitted for assessment, the `chemlab-attempt` Edge Function replays them with the same engine version and stores the verified results. ([§18](07-data-and-security.md#18-supabase-data-model-and-security-design))
6. **Reuse, don't duplicate.** The design uses:
   - existing identity;
   - `learner_competency_evidence`, with the `simulation` evidence type (on branch `claude/stoic-clarke-ko83zo`, not yet live);
   - `misconceptions` and `learner_misconceptions`;
   - `institution_classes`;
   - guardian scopes;
   - the entitlement engine;
   - the `learnora-ai` function.
7. **The AI explains; it never decides.** Diagnoses come from a deterministic error classifier over engine events. AI is optional enrichment, and every hint level has an authored offline fallback. ([§14](05-lab-and-learning.md#14-adaptive-learning-and-recovery-specification), [§15](03-architecture.md#15-ai-tutor-integration-architecture))

---

## The final question

> *How can Learnora deliver an experience that makes access to practical scientific education less dependent on whether a learner's school can afford a fully equipped laboratory?*

Not by building a spectacular 3D room. By making five things true at the same time:

1. **It runs on the phone the learner already has.** The 2D workbench and the engine target a low-end Android device with no 3D requirement. The engine and content pack total a few hundred kilobytes and are cached for offline use ([§17](03-architecture.md#17-mobile-and-offline-architecture), [§22](06-experience.md#22-accessibility-and-performance-strategy)). A learner with intermittent data can download a practical once and complete it offline.
2. **The science is trustworthy enough to learn from.** Every number a learner sees comes from a model with a reference, stated assumptions, a valid range and regression tests ([§12](04-science.md#12-scientific-validation-framework)). Where ChemLab cannot model something, it says so. A learner without a lab gets the *same chemistry* a lab would show, within stated limits, not a cartoon of it.
3. **It teaches the decisions, not just the result.** Learners must choose apparatus, rinse the burette, read the meniscus and decide when the endpoint has been reached, and they live with the consequences of getting it wrong ([§9](05-lab-and-learning.md#9-equipment-and-apparatus-interaction-specification), [§14](05-lab-and-learning.md#14-adaptive-learning-and-recovery-specification)). Those decisions are where practical competence lives, and where under-resourced learners usually get no practice at all.
4. **The adults can see and act on it.** An educator in a school without a lab can assign the practical, see each learner's attempts and the class's most common misconceptions, and mark reports. A guardian can see what was practised ([§20](02-product.md#20-educator-parent-institution-and-administrator-integration)). The evidence joins the same competency record as the rest of Learnora.
5. **It is honest about what it is.** ChemLab records virtual work as simulation evidence. It never claims to satisfy a formal practical requirement on its own; that decision belongs to the education authorities and the school. It complements real practicals and prepares learners for them. Where a school has *some* equipment, ChemLab lets learners rehearse so scarce consumables are not wasted on avoidable errors.

The measure of success is not engagement time. It is whether learners who used ChemLab can plan a valid procedure, take readings correctly, calculate a concentration from their own data and explain their sources of error. [§26](08-delivery.md#26-acceptance-criteria) and [§21](08-delivery.md#21-testing-and-quality-assurance-strategy) define how that is measured.
