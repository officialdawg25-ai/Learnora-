---
name: chemlab-materials-and-lighting
description: Physically based materials, procedural textures and lighting for the 3D labs (src/science/stage/materials.ts, textures.ts, room.ts lights, Stage renderer settings).
---
# Materials and lighting

## Materials
- All materials come from `MaterialLibrary(profile).get(name)`; add new names there, not ad-hoc in scenes. Per-object highlight uses cloned materials (`Stage.register`).
- Textures are procedural canvas bakes (`bake(name, size, gen, opts)` in `textures.ts`): colour, normal-from-height and roughness, cached, seeded and tileable. Texture size follows `profile.texSize` (256/512/1024) and anisotropy `profile.aniso`.
- Values: metals metalness 1 with roughness 0.25–0.45; plastics 0 / 0.35–0.6; wood 0 / 0.55–0.7 with grain normal; rubber 0 / 0.85+. Car paint is the only clear-coat.

## Lighting
- `Stage`: ACES filmic tone mapping, sRGB output, RoomEnvironment PMREM at ~0.42 intensity.
- `buildLabRoom`: hemisphere 0.55, key directional 2.0 from the windows (casts shadows if the profile allows; frustum ±1.9 × ±1.4 around the bench), rim 0.7.
- Shadows: PCF on balanced, PCFSoft on high, none on low (contact-shadow decals remain). ChemLab uses PCF with a shadow radius on both.
- ChemLab (`LabScene`) differs: Neutral tone mapping (keeps indicator hues), light captured from the room itself, `dress()` in `look.ts` for grain, scattering, glass edges and liquid depth, and `pipeline.ts` for reflection, occlusion, blur and grade. Engine colours are sRGB: convert them. See `docs/science-labs/stage/06-chemlab-realism.md`.

## Review
- Compare against a photo-real reference mentally: does metal reflect the room, does wood show grain at inspect distance, do objects sit on surfaces? Screenshot at inspect distance, not only the overview.

- Both labs now share `LabPicture` (`picture.ts`), Neutral tone mapping and `look.ts`. Reagent bottles are clear glass unless light spoils the contents; labels come from `stockLabel()` and are wrapped on the glass.

## Ground rules (all science-lab work)
- The engine is the authority. Scenes in `src/physicslab/three/` and `src/chemlab/` only *show* engine state (`setState`) and run engine actions by id; they never compute a reading. A number on screen must come from `LMeasurement.displayedValue` (or the ChemLab equivalent).
- Animation must agree with the engine: motion uses the engine's accelerations, and a reading appears only when the apparatus would have produced it (see `NewtonStage.cardPassedSecondGate`, `holdsReadings`/`revealed`).
- No invented facts: no made-up curriculum claims, measurements, brands, labels or testimonials. Decorative text in the room is ruled lines or generic, never fake data.
- External assets only with a licence that permits it, recorded in `docs/science-labs/stage/04-object-library.md`. No unknown executables, no runtime scripts from third-party hosts.
- Small steps; run `npx tsc --noEmit`, `npm test`, `node scripts/check-bundle-budget.mjs` and the relevant e2e after each.
