// Small parts shared by the apparatus of every lab: moulded plastics and metals, a liquid-crystal display,
// printed labels that are wrapped round the glass they are stuck to, and test leads with plugs.

import * as THREE from 'three';
import { canvasTexture, mesh } from '../geometry';
import { dress, type Look } from '../look';

const MOULDED: Look = { grain: { size: 0.0011, bump: 0.00003, rough: 0.1, tone: 0.012 } };
const SOFT: Look = { grain: { size: 0.0008, bump: 0.00005, rough: 0.08, tone: 0.03 }, scatter: { colour: 0xffb84a, strength: 0.15 } };
const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const plastic = (c: number, rough = 0.5) => dress(std(c, rough), MOULDED);
/** Rubber over-moulding, as on a meter's bumper. */
export const softTouch = (c: number) => dress(std(c, 0.72), SOFT);
export const metal = (c = 0xbfc3c7, rough = 0.28) => std(c, rough, 1);
const paint = (text: THREE.Texture, rough = 0.6) => new THREE.MeshStandardMaterial({ map: text, roughness: rough });

/** Flat printed panel, drawn once. */
export function printed(w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, rough = 0.6) {
  const H = Math.round((px * h) / w), t = canvasTexture(px, H, (g) => draw(g, px, H));
  return mesh(new THREE.PlaneGeometry(w, h), paint(t.tex, rough), undefined, { cast: false });
}

// ---------------------------------------------------------------- liquid-crystal display
const SEG: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g' };
/** Seven-segment digits, right-aligned at x; returns the width used. Colons and points take little room. */
export function segments(g: CanvasRenderingContext2D, text: string, x: number, y: number, h: number) {
  const w = h * 0.52, t = h * 0.11, gap = h * 0.17, s = t * 0.18; let at = x;
  const bar = (px: number, py: number, L: number, vert: boolean) => {
    g.beginPath(); const p = (a: number, b: number) => (vert ? g.lineTo(px + b, py + a) : g.lineTo(px + a, py + b));
    p(s, 0); p(s + t / 2, -t / 2); p(L - s - t / 2, -t / 2); p(L - s, 0); p(L - s - t / 2, t / 2); p(s + t / 2, t / 2); g.closePath(); g.fill();
  };
  for (const c of [...text].reverse()) {
    if (c === '.' || c === ',') { at -= t * 0.55; g.fillRect(at - t * 0.6, y + h - t * 0.9, t * 1.1, t * 1.1); at -= t * 0.9; continue; }
    if (c === ':') { at -= t * 1.1; g.fillRect(at - t * 0.4, y + h * 0.28, t, t); g.fillRect(at - t * 0.4, y + h * 0.66, t, t); at -= t * 1.6; continue; }
    if (c === ' ') { at -= w * 0.6; continue; }
    const on = SEG[c] ?? '', x0 = at - w, m = y + h / 2, a = y + t / 2, b = y + h - t / 2, l = x0 + t / 2, r = at - t / 2, half = (h - t) / 2;
    if (on.includes('a')) bar(l, a, w - t, false); if (on.includes('g')) bar(l, m, w - t, false); if (on.includes('d')) bar(l, b, w - t, false);
    if (on.includes('f')) bar(l, a, half, true); if (on.includes('b')) bar(r, a, half, true); if (on.includes('e')) bar(l, m, half, true); if (on.includes('c')) bar(r, m, half, true);
    at -= w + gap;
  }
  return x - at;
}
export interface Lcd { mesh: THREE.Mesh; tex: THREE.CanvasTexture; show(text: string, sub?: string): void }
/** Draws a reading on a grey-green liquid-crystal panel: the number in seven segments, its unit beside it.
 *  The text is shown exactly as given. */
