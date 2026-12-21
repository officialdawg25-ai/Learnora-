import { populationGrowth, population } from '../models/lifeSciences';
import { defineView, C, frame, Axes, path, range } from './kit';
export default defineView(populationGrowth, ({ N0, r, K, t }, p) => {
  const top = Math.ceil((K * 1.5) / 500) * 500;
  const f = frame(0, 20, 0, top);
  const pts = range(0, 20, 201);
  return <g><Axes f={f} xTicks={[5, 10, 15, 20]} yTicks={[0, top / 2, top]} xLabel="time (years)" yLabel="population" />
    <line x1={f.sx(0)} x2={f.sx(20)} y1={f.sy(K)} y2={f.sy(K)} stroke={C.warm} strokeDasharray="5 4" /><text x={f.sx(20) - 2} y={f.sy(K) - 4} fontSize="10" textAnchor="end" fill={C.warm}>K = {K}</text>
    <path d={path(pts.map(x => [x, Math.min(top * 1.4, population(N0, r, K, x).exponential)]), f)} fill="none" stroke={C.bad} strokeWidth="2" strokeDasharray="6 3" />
    <path d={path(pts.map(x => [x, population(N0, r, K, x).logistic]), f)} fill="none" stroke={C.accent} strokeWidth="3" />
    <line x1={f.sx(t)} x2={f.sx(t)} y1={f.sy(0)} y2={f.sy(top)} stroke={C.muted} />
    <circle cx={f.sx(t)} cy={f.sy(p.logistic)} r="5" fill={C.accent} />
    <text x={110} y={24} fontSize="10" fill={C.bad}>- - geometric (no limits)</text><text x={110} y={38} fontSize="10" fill={C.accent}>— logistic (limited)</text>
  </g>;
});
