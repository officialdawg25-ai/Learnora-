import { mapScale } from '../models/geography';
import { defineView, C } from './kit';
import { num } from '../format';
export default defineView(mapScale, ({ cm }, r) => {
  const px = 10; // drawing: 10 px per map cm (not to the screen's real size)
  const shown = Math.min(cm, 32);
  return <g>
    <text x={14} y={30} fontSize="12" fill={C.muted}>Map (drawing not to true size)</text>
    <line x1={20} x2={20 + shown * px} y1={70} y2={70} stroke={C.accent} strokeWidth="4" /><circle cx={20} cy={70} r="5" fill={C.ink} /><circle cx={20 + shown * px} cy={70} r="5" fill={C.ink} />
    <text x={20} y={95} fontSize="12" fill={C.ink}>{num(cm, 1)} cm on the map</text>
    <g transform="translate(20,140)">
      {Array.from({ length: 5 }, (_, i) => <rect key={i} x={i * 50} y={0} width={50} height={10} fill={i % 2 ? '#fff' : C.ink} stroke={C.ink} />)}
      {Array.from({ length: 6 }, (_, i) => <text key={i} x={i * 50} y={26} fontSize="10" textAnchor="middle" fill={C.ink}>{num(i * r.perCm * 5, 3)}</text>)}
      <text x={260} y={9} fontSize="10" fill={C.ink}>km</text>
      <text x={0} y={-8} fontSize="10" fill={C.muted}>Scale bar: each block = 5 cm on the map</text>
    </g>
    <text x={20} y={212} fontSize="14" fontWeight="700" fill={C.ink}>= {num(r.km, 3)} km on the ground</text>
  </g>;
});
