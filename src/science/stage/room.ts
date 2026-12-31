// The Science Labs environment: one coherent school physics laboratory that every stage experiment
// stands in. The room is built to real proportions (3.0 m ceiling, 0.90 m bench height, 0.6 m floor
// tiles, windows with a 1.05 m sill) so the apparatus reads at its true size.
//
// Layout (metres, y up, the learner faces −z):
//  - Main workbench, oak top on a charcoal steel frame, front edge at z = 0, top at y = BENCH_Y.
//  - Back wall at z = −2.2: three windows over a run of cupboards with a tiled splashback.
//  - Left wall: whiteboard with the relation under test, cork notice board. Right wall: the open storage
//    cupboard, stocked with the apparatus of the practical in use, and a wall clock.
//  - Ceiling: recessed LED panels. A shadowed key light comes from the panels above; daylight from the
//    windows rims the apparatus from behind.

import * as THREE from 'three';
import type { StageProfile } from '../quality';
import { canvasTexture, contactShadow, mesh, rbox } from './geometry';
import type { MaterialLibrary } from './materials';
import { printed } from './objects/parts';
import { dress } from './look';
import { fbm } from './textures';
import { Floor, type Block } from './floor';
import { crate, shelfUnit, type ShelfUnit } from './store';

export const BENCH_Y = 0.9;
export interface BenchBox { x0: number; x1: number; z0: number; z1: number; y: number }
export interface LabRoomOptions {
  /** Main bench extent along x (the front edge is at z = 0, depth 0.78 m). */
  bench: { x0: number; x1: number };
  /** Lines written on the whiteboard: a title, then relations (facts of the model, never results). */
  board: string[];
  /** What the room is fitted out for. Physics (default): a socket rail, a power supply and dynamics kit,
   *  a whiteboard and a notice board. Chemistry: gas taps on the service rail and reagent bottles on the
   *  side bench, and the left wall kept clear for the laboratory's own storage cupboard. */
  fit?: 'physics' | 'chemistry';
  /** Roller blind drawn down over the middle window, so a thin spring or string shows against a plain ground. */
  blind?: boolean;
}
export interface LabRoom { bench: BenchBox; lights: { key: THREE.DirectionalLight }; /** Physics: the cupboard the open practical's apparatus is kept in. */ store: ShelfUnit | null }

const ROOM = { x0: -3.6, x1: 3.6, z0: -2.2, z1: 3.2, h: 3.0 };

