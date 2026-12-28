# Learnora Virtual Science Labs: Phase 0 audit

Audit date: 26 December 2026. Repository `officialdawg25-ai/Learnora-`, branch `main` at `77cbb44`.
Statuses: **VERIFIED** (seen in code, data or a test run), **PARTIAL**, **INFERRED**, **PROPOSED**, **BLOCKED**.

## Context corrections

- `staging/learnora-platform-v1` was last updated on 23 November 2026 and has no commits that `main` lacks (`main` is 79 commits ahead). Work continues on `main` through the session branch, as in earlier stages. **VERIFIED**
- The live site is the Cloudflare Worker `learnora` at `learnora.officialdawg25.workers.dev`, rebuilt by Workers Builds on every push to `main`. `learnora-staging.pages.dev` serves an older build. There is no separate staging deployment that tracks `main`. **VERIFIED**

## What already exists (ChemLab)

ChemLab is much further along than a generic demo. These parts are kept, and later work builds on them.

| Area | Finding | Status |
|---|---|---|
| Simulation engine | `src/chemlab/engine`: a pure, deterministic, seeded reducer (`stepLab`). Rendering never computes science: the scene draws engine view functions. Models cover stoichiometry, charge-balance pH, indicators, volumetric tolerance, heat and latent heat, gas laws, Nernst, Arrhenius with surface area, curated precipitation and solubility. Pairs that are not modelled say so instead of inventing a result. | VERIFIED |
| Thermal model (heating curve) | `thermalStep`: power in from the hotplate dial (40 W per step), heat loss to the room (0.6 W/K), vessel heat capacity, c = 4.18 J/(g·K), Lf = 334 J/g, Lv = 2257 J/g, boiling at 101.3 kPa. The 0 °C and 100 °C plateaus come out of the energy balance; nothing is scripted. Constants are tagged by model level and marked "candidate" until scientific review. | VERIFIED |
| Experiments | CL-01 and CL-02 (titrations), CL-03 (reaction rate), CL-04 (heating curve), CL-05 (sand and salt), CL-06 (precipitation and conservation of mass), CL-07 (Boyle), CL-08 (galvanic cell), and Free Exploration. Each has equipment, a procedure, safety notes, data fields, a rubric and engine tests. | VERIFIED |
| Apparatus assembly | Typed locations (`on-stand`, `in-clamp`, `under`, `in-top`, `on-hotplate`, `bridge` and more), with checks on which combinations are allowed. "Check my apparatus" returns findings with a hint and a reveal level. | VERIFIED, but menu-driven (no free placement or dragging) |
| Measurement integrity | Each reading records the true value, the displayed value and the effects (resolution, calibration, parallax, technique). Raw notebook records are permanent: a correction is kept beside the original. | VERIFIED |
| Actions / Guide / Notebook | Actions match the selected item (e.g. "Set the hotplate dial", "Read the thermometer (eye level)"). The Guide has steps that tick off from engine state, with a 4-level hint ladder and assignment hint policies. The Notebook has data fields, observations and an instrument log. | VERIFIED |
| Report and assessment | Automatic calculation checks against the learner's own data, rubric scoring, a comparison with ideal values, and AI explanations limited to an engine fact sheet with no personal data. | VERIFIED |
| Server verification | Edge Function `chemlab-attempt` replays the action log and compares state hashes. 9 `chemlab_*` tables in the live database, all with RLS and a policy. | VERIFIED (database checked 26 Dec 2026) |
| Educator and guardian | Assignments, attempt inspection, guardian summary. | VERIFIED (code and tests) |
| Offline | Practice attempts are saved on the device. After one online visit, the lab loads from the service-worker cache. | VERIFIED in the browser (e2e). Not verified inside the Android app. |
| Phone care | The scene draws only on change, resolution is capped and adapts, and losing the GPU context falls back to the item list. | VERIFIED (e2e checks that an idle lab makes no draw calls) |
| Accessibility | Every action works without the 3D view. axe WCAG A/AA scans of the chooser, lab and report pass. | VERIFIED |

## Weaknesses found (baseline screenshots, 393×851 and 1366×860)

