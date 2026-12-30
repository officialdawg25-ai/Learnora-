// PL-04 apparatus in the shared PhysicsLab room: an optical bench with a metre rule, an illuminated
// cross-wire object at the 0 cm mark, a converging lens in a holder and a white screen. The picture on
// the screen uses the engine's own blur patch (blurMm) and magnification; two principal rays are drawn
// from the tip of the object through the lens and stop at the screen, as real light would.

import * as THREE from 'three';
import { APERTURE_CM, BENCH_CM, blurMm, imageDistance, type LensState } from '../engine/lens';
import { mesh, rbox, stretch, unitCylinder } from '../../science/stage/geometry';
import { dress } from '../../science/stage/look';
import { metal, plastic } from '../../science/stage/objects/parts';
import { lampCase } from '../../science/stage/objects/stands';
import { BENCH, PhysicsRoomScene } from './room';

const Z = -0.35; const AXIS = BENCH + 0.15; const X0 = -0.5; // 0 cm mark
const cmX = (cm: number) => X0 + cm / 100;
const OBJ_HALF_CM = 1.5;
const SCREEN_W_CM = 14;

export class LensScene extends PhysicsRoomScene {
  private lens = new THREE.Group(); private screen = new THREE.Group();
  private img: { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };
  private rays: THREE.Mesh[] = [];
  private state: LensState | null = null; private foot = new THREE.Group();

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['1/f = 1/u + 1/v', 'uv = f (u + v)', 'f = gradient of uv against (u + v)']);
    const s = this.scene; const alu = metal(0xaeb4b9, 0.36), post0 = this.steel();
    // Every holder: a saddle that slides on the rail with a clamp screw, and a steel post up to its part.
    const holder = (drop: number) => { const g = new THREE.Group(), y = -(AXIS - BENCH); g.add(mesh(rbox(0.036, 0.022, 0.066, 0.004, 3), plastic(0x23364a, 0.45), [0, y + 0.032, 0])); const k = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 20), plastic(0x17191b), [0, y + 0.032, 0.039]); k.rotation.x = Math.PI / 2; g.add(k); const h = drop - 0.043; g.add(mesh(new THREE.CylinderGeometry(0.0042, 0.0042, h, 18), post0, [0, y + 0.043 + h / 2, 0])); g.add(mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.01, 20), plastic(0x23364a, 0.45), [0, y + 0.048, 0])); return g; };
    const a1 = this.count;
    // Bench rail and a horizontal metre rule along it.
    const rail = new THREE.Group(); rail.add(mesh(rbox(1.12, 0.012, 0.062, 0.002, 2), alu, [0, 0.006, 0])); for (const z of [-0.019, 0.019]) rail.add(mesh(rbox(1.12, 0.01, 0.012, 0.002, 2), alu, [0, 0.0165, z])); for (const x of [-0.561, 0.561]) rail.add(mesh(rbox(0.004, 0.024, 0.066, 0.0015, 2), plastic(0x23282c), [x, 0.012, 0])); rail.position.set(0, BENCH, Z); s.add(rail);
    const rc = this.canvas(4096, 128); rc.tex.anisotropy = 8; rc.g.scale(2, 2); rc.g.fillStyle = '#eed9a0'; rc.g.fillRect(0, 0, 2048, 64); rc.g.fillStyle = '#1d2430'; rc.g.font = 'bold 24px Arial';
    for (let mm = 0; mm <= 1000; mm++) if (mm % 10) rc.g.fillRect((mm / 1000) * 2040 + 3.6, 0, 0.8, mm % 5 ? 8 : 12);
    for (let mm = 0; mm <= 1000; mm += 10) { const x = (mm / 1000) * 2040 + 4; const big = mm % 100 === 0; rc.g.fillRect(x - 1, 0, 2, big ? 34 : mm % 50 === 0 ? 24 : 14); if (big) rc.g.fillText(String(mm / 10), x + 4, 58); }
    const face = this.mat(0xe4d3a2);
    const rule = new THREE.Mesh(new THREE.BoxGeometry(1.004, 0.004, 0.03), [face, face, new THREE.MeshStandardMaterial({ map: rc.tex, roughness: 0.7 }), face, face, face]);
    rule.position.set(0, BENCH + 0.0022, Z + 0.05); s.add(rule);
    this.apparatus({ id: 'rail', name: 'Optical bench and metre rule', category: 'Measuring', purpose: 'Positions of the lamp, lens and screen are read from the rule.', summary: () => 'The illuminated object sits at the 0 cm mark.', parts: this.since(a1) });
    const a2 = this.count;
    // Illuminated object: a lamp box with a cross-wire at the 0 cm mark.
    const box = lampCase(this.lib, 0.09, 0.1, 0.086); box.position.set(cmX(0) - 0.046, AXIS, Z); s.add(box); const lp = holder(AXIS - BENCH - 0.05); lp.position.set(cmX(0) - 0.046, AXIS, Z); s.add(lp);
    const frame = mesh(new THREE.TorusGeometry(0.0275, 0.0035, 10, 4), plastic(0x14181b), [cmX(0) - 0.0005, AXIS, Z]); frame.rotation.set(Math.PI / 4, Math.PI / 2, 0, 'YXZ'); s.add(frame);
    const oc = this.canvas(128, 128); oc.g.fillStyle = '#fff6d8'; oc.g.fillRect(0, 0, 128, 128); oc.g.strokeStyle = '#1b1b1b'; oc.g.lineWidth = 6; oc.g.beginPath(); oc.g.moveTo(64, 14); oc.g.lineTo(64, 114); oc.g.moveTo(14, 64); oc.g.lineTo(114, 64); oc.g.stroke();
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.04), new THREE.MeshBasicMaterial({ map: oc.tex })); glow.rotation.y = Math.PI / 2; glow.position.set(cmX(0) + 0.0005, AXIS, Z); s.add(glow);
    this.apparatus({ id: 'object', name: 'Illuminated object', category: 'Light source', purpose: 'A lit cross-wire whose image the lens forms.', summary: () => 'Fixed at 0 cm.', parts: this.since(a2) });
    const a3 = this.count;
    // Lens in a holder (a thin glass disc, axis along the bench).
    const R = APERTURE_CM / 200, prof: THREE.Vector2[] = []; for (let i = 0; i <= 20; i++) prof.push(new THREE.Vector2(Math.max(0.0001, (R * i) / 20), -0.0012 - 0.0052 * (1 - (i / 20) ** 2))); for (let i = 20; i >= 0; i--) prof.push(new THREE.Vector2(Math.max(0.0001, (R * i) / 20), 0.0012 + 0.0052 * (1 - (i / 20) ** 2))); // both faces curve outwards
    const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), dress(new THREE.MeshPhysicalMaterial({ color: 0xe4f1f6, roughness: 0.02, transparent: true, opacity: 0.2, depthWrite: false, clearcoat: 1 }), { glass: { edge: 0.65, tint: 0x86a7b4 } }));
    glass.rotation.z = Math.PI / 2; this.lens.add(glass);
    const ring = mesh(new THREE.TorusGeometry(R + 0.0032, 0.0036, 14, 64), plastic(0x1d2226, 0.4)); ring.rotation.y = Math.PI / 2; this.lens.add(ring); this.lens.add(holder(AXIS - BENCH - R - 0.005));
    s.add(this.lens);
    this.apparatus({ id: 'lens', name: 'Converging lens', category: 'Optics', purpose: 'Brings light from the object to a focus.', summary: () => this.state?.lensCm == null ? 'Not yet on the bench.' : 'In its holder on the bench.', actions: () => [{ id: 'lens', label: this.state?.lensCm == null ? 'Place it on the bench…' : 'Set its position…', primary: this.state?.lensCm == null }], gesture: 'Drag it along the bench', parts: this.since(a3) });
    const a4 = this.count;
    // White screen with the image on it.
    this.img = this.canvas(512, 400);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W_CM / 100, (SCREEN_W_CM / 100) * (400 / 512)), new THREE.MeshBasicMaterial({ map: this.img.tex })); sc.position.x = -0.0026; sc.rotation.y = -Math.PI / 2; this.screen.add(sc);
    this.screen.add(mesh(rbox(0.005, (SCREEN_W_CM / 100) * (400 / 512) + 0.01, SCREEN_W_CM / 100 + 0.01, 0.002, 2), plastic(0xe6e8e8, 0.6)));
    this.foot.add(holder(AXIS - BENCH - 0.055)); s.add(this.foot);
    // Turned partly towards the viewer, as a learner angles the screen to see the image.
    this.screen.rotation.y = 0.55; s.add(this.screen);
    this.apparatus({ id: 'screen', name: 'Screen', category: 'Optics', purpose: 'Catches the image. Move it until the image is sharp.', summary: () => this.state?.screenCm == null ? 'Not yet on the bench.' : 'On the bench.', actions: () => this.state?.lensCm == null ? [] : [{ id: 'screen', label: this.state.screenCm == null ? 'Place it on the bench…' : 'Set its position…', primary: this.state.screenCm == null }], gesture: 'Drag it along the bench', parts: this.since(a4) });
    const rayMat = new THREE.MeshBasicMaterial({ color: 0xffc23a, transparent: true, opacity: 0.8, depthWrite: false });
    for (let i = 0; i < 3; i++) { const l = mesh(unitCylinder(8), rayMat, undefined, { cast: false, receive: false }); l.visible = false; s.add(l); this.rays.push(l); }
    // Slide a holder along the rail; the position under the pointer is read from the rule, to 0.5 cm.
    const on = new THREE.Plane(new THREE.Vector3(0, 0, 1), -Z), along = (grab: THREE.Ray) => { const p = grab.intersectPlane(on, new THREE.Vector3()); return p ? (p.x - X0) * 100 : null; };
    const slide = (id: 'lens' | 'screen', label: string, min: number, max: number, o: () => THREE.Object3D, cm: () => number | null) => this.controls.add({ id, kind: 'slide', label, size: 0.06, min, max, step: 0.5, at: () => o().position.clone(), ready: () => cm() !== null, value: () => cm() ?? min, along, format: (v) => `${v.toFixed(1)} cm`, commit: (v) => this.ui?.act(id, v),
      show: (v) => { o().position.x = cmX(v); if (id === 'screen') this.foot.position.x = cmX(v); const moved = v !== cm(); for (const r of this.rays) r.visible = !moved; if (!moved) this.drawRays(); } });
    slide('lens', 'Lens', 5, 90, () => this.lens, () => this.state?.lensCm ?? null); slide('screen', 'Screen', 6, BENCH_CM, () => this.screen, () => this.state?.screenCm ?? null);
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.06, AXIS - 0.03, Z), dist: portrait ? 1.3 : 1.45, fov: portrait ? 62 : 46, lift: portrait ? 0.4 : 0.32 }; }

  setState(s: LensState) {
    this.state = s;
    this.lens.visible = s.lensCm !== null; if (s.lensCm !== null) this.lens.position.set(cmX(s.lensCm), AXIS, Z);
    this.screen.visible = this.foot.visible = s.screenCm !== null; if (s.screenCm !== null) { this.screen.position.set(cmX(s.screenCm), AXIS, Z); this.foot.position.copy(this.screen.position); }
    this.drawImage(); this.drawRays(); this.refreshSelection(); this.wake();
  }

  private drawImage() {
    const s = this.state; const g = this.img.g; if (!s) return;
    g.filter = 'none'; g.fillStyle = '#f4f4f0'; g.fillRect(0, 0, 512, 400);
    const v = imageDistance(s); const b = blurMm(s);
    if (s.lensCm === null || s.screenCm === null) { this.img.tex.needsUpdate = true; return; }
    const pxPerCm = 512 / SCREEN_W_CM;
    if (v === null || !Number.isFinite(b) || b > 8) {
      const grad = g.createRadialGradient(256, 200, 10, 256, 200, 170); grad.addColorStop(0, 'rgba(255,236,170,0.75)'); grad.addColorStop(1, 'rgba(255,236,170,0)'); g.fillStyle = grad; g.fillRect(0, 0, 512, 400);
    } else {
      const m = v / s.lensCm; const half = OBJ_HALF_CM * m * pxPerCm; const blurPx = (b / 10) * pxPerCm;
      g.fillStyle = 'rgba(255,240,190,0.9)'; g.fillRect(256 - half * 1.25, 200 - half * 1.25, half * 2.5, half * 2.5);
      if ('filter' in g) g.filter = `blur(${Math.max(0, blurPx / 2).toFixed(1)}px)`;
      g.strokeStyle = 'rgba(30,30,30,0.9)'; g.lineWidth = Math.max(2, 3 * m + (('filter' in g) ? 0 : blurPx)); g.beginPath();
      g.moveTo(256, 200 - half); g.lineTo(256, 200 + half); g.moveTo(256 - half, 200); g.lineTo(256 + half, 200); g.stroke();
      g.filter = 'none';
    }
    this.img.tex.needsUpdate = true;
  }

  /** Two principal rays from the tip of the object, ending at the screen (or the end of the bench). */
  private drawRays() {
    const s = this.state; if (!s || s.lensCm === null) { this.rays.forEach((r) => { r.visible = false; }); return; }
    const end = s.screenCm ?? 100; const L = s.lensCm; const h = OBJ_HALF_CM;
    const at = (cm: number, y: number) => new THREE.Vector3(cmX(cm), AXIS + y / 100, Z);
    // Through the centre: straight line, slope −h/L.
    const yC = (x: number) => h - (h / L) * x;
    // Parallel to the axis, then through the far focal point.
    const yP = (x: number) => (x <= L ? h : h - (h / s.f) * (x - L));
    const clip = (y: number) => Math.max(-6, Math.min(6, y));
    const beam = (k: number, a: THREE.Vector3, b: THREE.Vector3) => { stretch(this.rays[k], a, b, 0.0007); this.rays[k].visible = true; };
    beam(0, at(0, h), at(end, clip(yC(end)))); beam(1, at(0, h), at(Math.min(L, end), h)); if (end > L) beam(2, at(L, h), at(end, clip(yP(end)))); else this.rays[2].visible = false;
  }
}