export function buildLabRoom(scene: THREE.Scene, lib: MaterialLibrary, p: StageProfile, o: LabRoomOptions): LabRoom {
  const g = new THREE.Group(); g.name = 'lab-room'; scene.add(g);
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0, cx = (ROOM.x0 + ROOM.x1) / 2, cz = (ROOM.z0 + ROOM.z1) / 2;

  // Floor, walls, skirting, ceiling. Large surfaces are cut into tiles of about 0.4 m: some renderers (SwiftShader, seen
  // on PL-10) draw one huge triangle that passes behind a steeply tilted eye in front of everything else.
  const sheet = (w: number, h: number) => new THREE.PlaneGeometry(w, h, Math.ceil(w / 0.4), Math.ceil(h / 0.4));
  const floor = mesh(sheet(W, D), lib.get('floor'), [cx, 0, cz], { cast: false }); floor.rotation.x = -Math.PI / 2;
  const fm = lib.get('floor') as THREE.MeshStandardMaterial; for (const t of [fm.map, fm.normalMap, fm.roughnessMap]) t?.repeat.set(W / 1.2, D / 1.2);
  g.add(floor);
  const wall = (w: number, at: [number, number, number], ry: number, mat: 'wall' | 'wallDado' = 'wall', h = ROOM.h) => { const m = mesh(sheet(w, h), lib.get(mat), at, { cast: false }); m.rotation.y = ry; g.add(m); return m; };
  // Dado: a painted band to 1.0 m with a rail, as in most school laboratories.
  const DADO = 1.0;
  for (const [w, x, z, ry] of [[W, cx, ROOM.z0, 0], [D, ROOM.x0, cz, Math.PI / 2], [D, ROOM.x1, cz, -Math.PI / 2], [W, cx, ROOM.z1, Math.PI]] as [number, number, number, number][]) {
    const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(0.001);
    if (z !== ROOM.z0) wall(w, [x, (ROOM.h + DADO) / 2, z], ry, 'wall', ROOM.h - DADO).position.add(n); // the back wall is split round its windows
    wall(w, [x, DADO / 2, z], ry, 'wallDado', DADO).position.add(n);
    const rail = mesh(rbox(w, 0.03, 0.02, 0.006, 2), lib.get('skirting'), [x, DADO, z], { cast: false }); rail.rotation.y = ry; rail.position.add(n.clone().multiplyScalar(10)); g.add(rail);
    const sk = mesh(rbox(w, 0.1, 0.018, 0.004, 1), lib.get('skirting'), [x, 0.05, z], { cast: false }); sk.rotation.y = ry; sk.position.add(n.clone().multiplyScalar(9)); g.add(sk);
  }
  const ceil = mesh(sheet(W, D), lib.get('ceiling'), [cx, ROOM.h, cz], { cast: false }); ceil.rotation.x = Math.PI / 2; g.add(ceil);
  // Recessed LED panels (0.6 × 1.2 m) in a regular grid.
  const panel = lib.own(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfbfcff, emissiveIntensity: 1.6, roughness: 0.6 })); panel.name = 'led-panel';
  const trim = lib.get('plasticWhite');
  for (const x of [-2.2, 0, 2.2]) for (const z of [-1.2, 0.6, 2.2]) {
    const pm = mesh(new THREE.PlaneGeometry(0.58, 1.18), panel, [x, ROOM.h - 0.004, z], { cast: false, receive: false }); pm.rotation.x = Math.PI / 2; g.add(pm);
    const tm = mesh(rbox(0.64, 0.012, 1.24, 0.004, 1), trim, [x, ROOM.h - 0.002, z], { cast: false, receive: false }); g.add(tm);
  }

  // Back wall: three windows with aluminium frames, a sill, and the daylit view beyond.
  schoolYard(g, lib, p.quality === 'low' ? 0.5 : 1);
  const winW = 1.3, winH = 1.45, sill = 1.05;
  for (const x of [-2.0, 0, 2.0]) {
    // Cut the opening: the wall plane above is replaced by frame pieces; a dark reveal gives depth.
    const reveal = lib.get('cabinet');
    for (const [w, h, dx, dy] of [[winW + 0.1, 0.05, 0, winH / 2 + 0.025], [winW + 0.1, 0.05, 0, -winH / 2 - 0.025], [0.05, winH, -winW / 2 - 0.025, 0], [0.05, winH, winW / 2 + 0.025, 0]] as const)
      g.add(mesh(rbox(w, h, 0.14, 0.008, 2), reveal, [x + dx, sill + winH / 2 + dy, ROOM.z0 + 0.0], { cast: false }));
    const fr = lib.get('aluminium');
    for (const [w, h, dx, dy] of [[winW, 0.04, 0, winH / 2], [winW, 0.04, 0, -winH / 2], [0.04, winH, -winW / 2, 0], [0.04, winH, winW / 2, 0], [0.035, winH, 0, 0], [winW, 0.035, 0, winH * 0.18]] as const)
      g.add(mesh(rbox(w, h, 0.05, 0.006, 2), fr, [x + dx, sill + winH / 2 + dy, ROOM.z0 + 0.02], { cast: false }));
    const pane = mesh(new THREE.PlaneGeometry(winW, winH), lib.get('glass'), [x, sill + winH / 2, ROOM.z0 + 0.02], { cast: false, receive: false }); g.add(pane);
    g.add(mesh(rbox(winW + 0.16, 0.03, 0.16, 0.006, 2), lib.get('plasticWhite'), [x, sill - 0.02, ROOM.z0 + 0.06], { cast: false }));
    if (o.blind && x === 0) {
      const cloth = new THREE.MeshStandardMaterial({ color: 0xe9e4d6, roughness: 0.95, emissive: 0xfff4dc, emissiveIntensity: 0.14, side: THREE.DoubleSide }); // daylight comes through a little
      g.add(mesh(new THREE.PlaneGeometry(winW + 0.06, winH + 0.02), cloth, [0, sill + winH / 2 + 0.01, ROOM.z0 + 0.105], { cast: false }));
      const roll = mesh(new THREE.CylinderGeometry(0.03, 0.03, winW + 0.1, 24), lib.get('plasticWhite'), [0, sill + winH + 0.04, ROOM.z0 + 0.11], { cast: false }); roll.rotation.z = Math.PI / 2; g.add(roll);
      g.add(mesh(rbox(winW + 0.06, 0.028, 0.014, 0.004, 2), lib.get('aluminium'), [0, sill + 0.014, ROOM.z0 + 0.108], { cast: false }));
    }
  }
  // The upper back wall is built in pieces around the window openings, so the view shows through.
  splitBackWall(g, lib, [-2.0, 0, 2.0], winW + 0.1, sill - 0.05, sill + winH + 0.05);

  // Main workbench.
  const b = { x0: o.bench.x0, x1: o.bench.x1, z0: -0.78, z1: 0, y: BENCH_Y };
  const chem = o.fit === 'chemistry';
  workbench(g, lib, b, chem);

  // Storage is part of the lesson, not decoration, so it is there on every quality setting.
  let store: ShelfUnit | null = null;
  if (!chem) { store = shelfUnit(lib, { wall: ROOM.x1, face: -1, h: 2.05, depth: 0.42, bays: [{ z0: -1.95, z1: -1.2, shelves: [0.125] }, { z0: -1.2, z1: 0.1, shelves: [0.125, 0.6, 1.02, 1.44] }] }); g.add(store.group); }
  if (p.props) {
    sideBench(g, lib, -2.15, ROOM.z0, 4.6, chem);
    if (!chem) { whiteboard(g, lib, o.board); noticeBoard(g, lib); }
    if (chem) storage(g, lib);
    clock(g, lib);
    if (!chem) for (const x of [0.86, 1.46]) stool(g, lib, b.x0 + x, -0.24); // pushed in under the bench, out of the way; chemistry practicals are done standing
  }

  // Light: daylight-balanced key from the ceiling panels (shadowed), soft sky fill, window rim light.
  scene.add(new THREE.HemisphereLight(0xeef3f8, 0x8c7f6c, 0.55));
  const key = new THREE.DirectionalLight(0xfff6ea, 2.0); key.position.set(-1.2, 3.2, 1.6); key.target.position.set(0, BENCH_Y, -0.4);
  scene.add(key, key.target);
  if (p.shadowMap) {
    key.castShadow = true; key.shadow.mapSize.set(p.shadowMap, p.shadowMap);
    const sc = key.shadow.camera; sc.left = -1.9; sc.right = 1.9; sc.top = 1.4; sc.bottom = -1.4; sc.near = 0.5; sc.far = 6; sc.updateProjectionMatrix();
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = p.softShadows ? 3 : 1;
  }
  const rim = new THREE.DirectionalLight(0xe8f1ff, 0.7); rim.position.set(0.6, 2.4, -3.5); rim.target.position.set(0, BENCH_Y, -0.3); scene.add(rim, rim.target);
  return { bench: b, lights: { key }, store };
}

