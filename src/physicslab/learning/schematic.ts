// The circuit diagram of whatever is on the bench, worked out from the parts and leads alone. The supply is
// at the top; the network between its + and its − is laid out left to right by reducing series and parallel
// groups, as a textbook draws it. A loop that is not finished is drawn with a gap where it stops. Circuits
// that no series or parallel rule describes are drawn as rails joined by their components.

import { type Lead, type Part, plugged } from '../engine/circuit';

/** A component in the diagram. `flip` is true when its n socket is on the left (nearer the supply's +). */
export interface Sym { id: string; x: number; y: number; flip: boolean; vertical?: boolean }
export interface Diagram {
  w: number; h: number; syms: Sym[]; wires: [number, number][][]; dots: [number, number][];
  /** Where an unfinished loop stops. */ gap: { x: number; y: number } | null;
  /** The supply's place, on the top line, + on the left. */ supply: { x: number; y: number };
  /** Parts not in the drawn circuit, and how many of their ends are plugged in. */
  loose: { id: string; ends: number }[];
  /** Leads join the supply's own two sockets. */ short: boolean;
  /** The arrangement in words, for a screen reader: "ammeter, then R1 in parallel with voltmeter". */ words: string;
}

type Tree = { k: 'part'; id: string; flip: boolean } | { k: 'gap' } | { k: 'series' | 'parallel'; of: Tree[] };
interface Edge { a: number; b: number; t: Tree }
const GAP = '(gap)';
export const CELL_W = 74, CELL_H = 62, TOP = 58, PAD = 14;

const flip = (t: Tree): Tree => t.k === 'gap' ? t : t.k === 'part' ? { ...t, flip: !t.flip } : { k: t.k, of: t.k === 'series' ? [...t.of].reverse().map(flip) : t.of.map(flip) };
const merge = (k: 'series' | 'parallel', a: Tree, b: Tree): Tree => ({ k, of: [...(a.k === k ? a.of : [a]), ...(b.k === k ? b.of : [b])] });
const first = (t: Tree): string => (t.k === 'part' ? t.id : t.k === 'gap' ? GAP : first(t.of[0]));

/** Joins sockets into nodes by leads only: an open or closed switch is still a component to draw. */
function nodesOf(parts: Part[], leads: Lead[]) {
  const id: Record<string, number> = {}; let n = 0; for (const p of parts) { id[p.p] = n++; id[p.n] = n++; }
  for (const l of leads) { const a = id[l.a], b = id[l.b]; if (a === undefined || b === undefined || a === b) continue; for (const k of Object.keys(id)) if (id[k] === b) id[k] = a; } return id;
}
/** Removes edges that hang off the rest: they are in no loop between P and M. */
function prune(edges: Edge[], P: number, M: number): Edge[] {
  let e = edges; for (;;) { const deg = new Map<number, number>(); for (const q of e) { deg.set(q.a, (deg.get(q.a) ?? 0) + 1); deg.set(q.b, (deg.get(q.b) ?? 0) + 1); } const keep = e.filter((q) => ![q.a, q.b].some((n) => n !== P && n !== M && deg.get(n) === 1)); if (keep.length === e.length) return e; e = keep; }
}
function reach(edges: Edge[], from: number): Map<number, number> { const d = new Map([[from, 0]]); for (let grew = true; grew;) { grew = false; for (const e of edges) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) if (d.has(a) && !d.has(b)) { d.set(b, d.get(a)! + 1); grew = true; } } return d; }
const far = (d: Map<number, number>) => [...d.entries()].reduce((m, q) => (q[1] > m[1] ? q : m))[0];

function reduce(edges: Edge[], P: number, M: number): Edge[] {
  let e = [...edges];
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < e.length && !again; i++) for (let j = i + 1; j < e.length && !again; j++) {
      const p = e[i], q = e[j]; if (!((p.a === q.a && p.b === q.b) || (p.a === q.b && p.b === q.a))) continue;
      e = [...e.filter((x) => x !== p && x !== q), { a: p.a, b: p.b, t: merge('parallel', p.t, p.a === q.a ? q.t : flip(q.t)) }]; again = true;
    }
    if (again) continue;
    for (const n of new Set(e.flatMap((q) => [q.a, q.b]))) {
      if (n === P || n === M) continue; const at = e.filter((q) => q.a === n || q.b === n); if (at.length !== 2) continue; const [p, q] = at;
      const l = p.b === n ? p : { a: p.b, b: p.a, t: flip(p.t) }, r = q.a === n ? q : { a: q.b, b: q.a, t: flip(q.t) };
      e = [...e.filter((x) => x !== p && x !== q), { a: l.a, b: r.b, t: merge('series', l.t, r.t) }]; again = true; break;
    }
  }
  return e;
}

