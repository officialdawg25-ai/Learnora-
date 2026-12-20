# Architecture: system, simulation, AI, offline and contracts

## 6. Complete system architecture

### 6.1 Layers and boundaries

| Layer | Responsibility | Code (PROPOSED) | Talks to |
|---|---|---|---|
| **Presentation** | Lab views (2D SVG workbench, optional 3D room), instrument close-ups, graphs, notebook UI, report UI | `src/chemlab/lab/`, `src/chemlab/ui/` | Interaction layer; reads `ExperimentState` |
| **Interaction** | Converts pointer, touch and keyboard input into typed `ExperimentAction`s; hit-testing; snap-preview of *candidate* connections (the engine decides validity) | `src/chemlab/interaction/` | Engine client (worker RPC) |
| **Scientific simulation** | All chemistry, all measurements, apparatus validity, hazards, experiment state | `src/chemlab/engine/` (pure TS) | Content pack only |
| **Educational intelligence** | Error classification, intervention ladder, notebook rules, report checks, evidence mapping; AI explanation requests | `src/chemlab/learning/`, Edge Function `learnora-ai` mode `chemlab` | Engine events; Supabase RPCs |
| **Data** | Content packs (static), attempts, reports, reviews, releases, evidence | `content/chemlab/` (Git), `supabase/migrations/*chemlab*` | Supabase, static hosting |
| **Integration** | Auth session, roles, entitlements, classes, guardian scopes, lessons, competency graph | Existing `src/lib/supabase.ts`, existing RPCs | Supabase |

**Dependency rule (enforced in CI by a small script that parses imports):**
`engine` → nothing outside `engine/` and `content` types.
`learning` → `engine` types and events only.
`interaction` → `engine` client API.
`lab`/`ui` → `interaction`, `learning`, `engine` types.
Nothing imports `lab` except the workspace entry point.

### 6.2 Component hierarchy (client)

```mermaid
flowchart TB
  CW["ChemLabWorkspace (lazy route chunk)"] --> EN["ChemLabEntry: guided / explore / continue"]
  CW --> BR["ExperimentBrief"]
  CW --> LS["LabSession (owns EngineClient + Learning controller)"]
  LS --> VW{"View mode"}
  VW --> W2["Workbench2D (SVG)"]
  VW --> W3["LabRoom3D (R3F, separate lazy chunk)"]
  LS --> TR["Tray: EquipmentInventory · ChemicalInventory"]
  LS --> IP["InspectorPanel (properties, readings)"]
  LS --> IC["InstrumentCloseUp (burette meniscus, balance, thermometer)"]
  LS --> HP["HintPanel (intervention ladder)"]
  LS --> HZ["HazardDialog"]
  LS --> NB["Notebook"]
  CW --> RP["ReportBuilder"]
  CW --> RS["ResultsAndAnalysis (ideal / modelled / measured, graphs)"]
  CW --> PG["Progress"]
```

### 6.3 Data flow for one action

```mermaid
sequenceDiagram
  participant U as Learner input
  participant I as Interaction layer
  participant W as Engine (Web Worker)
  participant L as Learning layer
  participant V as View (2D/3D)
  participant D as IndexedDB
  U->>I: drag burette tap over flask, hold
  I->>W: dispatch({type:'dispense', from:'burette-1', to:'flask-1', mode:'tap', durationMs:1800})
  W->>W: validate against state + content pack
  W->>W: stoichiometry → pH solver → indicator colour
  W-->>V: state patch (volumes, colour, meniscus)
  W-->>L: events [Dispensed, IndicatorChanged?, HazardEvent?]
  W-->>D: append action to attempt log (seq, action, stateHash)
  L->>L: classify errors (e.g. overshoot past endpoint)
  L-->>V: intervention (if policy allows)
```

### 6.4 Server path for assessed attempts

