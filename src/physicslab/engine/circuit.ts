// A d.c. circuit made of parts and the leads a learner has plugged in between their sockets. Leads and a
// closed switch join sockets into one node; every other part has a resistance. The node voltages are then
// solved exactly (nodal analysis), whatever the arrangement: open loops, short circuits, meters in the
// wrong place or the wrong way round. Nothing here knows which circuit is "right".

/** A socket, written `part.name`: `supply.+`, `ammeter.-`, `R1.a`. */
import type { LEvent } from './common';

export type Socket = string;
export interface Lead { id: number; a: Socket; b: Socket }
/** A two-ended part from socket p to socket n. `ohms` 0 joins its ends; Infinity leaves them apart. A source
 *  drives current out of p through its internal resistance. */
export interface Part { id: string; p: Socket; n: Socket; ohms: number; emf?: number }
export interface Solved {
  /** Current through each part from p to n (A); for a source, the current it delivers out of p. */
  I: Record<string, number>;
  /** Voltage of p above n for each part; 0 when nothing links the two ends. */
  V: Record<string, number>;
  /** Which node each socket belongs to: equal numbers are joined by leads. */
  node: Record<Socket, number>;
}
export const MAX_PLUGS = 4;

export function solveCircuit(parts: Part[], leads: Lead[]): Solved {
  const up = new Map<Socket, Socket>(); const top = (s: Socket): Socket => { let r = s; while (up.get(r) !== r) r = up.get(r)!; return r; };
  for (const p of parts) for (const s of [p.p, p.n]) if (!up.has(s)) up.set(s, s);
  const join = (a: Socket, b: Socket) => { if (up.has(a) && up.has(b)) up.set(top(a), top(b)); };
  for (const l of leads) join(l.a, l.b);
  for (const p of parts) if (p.ohms === 0) join(p.p, p.n);
  const names = [...new Set([...up.keys()].map(top))], idx = new Map(names.map((n, i) => [n, i])), node: Record<Socket, number> = {}; for (const s of up.keys()) node[s] = idx.get(top(s))!;
  const N = names.length, live = parts.filter((p) => p.ohms > 0 && Number.isFinite(p.ohms) && node[p.p] !== node[p.n]);
  // A part at a dead end is in no loop, so it carries exactly nothing: set those aside before any arithmetic.
  let loop = live; const dead: { p: Part; end: number }[] = [];
  for (;;) { const deg = new Array<number>(N).fill(0); for (const p of loop) { deg[node[p.p]]++; deg[node[p.n]]++; } const p = loop.find((q) => deg[node[q.p]] === 1 || deg[node[q.n]] === 1); if (!p) break; dead.push({ p, end: deg[node[p.p]] === 1 ? node[p.p] : node[p.n] }); loop = loop.filter((q) => q !== p); }
  // Each separate island of the circuit has its own zero of voltage.
  const isle = names.map((_, i) => i); for (let moved = true; moved;) { moved = false; for (const p of loop) { const a = isle[node[p.p]], b = isle[node[p.n]]; if (a !== b) { const m = Math.min(a, b); isle[node[p.p]] = isle[node[p.n]] = m; moved = true; } } }
  const G = Array.from({ length: N }, () => new Array<number>(N + 1).fill(0));
  for (const p of loop) { const a = node[p.p], b = node[p.n], g = 1 / p.ohms; G[a][a] += g; G[b][b] += g; G[a][b] -= g; G[b][a] -= g; if (p.emf) { G[a][N] += p.emf * g; G[b][N] -= p.emf * g; } }
  for (let i = 0; i < N; i++) if (isle[i] === i) { G[i].fill(0); G[i][i] = 1; }
  for (let c = 0; c < N; c++) {
    let q = c; for (let r = c + 1; r < N; r++) if (Math.abs(G[r][c]) > Math.abs(G[q][c])) q = r; [G[c], G[q]] = [G[q], G[c]];
    for (let r = 0; r < N; r++) { if (r === c || G[r][c] === 0) continue; const k = G[r][c] / G[c][c]; for (let j = c; j <= N; j++) G[r][j] -= k * G[c][j]; }
  }
  const v = G.map((row, i) => row[N] / row[i]), idle = new Set(dead.map((d) => d.p));
  // Walk back out along the dead ends: no current, so no drop, only a source's own voltage.
  for (const { p, end } of dead.reverse()) { const from = end === node[p.p] ? node[p.n] : node[p.p]; v[end] = v[from] + (end === node[p.p] ? 1 : -1) * (p.emf ?? 0); isle[end] = isle[from]; }
  const I: Record<string, number> = {}, V: Record<string, number> = {};
  for (const p of parts) {
    const a = node[p.p], b = node[p.n], same = isle[a] === isle[b], d = same ? v[a] - v[b] : 0; V[p.id] = d;
    // A source whose two sockets are joined drives its full short-circuit current through the lead.
    I[p.id] = idle.has(p) || p.ohms === 0 || !Number.isFinite(p.ohms) || !same && a !== b ? 0 : p.emf !== undefined ? (p.emf - d) / p.ohms : d / p.ohms;
  }
  return { I, V, node };
}

