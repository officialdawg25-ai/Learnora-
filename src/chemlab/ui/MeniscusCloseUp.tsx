import { useEffect, useState } from 'react';
import type { Colour } from '../engine/acidbase';

/**
 * Close-up of the burette scale at the liquid level. The level comes from the
 * engine; the learner reads the scale and records the value. The eye-position
 * slider shows parallax: the engine applies the same offset to the reading.
 */
export function MeniscusCloseUp({ level, colour, onRead, onCancel }: { level: number; colour?: Colour; onRead: (eyeOffset: number) => void; onCancel: () => void }) {
  const [eye, setEye] = useState(0);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onCancel]);
  const pxPerMl = 120; const H = 360; const W = 260;
  const centre = Math.round(level * 2) / 2;
  const top = centre - 1.5; // mL at the top of the view
  const y = (ml: number) => (ml - top) * pxPerMl;
  const parallax = eye * 0.2; // mL; matches the engine's parallax model
  const ticks: number[] = [];
  for (let ml = Math.floor(top * 10) / 10; ml <= top + H / pxPerMl + 0.1; ml = Math.round((ml + 0.1) * 10) / 10) ticks.push(ml);
  // Apparent scale shift with eye position: the scale appears to move opposite to the eye.
  const shift = -parallax * pxPerMl;
  const meniscusY = y(level);
  const tint = colour && colour.alpha > 0.02 ? `rgba(${colour.rgb.join(',')},${0.25 + colour.alpha * 0.6})` : 'rgba(190,215,235,0.55)';
  return <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Burette reading close-up">
    <div className="cl-dialog cl-closeup">
      <h2>Read the burette</h2>
      <p className="tiny">Read the bottom of the meniscus with your eye level with it. The scale reads 0.00 at the top and increases downwards; read to the nearest 0.05 mL.</p>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Burette scale near the liquid level">
        <defs><clipPath id="cl-tube"><rect x="90" y="0" width="80" height={H} rx="6" /></clipPath></defs>
        <rect x="90" y="0" width="80" height={H} fill="#f4f8fb" stroke="#9fb3c2" />
        <g clipPath="url(#cl-tube)">
          <path d={`M90 ${meniscusY - 9} Q130 ${meniscusY + 9} 170 ${meniscusY - 9} L170 ${H} L90 ${H} Z`} fill={tint} />
          <path d={`M90 ${meniscusY - 9} Q130 ${meniscusY + 9} 170 ${meniscusY - 9}`} stroke="#4a6377" strokeWidth="2" fill="none" />
        </g>
        <g transform={`translate(0 ${shift})`}>
          {ticks.map((ml) => { const major = Math.abs(ml - Math.round(ml)) < 1e-6; const half = Math.abs(ml * 2 - Math.round(ml * 2)) < 1e-6; return <g key={ml}>
            <line x1="90" x2={90 + (major ? 40 : half ? 28 : 16)} y1={y(ml)} y2={y(ml)} stroke="#1d2a35" strokeWidth={major ? 2 : 1} />
            {major && <text x="80" y={y(ml) + 5} textAnchor="end" fontSize="16" fill="#1d2a35">{Math.round(ml)}</text>}
          </g>; })}
        </g>
        <line x1="0" x2={W} y1={H / 2 - eye * 60} y2={H / 2 - eye * 60} stroke="#c0392b" strokeDasharray="5 4" />
        <text x={W - 4} y={H / 2 - eye * 60 - 6} textAnchor="end" fontSize="11" fill="#c0392b">eye line</text>
      </svg>
      <label className="cl-field">Eye position
        <input type="range" min={-1} max={1} step={0.25} value={eye} onChange={(e) => setEye(Number(e.target.value))} aria-valuetext={eye === 0 ? 'level with the meniscus' : eye > 0 ? 'above the meniscus' : 'below the meniscus'} />
        <span className="tiny">{eye === 0 ? 'Level with the meniscus' : eye > 0 ? 'Above the meniscus' : 'Below the meniscus'}</span>
      </label>
      <div className="cl-actions-row"><button className="button" onClick={onCancel}>Close</button><button className="button button-dark" autoFocus onClick={() => onRead(eye)}>Take this reading</button></div>
      <p className="tiny">Then type the value you read into your notebook.</p>
    </div></div>;
}
