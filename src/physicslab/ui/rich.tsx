// Symbols with subscripts: "v_y" is written v with a small lowered y, in text and in SVG pictures.

import { Fragment, type ReactNode } from 'react';

const SPLIT = /([A-Za-zλθΣ])_([A-Za-z0-9])/g;
function parts(t: string, small: (s: string, k: number) => ReactNode): ReactNode { const out: ReactNode[] = []; let at = 0, k = 0; for (const m of t.matchAll(SPLIT)) { out.push(<Fragment key={k++}>{t.slice(at, m.index) + m[1]}</Fragment>, small(m[2], k++)); at = m.index + m[0].length; } return k ? [...out, <Fragment key={k}>{t.slice(at)}</Fragment>] : t; }
export const rich = (t: string) => parts(t, (s, k) => <sub key={k}>{s}</sub>);
/** For SVG text: a lowered tspan, and a raised empty one so that what follows is level again. */
export const richSvg = (t: string) => parts(t, (s, k) => <Fragment key={k}><tspan dy="0.28em" fontSize="0.75em">{s}</tspan><tspan dy="-0.21em">{'\u200b'}</tspan></Fragment>);
