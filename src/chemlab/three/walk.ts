// Where the learner can walk in the chemistry laboratory: anywhere on the floor, all the way round the
// bench. Furniture stops them at arm's length from a wall or cupboard and at a hand's breadth from the
// bench, and walking into it at an angle slides along it instead of stopping dead.

import { Floor, type Block, type Spot } from '../../science/stage/floor';

/** The main bench: shorter than the room, so there is a clear way past both ends and behind it. */
export const BENCH_X = 2.2, BENCH_BACK = -0.955, BENCH_FRONT = -0.175;
/** Bench positions B1 to B8. */
export const SLOT_STEP = 0.5;
export const SLOT_X = (i: number) => -1.75 + i * SLOT_STEP;

const ROOM = { x0: -3.6, x1: 3.6, z0: -2.375, z1: 3.025, keep: 0.4 };
export const BLOCKS: Block[] = [
  { x0: -BENCH_X, x1: BENCH_X, z0: BENCH_BACK, z1: BENCH_FRONT, keep: 0.18, tall: false },
  { x0: -3.6, x1: -3.18, z0: -1.2, z1: 1.6, keep: 0.4, tall: true }, // storage cupboard
  { x0: 3.1, x1: 3.6, z0: -2.0, z1: 0.03, keep: 0.4, tall: true }, // tall cupboards
  { x0: -2.15, x1: 2.45, z0: -2.375, z1: -1.74, keep: 0.18, tall: false }, // counter under the windows
  { x0: 2.45, x1: 3.1, z0: -2.375, z1: -1.92, keep: 0.3, tall: true }, // fume cupboard
  { x0: 3.38, x1: 3.6, z0: 0.15, z1: 0.8, keep: 0.3, tall: false }, // safety shelf
];

const floor = new Floor(ROOM, BLOCKS);
export type { Spot };
/** Moves a point out of everything solid, to the nearest free floor. */
export const free = (p: Spot) => floor.free(p);
/** One step, in small parts so that a slow device never jumps through furniture. */
export const step = (from: Spot, dx: number, dz: number) => floor.step(from, dx, dz);
/** Free space ahead at hand height, looking along `yaw`. */
export const ahead = (p: Spot, yaw: number) => floor.ahead(p, yaw);
