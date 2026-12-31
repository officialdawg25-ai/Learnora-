// A PhysicsLab bench the learner wires: every instrument and component has real sockets, a lead goes from
// one socket to another by two taps or one drag, and lies on the bench between them. While one end is being
// plugged in, the sockets it can go to are ringed and the lead follows the pointer. The scene only asks for
// a lead ("socket:<id>") and draws the leads the engine says are there.

import * as THREE from 'three';
import { leadColour, plugProblem, socketName, type Lead, type LeadColour, type Socket } from '../engine/circuit';
import { mesh, rbox } from '../../science/stage/geometry';
import { resistor, socket } from '../../science/stage/objects/instruments';
import { disposeTree, plastic, printed } from '../../science/stage/objects/parts';
import type { StageAction } from '../../science/stage/Stage';
import { visibleBox } from '../../science/stage/walker';
import { BENCH, PhysicsRoomScene } from './room';
import { LEAD_R, Router, type P2, type Rect } from './route';

const HEX: Record<LeadColour, number> = { red: 0xc62a20, black: 0x17191b, blue: 0x2f63ad };
const UP = new THREE.Vector3(0, 1, 0), PLUG = 0.018, STACK = 0.0165;
/** A socket on the bench: its mouth, the way a plug comes out of it, and the sides its lead can leave by. */
interface Way { side: THREE.Vector3; land: P2 }
interface Mouth { id: Socket; at: THREE.Vector3; dir: THREE.Vector3; ways: Way[]; ring: THREE.Mesh }

export abstract class WiredScene extends PhysicsRoomScene {
  private mouths: Mouth[] = []; private leadsOn = new THREE.Group(); private inHand = new THREE.Group(); private router: Router | null = null;
  private leads: Lead[] = []; private drawn = ''; private from: Socket | null = null; private canMove = true; private start0: { x: number; y: number; fresh: boolean; moved: boolean } | null = null;