const size = (t: Tree): { w: number; h: number } => {
  if (t.k === 'part' || t.k === 'gap') return { w: CELL_W, h: CELL_H }; const s = t.of.map(size);
  return t.k === 'series' ? { w: s.reduce((a, q) => a + q.w, 0), h: Math.max(...s.map((q) => q.h)) } : { w: Math.max(...s.map((q) => q.w)) + PAD * 2, h: s.reduce((a, q) => a + q.h, 0) };
};
export const partName = (id: string) => (id === 'R' ? 'resistor' : id);
const say = (t: Tree): string => t.k === 'gap' ? 'a gap' : t.k === 'part' ? partName(t.id) : t.k === 'series' ? t.of.map((q) => (q.k === 'parallel' ? `(${say(q)})` : say(q))).join(', then ') : t.of.map((q) => (q.k === 'series' ? `(${say(q)})` : say(q))).join(' in parallel with ');

/** Meters across something are drawn beneath it, as in a textbook. */
const tidy = (t: Tree): Tree => t.k === 'series' ? { k: 'series', of: t.of.map(tidy) } : t.k === 'parallel' ? { k: 'parallel', of: t.of.map(tidy).sort((a, b) => Number(first(a) === 'voltmeter' && a.k === 'part') - Number(first(b) === 'voltmeter' && b.k === 'part') || first(a).localeCompare(first(b))) } : t;

