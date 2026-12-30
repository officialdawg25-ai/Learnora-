# ChemLab realism: the twelve techniques

Written 30 December 2026. The owner supplied a list of twelve rendering techniques and asked for those that
help a learner understand what is in front of them. Rule used to decide: a technique is in if it makes a real
property of the apparatus or solution easier to see, and out if it would suggest something that is not there.

| # | Technique | In ChemLab | Where |
|---|---|---|---|
| 1 | Procedural noise | Grain and tone on plastic, cast iron, cork, skin, ice and cloth, in the shader (no downloads); the leafy view outside | `src/science/stage/look.ts`, `textures.ts`, `room.ts` |
| 2 | Normal maps | Already on the room; the bench equipment now has fine surface relief, fading with distance | `look.ts` (`grain.bump`) |
| 3 | Roughness maps | Already on the room; now varied on the equipment | `look.ts` (`grain.rough`) |
| 4 | Ambient occlusion | Darkening where objects meet surfaces | `src/chemlab/three/pipeline.ts` (`AO`) |
| 5 | HDRI sky | Light is captured from this room's own windows and light panels, so glass reflects the room the learner sees | `LabScene.captureEnvironment` |
| 6 | Soft shadows | Soft-edged, and now over the whole bench (the retort stand at B1 used to fall outside the shadow area) | `LabScene.buildRoom` |
| 7 | Planar reflection | The apparatus reflected softly in the bench lacquer | `pipeline.ts` (`BenchMirror`) |
| 8 | Subsurface scattering | Skin, ice, porcelain, PTFE and the polythene wash bottle | `look.ts` (`scatter`) |
| 9 | Particles | Steam, only when the engine says the water boils; one drop for "one drop", a stream for a longer run | `LabScene.buildSteam`, `showFalling` |
| 10 | Volumetric light | **Left out on purpose.** Visible beams need haze in the air, and in a chemistry lab haze reads as fumes | none |
| 11 | Motion blur | Only while the view turns. Zero when still, while dragging, and with reduced motion; the held item stays sharp | `pipeline.ts` (`FINAL`) |
| 12 | Colour grade | Hue-keeping tone mapping and a light contrast curve on brightness only | `pipeline.ts`, `LabScene` |

Related, for understanding: glass is visible by its edges; a solution looks stronger where the eye looks through
more of it; the liquid surface is a real meniscus whose lowest point is exactly the engine's level; light through
a coloured solution tints the surface beside it.

## Faults found and fixed
- **The titration end point could not be seen.** The flask was drawn sunk 12 mm into the retort stand's 20 mm base,
  hiding a liquid about 10 mm deep. It now stands on the tile, on the base.
- **Solutions were washed out.** The engine's screen colours were read as linear light. They are now converted.
- **Clear solutions looked milky**, which would suggest a precipitate. They are now drawn almost without body colour.
- The hotplate glowed red all over at setting 6. An aluminium plate at that setting does not; it now warms slightly.

## Colour check (High, software render, flask on the white tile)
Hue in degrees. The white tile measured 232, 232, 234 (neutral). The last column is the new scene drawn with the
old filmic tone curve; it is not a picture from the old version.

| Solution | Engine colour | Engine hue | Drawn hue | Drawn saturation | With the filmic curve |
|---|---|---|---|---|---|
| Phenolphthalein, past the end point | 208, 32, 136 | 325 | 325 | 0.77 | 0.66 |
| Methyl orange | 245, 200, 40 | 47 | 45 | 0.70 | 0.47 |
| Bromothymol blue, basic | 40, 80, 200 | 225 | 229 | 0.65 | 0.54 |
| Bromothymol blue, acidic | 230, 200, 40 | 51 | 49 | 0.69 | 0.46 |
| Universal, acidic | 242, 155, 33 | 35 | 32 | 0.71 | 0.54 |
| Universal, basic | 110, 40, 160 | 275 | 271 | 0.57 | 0.50 |

## Quality profiles
- **High:** all effects. **Balanced** (most phones): the same effects with fewer samples and a smaller reflection.
- **Low:** no reflection, occlusion, blur or grade. Same models, glass, meniscus, steam, light capture and colours.
- **Automatic** drops occlusion and blur first, then the rest, then resolution, if frames stay slow. On a computer that
  draws without a graphics processor it leaves the effects off from the start.

![Before and after: titration past the end point](shots/chemlab-endpoint-before-after.jpg)

## Not verified
All pictures and timings are software renders in headless Chromium. Frame rate, heat and battery on a real phone have
not been measured.
