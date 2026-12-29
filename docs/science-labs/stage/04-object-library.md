# Object library (Phase 4)

The library is data in `src/science/stage/objects/catalogue.ts` (`CATALOGUE`, `catalogueEntry(id)`), with builders in
`objects/mechanics.ts`. Each entry records id, name, category, real size, materials, interactions, purpose, asset
source, an accessibility description and the experiments that use it. Sizes are in millimetres (length × width × height).

## Built (used by PL-05)

| id | Name | Category | Size (mm) | Materials |
|---|---|---|---|---|
| `dynamics-car` | Dynamics car | mechanics | 219 × 107 × 117 | painted body with clear coat, tinted glazing, rubber tyres, chrome bumpers, steel axles and mass pegs |
| `runway` | Runway (aluminium track) | mechanics | 1200 × 140 × 18 | brushed aluminium extrusion, printed scale, rubber end buffer and feet |
| `packing` | Packing blocks and card shims | support | 60 × 100 × 40 | plywood, card |
| `pulley` | Bench pulley | mechanics | 100 × 32 × 140 | white nylon wheel, brass bush, steel fork and upright, powder-coated G-clamp |
| `hanger` | Mass hanger (20 g) | mechanics | 26 × 26 × 88 | stainless steel |
| `slotted-mass` | Slotted mass (20 g) | mechanics | 25 × 25 × 5 | brass |
| `light-gate` | Light gate | measurement | 50 × 200 × 155 | blue ABS housing, steel feet, infrared lens |
| `data-logger` | Data logger | measurement | 212 × 152 × 87 | grey ABS housing, LCD under glass, rubber gland |

### Assets and licences
| Asset | Source | Licence | Size |
|---|---|---|---|
| `models/dynamics-car.glb` | Modelled for Learnora in Blender 4.0 by `scripts/stage/dynamics_car.py`; compressed with glTF-Transform (meshopt) | Original work, part of this repository | 85.4 kB, 11,426 triangles |
| All other apparatus | Procedural three.js geometry in `objects/mechanics.ts` | Original work | no download |
| Textures | Procedural canvas bakes in `textures.ts` | Original work | no download |
| Room environment light | three.js `RoomEnvironment` (three.js examples) | MIT | in the three.js package |

No third-party models, photographs or scanned textures are used.

## ChemLab apparatus brought up to stage detail (29 December 2026)

ChemLab keeps its own models (`src/chemlab/three/models.ts`) because its engine, picking and liquid drawing
depend on them; they were rebuilt in place rather than duplicated into the stage library.

| Model | What changed | Check |
|---|---|---|
| Beaker 100 / 250 mL, conical flask, measuring cylinder, test tube | Turned as one closed glass solid with real wall thickness, a lip and a thick base (`glassVessel`), front faces only so walls do not draw four layers. Inner profile, and so every liquid level, unchanged. | Inspect view screenshots; e2e liquid checks |
| Volumetric flask 250 mL | Smooth pear bulb; radius solved so the drawn glass holds **250 mL to its mark** (the old shape held 341 mL). | `models.test.ts` |
| Bulb pipette 25 mL | Rounded bulb; radius solved so it holds **25 mL to its mark** (the old shape held 40 mL). | `models.test.ts` |
| Burette 50 mL | Thick glass, a PTFE stopcock (glass barrel, white key, blue lever, nut). 50 mL between its 0 and 50 marks. | `models.test.ts` |
| Retort stand, boss and clamp | Enamelled cast base with rounded edges, boss, feet and a domed rod; boss head with two thumb screws, two-prong jaw with cork pads. | Inspect view |
| Hotplate | Rounded moulded chassis, recessed control strip, rubber feet, brushed aluminium plate with a rim; the dial pointer turns with the dial. The plate glow still shows the heater setting from the engine, never a temperature. | Inspect view; heating e2e |

| Gas syringe 100 mL | Barrel end flange and nozzle, printed 0–100 mL scale whose marks line up with the plunger face the engine positions, cork supports. | `models.test.ts` |
| Boyle apparatus | Thick glass tube with a printed 20–60 mL scale, piston whose lower face marks the volume (so the air column is proportional to it), gauge with bezel. | `models.test.ts`, inspect view |
| Balance, pH meter, electrodes | Rounded housings, feet, pan rim, front-face readout and tare button; meter buttons, probe bulb and cable; terminal on the electrodes. | Inspect view |

Not changed: the thermometer (already scaled) and the hands (already jointed).

## Planned for the shared stage, not built

| Planned id | Name | For |
|---|---|---|
| `microscope` | Compound light microscope | future biology labs |
| `slide` | Microscope slide and cover slip | future biology labs |
