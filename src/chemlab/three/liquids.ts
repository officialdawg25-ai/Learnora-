// What a reaction looks like while the engine says it is happening: bubbles, vapour, a precipitate. How much
// of each comes from the engine (heater power, gas rate, mass formed); only the shapes are drawn here.
import * as THREE from 'three';
import { dress } from '../../science/stage/look';
import { heightForVolume, type ModelInfo, type Profile } from './models';

const rnd = (k: number) => { const x = Math.sin(k * 91.7 + 3.1) * 43758.5453; return x - Math.floor(x); };
const widthAt = (p: Profile, y: number) => { for (let i = 1; i < p.length; i++) if (y <= p[i][1]) { const [a, y0] = p[i - 1], [b, y1] = p[i]; return a + (b - a) * Math.max(0, (y - y0) / Math.max(1e-6, y1 - y0)); } return p[p.length - 1][0]; };

/** Bubbles that form on the bottom (boiling) or on the solid (gas from a reaction), grow, rise and burst. */
export class Bubbles {
  readonly mesh: THREE.InstancedMesh; private t: Float32Array; private readonly n: number; private o = new THREE.Object3D(); private clock = 0;
  constructor(private profile: Profile, private boil: boolean, private vigour: number, private h: number, private source: number) {
    this.n = Math.round(boil ? 16 + vigour * 100 : 24 + Math.sqrt(vigour) * 170);
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 9), dress(new THREE.MeshPhysicalMaterial({ color: 0xf4fbff, transparent: true, opacity: 0.18, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.8, depthWrite: false }), { glass: { edge: 0.85, tint: 0xeef6fa } }), this.n);
    this.mesh.renderOrder = 3; this.mesh.frustumCulled = false; this.mesh.userData.shadow = true; this.t = Float32Array.from({ length: this.n }, (_, k) => rnd(k)); this.step(0);
  }
  step(dt: number) {
    this.clock += dt; const y0 = this.profile[0][1] + 0.001, rise = Math.max(0.004, this.h - y0), speed = this.boil ? 0.16 : 0.075;
    for (let k = 0; k < this.n; k++) {
      const foam = k % 5 === 0, life = foam ? 0.5 + rnd(k + 9) * 0.7 : rise / speed + 0.35 + rnd(k + 2) * 0.7; let p = this.t[k] + dt / life; if (p >= 1) p -= 1; this.t[k] = p; const a = rnd(k + 1) * 6.283 + (foam ? Math.floor(this.clock / life + rnd(k)) * 2.4 : 0), size = (this.boil ? 0.0011 + rnd(k + 4) * 0.0026 * (0.5 + this.vigour) : 0.00045 + rnd(k + 4) * 0.0009);
      let y: number, r: number, s = size;
      if (foam) { r = widthAt(this.profile, this.h) * (this.boil ? 0.86 : 0.95) * Math.sqrt(rnd(k + 6)); y = this.h + size * 0.25; s *= Math.min(1, p * 5) * (p > 0.96 ? 0 : 1); } // collects at the surface, then bursts
      else { const grow = Math.min(1, p / 0.25), up = Math.max(0, (p - 0.25) / 0.75), base = Math.min(this.source, widthAt(this.profile, y0) * 0.9) * Math.sqrt(rnd(k + 6)); y = y0 + size + up * up * (0.4 + 0.6 * up) * (rise - size); r = Math.min(widthAt(this.profile, y) * 0.92 - size, base * (1 + up * 0.25)); s *= grow * (1 + up * 0.35); }
      const w = foam ? 0 : Math.sin(this.clock * 9 + k) * 0.0012; this.o.position.set(Math.cos(a) * r + w, y, Math.sin(a) * r + w * 0.6); this.o.scale.set(s, s * (foam ? 0.7 : 0.88), s); this.o.updateMatrix(); this.mesh.setMatrixAt(k, this.o.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

/** A precipitate: flecks drifting down through the liquid, and what has settled on the bottom. */
export class Flecks {
  readonly group = new THREE.Group(); private mesh: THREE.InstancedMesh; private o = new THREE.Object3D(); private t: Float32Array;
  constructor(private profile: Profile, private h: number, grams: number, rgb: [number, number, number]) {
    const n = Math.round(Math.min(220, 60 + grams * 900)), colour = new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace), mat = dress(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95 }), { grain: { size: 0.0007, bump: 0.0002, rough: 0.05, tone: 0.06 } });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.t = Float32Array.from({ length: n }, (_, k) => rnd(k)); this.group.add(this.mesh);
    // Settled layer: its depth is the volume of a loose sediment of this mass (about 1 g per mL of wet sediment).
    const top = Math.min(h * 0.6, heightForVolume(profile, Math.max(0.05, grams))), y0 = profile[0][1], pts = [new THREE.Vector2(0.0002, y0 + 0.0004)]; for (let i = 0; i <= 8; i++) { const y = y0 + ((top - y0) * i) / 8; pts.push(new THREE.Vector2(widthAt(profile, y) * 0.955, y)); } pts.push(new THREE.Vector2(0.0002, top + 0.0004));
    if (top > y0 + 0.0004) { const bed = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), mat); bed.renderOrder = 1; this.group.add(bed); } this.step(0);
  }
  step(dt: number) {
    const y0 = this.profile[0][1]; for (let k = 0; k < this.t.length; k++) { const p = (this.t[k] + (dt * 0.006) / Math.max(0.01, this.h)) % 1; this.t[k] = p; const y = y0 + (1 - p) * (this.h - y0 - 0.001), r = widthAt(this.profile, y) * 0.9 * Math.sqrt(rnd(k + 3)), a = rnd(k + 1) * 6.283 + p * 2, s = 0.00035 + rnd(k + 5) * 0.0006; this.o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); this.o.scale.set(s * 1.3, s, s); this.o.rotation.set(p * 9 + k, k, 0); this.o.updateMatrix(); this.mesh.setMatrixAt(k, this.o.matrix); } this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}

/** Condensed water above a boiling vessel; more of it the harder it boils. */
export class Steam {
  readonly group = new THREE.Group(); private top: number; private r: number; vigour = 1;
  constructor(info: ModelInfo, tex: THREE.Texture) {
    this.top = info.topY; this.r = info.profile?.[info.profile.length - 1][0] ?? 0.02;
    for (let k = 0; k < 20; k++) { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, rotation: k * 1.3 })); p.renderOrder = 4; p.userData.shadow = true; p.userData.p = k / 20; this.group.add(p); } this.step(0);
  }
  step(dt: number) {
    const { top, r, vigour: v } = this;
    this.group.children.forEach((o, k) => {
      const m = o as THREE.Sprite, p = m.userData.p = (m.userData.p + (dt * (0.5 + v * 0.5)) / 2.4) % 1; m.visible = k < 6 + v * 14; const curl = Math.sin(k * 2.1 + p * 4.2) * p;
      m.position.set(Math.sin(k * 2.4) * r * 0.55 + curl * r * 0.9, top - 0.014 + p * (0.1 + v * 0.13), Math.cos(k * 2.4) * r * 0.45 + Math.cos(k + p * 3) * p * r * 0.5); m.scale.setScalar(r * (0.9 + p * 2.6)); m.material.rotation = k * 1.3 + p * 1.2; m.material.opacity = Math.sin((Math.min(1, p * 4) * Math.PI) / 2) * (1 - p) ** 1.4 * (0.16 + 0.2 * v);
    });
  }
  dispose() { for (const c of this.group.children) (c as THREE.Sprite).material.dispose(); }
}
