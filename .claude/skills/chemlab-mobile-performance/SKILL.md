---
name: chemlab-mobile-performance
description: Performance of the 3D labs on low-end Android and phones: quality profiles, pixel ratio, shadows, texture sizes, bundle budget, on-demand rendering (src/science/quality.ts stageProfile, Stage loop).
---
# Mobile performance

## Profiles (`stageProfile(q)` in `src/science/quality.ts`)
| profile | dpr | AA | shadows | textures | aniso | detail |
|---|---|---|---|---|---|---|
| low | 1 | off | none | 256 | 1 | 0.6 |
| balanced | 1.5 | off | 1024 | 512 | 4 | 0.8 |
| high | 2 | on | 2048 soft | 1024 | 8 | 1 |
`simple` skips 3D entirely (action panel only). The setting is stored in `learnora-lab-quality`.

## Techniques in use
- On-demand render loop: the stage sleeps when nothing moves (`wake()`), adaptive pixel ratio when frames are slow.
- Shared geometry/material caches; procedural textures (no downloads); one meshopt GLB (~85 kB).
- Lazy-loaded scene chunk (`import('../three/NewtonStage')`); `three/examples` loaders kept out of the `three3d` chunk.

## Budgets
- `node scripts/check-bundle-budget.mjs`: index ≤ 125 kB, three3d ≤ 140 kB gzip. Hero asset ≤ 100 kB, ≤ 15 k triangles.
- Low profile must still render recognisable apparatus: check it with a phone-size screenshot.

## Not yet verified
- No real low-end Android device has been measured here; frame times on SwiftShader are not representative. Say so when reporting.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