| Finding | Status |
|---|---|
| Hands are a box palm with capsule fingers and a cylinder forearm. | VERIFIED |
| The room is bare: flat walls, one long empty bench, no wall cabinets, fume cupboard, windows or floor texture. | VERIFIED |
| Glassware is plain lathe cylinders with flat transparency. There is no environment reflection, rim, spout or graduations (except the burette). The thermometer is a thin line, almost invisible at normal distance. | VERIFIED |
| Nothing casts a shadow or is grounded, so items appear to float on the bench. | VERIFIED |
| The experiment title over the 3D view is light grey on a light wall (contrast failure the axe scan cannot see over a canvas). | VERIFIED |
| Heating curve: 25 separate manual input boxes and no graph. A learner cannot see their curve in the lab or in the report. | VERIFIED |
| Heating curve: each 30 s cycle takes about 8 taps (Wait → amount dialog → item → stir → item → read → notebook tab → type → record). | VERIFIED |
| On phones the ChemLab entry is only in the slide-out menu. | VERIFIED (a design choice, not a defect) |
| Interaction is select-then-choose-an-action. There is no picking up by dragging, free positioning or rotation. | VERIFIED |
| PhysicsLab does not exist. | VERIFIED |
| Curriculum links are all "awaiting verification", and the content pack is `0.1.0-draft`. | VERIFIED (correctly labelled in the app) |

## Decisions

1. **Keep the engine, assembly rules, measurement integrity, server replay and learning layer.** They already meet the brief's "simulation is the source of truth" rule. Replacing them would be a regression.
2. Do not introduce React Three Fiber now. The scene is a plain three.js class with on-demand rendering tuned for phones. Moving it would add bundle weight and risk for no functional gain. Revisit when PhysicsLab needs a second scene. **PROPOSED**
3. Visual upgrade inside the existing renderer: an environment map for reflections, physical glass, grounding shadows, rebuilt hands, room furniture and readable instruments. No external models, so there is no licensing question and no download cost. **This stage**
4. Heating curve vertical slice: a live graph built from recorded readings, one-tap recording of the reading just taken, and a one-tap 30 s wait. **This stage**
5. PhysicsLab, drag-and-drop placement, a rigid-body physics library and a data-driven multi-subject catalogue are later stages (below).

## Stage plan

| Stage | Scope | Status |
|---|---|---|
| 1 | This audit | done |
| 2 | Visual foundation in the existing renderer | done (see below) |
| 5 | Heating curve vertical slice (graph, fast data capture, report graph) | done (see below) |
| 3–4 | Direct manipulation: drag to move, snap to compatible attachment points (same engine actions underneath), rotate to inspect | Drag and drop done (below). Rotate-to-inspect not built. |
| 6 | Chemistry expansion on the same systems | Correction: the qualitative-analysis set (anion tests with silver nitrate and barium chloride on an unknown) already exists as CL-06, so nothing was duplicated. New experiments (for example cation or flame tests) need new reaction models and science review: PROPOSED. |
| 7 | PhysicsLab: separate room, deterministic engine on the ChemLab pattern, first experiment | Done for the simple pendulum (PL-01), as practice only (below). |
| 9 | Discipline/grade/topic catalogue with verified CAPS references | Catalogue built, showing the draft grades and topics, each marked awaiting verification (below). Verified CAPS references: BLOCKED on review by subject educators. |
| 11 | Low-end Android profiling | BLOCKED here: no device or emulator in this environment |

## Stage 2 and 5 results (26 December 2026)

### What changed