/** The physics room as something to walk about in: the same furniture as above, with `extra` for what stands
 *  out past the bench. Move furniture above and this must change with it. */
export function physicsFloor(b: BenchBox, extra: Block[] = []): Floor {
  return new Floor({ x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1, keep: 0.4 }, [
    { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, keep: 0.18, tall: false },
    { x0: ROOM.x1 - 0.42, x1: ROOM.x1, z0: -1.96, z1: 0.11, keep: 0.4, tall: true }, // storage cupboard
    { x0: -2.15, x1: 2.45, z0: ROOM.z0, z1: ROOM.z0 + 0.63, keep: 0.18, tall: false }, // side bench under the windows
    ...extra,
  ]);
}

/**
 * Outside the windows: a school yard at midday, in layers at their real distances so it shifts naturally as
 * the view moves: sky and hills, a classroom block, trees, lawn and a paved path. Painted on the device.
 * Every piece is unlit and named 'outside-view' (its brightness is daylight, not the room's lamps).
 */
function schoolYard(g: THREE.Group, lib: MaterialLibrary, k: number) {
  const px = (n: number) => Math.round(n * k), z = ROOM.z0;
  const own = (tex: THREE.Texture, cut = false) => { const m = lib.own(new THREE.MeshBasicMaterial({ map: tex, transparent: false, alphaTest: cut ? 0.45 : 0, side: cut ? THREE.DoubleSide : THREE.FrontSide })); m.name = 'outside-view'; return m; };
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, at: [number, number, number]) => { const o = mesh(geo, m, at, { cast: false, receive: false, name: 'outside' }); g.add(o); return o; };
  const noise = (w: number, h: number, f: (x: number, y: number, put: (r: number, gg: number, b: number, a: number) => void) => void, base: string) => canvasTexture(w, h, (c) => {
    c.fillStyle = base; c.fillRect(0, 0, w, h); const im = c.getImageData(0, 0, w, h), d = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; f(x / w, y / h, (r, q, b, a) => { d[i] += (r - d[i]) * a; d[i + 1] += (q - d[i + 1]) * a; d[i + 2] += (b - d[i + 2]) * a; }); }
    c.putImageData(im, 0, 0);
  });
  // Sky, brighter towards the horizon, with cumulus, and two ranges of hills paling with distance.
  const sky = noise(px(768), px(256), (u, v, put) => {
    const t = Math.min(1, v / 0.72); put(96 + 120 * t * t, 152 + 80 * t * t, 206 + 34 * t, 1);
    const n = fbm(u * 0.9, v * 0.55, 7, 5, 7), dense = Math.max(0, n - 0.5) * 4.2 * (1 - t * 0.45); if (dense > 0) { const under = Math.max(0, fbm(u * 0.9, v * 0.55 - 0.02, 7, 5, 7) - 0.5) * 2.4; put(255 - under * 36, 255 - under * 30, 255 - under * 20, Math.min(1, dense)); }
    if (v > 0.7 - fbm(u, 0.1, 5, 4, 9) * 0.2) put(142, 168, 178, 0.9);
    if (v > 0.8 - fbm(u, 0.6, 7, 4, 13) * 0.18) { const s = fbm(u * 3, v * 1.4, 14, 3, 4); put(102 + s * 34, 130 + s * 30, 104 + s * 18, 0.95); }
  }, '#8fb9dc'); add(new THREE.PlaneGeometry(34, 11.3), own(sky.tex), [0, 5.0, z - 12]);
  const lawn = noise(px(384), px(384), (u, v, put) => { const a = fbm(u, v, 6, 3, 19), b = fbm(u, v * 0.4, 150, 2, 23), s = 0.72 + 0.34 * a + (b - 0.5) * 0.7; put(112 * s, 140 * s, 66 * s, 1); if (v > 0.8 && v < 0.93) { const j = (u * 26) % 1 < 0.035 || ((v - 0.8) * 26) % 1 < 0.05 ? 0.78 : 1; put((190 + b * 26) * j, (182 + b * 26) * j, (168 + b * 24) * j, 1); } }, '#7d9a4a');
  add(new THREE.PlaneGeometry(34, 12), own(lawn.tex), [0, 0.28, z - 6]).rotation.x = -Math.PI / 2;
  // Classroom block: face-brick walls, windows that reflect the sky, a covered walkway and a tiled roof.
  const block = canvasTexture(px(1024), px(320), (c) => {
    c.scale(k, k); c.fillStyle = '#b5714e'; c.fillRect(0, 0, 1024, 320); for (let y = 0; y < 320; y += 6) for (let x = (y / 6) % 2 ? -8 : 0; x < 1024; x += 16) { const s = ((x * 7 + y * 13) % 17) - 8; c.fillStyle = `rgb(${181 + s},${113 + s},${80 + s})`; c.fillRect(x, y, 15, 5); }
    for (let i = 0; i < 8; i++) { const x = 34 + i * 124; c.fillStyle = '#efeee8'; c.fillRect(x - 5, 95, 96, 112); const q = c.createLinearGradient(x, 100, x + 60, 200); q.addColorStop(0, '#a9c6da'); q.addColorStop(0.5, '#64808f'); q.addColorStop(1, '#38474f'); c.fillStyle = q; c.fillRect(x, 100, 86, 102); c.fillStyle = '#efeee8'; for (const dx of [27, 56]) c.fillRect(x + dx, 100, 4, 102); c.fillRect(x, 130, 86, 4); c.fillStyle = '#d8d3c6'; c.fillRect(x - 8, 207, 102, 7); }
    const sh = c.createLinearGradient(0, 0, 0, 100); sh.addColorStop(0, 'rgba(20,16,22,.6)'); sh.addColorStop(1, 'rgba(20,16,22,0)'); c.fillStyle = sh; c.fillRect(0, 0, 1024, 100); c.fillStyle = '#8b8378'; c.fillRect(0, 298, 1024, 22);
  });
  add(new THREE.PlaneGeometry(13, 3.2), own(block.tex), [3.6, 1.85, z - 9.6]);
  const roof = noise(px(512), px(96), (u, v, put) => { const row = (v * 9) % 1, s = 0.8 + 0.22 * row + (fbm(u, v, 60, 2, 31) - 0.5) * 0.3 - ((u * 90) % 1 < 0.12 ? 0.12 : 0); put(126 * s, 66 * s, 52 * s, 1); }, '#7b4234');
  const r = add(new THREE.PlaneGeometry(13.8, 1.7), own(roof.tex), [3.6, 3.85, z - 9.9]); r.rotation.x = -0.75;
  const post = own(canvasTexture(4, 4, (c) => { c.fillStyle = '#e4e1d6'; c.fillRect(0, 0, 4, 4); }).tex); for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.11, 2.5, 0.11), post, [-2.6 + i * 2.5, 1.5, z - 8.6]); add(new THREE.BoxGeometry(13, 0.12, 1.1), post, [3.6, 2.78, z - 9.0]);
  // Trees: leaves drawn one by one, dark underneath and lit from above.
  const tree = (seed: number) => canvasTexture(px(384), px(448), (c) => {
    c.scale(k, k); let q = seed; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    c.strokeStyle = '#5b4a3a'; c.lineCap = 'round'; for (const [x0, y0, x1, y1, w] of [[192, 448, 188, 250, 20], [190, 300, 110, 200, 9], [190, 290, 270, 190, 9], [189, 260, 200, 130, 8]]) { c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
    const puffs = Array.from({ length: 20 }, () => { const a = rnd() * 6.28, d = Math.sqrt(rnd()); return [192 + Math.cos(a) * d * 118, 165 + Math.sin(a) * d * 96, 34 + rnd() * 34]; });
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < 2100; i++) { const [x, y, R] = puffs[Math.floor(rnd() * puffs.length)], a = rnd() * 6.28, d = Math.sqrt(rnd()) * R, lx = x + Math.cos(a) * d, ly = y + Math.sin(a) * d - pass * 7, lit = 0.45 + pass * 0.2 - ((ly - y) / R) * 0.2 - ((ly - 165) / 200) * 0.2 + rnd() * 0.16; c.fillStyle = `rgb(${102 * lit + 12},${138 * lit + 8},${58 * lit})`; c.beginPath(); c.ellipse(lx, ly, 3 + rnd() * 3.4, 1.8 + rnd() * 1.6, rnd() * 3.1, 0, 6.3); c.fill(); }
  });
  const kinds = [own(tree(7).tex, true), own(tree(91).tex, true)];
  ([[-5.4, 7.2, 4.4, 0], [-3.5, 5.6, 3.5, 1], [-1.35, 7.8, 4.0, 1], [1.5, 6.4, 3.1, 0], [5.0, 6.8, 3.9, 1], [7.4, 6.0, 4.2, 0]] as const).forEach(([x, d, h, m]) => { add(new THREE.PlaneGeometry(h * 0.86, h), kinds[m], [x, 0.26 + h / 2, z - d]); });
}

