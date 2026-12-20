import { areaPerimeter } from '../models/mathematics';
import { defineView, C } from './kit';
export default defineView(areaPerimeter, ({ l, w }) => {
  const u = Math.min(300 / 12, 200 / 12);
  return <g transform="translate(20,14)">
    {Array.from({ length: l * w }, (_, i) => <rect key={i} x={(i % l) * u} y={Math.floor(i / l) * u} width={u} height={u} fill={C.soft} stroke={C.accent} strokeOpacity=".4" />)}
    <rect x={0} y={0} width={l * u} height={w * u} fill="none" stroke={C.warm} strokeWidth="3" />
    <text x={(l * u) / 2} y={w * u + 16} fontSize="12" textAnchor="middle" fill={C.ink}>{l} units</text>
    <text x={l * u + 6} y={(w * u) / 2} fontSize="12" fill={C.ink}>{w} units</text>
  </g>;
});