| Change | Status |
|---|---|
| Glass is physically based (`MeshPhysicalMaterial`: clearcoat, ior 1.47) and reflects a generated room environment map (`RoomEnvironment` through PMREM, built once on the GPU, no download). Transmission is not used: it renders the scene twice, too costly for entry-level phones. | VERIFIED (screenshots) |
| Beakers have a rolled rim, a spout and white printed graduations. The 250 mL beaker is marked every 25 mL and labelled every 50 mL; the 100 mL beaker every 10 mL, labelled every 20 mL; the measuring cylinder every 5 mL, labelled every 10 mL. Each mark sits at the height that holds that volume in the vessel's own profile, so the print agrees with the liquid drawn from the engine's volume. | VERIFIED (code; visible in screenshots) |
| The thermometer has a white enamel scale strip (every 2 °C, numbered every 20 °C) behind a thicker red thread. | VERIFIED (screenshots) |
| Items standing on a surface get a soft contact shadow (a textured quad, not shadow maps). | VERIFIED (screenshots) |
| Water is clearer, with a 1.33 refractive-index highlight. Ice is irregular faceted pieces instead of boxes. | VERIFIED (screenshots) |
| The room has a tiled splashback, a floor-tile texture, a dark bench edge, under-bench doors with handles, a plinth, four glass-fronted wall cabinets with reagent bottles, a window, and a fume cupboard at the far end. | VERIFIED (screenshots) |
| Hands are rebuilt: a sculpted palm, three-segment fingers, a two-segment thumb, a wrist and a cuff. Same API, so gloves and lab-coat sleeves still recolour them. | VERIFIED (screenshots). They are still procedural, not scanned or rigged models. |
| "Go to item" now walks the learner up to arm's length of the item (closer on a portrait phone), so apparatus fills the view. | VERIFIED (screenshots) |
| The experiment title over the 3D view is a dark pill (contrast fix). | VERIFIED |
| Live graph (`learning/graphs.ts`, `ui/DataGraph.tsx`) for the heating curve, reaction rate and Boyle's law, in the Notebook and the report. It plots only the learner's recorded values, latest record per slot, and draws corrected points hollow. | VERIFIED (unit and e2e tests) |
| One-tap recording: after a reading, a card offers "Record as …", pre-selecting the empty time slot nearest the running stopwatch. The learner can pick another slot. Nothing is recorded without that tap. | VERIFIED (e2e) |
| A "Wait 30 s" action. One reading cycle is now Wait 30 s → stir → read → record (4 taps instead of about 8). | VERIFIED (e2e) |
| Long time series in the Notebook show recorded slots plus the next two, with "Show all time slots". | VERIFIED (e2e) |
| Engine fix: pouring from the crushed-ice jar used to deliver room-temperature liquid water. It is now refused ("scoop it"), and the pour action is no longer offered for ice or metal. The server copy is synced but not yet deployed (CI has no SUPABASE_ACCESS_TOKEN). The engine version stays 0.2.0, because the state hash includes it: a bump before the function is redeployed would fail every verification. | VERIFIED (unit test) |
| Guide fix: the "switch the hotplate on" step stayed ticked only while the hotplate was on, so switching off at the end (the next step) unticked it. It now stays done once it happened. | VERIFIED (e2e) |

### End-to-end acceptance test

`tests/e2e/chemlab-heating.cjs` runs the whole slice through the real UI, at 1280×900 and at phone size (393×851, touch), with Supabase mocked. Steps: goggles → beaker onto the hotplate → scoop 100 g of ice → thermometer in → apparatus check → starting reading → stopwatch → heat on → 16 cycles → heat off → Notebook graph → Guide → report → submit.

The temperatures come from the engine's thermal model. One run at dial 6 read 0, 0, 0, 0, 9, 24, 38, 51.5, 64.5, 77.5, 89.5, 100, 100, 100, 100, 100 °C. The test checks:
- the melting plateau at 0 °C;
- that the temperature never falls while heating;
- the boiling plateau;
- 0.5 °C resolution;
- that the graph has exactly 17 points with labelled axes;
- that every Guide step is ticked;
- the server-replay request;
- that the melting and boiling points are judged correct from the learner's own data;
- axe WCAG 2 A/AA on the lab and the report;
- no page errors.

It runs in `npm run test:e2e`, both sizes.

### Still open

| Item | Status |
|---|---|
| Rotate-to-inspect | PROPOSED |
| Verified CAPS references | BLOCKED on curriculum review |
| Frame rate and memory on a low-end Android phone | BLOCKED here: tested in headless Chromium with software WebGL only, no device |
| Offline in the Android app | Not claimed: verified in the browser only |
| Several toasts can stack over the 3D view on a phone during fast recording | Fixed: at most two on a phone (tested) |

## Stages 3–4, 7 and 9 results (26 December 2026)

