import { linearFunction } from '../models/mathematics';
import { defineView, C, frame, Axes } from './kit';
export default defineView(linearFunction, ({ m, c }, r) => {
  const f = frame(-10, 10, -10, 10, { l: 70, r: 70, t: 6, b: 6 });
  const t = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
  return <g><Axes f={f} xTicks={t} yTicks={t} />
    <line x1={f.sx(-10)} y1={f.sy(m * -10 + c)} x2={f.sx(10)} y2={f.sy(m * 10 + c)} stroke={C.accent} strokeWidth="3" />
    {m !== 0 && Math.abs(c + m) <= 10 && <g><line x1={f.sx(0)} y1={f.sy(c)} x2={f.sx(1)} y2={f.sy(c)} stroke={C.warm} strokeWidth="2" /><line x1={f.sx(1)} y1={f.sy(c)} x2={f.sx(1)} y2={f.sy(c + m)} stroke={C.warm} strokeWidth="2" /></g>}
    {Math.abs(c) <= 10 && <circle cx={f.sx(0)} cy={f.sy(c)} r="5" fill={C.good} />}
    {r.xIntercept !== null && Math.abs(r.xIntercept) <= 10 && <circle cx={f.sx(r.xIntercept)} cy={f.sy(0)} r="5" fill={C.bad} />}
  </g>;
});
