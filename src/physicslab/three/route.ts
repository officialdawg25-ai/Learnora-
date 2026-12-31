// Where a lead lies on the bench: from one landing point to another, round whatever stands there, apart from
// the leads already laid, and lifted over any it has to cross. A shortest path on a 1 cm grid, then
// smoothed; plain numbers, no 3D, so it can be tested on its own.

export type P2 = [number, number];
/** Something standing on the bench: x0, x1, z0, z1. */
export type Rect = [number, number, number, number];
export interface Lay { x: number; z: number; /** Height of the lead's centre above the bench. */ y: number }
export const LEAD_R = 0.0019;
const STEP = 0.01, CLEAR = 0.009;

export class Router {
  private laid: Lay[][] = []; private nx: number; private nz: number; private base: Float32Array;
  constructor(private area: Rect, private blocks: Rect[]) {
    this.nx = Math.round((area[1] - area[0]) / STEP) + 1; this.nz = Math.round((area[3] - area[2]) / STEP) + 1; this.base = new Float32Array(this.nx * this.nz).fill(1);
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) { const [x, z] = this.at(i, j); if (blocks.some((b) => x > b[0] - CLEAR && x < b[1] + CLEAR && z > b[2] - CLEAR && z < b[3] + CLEAR)) this.base[j * this.nx + i] = 80; }
  }
  private at(i: number, j: number): P2 { return [this.area[0] + i * STEP, this.area[2] + j * STEP]; }
  private cell([x, z]: P2): [number, number] { const c = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.round(v))); return [c((x - this.area[0]) / STEP, this.nx), c((z - this.area[2]) / STEP, this.nz)]; }
  clear() { this.laid = []; }
  /** Whether a point is inside something standing on the bench. */
  blocked(x: number, z: number) { return this.blocks.some((b) => x > b[0] && x < b[1] && z > b[2] && z < b[3]); }

  lay(from: P2, to: P2): Lay[] {
    const { nx, nz } = this, cost = this.base.slice(); // keep a finger's width from leads already there where there is room
    for (const l of this.laid) for (const p of l) { const [i, j] = this.cell([p.x, p.z]); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = i + a, z = j + b; if (x >= 0 && z >= 0 && x < nx && z < nz) cost[z * nx + x] = Math.max(cost[z * nx + x], a || b ? 2.2 : 3.5); } }
    const [si, sj] = this.cell(from), [ti, tj] = this.cell(to), start = sj * nx + si, goal = tj * nx + ti, g = new Float32Array(nx * nz).fill(Infinity), via = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz); g[start] = 0;
    const heap: [number, number][] = [[0, start]], push = (f: number, n: number) => { heap.push([f, n]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0][1], last = heap.pop()!; if (heap.length) { heap[0] = last; for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    while (heap.length) {
      const n = pop(); if (done[n]) continue; done[n] = 1; if (n === goal) break; const i = n % nx, j = (n - i) / nx;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= nx || z >= nz) continue; const m = z * nx + x, c = g[n] + (a && b ? Math.SQRT2 : 1) * cost[m]; if (c < g[m]) { g[m] = c; via[m] = n; push(c + Math.hypot(x - ti, z - tj), m); } }
    }
    let pts: P2[] = []; for (let n = goal; n >= 0; n = via[n]) pts.unshift(this.at(n % nx, Math.floor(n / nx))); pts[0] = from; pts[pts.length - 1] = to; if (pts.length < 2) pts = [from, to];
    // Rounding off the grid's corners: a few passes of averaging, ends held.
    for (let k = 0; k < 5; k++) pts = pts.map((p, i) => { if (!i || i === pts.length - 1) return p; const q: P2 = [(pts[i - 1][0] + p[0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + p[1] * 2 + pts[i + 1][1]) / 4]; return this.blocks.some((b) => q[0] > b[0] - 0.004 && q[0] < b[1] + 0.004 && q[1] > b[2] - 0.004 && q[1] < b[3] + 0.004) ? p : q; });
    // Over any lead already there, and gently down again on each side.
    const y = pts.map(([x, z]) => { let h = LEAD_R; for (const l of this.laid) for (const p of l) if (Math.hypot(p.x - x, p.z - z) < 0.0085) h = Math.max(h, p.y + LEAD_R * 2.1); return h; });
    const lift = y.map((_, i) => { let h = y[i]; for (let k = -3; k <= 3; k++) { const q = y[i + k]; if (q !== undefined) h = Math.max(h, LEAD_R + (q - LEAD_R) * (1 - Math.max(0, Math.abs(k) - 1) * 0.42)); } return h; });
    const out = pts.map(([x, z], i) => ({ x, z, y: lift[i] })); this.laid.push(out); return out;
  }
}
