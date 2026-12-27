---
name: chemlab-visual-quality-assurance
description: Visual QA for the 3D labs with Playwright screenshots: required views, what to look for, console errors, and honest reporting (never claim a look you have not rendered).
---
# Visual quality assurance

## Required captures (desktop 1280×900 and phone 393×851)
1. Opening laboratory view. 2. Whole experiment. 3. Selected main object (card open). 4. Second object (e.g. pulley) inspected. 5. A manipulation (mass on the hanger). 6. Run in progress. 7. Result on the instrument. 8. Phone layout. Plus each quality profile (low / balanced / high).

## How
- Build: `VITE_SUPABASE_URL=https://e2etest.supabase.co VITE_SUPABASE_ANON_KEY=e2e-anon npx vite build`, then `npx vite preview --port 4173 --strictPort`.
- Chromium with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`. Software rendering is slow: wait for the camera to settle before capturing.
- Collect `pageerror` and console errors; SwiftShader "ReadPixels" performance warnings are expected noise.

## Look for
- Floating or intersecting objects, wrong scale, z-fighting, unreadable labels, overlays covering controls or each other, a result shown before the run produced it, missing shadows, texture artefacts (speckle instead of grain).

## Report honestly
- Say these are SwiftShader renders, not a real GPU or phone. List defects found and fixed, and those left.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
