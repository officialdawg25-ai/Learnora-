import { newtonFirstLaw, cart } from '../models/physicalSciences';
import { defineView, C, frame, Axes, path, range } from './kit';
export default defineView(newtonFirstLaw, ({ m, F, mu, t }, s) => {
  const vMax = Math.max(1, cart(m, F, 1, mu, 1).v);
  const f = frame(0, 10, 0, Math.ceil(vMax), { l: 34, r: 10, t: 110, b: 22 });
  const track = 340, xPos = 14 + ((s.x % 50) / 50) * (track - 60);
  return <g>
    <rect x={10} y={70} width={track} height={6} fill={mu === 0 ? '#cfe3f0' : '#c8b9a0'} />
    <text x={12} y={92} fontSize="10" fill={C.muted}>{mu === 0 ? 'frictionless surface' : `rough surface, μ = ${mu}`}{s.x >= 50 ? ' · track repeats every 50 m' : ''}</text>
    <g transform={`translate(${xPos},38)`}>
      <rect width="48" height="26" rx="4" fill={C.accent} /><circle cx="10" cy="30" r="5" fill={C.ink} /><circle cx="38" cy="30" r="5" fill={C.ink} />
      {s.phase === 'push' && <><line x1={-30} x2={-4} y1={13} y2={13} stroke={C.good} strokeWidth="3" /><polygon points="-4,8 4,13 -4,18" fill={C.good} /><text x={-34} y={6} fontSize="10" fill={C.good}>F</text></>}
      {s.friction > 0 && s.v > 0 && <><line x1={24} x2={2} y1={36} y2={36} stroke={C.bad} strokeWidth="3" /><polygon points="2,31 -6,36 2,41" fill={C.bad} /><text x={12} y={50} fontSize="10" fill={C.bad}>f</text></>}
    </g>
    <Axes f={f} xTicks={[2, 4, 6, 8, 10]} yTicks={[0, Math.ceil(vMax)]} xLabel="t (s)" yLabel="v (m/s)" />
    <path d={path(range(0, 10, 201).map(tt => [tt, cart(m, F, 1, mu, tt).v]), f)} fill="none" stroke={C.muted} strokeDasharray="4 3" />
    <path d={path(range(0, t, Math.max(2, Math.round(t * 20))).map(tt => [tt, cart(m, F, 1, mu, tt).v]), f)} fill="none" stroke={C.accent} strokeWidth="3" />
    <circle cx={f.sx(t)} cy={f.sy(s.v)} r="4" fill={C.warm} />
  </g>;
});
