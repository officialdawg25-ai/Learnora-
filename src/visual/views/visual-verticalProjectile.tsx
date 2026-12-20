import { verticalProjectile } from '../models/physicalSciences';
import { G } from '../models/physicalSciences';
import { defineView, C, frame, Axes, path, range } from './kit';
export default defineView(verticalProjectile, ({ v0, t }, s) => {
  const hTop = Math.max(5, Math.ceil(s.hMax / 5) * 5);
  const f = frame(0, 6, 0, hTop, { l: 110, r: 10, t: 10, b: 22 });
  const y = (tt: number) => (tt <= s.tFlight ? v0 * tt - 0.5 * G * tt * tt : 0);
  const by = f.sy(Math.max(0, s.y));
  return <g>
    <line x1={50} x2={50} y1={f.sy(0)} y2={f.sy(hTop)} stroke={C.line} strokeWidth="6" />
    <circle cx={50} cy={by} r="9" fill={C.warm} />
    {!s.landed && s.v !== 0 && <g><line x1={72} x2={72} y1={by} y2={by - Math.sign(s.v) * Math.min(40, Math.abs(s.v) * 2)} stroke={C.accent} strokeWidth="3" /><text x={78} y={by} fontSize="10" fill={C.accent}>v</text></g>}
    <Axes f={f} xTicks={[1, 2, 3, 4, 5, 6]} yTicks={[0, hTop / 2, hTop]} xLabel="t (s)" yLabel="height (m)" />
    <path d={path(range(0, 6, 241).map(tt => [tt, y(tt)]), f)} fill="none" stroke={C.muted} strokeDasharray="4 3" />
    <path d={path(range(0, t, Math.max(2, Math.round(t * 40))).map(tt => [tt, y(tt)]), f)} fill="none" stroke={C.accent} strokeWidth="3" />
  </g>;
});