function splitBackWall(g: THREE.Group, lib: MaterialLibrary, xs: number[], w: number, y0: number, y1: number) {
  const z = ROOM.z0 + 0.001; const add = (x0: number, x1: number, ya: number, yb: number) => { if (x1 - x0 < 1e-3 || yb - ya < 1e-3) return; g.add(mesh(new THREE.PlaneGeometry(x1 - x0, yb - ya), lib.get('wall'), [(x0 + x1) / 2, (ya + yb) / 2, z], { cast: false })); };
  add(ROOM.x0, ROOM.x1, y1, ROOM.h); add(ROOM.x0, ROOM.x1, 1.0, y0);
  let x = ROOM.x0; for (const c of xs) { add(x, c - w / 2, y0, y1); x = c + w / 2; } add(x, ROOM.x1, y0, y1);
}

function workbench(g: THREE.Group, lib: MaterialLibrary, b: BenchBox, chem = false) {
  const L = b.x1 - b.x0, Dp = b.z1 - b.z0, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, T = 0.04;
  const top = mesh(rbox(L, T, Dp, 0.008, 3), lib.get('oak'), [cx, b.y - T / 2, cz], { name: 'bench-top' });
  const om = lib.get('oak') as THREE.MeshStandardMaterial; for (const t of [om.map, om.normalMap, om.roughnessMap]) t?.repeat.set(L / 1.4, 1);
  g.add(top);
  const frame = lib.get('frameCharcoal'); const legH = b.y - T;
  for (const x of [b.x0 + 0.06, b.x1 - 0.06]) for (const z of [b.z0 + 0.06, b.z1 - 0.08]) {
    g.add(mesh(rbox(0.05, legH, 0.05, 0.006, 2), frame, [x, legH / 2, z]));
    g.add(mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.014, 16), lib.get('rubber'), [x, 0.007, z]));
  }
  for (const z of [b.z0 + 0.06, b.z1 - 0.08]) g.add(mesh(rbox(L - 0.12, 0.06, 0.03, 0.005, 2), frame, [cx, b.y - T - 0.03, z]));
  for (const x of [b.x0 + 0.06, b.x1 - 0.06]) { g.add(mesh(rbox(0.03, 0.06, Dp - 0.14, 0.005, 2), frame, [x, b.y - T - 0.03, cz])); g.add(mesh(rbox(0.03, 0.04, Dp - 0.14, 0.005, 2), frame, [x, 0.14, cz])); }
  // Drawer pedestal under the left end.
  const px = b.x0 + 0.36, pw = 0.5, ph = 0.62;
  g.add(mesh(rbox(pw, ph, Dp - 0.16, 0.006, 2), lib.get('cabinet'), [px, b.y - T - 0.07 - ph / 2, cz - 0.02]));
  for (let i = 0; i < 3; i++) {
    const dy = b.y - T - 0.07 - 0.11 - i * 0.2;
    g.add(mesh(rbox(pw - 0.03, 0.185, 0.018, 0.005, 2), lib.get('cabinetDoor'), [px, dy, b.z1 - 0.08]));
    g.add(mesh(rbox(0.16, 0.014, 0.022, 0.006, 2), lib.get('handle'), [px, dy + 0.05, b.z1 - 0.062]));
  }
  // Socket rail along the back edge (physics benches carry low-voltage and mains outlets).
  g.add(mesh(rbox(L - 0.2, 0.06, 0.06, 0.008, 2), lib.get('aluminium'), [cx, b.y + 0.03, b.z0 + 0.04]));
  const face = canvasTexture(256, 64, (c) => { c.fillStyle = '#e9e9e4'; c.fillRect(0, 0, 256, 64); for (const x of [66, 190]) { c.strokeStyle = '#c9c9c2'; c.lineWidth = 2; c.beginPath(); c.arc(x, 33, 25, 0, 7); c.stroke(); c.fillStyle = '#2a2d30'; for (const [dx, dy, r] of [[0, -11, 5.5], [-11, 9, 4.5], [11, 9, 4.5]]) { c.beginPath(); c.arc(x + dx, 33 + dy, r, 0, 7); c.fill(); } } /* South African round-pin outlets, each with its switch */ for (const x of [108, 148]) { c.fillStyle = '#d5d5ce'; c.fillRect(x - 7, 20, 14, 24); c.fillStyle = '#c0392b'; c.fillRect(x - 3, 23, 6, 4); } });
  const sock = lib.own(new THREE.MeshStandardMaterial({ map: face.tex, roughness: 0.45 }));
  for (let x = b.x0 + 0.4; x < b.x1 - 0.3; x += 0.7) g.add(mesh(new THREE.PlaneGeometry(0.16, 0.04), sock, [x, b.y + 0.03, b.z0 + 0.0705], { cast: false }));
  // Chemistry benches also carry gas taps (for Bunsen burners) between the sockets: a brass body
  // and a lever handle, unlit and inert (nothing in the lab connects to them).
  if (chem) for (let x = b.x0 + 0.75; x < b.x1 - 0.3; x += 1.4) {
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.05, 16), lib.get('brass'), [x, b.y + 0.085, b.z0 + 0.04]));
    const nozzle = mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.05, 12), lib.get('brass'), [x, b.y + 0.1, b.z0 + 0.065]); nozzle.rotation.x = Math.PI / 2; g.add(nozzle);
    g.add(mesh(rbox(0.012, 0.008, 0.05, 0.003, 1), lib.get('plasticDark'), [x, b.y + 0.118, b.z0 + 0.04]));
  }
}

