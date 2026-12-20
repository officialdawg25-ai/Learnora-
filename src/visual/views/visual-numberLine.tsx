import { numberLine } from '../models/mathematics';
import { defineView, C } from './kit';
export default defineView(numberLine, ({ start, change }, { end }) => {
  const lo = Math.min(-10, start, end) , hi = Math.max(10, start, end);
  const sx = (v: number) => 14 + ((v - lo) / (hi - lo)) * 332;
  const ticks = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const step = (hi - lo) > 30 ? 5 : 1;
  const jumps = Array.from({ length: Math.abs(change) }, (_, i) => start + Math.sign(change) * i);
  return <g>
    <line x1={10} x2={350} y1={160} y2={160} stroke={C.ink} strokeWidth="2" />
    {ticks.map(v => <g key={v}><line x1={sx(v)} x2={sx(v)} y1={154} y2={166} stroke={C.ink} />{v % step === 0 && <text className="vw-tick" x={sx(v)} y={182} fontSize="10" textAnchor="middle">{v}</text>}</g>)}
    {jumps.map((v, i) => { const a = sx(v), b = sx(v + Math.sign(change)); return <path key={i} d={`M${a},155 Q${(a + b) / 2},${125 - Math.min(20, 300 / Math.abs(change))} ${b},155`} fill="none" stroke={change > 0 ? C.accent : C.bad} strokeWidth="2" />; })}
    <circle cx={sx(start)} cy={160} r="6" fill={C.muted} /><text x={sx(start)} y={205} fontSize="11" textAnchor="middle" fill={C.muted}>start</text>
    <circle cx={sx(end)} cy={160} r="7" fill={C.warm} /><text x={sx(end)} y={220} fontSize="12" fontWeight="700" textAnchor="middle" fill={C.ink}>{end}</text>
    <text x={180} y={40} fontSize="18" fontWeight="700" textAnchor="middle" fill={C.ink}>{start} {change >= 0 ? '+' : '-'} {Math.abs(change)} = {end}</text>
  </g>;
});
