// First-year university work on a school practical: how sure is the gradient? Ordinary least squares with standard
// errors, the 95% range from Student's t, and the residuals. It assumes that x is known well, that the scatter in y is
// about the same everywhere and that the readings are independent; the screen says so.
export interface Pt { x: number; y: number }
export interface LineFit { n: number; free: number; slope: number; seSlope: number; intercept: number | null; seIntercept: number | null; t95: number; residuals: number[]; scatter: number }
/** Two-sided 95% points of Student's t for 1 to 30 degrees of freedom; 1.96 beyond 200. */
const T = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export const t95 = (free: number) => T[free - 1] ?? (free <= 40 ? 2.03 : free <= 60 ? 2.01 : free <= 200 ? 1.99 : 1.96);
export function lineFit(p: Pt[], throughOrigin: boolean): LineFit | null {
  const n = p.length, free = n - (throughOrigin ? 1 : 2); if (free < 1) return null;
  const mx = p.reduce((a, q) => a + q.x, 0) / n, my = p.reduce((a, q) => a + q.y, 0) / n, sxx = p.reduce((a, q) => a + (throughOrigin ? q.x ** 2 : (q.x - mx) ** 2), 0); if (!(sxx > 0)) return null;
  const slope = p.reduce((a, q) => a + (throughOrigin ? q.x * q.y : (q.x - mx) * (q.y - my)), 0) / sxx, c = throughOrigin ? 0 : my - slope * mx, residuals = p.map((q) => q.y - (slope * q.x + c)), s2 = residuals.reduce((a, r) => a + r * r, 0) / free;
  return { n, free, slope, seSlope: Math.sqrt(s2 / sxx), intercept: throughOrigin ? null : c, seIntercept: throughOrigin ? null : Math.sqrt(s2 * (1 / n + mx ** 2 / sxx)), t95: t95(free), residuals, scatter: Math.sqrt(s2) };
}
/** A value and its uncertainty, the uncertainty to one figure (two when it starts with 1) and the value to match. */
export function rounded(v: number, u: number): { value: string; plus: string } {
  if (!(u > 0) || !Number.isFinite(u)) return { value: String(Number(v.toPrecision(4))), plus: '0' };
  let e = Math.floor(Math.log10(u)); let figs = u / 10 ** e < 1.95 ? 1 : 0; if (Number((u / 10 ** (e - figs)).toFixed(0)) >= 10 ** (figs + 1)) { e += 1; figs = 1; } const dp = figs - e;
  const show = (x: number) => (dp >= 0 ? x.toFixed(Math.min(dp, 12)) : String(Math.round(x / 10 ** -dp) * 10 ** -dp)); return { value: show(v), plus: show(u) };
}