function sideBench(g: THREE.Group, lib: MaterialLibrary, x0: number, wallZ: number, len: number, chem = false) {
  const z = wallZ + 0.32, h = 0.9, cx = x0 + len / 2;
  g.add(mesh(rbox(len, 0.035, 0.62, 0.006, 2), lib.get('oak'), [cx, h - 0.017, z]));
  g.add(mesh(rbox(len - 0.04, h - 0.12, 0.56, 0.006, 2), lib.get('cabinet'), [cx, (h - 0.12) / 2 + 0.08, z - 0.01]));
  g.add(mesh(rbox(len - 0.04, 0.08, 0.5, 0.004, 1), lib.get('skirting'), [cx, 0.04, z - 0.03]));
  const doors = Math.round(len / 0.5);
  for (let i = 0; i < doors; i++) {
    const x = x0 + 0.02 + (i + 0.5) * ((len - 0.04) / doors);
    g.add(mesh(rbox((len - 0.04) / doors - 0.012, h - 0.2, 0.018, 0.005, 2), lib.get('cabinetDoor'), [x, (h - 0.2) / 2 + 0.1, z + 0.27]));
    g.add(mesh(rbox(0.014, 0.12, 0.022, 0.006, 2), lib.get('handle'), [x + (i % 2 ? -1 : 1) * 0.17, h - 0.24, z + 0.29]));
  }
  // Tiled splashback up to the window sills.
  const sp = mesh(new THREE.PlaneGeometry(len, 0.14), lib.get('ceramic'), [cx, h + 0.07, wallZ + 0.004], { cast: false });
  const cm = lib.get('ceramic') as THREE.MeshStandardMaterial; for (const t of [cm.map, cm.normalMap, cm.roughnessMap]) t?.repeat.set(len / 0.6, 0.14 / 0.15); g.add(sp);
  if (chem) { reagentShelf(g, lib, z, h); return; }
  // Kit on the side bench: a power supply, apparatus trays and a crate of ticker-timer tape.
  const psu = new THREE.Group(); psu.position.set(-1.6, h, z - 0.05);
  psu.add(mesh(rbox(0.26, 0.12, 0.2, 0.012, 2), lib.get('plasticGrey'), [0, 0.06, 0]));
  psu.add(mesh(rbox(0.24, 0.09, 0.004, 0.004, 1), lib.get('plasticDark'), [0, 0.065, 0.101]));
  for (const x of [-0.06, 0.02]) psu.add(mesh(new THREE.CylinderGeometry(0.012, 0.013, 0.012, 20), lib.get('plasticDark'), [x, 0.07, 0.108]).rotateX(Math.PI / 2));
  for (const [x, m] of [[0.07, 'lampTail'], [0.095, 'plasticDark']] as const) psu.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.014, 12), lib.get(m), [x, 0.05, 0.108]).rotateX(Math.PI / 2));
  g.add(psu); const ps = contactShadow(0.36, 0.3, 0.5); ps.position.set(-1.6, h + 0.001, z - 0.05); g.add(ps);
  for (const [x, k, c] of [[-0.35, 0, 0x2f5f9e], [0.2, 0, 0x5b6670], [0.2, 1, 0x2f5f9e]]) crate(g, x, h + k * 0.198, z - 0.05, 0, c);
  g.add(mesh(rbox(0.3, 0.18, 0.24, 0.01, 2), lib.get('plywood'), [1.4, h + 0.09, z - 0.05]));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 20), lib.get('paper'), [1.32 + (i % 2) * 0.08, h + 0.19, z - 0.09 + Math.floor(i / 2) * 0.08]));
}

