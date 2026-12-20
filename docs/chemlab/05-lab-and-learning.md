# Laboratory, experiments, curriculum and adaptive learning

## 9. Equipment and apparatus interaction specification

### 9.1 Interaction model

| Interaction | Pointer / touch | Keyboard / switch | Engine action |
|---|---|---|---|
| Select | Tap or click an item | Tab / arrow to focus, Enter | none (UI state) |
| Pick up and move | Drag; while dragging, valid drop zones and **candidate** connection points highlight | Enter to pick up, arrows to move between bench slots, Enter to place | `place` |
| Rotate | Rotate handle (only if `supportedOrientations.length > 1`) | R | `place` with orientation |
| Connect | Drop a connection point onto a highlighted compatible point, or tap point A then point B | "Connect…" menu lists only compatible targets | `connect` (the engine validates; it may refuse with a reason) |
| Inspect | Long-press or the info button | I | none; shows the `Equipment` record and current readings |
| Open drawer or cabinet | Tap the drawer (3D) or the tray tab (2D) | Tray shortcuts 1–4 | none |
| Dispense / transfer | Tilt gesture (3D) or a dispense control with an amount stepper (2D) | Dispense dialog | `dispense` |
| Operate an instrument | Burette tap: press-and-hold with a speed slider; "one drop" button. Balance: tare. Thermometer: read. | Same controls, focusable | `dispense` / `set_instrument` / `read` |
| Read | Opens the close-up (meniscus at eye level, with a parallax slider that teaches eye-level reading) | Same | `read` → learner then `record`s a value |

**Snap preview is cosmetic. Only the engine decides.** The interaction layer may highlight candidate points by type (cheap), but a connection exists only after `connect` returns without a `refused` event.

### 9.2 Apparatus validation algorithm

```text
validate(state, template):
  findings = []
  roleAssignment = assignRoles(state.bench, template.roles)        // bipartite match: item ∈ acceptableItems
  for role in template.roles where role.required and role unassigned:
      findings += {code:'missing-role', roles:[role.role], revealLevel: 2, learnerMessage: "Something is missing that " + role.why}
  for item on bench whose role is unassigned and item is in template's "wrong-choice" list:
      findings += {code:'unsuitable-item', revealLevel: 2}          // e.g. measuring cylinder in place of the burette
  for rel in template.relations:
      if not connected(roleAssignment[rel.roleA], roleAssignment[rel.roleB], rel.type):
          findings += {code:'not-connected', roles:[rel.roleA, rel.roleB], revealLevel: 3}
  for f in template.forbidden where evaluate(f.condition, state):
      findings += {code:f.findingCode, severity:'unsafe', revealLevel: 1}   // safety findings are always shown
  return findings
```

`revealLevel` controls what the learner sees at each intervention level:
- **Level 1–2:** "The setup cannot yet deliver an accurately known volume of titrant."
- **Level 3:** "Which item measures a variable volume to 0.05 mL?"
- **Level 4:** points to the role slot.

The full answer (the named item in the named position) appears only at level 5 (demonstration) or after the learner asks for it explicitly, and asking is recorded as assisted.

### 9.3 Example: titration apparatus template

```json
{
  "id": "tpl-acid-base-titration",
  "roles": [
    { "role": "titrant-delivery", "acceptableItems": ["burette-50ml"], "required": true, "why": "delivers a variable, accurately known volume" },
    { "role": "support", "acceptableItems": ["retort-stand"], "required": true, "why": "holds the burette vertical and stable" },
    { "role": "holder", "acceptableItems": ["burette-clamp"], "required": true, "why": "grips the burette without crushing it" },
    { "role": "analyte-vessel", "acceptableItems": ["conical-flask-250ml"], "required": true, "why": "can be swirled without splashing" },
    { "role": "aliquot", "acceptableItems": ["pipette-25ml"], "required": true, "why": "transfers a fixed, accurately known volume" },
    { "role": "contrast", "acceptableItems": ["white-tile"], "required": false, "why": "makes a faint colour change visible" }
  ],
  "relations": [
    { "roleA": "holder", "roleB": "support", "type": "boss_rod" },
    { "roleA": "titrant-delivery", "roleB": "holder", "type": "clamp_grip" },
    { "roleA": "titrant-delivery", "roleB": "analyte-vessel", "type": "pours_into" }
  ],
  "forbidden": [
    { "condition": "item('burette-50ml').connectedTo('burette-clamp') == false && phase == 'Running'", "findingCode": "HZ-GLASS-1" }
  ],
  "wrongChoices": { "titrant-delivery": ["measuring-cylinder-50ml", "beaker-100ml"], "analyte-vessel": ["beaker-250ml"] }
}
```

