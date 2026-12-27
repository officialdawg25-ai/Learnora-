# Art direction (Phase 2)

**Target:** a real, well-kept school physics laboratory in daylight, at true scale, with honest materials and calm
colour. The ambition is high-end real-time rendering; nothing is copied from any game, film or brand (no names, logos,
characters or assets). The project skill `/chemlab-art-direction` holds the working rules.

## Palette
| Surface | Material (`materials.ts`) | Notes |
|---|---|---|
| Bench top | `oak`: quarter-sawn strips with sparse elongated pores | Warm mid-tone, roughness ~0.6 |
| Bench frame, clamps | `frameCharcoal`, powder-coat | Near-black, low sheen |
| Walls | `paintedWall` off-white, sage `wallDado` band | Gives depth behind the apparatus |
| Floor | `floorTile`, light grey | Grout lines give scale |
| Track | brushed `aluminium` | Anisotropic-looking brush via normal map |
| Apparatus accents | blue powder-coat (gates), white nylon (pulley), `brass` (masses), stainless (hanger) | Colours of real school kit |
| Hero object | red toy pickup, clear-coated `carPaint`, chrome trim, rubber tyres | Only clear-coated surface in the scene |

## Light
Daylight from the windows: key directional (2.0) casting shadows, hemisphere fill (0.55), rim from behind (0.7),
RoomEnvironment reflections at 0.42, ACES tone mapping. Contact-shadow decals under everything that rests on a surface,
on every quality profile.

## Camera
Opening view from the learner's side at standing eye height, showing the whole experiment and the data logger.
Inspect views frame one object with context. Moves are damped; nothing cuts during a run. Limits stop the camera going
under the bench or through walls.

## Interface
Solid dark panels (#121619) with one blue accent (#3d8bfd), plain readable type, 44 px targets on touch, no
glassmorphism, neon or decorative cards. Cards carry live engine facts, the object's purpose and its real actions.

## Never
Floating or intersecting objects, wrong scale, mirror floors, lens flares, fake text or data on screens, notices or
boards (the whiteboard shows only the experiment's own lines; notices are ruled sheets).
