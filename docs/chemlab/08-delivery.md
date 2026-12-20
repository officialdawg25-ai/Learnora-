# Delivery: testing, cost, roadmap, prototype, acceptance, risks, decisions, backlog

## 21. Testing and quality assurance strategy

### 21.1 Test layers and tools

| Layer | Tool | Exists today? | Runs in CI job |
|---|---|---|---|
| Engine unit, reference and property tests | **Vitest** (new dev dependency; the only new tool the engine strictly needs) | No TS unit runner (VERIFIED) | `build` job: `npm test` (the job already calls `npm test --if-present`) |
| Independent reference solver | A small script in `scripts/chemlab/reference/`, kept separate from engine code and run by a different author, that generates golden values | No | `build` |
| Content-pack validation | `npm run chemlab:pack` | No | `build` |
| Determinism across runtimes | Replay the fixture logs in Node (Vitest) and in Deno (`deno test` in the existing edge-functions job) | Deno job exists (VERIFIED) | `build` + `edge-functions` |
| Database security and behaviour | `supabase/tests/behaviour/070_chemlab.sql` + additions to `security_invariants.sql` | Pattern exists (VERIFIED) | `database` |
| UI and e2e | Playwright scripts in the existing `tests/e2e/` style against the mocked Supabase host | Pattern exists (VERIFIED) | `e2e` |
| Accessibility | `@axe-core/playwright` (new dev dependency) in the e2e job + manual TalkBack and NVDA passes per release | No | `e2e` |
| Bundle budgets | A size check on `dist/assets/chemlab-*` | No | `build` |
| Android | Existing APK build; on-device performance checks on the reference Tier A device (manual until a device lab exists) | APK job exists | `android` |

### 21.2 Test catalogue

**Scientific tests:**
- formula and molar-mass derivation;
- atom and charge balance of every reaction;
- mole ratios, limiting and excess reagents (T-ST-*);
- concentrations and dilution;
- pH by charge balance (T-AB-1..3);
- indicator transitions;
- reaction-rate curves against the referenced parameters (CL-03, at validation time);
- equilibrium composition (later models);
- measurement uncertainty: noise distribution within the stated tolerance over 10 000 seeds;
- model boundaries: out-of-range inputs refused;
- closed world: an unknown combination returns `NotModelled`.

**Interaction tests:**
- selection, drag and select-then-place equivalence;
- rotation limits;
- valid and invalid connections, with the refusal reason shown;
- burette tap and one-drop;
- reading close-up with parallax;
- experiment reset;
- persistence across reload and offline.

**Learning tests:** each `ErrorCode` detector against fixture logs, both positive and negative; confidence rules; ladder entry, exit and skipping; reassessment scheduling; report generation from the notebook; immutability of raw data.

**Platform tests:**
- touch input on Android (manual);
- keyboard-only completion of CL-01 (automated);
- low-performance mode forced;
- network loss mid-attempt, then idempotent sync;
- RLS: learner A cannot read learner B; an educator of another class cannot read; a guardian without scope cannot read reports;
- the client cannot set `verified_results`.

**Visual tests:**
- Playwright screenshots of the 17 surfaces at D, T and M widths;
- loading, empty, error and offline states;
- G7 visual truth: every displayed number equals engine state.