```mermaid
sequenceDiagram
  participant C as Client
  participant Q as Sync queue (IndexedDB)
  participant F as Edge Function chemlab-attempt
  participant DB as Postgres (RLS)
  C->>Q: attempt complete (log + report draft)
  Q->>F: POST /submit {clientAttemptId, packHash, engineVersion, seed, segments[], report}
  F->>F: auth, entitlement, assignment window, idempotency
  F->>F: load same engine version + pack; replay log
  F->>F: compare replayed stateHash chain with client hashes
  alt hashes match
    F->>DB: insert verified measurements, results, evidence (service role, private fn)
    F-->>C: {status:'verified'}
  else mismatch or unknown engine version
    F->>DB: store attempt as 'unverified' with reason
    F-->>C: {status:'unverified', reason}
  end
```

Engine versions are kept in the Edge Function bundle for at least the length of an assignment window plus one term, so an offline attempt made on an older version still replays (decision **D7**).

## 7. Scientific simulation architecture

### 7.1 Module map

```mermaid
flowchart LR
  KN["A Knowledge<br/>substances, properties, refs"] --> RX["B Reaction<br/>curated reaction records"]
  KN --> ST["C Stoichiometry"]
  RX --> ST
  ST --> AN["G Analytical<br/>pH, indicators, titration"]
  ST --> SG["I Solutions & gases"]
  RX --> TH["D Thermodynamics"]
  RX --> KI["E Kinetics"]
  RX --> EQ["F Equilibrium"]
  RX --> EC["H Electrochemistry"]
  AN & SG & TH & KI & EQ & EC --> XS["J Experiment state<br/>(authoritative)"]
  XS --> UN["Uncertainty & instruments"]
  XS --> HZ["Hazard rules"]
  XS --> AP["Apparatus validator"]
```

### 7.2 Module specifications

