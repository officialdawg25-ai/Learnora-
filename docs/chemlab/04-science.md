# Science: knowledge model, validation and hazard governance

## 8. Chemical knowledge and data model

### 8.1 Where scientific content lives, and why

**Decision:** scientific content is authored as versioned files in Git (`content/chemlab/`). It is validated and tested in CI, signed off by named reviewers, and compiled into a hashed **content pack** that the client, CI and the replay Edge Function all load.

| Option | For | Against | Verdict |
|---|---|---|---|
| **A. Git-versioned packs + Supabase release registry** | Every change is a reviewed diff; tests run on the exact data; works offline (static file); the replay function uses the identical bytes; trivial rollback (publish the previous hash) | Authoring needs a developer workflow until an authoring UI exists | **Chosen** |
| B. Supabase tables edited in an admin UI | Non-developers can edit | Chemistry could change without tests; offline needs an export step anyway; replay needs point-in-time snapshots | Rejected for v1. An authoring UI that *writes pull requests* is a Phase 7 option. |
| C. AI-generated inventory and reactions | Fast | Forbidden by the brief and by principle | Rejected |

### 8.2 Content pack layout

```text
content/chemlab/
  pack.json                      # pack id, semver, engineRange, list of files
  references.json                # SourceRef records (citation, URL, accessed date)
  elements.json                  # relative atomic masses (source: IUPAC table, version pinned)
  substances/*.json              # ChemicalSubstance
  reactions/*.json               # ReactionRecord (CI checks atom and charge balance)
  inert-pairs.json               # curated "no reaction" pairs
  models/*.json                  # ScientificModel cards
  equipment/*.json               # Equipment
  compatibility.json             # CompatibilityRule[]
  templates/*.json               # ApparatusTemplate
  hazards/*.json                 # HazardScenario
  experiments/CL-01.json …       # ExperimentDefinition
  hints/CL-01.json …             # HintLadder + recorded demonstrations index
  i18n/<lang>/*.json             # reviewed learner-facing strings only
```

