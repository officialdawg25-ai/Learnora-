# ChemLab implementation status

Updated 21 December 2026. This page records what is built and tested, and what is still open. It does not replace the blueprint: the section numbers refer to it.

## Summary

ChemLab runs end to end inside the learner portal. A learner can open a practical, work in a first-person 3D laboratory, record readings, write a report and submit it, and the server replays the attempt to verify it. Educators can assign practicals and inspect attempts, and guardians see a summary.

**It is not ready to publish to learners as verified teaching content.** The content pack is `0.1.0-draft`, and every curriculum link and scientific value is marked *awaiting verification* until the reviewers in §28 (D8) sign it off. The app says so on every ChemLab screen.

## Built and tested

| Area | What exists | How it is tested |
|---|---|---|
| Simulation engine (`src/chemlab/engine`) | A pure, deterministic TypeScript reducer. Its models cover stoichiometry, charge-balance pH, indicators, volumetric uncertainty, heat and phase change, ideal gases with adiabatic relaxation, Nernst potentials, Arrhenius rates with surface area, curated precipitation, solubility and crystallisation. Combinations it does not model produce a "not modelled" message, never an invented result. | 84 vitest tests, including hand-calculated reference values and replay determinism. A Deno test replays the same actions on the server. |
| Experiments | CL-01 to CL-08 (guided), plus Free Exploration. | Each experiment has engine tests for the ideal procedure and for technique errors (see `experiments.test.ts`). |
| 3D laboratory (`src/chemlab/three`) | First-person room, bench, cupboard, hands, apparatus models and liquid colours, all driven from engine state. | Browser e2e (`tests/e2e/chemlab.cjs`) and screenshots. |
| Learning layer | Procedures with four-level hint ladders, notebook with permanent raw readings, report with automatic calculation checks and rubric scoring, and "how close were you" values shown after submission. | e2e: chooser to verified report on CL-07. |
| Server verification | Migration `20261221003622_chemlab_foundation.sql`, Edge Function `chemlab-attempt` (start, then submit, then replay and compare hashes), and educator, guardian and institution RPCs. | CI `database` job: PG17 replay and behaviour test `080_chemlab.sql`. CI `edge-functions` job: Deno check and tests. |
| AI explanations (§15) | Mode `chemlab` in `learnora-ai`, metered by `ai.chemlab.explain`. The browser sends a fact sheet built from the engine's output; the model is told to explain only from it. No name, email or class is sent, and the learner can see exactly what is sent. | Unit tests on the fact sheet; e2e checks the request carries no personal identifiers. The feature is granted to no plan yet, so learners currently see "not included in your plan". No provider output has been reviewed. |
| Offline (AT-8, web) | Practice attempts are saved on the device. After one online visit, the app shell, ChemLab and the 3D lab load from the service-worker cache, and an attempt resumes with its readings. Verification waits until the learner is back online. | `tests/e2e/chemlab-offline.cjs` |
| Accessibility (§22) | WCAG 2 A/AA scan (axe-core) of the chooser, the lab and the report shows no violations. All actions can be done from the item list and action panel without the 3D view. | Part of `tests/e2e/chemlab.cjs`. |
| Phone care | The 3D lab draws only while something changes, so an idle lab issues no GPU work. Phones are capped at 1.5× resolution (1× on low-memory devices), the resolution drops automatically if frames are slow, and losing the GPU context falls back to the item list. | The e2e test checks that an idle lab makes no draw calls. |
| Bundle budget | The 3D scene loads as its own chunk, only on entering the lab. | `npm run check:bundle` in CI. |

## Science Labs stages 2 and 5 (26 December 2026)

Visual foundation and the heating-curve vertical slice. Changes:
- physical glass with an environment map;
- graduations at true volume heights;
- a thermometer scale;
- contact shadows;
- a furnished room;
- rebuilt hands;
- live graphs from recorded data;
- one-tap recording;
- an engine fix for pouring ice (engine version kept at 0.2.0 until the Edge Function is redeployed).

Details and statuses are in `docs/science-labs/00-audit.md`. The acceptance test is `tests/e2e/chemlab-heating.cjs`.

## Science Labs stages 3–4, 7 and 9 (26 December 2026)

Added:
- drag-and-drop assembly through the same engine actions;
- a cap on notices on phones;
- PhysicsLab with the simple pendulum (PL-01): practice only, stored on the device;
- the Science Labs catalogue with draft curriculum links, all awaiting verification.

Details are in `docs/science-labs/00-audit.md`.

## Live state (21 December 2026)

- **Database:** the ChemLab foundation migration is applied to the live Supabase project: 9 tables, all with row-level security, and no direct client writes. Its three feature codes are granted to no plan. The security advisor reports no ChemLab table without a policy.
- **Edge Functions:** `chemlab-attempt` and the updated `learnora-ai` are not deployed yet. The CI job `deploy-functions` deploys them from `main` once the repository secret `SUPABASE_ACCESS_TOKEN` is added (Supabase dashboard → Account → Access tokens). Until then, submitting a report keeps it on the device, says so, and offers to try verification again. The updated `learnora-ai` keeps the exam no-hints lock from the PASS line that is live in production.
- **Content release:** none staged. Even with the functions deployed, verification answers "not released yet" until a release is staged and moved to `pilot` or `published` (§28).

## Open: needs people, not code

- **Scientific review (G5):** a qualified chemist checks every model, constant and reference value. Until then the pack stays `draft`.
- **Curriculum review:** a CAPS Physical Sciences educator checks each experiment's grade and topic against the official CAPS document. All mappings currently say *awaiting verification*. In particular, sources conflict on whether Boyle's law (CL-07) is prescribed.
- **Safety review:** of the hazard scenarios and their wording.
- **Pilot (D4):** one named school and educator, to confirm the practicals work in class.
- **Release:** no row has been staged in the content-release registry. Publishing a release is a deliberate owner step, taken after the reviews.

## Open: deferred, with reasons

- **Chromatography:** not built. No reviewed Rf data exist, and inventing values would break the "no invented science" rule.
- **Recorded demonstrations (recovery ladder level 5):** not recorded yet.
- **Collaborative mode and live instructor demos (Phase 6):** not started.
- **Signed Android releases:** CI builds an optimised release APK. It is signed with a stable key only once the `ANDROID_KEYSTORE_*` secrets are added (see [docs/operations/android.md](../operations/android.md)). Until then, each build has its own key.
