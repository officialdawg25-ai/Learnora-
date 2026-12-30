// The Science Labs environment: one coherent school physics laboratory that every stage experiment
// stands in. The room is built to real proportions (3.0 m ceiling, 0.90 m bench height, 0.6 m floor
// tiles, windows with a 1.05 m sill) so the apparatus reads at its true size.
//
// Layout (metres, y up, the learner faces −z):
//  - Main workbench, oak top on a charcoal steel frame, front edge at z = 0, top at y = BENCH_Y.
//  - Back wall at z = −2.2: three windows over a run of cupboards with a tiled splashback.
//  - Left wall: whiteboard with the relation under test, cork notice board. Right wall: tall storage
//    cupboards with glazed doors and a wall clock.
//  - Ceiling: recessed LED panels. A shadowed key light comes from the panels above; daylight from the
//    windows rims the apparatus from behind.

import * as THREE from 'three';
import type { StageProfile } from '../quality';
import { canvasTexture, contactShadow, mesh, rbox } from './geometry';
import type { MaterialLibrary } from './materials';
import { dress } from './look';
import { fbm } from './textures';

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
}
export interface LabRoom { bench: BenchBox; lights: { key: THREE.DirectionalLight } }

const ROOM = { x0: -3.6, x1: 3.6, z0: -2.2, z1: 3.2, h: 3.0 };

