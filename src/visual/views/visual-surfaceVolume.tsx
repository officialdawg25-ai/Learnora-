import { surfaceVolume } from '../models/lifeSciences';
import { defineView, C } from './kit';
import { format, toNumber } from '../rational';
export default defineView(surfaceVolume, ({ s }, c) => {
  const u = 12, k = s * u * 0.5;
  return <g>
    <g transform={`translate(${110 - k / 2},${150 - s * u})`}>
      <polygon points={`0,${k} ${k},0 ${k + s * u},0 ${s * u},${k}`} fill="#d9ecdf" stroke={C.good} />
      <polygon points={`${s * u},${k} ${k + s * u},0 ${k + s * u},${s * u} ${s * u},${k + s * u}`} fill="#b9d9c3" stroke={C.good} />
      <rect x={0} y={k} width={s * u} height={s * u} fill="#e6f2ea" stroke={C.good} />
    </g>
    <text x={240} y={60} fontSize="12" fill={C.ink}>SA : V</text>
    <rect x={240} y={70} width={30} height={140} fill={C.grid} />
    <rect x={240} y={210 - 140 * (toNumber(c.ratio) / 6)} width={30} height={140 * (toNumber(c.ratio) / 6)} fill={C.accent} />
    <text x={278} y={214 - 140 * (toNumber(c.ratio) / 6)} fontSize="12" fontWeight="700" fill={C.ink}>{format(c.ratio)} : 1</text>
  </g>;
});