`npm run chemlab:pack` validates everything, computes derived values (for example, molar mass from `elements.json`, which must equal the stated value within 0.01 g/mol), and emits `dist/chemlab/pack.<sha256-12>.json` plus `pack.manifest.json` listing the review status of every item. A pack containing any item whose `review` is not `approved` can be built for staging, but **cannot be published** ([§12.4](#124-release-gates)).

### 8.3 Example records

Numerical property values below are **candidate values**. Before any item is marked `approved`, the scientific reviewer must confirm each one against the cited reference. This rule is what stops this blueprint, or any later author, introducing unsourced numbers.

```json
{
  "id": "oxalic-acid-dihydrate",
  "name": "Oxalic acid dihydrate (ethanedioic acid dihydrate)",
  "formula": "H2C2O4·2H2O",
  "molarMass": { "value": 126.07, "unit": "g/mol" },
  "phaseAt25C": "solid",
  "dissociation": { "kind": "weak_acid", "pKa": [1.25, 4.27] },
  "properties": [
    { "key": "pKa1", "value": 1.25, "conditions": "25 °C, dilute", "source": "ref-pka-table" },
    { "key": "pKa2", "value": 4.27, "conditions": "25 °C, dilute", "source": "ref-pka-table" }
  ],
  "storageCategory": "toxic",
  "hazard": { "ghsPictograms": ["GHS07"], "signalWord": "Warning",
              "schoolUseNote": "Harmful if swallowed or in contact with skin. Wear goggles and gloves; wash hands after use." },
  "allowedContexts": ["school_g12", "analytical"],
  "supportedModels": ["analytical.ph.charge-balance.v1", "stoich.core.v1"],
  "sources": [{ "id": "ref-pka-table", "citation": "To be fixed by reviewer: a standard data handbook, edition and table number" }],
  "review": "draft",
  "version": "0.1.0"
}
```

Published pKa values for oxalic acid differ slightly between sources (pKa₂ is commonly quoted between about 4.1 and 4.3). The reviewer must choose one reference and record it. This matters for the *shape* of the pH curve, not for the endpoint volume, which is stoichiometric. The validation suite tests both facts separately ([§12.3](#123-reference-test-cases)).

```json
{
  "id": "burette-50ml",
  "name": "Burette, 50 mL, class B",
  "category": "measuring",
  "geometry": { "svgRef": "burette-50", "modelRef": "burette_50.glb", "footprintMm": [14, 14], "heightMm": 750 },
  "connectionPoints": [
    { "id": "body", "type": "clamp_grip", "size": "burette-clamp" },
    { "id": "tip", "type": "pours_into", "offsetMm": [0, -370, 0] },
    { "id": "top", "type": "pours_into", "gender": "female", "offsetMm": [0, 370, 0] }
  ],
  "supportedOrientations": ["upright"],
  "measurement": { "quantity": "volume", "resolution": 0.1, "tolerance": 0.1, "unit": "mL", "readingTechnique": "meniscus" },
  "capacity": { "value": 50, "unit": "mL" },
  "material": "borosilicate",
  "safetyRequirements": ["clamp-below-top", "funnel-removed-before-reading"],
  "description": "Delivers a variable, accurately known volume. Read the bottom of the meniscus at eye level, to the nearest 0.05 mL.",
  "version": "0.1.0"
}
```

"Read to the nearest 0.05 mL" is the usual school convention, and the class-B tolerance shown is a candidate value. Both go to the curriculum and scientific reviewers for confirmation.

### 8.4 Context-sensitive inventory

The inventory a learner sees is `pack.substances.filter(s => s.allowedContexts.includes(experiment.level) && experiment.substances.includes(s.id))` in Guided mode. In Free Exploration it is the laboratory's approved list (`labs/<lab>.json`). **No substance is listed only to make the inventory look comprehensive.** The school laboratory list contains only substances used by at least one published experiment or curated reaction.

### 8.5 Dispensing, transfer and disposal

| Interaction | Engine behaviour |
|---|---|
| Spatula / weigh | Mass is added in steps chosen by the learner (coarse or fine). The balance displays at its resolution. The remaining stock decreases. |
| Pipette | A fixed volume within the pipette's tolerance. A technique effect is applied if the learner skipped rinsing with the solution (dilution by residual water). Mouth pipetting is not an available action; the safety lesson covers it. |
| Burette tap | Flow rate depends on tap position (`tap` mode, continuous) or one drop of about 0.05 mL (`dropwise`, a candidate value for the reviewer). |
| Pour | Transfer with a stated loss fraction for "pour without funnel" scenarios. |
| Dispose | Routes: `sink_with_water`, `labelled_waste`, `solid_waste`. Wrong routes trigger an environmental-practice `HazardEvent` (notice level). |

---

## 12. Scientific validation framework

### 12.1 Three modelling levels

| Level | Name | Examples | What the learner sees | Validation required |
|---|---|---|---|---|
| **1** | Deterministic calculation | Molar mass, stoichiometry, dilution, ideal gas, charge-balance pH for defined acid–base systems, calorimetry with stated assumptions, E°cell | Values with uncertainty; "Model: exact calculation under stated assumptions" | Reference cases computed independently, matching within tolerance |
| **2** | Validated scientific model | Empirical rate laws with referenced parameters, Arrhenius temperature dependence, equilibrium with referenced K(T), Ksp precipitation, Nernst | Values plus a "Model" badge that links to assumptions and valid range | Reference cases + comparison with published experimental data where available + range enforcement tests |
| **3** | Educational approximation | Visual bubbling intensity, energy-profile sketch, qualitative colour intensity | Visuals labelled "Illustration, not a measurement"; **never shown as a number** | Educator review + a test asserting no numeric output is derived from it |

### 12.2 Model card (required for every `ScientificModel`)

| Field | Example (`analytical.ph.charge-balance.v1`) |
|---|---|
| Scientific reference | Standard analytical chemistry text, chapter on acid–base equilibria (the reviewer fixes the edition) |
| Description | Solves [H⁺] from the full charge balance for mixtures of up to two weak acids (mono- or diprotic) and strong acid/base, with Kw |
| Assumptions | Ideal solution (activity = concentration); 25 °C; Kw = 1.0 × 10⁻¹⁴; volumes additive; complete mixing |
| Supported conditions | Total analytical concentration 10⁻⁵ to 1 mol/L; 0 ≤ pH ≤ 14 |
| Known limitations | No activity corrections, so it deviates at higher ionic strength; no temperature dependence of Kw or pKa |
| Test cases | `engine/analytical/ph.reference.test.ts` (the cases in §12.3) |
| Expected outputs and tolerance | pH ± 0.01 against the reference solver; equivalence volume ± 0.001 mL |
| Reviewer status | `draft` → `in_review` → `approved` (scientific + curriculum) |
| Version history | Semver. A **minor** version may add cases; any change to a published output is a **major** version and needs re-review. |

### 12.3 Reference test cases

These values were computed for this blueprint with an **independent** reference solver: an exact charge balance solved by bisection, written separately from the engine that will be built (the script is described in [§21](08-delivery.md#21-testing-and-quality-assurance-strategy)). Assumptions: 25 °C, Kw = 1.0 × 10⁻¹⁴, ideal solution. When the engine is built, these become golden tests. A chemist must also confirm them by hand before the model is approved.

**T-AB-1 Strong acid–strong base.** 25.00 mL of 0.100 mol/L HCl titrated with 0.100 mol/L NaOH.

| NaOH added (mL) | 0.00 | 12.50 | 24.00 | 24.90 | 25.00 | 25.10 | 26.00 | 35.00 |
|---|---|---|---|---|---|---|---|---|
| pH | 1.00 | 1.48 | 2.69 | 3.70 | 7.00 | 10.30 | 11.29 | 12.22 |

**T-AB-2 Weak acid–strong base.** 25.00 mL of 0.100 mol/L CH₃COOH (Ka = 1.8 × 10⁻⁵, candidate) with 0.100 mol/L NaOH.

| NaOH added (mL) | 0.00 | 12.50 (half-equivalence) | 25.00 (equivalence) | 26.00 |
|---|---|---|---|---|
| pH | 2.88 | 4.75 (≈ pKa, as expected) | 8.72 | 11.29 |

**T-AB-3 Diprotic standard (the prototype system).** 25.00 mL of 0.0400 mol/L oxalic acid (pKa₁ 1.25, pKa₂ 4.27, candidates) with 0.100 mol/L NaOH. The second equivalence point falls at 20.00 mL.

| NaOH added (mL) | 0.00 | 10.00 (1st equivalence) | 19.00 | 20.00 (2nd equivalence) | 21.00 |
|---|---|---|---|---|---|
| pH | 1.57 | 3.01 | 5.23 | 8.31 | 11.34 |

**Interpretation the engine must reproduce:**
- The second equivalence pH (8.31) lies within the phenolphthalein transition range (about 8.2–10, to be confirmed by the reviewer), so phenolphthalein is a suitable indicator.
- The steep rise between 19.00 and 21.00 mL is what makes a one-drop endpoint possible.
- Methyl orange (transition at roughly pH 3.1–4.4, to be confirmed) would change colour early and give the wrong titre. That is a deliberate, diagnosable learner error (`CL01-E-INDICATOR`).

**T-ST Stoichiometry.**

| Case | Input | Expected |
|---|---|---|
| T-ST-1 | M(H₂C₂O₄·2H₂O) from IUPAC standard atomic masses | 126.07 g/mol (126.06 with the rounded masses used in the reference script; tolerance 0.02) |
| T-ST-2 | Mass to prepare 250.0 mL of 0.0400 mol/L oxalic acid standard | 1.261 g (± 0.001 g) |
| T-ST-3 | c(NaOH) given 25.00 mL of 0.0400 mol/L oxalic acid and a titre of 20.00 mL; ratio 1 : 2 | 0.100 mol/L |
| T-ST-4 | Dilution: 10.00 mL of 0.500 mol/L made up to 250.0 mL | 0.0200 mol/L |
| T-ST-5 | M(NaOH), M(HCl) | 40.00 (39.997), 36.46 g/mol |
| T-ST-6 | Limiting reagent: 0.050 mol Mg + 0.080 mol HCl (Mg + 2HCl) | HCl limiting; 0.010 mol Mg in excess; 0.040 mol H₂ |

**T-GAS, T-EC, T-TH (first-release models).** Expected values follow directly from the governing equation. Each needs a model card and reviewer sign-off before use:
- **T-GAS-1:** Boyle, P₁V₁ = P₂V₂. 100 kPa, 30.0 mL → 150 kPa gives 20.0 mL.
- **T-EC-1:** Zn | Zn²⁺ (1 mol/L) ‖ Cu²⁺ (1 mol/L) | Cu, E°cell = E°(cathode) − E°(anode) = 0.34 − (−0.76) = 1.10 V. Uses the commonly tabulated school values, to be confirmed against the reference table the CAPS data sheet uses.
- **T-TH-1:** Q = mcΔT with m = 50.0 g, c = 4.18 J g⁻¹ K⁻¹, ΔT = 6.0 K gives 1254 J.

**Property-based tests (beyond fixed cases):**
- mass is conserved in every closed-vessel action sequence;
- pH is monotonically non-decreasing as base is added;
- the equivalence volume is invariant to the indicator chosen;
- replaying any recorded log reproduces the same state hash;
- any value outside a model's `validRange` is refused, never extrapolated.

### 12.4 Release gates

| Gate | Requirement | Enforced by |
|---|---|---|
| G1 Schema | Every content file validates; all references resolve | `chemlab:pack` in CI |
| G2 Balance | Every reaction is atom- and charge-balanced | CI |
| G3 Science | Every model's test suite passes within tolerance; golden outputs unchanged unless the model's major version changed | Vitest in CI |
| G4 Determinism | Replay in Node and Deno produces identical hashes for the recorded fixture logs | CI (both runtimes) |
| G5 Review | Every item `approved` by the required roles, with the author never the sole approver: **scientific reviewer** (qualified chemist), **curriculum reviewer** (CAPS Physical Sciences educator), **safety reviewer** for hazards, **accessibility reviewer** for UI-facing experiments | `chemlab_publish_release` refuses otherwise |
| G6 Curriculum | A CAPS mapping marked `verified` has a citation to the official document and page | Reviewer checklist; `awaiting_verification` mappings display "Curriculum link awaiting verification" |
| G7 Visual truth | A Playwright check confirms that displayed numbers equal engine state for scripted scenarios (no UI-side computation) | e2e |

**A visually convincing experiment with an incorrect result fails G3, G4 or G7, and cannot be published.**

### 12.5 Scientific incident process

1. Anyone (learner report button, educator, reviewer) can flag a suspected scientific error. It is recorded in `chemlab_reviews` with kind `incident`.
2. A platform admin can **withdraw** a pack version within minutes by republishing the previous approved hash. Clients pick up the change on their next pack check; attempts already made keep their pack hash for replay but are marked "made with withdrawn content".
3. A fix needs the full review cycle and a new regression test that reproduces the error.

---

## 13. Hazard and safety governance

### 13.1 Purpose and boundary

ChemLab teaches **responsibility and hazard recognition** at school-laboratory level. It does not teach anyone how to cause harm.

**Prohibited content (enforced by review, closed-world design and the AI output filter):**
- recipes, quantities, conditions or sequences for explosive, toxic-gas-generating, incendiary or otherwise dangerous reactions;
- ignition, initiation or detonation conditions;
- operating parameters for reproducing dangerous events;
- energetic materials, precursors or controlled substances in any inventory;
- quantitative depictions of a dangerous event's magnitude (no "blast radius", no gas-volume figures for hazard scenarios);
- graphic injury imagery.

### 13.2 How hazards are simulated safely

- **Scenario catalogue, not physics.** A `HazardScenario` is a curated record triggered by a *pattern of learner behaviour* (an action or configuration), not by open chemical combination. Because the reaction engine is closed-world, learners cannot "discover" a dangerous combination: unknown combinations return `NotModelled`.
- **Consequences are educational and abstract.** For example: "The flask cracked from uneven heating. The experiment is stopped." The visual is a simple crack decal, and the spill is a stylised overlay.
- **Every event answers five questions:** what happened; which safety principle was violated; why the consequence occurred; what should have been considered; how to recognise similar hazards in future. These map to the `HazardEvent` fields `what`, `principle`, `why`, `shouldHave` and `recognise`.

```ts
export interface HazardScenario {
  id: Id; title: string;
  trigger: { kind: 'action' | 'configuration' | 'omission'; pattern: string };   // DSL over state, e.g. "heat(vessel) && vessel.closed"
  severity: 'notice' | 'warning' | 'stop';
  consequence: { visual: 'crack' | 'spill' | 'splash' | 'steam' | 'overflow' | 'none'; stateEffect: 'stop' | 'contaminate' | 'damage_item' | 'none' };
  principle: string; what: string; why: string; shouldHave: string; recognise: string;
  emergencyProcedure?: Id;          // links to a simulated procedure (eyewash, spill kit, report to teacher)
  levels: LabContext[]; review: ReviewStatus; reviewers: string[];
}
```

### 13.3 Initial scenario catalogue (school laboratory)

| ID | Trigger (behaviour) | Severity | Principle taught |
|---|---|---|---|
| HZ-PPE-1 | Handling a corrosive or harmful substance without goggles | warning (then splash consequence on the next dispense) | Eye protection before handling corrosives |
| HZ-GLASS-1 | Burette placed upright without a clamp; then a dispense action | stop (falls, breaks) | Secure tall glassware |
| HZ-GLASS-2 | Heating soda-glass (non-borosilicate) vessel or uneven heating of thick glass | stop (crack) | Use heat-resistant glassware; heat gently and evenly |
| HZ-PRESS-1 | Heating a stoppered or closed vessel | stop, *before* any event, with a pressure warning | Never heat a closed system |
| HZ-FILL-1 | Filling the burette above eye level with the funnel left in during reading | notice | Fill below eye level; remove the funnel before reading |
| HZ-SPILL-1 | Pouring without a funnel into a narrow neck | notice (spill; amount lost recorded) | Controlled transfer |
| HZ-WASTE-1 | Silver nitrate or other heavy-metal solution sent to the sink | notice | Correct disposal; environmental responsibility |
| HZ-TASTE-1 | Learner attempts "smell directly" on a gas-forming reaction | notice + wafting demonstration | Waft, never inhale directly |
| HZ-HOT-1 | Picking up a recently heated vessel without tongs | warning | Hot glass looks like cold glass |
| HZ-SPILL-2 | Spill of an acid or base on the bench | notice → spill-kit procedure | Spill response; inform the teacher |

**Emergency awareness module (non-simulated knowledge check):** the locations of the eyewash, safety shower, fire blanket and spill kit in the virtual lab; "report every incident to the teacher". This appears in the Safety Review step of every practical.

### 13.4 AI and safety

- The `chemlab` mode system prompt forbids the prohibited content, and the output filter blocks unknown numbers and formulae ([§15.2](03-architecture.md#152-request-contract-new-chemlab-mode-in-learnora-ai)).
- Requests that seek hazardous procedures are answered with a fixed safety message, and the event is logged in `ai_activity`. **A learner is not reported to anyone automatically** on the basis of a single question. Patterns are reviewed only under the existing safeguarding process.
- Hazard scenarios need a safety reviewer's approval (G5). New scenarios come from educator feedback, not from AI generation.
