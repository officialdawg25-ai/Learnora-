// Fixed fittings of the chemistry laboratory, in the lab's own coordinates: fume cupboard, sink, waste
// container, the storage cupboard and the safety rack.
import * as THREE from 'three';
import { mesh, rbox } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import type { MaterialLibrary } from '../../science/stage/materials';
import { metal, plastic, printed } from '../../science/stage/objects/parts';
import { crate, shelfUnit, spread, type ShelfUnit } from '../../science/stage/store';
import { SHELF_NAME, type Shelf } from './stock';

export function sign(text: string, w: number, h: number, bg: string, px = 768) {
  return printed(w, h, px, (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; let s = H * 0.6; g.font = `bold ${s}px Arial`; const t = g.measureText(text).width; if (t > W * 0.92) { s *= (W * 0.92) / t; g.font = `bold ${s}px Arial`; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H * 0.54); }, 0.45);
}
/** Fume cupboard: a lined chamber behind a sliding glass sash, on a base cupboard, with its duct. */
export function fumeCupboard(lib: MaterialLibrary, x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group(), W = 0.62, H = 0.98, D = 0.44, shell = plastic(0xe9ebe8, 0.4), liner = plastic(0xcfd5d6, 0.6), alu = lib.get('aluminium');
  g.add(mesh(rbox(W, y, D, 0.006, 2), lib.get('cabinet'), [0, -y / 2, 0])); for (const s of [-1, 1]) { g.add(mesh(rbox(W / 2 - 0.02, y - 0.2, 0.018, 0.005, 2), lib.get('cabinetDoor'), [s * W / 4, -y / 2, D / 2 + 0.006])); g.add(mesh(rbox(0.014, 0.12, 0.02, 0.005, 2), lib.get('handle'), [s * 0.03, -0.2, D / 2 + 0.022])); }
  g.add(mesh(rbox(W, 0.03, D + 0.02, 0.005, 2), plastic(0x3c4347, 0.5), [0, 0.015, 0]));
  for (const s of [-1, 1]) g.add(mesh(rbox(0.05, H, D, 0.006, 2), shell, [s * (W / 2 - 0.025), H / 2, 0])); g.add(mesh(rbox(W, 0.2, D, 0.008, 2), shell, [0, H - 0.1, 0]));
  g.add(mesh(rbox(W - 0.1, H - 0.2, 0.01, 0.002, 1), liner, [0, H / 2 - 0.08, -D / 2 + 0.03])); for (const k of [0.3, 0.55]) g.add(mesh(rbox(W - 0.16, 0.012, 0.004, 0.001, 1), plastic(0x59636a), [0, k, -D / 2 + 0.037], { cast: false })); // extraction slots
  const glow = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf3f7ff, emissiveIntensity: 0.9 }); g.add(mesh(rbox(W - 0.2, 0.012, 0.05, 0.004, 1), glow, [0, H - 0.208, 0.05], { cast: false }));
  const glass = dress(new THREE.MeshPhysicalMaterial({ color: 0xe4eef2, transparent: true, opacity: 0.14, roughness: 0.04, clearcoat: 1, depthWrite: false }), { glass: { edge: 0.6 } }), sash = new THREE.Group(); sash.position.set(0, 0.24, D / 2 - 0.02); g.add(sash); // part open, as when in use
  sash.add(mesh(new THREE.PlaneGeometry(W - 0.12, 0.54), glass, [0, 0.27, 0], { cast: false })); sash.add(mesh(rbox(W - 0.1, 0.028, 0.02, 0.006, 2), alu, [0, 0, 0])); sash.add(mesh(rbox(0.2, 0.014, 0.022, 0.006, 2), alu, [0, 0.006, 0.02])); for (const s of [-1, 1]) sash.add(mesh(rbox(0.014, 0.54, 0.016, 0.004, 1), alu, [s * (W / 2 - 0.056), 0.27, 0]));
  const t = sign('FUME CUPBOARD', 0.34, 0.055, '#23466f'); t.position.set(-0.08, H - 0.1, D / 2 + 0.0015); g.add(t);
  for (const [k, c] of [[0.16, 0x2f8f5b], [0.21, 0xc62a20]] as const) { const b = mesh(new THREE.CylinderGeometry(0.013, 0.014, 0.01, 24), plastic(c, 0.4), [k, H - 0.1, D / 2 + 0.005]); b.rotation.x = Math.PI / 2; g.add(b); }
  g.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.3, 32), alu, [0, H + 0.65, -0.05])); g.add(mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.05, 32), shell, [0, H + 0.02, -0.05])); g.position.set(x, y, z); return g;
}
/** Inset steel sink with a swan-neck tap. */
export function sink(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group(), steel = metal(0xb9bec2, 0.3), W = 0.4, D = 0.34;
  for (const [w, d, a, b] of [[W, 0.024, 0, -D / 2], [W, 0.024, 0, D / 2], [0.024, D, -W / 2, 0], [0.024, D, W / 2, 0]]) g.add(mesh(rbox(w + 0.024, 0.008, d, 0.0035, 2), steel, [a, 0.004, b], { cast: false }));
  // The bowl, drawn with its own shading: darker towards the back wall and the waste.
  const bowl = printed(W, D, 512, (c, w, h) => { const q = c.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#4d555a'); q.addColorStop(0.3, '#7f888d'); q.addColorStop(1, '#a9b1b5'); c.fillStyle = q; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(40,48,52,.5)'; c.lineWidth = 9; c.strokeRect(46, 60, w - 92, h - 96); c.fillStyle = '#2a3034'; c.beginPath(); c.ellipse(w / 2, h * 0.56, 30, 24, 0, 0, 7); c.fill(); c.strokeStyle = '#d5dadd'; c.lineWidth = 7; c.stroke(); }, 0.35);
  bowl.rotation.x = -Math.PI / 2; bowl.position.y = 0.003; g.add(bowl);
  const neck = new THREE.CatmullRomCurve3([[0, 0, 0], [0, 0.2, 0], [0, 0.27, 0.02], [0, 0.295, 0.075], [0, 0.265, 0.125], [0, 0.225, 0.132]].map(([a, b, c]) => new THREE.Vector3(a, b, c)));
  const tap = new THREE.Group(); tap.position.set(0, 0, -D / 2 - 0.035); tap.add(mesh(new THREE.TubeGeometry(neck, 48, 0.009, 14), steel), mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.03, 28), steel, [0, 0.015, 0])); tap.add(mesh(rbox(0.056, 0.012, 0.014, 0.005, 2), plastic(0x2a6fd6, 0.4), [0.036, 0.07, 0])); tap.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.024, 18), steel, [0.012, 0.07, 0]).rotateZ(Math.PI / 2)); g.add(tap); g.position.set(x, y, z); return g;
}
/** Waste container: a white jerrycan with a handle and a red screw cap, its label flat on the front face. */
export function wasteCan(x: number, y: number, z: number): THREE.Group {
  const g = new THREE.Group(), pe = dress(new THREE.MeshStandardMaterial({ color: 0xf0f1ec, roughness: 0.5 }), { scatter: { colour: 0xfff8e8, strength: 0.4 }, grain: { size: 0.0012, bump: 0.00004, rough: 0.08, tone: 0.01 } });
  g.add(mesh(rbox(0.17, 0.2, 0.12, 0.02, 5), pe, [0, 0.1, 0])); const h = new THREE.CatmullRomCurve3([[-0.06, 0.19, 0], [-0.055, 0.228, 0], [-0.02, 0.238, 0], [0.012, 0.228, 0], [0.018, 0.19, 0]].map(([a, b, c]) => new THREE.Vector3(a, b, c))); g.add(mesh(new THREE.TubeGeometry(h, 40, 0.009, 12), pe));
  g.add(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.02, 32), pe, [0.054, 0.204, 0]), mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.024, 36), plastic(0xc62a20, 0.42), [0.054, 0.222, 0]));
  const t = printed(0.13, 0.115, 768, (c, W, H) => { c.fillStyle = '#fdfdf8'; c.fillRect(0, 0, W, H); c.fillStyle = '#c62a20'; c.fillRect(0, 0, W, H * 0.3); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 112px Arial'; c.fillText('WASTE', W / 2, H * 0.22); c.fillStyle = '#14202c'; c.font = 'bold 74px Arial'; c.fillText('Chemicals and', W / 2, H * 0.48); c.fillText('precipitates', W / 2, H * 0.61); c.font = '54px Arial'; c.fillText('Never down the sink', W / 2, H * 0.83); }); t.position.set(0, 0.098, 0.0604); g.add(t); g.position.set(x, y, z); return g;
}

const PLACE: Record<Exclude<Shelf, 'safety'>, [number, number]> = { stands: [0, 0], indicators: [1, 4], solutions: [1, 3], solids: [1, 2], glassware: [2, 4], measuring: [2, 3], instruments: [2, 2], tools: [2, 1] };
/** The storage cupboard on the left wall: chemicals on one side, apparatus on the other, long things at the end. */
export function cupboard(lib: MaterialLibrary, wall: number): ShelfUnit {
  const rows = [0.1, 0.5, 0.9, 1.32, 1.72]; return shelfUnit(lib, { wall, face: 1, h: 2.1, depth: 0.42, bays: [{ z0: -1.2, z1: -0.45, shelves: [0.1] }, { z0: -0.45, z1: 0.6, shelves: rows }, { z0: 0.6, z1: 1.6, shelves: rows }] });
}
export interface Home { at: THREE.Vector3; ry: number; rz: number }
/** Gives every item of the open practical one fixed place, grouped by what it is, and labels the shelves. */
export function stockCupboard(u: ShelfUnit, scene: THREE.Object3D, title: string, items: { id: string; shelf: Shelf; box: THREE.Box3; lay: boolean }[]): Map<string, Home> {
  const homes = new Map<string, Home>(), used = new Set<string>(); u.title(title);
  for (const [name, [bay, shelf]] of Object.entries(PLACE) as [Exclude<Shelf, 'safety'>, [number, number]][]) {
    const list = items.filter((i) => i.shelf === name).map((i) => ({ ...i, box: i.lay ? i.box.clone().applyMatrix4(new THREE.Matrix4().makeRotationZ(Math.PI / 2)) : i.box })); if (!list.length) continue;
    used.add(`${bay}:${shelf}`); u.plate(SHELF_NAME[name], bay, shelf); const b = u.bays[bay]; list.sort((p, q) => (q.box.max.y - q.box.min.y) - (p.box.max.y - p.box.min.y));
    const at = spread(list.map((i) => i.box.max.x - i.box.min.x), b.z0 + 0.03, b.z1 - 0.03, 0.012), two = at.some((q) => q.back);
    list.forEach((i, k) => { const c = i.box.getCenter(new THREE.Vector3()); homes.set(i.id, { at: new THREE.Vector3(u.x - c.z + (two ? (at[k].back ? -0.09 : 0.08) : 0.03), b.shelves[shelf] + 0.001 - i.box.min.y, at[k].z + c.x), ry: Math.PI / 2, rz: i.lay ? Math.PI / 2 : 0 }); });
  }
  u.bays.forEach((b, bay) => b.shelves.forEach((y, s) => {
    if (used.has(`${bay}:${s}`)) return; const n = bay ? 3 : 1; for (let i = 0; i < n; i++) crate(scene, u.x - 0.02, y, b.z0 + ((i + 0.5) / n) * (b.z1 - b.z0), 1, (i + s) % 2 ? 0x2f5f9e : 0x5b6670); u.plate('Other practicals', bay, s);
  }));
  return homes;
}
/** Right wall: a hook rail for the coat and a shelf for goggles and gloves. */
export function safetyRack(lib: MaterialLibrary, wall: number, z: number): THREE.Group {
  const g = new THREE.Group(), oak = lib.get('oakEdge'), steel = metal();
  g.add(mesh(rbox(0.024, 0.09, 1.2, 0.006, 2), oak, [wall - 0.013, 1.68, z])); for (let k = 0; k < 4; k++) { const h = mesh(new THREE.TorusGeometry(0.02, 0.0035, 8, 20, Math.PI * 1.2), steel, [wall - 0.045, 1.675, z - 0.42 + k * 0.28]); h.rotation.z = Math.PI * 0.95; g.add(h); }
  g.add(mesh(rbox(0.2, 0.022, 0.62, 0.005, 2), oak, [wall - 0.1, 1.09, z - 0.28])); for (const s of [-0.52, -0.04]) g.add(mesh(rbox(0.16, 0.06, 0.016, 0.004, 1), steel, [wall - 0.085, 1.05, z + s]));
  return g;
}