export function buildLabRoom(scene: THREE.Scene, lib: MaterialLibrary, p: StageProfile, o: LabRoomOptions): LabRoom {
  const g = new THREE.Group(); g.name = 'lab-room'; scene.add(g);
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0, cx = (ROOM.x0 + ROOM.x1) / 2, cz = (ROOM.z0 + ROOM.z1) / 2;

  // Floor, walls, skirting, ceiling.
  const floor = mesh(new THREE.PlaneGeometry(W, D), lib.get('floor'), [cx, 0, cz], { cast: false }); floor.rotation.x = -Math.PI / 2;
  const fm = lib.get('floor') as THREE.MeshStandardMaterial; for (const t of [fm.map, fm.normalMap, fm.roughnessMap]) t?.repeat.set(W / 1.2, D / 1.2);
  g.add(floor);
  const wall = (w: number, at: [number, number, number], ry: number, mat: 'wall' | 'wallDado' = 'wall', h = ROOM.h) => { const m = mesh(new THREE.PlaneGeometry(w, h), lib.get(mat), at, { cast: false }); m.rotation.y = ry; g.add(m); return m; };
  // Dado: a painted band to 1.0 m with a rail, as in most school laboratories.
  const DADO = 1.0;
  for (const [w, x, z, ry] of [[W, cx, ROOM.z0, 0], [D, ROOM.x0, cz, Math.PI / 2], [D, ROOM.x1, cz, -Math.PI / 2], [W, cx, ROOM.z1, Math.PI]] as [number, number, number, number][]) {
    const n = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)).multiplyScalar(0.001);
    if (z !== ROOM.z0) wall(w, [x, (ROOM.h + DADO) / 2, z], ry, 'wall', ROOM.h - DADO).position.add(n); // the back wall is split round its windows
    wall(w, [x, DADO / 2, z], ry, 'wallDado', DADO).position.add(n);
    const rail = mesh(rbox(w, 0.03, 0.02, 0.006, 2), lib.get('skirting'), [x, DADO, z], { cast: false }); rail.rotation.y = ry; rail.position.add(n.clone().multiplyScalar(10)); g.add(rail);
    const sk = mesh(rbox(w, 0.1, 0.018, 0.004, 1), lib.get('skirting'), [x, 0.05, z], { cast: false }); sk.rotation.y = ry; sk.position.add(n.clone().multiplyScalar(9)); g.add(sk);
  }
  const ceil = mesh(new THREE.PlaneGeometry(W, D), lib.get('ceiling'), [cx, ROOM.h, cz], { cast: false }); ceil.rotation.x = Math.PI / 2; g.add(ceil);
  // Recessed LED panels (0.6 × 1.2 m) in a regular grid.
  const panel = lib.own(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfbfcff, emissiveIntensity: 1.6, roughness: 0.6 })); panel.name = 'led-panel';
  const trim = lib.get('plasticWhite');
  for (const x of [-2.2, 0, 2.2]) for (const z of [-1.2, 0.6, 2.2]) {
    const pm = mesh(new THREE.PlaneGeometry(0.58, 1.18), panel, [x, ROOM.h - 0.004, z], { cast: false, receive: false }); pm.rotation.x = Math.PI / 2; g.add(pm);
    const tm = mesh(rbox(0.64, 0.012, 1.24, 0.004, 1), trim, [x, ROOM.h - 0.002, z], { cast: false, receive: false }); g.add(tm);
  }

  // Back wall: three windows with aluminium frames, a sill, and the daylit view beyond.
  // A school yard, drawn small and enlarged so it is soft, as it looks out of focus behind the bench.
  const small = document.createElement('canvas'); small.width = 384; small.height = 120;
  {
    const c = small.getContext('2d')!;
    const sky = c.createLinearGradient(0, 0, 0, 80); sky.addColorStop(0, '#8fb9dc'); sky.addColorStop(0.7, '#d3e3ee'); sky.addColorStop(1, '#eef1ea'); c.fillStyle = sky; c.fillRect(0, 0, 384, 120);
    const im = c.getImageData(0, 0, 384, 120), d = im.data; const put = (i: number, r: number, g: number, b: number, a: number) => { d[i] += (r - d[i]) * a; d[i + 1] += (g - d[i + 1]) * a; d[i + 2] += (b - d[i + 2]) * a; };
    for (let y = 0; y < 120; y++) for (let x = 0; x < 384; x++) {
      const i = (y * 384 + x) * 4, u = x / 384, v = y / 120;
      put(i, 252, 252, 250, Math.max(0, fbm(u, v * 0.8, 5, 4, 7) - 0.5) * 2.2 * (1 - v)); // cloud
      if (y > 74 - fbm(u, 0.1, 6, 3, 9) * 14) put(i, 142, 164, 150, 0.8); // far hills, pale with distance
      if (x > 244 && x < 352 && y > 60 && y < 100) { const win = (x - 250) % 14 < 7 && y > 66 && y < 78; put(i, win ? 118 : 201, win ? 126 : 190, win ? 134 : 170, 1); } // next building
      const crown = 96 - Math.max(0, fbm(u, 0.3, 14, 3, 12) - 0.22) * 62; // trees: leafy noise, lit from above
      if (y > crown && y < 104) { const leaf = fbm(u, v * 0.32, 90, 3, 15), lit = 0.55 + 0.9 * leaf - (y - crown) / 90; put(i, 88 * lit, 118 * lit, 66 * lit, 0.94); }
      if (y >= 100) { const g = fbm(u, v * 0.32, 60, 2, 19); put(i, 128 + g * 34, 140 + g * 26, 96 + g * 26, 1); } // grass
    }
    c.putImageData(im, 0, 0);
  }
  const view = canvasTexture(1536, 480, (c) => {
    // Smooth enlargement, laid over itself slightly shifted: a cheap lens blur that works in every browser.
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(small, 0, 0, 1536, 480);
    for (let k = 1; k <= 12; k++) { c.globalAlpha = 1 / (k + 1); c.drawImage(small, Math.cos(k * 2.4) * k * 0.9, Math.sin(k * 2.4) * k * 0.9, 1536, 480); }
    c.globalAlpha = 1;
  });
  const outside = mesh(new THREE.PlaneGeometry(9, 2.8), lib.own(new THREE.MeshBasicMaterial({ map: view.tex })), [0, 1.9, ROOM.z0 - 1.2], { cast: false, receive: false, name: 'outside-view' });
  g.add(outside);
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
  }
  // The upper back wall is built in pieces around the window openings, so the view shows through.
  splitBackWall(g, lib, [-2.0, 0, 2.0], winW + 0.1, sill - 0.05, sill + winH + 0.05);

  // Main workbench.
  const b = { x0: o.bench.x0, x1: o.bench.x1, z0: -0.78, z1: 0, y: BENCH_Y };
  const chem = o.fit === 'chemistry';
  workbench(g, lib, b, chem);

  if (p.props) {
    sideBench(g, lib, -2.15, ROOM.z0, 4.6, chem);
    if (!chem) { whiteboard(g, lib, o.board); noticeBoard(g, lib); }
    storage(g, lib);
    clock(g, lib);
    if (!chem) for (const x of [-1.0, -0.35]) stool(g, lib, x, 0.32); // chemistry practicals are done standing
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
  return { bench: b, lights: { key } };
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
  const face = canvasTexture(256, 64, (c) => { c.fillStyle = '#e9e9e4'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#2a2d30'; for (const x of [70, 186]) { c.fillRect(x - 14, 20, 6, 16); c.fillRect(x + 8, 20, 6, 16); c.fillRect(x - 3, 40, 6, 10); } c.fillStyle = '#c0392b'; c.fillRect(124, 24, 8, 16); });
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
  for (const [x, w, c] of [[-0.3, 0.42, 'plasticBlue'], [0.25, 0.42, 'plasticGrey'], [0.25, 0.42, 'plasticBlue']] as const) {
    const y = h + (c === 'plasticBlue' && x > 0 ? 0.1 : 0);
    g.add(mesh(rbox(w, 0.1, 0.3, 0.01, 2), lib.get(c), [x, y + 0.05, z - 0.05]));
  }
  g.add(mesh(rbox(0.3, 0.18, 0.24, 0.01, 2), lib.get('plywood'), [1.4, h + 0.09, z - 0.05]));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 20), lib.get('paper'), [1.32 + (i % 2) * 0.08, h + 0.19, z - 0.09 + Math.floor(i / 2) * 0.08]));
}