| Item | What was built | Status |
|---|---|---|
| Drag and drop (ChemLab) | Press an item in the 3D view and drag it onto another item, a bench position or the cupboard, with a mouse or by touch. A drop becomes the same engine actions the action list offers (take, then fit / stand on / put down / return), so it is in the action log, replays, and is server-verifiable. When the target offers no placing action (a beaker dropped on a flask means pouring), the item stays in hand and the target is selected so the learner chooses what to do and how much. | VERIFIED: `tests/e2e/chemlab-drag.cjs`, real mouse and touch events, desktop and phone |
| Phone notices | At most two notices over the 3D view on a phone, four on larger screens; a repeated notice replaces itself. | VERIFIED (e2e) |
| PhysicsLab engine | `src/physicslab/engine/pendulum.ts`: a seeded, deterministic reducer. The finite-amplitude period series is tested against the exact elliptic-integral value up to 40°. It models light damping. Readings keep true and displayed values: metre rule (1 mm), calipers (0.1 mm), protractor (1°), and a hand stopwatch with human reaction time (σ ≈ 0.07 s per timing, tested over 400 seeds). | VERIFIED (17 unit tests) |
| PhysicsLab room | A separate 3D room with its own look: sage walls, timber floor and bench, chalkboard, physics kit on a shelf. It holds a retort stand with a split-cork clamp, string and brass bob, metre rule, protractor, calipers and stopwatch. The swing is animated from the engine's period; readings come from the engine only. It keeps ChemLab's phone safeguards (on-demand drawing, resolution caps, context-loss fallback). | VERIFIED (screenshots); frame rate on a phone not measured |
| PL-01 experiment | Actions, a hinted Guide, and a Notebook separating learner readings from calculated T and T². The T²-against-L graph has a best-fit line through the origin, labelled as calculated. g is checked against the learner's own data, with an automatic technique rubric: range of lengths, 10 oscillations, small angle, radius added. | VERIFIED: `tests/e2e/physicslab.cjs`, desktop and phone, with g computed independently by the test from the recorded values |
| PhysicsLab limits | Practice only: attempts are saved on the device. They are not sent to a teacher, not verified by the server (no new tables or Edge Function were added), and not mapped to CAPS. The app states this on the home page, the brief and the report. | VERIFIED (e2e checks the wording) |
| Catalogue | On the ChemLab home: all 9 ChemLab experiments and PL-01, sorted by draft grade. Grades and topics appear exactly as drafted in the content files, every row is marked "Awaiting verification" or "Not yet mapped", and the cards say "(draft)". | VERIFIED (e2e, axe) |
| "Go to item" with a resting mouse | Fixed a bug present since 21 December. While the camera turned towards an item chosen from the list, a mouse resting over the 3D view could replace that choice with whatever passed under it. A slow CI runner hit this in the new drag test. Hover picking now waits until the mouse moves again. | VERIFIED: the drag test passes at normal speed and with 4× and 6× CPU slowdown (`E2E_CPU_SLOWDOWN`). The CI case itself (item left in the cupboard) could not be reproduced locally; CI is the check. |
| Shared three.js | three.js is one named chunk (`three3d`, 123 kB gzip), shared by both rooms. ChemLab's 3D download is unchanged: 137.7 kB, was 137.1 kB. PhysicsLab adds 14 kB. | VERIFIED (`npm run check:bundle`) |

## PhysicsLab: Hooke's law (PL-02) and Ohm's law (PL-03), 26 December 2026

