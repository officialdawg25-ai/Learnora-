---
name: chemlab-art-direction
description: Art direction for Learnora's 3D science labs: the target look (a real, well-kept school laboratory), palette, materials, lighting mood, camera language and what to avoid. Use when designing or reviewing any lab visual.
---
# Science lab art direction

**Target:** a real, well-kept school laboratory photographed in daylight — believable scale, honest materials, calm colour. Ambition is high (AAA-level polish); nothing is copied from any game or brand.

## Palette and materials
- Bench: quarter-sawn oak top (`oak`), charcoal powder-coated frame (`frameCharcoal`). Walls warm off-white with a sage dado (`wall`, `wallDado`). Floor: light grey tiles.
- Apparatus colours come from real school kit: blue powder-coat gates and clamps, anodised aluminium track, brass masses, white nylon pulley, red toy car with chrome trim.
- Restraint: roughness rarely below 0.3; clear-coat only on car paint; no neon, no glow except LEDs and screens.

## Light
- Daylight key from the window side (`buildLabRoom` key directional), soft hemisphere fill, a gentle rim from behind. ACES tone mapping, environment intensity ~0.4. Contact shadows under every object that touches a surface.

## Camera
- Eye height of a learner standing at the bench; 35–50 mm-equivalent field of view; opening view shows the whole experiment and its result display. Inspect views frame one object with a little context. Damped moves, never cuts during a run.

## Interface over the scene
- Solid dark panels (#121619), one accent (#3d8bfd), plain type. No glassmorphism, no SaaS cards, no tiny targets (44 px on touch).

## Avoid
- Floating objects, wrong scale, plastic-looking metal, mirror floors, lens flares, decorative fake data on screens or notices.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