**No placeholders:** an e2e check fails if a control without a handler is rendered (the prior audit's inert-button rule, now automated).

## 23. Infrastructure and cost assessment

| Item | Driver | Estimate | Confidence |
|---|---|---|---|
| Rendering and engine | Runs on the learner's device | R0 marginal | High |
| Static content pack (≈ 300 KB) + 2D assets | Served from the web host with the app | Negligible on Cloudflare Pages or a similar static host | High (once the host is chosen, D3) |
| 3D assets (≤ 2 MB per lab) | Tier B/C devices only, cached | Cloudflare R2 has no egress fees and a free storage tier, per Cloudflare's published pricing (confirm at implementation) | Medium |
| Supabase storage for attempts | Segments ≈ 30–80 KB per attempt (compacted JSON), plus measurement and report rows | 10 000 attempts/month ≈ 0.3–0.8 GB/month before retention pruning. This matters for plan sizing, so retention (§18.4) is part of the cost design. | Medium (INFERRED; measure in the pilot) |
| Edge Function invocations | 2–4 per attempt (start, segments, submit) | Within typical included quotas at pilot scale; replay CPU is small (one engine run) | Medium; replay time to be measured against the function CPU limit |
| AI explanations | Optional; levels 2–5 only | The existing documented unit cost is about R0.023 per tutor exchange (stoic-clarke branch `docs/strategy/commercial-model.md`). At ≤ 3 AI hints per attempt, ≤ about R0.07 per attempt. | Medium |
| LiveKit (Phase 6 demos/collab) | Minutes × participants | Use the existing LiveKit plan; out of the first-release scope | Low (not yet configured) |
| **People (dominant cost)** | Engineering, chemistry review, curriculum review, 3D art, accessibility review | See §24 | Ranges only |

## 24. Phased development roadmap

Effort is shown as **engineer-weeks for one experienced full-stack engineer**, as ranges. Assumptions:
- reviewers (chemist, CAPS educator) are available within a week of each request;
- no major platform refactors are needed;
- the prerequisites (DEP-1, D5) are resolved before Phase 2;
- 3D art is either built in-house in a low-poly style or sourced under a licence.

Estimates carry ±50% uncertainty until the prototype has been measured.

| Phase | Scope | Dependencies | Deliverables | Effort | Testing | Main risks | Completion criteria | Cost notes | Rollback |
|---|---|---|---|---|---|---|---|---|---|
| **0 Audit and architecture** | This blueprint; owner review | Owner time | Approved blueprint; decisions D1–D9 answered | Done (review: 1–2 weeks of owner time) | n/a | Decisions delayed | Written approval of named phases | None | n/a |
| **1 Laboratory foundation** | Route, workspace shell, 2D workbench, equipment catalogue (CL-01 items), interaction layer (drag + select-then-place), engine skeleton (state, actions, apparatus validator), device-tier probe | Phase 0; vitest approval | Navigable 2D lab; apparatus assembly with validation; no chemistry yet | 4–7 | Interaction e2e, validator unit tests, keyboard path | Interaction feel on low-end phones | FR-NAV-1/2, FR-APP-1..5 pass; Tier A budgets met | Engineering only | Remove the route and nav entry; isolated folder |
| **2 Scientific foundation** | Content-pack pipeline, knowledge module, stoichiometry, charge-balance pH, indicators, volumetric uncertainty, determinism, reference suite, review workflow (Git + release registry), DB migration M1 | Phase 1; DEP-1; D5; chemist reviewer | Engine passing T-ST and T-AB suites; packs built and signed; `chemlab-attempt` replay | 5–9 | G1–G4 in CI; behaviour test 070 | Reviewer availability; pKa source choice | CL-01 science approved by the reviewer | Reviewer fees (D8) | Migration rollback (§18.4); feature unflagged |
| **3 First experiments** | CL-01 end to end (this is the **prototype**, §25), then CL-04, CL-06, CL-07, CL-02, CL-08, CL-03, CL-05 progressively | Phase 2; curriculum reviewer; CAPS verification | 5–8 published experiments | CL-01: 6–10. Each further experiment: 2–5 (mostly content and validation). | Full catalogue per experiment | Model validation for kinetics (CL-03) | Each experiment passes G1–G7 and educator pilot feedback | Reviewer + educator time | Withdraw the experiment from the pack (republish) |
| **4 Adaptive learning** | Detectors for all codes, confidence rules, ladder levels 1–6, recorded demonstrations, the `chemlab` AI mode with output filter, evidence write-back | Phase 3; AI provider (optional) | Recovery working offline; AI enrichment when configured | 4–7 | Detector fixtures; AI filter tests; pilot study | Over- or under-diagnosis | Pilot shows a reduction of repeated errors across attempts (measured, not assumed) | AI unit costs | Disable the AI mode via entitlement; authored hints remain |
| **5 Educator and institutional integration** | Assignments, class overview, attempt inspector, report marking, guardian summary, institution coverage, demonstration mode | Phase 3; at least one pilot class (D4) | Educator workflows in existing portals | 4–6 | RLS behaviour tests; educator UAT | Educator adoption | Educators assign, inspect and mark without support | none extra | Hide educator surfaces; data retained |
| **6 Immersive expansion** | 3D room and bench (Tier B/C), Analytical lab, collaborative mode, live instructor demos | Phases 1–5; 3D assets; LiveKit configured | 3D enhancement; second lab; collab pilot | 8–14 | Performance on the device matrix; safeguarding review | Bundle growth; safeguarding | Tier B/C sustain 30 fps; collaboration safeguarding approved | 3D art; LiveKit minutes | Disable the 3D tier; 2D unaffected |
| **7 Continuous scientific improvement** | New models (equilibrium, Nernst, advanced pH), more experiments, authoring UI that opens pull requests, international curricula | Ongoing review capacity | Controlled releases | Ongoing | Same gates | Review bottleneck | Each release passes the gates | Ongoing review | Republish the previous pack |

**Prototype total (Phases 1 + 2 + CL-01 of Phase 3):** about **15–26 engineer-weeks**, plus review time.

## 25. Prototype specification

### 25.1 Choosing the first experiment

Scores run from 1 (worst) to 5 (best), based on the analysis in §§7–14:

| Criterion | Separation techniques (CL-05) | Indicators and pH (qualitative) | Heating curve (CL-04) | **Titration (CL-01)** |
|---|---|---|---|---|
| Curriculum relevance | 3 (informal, Gr 10) | 3 | 4 (candidate prescribed, Gr 10) | **5** (candidate prescribed, Gr 12, and a core acids-and-bases calculation topic) |
| Scientific model complexity (lower risk = higher score) | 3 (Rf data and solubility are partly approximations) | 4 | 5 | **4** (exact charge balance is well understood; diprotic adds moderate effort) |
| Educational value (decisions, errors, calculation) | 3 | 2 | 3 | **5** |
| Equipment interaction (proves assembly) | 3 | 1 | 2 | **5** (stand, clamp, burette, pipette, flask) |
| Mobile performance | 5 | 5 | 5 | **5** (side-elevation 2D) |
| Validation feasibility | 3 | 5 | 5 | **5** (closed-form references; §12.3) |
| Safety (safe to simulate, teaches safety) | 5 | 5 | 4 (hot liquids) | **5** (dilute solutions; PPE and glassware lessons) |
| **Total** | 25 | 25 | 28 | **34** |

**Recommendation: CL-01.** The heating curve is the best *second* experiment: simple and validated, and it exercises a different engine module.

### 25.2 Prototype scope

**In scope:**
- the 2D lab map and 2D workbench;
- CL-01 equipment (§9.4 subset) and substances;
- apparatus template and validator;
- engine: stoichiometry, charge-balance pH, indicators, volumetric uncertainty, three-value measurements;
- hazards HZ-PPE-1, HZ-GLASS-1, HZ-FILL-1, HZ-SPILL-2;
- notebook, report builder, auto-checked calculation criteria;
- detectors for CL01-E-RINSE-WATER, E-PARALLAX, E-MENISCUS, E-OVERSHOOT, E-INDICATOR, E-RATIO, E-UNITS, E-CONCORDANCE;
- ladder levels 1–4 and 6 (authored text);
- IndexedDB persistence, sync, and `chemlab-attempt` replay;
- DB migration M1 on an isolated database;
- the CAPS mapping shown as awaiting verification.

**Out of scope for the prototype:** 3D, AI hints, level-5 demonstrations, educator marking UI (educators view attempts read-only via RPC), other experiments, multiplayer.

### 25.3 Repository areas likely to change (Stage G)

| Path | Change |
|---|---|
| `src/chemlab/**` | **New**: engine, interaction, learning, lab, ui |
| `content/chemlab/**` | **New**: pack sources |
| `scripts/chemlab/**` | **New**: pack builder, reference solver, import-boundary check |
| `src/App.tsx` | Three small additions: lazy import, learner nav item, view case |
| `src/lib/router.ts` | Add `chemlab: 'ChemLab'` to `TITLES` |
| `public/sw.js` | Add a cache rule for `/chemlab/pack.*.json` (the static pack only; still no Supabase data) |
| `supabase/migrations/2027…_chemlab_foundation.sql` | **New** |
| `supabase/functions/chemlab-attempt/**` | **New** Edge Function (imports the engine) |
| `supabase/functions/learnora-ai/index.ts` | Phase 4 only: add the `chemlab` mode |
| `supabase/tests/behaviour/070_chemlab.sql`, `security_invariants.sql` | **New** / extended |
| `tests/e2e/chemlab-*.cjs` | **New** |
| `package.json` | Dev dependencies: `vitest` (and `@axe-core/playwright` when accessibility automation starts). Phase 6: `three`, `@react-three/fiber`. **Each needs owner approval.** |
| `.github/workflows/ci.yml` | Add pack build, vitest, Deno replay test, bundle budget |

**Deployment plan:** merge to the release branch → CI green → Cloudflare Pages preview (staging) with `chemlab.access` granted to pilot accounts only → educator UAT → owner sign-off → production (when production hosting exists, D3).

## 26. Acceptance criteria

Each criterion is a demonstrable, automated or scripted test, not a screenshot. The test IDs feed the backlog.

| ID | Acceptance test (Given / When / Then) | Proves | Automation |
|---|---|---|---|
| AT-1 | Given a pilot learner on a Tier A profile, when they open `/learner/chemlab`, then the 2D lab map loads within budget and the Workbench 1 station opens | Functioning laboratory environment; low-performance alternative | Playwright (CPU 4× throttle, 3G profile) |
| AT-2 | When the learner drags a burette onto the clamp's jaw, then a connection exists only if the clamp is on the stand; dropping it onto the flask neck is refused with the rule's reason | Meaningful, validated assembly | Playwright + validator unit test |
| AT-3 | Given a measuring cylinder in the titrant role, when validation runs at level 2, then a finding appears that does not name the burette | Hints don't reveal answers | Unit + e2e |
| AT-4 | The chemical inventory for CL-01 lists exactly the approved substances; Free Exploration lists only the school lab list | Context-sensitive inventory | Unit + e2e |
| AT-5 | Given seed S and the scripted ideal procedure, the engine's equivalence volume and pH points match T-AB-3 within tolerance in Node **and** Deno | Deterministic, real calculation | Vitest + deno test |
| AT-6 | When NaOH is added past the endpoint, then the flask colour state changes from "colourless" to "pale pink" between the reference pH values, and the displayed colour equals the engine's indicator state | State-responsive visualisation, visual truth | Playwright reading DOM + engine state |
| AT-7 | When the learner rinses the burette with water before filling, then their titre is larger than ideal by the modelled amount, and the results view attributes it to "technique: dilution" | Variables change outcomes; uncertainty attribution | Vitest + e2e |
| AT-8 | Three titres recorded; reload the page offline; the attempt and readings persist; reconnect; sync uploads exactly once | Persistent records; offline; idempotency | Playwright offline + DB check |
| AT-9 | Given a learner who calculates c(NaOH) with a 1 : 1 ratio, then `CL01-E-RATIO` is diagnosed (low confidence on first occurrence), a level-2 prompt appears, and after correction the reassessment item is scheduled | Mistake and recovery scenario | Fixture log + e2e |
| AT-10 | On submission, the server replay produces the same final hash; `status='verified'`; a tampered segment yields `unverified` with a reason | Integrity of assessed results | Deno test + behaviour SQL |
| AT-11 | The report builder produces all required sections from the notebook; raw readings show as originals with any corrections labelled | Structured laboratory report | e2e |
| AT-12 | The briefing shows the CAPS link with an "awaiting verification" label until the mapping is verified | Honest curriculum mapping | e2e |
| AT-13 | Full CL-01 completion using keyboard only, and with touch emulation on a 360×740 viewport; all targets ≥ 48 px | Android-compatible, accessible interaction | Playwright |
| AT-14 | Learner B cannot select learner A's attempts; an educator of another class cannot; the client cannot update `verified_results` | Security | Behaviour SQL 070 |
| AT-15 | With no AI provider configured (today's state), every hint level 1–4 and 6 still works | No AI dependency | e2e |

## 27. Technical risk register

| ID | Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|---|
| R-1 | A scientific error is published | Medium | High (trust) | Gates G1–G7, two-role review, independent reference solver, incident withdrawal | Scientific reviewer |
| R-2 | The CAPS mapping is wrong (the official document was not checked here) | Medium | High | All mappings labelled until verified; curriculum reviewer checks the official document | Curriculum reviewer |
| R-3 | Learners or schools treat ChemLab as a replacement for required practicals | Medium | High | Explicit copy; `simulation` ≠ `practical` evidence; educator guidance | Product |
| R-4 | Poor performance on low-end phones | Medium | High | 2D baseline, budgets in CI, device tier probe, Tier A test device (D6) | Engineering |
| R-5 | Scope creep toward a "general reaction simulator" | High | High | Closed-world reaction engine; the catalogue sequence is fixed in §11 | Product |
| R-6 | Reviewer bottleneck | High | Medium | Budget review time (D8); batch reviews per experiment | Owner |
| R-7 | The AI states non-engine facts | Medium | Medium | Structured context, server-built prompt, output filter, authored fallback | Engineering |
| R-8 | Hazard content misused | Low | High | Prohibited list, closed world, safety review, AI filter | Safety reviewer |
| R-9 | Engine non-determinism across JS engines | Low | High | Fixed-iteration algorithms, no `Math.random`, cross-runtime replay tests | Engineering |
| R-10 | The prerequisite migration (DEP-1) is not landed | Medium | Medium | The prototype can run without evidence write-back; enable it once landed | Owner |
| R-11 | Learner data left on shared devices (IndexedDB outbox) | Medium | Medium | Purge on sign-out; minimal data; documented trade-off; option to disable offline on shared devices | Engineering |
| R-12 | Staging writes hit production (shared DB) | Medium | High | D5: isolated database for all ChemLab work | Owner |
| R-13 | Bundle growth from 3D | Medium | Medium | 3D deferred to Phase 6, separate chunk, budget | Engineering |
| R-14 | Educators don't adopt | Medium | High | Co-design with pilot educators (D4); demonstration mode; class radar | Product |
| R-15 | Old offline attempts can't be replayed after engine upgrades | Low | Medium | Keep engine versions in the function bundle (D7) | Engineering |
| R-16 | 3D asset licensing | Low | Medium | Commission or create assets; record licences in the pack manifest | Owner |

## 28. Outstanding decisions and dependencies

| ID | Decision or dependency | Options | Recommendation |
|---|---|---|---|
| **D1** | Which branch is the release line for ChemLab work | `claude/stoic-clarke-ko83zo` (newest) / `staging/learnora-platform-v1` / merge to `main` first | Branch from the newest line the owner approves; resolve the stale `main` (prior audit TD10) |
| **D2** | Approve ChemLab as the full specification of 2.0's L-03, and its phase placement | Keep in 2.0 Phase 4 / pull the prototype earlier | Run the prototype after 2.0 Phase 1 content foundations, because it needs the competency framework |
| **D3** | Web hosting and R2 for assets | Cloudflare Pages + R2 / other | Pages for the app and pack; R2 only when 3D assets arrive |
| **D4** | Pilot school(s) and educators | n/a | A named partner. Not invented here. |
| **D5** | Isolated database for development | Supabase branch / separate staging project / CI-only | Disposable branch per phase (cost approval needed) |
| **D6** | Reference low-end Android device | n/a | Choose one widely used entry-level model in the pilot area and buy 1–2 units |
| **D7** | Engine-version retention for replay | 1 term / 1 year | Assignment window + one term, minimum |
| **D8** | Scientific and curriculum reviewers | Staff / contracted / university partner | Contract a qualified chemist and a CAPS Physical Sciences educator; budget per experiment |
| **D9** | New dependencies | vitest; axe-core; three; R3F | Approve vitest now (Phase 1); the others at their phases |
| **DEP-1** | Apply the `intelligence_foundation` migration (branch, not live) | n/a | Required for `simulation` evidence and misconceptions |
| **DEP-2** | A CAPS Physical Sciences competency framework imported through `import_competency_framework` | n/a | ChemLab can supply the practical-skills competencies; concept competencies come from 2.0 content work |
| **DEP-3** | Network access to `education.gov.za` (or a supplied copy of the CAPS PDF) for verification | n/a | The curriculum reviewer verifies offline from an official copy |

## 30. Implementation-ready development backlog

Sizes: **S** ≤ 3 days · **M** 1–2 weeks · **L** 2–4 weeks (one engineer). Every story's "done" includes its tests passing in CI.

### Epic E1: Laboratory foundation (Phase 1)
| ID | Story | Size | Depends | Acceptance |
|---|---|---|---|---|
| E1-1 | Add the `chemlab` learner route, nav item (entitlement-gated) and lazy workspace shell | S | D1 | FR-NAV-1 |
| E1-2 | Entry screen (Guided / Explore / Continue) with offline badges stubbed by real cache checks | S | E1-1 | FR-NAV-2 |
| E1-3 | Engine skeleton: contracts, state, `step`, hashing, seeded PRNG, worker RPC | M | D9 | NFR-2 unit tests |
| E1-4 | Import-boundary check script in CI | S | E1-3 | NFR-11 |
| E1-5 | Equipment records and SVGs for the CL-01 subset | M | E1-3 | Records validate |
| E1-6 | 2D workbench: slots, drag, select-then-place, rotate, inspect | L | E1-5 | FR-APP-1/2/5 |
| E1-7 | Connection model and compatibility rules; refusal reasons | M | E1-6 | FR-APP-3, AT-2 |
| E1-8 | Apparatus validator + titration template + reveal levels | M | E1-7 | FR-APP-4, AT-3 |
| E1-9 | Device-tier probe (2D-only build path for now) | S | E1-1 | §22.2 |
| E1-10 | 2D lab map with stations and the safety station | S | E1-6 | AT-1 |

### Epic E2: Scientific foundation (Phase 2)
| ID | Story | Size | Depends | Acceptance |
|---|---|---|---|---|
| E2-1 | Content-pack format, builder, hashing, manifest with review status | M | E1-3 | G1 |
| E2-2 | Elements table and molar-mass derivation | S | E2-1 | T-ST-1, T-ST-5 |
| E2-3 | Reaction records + atom and charge balance checker; closed-world resolver; inert pairs | M | E2-1 | G2, FR-SIM-3 |
| E2-4 | Stoichiometry module | M | E2-2 | T-ST-* |
| E2-5 | Independent reference solver (separate author) + golden files | S | none | §12.3 tables reproduced |
| E2-6 | Charge-balance pH solver (strong, mono- and diprotic weak) | M | E2-4 | T-AB-1..3, property tests |
| E2-7 | Indicator model and colour state | S | E2-6 | AT-6 |
| E2-8 | Volumetric instruments: resolution, tolerance, technique effects; three-value measurements | M | E2-6 | AT-7 |
| E2-9 | Hazard scenario DSL + the four prototype scenarios | M | E1-8 | FR-SIM-5 |
| E2-10 | Migration M1 + behaviour test 070 + invariants (isolated DB) | M | DEP-1, D5 | AT-14 |
| E2-11 | `chemlab-attempt` Edge Function: start, segments, submit, replay | M | E2-10 | AT-10 |
| E2-12 | Release registry + `chemlab_publish_release` gate + review records | M | E2-10 | G5 |
| E2-13 | Vitest + Deno replay jobs in CI; bundle budget check | S | E2-11 | G3, G4 |

### Epic E3: Prototype experiment CL-01 (Phase 3)
| ID | Story | Size | Depends | Acceptance |
|---|---|---|---|---|
| E3-1 | CL-01 definition, substances, true-concentration range, rubric | S | E2-* | Reviewer approval |
| E3-2 | Briefing, safety review and PPE step | S | E3-1 | AT-12 |
| E3-3 | Dispense actions: pipette, burette tap and drop, swirl | M | E2-8 | AT-5 |
| E3-4 | Burette and pipette close-ups with parallax | M | E3-3 | AT-7 |
| E3-5 | Results table and immutable raw data | S | E3-4 | FR-NB-2 |
| E3-6 | Notebook (12 sections) + IndexedDB + sync queue | M | E2-11 | AT-8 |
| E3-7 | Calculation step checker on the learner's own data | M | E2-4 | FR-NB-4 |
| E3-8 | Report builder | M | E3-6 | AT-11 |
| E3-9 | Results view: ideal / modelled / measured | S | E3-7 | FR-SIM-4 |
| E3-10 | Accessibility pass: keyboard, screen reader, colour names, 48 px | M | E3-* | AT-13 |
| E3-11 | Service-worker pack cache + "Available offline" truthfulness | S | E3-6 | NFR-6 |

### Epic E4: Recovery (prototype part, then Phase 4)
| ID | Story | Size | Depends | Acceptance |
|---|---|---|---|---|
| E4-1 | Error classifier framework + the eight prototype detectors with fixtures | M | E3-* | AT-9 |
| E4-2 | Confidence rules + interventions table write | S | E4-1 | §14.2 |
| E4-3 | Ladder UI (levels 1–4, 6) with authored hints | M | E4-1 | AT-15 |
| E4-4 | Reassessment item scheduling (existing spaced practice) | S | E4-3, DEP-1 | §10.1 step 17 |
| E4-5 | (Phase 4) Level-5 recorded demonstrations | M | E4-3 | FR-LRN-2 |
| E4-6 | (Phase 4) `learnora-ai` `chemlab` mode + output filter + feature row | M | E4-3 | §15.2 tests |
| E4-7 | (Phase 4) Evidence write-back (`simulation`, `assisted`) | S | DEP-1 | FR-LRN-4 |

### Epic E5: Educators and adults (Phase 5)
| ID | Story | Size | Depends |
|---|---|---|---|
| E5-1 | `chemlab_assign` RPC + educator assign UI | M | E2-10 |
| E5-2 | Class overview (misconception radar) | M | E4-2 |
| E5-3 | Attempt inspector | M | E2-11 |
| E5-4 | Report marking + audit | M | E3-8 |
| E5-5 | Guardian summary card in Parent 360 | S | E4-2 |
| E5-6 | Institution coverage report | S | E5-1 |
| E5-7 | Demonstration mode | M | E3-* |

### Epic E6: Expansion (Phases 3 continued, 6 and 7)
CL-04, CL-06, CL-07, CL-02, CL-08, CL-03 and CL-05 (each M–L, including validation). 3D room and bench (L). Analytical lab (L). Collaborative mode (L). Authoring UI that opens pull requests (L).

---

**Next step:** owner review. I will start implementation only after explicit approval of named phases and decisions D1, D5 and D9 at a minimum.