export function drawLcd(g: CanvasRenderingContext2D, W: number, H: number, text: string, sub = '', title = '') {
  const back = g.createLinearGradient(0, 0, 0, H); back.addColorStop(0, '#aebba3'); back.addColorStop(1, '#c0ccb4'); g.fillStyle = back; g.fillRect(0, 0, W, H);
  g.fillStyle = '#151a14'; const small = Math.min(H * 0.17, W * 0.085), band = (title ? small * 1.3 : 0), foot = sub ? small * 1.35 : 0;
  g.font = `bold ${small}px Arial`; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  if (title) g.fillText(title, W * 0.035, small * 1.15); if (sub) g.fillText(sub, W * 0.035, H - small * 0.45);
  const m = /^([-\d.,: ]+?)\s*([^-\d\s.,:].*)?$/.exec(text), num = m?.[1]?.trim() ?? '', unit = m ? m[2] ?? '' : '', top = H * 0.1 + band, room = H * 0.86 - band - foot;
  if (!num) { g.font = `bold ${Math.min(room * 0.6, (W * 1.5) / Math.max(4, text.length))}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, top + room / 2); return; }
  let h = room; g.font = `bold ${h * 0.42}px Arial`; const wide = g.measureText(unit).width + (unit ? h * 0.16 : 0) + num.replace(/[.,:]/g, '').length * h * 0.69 + h * 0.2;
  if (wide > W * 0.94) h *= (W * 0.94) / wide;
  g.font = `bold ${h * 0.42}px Arial`; const uw = unit ? g.measureText(unit).width + h * 0.14 : 0, y = top + (room - h) / 2;
  if (unit) { g.textAlign = 'right'; g.fillText(unit, W * 0.97, y + h); }
  segments(g, num, W * 0.97 - uw, y, h);
}
/** A liquid-crystal panel w × h metres, facing +z. */
export function lcd(w: number, h: number, title = ''): Lcd {
  const W = 512, H = Math.round((W * h) / w), c = canvasTexture(W, H, () => undefined);
  const m = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color: 0x5a5a5a, map: c.tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: c.tex, emissiveIntensity: 0.6 }), undefined, { cast: false });
  let was = ''; const show = (text: string, sub = '') => { const k = text + '|' + sub; if (k === was) return; was = k; drawLcd(c.g, W, H, text, sub, title); c.tex.needsUpdate = true; };
  show('- - -'); return { mesh: m, tex: c.tex, show };
}

// ---------------------------------------------------------------- labels wrapped round glass
export interface LabelText { name: string; detail?: string; hazard?: string; ghs?: string[] }
/** Hazard diamonds as on a reagent label: red frame, black sign. */
function diamond(g: CanvasRenderingContext2D, code: string, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.lineJoin = 'miter'; g.fillStyle = '#fff'; g.strokeStyle = '#d0201a'; g.lineWidth = r * 0.17; g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = g.strokeStyle = '#111'; g.scale(r, r); g.lineWidth = 0.09; const poly = (p: number[]) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
  if (code === 'GHS05') { // corrosion: liquid falling from two tubes on to a hand and a surface
    poly([-0.5, -0.36, -0.12, -0.5, -0.09, -0.4, -0.47, -0.26]); poly([0.12, -0.5, 0.5, -0.36, 0.47, -0.26, 0.09, -0.4]);
    for (const [a, b] of [[-0.3, -0.12], [-0.3, 0.02], [0.3, -0.12], [0.3, 0.02]]) { g.beginPath(); g.arc(a, b, 0.045, 0, 7); g.fill(); }
    g.fillRect(-0.56, 0.18, 0.48, 0.1); g.fillRect(0.06, 0.18, 0.5, 0.1); g.fillStyle = '#fff'; g.beginPath(); g.arc(-0.3, 0.18, 0.09, 0, Math.PI); g.fill(); g.beginPath(); g.arc(0.3, 0.18, 0.09, 0, Math.PI); g.fill();
  } else if (code === 'GHS02' || code === 'GHS03') { // flame (over a circle for an oxidiser)
    const k = code === 'GHS03' ? 0.72 : 1, dy = code === 'GHS03' ? -0.16 : 0; g.beginPath(); g.moveTo(0, -0.62 * k + dy); g.bezierCurveTo(0.1, -0.3, 0.42 * k, -0.1, 0.3 * k, 0.24 * k + dy); g.bezierCurveTo(0.24 * k, 0.42 * k + dy, -0.24 * k, 0.42 * k + dy, -0.3 * k, 0.24 * k + dy); g.bezierCurveTo(-0.4 * k, 0, -0.16, -0.06, -0.16 * k, -0.28 * k + dy); g.bezierCurveTo(-0.04, -0.2, 0.02, -0.4, 0, -0.62 * k + dy); g.fill();
    if (code === 'GHS03') { g.beginPath(); g.arc(0, 0.3, 0.17, 0, 7); g.stroke(); } else g.fillRect(-0.34, 0.46, 0.68, 0.07);
  } else if (code === 'GHS06') { g.beginPath(); g.arc(0, -0.16, 0.26, 0, 7); g.fill(); g.fillRect(-0.14, 0, 0.28, 0.2); g.lineWidth = 0.1; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-0.4 * s, 0.2); g.lineTo(0.4 * s, 0.46); g.stroke(); } g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.arc(0.1 * s, -0.14, 0.07, 0, 7); g.fill(); }
  } else if (code === 'GHS09') { g.fillRect(-0.62, 0.3, 1.2, 0.05); g.lineWidth = 0.07; g.beginPath(); g.moveTo(-0.24, 0.3); g.lineTo(-0.22, -0.4); g.moveTo(-0.22, 0); g.lineTo(-0.44, -0.2); g.moveTo(-0.22, -0.12); g.lineTo(0, -0.3); g.stroke(); g.beginPath(); g.ellipse(0.22, 0.12, 0.2, 0.09, 0.2, 0, 7); g.fill(); poly([0.38, 0.14, 0.56, 0.04, 0.52, 0.28]);
  } else { poly([-0.1, -0.5, 0.1, -0.5, 0.055, 0.14, -0.055, 0.14]); g.beginPath(); g.arc(0, 0.33, 0.095, 0, 7); g.fill(); } // exclamation mark
  g.restore();
}
function lines(g: CanvasRenderingContext2D, text: string, max: number, px: number, most: number, weight = 'bold'): { px: number; out: string[] } {
  for (let s = px; ; s *= 0.92) {
    g.font = `${weight} ${s}px Arial`; const out: string[] = []; let line = '', wide = false;
    for (const w of text.split(' ')) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; if (g.measureText(line).width > max) wide = true; }
    out.push(line); if ((out.length <= most && !wide) || s < px * 0.45) return { px: s, out: out.slice(0, most) };
  }
}
/** A paper label stuck round a bottle of radius r: it follows the glass, so it never floats in front of it.
 *  What must be read is kept to the part that faces the reader. */
export function wrapLabel(t: LabelText, r: number, h: number, arc = 2.5): THREE.Mesh {
  const W = 768, H = Math.min(768, Math.round((W * h) / (r * arc))), k = H / 400, face = Math.min(0.94, 1.75 / arc) * W; // the middle ±50° reads easily
  const c = canvasTexture(W, H, (g) => {
    g.fillStyle = '#fbfaf4'; g.fillRect(0, 0, W, H); g.strokeStyle = '#20415f'; g.lineWidth = 6; g.strokeRect(9, 9, W - 18, H - 18);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#14202c'; const codes = (t.ghs ?? []).slice(0, 2), foot = t.hazard || codes.length ? H * 0.34 : H * 0.06;
    const dH = t.detail ? H * 0.17 : 0, body = H - foot - dH - H * 0.09, n = lines(g, t.name, face, Math.min(body * 0.62, 96 * Math.max(1, k * 0.8)), 3); let px = Math.min(n.px, (body / n.out.length) * 0.92); g.font = `bold ${px}px Arial`;
    let y = H * 0.07 + (body - px * 1.08 * n.out.length) / 2 + px * 0.86; for (const l of n.out) { g.fillText(l, W / 2, y); y += px * 1.08; }
    if (t.detail) { const d = lines(g, t.detail, face, dH * 0.8, 1, 'normal'); px = d.px; g.font = `${px}px Arial`; g.fillStyle = '#20415f'; g.fillText(d.out[0], W / 2, H - foot - dH * 0.22); }
    if (foot > H * 0.1) {
      const r0 = foot * 0.4, words = t.hazard ?? ''; let fs = foot * 0.36; g.font = `bold ${fs}px Arial`; const gap = r0 * 0.3, dw = codes.length * (2 * r0 + gap); let tw = g.measureText(words).width;
      if (tw + dw > face) { fs *= (face - dw) / tw; g.font = `bold ${fs}px Arial`; tw = g.measureText(words).width; }
      let x = W / 2 - (tw + dw) / 2 + r0; for (const code of codes) { diamond(g, code, x, H - foot * 0.55, r0 * 0.92); x += 2 * r0 + gap; }
      g.textAlign = 'left'; g.fillStyle = '#b3141a'; g.fillText(words, x - r0, H - foot * 0.55 + fs * 0.36);
    }
  }, 8);
  const m = mesh(new THREE.CylinderGeometry(r, r, h, 36, 1, true, -arc / 2, arc), paint(c.tex, 0.62), undefined, { cast: false }); m.renderOrder = 4; m.name = 'wrapped-label'; return m;
}

// ---------------------------------------------------------------- test leads
/** A flexible lead between two points, hanging under its own weight, with a plug or clip at each end. */
export function lead(a: THREE.Vector3, b: THREE.Vector3, colour: number, o: { sag?: number; clip?: boolean; floor?: number; out?: THREE.Vector3 } = {}): THREE.Group {
  const g = new THREE.Group(), pvc = plastic(colour, 0.42), d = a.distanceTo(b), floor = o.floor ?? -Infinity, rise = o.sag ?? 0.02 + d * 0.14;
  const up = (p: THREE.Vector3, k: number) => p.clone().add(new THREE.Vector3(0, k, 0)), out = o.out ?? new THREE.Vector3(0, 0, 0);
  const A = up(a, 0.022), B = up(b, 0.022), mid = A.clone().lerp(B, 0.5).add(out); mid.y = Math.max(floor + 0.004, Math.max(A.y, B.y) + rise);
  const curve = new THREE.CatmullRomCurve3([up(a, 0.014), A, A.clone().lerp(mid, 0.5).setY(A.y * 0.35 + mid.y * 0.65), mid, B.clone().lerp(mid, 0.5).setY(B.y * 0.35 + mid.y * 0.65), B, up(b, 0.014)], false, 'centripetal');
  g.add(mesh(new THREE.TubeGeometry(curve, 48, 0.0019, 8), pvc));
  for (const [p, clip] of [[a, false], [b, !!o.clip]] as const) {
    if (clip) { for (const s of [-1, 1]) { const j = mesh(new THREE.BoxGeometry(0.003, 0.026, 0.007), pvc, [p.x + s * 0.0032, p.y + 0.008, p.z]); j.rotation.z = -s * 0.14; g.add(j); } g.add(mesh(new THREE.BoxGeometry(0.004, 0.012, 0.005), metal(), [p.x, p.y - 0.004, p.z])); }
    else g.add(mesh(new THREE.CylinderGeometry(0.0034, 0.0046, 0.018, 14), pvc, [p.x, p.y + 0.009, p.z])); // stackable 4 mm plug
  }
  return g;
}
/** Frees what a rebuilt group owned. */
export function disposeTree(o: THREE.Object3D) { o.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const k of Array.isArray(m.material) ? m.material : [m.material]) { (k as THREE.MeshStandardMaterial).map?.dispose(); k.dispose(); } }); o.removeFromParent(); }
