// The flight of a small ball. Model id: point-ball.v1
//
//  - Without air: the exact solution x = v·cosθ·t, y = h + v·sinθ·t − ½gt².
//  - With air: drag ½ρ·Cd·A·|u|·u on the velocity u relative to the air (wind included), integrated by the
//    fourth-order Runge–Kutta method in 1 ms steps. ρ = 1.20 kg/m³, Cd = 0.47 (a smooth sphere at these
//    speeds). Spin, lift and buoyancy are left out.
// The ball lands when its centre comes down to height 0.

import { G_LOCAL } from './pendulum';

export type BallId = 'steel' | 'table-tennis';
export const BALLS: Record<BallId, { name: string; kg: number; r: number }> = {
  steel: { name: 'steel ball (16 mm, 16.7 g)', kg: 0.0167, r: 0.008 },
  'table-tennis': { name: 'table-tennis ball (40 mm, 2.7 g)', kg: 0.0027, r: 0.02 },
};
export type WorldId = 'earth' | 'moon' | 'mars';
/** Surface gravity (m/s²). Earth is this laboratory's local value. */
export const WORLDS: Record<WorldId, { name: string; g: number }> = { earth: { name: 'Earth', g: G_LOCAL }, moon: { name: 'the Moon', g: 1.62 }, mars: { name: 'Mars', g: 3.71 } };
export const AIR_DENSITY = 1.2; export const DRAG_CD = 0.47;

export interface Shot { v: number; deg: number; h: number; g: number; ball: BallId; air: boolean; wind: number }
export interface Point { x: number; y: number; vx: number; vy: number; ax: number; ay: number }
export interface Flight { T: number; range: number; top: { t: number; y: number }; at(t: number): Point }

const DT = 0.001;
const cache = new Map<string, Flight>();
export function flight(s: Shot): Flight {
  const key = JSON.stringify(s), had = cache.get(key); if (had) return had;
  const f = s.air ? withAir(s) : ideal(s); cache.set(key, f); if (cache.size > 12) cache.delete(cache.keys().next().value!); return f;
}
function ideal({ v, deg, h, g }: Shot): Flight {
  const th = (deg * Math.PI) / 180, vx = deg === 90 ? 0 : v * Math.cos(th), vy = v * Math.sin(th), T = (vy + Math.sqrt(vy * vy + 2 * g * h)) / g, tt = Math.max(0, vy / g);
  return { T, range: vx * T, top: { t: tt, y: h + vy * tt - 0.5 * g * tt * tt }, at: (q) => { const t = Math.min(T, Math.max(0, q)); return { x: vx * t, y: h + vy * t - 0.5 * g * t * t, vx, vy: vy - g * t, ax: 0, ay: -g }; } };
}
function withAir({ v, deg, h, g, ball, wind }: Shot): Flight {
  const { kg, r } = BALLS[ball], k = (0.5 * AIR_DENSITY * DRAG_CD * Math.PI * r * r) / kg, th = (deg * Math.PI) / 180;
  const acc = (vx: number, vy: number): [number, number] => { const ux = vx - wind, u = Math.hypot(ux, vy); return [-k * u * ux, -g - k * u * vy]; };
  const pts: [number, number, number, number][] = [[0, h, deg === 90 ? 0 : v * Math.cos(th), v * Math.sin(th)]];
  for (let i = 0; i < 60000; i++) {
    const [x, y, a, b] = pts[pts.length - 1]; if (i && y <= 0 && b <= 0) break;
    const [a1, b1] = acc(a, b), [a2, b2] = acc(a + a1 * DT / 2, b + b1 * DT / 2), [a3, b3] = acc(a + a2 * DT / 2, b + b2 * DT / 2), [a4, b4] = acc(a + a3 * DT, b + b3 * DT);
    pts.push([x + DT * (a + (a1 + a2 + a3) * DT / 6), y + DT * (b + (b1 + b2 + b3) * DT / 6), a + (DT / 6) * (a1 + 2 * a2 + 2 * a3 + a4), b + (DT / 6) * (b1 + 2 * b2 + 2 * b3 + b4)]);
  }
  const n = pts.length - 1, [, y0] = pts[n - 1], [, y1] = pts[n], T = (n - 1 + (y0 - y1 ? Math.min(1, Math.max(0, y0 / (y0 - y1))) : 0)) * DT;
  const at = (q: number): Point => { const t = Math.min(T, Math.max(0, q)) / DT, i = Math.min(n - 1, Math.floor(t)), f = t - i, p = pts[i], z = pts[i + 1], m = (j: 0 | 1 | 2 | 3) => p[j] + (z[j] - p[j]) * f; const [ax, ay] = acc(m(2), m(3)); return { x: m(0), y: m(1), vx: m(2), vy: m(3), ax, ay }; };
  let k0 = 0; while (k0 < n && pts[k0 + 1][3] > 0) k0++; const tt = pts[k0][3] > 0 && k0 < n ? (k0 + pts[k0][3] / (pts[k0][3] - pts[k0 + 1][3])) * DT : 0;
  return { T, range: at(T).x, top: { t: tt, y: at(tt).y }, at };
}
