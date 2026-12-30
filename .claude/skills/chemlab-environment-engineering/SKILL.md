---
name: chemlab-environment-engineering
description: Build or change the shared 3D laboratory room (src/science/stage/room.ts): bench, walls, windows, furniture, lights, at real scale and within the quality profiles.
---
# Lab environment engineering

The room is `buildLabRoom(scene, lib, profile, { bench, board })` in `src/science/stage/room.ts`. Units are metres; `BENCH_Y = 0.9`. Room spans x −3.6..3.6, z −2.2..3.2, height 3.0.

## Rules
- Real scale: bench 0.9 m high, 0.75 m deep; stools 0.65 m; windows sill at ~1.1 m.
- Reuse geometry through `rbox`/`cached` (`geometry.ts`) and materials through `MaterialLibrary.get` so repeated props cost nothing extra.
- Every prop must pass the **profile**: `profile.props`, `profile.detail` (segment counts), `profile.shadowMap` (only key light casts). Low profile must still show a recognisable bench and room.
- Decorative surfaces (whiteboard, notice board) carry only the experiment's own text (`board` lines) or ruled lines — no invented content.
- Add contact shadows (`contactShadow`) under anything resting on a surface.
- Storage (`store.ts`, `stock.ts`, ChemLab's `fittings.ts`) holds exactly what the open practical uses, on named shelves. Extras say "Spare: not needed today".
- `blind: true` draws a blind behind thin springs and strings, which are lost against the yard.

## Checks
- Screenshot opening view on low/balanced/high (`Q=` in the scratch driver or `localStorage['learnora-lab-quality']`).
- `node scripts/check-bundle-budget.mjs`: three3d chunk limit 140 kB gzip.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