The beaker in place of a conical flask is a finding (splash risk when swirling), not a hard refusal. Learners are allowed to make that mistake and see its consequences (`CL01-E-SWIRL-LOSS`).

### 9.4 Equipment catalogue for the first release

Retort stand, boss head, burette clamp, burette 50 mL, volumetric pipette 25 mL, pipette filler, conical flask 250 mL, beakers (100 and 250 mL), volumetric flask 250 mL, funnel, wash bottle, white tile, measuring cylinders (10, 50 and 100 mL), electronic balance (0.01 g), spatula, weighing boat, thermometer (−10 to 110 °C), Bunsen burner or hotplate (the hotplate is preferred in the school laboratory), tripod and gauze, test tubes and rack, droppers, filter funnel and paper, evaporating basin, chromatography paper and tank, gas syringe 100 mL, stopwatch, salt bridge, voltmeter, electrodes (Zn and Cu), connecting leads, goggles, gloves, lab coat, waste containers, spill kit and eyewash (safety stations).

Each item is one `Equipment` record with a 2D SVG and an optional low-poly glTF ([§16](06-experience.md#16-3d-environment-and-ux-specification)).

---

## 10. Experiment framework specification

### 10.1 Lifecycle and what each step produces

| # | Step | Learner does | System records | Can be skipped in Explore? |
|---|---|---|---|---|
| 1 | Selection | Chooses an experiment (or opens an assignment) | Attempt created, seed issued | n/a |
| 2 | Briefing | Reads the aim, objectives and curriculum link | none | yes |
| 3 | Knowledge preparation | 2–4 prerequisite check items (existing diagnostic item format) | `diagnostic` evidence | yes |
| 4 | Safety review | Identifies the hazards of the listed substances; chooses PPE; locates the safety stations | Safety competence events | **no** (shortened) |
| 5 | Equipment collection | Picks items from the catalogue; nothing is pre-filled in Guided mode | Selection events → apparatus-selection errors | yes |
| 6 | Apparatus assembly | Connects items | Connect events, apparatus findings | yes |
| 7 | Preparation | Rinses glassware, fills, sets zero, prepares solutions | Technique effects | yes |
| 8 | Execution | Performs actions | Engine events | n/a |
| 9 | Observation | Writes observations in their own words | `Observation(author:'learner')` | yes |
| 10 | Measurement | Reads instruments in close-up | `read` events | n/a |
| 11 | Data recording | Enters values in the results table | `record` actions (three-value model) | n/a |
| 12 | Analysis | Calculations step by step; graphs from their own data | Calculation checks | yes |
| 13 | Interpretation | Answers the guided interpretation prompts | Free text | yes |
| 14 | Laboratory report | Report builder | `ExperimentReport` | yes |
| 15 | Assessment | Auto-checked criteria + educator rubric | `AssessmentResult` | n/a |
| 16 | Reflection | 30-second reflection (the 2.0 blueprint's L-30) | Private text | yes |
| 17 | Independent reassessment | A transfer item (new numbers or context) at least one day later, via the existing spaced-retrieval plan | `transfer` evidence | n/a |

**Repeats and comparison:** each attempt is independent, with a new seed, so measured values differ realistically. The *Attempts* view overlays attempts: titres, concordance, error codes over time.

### 10.2 Notebook rules

- Sections: objectives, hypothesis, variables (independent, dependent, controlled), apparatus (auto-filled from state, editable labels only), procedure (the learner's own steps), observations, raw measurements, calculations, graphs, results, conclusion, error sources, safety reflection.
- **Raw data is immutable.** `record` actions are append-only. A correction is a new record with `corrects: <measurementId>` and a reason. The report shows both, labelled "original" and "corrected", and never hides the original.
- Interpreted data (means, concordant titres) is computed by the engine from the learner's recorded data and labelled as derived.

### 10.3 Example experiment definition (abridged)

```json
{
  "id": "CL-01", "version": "0.1.0",
  "title": "Standardising a sodium hydroxide solution with oxalic acid",
  "level": "school_g12",
  "curriculum": { "framework": "CAPS", "grade": 12, "term": 2, "topic": "Acids and bases",
                  "reference": "CAPS FET Physical Sciences: prescribed practical, Grade 12 Term 2 (page to be confirmed)",
                  "verification": "awaiting_verification",
                  "competencyCodes": ["PS12-AB-TITRATION", "PS12-AB-STOICH", "PS-PRAC-MEASURE", "PS-PRAC-SAFETY"] },
  "objectives": [
    "Prepare a standard solution of oxalic acid of known concentration",
    "Use a titration to determine the concentration of a sodium hydroxide solution",
    "Choose a suitable indicator and justify the choice",
    "Identify sources of error and their effect on the result"
  ],
  "substances": [
    { "id": "oxalic-acid-dihydrate", "amountAvailable": { "value": 10, "unit": "g" } },
    { "id": "naoh-aq-unknown", "concentration": { "value": 0.1, "unit": "mol/L" }, "amountAvailable": { "value": 500, "unit": "mL" } },
    { "id": "phenolphthalein-ind" }, { "id": "methyl-orange-ind" }, { "id": "bromothymol-blue-ind" },
    { "id": "distilled-water" }
  ],
  "apparatusTemplate": "tpl-acid-base-titration",
  "variables": [
    { "id": "naoh-conc", "label": "Concentration of NaOH (unknown to learner)", "kind": "dependent" },
    { "id": "indicator", "label": "Indicator", "kind": "controlled" }
  ],
  "models": ["stoich.core.v1", "analytical.ph.charge-balance.v1", "analytical.indicator.v1", "uncertainty.volumetric.v1"],
  "hazards": ["HZ-PPE-1", "HZ-GLASS-1", "HZ-FILL-1", "HZ-SPILL-2"],
  "dataRequirements": [
    { "id": "mass-oxalic", "label": "Mass of oxalic acid", "quantity": "mass" },
    { "id": "titre", "label": "Titre", "quantity": "volume", "repeats": 3, "concordanceTolerance": 0.10 }
  ],
  "calculations": [
    { "id": "c-oxalic", "description": "Concentration of the oxalic acid standard", "checkedBy": "stoich.core.v1" },
    { "id": "n-oxalic", "description": "Moles of oxalic acid in the aliquot", "checkedBy": "stoich.core.v1" },
    { "id": "c-naoh", "description": "Concentration of NaOH using the 1:2 mole ratio", "checkedBy": "stoich.core.v1" }
  ],
  "offlineCapable": true,
  "review": "draft"
}
```

The true NaOH concentration is drawn per attempt from a reviewed range (e.g. 0.090–0.110 mol/L) using the seed, so learners cannot copy each other's answer. The concordance tolerance of 0.10 mL is a candidate value for the curriculum reviewer to confirm.

---

## 11. Initial CAPS experiment catalogue

**Verification status.** I could not reach the official DBE CAPS document from this session (the host is blocked; see [§2.6](01-audit.md#26-what-i-could-not-inspect-blocked)). The mappings below are **candidates** drawn from search results that quote the CAPS FET Physical Sciences document, from CAPS-aligned teacher guides, and from the RADMASTE learner guides. Search results also disagreed about the number of formal practicals per year. **Every row is AWAITING VERIFICATION** and must be checked against the official document by the curriculum reviewer before it is shown to learners as a CAPS link. No NSC examination links are given.

Candidate sources (to be checked):
- [DBE CAPS FET Physical Sciences (official PDF)](https://www.education.gov.za/Portals/0/CD/National%20Curriculum%20Statements%20and%20Vocational/CAPS%20FET%20%20PHYSICAL%20SCIENCE%20WEB.pdf)
- [Mirror of the same document](https://sahistory.org.za/sites/default/files/archive-files/caps_fet_physical_science_web.pdf)
- RADMASTE CAPS Chemistry learner guides for [Grade 10](https://www.radmaste.org.za/docs/RADMASTE_CAPS_Grade-10_Chemistry-Learner-Guide.pdf), [Grade 11](https://www.radmaste.org.za/docs/RADMASTE_CAPS_Grade-11_Chemistry-Learner-Guide.pdf) and [Grade 12](https://www.radmaste.org.za/docs/RADMASTE_CAPS_Grade-12_Chemistry-Learner-Guide.pdf)
- [Siyavula Grade 12 Physical Sciences teacher guide](https://www.siyavula.com/downloads/books/science/Gr12_PhysicalSciences_Teacher_Eng.pdf)

| ID | Experiment | Candidate grade / term / topic | Candidate CAPS status | Main models (level) | Key equipment | Approved substances (school-level) | Calculations | Expected observations |
|---|---|---|---|---|---|---|---|---|
| **CL-01** | Standardising NaOH with oxalic acid (**prototype**) | Gr 12, Term 2, Acids and bases | Prescribed formal practical (per search snippets) | Stoichiometry (1), charge-balance pH (1), indicator (1), volumetric uncertainty (1) | Burette, pipette, volumetric flask, balance, stand and clamp, conical flask, tile | Oxalic acid dihydrate, NaOH(aq) about 0.1 mol/L, phenolphthalein, methyl orange, bromothymol blue, distilled water | c of standard; n in aliquot; c(NaOH) via 1 : 2 | Colourless → persistent pale pink at endpoint (phenolphthalein) |
| **CL-02** | Ethanoic acid content of vinegar | Gr 12, Acids and bases | Listed as an alternative / informal titration (per search snippets) | Same as CL-01 + dilution (1) | Same + volumetric flask for dilution | Vinegar (modelled as ethanoic acid of reviewed range), standard NaOH, phenolphthalein | Dilution factor; % m/v ethanoic acid | Same endpoint behaviour |
| **CL-03** | Factors affecting reaction rate | Gr 12, Rates of reaction | Recommended / informal practical (to verify) | Empirical rate law + Arrhenius (2); gas volume (1) | Conical flask, gas syringe or inverted cylinder, stopwatch, balance, thermometer | CaCO₃ (chips vs powder), dilute HCl at reviewed concentrations | Average rate from the gas-volume graph; comparison across variables | Effervescence; faster gas production with higher concentration, temperature or surface area |
| **CL-04** | Heating and cooling curve of water | Gr 10, Term 1, Matter and materials | Prescribed formal practical (per search snippets) | Heat balance with latent heat (1); heat loss coefficient (2) | Beaker, thermometer, hotplate, stopwatch | Water, ice | Reading plateaus; interpreting phase changes | Temperature plateaus at melting and boiling points |
| **CL-05** | Separating mixtures: filtration, evaporation, paper chromatography | Gr 10, Matter and materials | Informal practical (to verify) | Solubility rules (2); chromatography Rf values from reviewed data (2/3, labelled) | Filter funnel and paper, evaporating basin, chromatography paper and tank | Sand + NaCl + water; food dyes (Rf values from reviewed data only) | Mass recovered, percentage recovery; Rf | Residue and filtrate; crystals; separated dye spots |
| **CL-06** | Precipitation reactions and ion tests; conservation of mass | Gr 10, Reactions in aqueous solution | Informal practical (to verify) | Curated precipitation records + Ksp (2); mass balance (1) | Test tubes, droppers, balance, conical flask with stopper | AgNO₃(aq), NaCl(aq), KBr(aq), BaCl₂(aq), Na₂SO₄(aq), dilute HNO₃ | Total mass before and after in a closed system | White and cream precipitates; constant total mass |
| **CL-07** | Boyle's law | Gr 11, Ideal gases | Prescribed or recommended (search snippets conflict) | Ideal gas (1) | Gas syringe with pressure gauge (Boyle's apparatus), clamp | Air (no reagents) | P vs 1/V graph; constant k | Inverse relationship; straight line for P vs 1/V |
| **CL-08** | Galvanic cell (Zn–Cu) | Gr 12, Electrochemistry | Recommended / informal (to verify) | E°cell (1); Nernst (2) | Beakers, salt bridge, Zn and Cu electrodes, voltmeter, leads | ZnSO₄(aq), CuSO₄(aq), KNO₃ salt bridge | E°cell from the table; compare with the measured value | About 1.1 V under standard conditions; Cu deposits on the cathode and Zn dissolves over time |

**Order of delivery:** CL-01 (prototype) → CL-04 → CL-06 → CL-07 → CL-02 → CL-08 → CL-03 → CL-05. The order follows model readiness and validation cost, not visual appeal. Each experiment needs: the definition, apparatus template, model cards with tests, an error-code catalogue with detectors, a hint ladder, a recorded level-5 demonstration, a rubric and reviewer sign-off.

### 11.1 Learning pathway integration

```mermaid
flowchart LR
  L["CAPS lesson<br/>(lessons, existing)"] --> C["Concept explanation<br/>(lesson content / tutor)"]
  C --> V["Dynamic visualisation<br/>(L-02 widget, e.g. titration curve)"]
  V --> P["ChemLab practical<br/>(lesson_type='interactive' → CL-xx)"]
  P --> R["Laboratory report"]
  R --> A["Topic assessment<br/>(assessments, existing)"]
  A --> PP["Related past-paper practice<br/>(2.0 blueprint §11.2: BLOCKED on content licensing)"]
  PP --> RV["Personalised revision<br/>(study_focus / recovery path, existing + branch)"]
```

Progress is preserved because every step is an existing Learnora object keyed to the learner. The ChemLab step stores `lesson_id` on the attempt so the player can resume and return. Past-paper practice stays BLOCKED until the content-licensing decision is made in the 2.0 blueprint (its decision D1). ChemLab does not link to DBE papers until then.

---

## 14. Adaptive learning and recovery specification

### 14.1 Error taxonomy and detectors (CL-01 examples)

Each `ErrorCode` has a **detector**: a deterministic function over the action log and state. Detectors are unit-tested with fixture logs.

| Code | Category | Detector (simplified) | Linked misconception (examples for `misconceptions`) |
|---|---|---|---|
| CL01-E-CYLINDER | apparatus_selection | Measuring cylinder used as the titrant delivery or aliquot role | "Any graduated vessel is accurate enough" |
| CL01-E-UNCLAMPED | apparatus_assembly / safety | Burette not `clamp_grip`-connected when the first dispense happens | none (safety) |
| CL01-E-RINSE-WATER | procedural_sequence | Burette last rinsed with water (not NaOH) before filling → dilution effect | "Rinsing with water always makes glassware cleaner for the measurement" |
| CL01-E-FLASK-RINSE | procedural_sequence | Conical flask rinsed with oxalic acid (adds extra analyte) | "Every vessel should be rinsed with the solution it will hold" |
| CL01-E-PARALLAX | measurement | `read` with abs(viewAngleDeg) > 5 and the recorded value matches the parallax-shifted display | "It doesn't matter where you look from" |
| CL01-E-MENISCUS | measurement | Recorded value matches the top of the meniscus | "Read the top of the liquid" |
| CL01-E-RESOLUTION | measurement | Recorded to 0.1 or 1 mL instead of 0.05 mL | Precision convention |
| CL01-E-OVERSHOOT | endpoint | Dispensed beyond the endpoint by more than 0.20 mL in `tap` mode near the endpoint | "The endpoint is when it turns dark pink" |
| CL01-E-INDICATOR | endpoint / conceptual | Methyl orange chosen; titre is early | "Any indicator works for any titration" |
| CL01-E-RATIO | calculation | c(NaOH) consistent with a 1 : 1 ratio, i.e. half the correct value | "Acid and base always react 1 : 1" |
| CL01-E-UNITS | calculation | Value consistent with mL not converted to L (×1000) | Unit conversion |
| CL01-E-CONCORDANCE | reasoning | Mean includes the rough titre or non-concordant titres | "Average everything" |
| CL01-E-SWIRL-LOSS | apparatus_selection | Beaker used and splash loss occurred | none |
| CL01-E-TECH | technical | A simulation fault (engine `refused` with an internal reason) | n/a: reported to the team, never attributed to the learner |

**Detector design rule.** A calculation detector compares the learner's answer with *systematic transformations* of the correct calculation applied to the learner's own data (wrong ratio, missing ×1000, used a rough titre). An error is diagnosed only when one transformation explains the answer within tolerance; otherwise the result is "calculation error, cause unclear". This is how ChemLab avoids inventing a diagnosis.

### 14.2 Diagnosis confidence

| Confidence | Rule |
|---|---|
| low | One occurrence, or the detector match is ambiguous (two transformations fit) |
| medium | Two occurrences in the attempt, or one occurrence plus a matching learner explanation |
| high | Repeated across two or more attempts, or confirmed by the learner's explanation and a follow-up probe item |

`learner_misconceptions` is written **only at medium confidence or above**, and is marked resolved after two later independent attempts without the error. A single wrong answer never creates a misconception record (brief §10.2).

### 14.3 Six-level intervention ladder

| Level | Name | Content | Source | Entry condition |
|---|---|---|---|---|
| 1 | Independent discovery | Nothing; the learner works | n/a | Default |
| 2 | Observation | "What do you notice about your three titres?" | Authored (AI may rephrase) | Detector fires, low confidence, or the learner taps "Help" |
| 3 | Conceptual hint | The relevant principle, e.g. "Water left in the burette changes the concentration of what you're delivering." | Authored (AI may rephrase) | Repeat of the same code, or the learner asks again |
| 4 | Guided investigation | Directs attention: opens the burette close-up and the rinse history | Authored + UI action | Level 3 did not resolve it in the next relevant action |
| 5 | Similar worked demonstration | A short recorded demonstration on a *related* case (e.g. rinsing a pipette in a different context). It does not complete the learner's task. | Pre-recorded engine replay (offline) | Learner request, or persistent at level 4 |
| 6 | Independent reassessment | Return to the original challenge; later, a transfer item | Engine + item bank | After levels 3–5 |

**Rules:**
- **Do not force the ladder.** If the learner corrects the error after level 2, the ladder ends. A learner who explains the principle correctly in free text skips to level 6.
- **Hint policy per assignment:** `full` (all levels), `limited` (levels 1–3 only), `none` (assessed mode: level 1 only; findings shown after submission).
- **Independence is recorded:** max hint level and AI use feed `assisted` on evidence. Assisted evidence still counts, but it raises mastery certainty more slowly, as defined by the existing rules-v2 on the branch.

### 14.4 What the learner and educator see

For each diagnosed error, the learner sees:
- what they did (facts from the log);
- what they observed or calculated;
- what the model predicted;
- the likely misunderstanding, phrased as a possibility ("It looks like…");
- a "That's not what I was thinking" button that opens a free-text explanation.

The educator sees the same, plus confidence and occurrence counts. Neither view uses labels about the learner.

### 14.5 Learning progress dimensions

| Dimension | Evidence | Stored as |
|---|---|---|
| Concept mastery | Calculation and interpretation correctness; explanations | `simulation` / `explanation` evidence on concept competencies |
| Practical competence | Procedure free of errors in the procedural and endpoint categories | `simulation` evidence on `PS-PRAC-*` competencies |
| Apparatus knowledge | Selection and assembly without findings | same |
| Measurement competence | Reading errors per attempt; recorded vs displayed | same |
| Scientific reasoning | Concordance handling, error-source analysis quality (rubric) | same + educator marks |
| Safety competence | Safety review items; hazard events per attempt | same |
| Independent completion | Max hint level, AI used | `assisted` flag |
| Improvement across attempts | Error codes over attempts | Derived view |
| Retention | Reassessment item after ≥ 1 day | `retrieval` evidence |
| Transfer | Unseen-context item | `transfer` evidence |

Clicks, time and repeats are not rewarded. A tenth attempt with the same errors produces no "progress".
