// Where every hole of the breadboard lies, in units of the hole spacing: the same map for the panel's picture
// and the 3D board. Also the currents in every piece, jumper wires included, for showing the flow.

import { solveCircuit } from './circuit';
import { COLS, solveBoard, type BState, type Hole } from './board';

export const BOARD_W = COLS + 1; export const BOARD_H = 16.4;
const RAIL_Y: Record<string, number> = { 'T+': 0.7, 'T-': 1.7, 'B+': 14.7, 'B-': 15.7 };
export function holeAt(h: Hole): [number, number] { const c = /^c(\d+)([a-j])$/.exec(h); if (!c) return [Number(h.slice(2)), RAIL_Y[h.slice(0, 2)]]; const r = 'abcdefghij'.indexOf(c[2]); return [Number(c[1]), r < 5 ? 3.2 + r : 9.2 + (r - 5)]; }
export const ALL_HOLES: Hole[] = [...['T+', 'T-', 'B+', 'B-'].flatMap((r) => Array.from({ length: COLS }, (_, i) => `${r}${i + 1}`)), ...Array.from({ length: COLS }, (_, i) => [...'abcdefghij'].map((r) => `c${i + 1}${r}`)).flat()];
const AT = ALL_HOLES.map((h) => ({ h, p: holeAt(h) }));
export function nearestHole(x: number, y: number, within = 0.75): Hole | null { let best: Hole | null = null, d = within; for (const { h, p } of AT) { const q = Math.hypot(p[0] - x, p[1] - y); if (q < d) { d = q; best = h; } } return best; }
/** Current in each piece from its first end to its second (A). Wires get a hair of resistance so that it is defined. */
export function flowOf(s: BState): Record<string, number> { const parts = solveBoard(s).parts.map((p) => (p.ohms === 0 ? { ...p, ohms: 1e-5 } : p)), I = solveCircuit(parts, []).I; if (I.battery !== undefined) I.battery = -I.battery; return I; }
