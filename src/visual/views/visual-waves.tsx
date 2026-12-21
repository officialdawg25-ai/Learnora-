import { waves } from '../models/physicalSciences';
import { defineView, C, frame, Axes, path, range } from './kit';
export default defineView(waves, ({ A, lambda, f: fr, t }) => {
  const f = frame(0, 8, -1.2, 1.2, { l: 34, r: 10, t: 14, b: 24 });
  const y = (x: number) => A * Math.sin(2 * Math.PI * (x / lambda - fr * t));
  return <g><Axes f={f} xTicks={[1, 2, 3, 4, 5, 6, 7, 8]} yTicks={[-1, 1]} xLabel="x (m)" yLabel="y (m)" />
    <path d={path(range(0, 8, 321).map(x => [x, y(x)]), f)} fill="none" stroke={C.accent} strokeWidth="3" />
    <circle cx={f.sx(2)} cy={f.sy(y(2))} r="6" fill={C.warm} /><text x={f.sx(2) + 8} y={f.sy(y(2)) - 8} fontSize="10" fill={C.warm}>one particle</text>
    {lambda <= 4 && <g><line x1={f.sx(0.25 * lambda + fr * t * lambda % lambda)} x2={f.sx(1.25 * lambda + fr * t * lambda % lambda)} y1={f.sy(1.1)} y2={f.sy(1.1)} stroke={C.good} strokeWidth="2" /><text x={f.sx(0.75 * lambda + fr * t * lambda % lambda)} y={f.sy(1.1) - 4} fontSize="10" textAnchor="middle" fill={C.good}>λ</text></g>}
  </g>;
});