/** Chemistry side bench: stock bottles in trays (amber and clear glass, blank labels: no invented
 *  reagent names), a wash bottle and a stack of spare beakers. Decoration only: none is pickable. */
function reagentShelf(g: THREE.Group, lib: MaterialLibrary, z: number, h: number) {
  const amber = lib.own(dress(new THREE.MeshPhysicalMaterial({ color: 0x52260a, roughness: 0.07, transmission: 0, transparent: true, opacity: 0.8, clearcoat: 0.6 }), { glass: { edge: 0.96, tint: 0x8a6a4a } }));
  const clear = lib.get('glassTint');
  const cap = lib.get('plasticDark'), label = lib.get('paper');
  for (const [tx, n] of [[-1.6, 5], [-0.55, 6], [0.6, 5]] as const) {
    g.add(mesh(rbox(0.12 * n + 0.04, 0.03, 0.2, 0.008, 2), lib.get('plasticGrey'), [tx, h + 0.015, z - 0.06]));
    for (let i = 0; i < n; i++) {
      const x = tx - (0.12 * (n - 1)) / 2 + i * 0.12, glassy = (i + n) % 3 === 0;
      const r = 0.038, bh = 0.15 + ((i * 7) % 3) * 0.02;
      g.add(mesh(new THREE.CylinderGeometry(r, r, bh, 24), glassy ? clear : amber, [x, h + 0.03 + bh / 2, z - 0.06]));
      g.add(mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.03, 16), cap, [x, h + 0.03 + bh + 0.015, z - 0.06]));
      g.add(mesh(new THREE.CylinderGeometry(r + 0.0008, r + 0.0008, bh * 0.4, 24, 1, true, -0.9, 1.8), label, [x, h + 0.03 + bh * 0.5, z - 0.06], { cast: false }));
    }
    const s = contactShadow(0.12 * n + 0.1, 0.26, 0.45); s.position.set(tx, h + 0.001, z - 0.06); g.add(s);
  }
  // Wash bottle (white polythene with a bent delivery tube).
  g.add(mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 24), lib.get('plasticWhite'), [1.45, h + 0.08, z - 0.02]));
  const tube = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 8), lib.get('plasticWhite'), [1.47, h + 0.2, z - 0.02]); tube.rotation.z = -0.6; g.add(tube);
  // A stack of spare beakers, upside down to drain.
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 24, 1, true), clear, [1.8 + i * 0.1, h + 0.045, z - 0.08], { cast: false }));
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
    for (const s of [0.55, 1.05, 1.55]) g.add(mesh(rbox(0.44, 0.02, 0.92, 0.004, 1), lib.get('cabinet'), [x - 0.01, s, z], { cast: false }));
    // Boxed kit on the shelves.
    [[0.62, 0.18, 'plasticBlue'], [1.12, 0.22, 'plasticGrey'], [1.62, 0.16, 'plywood'], [0.62, 0.14, 'plasticGrey'], [1.12, 0.12, 'plywood']].forEach(([y, bh, m], i) => {
      g.add(mesh(rbox(0.34, bh as number, 0.28, 0.01, 2), lib.get(m as 'plasticBlue'), [x - 0.03, (y as number) + (bh as number) / 2, z + (i < 3 ? -0.22 : 0.22)], { cast: false }));
    });
    for (const dz of [-0.245, 0.245]) {
      const door = new THREE.Group(); door.position.set(x - 0.245, h / 2 + 0.04, z + dz);
      door.add(mesh(rbox(0.02, h - 0.1, 0.47, 0.005, 2), lib.get('cabinetDoor'), [0, 0, 0], { cast: false }));
      const pane = mesh(new THREE.PlaneGeometry(0.36, 1.3), lib.get('glassTint'), [-0.0115, 0.25, 0], { cast: false, receive: false }); pane.rotation.y = -Math.PI / 2; door.add(pane);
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
