import { sunAngle } from '../models/geography';
import { defineView, C } from './kit';
import { rad } from '../format';
export default defineView(sunAngle, (_p, s) => {
  const cx = 110, cy = 190, R = 120, alt = Math.max(0, s.noonAltitude);
  const sxp = cx + R * Math.cos(rad(alt)), syp = cy - R * Math.sin(rad(alt));
  return <g>
    <rect x={0} y={cy} width={360} height={50} fill="#d9ecdf" /><line x1={0} x2={360} y1={cy} y2={cy} stroke={C.good} strokeWidth="2" />
    <path d={`M${cx - R},${cy} A${R},${R} 0 0 1 ${cx + R},${cy}`} fill="none" stroke={C.line} strokeDasharray="4 4" />
    {s.noonAltitude > 0 && <><line x1={cx} y1={cy} x2={sxp} y2={syp} stroke={C.warm} strokeWidth="2" /><circle cx={sxp} cy={syp} r="12" fill="#f5c542" stroke={C.warm} /></>}
    <path d={`M${cx + 30},${cy} A30,30 0 0 0 ${cx + 30 * Math.cos(rad(alt))},${cy - 30 * Math.sin(rad(alt))}`} fill="none" stroke={C.warm} />
    <circle cx={cx} cy={cy - 6} r="6" fill={C.ink} />
    <text x={250} y={40} fontSize="12" fill={C.ink}>Noon Sun: {s.noonAltitude > 0 ? `${s.noonAltitude.toFixed(1)}°` : 'below horizon'}</text>
    <text x={250} y={60} fontSize="12" fill={C.ink}>Daylight: {s.dayHours.toFixed(1)} h</text>
    <rect x={250} y={70} width={96} height={12} fill={C.ink} /><rect x={250} y={70} width={96 * (s.dayHours / 24)} height={12} fill="#f5c542" />
  </g>;
});
