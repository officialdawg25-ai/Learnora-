---
name: chemlab-audit
description: Audit a Learnora science-lab scene (ChemLab, PhysicsLab or the shared stage) before changing it: what it reuses, why it looks generic, what an upgrade must keep. Use before replacing or restyling any lab scene.
---
# Science lab audit

Use this before you change how a lab looks or behaves. The output is evidence, not opinion.

## Steps
1. **Locate the pieces.** For a PhysicsLab experiment: definition `src/physicslab/learning/<id>.ts` (actions, `loadScene`), engine `src/physicslab/engine/<id>.ts`, scene `src/physicslab/three/*`, UI `src/physicslab/ui/LinearLab.tsx`. For ChemLab: `src/chemlab/`. Shared stage: `src/science/stage/`.
2. **Screenshot the current state** with the browser (desktop 1280×900 and phone 393×851), using the e2e helper `tests/e2e/lib/physicslab-ui.cjs` (`open`, `enter`). Save as `before-<id>-*.png`. Never describe a scene you have not rendered.
3. **List what is real and must be kept:** engine actions and ids, measurements, guide, notebook, rubric, saves, accessibility (axe checks in the e2e), quality setting `learnora-lab-quality`.
4. **Diagnose the look** with concrete causes, e.g. box primitives with flat `MeshStandardMaterial`, no texture or normal detail, uniform lighting with no key/rim, no contact shadows, camera too far/close, no real-world scale.
5. **Decide reuse vs replace** per file, with a reason; prefer extending `Stage` over a new engine.
6. **Write it up** in `docs/science-labs/stage/01-audit.md`: findings, evidence (screenshot names), decision, and risks (bundle size, low-end Android, tests that depend on labels).

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