/** Chemistry side bench: spare clean glassware in marked trays, a draining rack and a wash bottle. The
 *  reagents of the practical are in the storage cupboard, labelled; none of these is pickable. */
function reagentShelf(g: THREE.Group, lib: MaterialLibrary, z: number, h: number) {
  const clear = lib.own(dress(new THREE.MeshStandardMaterial({ color: 0xeaf3f7, roughness: 0.04, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }), { glass: { edge: 0.6, tint: 0x8ea6ab } }));
  const turned = (pts: [number, number][], x: number, y: number, dz = 0) => g.add(mesh(new THREE.LatheGeometry(pts.map(([r, q]) => new THREE.Vector2(r, q)), 32), clear, [x, y, z - 0.06 + dz], { cast: false }));
  const tray = (x: number, w: number, text: string) => {
    g.add(mesh(rbox(w, 0.012, 0.26, 0.005, 2), lib.get('plasticGrey'), [x, h + 0.006, z - 0.06])); for (const s of [-1, 1]) { g.add(mesh(rbox(w, 0.045, 0.008, 0.003, 1), lib.get('plasticGrey'), [x, h + 0.0225, z - 0.06 + s * 0.13])); g.add(mesh(rbox(0.008, 0.045, 0.26, 0.003, 1), lib.get('plasticGrey'), [x + s * w / 2, h + 0.0225, z - 0.06])); }
    const t = printed(w * 0.6, 0.026, 512, (c, W, H) => { c.fillStyle = '#23466f'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = `bold ${H * 0.62}px Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H * 0.54, W * 0.94); }); t.position.set(x, h + 0.0235, z + 0.0745); g.add(t);
    const s = contactShadow(w + 0.08, 0.34, 0.45); s.position.set(x, h + 0.001, z - 0.06); g.add(s);
  };
  tray(-1.5, 0.52, 'CLEAN BEAKERS'); for (let i = 0; i < 5; i++) turned([[0.001, 0.002], [0.036, 0.002], [0.036, 0.1], [0.038, 0.102]], -1.69 + i * 0.095, h + 0.012, (i % 2) * 0.09 - 0.045);
  tray(-0.75, 0.52, 'CLEAN FLASKS'); for (let i = 0; i < 4; i++) turned([[0.001, 0.002], [0.043, 0.002], [0.044, 0.012], [0.019, 0.112], [0.0175, 0.14], [0.02, 0.143]], -0.93 + i * 0.12, h + 0.012, (i % 2) * 0.07 - 0.035);
  // Test tubes draining in a wooden rack.
  const rx = 0.35; for (const y of [0.012, 0.085]) g.add(mesh(rbox(0.36, 0.012, 0.09, 0.003, 1), lib.get('oakEdge'), [rx, h + y, z - 0.06])); for (const s of [-1, 1]) g.add(mesh(rbox(0.012, 0.1, 0.09, 0.003, 1), lib.get('oakEdge'), [rx + s * 0.174, h + 0.05, z - 0.06]));
  for (let i = 0; i < 6; i++) turned([[0.0005, 0], [0.006, 0.003], [0.0085, 0.01], [0.0085, 0.145], [0.0095, 0.147]], rx - 0.135 + i * 0.054, h + 0.02); const rs = contactShadow(0.44, 0.18, 0.5); rs.position.set(rx, h + 0.001, z - 0.06); g.add(rs);
  tray(1.05, 0.42, 'FILTER PAPERS'); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.008, 32), lib.get('paper'), [0.92 + i * 0.13, h + 0.018 + j * 0.0085, z - 0.06]));
}

function whiteboard(g: THREE.Group, lib: MaterialLibrary, lines: string[]) {
  const x = ROOM.x0 + 0.012, y = 1.75, z = -0.6, w = 2.4, h = 1.1;
  const t = canvasTexture(1536, 704, (c) => {
    c.fillStyle = '#f7f8f6'; c.fillRect(0, 0, 1536, 704);
    const ghost = c.createLinearGradient(0, 0, 1536, 704); ghost.addColorStop(0, 'rgba(120,130,140,.06)'); ghost.addColorStop(1, 'rgba(120,130,140,0)'); c.fillStyle = ghost; c.fillRect(0, 0, 1536, 704);
    c.fillStyle = '#1e3a6e'; c.font = '600 76px "Segoe Print", "Comic Sans MS", cursive'; c.fillText(lines[0] ?? '', 90, 150);
    c.fillStyle = '#1b1f24'; c.font = '64px "Segoe Print", "Comic Sans MS", cursive'; lines.slice(1).forEach((l, i) => c.fillText(l, 120, 290 + i * 120));
    c.strokeStyle = '#b3261e'; c.lineWidth = 6; c.beginPath(); c.moveTo(90, 180); c.lineTo(860, 172); c.stroke();
  });
  const board = mesh(new THREE.PlaneGeometry(w, h), lib.own(new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.18 })), [x + 0.012, y, z], { cast: false }); board.rotation.y = Math.PI / 2; g.add(board);
  const fr = lib.get('aluminium');
  for (const [dw, dh, dy, dz] of [[w + 0.04, 0.03, h / 2, 0], [w + 0.04, 0.03, -h / 2, 0], [0.03, h, 0, -w / 2], [0.03, h, 0, w / 2]] as const) {
    const m = mesh(rbox(0.03, dh, dw === 0.03 ? 0.03 : dw, 0.006, 2), fr, [x + 0.015, y + dy, z + dz], { cast: false }); g.add(m);
  }
  const tray = mesh(rbox(0.07, 0.025, w * 0.6, 0.006, 2), fr, [x + 0.04, y - h / 2 - 0.03, z], { cast: false }); g.add(tray);
  for (const [dz, col] of [[-0.3, 0x1e3a6e], [-0.22, 0xb3261e], [-0.14, 0x1b1f24]] as const) {
    const pen = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.13, 12), lib.own(new THREE.MeshStandardMaterial({ color: col, roughness: 0.4 })), [x + 0.045, y - h / 2 - 0.008, z + dz]); pen.rotation.x = Math.PI / 2; g.add(pen);
  }
}

function noticeBoard(g: THREE.Group, lib: MaterialLibrary) {
  const x = ROOM.x0 + 0.015, y = 1.7, z = 1.35, w = 1.2, h = 0.85;
  const b = mesh(rbox(0.02, h, w, 0.004, 1), lib.get('cork'), [x, y, z], { cast: false }); g.add(b);
  const fr = lib.get('oakEdge');
  for (const [dh, dw, dy, dz] of [[0.03, w + 0.04, h / 2, 0], [0.03, w + 0.04, -h / 2, 0], [h, 0.03, 0, -w / 2], [h, 0.03, 0, w / 2]] as const) g.add(mesh(rbox(0.035, dh, dw, 0.006, 2), fr, [x + 0.01, y + dy, z + dz], { cast: false }));
  // Pinned sheets: ruled lines only (no invented notices), at slight angles.
  const sheet = canvasTexture(256, 360, (c) => { c.fillStyle = '#f8f6f0'; c.fillRect(0, 0, 256, 360); c.fillStyle = '#2d4f7c'; c.fillRect(24, 28, 150, 14); c.fillStyle = '#9aa3ad'; for (let i = 0; i < 12; i++) c.fillRect(24, 70 + i * 22, 180 + ((i * 37) % 30), 5); });
  const sm = lib.own(new THREE.MeshStandardMaterial({ map: sheet.tex, roughness: 0.92 }));
  [[-0.35, 0.12, 0.05], [0.0, 0.08, -0.04], [0.36, 0.14, 0.03], [-0.15, -0.2, -0.06], [0.25, -0.22, 0.04]].forEach(([dz, dy, r], i) => {
    const s = mesh(new THREE.PlaneGeometry(0.21, 0.297), sm, [x + 0.012 + i * 0.0004, y + dy, z + dz], { cast: false }); s.rotation.set(0, Math.PI / 2, r); g.add(s);
    g.add(mesh(new THREE.SphereGeometry(0.007, 10, 8), lib.get(i % 2 ? 'plasticBlue' : 'lampTail'), [x + 0.018, y + dy + 0.13, z + dz], { cast: false }));
  });
}

function storage(g: THREE.Group, lib: MaterialLibrary) {
  const x = ROOM.x1 - 0.25, h = 2.1;
  for (const z of [-1.3, -0.3]) {
    g.add(mesh(rbox(0.48, h, 0.98, 0.01, 2), lib.get('cabinet'), [x, h / 2, z]));
    for (const dz of [-0.245, 0.245]) {
      const door = new THREE.Group(); door.position.set(x - 0.245, h / 2 + 0.04, z + dz);
      door.add(mesh(rbox(0.02, h - 0.1, 0.47, 0.005, 2), lib.get('cabinetDoor'), [0, 0, 0], { cast: false }));
      door.add(mesh(rbox(0.006, h - 0.34, 0.33, 0.003, 1), lib.get('cabinet'), [-0.0095, 0, 0], { cast: false })); // framed panel
      door.add(mesh(rbox(0.024, 0.14, 0.014, 0.006, 2), lib.get('handle'), [-0.02, -0.05, dz < 0 ? 0.2 : -0.2], { cast: false }));
      g.add(door);
    }
  }
}

function clock(g: THREE.Group, lib: MaterialLibrary) {
  // A wall clock showing a fixed time (it is decoration, not an instrument).
  const t = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#fbfbf8'; c.beginPath(); c.arc(128, 128, 124, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#222'; c.lineWidth = 3;
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, r0 = i % 5 ? 112 : 100; c.lineWidth = i % 5 ? 2 : 5; c.beginPath(); c.moveTo(128 + Math.sin(a) * r0, 128 - Math.cos(a) * r0); c.lineTo(128 + Math.sin(a) * 118, 128 - Math.cos(a) * 118); c.stroke(); }
    const hand = (a: number, r: number, w: number, col = '#222') => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(a) * r, 128 - Math.cos(a) * r); c.stroke(); };
    hand((10.2 / 12) * Math.PI * 2, 62, 8); hand((9 / 60) * Math.PI * 2, 96, 5); hand((38 / 60) * Math.PI * 2, 100, 2, '#b3261e');
  });
  const face = mesh(new THREE.CircleGeometry(0.15, 48), lib.own(new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.3 })), [ROOM.x1 - 0.018, 2.45, 0.9], { cast: false }); face.rotation.y = -Math.PI / 2; g.add(face);
  const rim = mesh(new THREE.TorusGeometry(0.155, 0.012, 12, 48), lib.get('plasticDark'), [ROOM.x1 - 0.02, 2.45, 0.9], { cast: false }); rim.rotation.y = Math.PI / 2; g.add(rim);
}

function stool(g: THREE.Group, lib: MaterialLibrary, x: number, z: number) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = x * 0.7;
  s.add(mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.06, 32), lib.get('fabric'), [0, 0.66, 0]));
  s.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 24), lib.get('plasticDark'), [0, 0.625, 0]));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const leg = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.66, 10), lib.get('chrome'), [Math.cos(a) * 0.15, 0.31, Math.sin(a) * 0.15]);
    leg.rotation.set(Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14); s.add(leg);
    s.add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 10), lib.get('rubber'), [Math.cos(a) * 0.195, 0.01, Math.sin(a) * 0.195]));
  }
  const ring = mesh(new THREE.TorusGeometry(0.18, 0.009, 8, 40), lib.get('chrome'), [0, 0.24, 0]); ring.rotation.x = Math.PI / 2; s.add(ring);
  g.add(s); const sh = contactShadow(0.5, 0.5, 0.45); sh.position.set(x, 0.002, z); g.add(sh);
}