export function drawCircuit(parts: Part[], leads: Lead[]): Diagram {
  const node = nodesOf(parts, leads), P = node['supply.+'], M = node['supply.-'], rest = parts.filter((p) => p.id !== 'supply'), short = P === M;
  const all: Edge[] = rest.filter((p) => node[p.p] !== node[p.n]).map((p) => ({ a: node[p.p], b: node[p.n], t: { k: 'part', id: p.id, flip: false } }));
  const out: Diagram = { w: 0, h: 0, syms: [], wires: [], dots: [], gap: null, supply: { x: 0, y: TOP / 2 + 6 }, loose: [], short, words: '' };
  let edges = all, open = false;
  if (short) edges = [];
  else if (!reach(all, P).has(M)) { open = true; const fromP = reach(all, P), fromM = reach(all, M); edges = fromP.size + fromM.size === 2 ? [] : [...all.filter((e) => fromP.has(e.a) || fromM.has(e.a)), { a: far(fromP), b: far(fromM), t: { k: 'gap' } }]; }
  // A side loop that touches the circuit at one point carries nothing: it folds up into a dead end, and goes.
  let one = prune(edges, P, M); for (let n = -1; n !== one.length;) { n = one.length; one = prune(reduce(one, P, M).filter((q) => q.a !== q.b), P, M); }
  const inIt = new Set<string>(), note = (t: Tree) => { if (t.k === 'part') inIt.add(t.id); else if (t.k !== 'gap') t.of.forEach(note); };
  const lineY = TOP / 2 + 6, x0 = 12;
  if (one.length === 1 && [one[0].a, one[0].b].includes(P) && [one[0].a, one[0].b].includes(M)) {
    const t = tidy(one[0].a === P ? one[0].t : flip(one[0].t)); note(t); const s = size(t), w = Math.max(s.w, 230), left = x0 + (w - s.w) / 2, y = TOP + CELL_H / 2 + 6;
    const put = (q: Tree, x: number, cy: number) => { // cy: the line its first row sits on
      const z = size(q);
      if (q.k === 'gap') { out.gap = { x: x + z.w / 2, y: cy }; out.wires.push([[x, cy], [x + z.w / 2 - 13, cy]], [[x + z.w / 2 + 13, cy], [x + z.w, cy]]); return; }
      if (q.k === 'part') { out.syms.push({ id: q.id, x: x + z.w / 2, y: cy, flip: q.flip }); return; }
      if (q.k === 'series') { let at = x; for (const c of q.of) { put(c, at, cy); at += size(c).w; } return; }
      let at = cy; const l = x + PAD, r = x + z.w - PAD; let last = cy;
      q.of.forEach((c, i) => { const cw = size(c), cx = l + (r - l - cw.w) / 2; put(c, cx, at); if (cx > l) out.wires.push([[l, at], [cx, at]], [[cx + cw.w, at], [r, at]]); if (i) last = at; at += cw.h; });
      out.wires.push([[x, cy], [l, cy]], [[r, cy], [x + z.w, cy]], [[l, cy], [l, last]], [[r, cy], [r, last]]); out.dots.push([l, cy], [r, cy]);
    };
    put(t, left, y); out.supply = { x: x0 + w / 2, y: lineY }; out.w = w + x0 * 2; out.h = y + s.h - CELL_H / 2 + 6;
    out.wires.push([[out.supply.x - 14, lineY], [x0, lineY], [x0, y], [left, y]], [[out.supply.x + 14, lineY], [x0 + w, lineY], [x0 + w, y], [left + s.w, y]]);
    out.words = open ? `Not a complete loop. From supply +: ${say(t)}, then supply −.` : `From supply +: ${say(t)}, then supply −.`;
  } else if (short || !edges.length) {
    const w = 230, y = TOP + 30; out.supply = { x: x0 + w / 2, y: lineY }; out.w = w + x0 * 2; out.h = y + 14; const m = out.supply.x;
    out.wires.push([[m - 14, lineY], [x0, lineY], [x0, y], ...(short ? [[x0 + w, y], [x0 + w, lineY]] as [number, number][] : [[m - 13, y]] as [number, number][]), ...(short ? [[m + 14, lineY]] as [number, number][] : [])]);
    if (!short) { out.wires.push([[m + 14, lineY], [x0 + w, lineY], [x0 + w, y], [m + 13, y]]); out.gap = { x: m, y }; }
    out.words = short ? 'Short circuit: a lead path joins supply + straight to supply −.' : 'Nothing joins supply + to supply − yet.';
  } else {
    // Rails: one line per node, components hanging between two of them.
    const raw = prune(edges, P, M).filter((e) => e.t.k === 'part' || e.t.k === 'gap'), order = [P, ...[...new Set(raw.flatMap((e) => [e.a, e.b]))].filter((n) => n !== P && n !== M).sort((a, b) => reach(raw, P).get(a)! - reach(raw, P).get(b)!), M], gapY = 74, y = (n: number) => TOP + 18 + order.indexOf(n) * gapY;
    const w = Math.max(230, raw.length * 56 + 40), X = (i: number) => x0 + 34 + i * ((w - 60) / Math.max(1, raw.length - 1)); out.supply = { x: x0 + w / 2, y: lineY }; out.w = w + x0 * 2; out.h = y(M) + 16; out.supply.x = x0 + w / 2;
    raw.forEach((e, i) => { const down = order.indexOf(e.a) < order.indexOf(e.b), a = y(down ? e.a : e.b), b = y(down ? e.b : e.a), x = X(i), c = a + gapY / 2; note(e.t); if (e.t.k === 'part') out.syms.push({ id: e.t.id, x, y: c, flip: !down, vertical: true }); else out.gap = { x, y: c }; const half = e.t.k === 'part' ? CELL_W / 2 : 12; out.wires.push([[x, a], [x, c - half]], [[x, c + half], [x, b]]); out.dots.push([x, a], [x, b]); });
    for (const n of order) { const xs = raw.map((e, i) => (e.a === n || e.b === n ? X(i) : null)).filter((q): q is number => q !== null); out.wires.push([[n === P ? x0 : Math.min(...xs), y(n)], [n === M ? x0 + w : Math.max(...xs), y(n)]]); }
    out.wires.push([[out.supply.x - 14, lineY], [x0, lineY], [x0, y(P)]], [[out.supply.x + 14, lineY], [x0 + w, lineY], [x0 + w, y(M)]]);
    out.words = `A network that is neither series nor parallel, made of ${raw.flatMap((e) => (e.t.k === 'part' ? [partName(e.t.id)] : [])).join(', ')}.`;
  }
  out.loose = rest.filter((p) => !inIt.has(p.id)).map((p) => ({ id: p.id, ends: Number(plugged(leads, p.p)) + Number(plugged(leads, p.n)) }));
  if (out.loose.length) out.words += ` Not in the circuit: ${out.loose.map((l) => partName(l.id)).join(', ')}.`;
  return out;
}