/** Why a lead cannot go between two sockets, or null if it can. */
export function plugProblem(leads: Lead[], known: readonly Socket[], a: Socket, b: Socket): string | null {
  if (!known.includes(a) || !known.includes(b)) return 'There is no such socket on this bench.';
  if (a === b) return 'A lead needs two different sockets.';
  if (leads.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return 'There is already a lead between those two sockets.';
  if ([a, b].some((s) => leads.filter((l) => l.a === s || l.b === s).length >= MAX_PLUGS)) return `A socket takes at most ${MAX_PLUGS} plugs.`;
  return null;
}
/** Conventional colour: red on the positive side, black on the negative side, blue for a link in between. */
export type LeadColour = 'red' | 'black' | 'blue';
export function leadColour(l: Pick<Lead, 'a' | 'b'>): LeadColour {
  const ends = [l.a, l.b]; if (ends.includes('supply.+')) return 'red'; if (ends.includes('supply.-')) return 'black';
  const plus = ends.some((s) => s === 'voltmeter.+'), minus = ends.some((s) => s === 'voltmeter.-'); return plus && !minus ? 'red' : minus && !plus ? 'black' : 'blue';
}
export type WireAction = { type: 'plug'; a: Socket; b: Socket } | { type: 'unplug'; id: number } | { type: 'clear-leads' } | { type: 'reset-supply' };
/** What a bench with learner-placed leads keeps in its state. */
export interface Wired { leads: Lead[]; leadNo: number; /** The supply's overload cut-out has opened. */ tripped: boolean; fuseOk: boolean }
/** The supply switches itself off above this current. */
export const CUTOUT_A = 2;

/** Leads as a list of joined pairs (used for the ready-made circuits older attempts were saved with). */
export const leadsOf = (pairs: [Socket, Socket][]): Lead[] => pairs.map(([a, b], i) => ({ id: i + 1, a, b }));
export const plugged = (leads: Lead[], ...s: Socket[]) => s.every((q) => leads.some((l) => l.a === q || l.b === q));
const alike = (a: number, b: number, tol = 1e-3) => Math.abs(Math.abs(a) - Math.abs(b)) <= tol * Math.max(Math.abs(a), Math.abs(b));
/** Whether two parts lie between the same two (different) nodes. */
export function across(x: Solved, a: Part, b: Part): boolean { const [p, q, r, t] = [x.node[a.p], x.node[a.n], x.node[b.p], x.node[b.n]]; return p !== q && ((p === r && q === t) || (p === t && q === r)); }

/** Plugs a lead in, pulls one out or clears the bench. Returns true if the leads changed. */
export function rewire(s: Wired, a: WireAction, known: readonly Socket[], on: boolean, events: LEvent[]): boolean {
  const refuse = (reason: string) => { events.push({ kind: 'refused', reason }); return false; }, say = (text: string) => { events.push({ kind: 'observation', text }); return true; };
  if (a.type === 'reset-supply') { if (!s.tripped) return refuse('The supply’s cut-out has not opened.'); s.tripped = false; return say('You press the supply’s cut-out back in.'); }
  if (on) return refuse('Switch off before you change the wiring.');
  if (a.type === 'clear-leads') { s.leads = []; return say('You take all the leads off the bench.'); }
  if (a.type === 'unplug') { const l = s.leads.find((q) => q.id === a.id); if (!l) return refuse('That lead is not on the bench.'); s.leads = s.leads.filter((q) => q !== l); return say(`You take out the lead between ${socketName(l.a)} and ${socketName(l.b)}.`); }
  const no = plugProblem(s.leads, known, a.a, a.b); if (no) return refuse(no);
  s.leadNo = Math.max(s.leadNo, ...s.leads.map((l) => l.id)) + 1; s.leads.push({ id: s.leadNo, a: a.a, b: a.b }); return say(`Lead plugged in: ${socketName(a.a)} to ${socketName(a.b)}.`);
}

export interface Fault { id: string; /** What is wrong and why it matters, in one or two sentences. */ text: string; danger?: boolean }
/**
 * What is wrong with the wiring, found from the circuit itself. `parts` is the bench as it would be with the
 * switch closed, the fuse whole and the supply at 1 V, so a fault is known before anything is switched on.
 * `open` is the same bench with its switch open, where it has one.
 */
export function findFaults(parts: Part[], leads: Lead[], s: Pick<Wired, 'fuseOk' | 'tripped'>, open?: Part[]): Fault[] {
  const out: Fault[] = [], x = solveCircuit(parts, leads), of = (id: string) => parts.find((p) => p.id === id)!, src = of('supply'), A = of('ammeter'), V = of('voltmeter'), Rs = parts.filter((p) => /^R\d?$/.test(p.id));
  const name = (p: Part) => (p.id === 'R' ? 'the resistor' : p.id), used = (p: Part) => plugged(leads, p.p, p.n), Is = Math.abs(x.I.supply), short = x.node[src.p] === x.node[src.n], rAcross = Rs.find((r) => across(x, A, r));
  if (s.tripped) out.push({ id: 'tripped', danger: true, text: `The supply’s cut-out has opened because more than ${CUTOUT_A} A was drawn. Switch off, find the short circuit, then press the cut-out back in.` });
  if (!s.fuseOk) out.push({ id: 'fuse', text: 'The ammeter’s fuse has blown, so no current can pass through it. Switch off, put the wiring right, then fit a new fuse.' });
  if (short) out.push({ id: 'short', danger: true, text: 'Short circuit: the leads join the supply’s + straight to its −, with no component in between. A very large current would flow.' });
  else if (used(A) && across(x, A, src)) out.push({ id: 'ammeter-supply', danger: true, text: 'The ammeter is straight across the supply. It has almost no resistance, so this is a short circuit through the meter. Put it in the loop, in series.' });
  else if (used(A) && rAcross) out.push({ id: 'ammeter-parallel', danger: true, text: `The ammeter is in parallel with ${name(rAcross)}. It has almost no resistance, so nearly all the current takes that path. An ammeter goes in series.` });
  for (const r of Rs) if (used(r) && x.node[r.p] === x.node[r.n] && !short) out.push({ id: `bypassed-${r.id}`, text: `${name(r)[0].toUpperCase()}${name(r).slice(1)} is bypassed: leads join its two ends, so no current passes through it.` });
  const inLoop = used(V) && Is > 0 && Is < 1e-5 && [...Rs, A].some((p) => Math.abs(x.I[p.id]) > 0 && alike(x.I[p.id], x.I.voltmeter));
  if (inLoop) out.push({ id: 'voltmeter-series', text: 'The voltmeter is in the loop, in series. Its resistance is so high that almost no current can flow. A voltmeter goes across a component, in parallel.' });
  if (!short && Is < 1e-5 && !inLoop) out.push({ id: 'open', text: leads.length ? 'There is no complete loop yet: no path runs from the supply’s + through a component and back to its −.' : 'No leads are plugged in yet.' });
  if (!short && Is >= 1e-5) {
    if (used(A) && x.I.ammeter < -1e-3 * Is) out.push({ id: 'ammeter-reversed', text: 'The ammeter is the wrong way round, so it reads negative. Current should go in at + and come out at − (COM).' });
    if (used(A) && x.node[A.p] === x.node[A.n]) out.push({ id: 'ammeter-bypassed', text: 'The ammeter is bypassed: leads join its two sockets, so it reads zero.' });
    if (used(V) && x.V.voltmeter < -1e-6) out.push({ id: 'voltmeter-reversed', text: 'The voltmeter is the wrong way round, so it reads negative. Its + goes to the side nearer the supply’s +.' });
    if (used(V) && used(A) && Math.abs(x.I.ammeter) > 1e-3 * Is && !across(x, A, src) && !Rs.some((r) => across(x, V, r)) && across(x, V, src)) out.push({ id: 'voltmeter-wide', text: 'The voltmeter is measuring across the ammeter as well, so it reads slightly too high. Connect it to the two ends of the resistors only.' });
    if (open && Math.abs(solveCircuit(open, leads).I.supply) >= 1e-5) out.push({ id: 'switch-out', text: 'The switch does not control this circuit: current flows even when it is open. Put the switch in the loop.' });
  }
  return out;
}

/** Sockets are named for people the same way everywhere: "Ammeter +", "Resistor R1, left end". */
/** The next thing to do on the way to a known correct circuit: take out a lead that joins what must stay apart, or plug in one that is still missing. Null when it is complete. */
export function nextLead(target: [Socket, Socket][], leads: Lead[]): { do: 'plug' | 'unplug'; a: Socket; b: Socket } | null {
  const nets = (pairs: [Socket, Socket][]) => { const up = new Map<string, string>(), root = (x: string): string => { const p = up.get(x) ?? x; return p === x ? x : root(p); }; for (const [a, b] of pairs) up.set(root(a), root(b)); return root; };
  const want = nets(target), wrong = leads.find((l) => want(l.a) !== want(l.b)); if (wrong) return { do: 'unplug', a: wrong.a, b: wrong.b };
  const have = nets(leads.map((l) => [l.a, l.b])), miss = target.find(([a, b]) => have(a) !== have(b)); return miss ? { do: 'plug', a: miss[0], b: miss[1] } : null;
}
export function socketName(s: Socket): string {
  const [part, end] = s.split('.'); const who = part === 'R' ? 'Resistor' : /^R\d$/.test(part) ? `Resistor ${part}` : part === 'supply' ? 'Power supply' : part[0].toUpperCase() + part.slice(1);
  return end === '+' ? `${who} + (red)` : end === '-' ? `${who} − (black)` : `${who}, ${end === 'a' ? 'left' : 'right'} end`;
}
