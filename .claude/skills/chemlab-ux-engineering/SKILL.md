---
name: chemlab-ux-engineering
description: Interface over the 3D labs: HUD, object cards, apparatus list, run controls, loading, phone layout and accessibility (src/science/stage/StageHud.tsx, stage.css, LinearLab.tsx).
---
# Lab UX engineering

## Pieces
- `StageHud`: hover tip, tools (reset view, closer, further, apparatus list), run bar (Pause/Resume/Return the car), object card (category, name, live engine summary, purpose, actions, Look closely, Back to the bench, gesture hint).
- `LinearLab` keeps the action panel, guide, notebook and quick-record; stage actions call the same experiment actions by id.

## Rules
- Solid panels, readable 13–15 px type, one accent colour; no glassmorphism or neon.
- Nothing may cover the tools column; the card leaves room on phones (`right: 58px`, capped height) and the status line moves clear of it on desktop.
- Buttons ≥ 44 px on coarse pointers. Disabled actions say why (`busyReason`).
- Screen announcements of readings wait for the bench instrument (`holdsReadings`/`revealed`).
- The 3D view is focusable with an `aria-label` describing the keys; cards are `role="dialog"` with `aria-live="polite"`; axe (WCAG 2 AA) must pass in the e2e.

## Check
- Screenshots: desktop and phone, with a card open and during a run; look for overlaps before claiming done.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
