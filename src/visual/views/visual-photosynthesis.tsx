import { photosynthesis } from '../models/lifeSciences';
import { defineView, C } from './kit';
export default defineView(photosynthesis, (_p, r) => {
  const bars: Array<[string, number]> = [['Light', r.lightF], ['CO₂', r.co2F], ['Temperature', r.tempF]];
  return <g>
    <text x={10} y={18} fontSize="11" fill={C.muted}>How much each factor allows (the lowest one sets the rate)</text>
    {bars.map(([label, v], i) => {
      const lim = r.limiting.startsWith(label.toLowerCase().slice(0, 3)) || (label === 'CO₂' && r.limiting.startsWith('carbon'));
      return <g key={label} transform={`translate(10,${34 + i * 40})`}>
        <text x={0} y={16} fontSize="12" fill={C.ink}>{label}</text>
        <rect x={90} y={2} width={200} height={20} fill={C.grid} />
        <rect x={90} y={2} width={200 * v} height={20} fill={lim ? C.bad : C.accent} />
        {lim && <text x={296} y={17} fontSize="10" fontWeight="700" fill={C.bad}>limiting</text>}
      </g>;
    })}
    <text x={10} y={178} fontSize="12" fill={C.ink}>Rate of photosynthesis</text>
    <rect x={100} y={164} width={200} height={26} fill={C.grid} /><rect x={100} y={164} width={2 * r.rate} height={26} fill={C.good} />
    <text x={306} y={182} fontSize="12" fontWeight="700" fill={C.ink}>{Math.round(r.rate)}</text>
    <text x={10} y={224} fontSize="10" fill={C.muted}>Illustrative model, arbitrary units, not measured data</text>
  </g>;
});
