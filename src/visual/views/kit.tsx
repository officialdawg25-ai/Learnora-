// Drawing helpers shared by the catalogue views. Every view draws into a
// 360 × 240 SVG and must not hold its own state: the host owns the values.
import type { ReactElement } from 'react';
import type { Params, WidgetMeta } from '../catalogueTypes';

export const W = 360, H = 240;
export const C = { ink: '#172433', muted: '#5f6d78', line: '#e4e7e5', grid: '#eef1f2', accent: '#2f5d7c', soft: '#e8f0f5', warm: '#b07a1e', good: '#1d5b33', bad: '#8a1c12', water: '#cfe3f0' };

export type View<P extends Params = Params, R = unknown> = { meta: WidgetMeta<P, R>; draw: (p: P, c: R) => ReactElement };
/** Typed against the widget's own parameters, then erased so the host can hold any view. */
export function defineView<P extends Params, R>(meta: WidgetMeta<P, R>, draw: (p: P, c: R) => ReactElement): View {
  return { meta, draw } as unknown as View;
}

/** A plotting frame mapping data coordinates into a padded box. */
export function frame(xMin: number, xMax: number, yMin: number, yMax: number, pad = { l: 34, r: 10, t: 10, b: 24 }) {
  const sx = (x: number) => pad.l + ((x - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
  const sy = (y: number) => H - pad.b - ((y - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);
  return { sx, sy, pad, xMin, xMax, yMin, yMax };
}

export function Axes({ f, xTicks, yTicks, xLabel, yLabel }: { f: ReturnType<typeof frame>; xTicks: number[]; yTicks: number[]; xLabel?: string; yLabel?: string }) {
  const x0 = f.sx(Math.max(f.xMin, Math.min(0, f.xMax))), y0 = f.sy(Math.max(f.yMin, Math.min(0, f.yMax)));
  return <g>
    {xTicks.map(v => <line key={'gx' + v} x1={f.sx(v)} x2={f.sx(v)} y1={f.sy(f.yMin)} y2={f.sy(f.yMax)} stroke={C.grid} />)}
    {yTicks.map(v => <line key={'gy' + v} x1={f.sx(f.xMin)} x2={f.sx(f.xMax)} y1={f.sy(v)} y2={f.sy(v)} stroke={C.grid} />)}
    <line x1={f.sx(f.xMin)} x2={f.sx(f.xMax)} y1={y0} y2={y0} stroke={C.muted} />
    <line x1={x0} x2={x0} y1={f.sy(f.yMin)} y2={f.sy(f.yMax)} stroke={C.muted} />
    {xTicks.filter(v => v !== 0).map(v => <text key={'tx' + v} className="vw-tick" x={f.sx(v)} y={Math.min(H - 4, y0 + 13)} fontSize="10" textAnchor="middle">{v}</text>)}
    {yTicks.filter(v => v !== 0).map(v => <text key={'ty' + v} className="vw-tick" x={Math.max(26, x0 - 4)} y={f.sy(v) + 4} fontSize="10" textAnchor="end">{v}</text>)}
    {xLabel && <text x={W - 6} y={H - 4} fontSize="10" textAnchor="end" fill={C.muted}>{xLabel}</text>}
    {yLabel && <text x={x0 + 5} y={f.pad.t + 9} fontSize="10" fill={C.muted}>{yLabel}</text>}
  </g>;
}

export function path(points: Array<[number, number]>, f: ReturnType<typeof frame>): string {
  let d = '', pen = false;
  for (const [x, y] of points) {
    if (!Number.isFinite(y) || y < f.yMin - (f.yMax - f.yMin) || y > f.yMax + (f.yMax - f.yMin)) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${f.sx(x).toFixed(1)},${f.sy(y).toFixed(1)}`; pen = true;
  }
  return d;
}

export const range = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