| Item | What was built | Status |
|---|---|---|
| PL-02 engine (`src/physicslab/engine/hooke.ts`) | Seeded reducer. Each spring has its own k (22–28 N/m), so the answer comes from the learner's data. Slotted masses are labelled 50 g and are within ±1 %. Pointer read on a metre rule: 1 mm resolution, σ 0.5 mm at rest, σ 4 mm while the hanger still bounces. Past a 4.0 N elastic limit, a simplified linear-hardening model gives a permanent set and the spring no longer obeys F = kx. A labelled 400 g stays elastic for every seed; 450 g does not. | VERIFIED (unit tests) |
| PL-03 engine (`src/physicslab/engine/ohm.ts`) | Seeded reducer with an exact circuit solution for whatever the learner wires: each meter in series, in parallel, or not connected. Resistor 100 Ω ±5 %, 0.5 W rating (flagged above about 7 V, not destroyed). Supply dial within ±2 %. Ammeter: 1 Ω burden, 200 mA fuse; it blows when the ammeter is wired across the resistor and is replaceable. Voltmeter: 10 MΩ. Each meter has a fixed calibration error and ±1 digit flicker. | VERIFIED (unit tests) |
| Analysis | F against x (k = gradient) and V against I (R = gradient), each a least-squares line through the origin from the learner's own records. Calculated columns are labelled: F = mg and x for Hooke, I in A and V ÷ I for Ohm. The learner's value is checked within 1 % of what their own data gives. Rubrics: Hooke checks range, zero reading, readings at rest and the elastic limit; Ohm checks range, correct wiring and the power rating. | VERIFIED (unit tests). A careful learner's k is within 3 % of the spring's true k (mean error under 1 %) and R within 1.5 %. |
| 3D rooms | Both use the shared PhysicsLab room (`three/room.ts`); the pendulum was moved onto it unchanged. The spring stretches to the engine's pointer position and bobs until steadied, with slotted masses on the hanger and spares on the bench. The circuit's leads are drawn as wired; the meter displays and supply panel show the engine's values. | VERIFIED (screenshots, desktop and phone); frame rate on a phone not measured |
| Through the UI | `tests/e2e/physicslab-linear.cjs`, desktop and phone: both whole experiments, with the test computing k and R independently from the recorded values. It also blows the ammeter fuse on purpose, then replaces it. Checks the graph, guide, report, rubric, saving, WCAG 2 AA, and no page errors. | VERIFIED |
| Limits | As for PL-01: practice only, saved on the device, not sent to a teacher, not verified by the server, not mapped to CAPS. The catalogue lists all three as "Not yet mapped". | VERIFIED (e2e) |

## Settings, safety, optics (PL-04) and practical skills, 27 December 2026

| Item | What was built | Status |
|---|---|---|
| Display quality (Phase 12) | A "3D display on this device" choice on both lab home pages. Options: Automatic (suggested from device memory and touch input; same settings ChemLab used before), Low (1×, no antialiasing), Balanced (1.5×), High (2× with antialiasing) and Simplified. It is stored on the device and applies to ChemLab and PhysicsLab. | VERIFIED: `tests/e2e/science-settings.cjs` (desktop) |
| Simplified laboratory (Phase 12) | With Simplified chosen, no 3D view is created and three.js is not downloaded. Every action, reading, record and report works the same through the panel, and the lab says so. | VERIFIED (e2e: no canvas in either lab; actions still offered and run) |
| Keyboard (Phase 12) | 1–9 choose an action, N opens the Notebook and G the Guide in every PhysicsLab experiment, as in ChemLab. Before this, the numbers were shown but did nothing. | VERIFIED (e2e, keyboard only) |
| Safety (Phase 13) | PhysicsLab briefs need "I have read the safety points" ticked before entering. Both labs' briefs state that a simulation does not certify the learner to do the procedure in a real laboratory. | VERIFIED (e2e) |
| PL-04 engine (`src/physicslab/engine/lens.ts`) | Seeded thin-lens reducer. Each lens has its own f (9.5–15.5 cm). A real image forms only when u > f. The blur patch b = A·\|s − v\|/v (4 cm aperture); the image counts as sharp below 0.5 mm, so depth of focus, as on a real bench, is the main error in v. The learner is told whether each screen move made the image sharper or more blurred. Rule readings 1 mm, σ 0.5 mm at each end. Aberrations and lens thickness are not modelled. | VERIFIED (8 unit tests: lens formula, no-image case, blur law, a learner refocusing always reaches a sharp image, refusals, determinism) |
| PL-04 analysis | uv against (u + v), best-fit line through the origin, gradient f, from the learner's records. Rubric: range, read in focus, both magnified and diminished images, f within 1 % of their own data. | VERIFIED: a careful learner's f is within 2 % of the lens (mean under 1 %) over 40 seeds |
| PL-04 scene | Optical bench with metre rule, lamp box with cross-wire, lens in holder, white screen showing the image with the engine's blur and magnification, and two principal rays that stop at the screen. | VERIFIED (screenshots, desktop and phone); frame rate on a phone not measured |
| PL-04 through the UI | In `physicslab-linear.cjs`, desktop and phone. The test focuses by "sharper / more blurred" feedback only, records six pairs, computes f itself and checks the app agrees. It also checks the graph, guide, rubric, report, WCAG 2 AA and no page errors. The first run caught the test itself recording unfocused pairs: the rubric gave 0 for focus, as it should. | VERIFIED |
| Practical skills (Phase 14) | "Your practical skills" on the PhysicsLab home. The technique checks of the learner's written reports are grouped into four areas: measurement technique, experimental procedure, safe and careful use of apparatus, and analysis and calculation. Each area shows how many checks were met and what to try next, plus the hints used. It is replayed from attempts already on the device: nothing new is stored, no identity or progress record is added, and nothing is sent to a teacher. Wording is neutral ("Next to practise", never a negative label). | VERIFIED (3 unit tests; e2e after each report, desktop and phone) |

