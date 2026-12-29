# Architecture (Phase 13)

```
src/science/quality.ts          stageProfile(q): low / balanced / high (simple = no 3D)
src/science/stage/
  textures.ts                   seeded tileable noise; bake() → colour, normal, roughness canvas textures (cached)
  materials.ts                  MaterialLibrary(profile): named PBR materials (oak, aluminium, brass, carPaint, …)
  geometry.ts                   rbox (rounded boxes, cached), mesh(), contactShadow(), stretch(), dispose helpers
  room.ts                       buildLabRoom(): floor, walls, windows, ceiling panels, workbench, furniture, lights
  rig.ts                        CameraRig: orbit/zoom/focus with damping and limits; snaps under reduced motion
  Stage.ts                      base class: renderer, environment, room, picking, dragging, HUD binding, loop
  glb.ts                        loadGlb(): GLB + EXT_meshopt_compression reader
  objects/mechanics.ts          runway, pulley, slotted mass, hanger, light gate, data logger, packing, loadCar()
  objects/catalogue.ts          CATALOGUE: the object library as data (see 04-object-library)
  models/dynamics-car.glb       built by scripts/stage/build-assets.sh from scripts/stage/dynamics_car.py
  StageHud.tsx, stage.css       hover tip, tools, apparatus list, run bar, object card; stageKeys()
src/physicslab/three/NewtonStage.ts   PL-05 on the stage
```

## The contract between engine, scene and screen

1. The **engine** (`src/physicslab/engine/*`) owns state and produces measurements (`trueValue`, `displayedValue`).
2. The **scene** gets state through `setState(state)` and only draws it. It never computes a reading.
3. Gestures and card buttons call `ui.act(actionId, value?)`, which runs the **same experiment action** as the panel
   button (`actByIdRef` in `LinearLab.tsx`). A drop that has no matching action is explained with `ui.say`.
4. **Motion agrees with the engine.** A pull run plays s = s₀ + ½at² with the engine's `trueValue` until the hanger
   lands on the pad, then the engine's residual (friction) acceleration; a push run starts at 0.45 m/s with the
   residual acceleration. Real elapsed time drives it, so slow frames do not slow the experiment.
5. **Readings appear when the apparatus would produce them.** The logger shows "timing…" until the card has passed
   gate 2; the logger's card says "Timing the run"; the screen's announcement and quick record are held
   (`InteractiveStage.holdsReadings`) until the stage calls `ui.revealed()`, or the run ends. Under reduced motion
   there is no run animation and the reading shows at once.

## Interaction model

`Stage.register(Pickable)` with `{ id, root, info(), enabled?(), drag?, focus? }`. Tap selects, tap again or
double-click inspects, drag on empty space orbits, drag on a draggable manipulates, pinch/wheel zooms. Picking walks up
to the registered root, so a mass moved from the car to the hanger belongs to the hanger. Small objects carry an
invisible larger grab proxy. Keyboard: arrows orbit, + / − zoom, 0 or Home resets, [ and ] move between objects, Enter
inspects, Escape clears.

## Adding an experiment to the stage

1. `class MyStage extends Stage implements InteractiveStage`; call `super(host, onLost, { bench, board, view, limits })`.
2. Build apparatus from `objects/*` (add new builders there, and an entry in `CATALOGUE`).
3. `register()` each object with live `info()` from engine state and actions by id from the experiment definition.
4. Implement `setState`, `animate(now, dt)` (physics from the engine only), `pause/resume/resetRun`, and
   `holdsReadings` if readings should wait for the animation.
5. Point the experiment's `loadScene` at it. Add an e2e like `tests/e2e/physicslab-stage.cjs`.

## Quality and performance

On-demand rendering (the loop sleeps when nothing moves), adaptive pixel ratio, cached geometry and materials,
procedural textures sized by profile, shadows only from the key light and only on balanced/high, a lazy-loaded scene
chunk, and the `three3d` vendor chunk kept free of `three/examples` loaders. Budgets in `scripts/check-bundle-budget.mjs`.
