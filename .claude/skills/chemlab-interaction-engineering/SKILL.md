---
name: chemlab-interaction-engineering
description: Direct manipulation in the 3D labs: picking, selection, drag and drop, inspect, camera orbit/zoom, keyboard and touch (src/science/stage/Stage.ts, rig.ts, scene Pickables).
---
# Interaction engineering

## Model
- A scene registers `Pickable`s: `{ id, root, info(), enabled?(), drag?, focus? }`. Picking walks up from the hit mesh to the registered root, so reparented parts (a mass moved to the hanger) belong to their new owner.
- Tap selects; tap again or double-click inspects (`rig.focus`); drag on empty space orbits; drag on a draggable calls `drag.begin/move/end`; pinch and wheel zoom.
- Drags never change engine state directly: a drop maps to an **engine action id** (e.g. bench → hanger is `bench`), dispatched through `ui.act(id)`. An impossible drop explains itself through `ui.say`.
- Knobs, sliders and buttons are `Control`s (`src/science/stage/control.ts`, used by both labs): `value()` reads the engine, `show(v)` previews while held, `commit(v)` runs the experiment's own action on letting go. A touch that moves nothing must commit nothing.

## Rules
- Small objects get an invisible, larger grab proxy (see the slotted masses) — touch targets ≥ ~40 px at the default view.
- Keep the grab offset when dragging (no jump on pick-up); constrain to the physical path (the car only slides along the runway within its start zone).
- Everything doable by gesture is also doable from the object card buttons and the action panel, and by keyboard (`stageKeys`: arrows, +/−, 0/Home, [ ], Enter, Escape).
- Disable manipulation during a run (`enabled: () => !this.run`).

## Tests
- `tests/e2e/physicslab-stage.cjs` uses `stage.testPoints()` (enabled only when `window.__LEARNORA_E2E__`) to find on-screen points; wait for the camera to settle before reading them.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
