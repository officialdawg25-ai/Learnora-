// The oscilloscope's screen, large enough to read (PL-20): the same trace as on the bench.
import { useMemo } from 'react';
import { TIME_DIV, VOLT_DIV, heightDivs, volts, waveDivs, type SAction, type Shape, type SState } from '../engine/scope';
import type { PanelProps } from '../learning/experiment';

/** The trace as screen divisions: x 0 to 10, y up from the middle. */
export const tracePoints = (s: SState, n = 600): [number, number][] => { const per = waveDivs(s), out: [number, number][] = []; if (per < 0.05) return out; for (let i = 0; i <= n; i++) { const x = (i / n) * 10; out.push([x, volts(s, (x * TIME_DIV[s.t]) / 1000) / VOLT_DIV[s.v]]); } return out; };
export default function ScopePanel({ state: s, act }: PanelProps<SState, SAction>) {
  const d = useMemo(() => tracePoints(s).map(([x, y], i) => `${i ? 'L' : 'M'}${(x * 30).toFixed(1)} ${(120 - y * 30).toFixed(1)}`).join(''), [s]);
  return <section className="ck" aria-label="Oscilloscope screen"><h3 className="pl-sub">Screen</h3>
    <svg className="sc-screen" viewBox="-2 -2 304 244" role="img" aria-label={`A ${s.shape} wave. One wave takes ${waveDivs(s).toFixed(1)} divisions across and ${heightDivs(s).toFixed(1)} divisions up. ${TIME_DIV[s.t]} milliseconds and ${VOLT_DIV[s.v]} volts for each division.`}><defs><clipPath id="sc-clip"><rect width="300" height="240" /></clipPath></defs>
      <rect width="300" height="240" fill="#06231c" />{Array.from({ length: 11 }, (_, i) => <path key={i} className={i === 5 ? 'mid' : ''} d={`M${i * 30} 0V240`} />)}{Array.from({ length: 9 }, (_, i) => <path key={i} className={i === 4 ? 'mid' : ''} d={`M0 ${i * 30}H300`} />)}
      {Array.from({ length: 51 }, (_, i) => <path key={`x${i}`} className="mid" d={`M${i * 6} 117V123`} />)}{Array.from({ length: 41 }, (_, i) => <path key={`y${i}`} className="mid" d={`M147 ${i * 6}H153`} />)}
      {d ? <path className="ray" d={d} clipPath="url(#sc-clip)" /> : <rect className="ray" x={0} y={120 - (heightDivs(s) * 30) / 2} width={300} height={heightDivs(s) * 30} opacity={0.35} />}</svg>
    <p className="tiny" role="status">{TIME_DIV[s.t]} ms for each division across · {VOLT_DIV[s.v]} V for each division up</p>
    <div className="mv-row" role="group" aria-label="Shape of the wave">{(['sine', 'square', 'triangle'] as Shape[]).map((k) => <button key={k} aria-pressed={s.shape === k} onClick={() => act({ type: 'shape', shape: k })}>{k[0].toUpperCase() + k.slice(1)}</button>)}</div>
  </section>;
}