## Seven more PhysicsLab practicals, Science Labs home, challenges and rotate-to-inspect, 27 December 2026

- **PL-05 to PL-11.** Newton's second law, kinetic friction, momentum, energy on a ramp, motor power, Snell's law and resistor networks. Each has a seeded engine with instrument resolution and technique effects (friction compensation, steady pulling, air supply, vertical height, timing between marks, centring the ray, power rating). Unit tests run simulated careful learners over 30 seeds; each must recover the engine's hidden value within the stated tolerance and score full marks. Careless technique must lose the matching mark. A browser flow per experiment runs at desktop and phone size (`physicslab-more.cjs`). The test computes the result itself from the recorded values and checks that the app agrees.
- **Ammeter auto-ranging (PL-11).** The ammeter reads 0.01 mA below 20 mA. With a fixed 0.1 mA step, the networks test found the formulas disagreeing by 1.7 % at small currents. That was a resolution artefact, not physics.
- **Challenges.** For PL-02 to PL-11 there is no Guide, no hints and no one-tap record. A challenge is met only with a correct result and every technique check. It is stored apart from the practice attempt (`challenge:PL-xx`), so neither overwrites the other.
- **Science Labs home.** My Laboratory, Laboratory Notebook, practical skills across both labs, ways to work and the catalogue. It reads each lab's own store (read only) and replays the attempts; it stores nothing new.
- **ChemLab practical skills.** Built from automatically checked criteria only.
- **Pendulum frequency.** A frequency column, f = 1/T.
- **Rotate-to-inspect.** Available in ChemLab.
- **Phone layout fix.** On a 393 px phone, the wide PL-07 results table made the whole report page wider than the screen, so the page panned sideways. The page is now capped at its container width and wide tables scroll inside a keyboard-focusable region.
- **Test fix.** The Hooke zero-return check failed when a reading was exactly 2 mm away, because 0.159 − 0.157 is 0.0020000000000000018 in floating point. It now compares in whole millimetres.

## Master prompt: status by phase

Statuses: DONE (built and tested here), PARTIAL (built for the experiments listed, the rest not), BLOCKED (needs something this environment cannot provide), NOT BUILT.

