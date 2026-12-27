---
name: chemlab-motion-engineering
description: Motion in the 3D labs: run animation from engine physics, camera easing, wheel and pulley rotation, pause/resume, reduced motion (NewtonStage.animate, CameraRig).
---
# Motion engineering

## Physics-true motion
- Runs replay the engine's numbers: pull runs use s = s₀ + ½at² with the engine's `trueValue` until the hanger lands, then the engine's residual (friction) acceleration; push runs start at a fixed speed with the residual acceleration. Never invent an easing for apparatus motion during a measurement.
- Use real elapsed time (`dt` capped at 0.25 s) so slow frames do not slow the experiment; the camera uses a smaller cap for smoothness.
- Rolling: wheel angle = distance / wheel radius; pulley angle = string travel / groove radius.

## Camera and UI motion
- `CameraRig.update`: critically damped approach (k = 1 − e^(−7.5·dt)). Return-to-start and object moves ease over 0.5–0.9 s.

## Reduced motion
- `prefers-reduced-motion: reduce` → no run animation, camera snaps, the reading is shown at once. Test flows that only check data use this mode (`open(b, phone, { reducedMotion: 'reduce' })`).

## Pause / reset
- Pause freezes the run clock; Return the car ends the run and eases the car back. The e2e checks the car does not move while paused.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