  /** Call once the apparatus stands in its place: `items` are what a lead must go round. */
  protected socketsAt(items: THREE.Object3D[], list: { id: Socket; on: THREE.Object3D; at: THREE.Vector3; dir: THREE.Vector3; side: THREE.Vector3 }[]) {
    this.scene.add(this.leadsOn, this.inHand); this.scene.updateMatrixWorld(true);
    const boxes = items.map((o) => { const b = visibleBox(o); return [b.min.x, b.max.x, b.min.z, b.max.z] as Rect; });
    this.router = new Router([-0.66, 0.56, -0.62, -0.02], boxes);
    for (const q of list) {
      const turn = q.on.getWorldQuaternion(new THREE.Quaternion()), at = q.on.localToWorld(q.at.clone()), dir = q.dir.clone().applyQuaternion(turn).normalize(), outer = q.side.clone().applyQuaternion(turn).setY(0).normalize();
      const way = (side: THREE.Vector3): Way => { let d = 0.02; while (d < 0.2 && boxes.some((b) => at.x + side.x * d > b[0] - 0.014 && at.x + side.x * d < b[1] + 0.014 && at.z + side.z * d > b[2] - 0.014 && at.z + side.z * d < b[3] + 0.014)) d += 0.004; return { side, land: [at.x + side.x * (d + 0.012), at.z + side.z * (d + 0.012)] }; };
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0105, 0.0016, 10, 32), new THREE.MeshBasicMaterial({ color: 0x18c29c, toneMapped: false })); ring.name = 'socket-ring'; ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir); ring.position.copy(at).addScaledVector(dir, 0.002); ring.visible = false; this.scene.add(ring);
      // A socket that faces up can be left by its own end, by the front or by the back of its board.
      this.mouths.push({ id: q.id, at, dir, ways: dir.y > 0.95 ? [outer, new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1)].map(way) : [way(outer)], ring });
    }
  }
  private mouth(id: Socket) { return this.mouths.find((m) => m.id === id)!; }

  // --- What the engine says is there ---
  protected showLeads(leads: Lead[], canMove: boolean) {
    this.canMove = canMove; this.leads = leads; const key = JSON.stringify(leads); if (key !== this.drawn) { this.drawn = key; this.lay(); } this.rings();
  }
  private lay() {
    for (const c of [...this.leadsOn.children]) disposeTree(c); this.router!.clear(); const used: Record<string, number> = {}, nth = (s: string) => (used[s] = (used[s] ?? -1) + 1);
    const end = (id: Socket, other: Socket) => { const w = this.way(id, this.mouth(other).at); return this.end(id, nth(id), w, nth(`${id}|${w}`)); };
    for (const l of this.leads) this.leadsOn.add(this.make(end(l.a, l.b), end(l.b, l.a), HEX[leadColour(l)]));
    this.dressUp(this.leadsOn);
  }
  /** The side a lead leaves by: the one nearest where it is going. */
  private way(id: Socket, to: THREE.Vector3) { const d = this.mouth(id).ways.map((w) => Math.hypot(w.land[0] - to.x, w.land[1] - to.z)); return d.indexOf(Math.min(...d)); }
  /** Where the k-th plug in a socket sits (4 mm plugs stack), and where its lead comes down to the bench. */
  private end(id: Socket, k: number, w = 0, beside = 0) { const m = this.mouth(id), { side, land } = m.ways[w], across = new THREE.Vector3(-side.z, 0, side.x), o = (beside % 2 ? 1 : -1) * Math.ceil(beside / 2) * 0.009; return { at: m.at.clone().addScaledVector(m.dir, k * STACK), dir: m.dir, side, land: [land[0] + across.x * o, land[1] + across.z * o] as P2 }; }
  private make(a: ReturnType<WiredScene['end']>, b: ReturnType<WiredScene['end']>, colour: number): THREE.Group {
    const g = new THREE.Group(), pvc = plastic(colour, 0.42), bench = this.router!.lay(a.land, b.land).map((p) => new THREE.Vector3(p.x, BENCH + p.y, p.z));
    const rise = (e: typeof a) => { const p0 = e.at.clone().addScaledVector(e.dir, PLUG - 0.002), p1 = e.at.clone().addScaledVector(e.dir, PLUG + 0.008).addScaledVector(e.side, 0.003), land = new THREE.Vector3(e.land[0], BENCH + LEAD_R, e.land[1]), p2 = p1.clone().lerp(land, 0.5).addScaledVector(e.side, 0.004); p2.y = BENCH + (p1.y - BENCH) * 0.52; return [p0, p1, p2]; };
    const mid = bench.length > 4 ? bench.filter((_, i) => i > 0 && i < bench.length - 1 && i % 2 === 0) : [], pts = [...rise(a), bench[0], ...mid, bench[bench.length - 1], ...rise(b).reverse()];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal'); g.add(mesh(new THREE.TubeGeometry(curve, Math.min(220, Math.max(48, Math.round(curve.getLength() / 0.004))), LEAD_R, this.profile.quality === 'low' ? 6 : 9), pvc)); g.add(this.plugOf(a.at, a.dir, pvc), this.plugOf(b.at, b.dir, pvc)); return g;
  }
  private plugOf(at: THREE.Vector3, dir: THREE.Vector3, m: THREE.Material) {
    const p = new THREE.Group(); p.add(mesh(new THREE.CylinderGeometry(0.0036, 0.0047, PLUG, 18), m, [0, PLUG / 2, 0])); for (const y of [0.005, 0.008, 0.011]) p.add(mesh(new THREE.TorusGeometry(0.0046 - y * 0.06, 0.0004, 6, 20), m, [0, y, 0]).rotateX(Math.PI / 2)); p.quaternion.setFromUnitVectors(UP, dir); p.position.copy(at); return p;
  }
  private dressUp(o: THREE.Object3D) { o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = !!this.profile.shadowMap; } }); }

  // --- A lead with one end plugged in ---
  hold(id: Socket | null) { this.from = id; this.loose(null); this.rings(); this.refreshSelection(); if (id) { const m = this.mouth(id); if (this.walker.near(m.at)) this.hands?.reach(m.at, 'pinch', 700); } this.wake(900); }
  /** Rings the two sockets the next lead joins (the tutor's "show me where"). */
  point(pair: [Socket, Socket] | null) { this.shown = pair; this.rings(); this.wake(900); }
  private shown: [Socket, Socket] | null = null;
  private rings() { for (const m of this.mouths) { const told = !!this.shown?.includes(m.id), ok = told || !!this.from && this.canMove && (m.id === this.from || !plugProblem(this.leads, this.mouths.map((q) => q.id), this.from, m.id)); m.ring.visible = ok; if (ok) (m.ring.material as THREE.MeshBasicMaterial).color.set(told || m.id === this.from ? 0xffb020 : 0x18c29c); } this.wake(); }
  /** The free end lies in front of the socket until the pointer takes it somewhere. */
  private loose(p: THREE.Vector3 | null) {
    for (const c of [...this.inHand.children]) disposeTree(c); if (!this.from) return; const e = this.end(this.from, this.leads.reduce((n, l) => n + Number(l.a === this.from) + Number(l.b === this.from), 0)), pvc = plastic(HEX[leadColour({ a: this.from, b: this.from })], 0.42);
    const to = p ?? new THREE.Vector3(e.land[0] + e.side.x * 0.05, BENCH + 0.006, e.land[1] + e.side.z * 0.05), p0 = e.at.clone().addScaledVector(e.dir, PLUG - 0.002), p1 = e.at.clone().addScaledVector(e.dir, PLUG + 0.01), mid = p1.clone().lerp(to, 0.55); mid.y = p ? Math.max(p1.y, to.y) + 0.004 : BENCH + LEAD_R; // carried clear of what is on the bench
    const curve = new THREE.CatmullRomCurve3([p0, p1, mid, to], false, 'centripetal'); this.inHand.add(mesh(new THREE.TubeGeometry(curve, 40, LEAD_R, 8), pvc), this.plugOf(e.at, e.dir, pvc), this.plugOf(to, to.clone().sub(mid).negate().normalize(), pvc)); this.dressUp(this.inHand); this.wake();
  }

  // --- Mouse and touch: tap a socket then another, or drag from one to the other ---
  private toScreen(m: Mouth) { const p = m.at.clone().project(this.camera), r = this.renderer.domElement.getBoundingClientRect(); return p.z > 1 ? null : { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }; }
  /** Where a socket is on the page (used by the browser tests). */
  socketPoint(id: Socket) { this.camera.updateMatrixWorld(); return this.toScreen(this.mouth(id)); }
  /** How the leads lie, for the browser tests: each one's highest point above the bench between its two sockets. */
  leadShapes() { this.scene.updateMatrixWorld(true); return this.leadsOn.children.map((g, i) => { const b = new THREE.Box3().setFromObject(g), tube = (g.children[0] as THREE.Mesh).geometry.attributes.position, l = this.leads[i], ends = [this.mouth(l.a).at, this.mouth(l.b).at]; let low = 0; for (let k = 0; k < tube.count; k++) if (tube.getY(k) - BENCH < 0.0075) low++; return { id: l.id, top: b.max.y - BENCH, bottom: b.min.y - BENCH, ends: Math.max(...ends.map((p) => p.y)) - BENCH, onBench: low / tube.count }; }); }
  protected override lead(x: number, y: number, touch: boolean): { d: number; id: Socket } | null {
    if (!this.canMove || !this.ui) return null; let best: { d: number; id: Socket } | null = null; const eye = this.camera.getWorldPosition(new THREE.Vector3());
    for (const m of this.mouths) { if (eye.clone().sub(m.at).dot(m.dir) < 0 && m.dir.y < 0.9) continue; const s = this.toScreen(m); if (!s) continue; const d = Math.hypot(x - s.x, y - s.y); if (d <= (touch ? 20 : 11) && (!best || d < best.d)) best = { d, id: m.id }; }
    return best;
  }
  protected override leadDown(id: Socket, x: number, y: number) { const m = this.mouth(id); if (!this.walker.near(m.at)) { this.ui?.say('Walk closer to plug a lead in by hand.'); return false; } this.start0 = { x, y, fresh: !this.from, moved: false }; if (!this.from) this.ui?.act(`socket:${id}`); else this.hands.reach(m.at, 'pinch', 600); return true; }
  protected override leadMove(x: number, y: number, touch: boolean) {
    if (this.start0 && Math.hypot(x - this.start0.x, y - this.start0.y) > 8) this.start0.moved = true; if (!this.from) return; const over = this.lead(x, y, touch);
    if (over && over.id !== this.from) { const m = this.mouth(over.id); this.loose(m.at.clone().addScaledVector(m.dir, 0.012)); } else { const p = this.rayAt(x, y).intersectPlane(new THREE.Plane(UP, -(BENCH + 0.045)), new THREE.Vector3()); if (p) { p.x = THREE.MathUtils.clamp(p.x, -0.8, 0.8); p.z = THREE.MathUtils.clamp(p.z, -0.7, 0); this.loose(p); } }
  }
  protected override leadUp(x: number, y: number, touch: boolean) {
    const s = this.start0; this.start0 = null; if (!s || !this.from) return; const over = this.lead(x, y, touch);
    if (over && (over.id !== this.from || (!s.fresh && !s.moved))) this.ui?.act(`socket:${over.id}`); else if (s.moved && s.fresh) this.ui?.act('drop-lead'); else this.loose(null);
  }
  protected override get leadHeld() { return this.from !== null; }

  /** What an instrument's card offers: its sockets, and taking out the leads in them. */
  protected ends(...ids: Socket[]): StageAction[] {
    if (!this.canMove) return []; const say = (s: Socket) => { const n = socketName(s); return n.includes(',') ? n.split(', ')[1] : n.slice(n.search(/[+−]/)); };
    return [...ids.map((s) => ({ id: `socket:${s}`, label: !this.from ? `Plug a lead into ${say(s)}` : this.from === s ? 'Take the lead back out' : `Plug the other end into ${say(s)}` })),
      ...(this.from ? [] : this.leads.filter((l) => ids.includes(l.a) || ids.includes(l.b)).map((l) => ({ id: `unplug:${l.id}`, label: `Take out the lead ${ids.includes(l.a) ? `from ${say(l.a)} to ${socketName(l.b)}` : `from ${say(l.b)} to ${socketName(l.a)}`}` })))];
  }

  /** A resistor on a small board with a socket at each end. */
  protected resistorBoard(ohms: number, tag: string, w = 0.19): THREE.Group {
    const b = new THREE.Group(), x1 = w / 2 - 0.03; b.add(mesh(rbox(w, 0.012, 0.07, 0.004, 3), this.lib.get('plywood'), [0, 0.006, 0])); const R = resistor(ohms, 1.5, x1 * 2); R.position.set(0, 0.025, -0.006); b.add(R);
    for (const x of [-x1, x1]) { const t = socket(0x4b545c, 0.0078); t.position.set(x, 0.012, -0.006); b.add(t); b.add(mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.008, 10), this.lib.get('brass'), [x * 0.86, 0.0215, -0.006])); }
    const p = printed(0.08, 0.0175, 512, (c, W, H) => { c.fillStyle = '#f7f5ec'; c.fillRect(0, 0, W, H); c.fillStyle = '#1b2329'; c.font = 'bold 80px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(tag, W / 2, H * 0.54); }); p.rotation.x = -Math.PI / 2; p.position.set(0, 0.0126, 0.0225); b.add(p); return b;
  }
}