Each module is a set of pure functions over typed inputs. "Level" refers to the three-level modelling hierarchy in [§12.1](04-science.md#121-three-modelling-levels).

| Module | Inputs | Outputs | Level | Valid range / assumptions (summary) |
|---|---|---|---|---|
| **A Knowledge** | Content pack | Lookup of `Substance`, `Element` (relative atomic masses), property records with `SourceRef` | n/a | Data is only as good as its cited source; every value carries a reference id |
| **B Reaction** | Set of species present + conditions | Matching `ReactionRecord`s (balanced equation, class, observables, which model governs extent) or `NotModelled` | 1–2 | **Closed world:** only curated records. No inference of new reactions. |
| **C Stoichiometry** | Amounts, equations | Moles, masses, limiting reagent, excess, theoretical and percentage yield, concentration, dilution, mass balance | 1 | Exact arithmetic on given data; molar masses from the pack's atomic-mass table |
| **D Thermodynamics** | Reaction ΔH (referenced), masses, heat capacities | Temperature change, energy transferred, energy-profile parameters | 1 (calorimetry), 3 (energy-profile visuals) | Simple calorimetry: solution treated as water (c = 4.18 J g⁻¹ K⁻¹, density 1 g mL⁻¹) unless a record says otherwise; heat loss modelled as a stated coefficient in Level 2 scenarios only |
| **E Kinetics** | Concentrations, T, surface-area class, catalyst flag | Rate, progress curve (e.g. gas volume vs time) | 2 (fitted empirical rate laws + Arrhenius parameters from references), 3 where no data exist | Each reaction record states its rate law, parameters, T range and concentration range; outside range → refuse |
| **F Equilibrium** | Initial amounts, K(T), stress | Equilibrium composition, Q vs K, direction of shift | 1 (solve with given K), 2 (K(T) via van 't Hoff with referenced ΔH) | Ideal behaviour (activities = concentrations) at school level, labelled |
| **G Analytical** | Acid/base species, pKa values, volumes | pH by exact charge balance (not only Henderson–Hasselbalch), titration curves, equivalence volumes, indicator colour | 1 | Ideal solution, 25 °C, Kw = 1.0 × 10⁻¹⁴, activities ignored: labelled "school model". A future "advanced" model adds Davies activity corrections, which must be a separate, separately validated model id. |
| **H Electrochemistry** | Half-cells, concentrations, T | E°cell from tabulated reduction potentials; E via Nernst (Level 2); electrode roles; electron-flow direction | 1–2 | Standard potentials from the cited table; no overpotentials; no electrolysis kinetics in the first release |
| **I Solutions and gases** | Masses, volumes, T, P | Concentration, dilution, solubility checks (Ksp or curated rules), precipitation, ideal-gas relations | 1 (gas laws, dilution), 2 (Ksp-based precipitation) | Ideal gas; Ksp at 25 °C; solubility rules table for qualitative tests |
| **J Experiment state** | Previous state + action | New state + events | n/a | The single authoritative state; immutable updates; every state has a hash |

### 7.3 Reaction engine: the closed-world rule

```text
resolveReactions(vessel):
  species := distinct substance ids present (with phase, amount)
  candidates := pack.reactions.filter(r => r.reactants ⊆ species and conditionsMet(r, vessel))
  if candidates is empty:
     if pack.inertPairs covers all pairs: return NoReaction   // curated "nothing happens", e.g. NaCl(aq) + KNO3(aq)
     else: return NotModelled                                // honest unknown
  for each r in candidates (ordered by r.priority):
     extent := model(r.extentModel).compute(vessel, r)       // stoichiometric completion | equilibrium | kinetic
     apply extent, emit ReactionEvent with observables and modelId
```

`NoReaction` and `NotModelled` are different results. "Nothing happens" is a scientific claim, so it must be curated like any other result.

### 7.4 Determinism and uncertainty

- **Numbers:** IEEE-754 doubles, with all algorithms written to be order-stable (no `Math.random`, no time-dependent logic, no locale formatting inside the engine). Root finding uses bisection with fixed iterations, so output is identical on every JS engine. Newton's method is used only where convergence is proven for the bracket.
- **Randomness:** a single seeded PRNG (for example, a published small-state generator such as `sfc32` or `xoshiro128**`, chosen and frozen in v1) owned by the state. The seed is set at attempt creation and stored with the attempt.
- **Three-value principle:** every measurement holds `trueValue` (model), `displayedValue` (after instrument resolution, noise and learner-technique effects) and `recordedValue` (what the learner typed). Assessment compares recorded values with displayed values (reading skill) and calculations with the recorded values (calculation skill), so errors are diagnosed in the right place.
- **Uncertainty sources** are explicit, parameterised effects from the equipment and scenario records: instrument resolution, tolerance class, reagent purity, temperature drift, technique effects (unrinsed burette → dilution; parallax → reading offset; air bubble in tip → volume error) and losses. Each effect is attributed in the result breakdown.

### 7.5 Execution environments

| Where | How | Why |
|---|---|---|
| Browser / Android WebView | `engine.worker.ts` via a thin typed RPC (`postMessage`), state patches back | Keeps the UI at 60 fps; works offline |
| CI (Node) | Vitest imports engine modules directly | Scientific regression |
| Edge Function (Deno) | The same source compiled into the function bundle at deploy | Replay verification |

### 7.6 Experiment lifecycle state machine

```mermaid
stateDiagram-v2
  [*] --> Selected
  Selected --> Briefing
  Briefing --> Preparation: knowledge check passed or skipped (explore)
  Preparation --> SafetyReview
  SafetyReview --> Collecting: safety items acknowledged
  Collecting --> Assembling
  Assembling --> Assembling: connect / disconnect (validated)
  Assembling --> Preparing: apparatus valid
  Preparing --> Running
  Running --> Running: actions, readings, observations
  Running --> HazardStop: hazard severity = stop
  HazardStop --> Assembling: reset to safe state
  Running --> Analysing: learner ends data collection
  Analysing --> Reporting
  Reporting --> Submitted: report complete
  Submitted --> Verified: server replay ok
  Submitted --> Unverified: replay mismatch
  Verified --> Assessed: educator or auto rubric
  Assessed --> Reflection
  Reflection --> Reassessment: transfer item
  Reassessment --> [*]
  Running --> Abandoned
  Abandoned --> [*]
```

## 15. AI tutor integration architecture

### 15.1 Role of the AI

| AI may | AI may not |
|---|---|
| Rephrase an authored hint at the learner's level or in a supported home language | State a numeric result, observation or reaction outcome that did not come from the engine context it was given |
| Ask a Socratic question about an engine-identified error | Diagnose a misconception on its own authority |
| Comment on the *quality* of a learner's written explanation or conclusion against a rubric checklist (labelled estimate) | Change attempts, marks, evidence or scientific records (it has no write path) |
| Explain a concept the experiment depends on, grounded in approved knowledge chunks | Write the learner's report, conclusion or error analysis |

### 15.2 Request contract (new `chemlab` mode in `learnora-ai`)

The client sends **structured, minimised context**. No names, emails or IDs leave Supabase. The function already strips identity before calling providers; ChemLab adds no new identifiers.

```ts
interface ChemLabTutorRequest {
  mode: 'chemlab';
  experimentId: string;            // e.g. 'CL-01'
  packHash: string;
  level: 'grade10' | 'grade11' | 'grade12';
  interventionLevel: 2 | 3 | 4 | 5;
  errorCode: ErrorCode;            // from the deterministic classifier
  evidence: ErrorEvidence[];       // engine facts, e.g. {fact:'burette_rinsed_with', value:'water'}
  authoredHint: string;            // the offline hint for this level, which the AI may rephrase
  learnerExplanation?: string;     // free text, max 1 000 chars
  language?: 'en' | 'nso' | 'ts' | 'zu';   // only languages that passed review (2.0 blueprint §14)
}
```

**The server builds the prompt.** The client cannot inject system text. The system prompt adds:
- *"Engine facts are authoritative. Do not introduce numbers, products or observations not present in ENGINE_FACTS. If the learner asks for something not covered, say ChemLab can't model it."*
- the hint-policy constraint (e.g. "Do not give the endpoint volume").

**Output check:** before returning text, a post-filter extracts numbers with units and chemical formulae and confirms each appears in `evidence`, the authored hint or the pack. If any does not, the response is replaced by the authored hint, and the event is logged to `ai_activity` with outcome `filtered`.

**Metering:** the new feature `ai.chemlab.explain` goes through the existing `consume_entitlement`, so plans, the credit bank and Access grants apply unchanged.

### 15.3 When AI is unavailable

The authored hint ladder (levels 1–6) is complete without AI. The UI shows the authored text and a small "AI explanation unavailable" note, consistent with the existing 503 message in `learnora-ai`. This is today's real state, because no provider is configured.

## 17. Mobile and offline architecture

### 17.1 What works offline

| Capability | Offline? | Condition |
|---|---|---|
| Equipment exploration and inspection | Yes | Pack downloaded |
| Guided practicals using Level 1–2 deterministic models (titration, gas laws, heating curve, precipitation, galvanic cell, rates) | Yes | Pack downloaded; experiment flagged `offlineCapable` after offline testing |
| Notebook, report drafting | Yes | Stored locally until sync |
| Authored hints, levels 1–4 and 6; recorded worked demonstrations (level 5) | Yes | Included in the pack |
| Deterministic calculation checking | Yes | Engine |
| AI explanations | **No** | Network + provider |
| Assessed submission and verification | **Queued** | Verified on reconnect |
| Educator marking, class views | No | Network |
| Content updates, collaborative mode, live demonstrations | No | Network |

**Rule:** the UI marks an experiment "Available offline" only when its pack and assets are confirmed in the cache *and* the experiment's `offlineCapable` flag was set by a passing offline e2e test.

### 17.2 Storage

| Data | Where | Lifetime |
|---|---|---|
| Content pack (`chemlab-pack.<hash>.json`) and engine chunk | Service-worker cache `learnora-chemlab-<packHash>` (separate from the shell cache) | Until superseded; the old pack is kept while an attempt references it |
| 3D assets | Cache `learnora-chemlab-assets-<version>` (only on 3D-capable devices) | LRU, capped at 25 MB |
| Attempt logs, notebook drafts, sync queue | IndexedDB database `learnora-chemlab`, keyed by `userId` | **Deleted on sign-out**, and when sync confirms receipt for non-draft data |

This keeps `sw.js`'s rule that **account data from Supabase is never cached by the service worker**. Learner-authored attempt data is held in IndexedDB only as a sync outbox, scoped to the signed-in user and cleared on sign-out. On shared devices this is a deliberate, documented trade-off (risk **R-11**).

### 17.3 Synchronisation and conflicts

- Each attempt has a client-generated UUIDv4 `client_attempt_id`. Uploads are idempotent (unique constraint).
- Attempt logs are **append-only**, so they have no merge conflicts.
- Notebook entries carry `(entry_id, revision)`. If a newer server revision exists, both versions are kept and the learner chooses. Nothing is silently overwritten.
- Background sync uses the `online` event and visibility changes. Capacitor's app-resume event triggers the same flush. Exponential backoff with jitter.
- Bandwidth: the pack is fetched once per release (delta updates are out of scope at first). 3D assets are fetched only on Wi-Fi by default on Android, with a user setting to override.

## 19. API and TypeScript interface contracts

These contracts are the **stable boundary** between the layers. They live in `src/chemlab/engine/contracts.ts`. Every scientific operation is testable through them without any UI.

```ts
// ---------- shared ----------
export type Id = string;                         // stable, kebab-case in packs: 'naoh', 'burette-50ml'
export type ModelLevel = 1 | 2 | 3;              // deterministic | validated model | educational approximation
export interface SourceRef { id: Id; citation: string; url?: string; accessed?: string; note?: string }
export interface Quantity { value: number; unit: Unit; uncertainty?: number }  // uncertainty = absolute, same unit
export type Unit = 'g' | 'mg' | 'mol' | 'mmol' | 'mL' | 'L' | 'mol/L' | 'K' | 'degC' | 'kPa' | 'V' | 's' | 'J' | 'kJ/mol' | 'g/mol' | 'none';
export type ReviewStatus = 'draft' | 'in_review' | 'approved' | 'withdrawn';

// ---------- chemical substance ----------
export interface ChemicalSubstance {
  id: Id; name: string; formula: string;                 // formula in Hill-like plain text, e.g. 'H2C2O4·2H2O'
  molarMass: Quantity;                                    // derived from atomic masses in the pack; test asserts equality
  phaseAt25C: 'solid' | 'liquid' | 'gas' | 'aqueous';
  properties: PropertyRecord[];                           // density, solubility, pKa, ΔHf, colour …
  dissociation?: { kind: 'strong_acid' | 'weak_acid' | 'strong_base' | 'weak_base' | 'salt' | 'none'; pKa?: number[]; pKb?: number[] };
  storageCategory: 'general' | 'acid' | 'base' | 'oxidiser' | 'flammable' | 'toxic';
  hazard: { ghsPictograms: string[]; signalWord?: 'Warning' | 'Danger'; schoolUseNote: string };  // educational summary only
  allowedContexts: LabContext[];                          // which labs/levels may list it
  supportedModels: Id[];
  sources: SourceRef[]; review: ReviewStatus; version: string;
}
export interface PropertyRecord { key: string; value: number | string; unit?: Unit; conditions?: string; source: Id }
export type LabContext = 'school_g10' | 'school_g11' | 'school_g12' | 'analytical' | 'inorganic' | 'organic' | 'university';

// ---------- equipment ----------
export interface Equipment {
  id: Id; name: string; category: 'glassware' | 'support' | 'measuring' | 'heating' | 'electrical' | 'safety' | 'waste';
  geometry: { modelRef?: string; svgRef: string; footprintMm: [number, number]; heightMm: number };
  connectionPoints: ConnectionPoint[];
  supportedOrientations: ('upright' | 'inverted' | 'horizontal' | 'tilted')[];
  measurement?: { quantity: 'volume' | 'mass' | 'temperature' | 'pressure' | 'voltage' | 'time';
                  resolution: number; tolerance: number; unit: Unit; readingTechnique?: 'meniscus' | 'digital' | 'scale' };
  capacity?: Quantity; material: 'borosilicate' | 'soda_glass' | 'polypropylene' | 'steel' | 'ceramic' | 'other';
  limits?: { maxTempC?: number; maxPressureKPa?: number; thermalShockSensitive?: boolean };
  safetyRequirements: Id[]; description: string; version: string;
}
export interface ConnectionPoint {
  id: Id;                                   // 'tip', 'neck', 'clamp-jaw', 'rod'
  type: ConnectionType; gender?: 'male' | 'female' | 'none';
  size?: string;                            // e.g. 'B24' ground-glass joint, '10-14mm' rod
  offsetMm: [number, number, number];
}
export type ConnectionType = 'clamp_grip' | 'boss_rod' | 'rests_on' | 'pours_into' | 'stopper' | 'tubing' | 'ground_joint' | 'wire' | 'electrode_in';

// ---------- apparatus connection ----------
export interface ApparatusConnection { id: Id; a: { item: Id; point: Id }; b: { item: Id; point: Id }; type: ConnectionType }
export interface CompatibilityRule {
  id: Id; type: ConnectionType;
  aCategory?: Equipment['category']; aIds?: Id[]; bIds?: Id[];
  requires?: { sizeMatch?: boolean; orientation?: Equipment['supportedOrientations'][number] };
  refusalReason: string;                    // shown when a connect attempt fails this rule
}
export interface ApparatusTemplate {
  id: Id; roles: { role: Id; acceptableItems: Id[]; required: boolean; why: string }[];
  relations: { roleA: Id; roleB: Id; type: ConnectionType }[];
  forbidden: { condition: string; findingCode: Id }[];   // e.g. closed vessel + heating
}

// ---------- scientific model ----------
export interface ScientificModel {
  id: Id; name: string; level: ModelLevel; module: 'stoichiometry' | 'thermo' | 'kinetics' | 'equilibrium' | 'analytical' | 'electrochem' | 'gas' | 'solution';
  description: string; assumptions: string[];
  validRange: Record<string, { min: number; max: number; unit: Unit }>;
  limitations: string[]; references: Id[];
  testSuite: Id;                            // vitest file id; CI checks it exists and passes
  tolerance: { absolute?: number; relative?: number };
  review: ReviewStatus; reviewers: string[]; version: string;
}

// ---------- reaction ----------
export interface ReactionRecord {
  id: Id; equation: { reactants: Term[]; products: Term[] };      // balanced; CI checks atom and charge balance
  classification: ('acid_base' | 'precipitation' | 'redox' | 'gas_forming' | 'combustion' | 'complexation')[];
  conditions?: { minTempC?: number; maxTempC?: number; catalyst?: Id[] };
  extentModel: Id;                          // ScientificModel id that governs extent/rate
  observables: Observable[];
  deltaH?: Quantity; sources: SourceRef[]; review: ReviewStatus; version: string;
}
export interface Term { substance: Id; coeff: number; phase: 's' | 'l' | 'g' | 'aq' }
export interface Observable { kind: 'colour_change' | 'precipitate' | 'gas' | 'temperature' | 'dissolution'; description: string; colourName?: string }

// ---------- experiment definition ----------
export interface ExperimentDefinition {
  id: Id; version: string; title: string; level: LabContext;
  curriculum: { framework: 'CAPS' | string; grade: number; term?: number; topic: string; reference?: string;
                verification: 'verified' | 'awaiting_verification'; competencyCodes: string[] };
  objectives: string[]; prerequisites: string[]; background: string;
  equipment: Id[]; substances: { id: Id; concentration?: Quantity; amountAvailable: Quantity }[];
  apparatusTemplate: Id; variables: VariableSpec[]; models: Id[]; hazards: Id[];
  safety: string[]; expectedObservations: string[];
  dataRequirements: { id: Id; label: string; quantity: string; repeats?: number; concordanceTolerance?: number }[];
  calculations: { id: Id; description: string; checkedBy: Id }[];
  assessment: { rubric: RubricCriterion[] }; report: { sections: string[] };
  errorCodes: ErrorCode[]; hints: HintLadder; references: Id[];
  offlineCapable: boolean; review: ReviewStatus;
}
export interface VariableSpec { id: Id; label: string; kind: 'independent' | 'dependent' | 'controlled'; range?: { min: number; max: number; unit: Unit }; default?: number }
export interface RubricCriterion { id: Id; description: string; marks: number; autoCheck?: Id }

// ---------- experiment state ----------
export interface ExperimentState {
  attemptId: Id; experimentId: Id; packHash: string; engineVersion: string; seed: number; seq: number;
  phase: 'Selected' | 'Briefing' | 'Preparation' | 'SafetyReview' | 'Collecting' | 'Assembling' | 'Preparing' | 'Running' | 'HazardStop' | 'Analysing' | 'Reporting';
  bench: { item: Id; instance: Id; position: [number, number, number]; orientation: string }[];
  connections: ApparatusConnection[];
  vessels: Record<Id, VesselState>;
  instruments: Record<Id, { setting?: Record<string, number>; lastReading?: Measurement }>;
  conditions: { tempC: number; pressureKPa: number };
  safety: { ppe: ('goggles' | 'gloves' | 'coat')[]; activeHazards: Id[]; damaged: Id[] };
  measurements: Measurement[]; observations: Observation[];
  apparatusFindings: ApparatusFinding[];
  stateHash: string;                        // hash of canonical JSON of everything above (except stateHash)
}
export interface VesselState { contents: { substance: Id; amountMol: number; phase: Term['phase'] }[]; volumeL: number; tempC: number; rinsedWith?: Id; contaminants: Id[] }

// ---------- experimental action ----------
export type ExperimentAction =
  | { type: 'place'; item: Id; position: [number, number, number]; orientation?: string }
  | { type: 'remove'; instance: Id }
  | { type: 'connect'; a: { instance: Id; point: Id }; b: { instance: Id; point: Id } }
  | { type: 'disconnect'; connection: Id }
  | { type: 'dispense'; from: Id; to: Id; mode: 'pour' | 'pipette' | 'tap' | 'dropwise' | 'spatula'; amount?: Quantity; durationMs?: number }
  | { type: 'rinse'; vessel: Id; withSubstance: Id }
  | { type: 'swirl'; vessel: Id }
  | { type: 'heat'; vessel: Id; powerW: number; durationS: number }
  | { type: 'set_instrument'; instrument: Id; setting: Record<string, number> }
  | { type: 'read'; instrument: Id; viewAngleDeg?: number }          // parallax modelled for meniscus readings
  | { type: 'record'; measurementId: Id; value: number; unit: Unit }   // learner-entered value
  | { type: 'observe'; text: string }
  | { type: 'wear'; ppe: 'goggles' | 'gloves' | 'coat' }
  | { type: 'dispose'; vessel: Id; route: Id }
  | { type: 'advance_time'; seconds: number }
  | { type: 'end_collection' };

// ---------- events ----------
export interface ReactionEvent { kind: 'reaction'; reactionId: Id; vessel: Id; extentMol: number; observables: Observable[]; modelId: Id; level: ModelLevel; seq: number }
export interface NotModelledEvent { kind: 'not_modelled'; vessel: Id; species: Id[]; message: string; seq: number }
export interface HazardEvent { kind: 'hazard'; scenarioId: Id; severity: 'notice' | 'warning' | 'stop'; principle: string; what: string; why: string; shouldHave: string; recognise: string; seq: number }
export type EngineEvent = ReactionEvent | NotModelledEvent | HazardEvent
  | { kind: 'measurement'; measurement: Measurement; seq: number }
  | { kind: 'apparatus'; findings: ApparatusFinding[]; seq: number }
  | { kind: 'refused'; action: ExperimentAction['type']; reason: string; seq: number };

// ---------- measurement ----------
export interface Measurement {
  id: Id; instrument: Id; quantity: string; unit: Unit;
  trueValue: number;           // model
  displayedValue: number;      // after resolution, noise, technique
  recordedValue?: number;      // learner entry
  resolution: number; uncertainty: number;
  effects: { source: 'resolution' | 'tolerance' | 'purity' | 'technique' | 'temperature' | 'loss' | 'contamination'; delta: number; note: string }[];
  seq: number;
}
export interface Observation { id: Id; seq: number; author: 'engine' | 'learner'; text: string }
export interface ApparatusFinding { code: Id; severity: 'info' | 'error' | 'unsafe'; roles?: Id[]; learnerMessage: string; revealLevel: 1 | 2 | 3 | 4 }

// ---------- learning ----------
export type ErrorCategory = 'conceptual' | 'apparatus_selection' | 'apparatus_assembly' | 'procedural_sequence' | 'measurement'
  | 'calculation' | 'equation' | 'observation_interpretation' | 'endpoint' | 'variables' | 'reasoning' | 'safety' | 'technical';
export interface ErrorCode { code: Id; category: ErrorCategory; misconceptionId?: string; description: string; detector: Id }
export interface ErrorEvidence { fact: string; value: string | number; seq?: number }
export interface LearningObservation {
  attemptId: Id; code: Id; category: ErrorCategory;
  did: ErrorEvidence[];         // what the learner did
  observed?: string;            // what the learner reported observing
  calculated?: number;          // what the learner calculated
  predicted?: number;           // what the model predicted
  hypothesis: string;           // what the learner appears to misunderstand
  confidence: 'low' | 'medium' | 'high';
  occurrences: number;          // within and across attempts
}
export interface HintLadder { [code: Id]: { level2: string; level3: string; level4: string; level5?: { demoId: Id }; reassessItem: Id } }

// ---------- assessment & report ----------
export interface AssessmentResult {
  attemptId: Id; verification: 'verified' | 'unverified' | 'not_submitted';
  criteria: { id: Id; awarded: number; max: number; source: 'auto' | 'educator' | 'ai_estimate'; note?: string }[];
  independence: { maxHintLevel: number; aiUsed: boolean };
  competencyEvidence: { competencyCode: string; score: number; assisted: boolean }[];
}
export interface ExperimentReport {
  attemptId: Id; version: number;
  sections: { aim: string; hypothesis?: string; variables: VariableSpec[]; apparatus: Id[]; procedure: string;
              rawData: Measurement[]; calculations: { step: string; value?: number; unit?: Unit; checked: 'ok' | 'error' | 'unchecked' }[];
              results: string; conclusion: string; errorSources: string; safetyReflection: string };
  submittedAt?: string;
}
```

### 19.1 Engine API

```ts
export interface Engine {
  version: string;
  load(pack: ContentPack): LoadResult;                               // validates schema + hashes + review status
  create(experimentId: Id, seed: number): ExperimentState;
  step(state: ExperimentState, action: ExperimentAction): { state: ExperimentState; events: EngineEvent[] };
  replay(packHash: string, experimentId: Id, seed: number, actions: ExperimentAction[]): { finalState: ExperimentState; hashes: string[] };
  ideal(state: ExperimentState): IdealResults;                         // the theoretical result for comparison
}
```

### 19.2 Server API (Supabase RPC and Edge Functions)

| Endpoint | Kind | Caller | Contract |
|---|---|---|---|
| `chemlab-attempt` `POST /start` | Edge Function | Learner | `{experimentId, packHash, assignmentId?}` → `{attemptId, seed}`. Checks the `chemlab.access` entitlement and the assignment window. The server issues the seed for assessed attempts. |
| `chemlab-attempt` `POST /segments` | Edge Function | Learner | `{attemptId or clientAttemptId, fromSeq, actions[], hashes[]}`. Idempotent on `(attempt, fromSeq)`. |
| `chemlab-attempt` `POST /submit` | Edge Function | Learner | `{attemptId, report}` → replay → `{status, verifiedResults?}` |
| `chemlab_my_attempts()` | RPC | Learner | Own attempts, summary |
| `chemlab_assign(p_class, p_experiment, p_opens, p_closes, p_hint_policy, p_assessed)` | RPC | Educator | Validates class teaching membership |
| `chemlab_class_overview(p_assignment)` | RPC | Educator | Completion and `ErrorCode` counts (aggregates) |
| `chemlab_attempt_detail(p_attempt)` | RPC | Educator (teaching) / learner (own) | Timeline, measurements, findings |
| `chemlab_mark_report(p_report, p_criteria jsonb, p_comment)` | RPC | Educator | Writes `AssessmentResult` criteria with source `educator` |
| `chemlab_guardian_summary(p_learner)` | RPC | Guardian | Template summary; scope-checked |
| `chemlab_publish_release(p_release)` | RPC | Platform admin | Refuses unless every item has the required approved reviews and the CI evidence link |
| `learnora-ai` (`mode:'chemlab'`) | Edge Function | Learner | [§15.2](#152-request-contract-new-chemlab-mode-in-learnora-ai) |
