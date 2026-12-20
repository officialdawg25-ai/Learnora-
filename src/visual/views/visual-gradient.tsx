import { gradient } from '../models/geography';
import { defineView, C } from './kit';
import { num } from '../format';
export default defineView(gradient, ({ vi, he }, g) => {
  // true-to-angle side view: the drawing keeps the real slope angle
  const base = 260, rise = Math.min(160, base * (vi / he)), run = rise === 160 ? 160 * (he / vi) : base;
  return <g transform="translate(40,200)">
    <polygon points={`0,0 ${run},0 ${run},${-rise}`} fill="#e9e1cf" stroke={C.ink} strokeWidth="2" />
    <text x={run / 2} y={18} fontSize="11" textAnchor="middle" fill={C.ink}>HE = {num(he, 0)} m</text>
    <text x={run + 6} y={-rise / 2} fontSize="11" fill={C.ink}>VI = {vi} m</text>
    <text x={30} y={-8} fontSize="11" fill={C.warm}>{num(g.angle, 1)}°</text>
    <text x={0} y={-170} fontSize="14" fontWeight="700" fill={C.ink}>1 : {num(g.ratio, 1)}</text>
    <text x={0} y={-152} fontSize="10" fill={C.muted}>Side view drawn at the true angle</text>
  </g>;
});
