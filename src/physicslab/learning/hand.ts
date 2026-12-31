// What the learner has in hand at the breadboard: a part, and the hole its first end is in. The panel and the
// 3D bench share it, so a part can be started in one and finished in the other.

import { holeOk, type BAction, type Hole, type Kind } from '../engine/board';

export interface InHand { part: Kind | null; first: Hole | null }
let now: InHand = { part: null, first: null }; const hear = new Set<() => void>();
const set = (n: InHand) => { now = n; hear.forEach((f) => f()); };
export const hand = {
  get: () => now, on(f: () => void) { hear.add(f); return () => { hear.delete(f); }; },
  take: (part: Kind | null) => set({ part: now.part === part && !now.first ? null : part, first: null }),
  drop: () => set({ part: null, first: null }),
  /** Puts an end in a hole: the first end waits, the second places the part. */
  tap(h: Hole): BAction | null { if (h.startsWith('take-')) { hand.take(h.slice(5) as Kind); return null; } if (!now.part || !holeOk(h)) return null; if (!now.first) { set({ ...now, first: h }); return null; } if (now.first === h) { set({ ...now, first: null }); return null; } const a: BAction = { type: 'place', part: now.part, a: now.first, b: h }; set({ part: now.part === 'wire' ? 'wire' : null, first: null }); return a; },
};
