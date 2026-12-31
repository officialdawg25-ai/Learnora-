// Where the learner can walk in the chemistry laboratory: anywhere on the floor, all the way round the
// bench. Furniture stops them at arm's length from a wall or cupboard and at a hand's breadth from the
// bench, and walking into it at an angle slides along it instead of stopping dead.

/** The main bench: shorter than the room, so there is a clear way past both ends and behind it. */
export const BENCH_X = 2.2, BENCH_BACK = -0.955, BENCH_FRONT = -0.175;
/** Bench positions B1 to B8. */
export const SLOT_STEP = 0.5;
export const SLOT_X = (i: number) => -1.75 + i * SLOT_STEP;

export interface Block { x0: number; x1: number; z0: number; z1: number; /** How close the learner's eyes may come. */ keep: number; /** Taller than the hands: they are drawn in when close. */ tall: boolean }
const ROOM = { x0: -3.6, x1: 3.6, z0: -2.375, z1: 3.025, keep: 0.4 };
export const BLOCKS: Block[] = [
  { x0: -BENCH_X, x1: BENCH_X, z0: BENCH_BACK, z1: BENCH_FRONT, keep: 0.18, tall: false },
  { x0: -3.6, x1: -3.18, z0: -1.2, z1: 1.6, keep: 0.4, tall: true }, // storage cupboard
  { x0: 3.1, x1: 3.6, z0: -2.0, z1: 0.03, keep: 0.4, tall: true }, // tall cupboards
  { x0: -2.15, x1: 2.45, z0: -2.375, z1: -1.74, keep: 0.18, tall: false }, // counter under the windows
  { x0: 2.45, x1: 3.1, z0: -2.375, z1: -1.92, keep: 0.3, tall: true }, // fume cupboard
  { x0: 3.38, x1: 3.6, z0: 0.15, z1: 0.8, keep: 0.3, tall: false }, // safety shelf
];

export interface Spot { x: number; z: number }
/** Moves a point out of everything solid, to the nearest free floor. */
export function free(p: Spot): Spot {
  let { x, z } = p;
  for (let n = 0; n < 12; n++) {
    let moved = false; const x0 = x, z0 = z;
    x = Math.max(ROOM.x0 + ROOM.keep, Math.min(ROOM.x1 - ROOM.keep, x)); z = Math.max(ROOM.z0 + ROOM.keep, Math.min(ROOM.z1 - 0.125, z)); if (x !== x0 || z !== z0) moved = true;
    for (const b of BLOCKS) {
      const cx = Math.max(b.x0, Math.min(b.x1, x)), cz = Math.max(b.z0, Math.min(b.z1, z)), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
      if (d >= b.keep - 1e-9) continue; moved = true;
      if (d > 1e-9) { x = cx + (dx / d) * b.keep; z = cz + (dz / d) * b.keep; continue; }
      const out = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z], k = out.indexOf(Math.min(...out)); // inside: the shortest way out
      if (k === 0) x = b.x0 - b.keep; else if (k === 1) x = b.x1 + b.keep; else if (k === 2) z = b.z0 - b.keep; else z = b.z1 + b.keep;
    }
    if (!moved) break;
  }
  return { x, z };
}
/** One step, in small parts so that a slow device never jumps through furniture. */
export function step(from: Spot, dx: number, dz: number): Spot {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05)); let p = from; for (let i = 0; i < n; i++) p = free({ x: p.x + dx / n, z: p.z + dz / n }); return p;
}
/** Free space ahead at hand height, looking along `yaw`. */
export function ahead(p: Spot, yaw: number): number {
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw); let best = 9;
  const cut = (x0: number, x1: number, z0: number, z1: number, inside: boolean) => {
    let near = -Infinity, far = Infinity; for (const [o, d, a, b] of [[p.x, dx, x0, x1], [p.z, dz, z0, z1]]) { if (Math.abs(d) < 1e-6) { if (o < a || o > b) return; continue; } const u = (a - o) / d, v = (b - o) / d; near = Math.max(near, Math.min(u, v)); far = Math.min(far, Math.max(u, v)); }
    if (near <= far && far > 0) best = Math.min(best, inside ? far : Math.max(0, near));
  };
  cut(ROOM.x0, ROOM.x1, ROOM.z0, ROOM.z1, true); for (const b of BLOCKS) if (b.tall) cut(b.x0 - 0.06, b.x1 + 0.06, b.z0 - 0.06, b.z1 + 0.06, false); return best;
}
