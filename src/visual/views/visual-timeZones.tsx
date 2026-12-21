import { timeZones } from '../models/geography';
import { defineView, C } from './kit';
export default defineView(timeZones, ({ lonA, lonB }, r) => {
  const sx = (l: number) => 20 + ((l + 180) / 360) * 320;
  return <g>
    <rect x={20} y={60} width={320} height={110} fill={C.water} stroke={C.muted} />
    {Array.from({ length: 25 }, (_, i) => -180 + i * 15).map(l => <line key={l} x1={sx(l)} x2={sx(l)} y1={60} y2={170} stroke="#fff" strokeOpacity={l % 45 === 0 ? 1 : 0.5} />)}
    <line x1={sx(0)} x2={sx(0)} y1={52} y2={178} stroke={C.ink} strokeWidth="2" /><text x={sx(0)} y={48} fontSize="10" textAnchor="middle" fill={C.ink}>0° Greenwich</text>
    {[[lonA, 'A', C.accent], [lonB, 'B', C.warm]].map(([l, n, col]) => <g key={n as string}><line x1={sx(l as number)} x2={sx(l as number)} y1={60} y2={170} stroke={col as string} strokeWidth="3" /><text x={sx(l as number)} y={190} fontSize="12" fontWeight="700" textAnchor="middle" fill={col as string}>{n}</text></g>)}
    <text x={20} y={214} fontSize="11" fill={C.muted}>West (earlier)</text><text x={340} y={214} fontSize="11" textAnchor="end" fill={C.muted}>East (later)</text>
    <text x={180} y={232} fontSize="13" fontWeight="700" textAnchor="middle" fill={C.ink}>Time at B: {r.time}</text>
  </g>;
});
