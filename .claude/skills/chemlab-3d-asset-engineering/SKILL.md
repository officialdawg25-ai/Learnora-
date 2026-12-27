---
name: chemlab-3d-asset-engineering
description: Model and ship 3D assets for the labs with Blender and glTF-Transform (scripts/stage), e.g. the dynamics car GLB, and load them with the small GLB reader (src/science/stage/glb.ts).
---
# 3D asset engineering

## Pipeline
1. Model in a Blender Python script under `scripts/stage/<asset>.py` (reproducible, reviewable). Real dimensions in metres. Name parts by material (`car_paint`, `car_tyre`, …) and group moving parts under empties (`wheel_fl`).
2. Give each placeholder material distinct PBR values so `gltf-transform dedup` does not merge them; the runtime replaces them by name with `MaterialLibrary` materials.
3. Build with `scripts/stage/build-assets.sh`: Blender export → `gltf-transform dedup` → `weld` → `meshopt` → `validate`. Do **not** use `optimize` (it joins meshes and drops UVs). Draco is not used.
4. Keep UVs only where a texture needs them. Target < 15 k triangles and < 100 kB per hero asset.
5. Load with `loadGlb(url)` (meshopt + quantisation only); always ship a procedural fallback (`fallbackCar`) so the lab works if the asset fails.

## Notes
- Blender here is 4.0 (apt) with numpy; Cycles needs `use_denoising = False` (no OIDN).
- Call `bpy.context.view_layer.update()` before parenting to empties, or parts shift.
- Record every asset (source, licence, size, triangles) in `docs/science-labs/stage/04-object-library.md` and `objects/catalogue.ts`.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
