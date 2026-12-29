// PL-04 apparatus in the shared PhysicsLab room: an optical bench with a metre rule, an illuminated
// cross-wire object at the 0 cm mark, a converging lens in a holder and a white screen. The picture on
// the screen uses the engine's own blur patch (blurMm) and magnification; two principal rays are drawn
// from the tip of the object through the lens and stop at the screen, as real light would.

import * as THREE from 'three';
import { APERTURE_CM, blurMm, imageDistance, type LensState } from '../engine/lens';
import { BENCH, PhysicsRoomScene } from './room';

const Z = -0.35; const AXIS = BENCH + 0.15; const X0 = -0.5; // 0 cm mark
const cmX = (cm: number) => X0 + cm / 100;
const OBJ_HALF_CM = 1.5;
const SCREEN_W_CM = 14;

export class LensScene extends PhysicsRoomScene {
  private lens = new THREE.Group(); private screen = new THREE.Group();
  private img: { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D };
  private rays: THREE.Line[] = [];
  private state: LensState | null = null;

  constructor(host: HTMLElement, onContextLost: () => void) {
    super(host, onContextLost, ['1/f = 1/u + 1/v', 'uv = f (u + v)', 'f = gradient of uv against (u + v)']);
    const s = this.scene; const steel = this.steel();
    const a1 = this.count;
    // Bench rail and a horizontal metre rule along it.
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.02, 0.05), steel); rail.position.set(0, BENCH + 0.01, Z); s.add(rail);
    const rc = this.canvas(2048, 64); rc.g.fillStyle = '#f1e3b8'; rc.g.fillRect(0, 0, 2048, 64); rc.g.fillStyle = '#1d2430'; rc.g.font = 'bold 24px Arial';
    for (let mm = 0; mm <= 1000; mm += 10) { const x = (mm / 1000) * 2040 + 4; const big = mm % 100 === 0; rc.g.fillRect(x - 1, 0, 2, big ? 34 : mm % 50 === 0 ? 24 : 14); if (big) rc.g.fillText(String(mm / 10), x + 4, 58); }
    const face = this.mat(0xe4d3a2);
    const rule = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.004, 0.028), [face, face, new THREE.MeshStandardMaterial({ map: rc.tex, roughness: 0.7 }), face, face, face]);
    rule.position.set(0, BENCH + 0.022, Z + 0.035); s.add(rule);
    this.apparatus({ id: 'rail', name: 'Optical bench and metre rule', category: 'Measuring', purpose: 'Positions of the lamp, lens and screen are read from the rule.', summary: () => 'The illuminated object sits at the 0 cm mark.', parts: this.since(a1) });
    const a2 = this.count;
    // Illuminated object: a lamp box with a cross-wire at the 0 cm mark.
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.12, 0.09), this.mat(0x2b2f33, 0.5)); box.position.set(cmX(0) - 0.045, BENCH + 0.08 + 0.02, Z); s.add(box);
    const oc = this.canvas(128, 128); oc.g.fillStyle = '#fff6d8'; oc.g.fillRect(0, 0, 128, 128); oc.g.strokeStyle = '#1b1b1b'; oc.g.lineWidth = 6; oc.g.beginPath(); oc.g.moveTo(64, 14); oc.g.lineTo(64, 114); oc.g.moveTo(14, 64); oc.g.lineTo(114, 64); oc.g.stroke();
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.04), new THREE.MeshBasicMaterial({ map: oc.tex })); glow.rotation.y = Math.PI / 2; glow.position.set(cmX(0) + 0.0005, AXIS, Z); s.add(glow);
    this.apparatus({ id: 'object', name: 'Illuminated object', category: 'Light source', purpose: 'A lit cross-wire whose image the lens forms.', summary: () => 'Fixed at 0 cm.', parts: this.since(a2) });
    const a3 = this.count;
    // Lens in a holder (a thin glass disc, axis along the bench).
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(APERTURE_CM / 200, APERTURE_CM / 200, 0.006, 40), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0.02, thickness: 0.006, ior: 1.5, transparent: true, opacity: 0.6 }));
    glass.rotation.z = Math.PI / 2; this.lens.add(glass);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(APERTURE_CM / 200 + 0.003, 0.003, 8, 40), this.mat(0x30343a, 0.4, 0.6)); ring.rotation.y = Math.PI / 2; this.lens.add(ring);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, AXIS - BENCH - 0.04, 10), steel); post.position.y = -(AXIS - BENCH) / 2 - 0.01; this.lens.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 0.06), this.mat(0x2d3a4a, 0.5, 0.3)); foot.position.y = -(AXIS - BENCH) + 0.026; this.lens.add(foot);
    s.add(this.lens);
    this.apparatus({ id: 'lens', name: 'Converging lens', category: 'Optics', purpose: 'Brings light from the object to a focus.', summary: () => this.state?.lensCm == null ? 'Not yet on the bench.' : 'In its holder on the bench.', parts: this.since(a3) });
    const a4 = this.count;
    // White screen with the image on it.
    this.img = this.canvas(512, 400);
    const sc = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN_W_CM / 100, (SCREEN_W_CM / 100) * (400 / 512)), new THREE.MeshBasicMaterial({ map: this.img.tex })); sc.rotation.y = -Math.PI / 2; this.screen.add(sc);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.004, (SCREEN_W_CM / 100) * (400 / 512) + 0.01, SCREEN_W_CM / 100 + 0.01), this.mat(0x30343a, 0.6)); back.position.x = 0.003; this.screen.add(back);
    const spost = post.clone(); this.screen.add(spost); const sfoot = foot.clone(); this.screen.add(sfoot);
    // Turned partly towards the viewer, as a learner angles the screen to see the image.
    this.screen.rotation.y = 0.55; s.add(this.screen);
    this.apparatus({ id: 'screen', name: 'Screen', category: 'Optics', purpose: 'Catches the image. Move it until the image is sharp.', summary: () => this.state?.screenCm == null ? 'Not yet on the bench.' : 'On the bench.', parts: this.since(a4) });
    const rayMat = new THREE.LineBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 2; i++) { const l = new THREE.Line(new THREE.BufferGeometry(), rayMat); l.visible = false; s.add(l); this.rays.push(l); }
    this.start();
  }

  protected view(portrait: boolean) { return { target: new THREE.Vector3(-0.06, AXIS - 0.03, Z), dist: portrait ? 1.3 : 1.45, fov: portrait ? 62 : 46, lift: portrait ? 0.4 : 0.32 }; }

  setState(s: LensState) {
    this.state = s;
    this.lens.visible = s.lensCm !== null; if (s.lensCm !== null) this.lens.position.set(cmX(s.lensCm), AXIS, Z);
    this.screen.visible = s.screenCm !== null; if (s.screenCm !== null) this.screen.position.set(cmX(s.screenCm), AXIS, Z);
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
    this.rays[0].geometry.dispose(); this.rays[0].geometry = new THREE.BufferGeometry().setFromPoints([at(0, h), at(end, clip(yC(end)))]);
    this.rays[1].geometry.dispose(); this.rays[1].geometry = new THREE.BufferGeometry().setFromPoints([at(0, h), at(L, h), at(end, clip(yP(end)))]);
    this.rays.forEach((r) => { r.visible = true; });
  }
}
