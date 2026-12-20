import { circuits } from '../models/physicalSciences';
import { defineView, C } from './kit';
import { num } from '../format';
function Resistor({ x, y, label, sub }: { x: number; y: number; label: string; sub: string }) {
  return <g><rect x={x - 26} y={y - 9} width={52} height={18} fill="#fff" stroke={C.ink} strokeWidth="2" /><text x={x} y={y + 4} fontSize="10" textAnchor="middle" fill={C.ink}>{label}</text><text x={x} y={y + 24} fontSize="10" textAnchor="middle" fill={C.muted}>{sub}</text></g>;
}
export default defineView(circuits, ({ parallel, emf, r, R1, R2 }, c) => <g>
  <g stroke={C.ink} strokeWidth="2" fill="none">
    <polyline points="40,40 320,40 320,200 40,200 40,40" />
  </g>
  <g><rect x={28} y={105} width={24} height={30} fill="#fff" /><line x1={30} x2={50} y1={112} y2={112} stroke={C.ink} strokeWidth="3" /><line x1={34} x2={46} y1={124} y2={124} stroke={C.ink} strokeWidth="3" />
    <text x={58} y={122} fontSize="11" fill={C.ink}>{emf} V{r > 0 ? ` (r = ${r} Ω)` : ''}</text></g>
  {parallel
    ? <g><polyline points="140,40 140,115 280,115 280,40" fill="none" stroke={C.ink} strokeWidth="2" />
        <Resistor x={210} y={40} label={`R1 ${R1} Ω`} sub={`${num(c.branch[0].I)} A`} /><Resistor x={210} y={115} label={`R2 ${R2} Ω`} sub={`${num(c.branch[1].I)} A`} /></g>
    : <g><Resistor x={150} y={40} label={`R1 ${R1} Ω`} sub={`${num(c.branch[0].V)} V`} /><Resistor x={250} y={40} label={`R2 ${R2} Ω`} sub={`${num(c.branch[1].V)} V`} /></g>}
  <circle cx={180} cy={200} r={14} fill="#fff" stroke={C.ink} strokeWidth="2" /><text x={180} y={204} fontSize="11" textAnchor="middle" fill={C.ink}>A</text>
  <text x={200} y={224} fontSize="11" fill={C.ink}>I = {num(c.I)} A</text>
</g>);
