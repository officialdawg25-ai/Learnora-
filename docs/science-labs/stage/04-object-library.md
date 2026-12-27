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

## Planned, not built

These are listed so later work follows the same format. **None of them exists in the stage yet**; ChemLab has its own
older scene for its apparatus.

| Planned id | Name | For |
|---|---|---|
| `burette` | Burette with stopcock (50 mL) | ChemLab titrations (CL-01, CL-02) |
| `conical-flask` | Conical flask (250 mL) | titrations, rates |
| `retort-stand` | Retort stand, boss and clamp | most chemistry set-ups |
| `hotplate` | Hotplate stirrer | heating curve (CL-04) |
| `beaker` | Borosilicate beaker (100–500 mL) | general |
| `thermometer` | Digital thermometer probe | heating curve |
| `gas-syringe` | Gas syringe | rates, Boyle (CL-03, CL-07) |
| `microscope` | Compound light microscope | future biology labs |
| `slide` | Microscope slide and cover slip | future biology labs |
