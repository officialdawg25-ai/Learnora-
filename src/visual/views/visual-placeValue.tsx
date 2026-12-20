import { placeValue } from '../models/mathematics';
import { defineView, C } from './kit';
export default defineView(placeValue, (_p, c) => {
  const cols = [{ n: c.h, label: 'Hundreds', x: 10 }, { n: c.t, label: 'Tens', x: 170 }, { n: c.o, label: 'Ones', x: 270 }];
  return <g>
    {cols.map(col => <text key={col.label} x={col.x} y={16} fontSize="12" fontWeight="700" fill={C.ink}>{col.label}: {col.n}</text>)}
    {Array.from({ length: c.h }, (_, i) => <g key={'h' + i} transform={`translate(${10 + (i % 3) * 52},${26 + Math.floor(i / 3) * 70})`}>
      <rect width="48" height="48" fill={C.soft} stroke={C.accent} />
      {Array.from({ length: 9 }, (_, k) => <line key={k} x1={(k + 1) * 4.8} x2={(k + 1) * 4.8} y1={0} y2={48} stroke={C.accent} strokeOpacity=".35" />)}
      {Array.from({ length: 9 }, (_, k) => <line key={'r' + k} y1={(k + 1) * 4.8} y2={(k + 1) * 4.8} x1={0} x2={48} stroke={C.accent} strokeOpacity=".35" />)}
    </g>)}
    {Array.from({ length: c.t }, (_, i) => <rect key={'t' + i} x={170 + i * 10} y={26} width="7" height="70" fill="#f3e6cc" stroke={C.warm} />)}
    {Array.from({ length: c.o }, (_, i) => <rect key={'o' + i} x={270 + (i % 3) * 14} y={26 + Math.floor(i / 3) * 14} width="10" height="10" fill="#d9ecdf" stroke={C.good} />)}
  </g>;
});
