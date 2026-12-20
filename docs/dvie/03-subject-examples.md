# Deliverables 4 and 5 (simulations) — Subject-specific visual learning examples and simulation architecture

> **Re-based 20 Dec 2026.** Read [07-blueprint-alignment.md](./07-blueprint-alignment.md) first: it overrides this document where they disagree (schema reuse of the live intelligence foundation, Grade 10–11 Maths pilot widgets, delivery inside the blueprint phases).

> **Curriculum alignment status: UNVERIFIED.** The grade and topic placements below come from working knowledge of CAPS. The DBE site could not be reached from this session (see Deliverable 8). A curriculum specialist must confirm every objective against the current CAPS document and page before a template is marked `approved`. Until then each mapping carries `alignment_status = 'proposed'`.

## A. Simulation architecture (Deliverable 5)

Each simulation module has five parts, kept strictly separate:

| Part | Contract | Notes |
|---|---|---|
| `model.ts` | `init(params) → state`, `step(state, dt, inputs) → state`, plus analytic helpers where available | Pure, no DOM, unit-tested. Same code runs in CI, the server Verifier and the browser |
| `view.tsx` | `render(state, theme, tier)` | Canvas or SVG; reads state only |
| `controls.tsx` | Parameter inputs bound to `param_schema` | Every control changes model inputs. A control that does nothing fails the registry linter |
| `describe.ts` | `describe(state) → string` | Live text for screen readers and the "What is happening?" caption |
| `fallback.tsx` | Static or stepped equivalent | Used for low tier, reduced data, or reduced-motion preference |

**Time.** Fixed timestep (1/120 s), with an accumulator decoupled from the frame rate, so results are identical on fast and slow phones. Pause, step-forward, replay and scrub all work because state is deterministic for a given seed and inputs.

**Device tiers.** `T0` (static), `T1` (low-end Android: Canvas at ≤30 fps, DPR capped at 1.5), `T2` (full). Detected from `navigator.hardwareConcurrency`, `deviceMemory`, a short frame-time probe and Data Saver, and overridable by the learner.

### Simulation catalogue (Part 3 of the brief), first-wave priority

| Subject | Simulation | Model | Priority |
|---|---|---|---|
| Physics | Newton's laws cart and free-body diagram | Piecewise analytic kinematics with static/kinetic friction | P1 |
| Physics | DC circuit builder | Modified nodal analysis (linear resistive networks, ideal and internal-resistance sources) | P3 |
| Physics | Waves (transverse/longitudinal) | y = A·sin(kx − ωt); v = fλ | P3 |
| Physics | Ray optics (reflection, refraction, lenses) | Snell's law, thin-lens equation | P4 |
| Maths | Equation balance | Symbolic linear expressions with exact rational arithmetic | P1 |
| Maths | Function transformer | Parametric families (linear, quadratic, hyperbola, exponential, trig) with intercepts and turning points computed exactly | P3 |
| Maths | Dynamic geometry (Euclidean, circle theorems) | Coordinate geometry, measured angles | P3 |
| Maths | Statistics explorer | Mean, median, mode, quartiles, box plot, histogram from editable data | P3 |
| Maths | Calculus (Grade 12: gradient at a point, tangent, first principles) | Secant → tangent limit, numerically and symbolically | P4 |
| Chemistry | Atom builder + orbital box diagrams | Reviewed configuration table, Z ≤ 20 first | P3 |
| Chemistry | Equation balancer (particle model) | Integer null-space | P3 |
| Chemistry | Bonding / molecular shape (VSEPR) | 3D with a 2D fallback | P4 |
| Life Sciences | Cell explorer | Reviewed SVG asset with layers | P3 |
| Life Sciences | Photosynthesis process + limiting factors | Process animation + qualitative rate model | P3 |
| Life Sciences | Genetics (monohybrid/dihybrid crosses) | Punnett-square combinatorics | P4 |
| Geography | River profile / cross-section, plate boundaries, synoptic chart reader | Vector diagrams; reviewed data | P4 |

## B. Eight worked examples

Each example follows the same template: Objective → Misconception → Representation → Why → Interaction → Assessment → Adaptation.

