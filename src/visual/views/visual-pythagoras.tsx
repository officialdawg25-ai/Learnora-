import { pythagoras } from '../models/mathematics';
import { defineView, C } from './kit';
export default defineView(pythagoras, ({ a, b }, h) => {
  const u = 150 / Math.max(a, b, 6);
  const A = { x: 110, y: 150 }, B = { x: 110 + b * u, y: 150 }, Ct = { x: 110, y: 150 - a * u };
  return <g>
    <rect x={A.x - a * u} y={Ct.y} width={a * u} height={a * u} fill="#9cc3dc" fillOpacity=".5" stroke={C.accent} />
    <rect x={A.x} y={A.y} width={b * u} height={Math.min(b * u, 86)} fill="#f0c98a" fillOpacity=".5" stroke={C.warm} />
    <polygon points={`${A.x},${A.y} ${B.x},${B.y} ${Ct.x},${Ct.y}`} fill="#fff" stroke={C.ink} strokeWidth="2" />
    <rect x={A.x} y={A.y - 10} width={10} height={10} fill="none" stroke={C.ink} />
    <text x={A.x - (a * u) / 2} y={Ct.y + (a * u) / 2} fontSize="12" textAnchor="middle" fill={C.ink}>a² = {a * a}</text>
    <text x={A.x + (b * u) / 2} y={A.y + 20} fontSize="12" textAnchor="middle" fill={C.ink}>b² = {b * b}</text>
    <text x={(B.x + Ct.x) / 2 + 10} y={(B.y + Ct.y) / 2} fontSize="13" fontWeight="700" fill={C.ink}>c = {h.exact}</text>
  </g>;
});
