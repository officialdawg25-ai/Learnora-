import { punnett } from '../models/lifeSciences';
import { defineView, C } from './kit';
export default defineView(punnett, (_p, c) => <g transform="translate(70,20)">
  {c.gametes[1].map((g, j) => <text key={'top' + j} x={70 + j * 80} y={14} fontSize="16" fontWeight="700" textAnchor="middle" fill={C.ink}>{g}</text>)}
  {c.gametes[0].map((g, i) => <text key={'left' + i} x={14} y={66 + i * 80} fontSize="16" fontWeight="700" textAnchor="middle" fill={C.ink}>{g}</text>)}
  {c.grid.map((row, i) => row.map((g, j) => <g key={`${i}${j}`}>
    <rect x={30 + j * 80} y={26 + i * 80} width={80} height={80} fill={g === 'tt' ? '#f3e6cc' : C.soft} stroke={C.ink} />
    <text x={70 + j * 80} y={66 + i * 80} fontSize="18" fontWeight="700" textAnchor="middle" fill={C.ink}>{g}</text>
    <text x={70 + j * 80} y={86 + i * 80} fontSize="10" textAnchor="middle" fill={C.muted}>{g === 'tt' ? 'short' : 'tall'}</text>
  </g>))}
</g>);
