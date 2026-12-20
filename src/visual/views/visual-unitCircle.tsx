import { unitCircle } from '../models/mathematics';
import { defineView, C } from './kit';
export default defineView(unitCircle, ({ theta }, r) => {
  const cx = 130, cy = 120, R = 95, px = cx + R * r.x, py = cy - R * r.y;
  const big = theta > 180 ? 1 : 0;
  return <g>
    <line x1={cx - R - 15} x2={cx + R + 15} y1={cy} y2={cy} stroke={C.muted} /><line x1={cx} x2={cx} y1={cy - R - 15} y2={cy + R + 15} stroke={C.muted} />
    <circle cx={cx} cy={cy} r={R} fill="none" stroke={C.line} strokeWidth="2" />
    {theta > 0 && theta < 360 && <path d={`M${cx + 24},${cy} A24,24 0 ${big} 0 ${cx + 24 * r.x},${cy - 24 * r.y}`} fill="none" stroke={C.warm} strokeWidth="2" />}
    <line x1={cx} y1={cy} x2={px} y2={py} stroke={C.ink} strokeWidth="2" />
    <line x1={px} y1={py} x2={px} y2={cy} stroke={C.bad} strokeWidth="3" /><line x1={cx} y1={cy} x2={px} y2={cy} stroke={C.accent} strokeWidth="3" />
    <circle cx={px} cy={py} r="5" fill={C.ink} />
    <text x={250} y={40} fontSize="13" fill={C.bad}>sin θ = {r.exact?.sin ?? r.y.toFixed(3)}</text>
    <text x={250} y={62} fontSize="13" fill={C.accent}>cos θ = {r.exact?.cos ?? r.x.toFixed(3)}</text>
    <text x={250} y={84} fontSize="13" fill={C.ink}>θ = {theta}°</text>
    {(['S', 'A', 'T', 'C'] as const).map((l, i) => <text key={l} x={cx + (i === 1 || i === 3 ? 60 : -70)} y={cy + (i < 2 ? -60 : 70)} fontSize="12" fill={C.muted}>{l}</text>)}
  </g>;
});
