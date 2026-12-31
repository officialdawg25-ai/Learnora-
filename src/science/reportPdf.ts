// Makes a PDF of a laboratory notebook on the device itself: nothing is sent anywhere. Each page is drawn, so that
// every symbol and language prints correctly, with the words behind it so that they can be searched and copied.
import type { GraphSpec } from '../chemlab/learning/graphs';
import type { NotebookDoc } from './notebookDoc';

const W = 1240, H = 1754, M = 96; interface Word { x: number; y: number; size: number; text: string }
interface Page { c: HTMLCanvasElement; g: CanvasRenderingContext2D; words: Word[] }
const plain = (t: string) => t.replace(/[−–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080)).replace(/→/g, '->').replace(/[^\x20-\x7e\xa0-\xff]/g, ' ');

function draw(doc: NotebookDoc, name: string): Page[] {
  const pages: Page[] = []; let p!: Page, y = 0;
  const page = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic'; p = { c, g, words: [] }; pages.push(p); y = M; };
  const need = (h: number) => { if (y + h > H - M - 30) page(); };
  const put = (t: string, x: number, at: number, size: number, font: string, colour = '#1b1f23') => { p.g.font = font; p.g.fillStyle = colour; p.g.fillText(t, x, at); p.words.push({ x, y: at, size, text: t }); };
  const wrap = (t: string, w: number, font: string) => { p.g.font = font; const out: string[] = []; for (const para of t.split('\n')) { let line = ''; for (let word of para.split(' ')) { while (p.g.measureText(word).width > w) { let k = word.length - 1; while (k > 1 && p.g.measureText(word.slice(0, k)).width > w) k--; if (line) { out.push(line); line = ''; } out.push(word.slice(0, k)); word = word.slice(k); } const next = line ? `${line} ${word}` : word; if (p.g.measureText(next).width > w) { out.push(line); line = word; } else line = next; } out.push(line); } return out; };
  const para = (t: string, size = 25, x = M, bold = false, colour?: string) => { const f = `${bold ? 'bold ' : ''}${size}px Arial, Helvetica, sans-serif`; for (const l of wrap(t, W - M - x, f)) { need(size * 1.45); y += size * 1.45; put(l, x, y - size * 0.35, size, f, colour); } };
  page(); put('LEARNORA SCIENCE & DISCOVERY', M, y + 10, 19, 'bold 19px Arial', '#2f5d8a'); y += 34; const tf = 'bold 46px Georgia, serif'; for (const l of wrap(doc.title, W - 2 * M, tf)) { y += 56; put(l, M, y - 8, 46, tf); } y += 8; para(doc.meta.join('   ·   '), 21, M, false, '#565b61'); para(`Name: ${name.trim() || '______________________________'}        Class: ______________        Date: ______________`, 23); y += 10;
  for (const s of doc.sections) {
    need(130); y += 44; put(s.h, M, y, 30, 'bold 30px Georgia, serif', '#22354a'); p.g.fillStyle = '#c9d2dc'; p.g.fillRect(M, y + 10, W - 2 * M, 2); y += 18;
    s.text?.forEach((t) => para(t)); s.list?.forEach((t) => { need(36); put('•', M + 6, y + 27, 25, '25px Arial'); para(t, 25, M + 32); });
    if (s.table && s.table.rows.length) { const { head, rows } = s.table, n = head.length, size = n > 6 ? 19 : 22, f = `${size}px Arial, Helvetica, sans-serif`; p.g.font = f; const raw = head.map((h, i) => Math.min(520, Math.max(p.g.measureText(h).width * 1.12, ...rows.map((r) => p.g.measureText(r[i] ?? '').width)) + 26)), sum = raw.reduce((a, b) => a + b, 0), full = W - 2 * M, least = head.map((h) => Math.max(...h.split(' ').map((q) => p.g.measureText(q).width)) * 1.12 + 26), cw0 = raw.map((w, i) => (sum > full ? Math.max(least[i], (w / sum) * full) : w + (full - sum) / n)), over = cw0.reduce((a, b) => a + b, 0) / full, cw = cw0.map((w) => w / over);
      const row = (cells: string[], bold: boolean) => { const fo = (bold ? 'bold ' : '') + f, lines = cells.map((t, i) => wrap(t, cw[i] - 20, fo)), h = Math.max(...lines.map((l) => l.length)) * size * 1.35 + 14; if (y + h > H - M - 30) { page(); if (!bold) row(head, true); } if (bold) { p.g.fillStyle = '#eef2f6'; p.g.fillRect(M, y, full, h); } let x = M; lines.forEach((ls, i) => { ls.forEach((l, k) => put(l, x + 10, y + 7 + size + k * size * 1.35, size, fo)); x += cw[i]; }); p.g.strokeStyle = '#b9c1c9'; p.g.lineWidth = 1; p.g.strokeRect(M + 0.5, y + 0.5, full - 1, h); y += h; };
      y += 10; row(head, true); rows.forEach((r) => row(r, false)); }
    else if (s.table) para('Nothing recorded yet.');
    if (s.graph) { if (!s.graph.series.some((q) => q.points.length)) para('No points on the graph yet.'); else { need(560); graph(s.graph, y + 12); y += 548; } }
    if (!s.text?.length && !s.list?.length && !s.table && !s.graph) para('Nothing recorded.');
  }
  y += 30; para(doc.note, 19, M, false, '#565b61'); pages.forEach((q, i) => { p = q; put(`${doc.id}   ·   page ${i + 1} of ${pages.length}`, M, H - 52, 18, '18px Arial', '#565b61'); });
  return pages;
  function graph(spec: GraphSpec, top: number) {
    const g = p.g, L = M + 110, R = W - M - 20, T = top + 44, B = top + 440, all = spec.series.flatMap((s) => s.points), ax = (v: number[], zero: boolean) => { let lo = Math.min(...v, ...(zero ? [0] : [])), hi = Math.max(...v, ...(zero ? [0] : [])); if (hi - lo < 1e-9) { lo -= 1; hi += 1; } const raw = (hi - lo) / 5, q = 10 ** Math.floor(Math.log10(raw)), f = raw / q, st = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * q; lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st; return { lo, hi, t: Array.from({ length: Math.round((hi - lo) / st) + 1 }, (_, i) => lo + i * st) }; };
    const X = ax(all.map((q) => q.x), true), Y = ax(all.map((q) => q.y), !!spec.fit), sx = (v: number) => L + ((v - X.lo) / (X.hi - X.lo)) * (R - L), sy = (v: number) => B - ((v - Y.lo) / (Y.hi - Y.lo)) * (B - T), lab = (v: number) => String(Number(v.toFixed(6)));
    put(spec.title, M, top + 24, 23, 'bold 23px Arial'); g.lineWidth = 1; g.strokeStyle = '#dde2e7'; for (const v of X.t) { g.beginPath(); g.moveTo(sx(v), T); g.lineTo(sx(v), B); g.stroke(); } for (const v of Y.t) { g.beginPath(); g.moveTo(L, sy(v)); g.lineTo(R, sy(v)); g.stroke(); }
    g.strokeStyle = '#1b1f23'; g.lineWidth = 2; g.beginPath(); g.moveTo(L, T); g.lineTo(L, B); g.lineTo(R, B); g.stroke(); g.font = '19px Arial'; g.fillStyle = '#1b1f23'; g.textAlign = 'center'; for (const v of X.t) g.fillText(lab(v), sx(v), B + 26); g.textAlign = 'right'; for (const v of Y.t) g.fillText(lab(v), L - 10, sy(v) + 7); g.textAlign = 'center'; g.font = '21px Arial'; const unit = (a: { label: string; unit: string }) => (a.unit ? `${a.label} (${a.unit})` : a.label); g.fillText(unit(spec.x), (L + R) / 2, B + 58); g.save(); g.translate(M + 14, (T + B) / 2); g.rotate(-Math.PI / 2); g.fillText(unit(spec.y), 0, 0); g.restore(); g.textAlign = 'left';
    const colour = ['#1f5f8b', '#b5532b', '#3a6b1f', '#6a3d8f']; g.save(); g.beginPath(); g.rect(L, T, R - L, B - T); g.clip(); if (spec.fit) { g.setLineDash([12, 8]); g.strokeStyle = '#444'; g.beginPath(); g.moveTo(sx(X.lo), sy(spec.fit.slope * X.lo + spec.fit.intercept)); g.lineTo(sx(X.hi), sy(spec.fit.slope * X.hi + spec.fit.intercept)); g.stroke(); g.setLineDash([]); } spec.series.forEach((s, i) => { g.strokeStyle = colour[i % 4]; if (!spec.scatter && s.points.length > 1) { g.beginPath(); s.points.forEach((q, k) => (k ? g.lineTo(sx(q.x), sy(q.y)) : g.moveTo(sx(q.x), sy(q.y)))); g.stroke(); } }); g.restore();
    spec.series.forEach((s, i) => { g.fillStyle = colour[i % 4]; for (const q of s.points) { g.beginPath(); if (i % 2) g.rect(sx(q.x) - 6, sy(q.y) - 6, 12, 12); else g.arc(sx(q.x), sy(q.y), 7, 0, 7); g.fill(); } });
    const key = [...(spec.series.length > 1 ? spec.series.map((s, i) => `${i % 2 ? '■' : '●'} ${s.name}`) : []), ...(spec.fit ? [`- - ${spec.fit.label}`] : [])].join('     '); if (key) put(wrap(key, W - 2 * M, '19px Arial')[0], M, B + 92, 19, '19px Arial', '#444');
  }
}
/** Puts drawn pages into a PDF file. */
export function pdfOf(pages: { jpeg: Uint8Array; w: number; h: number; words: Word[] }[], title: string): Uint8Array {
  const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255), out: Uint8Array[] = [], at: number[] = []; let len = 0; const add = (b: Uint8Array) => { out.push(b); len += b.length; }, esc = (s: string) => plain(s).replace(/[\\()]/g, '\\$&'), obj = (n: number, dict: string, stream?: Uint8Array) => { at[n] = len; add(enc(`${n} 0 obj\n${stream ? dict.replace(/>>$/, `/Length ${stream.length}>>`) : dict}\n`)); if (stream) { add(enc('stream\n')); add(stream); add(enc('\nendstream\n')); } add(enc('endobj\n')); };
  add(enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')); obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${5 + i * 3} 0 R`).join(' ')}]>>`); obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); obj(4, `<</Title(${esc(title)})/Producer(Learnora)>>`);
  pages.forEach((p, i) => { const n = 5 + i * 3, k = 595.28 / p.w, h = p.h * k; obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 ${h.toFixed(2)}]/Resources<</XObject<</I ${n + 1} 0 R>>/Font<</F 3 0 R>>>>/Contents ${n + 2} 0 R>>`); obj(n + 1, `<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode>>`, p.jpeg);
    obj(n + 2, '<<>>', enc(`BT 3 Tr\n${p.words.map((w) => `/F ${(w.size * k).toFixed(2)} Tf 1 0 0 1 ${(w.x * k).toFixed(2)} ${(h - w.y * k).toFixed(2)} Tm (${esc(w.text)}) Tj`).join('\n')}\nET\nq 595.28 0 0 ${h.toFixed(2)} 0 0 cm /I Do Q`)); });
  const total = 4 + pages.length * 3, start = len; add(enc(`xref\n0 ${total + 1}\n0000000000 65535 f \n${Array.from({ length: total }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${total + 1}/Root 1 0 R/Info 4 0 R>>\nstartxref\n${start}\n%%EOF`));
  const all = new Uint8Array(len); let o = 0; for (const b of out) { all.set(b, o); o += b.length; } return all;
}
export async function reportPdf(doc: NotebookDoc, name = ''): Promise<Blob> {
  const pages = draw(doc, name), ready: { jpeg: Uint8Array; w: number; h: number; words: Word[] }[] = [];
  for (const p of pages) { const b = await new Promise<Blob>((ok, no) => p.c.toBlob((q) => (q ? ok(q) : no(new Error('The page could not be drawn.'))), 'image/jpeg', 0.86)); ready.push({ jpeg: new Uint8Array(await b.arrayBuffer()), w: W, h: H, words: p.words }); p.c.width = 0; }
  return new Blob([pdfOf(ready, doc.title) as unknown as BlobPart], { type: 'application/pdf' });
}
/** Saves the file the way this device can: the Android app's own saver, or a normal download. */
export async function saveFile(blob: Blob, name: string): Promise<'app' | 'download'> {
  const bridge = (window as unknown as { LearnoraFiles?: { savePdf(base64: string, name: string): boolean } }).LearnoraFiles;
  if (bridge) { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); if (!bridge.savePdf(btoa(s), name)) throw new Error('The phone could not save the file.'); return 'app'; }
  if (/; wv\)/.test(navigator.userAgent)) throw new Error('This version of the app cannot save files. Update the Learnora app, or open Learnora in your browser and save it there.');
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000); return 'download';
}
