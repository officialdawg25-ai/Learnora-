// The Science Labs object catalogue: every piece of apparatus the stage can build, with its real
// dimensions, materials, what the learner can do with it, and a plain description for screen readers.
// Only objects that are built and used by an experiment are listed as available; the rest of the
// planned library is tracked in docs/science-labs/stage/04-object-library.md and added with the
// experiment that needs it, so no object is forced into an experiment it does not belong in.

export type ObjectCategory = 'mechanics' | 'measurement' | 'support' | 'chemistry' | 'biology' | 'electricity';
export interface CatalogueEntry {
  id: string; name: string; category: ObjectCategory;
  /** Overall size in millimetres (length × width × height). */
  sizeMm: [number, number, number];
  materials: string[];
  interactions: string[];
  purpose: string;
  asset: string;
  description: string;
  usedBy: string[];
}

export const CATALOGUE: CatalogueEntry[] = [
  { id: 'dynamics-car', name: 'Dynamics car', category: 'mechanics', sizeMm: [219, 107, 117], materials: ['painted body with clear coat', 'tinted glazing', 'rubber tyres', 'chrome bumpers', 'steel axles and mass pegs'],
    interactions: ['select', 'inspect from any side', 'drag along the start zone', 'take a slotted mass off', 'hook or unhook the string', 'release', 'push'],
    purpose: 'The trolley being accelerated. Its load bed carries slotted masses on two pegs; the black card on the roof interrupts the light gates.',
    asset: 'src/science/stage/models/dynamics-car.glb (Blender: scripts/stage/dynamics_car.py)', description: 'A red toy pickup truck on four rubber wheels, with a cab, windows, chrome bumpers and a flat load bed holding brass masses on two pegs. A black card stands on a short mast on the cab roof.', usedBy: ['PL-05'] },
  { id: 'runway', name: 'Runway (aluminium track)', category: 'mechanics', sizeMm: [1200, 140, 18], materials: ['brushed aluminium extrusion', 'printed scale', 'rubber end buffer and feet'],
    interactions: ['select', 'raise the far end with packing'], purpose: 'Guides the car in a straight line. Raising the far end lets gravity cancel rolling friction.',
    asset: 'procedural: objects/mechanics.ts runway()', description: 'A 1.2 metre aluminium track with raised edges and a centimetre scale printed along its front edge.', usedBy: ['PL-05'] },
  { id: 'packing', name: 'Packing blocks and card shims', category: 'support', sizeMm: [60, 100, 40], materials: ['plywood', 'card'], interactions: ['select', 'set the raise in millimetres'],
    purpose: 'Raises the far end of the runway: 10 mm plywood blocks, then 1 mm card shims for fine adjustment.', asset: 'procedural: objects/mechanics.ts packing()', description: 'Plywood blocks and thin card shims stacked under the end of the track.', usedBy: ['PL-05'] },
  { id: 'pulley', name: 'Bench pulley', category: 'mechanics', sizeMm: [100, 32, 140], materials: ['white nylon wheel', 'brass bush', 'steel fork and upright', 'powder-coated G-clamp'],
    interactions: ['select', 'inspect', 'watch it turn with the string'], purpose: 'Turns the string from horizontal to vertical so the falling hanger pulls the car. Its bearing adds a little friction.',
    asset: 'procedural: objects/mechanics.ts pulley()', description: 'A white grooved wheel with four spokes on a steel fork, clamped to the end of the bench with a G-clamp.', usedBy: ['PL-05'] },
  { id: 'hanger', name: 'Mass hanger (20 g)', category: 'mechanics', sizeMm: [26, 26, 88], materials: ['stainless steel'], interactions: ['select', 'add or remove slotted masses (drag or buttons)'],
    purpose: 'Its weight, with the masses on it, is the accelerating force F = mg.', asset: 'procedural: objects/mechanics.ts massHanger()', description: 'A steel disc on a thin stem with a hook at the top, hanging from the string.', usedBy: ['PL-05'] },
  { id: 'slotted-mass', name: 'Slotted mass (20 g)', category: 'mechanics', sizeMm: [25, 25, 5], materials: ['brass'], interactions: ['drag between car, hanger and bench'],
    purpose: 'Moving masses from the car to the hanger changes the force while the total mass stays the same.', asset: 'procedural: objects/mechanics.ts slottedMassGeometry()', description: 'A small brass disc with a slot cut to its centre so it slides onto a peg or the hanger stem.', usedBy: ['PL-05'] },
  { id: 'light-gate', name: 'Light gate', category: 'measurement', sizeMm: [50, 200, 155], materials: ['blue ABS housing', 'steel feet', 'infrared lens'], interactions: ['select', 'watch the LED when the card blocks the beam'],
    purpose: 'Times the card on the car as it blocks an infrared beam. Two gates 0.50 m apart give the acceleration.', asset: 'procedural: objects/mechanics.ts lightGate()', description: 'A blue arch over the track with a sensor in each post and a red light on top that glows while the beam is blocked.', usedBy: ['PL-05'] },
  { id: 'data-logger', name: 'Data logger', category: 'measurement', sizeMm: [212, 152, 87], materials: ['grey ABS housing', 'LCD under glass', 'rubber gland'], interactions: ['select', 'read the display'],
    purpose: 'Calculates the acceleration from the two gate times and shows it to 0.001 m/s².', asset: 'procedural: objects/mechanics.ts dataLogger()', description: 'A grey instrument with a sloping face, a green-grey LCD showing the acceleration and four keys below it.', usedBy: ['PL-05'] },
];

export const catalogueEntry = (id: string) => CATALOGUE.find((e) => e.id === id);
