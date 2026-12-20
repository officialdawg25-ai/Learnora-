import { density } from '../models/physicalSciences';
import { defineView, C } from './kit';
export default defineView(density, ({ vol, fluid }, d) => {
  const side = 40 + (vol / 2000) * 60, surface = 90, bottom = 220;
  const top = d.floats ? surface - side * (1 - d.submerged) : d.rho === d.rhoF ? surface + 20 : bottom - side;
  return <g>
    <rect x={80} y={surface} width={200} height={bottom - surface} fill={fluid === 2 ? '#f3e3b0' : C.water} />
    <polyline points={`80,60 80,${bottom} 280,${bottom} 280,60`} fill="none" stroke={C.ink} strokeWidth="2" />
    <rect x={180 - side / 2} y={top} width={side} height={side} fill={C.warm} fillOpacity=".85" stroke={C.ink} />
    <line x1={80} x2={280} y1={surface} y2={surface} stroke={C.accent} strokeWidth="2" />
    <text x={290} y={surface + 4} fontSize="10" fill={C.muted}>surface</text>
    <text x={180} y={28} fontSize="14" fontWeight="700" textAnchor="middle" fill={C.ink}>{d.floats ? 'Floats' : d.rho === d.rhoF ? 'Suspended' : 'Sinks'}</text>
  </g>;
});