---

### 1. Newton's First Law

- **Objective (proposed: Grade 11 Physical Sciences, Mechanics, Newton's Laws):** State Newton's First Law and use it to explain that an object stays at rest, or moves at constant velocity, unless a non-zero resultant (net) force acts on it. Identify the forces on an object and decide whether they are balanced.
- **Misconceptions:**
  - M1 "A moving object needs a continuous force to keep moving."
  - M2 "An object at rest has no forces acting on it."
  - M3 "An object stops because its force runs out."
- **Representation:** `sim.newton1.cart`. A chained spec of B → C → D → H → I:
  1. *At rest.* A block on a horizontal surface. Weight **w** (down) and normal force **N** (up) are drawn to scale with equal length, labelled with magnitudes (e.g. 19.6 N for 2 kg). The resultant shows **F_net = 0 N**, velocity **0 m·s⁻¹**. This addresses M2.
  2. *Push.* An applied force **F_app** appears. With friction on, friction **f** opposes it. The resultant arrow appears and the acceleration readout uses **a = F_net/m**.
  3. *Accelerate.* A velocity–time graph builds live beside the scene.
  4. *Push stops: comparison (H).* Synchronised panels. Frictionless: no horizontal force, so the v–t line is flat (constant velocity). Realistic: friction is the only horizontal force, so it is unbalanced and the block decelerates to rest. The caption states: *"The block slows down **because** friction is an unbalanced force — not because the push 'ran out'."* This addresses M1 and M3 and is consistent with the law.
  5. *Retrieval (I).* Blank free-body diagram for "block sliding at constant velocity on a frictionless surface". The learner places arrows.
- **Why this representation:** The concept is `causal_dynamic` + `contrastive`. A still image cannot show that velocity stays constant once the force is gone. A v–t graph tied to the motion links the concept to the exam representation.
- **Interaction:**
  - sliders for mass (0.5–10 kg), push force (0–50 N), push duration, surface (frictionless / μk 0.05–0.5, μs ≥ μk)
  - pause, step, scrub, replay
  - tap any arrow for its name, magnitude and cause
  - **predict-then-observe**: before releasing, the learner predicts "speeds up / constant / slows down" for each panel
- **Assessment:**
  - prediction accuracy (logged)
  - two transfer items without the visual: "A puck slides on ice at constant velocity. Which statement about the forces is correct?" and a hockey or car-seatbelt explanation question
  - an `fbd_construct` item, marked against the model
- **Adaptation:**
  - If M1 persists (wrong prediction on the frictionless panel), the next step is a Mode H contrast with "remove friction gradually" (μ → 0 slider): the learner sees deceleration shrink toward zero.
  - If it persists again: a real-world clip (air-hockey table) with programmatic overlays.
  - If the learner succeeds twice: support fades. Show the scenario with no arrows and ask the learner to draw them.

---

### 2. Linear equations

- **Objective (proposed: Senior Phase Mathematics Grade 8–9, Algebraic equations; revisited in Grade 10):** Solve linear equations by applying the same inverse operation to both sides, and check solutions by substitution.
- **Misconceptions:**
  - "Move it across and change the sign" applied mechanically, causing sign errors.
  - An operation applied to one side only.
  - "=" read as "the answer comes next" (operational, not relational, meaning).
- **Representation:** `sim.algebra.balance`. A balance scale plus algebra tiles (x-tiles, unit tiles, and negative tiles shown in a distinct colour *and* pattern, so colour is not the only cue). This is paired with the symbolic equation, which updates line by line.
- **Why:** The concept is `procedural` + `relational_quantitative`. The balance makes "equality is preserved" physical, and the paired symbolic line stops the visual becoming a crutch.
- **Interaction:**
  - The learner chooses an operation ("subtract 3", "divide by 2"). The system **only allows operations applied to both sides**; trying one side tips the scale and shows a message.
  - Zero pairs (x and −x) can be removed.
  - Each step writes the next symbolic line.
  - Exact rational arithmetic, so no floating-point display errors.
- **Assessment:**
  - three items without tiles (increasing difficulty, including variables on both sides and fractions)
  - one "find the error" item showing a worked solution with a one-side operation
  - substitution check required
- **Adaptation:** written explanation → balance tiles → learner-driven tiles → real-world context (e.g. taxi fare = R12 + R8 per km) → solve unaided. Tiles fade once two consecutive unaided items are correct.

---

### 3. Photosynthesis

- **Objective (proposed: Grade 11 Life Sciences, Energy transformations; foundations in Natural Sciences Grade 7–9):** Describe photosynthesis as the process in which light energy is used to convert carbon dioxide and water into glucose and oxygen in chloroplasts. Explain the effect of limiting factors.
- **Misconceptions:**
  - Plants get their food or mass from the soil.
  - Plants do not respire.
  - Oxygen comes from carbon dioxide.
- **Representation:**
  - `diag.bio.chloroplast` (reviewed SVG, B)
  - `anim.bio.photosynthesis_io` (C): inputs and outputs, with a **mass ledger** showing that most added biomass carbon comes from CO₂ in the air
  - `sim.bio.limiting_factors` (D): rate vs light intensity, CO₂ and temperature
  - `cmp.bio.photo_vs_resp` (H)
- **Accuracy note:** The limiting-factor curves are **qualitative models**. The sim states the assumptions on screen ("illustrative shape, not measured data") and is classed as `interactive_simulation` with listed assumptions. The source of O₂ (water) is shown at Grade 11 depth, but only if the CAPS objective requires it; the template has a grade-depth parameter.
- **Interaction:** Adjust one factor while holding the others; the plateau shows which factor is now limiting. Toggle day/night to see that respiration continues.
- **Assessment:** interpret an unseen limiting-factor graph (exam style); explain the "where does a tree's mass come from?" item; label the word equation.
- **Adaptation:** If "mass from soil" persists, show the historical mass-ledger comparison (a van Helmont-style willow experiment, as a reviewed illustration). Then a prediction task with a potted-plant mass scenario.

---

### 4. Atomic structure

- **Objective (proposed: Grade 10 Physical Sciences, Matter and materials):** Describe the atom in terms of protons, neutrons and electrons. Determine atomic number, mass number and isotopes. Write electron configurations and orbital box diagrams for the first 20 elements.
- **Misconceptions:**
  - Electrons orbit in fixed planetary paths (the Bohr model taken literally).
  - Mass number = number of protons.
  - Isotopes are different elements.
- **Representation:** `sim.chem.atom_builder` (D). Add or remove p, n and e⁻; live element identity, charge (ion), mass number and isotope notation (ᴬ_Z X). This is linked to an **orbital box diagram** that fills by the Aufbau principle and Hund's rule. A toggle shows "shell model (simplified)" vs "electron cloud (probability)", labelled *"Models are simplifications"*. 3D (G) is optional and lazy-loaded.
- **Why:** `structural` + `parametric`. Building an atom makes the definitions operational.
- **Verification:** element data and configurations come from a reviewed table (Z ≤ 20). Charge = p − e. Mass number = p + n. All tested.
- **Assessment:** given notation, state particles (unseen); draw an orbital box diagram for an unseen element; explain the difference between isotopes.
- **Adaptation:** Show me where I went wrong highlights the specific box that breaks Hund's rule or Aufbau order, with the rule stated.

---

### 5. Electric circuits

- **Objective (proposed: Grade 10–12 Physical Sciences, Electric circuits; Ohm's law Grade 11; internal resistance Grade 12):** Construct series and parallel circuits. Explain current, potential difference and resistance relationships. Calculate equivalent resistance and use Ohm's law.
- **Misconceptions:**
  - Current is "used up" by bulbs.
  - A battery supplies constant current regardless of the circuit.
  - Adding resistors in parallel increases total resistance.
- **Representation:** `sim.phys.dc_circuit` (D). A snap-grid builder (battery, resistor, bulb, switch, ammeter, voltmeter). Solved by modified nodal analysis on every change. Optional animated charge-flow dots whose speed is proportional to current (labelled as a model). Grade 12 adds an internal-resistance toggle.
- **Why:** `parametric` + `contrastive` (series vs parallel). Measuring at several points directly refutes "current used up".
- **Verification:** KCL, KVL and power balance on every solve (see Deliverable 2 §3.2). A short circuit is detected and explained, not simulated as infinite current.
- **Interaction:** place meters anywhere; compare readings either side of a bulb; add a parallel branch and watch the total current rise.
- **Assessment:** an unseen circuit diagram with calculation items (exam style); a predict-the-ammeter-reading item before building; `sim_predict` items are marked by the solver.
- **Adaptation:** water-pipe analogy offered *with its limits stated* → guided measurement task → unaided calculation.

---

### 6. Cell biology

- **Objective (proposed: Grade 10 Life Sciences, The cell: basic unit of life):** Identify organelles and their functions. Distinguish plant and animal cells.
- **Misconceptions:**
  - Plant cells do not have mitochondria.
  - Cell wall and cell membrane are the same thing.
  - Cells are flat, 2D shapes.
- **Representation:**
  - `diag.bio.cell` (B): a reviewed, layered SVG cross-section, with plant and animal versions in synchronised comparison (H)
  - an optional 3D cutaway (G) that is lazy and has a fallback
  - where licensed, paired light and electron micrographs to connect diagram to reality (E), labelled with their source
- **Interaction:** tap an organelle to see its function; toggle layers; drag-to-label retrieval (I); a "which cell is this?" sort.
- **Assessment:** label an unseen diagram (`diagram_label`, marked deterministically by hit regions); match function to organelle; a compare/contrast table item.
- **Adaptation:** focus mode shows one organelle family at a time (energy, protein production, support) to reduce cognitive load, then expands.

---

### 7. Geometry (circle theorems)

- **Objective (proposed: Grade 11 Mathematics, Euclidean geometry):** Investigate and apply circle theorems (e.g. the angle subtended by an arc at the centre is twice the angle at the circumference) with correct reasons.
- **Misconceptions:**
  - Trusting how a diagram looks instead of proving.
  - Applying the theorem when the angles are not subtended by the same arc.
  - Missing reasons in proofs.
- **Representation:** `sim.math.circle_geometry` (F + D). Drag points on the circle; angles are **computed from coordinates** and update live. A "same arc?" highlighter colours the arc. A proof scaffold collects statement + reason pairs using exam-standard reason wording (*to be verified against the exam guidelines*).
- **Why:** `relational_quantitative`. Watching an invariant hold across dragging is the core insight.
- **Verification:** theorems tested on randomised configurations; degenerate positions handled (points coincide, reflex angles).
- **Assessment:** an unseen static diagram problem requiring statement + reason; a counter-example item ("why can't the theorem be used here?").
- **Adaptation:** the colour-coded arc highlight fades to an outline, then disappears. Reasons go from a selectable list to free text.

---

### 8. Chemical reactions (balancing equations)

- **Objective (proposed: Grade 10 Physical Sciences, Chemical change):** Represent reactions with balanced equations, applying the law of conservation of mass.
- **Misconceptions:**
  - Changing subscripts to balance.
  - Mass is lost when a gas is produced.
  - Coefficients and subscripts mean the same thing.
- **Representation:** `sim.chem.balance_particles` (C + D). A particle model of reactant and product molecules with a per-element **atom ledger** (bar chart, left vs right). Only coefficients can be changed. Trying to change a subscript shows a side-by-side of H₂O vs H₂O₂ ("this would make a different substance").
- **Why:** `procedural` + `contrastive`. Counting atoms visually makes conservation concrete.
- **Verification:** balance checked by element counts. Minimal integer coefficients computed by null-space and compared, so "balanced but not simplest" gets specific feedback.
- **Assessment:** balance unseen equations without particles; explain the subscript misconception; a closed-system mass-conservation item.
- **Adaptation:** particles → ledger only → symbols only.

---

## C. How every example plugs into the system

- Each example is a registry entry, linked to its competency, misconception IDs and check items.
- Every template ships with model tests, a description generator and a fallback.
- Each example's checks feed `learner_competency_evidence` as `evidence_type='assessment'` with `verification_status='recorded'`. **Interaction with a visual is never mastery evidence by itself.**
