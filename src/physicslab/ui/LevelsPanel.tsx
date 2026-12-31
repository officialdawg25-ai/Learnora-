// One moment on three levels, side by side: what you see, what the particles are doing, and how a chemist
// writes it. The picture's particles are far fewer and far larger than real ones; it says so.
import { useEffect, useRef, useState } from 'react';
import type { LevelsView } from '../learning/experiment';
import { rich } from './rich';

const W = 300, H = 150, rnd = (n: number) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
export default function LevelsPanel({ view }: { view: LevelsView }) {
  const ref = useRef<HTMLCanvasElement>(null), live = useRef(view); live.current = view; const [on, setOn] = useState(() => !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false));
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d'); if (!c || !g) return; const k = Math.min(2, window.devicePixelRatio || 1); c.width = W * k; c.height = H * k; let f = 0, last = 0, clock = 0; const ball = new Map<string, { x: number; y: number; a: number }>();
    const draw = (t: number) => { const dt = Math.min(0.05, last ? (t - last) / 1000 : 0); last = t; clock += dt; const v = live.current; g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#f7f9fa'; g.fillRect(0, 0, W, H); if (v.space === 'liquid') { g.fillStyle = '#e4eff5'; g.fillRect(0, 12, W, H - 12); }
      let i = 0; const total = v.particles.reduce((a, p) => a + p.n, 0), cols = Math.ceil(Math.sqrt(total * 2)); g.font = 'bold 9px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const p of v.particles) for (let n = 0; n < p.n; n++, i++) { const id = `${p.name}${n}`; let b = ball.get(id); if (!b) { b = { x: 12 + rnd(i + 1) * (W - 24), y: 22 + rnd(i + 77) * (H - 34), a: rnd(i + 31) * 6.283 }; ball.set(id, b); }
        let x = b.x, y = b.y; if (v.space === 'solid') { const q = 15 * (p.r / 7 + 0.35); x = W / 2 + ((i % cols) - (cols - 1) / 2) * q + Math.sin(clock * 9 + i * 2.1) * v.speed * 1.4; y = H - 16 - Math.floor(i / cols) * q + Math.cos(clock * 8 + i * 1.3) * v.speed * 1.4; } else { const s = (v.space === 'gas' ? 95 : 34) * v.speed; b.x += Math.cos(b.a) * s * dt; b.y += Math.sin(b.a) * s * dt; const top = v.space === 'liquid' ? 14 : 2; if (b.x < p.r + 2 || b.x > W - p.r - 2) { b.a = Math.PI - b.a; b.x = Math.max(p.r + 2, Math.min(W - p.r - 2, b.x)); } if (b.y < top + p.r || b.y > H - p.r - 2) { b.a = -b.a; b.y = Math.max(top + p.r, Math.min(H - p.r - 2, b.y)); } if (v.space === 'liquid') b.a += Math.sin(clock * 3 + i * 1.7) * 2.2 * dt; x = b.x; y = b.y; }
        g.beginPath(); g.arc(x, y, p.r, 0, 6.2832); g.fillStyle = p.colour; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(20,30,40,.65)'; g.stroke(); if (p.charge) { g.fillStyle = '#fff'; g.fillText(p.charge, x, y + 0.5); } }
      if (on) f = requestAnimationFrame(draw); };
    f = requestAnimationFrame(draw); return () => cancelAnimationFrame(f);
  }, [on, on ? null : view]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="ck lv" aria-label="Three levels"><h3 className="pl-sub">Three ways to see it</h3>
    <div className="lv-one"><b>What you see</b><p>{view.see}</p></div>
    <div className="lv-one"><b>What the particles do</b><canvas ref={ref} role="img" aria-label={`Particle picture. ${view.particles.map((p) => `${p.n} ${p.name}`).join(', ')}. ${view.note}`} /><ul className="lv-key">{view.particles.map((p) => <li key={p.name}><i style={{ background: p.colour }} aria-hidden />{rich(p.name)} ({p.n})</li>)}</ul><p>{view.note}</p><div className="mv-row"><button aria-pressed={on} onClick={() => setOn(!on)}>{on ? 'Hold still' : 'Set moving'}</button></div></div>
    <div className="lv-one"><b>How it is written</b>{view.symbols.map((q) => <p key={q} className="lv-eq">{rich(q)}</p>)}</div>
    <p className="tiny">A model: real particles are far smaller and far more numerous, and have no colour.</p></section>;
}
