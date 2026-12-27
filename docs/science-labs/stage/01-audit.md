# Audit: the Newton scene before the stage (Phase 1)

Audited 27 December 2026 on `claude/stoic-clarke-ko83zo` (which then contained the ChemLab and PhysicsLab work up to
"PhysicsLab: seven more practicals"). Evidence: the code paths named below, and `shots/before-PL-05-desktop.jpg`,
rendered from the build before any change.

## What was there

| Part | Finding |
|---|---|
| Engine `src/physicslab/engine/newton.ts` | Deterministic, seeded model of a trolley pulled by a hanging mass: trolley 480–520 g, rolling friction μ 0.008–0.016, ten 20 g masses on the trolley and five spare, 20 g hanger, runway raise 0–40 mm for friction compensation, push test, data-logger reading with instrument resolution. **Kept unchanged.** |
| Experiment `src/physicslab/learning/newton.ts` | Actions (release, push, raise, hook/unhook, move masses), guide, notebook rows, graph, rubric, "Correct from your data". **Kept**; only `loadScene` now points at the new scene. |
| UI `src/physicslab/ui/LinearLab.tsx` | Generic action panel, guide, notebook, quick record, saves. **Kept**, extended with the stage HUD. |
| Room `src/physicslab/three/room.ts` | Plane walls and floor with small canvas textures, a chalkboard, 7 box props, a hemisphere and one directional light, no shadows, one fixed look-around camera. **Kept** for PL-06 to PL-11, which still use it. |
| Scene `NewtonScene` in `MechanicsScenes.ts` | The apparatus was 7 boxes and 3 cylinders with flat materials: a box trolley, a bar track, a cylinder pulley. No selection, no inspection, no manipulation; everything happened through the panel. **Replaced** for PL-05 by `NewtonStage`; the class is left in place, unused, so the change can be reverted by one line. |

## Why it looked generic (causes, not impressions)

1. **Primitive geometry at the wrong level of detail.** A trolley as one box has no silhouette; no wheels turned, no load bed, no card for the gates.
2. **Flat materials.** One colour per object, no normal or roughness detail, so wood, metal and plastic read the same.
3. **Lighting without shape.** A single sun and a hemisphere, no shadows, no contact shadows: objects floated.
4. **No real-world staging.** No bench furniture, windows or supporting props at true scale; the camera never framed the apparatus like a person standing at the bench.
5. **No hands-on interaction.** The learner could not select, inspect, drag or set up anything in 3D.

## Decisions, with reasons

| Option | Decision | Reason |
|---|---|---|
| React Three Fiber / drei | Not adopted | The labs are imperative three.js with an on-demand loop; R3F would add a second renderer layer (its React reconciler) and bundle weight without a capability the stage needs, and would fork the code style from ChemLab. |
| GSAP | Not adopted | All motion is physics-driven (from the engine) or a damped camera; a timeline library adds weight and invites easing that could contradict the engine. |
| Physics library (cannon, rapier) | Not adopted | The engine is analytic and authoritative; a second physics model could disagree with it. |
| `GLTFLoader` | Replaced with `glb.ts`, a small reader | GLTFLoader and its dependencies added about 24 kB gzip to the `three3d` chunk when measured in this build; our assets need only meshes, transforms and meshopt. |
| Photographic textures | Not used | Download size and licensing; procedural PBR bakes (`textures.ts`) cost no bytes and scale with the quality profile. |
| New engine or rewrite | Not done | The stage is a base class (`Stage`) that experiments extend, as the old room was. |

## Risks found and handled

- e2e flows matched panel labels: labels and action ids were kept, and object actions call the same ids.
- Bundle size: `three3d` grew from 125.5 to 133.8 kB gzip; the budget was raised from 130 to 140 kB with the reason recorded in `scripts/check-bundle-budget.mjs`.
- Readings shown too early: the screen used to announce a reading at release. It is now held until the logger shows it (see 03-architecture).
