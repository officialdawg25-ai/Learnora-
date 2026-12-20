import { fractions } from '../models/mathematics';
import { defineView, C } from './kit';
function Bar({ y, n, d, color }: { y: number; n: number; d: number; color: string }) {
  const w = 300 / d;
  return <g>{Array.from({ length: Math.max(d, n) }, (_, i) => <rect key={i} x={30 + i * w} y={y} width={w} height={44} fill={i < n ? color : '#fff'} stroke={C.ink} strokeOpacity={i < d ? 1 : 0.4} strokeDasharray={i < d ? undefined : '3 2'} />)}</g>;
}
export default defineView(fractions, ({ a, b, c, d }, r) => <g>
  <rect x={30} y={8} width={300} height={22} fill={C.soft} stroke={C.ink} /><text x={180} y={24} fontSize="12" textAnchor="middle" fill={C.ink}>1 whole</text>
  <Bar y={50} n={a} d={b} color="#9cc3dc" /><text x={4} y={77} fontSize="13" fontWeight="700" fill={C.ink}>{a}/{b}</text>
  <Bar y={120} n={c} d={d} color="#f0c98a" /><text x={4} y={147} fontSize="13" fontWeight="700" fill={C.ink}>{c}/{d}</text>
  <text x={180} y={200} fontSize="20" fontWeight="700" textAnchor="middle" fill={C.ink}>{a}/{b} {r.compare} {c}/{d}</text>
</g>);