| Phase | Status | Detail |
|---|---|---|
| 0 Audit | DONE | This document. |
| 1 Visual foundation | PARTIAL | Built: modelled glassware, materials, lighting and hands in ChemLab, and a separate PhysicsLab room. Not built: photographic or scanned assets, or realistic hand models. |
| 2 Interaction engine | DONE for what is built | Action panel, item list, drag-and-drop (mouse and touch), keyboard, the cupboard as the equipment inventory, and rotate-to-inspect in ChemLab: any item can be inspected on its own and turned by drag, arrow keys or buttons, with facts from the equipment pack. Inspecting is view only and sends no engine action (`chemlab-inspect.cjs` checks the saved attempt is unchanged). PhysicsLab has no inspect view. |
| 3 Assembly engine | PARTIAL | ChemLab assembly (fit, stand on, put down, return) is validated by the engine. PhysicsLab assembly covers hanging masses, wiring meters, choosing and connecting resistors, placing lens and screen, hooking the trolley string, propping a ramp and loading gliders. There is no general free-form assembly. |
| 4 Equipment library | PARTIAL | Only the equipment the 9 ChemLab and 11 PhysicsLab experiments use. |
| 5 Simulation engines | DONE for what is built; server checker NOT DEPLOYED | Engines: chemistry (`chemlab-engine/0.2.0`) and eleven PhysicsLab engines (pendulum, Hooke, Ohm, lens, Newton II, friction, momentum, energy, power, refraction, resistor networks), all seeded, deterministic and replayable. The server checker for teacher-set ChemLab practicals (`supabase/functions/chemlab-attempt`) is built and tested in CI. Listing the production project on 27 December 2026 showed it is **not deployed**, so assessed attempts cannot be started or verified in production yet. CI's deploy job now has a `SUPABASE_ACCESS_TOKEN`, but the Supabase CLI refuses to deploy without `--yes` in a non-interactive run, and nothing was changed. Adding `--yes` would deploy `chemlab-attempt` and `learnora-ai` to production on every push to main, and needs the owner's approval. |
| 6 §9.1 Chemistry | DONE | Heating curve, sand and salt, titration (two), precipitation and ion tests, plus a galvanic cell, rate of reaction and free exploration. |
| 6 §9.2 A Circuits | DONE | Ohm's law (meter wiring, fuse), and resistors in series and in parallel (PL-11): the learner chooses which of three resistors to include and how to connect them, measures each network and compares it with the formulas from their own single-resistor values; a resistor run above its power rating loses the care mark. |
| 6 §9.2 B Optics | PARTIAL | Converging lens (focal length) and refraction through a semicircular block (Snell's law, refractive index, with the off-centre error modelled). Not built: reflection, diverging lenses, total internal reflection. |
| 6 §9.2 C Pendulum | DONE | Period, frequency (f = 1/T column), T² against L, g. |
| 6 §9.2 D Mechanics | DONE | Springs (Hooke), Newton's second law with friction compensation and constant total mass, kinetic and static friction, momentum in a collision on an air track, energy on a ramp (with rolling losses), and work and power of a motor. |
| 7 Actions / Guide / Notebook | DONE | In both labs: hinted Guide, permanent raw records with corrections, calculated columns labelled. |
| 8 Science Labs home | DONE for what is built | A Science Labs home with My Laboratory (every attempt on this device, both labs), a Laboratory Notebook (every recorded value, corrections shown), practical skills across both labs, the implemented ways to work, and the catalogue. Modes: Guided (both labs), Free Exploration (ChemLab), Challenges (PhysicsLab PL-02 to PL-11: no Guide, hints or one-tap record; met only with a correct result and every technique check), Practical Assessments (ChemLab, set by a teacher). Discovery fields: title, discipline, draft grade and topic, objectives, safety, mode. Duration is not shown because none has been measured. |
| 9 Catalogue and curriculum | PARTIAL; CAPS BLOCKED | The catalogue lists 20 experiments (9 ChemLab, 11 PhysicsLab). CAPS references need review by a physical sciences educator: ChemLab rows say "Awaiting verification", PhysicsLab rows "Not yet mapped". |
| 10 Data-driven architecture | DONE | ChemLab content pack; PhysicsLab experiments as definition objects (`LinearExperiment`) served by one generic lab. |
| 11 Technical architecture | DONE | Lazy-loaded 3D (one shared three.js chunk), IndexedDB attempts, seeded replay, bundle budget enforced in CI. |
| 12 Mobile performance and accessibility | PARTIAL; device BLOCKED | Built: quality profiles, Simplified mode, on-demand drawing, resolution caps, context-loss fallback, keyboard, reduced motion (camera turns snap, the spring does not bob), WCAG 2 AA checks. Not measured: frame rate and memory on a real low-end phone (no device here). Offline: tested in the browser (`chemlab-offline.cjs`), not claimed for the Android app. |
| 13 Safety | DONE for what is built | ChemLab: PPE prompt, hazard dialogs, safety lists. PhysicsLab: safety lists and acknowledgement; over-loading a spring or over-rating a resistor costs rubric marks and is never a correct answer. Real-world notice in both labs. |
| 14 Learning intelligence | DONE for what is built | Practical skills summaries from the learner's own written reports: on the PhysicsLab home, the ChemLab home (automatically checked criteria only; educator-marked ones are not counted) and across both labs on the Science Labs home. Replayed on the device, never stored; wording describes what the reports show and never labels the learner. |
| 15 UX and visual QA | DONE for what is built | Screenshots reviewed at 393×851 and 1280×900 for every new screen. Framing problems found were fixed: the PSU crop, phone distance, the lens bench crop, the Newton runway now at the bench end so the hanger hangs clear, the momentum blower behind the track, the energy timer in view, the power winch pulled back, and refraction rays drawn as visible tubes. |
| 16 Testing | DONE | 245 unit tests (50 node, 195 vitest) and 904 browser checks (desktop and phone), all run in CI. |
| 17 Delivery | DONE | Main deploys to the live site automatically; the Android app loads the live site. |
