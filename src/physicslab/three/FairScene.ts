// The shared bench of the fair-test practicals. A practical describes its apparatus once and how it looks for a
// given engine state; everything shown comes from that state. `k` runs from 0 to 1 while a measurement is being
// taken (it is 1 at once when reduced motion is asked for), so a run can be seen to happen.

import * as THREE from 'three';
import { buildModel, heightForVolume, liquidGeometry, type ModelInfo } from '../../chemlab/three/models';
import type { StockLabel } from '../../chemlab/three/stock';
import { contactShadow } from '../../science/stage/geometry';
import type { Lcd } from '../../science/stage/objects/parts';
import type { FState } from '../engine/fair';
import type { SceneCtor } from '../learning/experiment';
import { BENCH, PhysicsRoomScene, type Apparatus3d } from './room';

export const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The path of a lead or hose: a smooth curve that lies on the bench and never sinks into it. */
export class BenchCurve extends THREE.CatmullRomCurve3 {
  constructor(pts: THREE.Vector3[], private r: number) { super(pts, false, 'centripetal'); }
  getPoint(t: number, o = new THREE.Vector3()) { super.getPoint(t, o); if (this.r) o.y = Math.max(o.y, BENCH + this.r); return o; }
}
/** Makes a printed square into a round dial face. */
export const round = <T extends THREE.Mesh>(m: T): T => { const w = (m.geometry as THREE.PlaneGeometry).parameters.width; m.geometry.dispose(); m.geometry = new THREE.CircleGeometry(w / 2, 64); return m; };
/** A glass vessel whose contents can change volume, colour and clearness. */
export interface Vessel { info: ModelInfo; fill(ml: number, colour: number, opacity?: number): void }
export interface Tools {
  lib: PhysicsRoomScene['lib']; steel: THREE.Material; mat(c: number, r?: number, m?: number): THREE.MeshStandardMaterial;
  put<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T;
  /** Apparatus the learner can choose. `run` offers the practical's own measurement on its card. */
  piece(id: string, name: string, category: string, purpose: string, summary: (s: FState) => string, parts: THREE.Object3D[], run?: string): void;
  vessel(kind: string, x: number, y: number, z: number, stock?: StockLabel): Vessel; model(kind: string, x: number, y: number, z: number, stock?: StockLabel): ModelInfo;
  screen(x: number, z: number, title: string, w?: number): Lcd; canvas(w: number, h: number): { tex: THREE.CanvasTexture; g: CanvasRenderingContext2D }; /** A soft shadow where something stands; with `of`, only while that thing is there. */ shade(x: number, z: number, w: number, d: number, of?: THREE.Object3D): void;
}
export type Look = (s: FState, k: number, now: number) => void;
export interface FairView { chalk: [string, ...string[]]; target: [number, number, number]; dist: number; lift?: number; fov?: number; /** Seconds a run takes to be shown. */ dur?: number; /** Moves all the time (unless reduced motion is asked for). */ live?: boolean }

export function fairScene(view: FairView, build: (t: Tools) => Look): SceneCtor<FState> {
  return class extends PhysicsRoomScene {
    private s: FState | null = null; private runs = 0; private from = -1e9; private draw: Look; private marks: [number, number, number, number][] = []; private moving = false;
    constructor(host: HTMLElement, lost: () => void) {
      super(host, lost, view.chalk); const scene = this.scene;
      const put = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, BENCH + y, z); scene.add(o); return o; };
      const model = (kind: string, x: number, y: number, z: number, stock?: StockLabel) => { const m = buildModel(kind, stock); put(m.group, x, y, z); return m; };
      this.draw = build({
        lib: this.lib, steel: this.steel(), mat: (c, r, m) => this.mat(c, r, m), put, model, canvas: (w, h) => this.canvas(w, h), screen: (x, z, title, w) => this.readout(x, z, title, w), shade: (x, z, w, d, of) => { if (!of) { this.marks.push([x, z, w, d]); return; } const c = contactShadow(w, d, 0.35); c.position.set(x - of.position.x, BENCH + 0.0008 - of.position.y, z - of.position.z); of.add(c); },
        piece: (id, name, category, purpose, summary, parts, run) => { const a: Apparatus3d = { id, name, category, purpose, summary: () => (this.s ? summary(this.s) : ''), parts, ...(run ? { actions: () => [{ id: 'measure', label: run, primary: true }] } : {}) }; this.apparatus(a); },
        vessel: (kind, x, y, z, stock) => { const info = model(kind, x, y, z, stock), m = new THREE.MeshPhysicalMaterial({ transparent: true, roughness: 0.08, depthWrite: false, side: THREE.DoubleSide }), body = new THREE.Mesh(new THREE.BufferGeometry(), m); body.renderOrder = 1; info.group.add(body); let was = -1;
          // start() gives a chosen piece its own materials, so the colour is always set on the one in use.
          return { info, fill: (ml, colour, opacity = 0.35) => { const q = body.material as THREE.MeshPhysicalMaterial; q.color.setHex(colour); q.opacity = opacity; if (Math.abs(ml - was) < 0.05 || !info.profile) return; was = ml; const g = ml > 0 ? liquidGeometry(info.profile, heightForVolume(info.profile, ml)) : null; body.visible = !!g; if (g) { body.geometry.dispose(); body.geometry = g; } } }; },
      });
      this.start();
    }
    protected view(tall: boolean) { return { target: V3(view.target[0], BENCH + view.target[1], view.target[2]), dist: view.dist * (tall ? 1.18 : 1), fov: tall ? 60 : view.fov ?? 44, lift: (view.lift ?? 0.3) * (tall ? 1.3 : 1) }; }
    protected footprints() { return this.marks; }
    private k(now: number) { return this.reducedMotion || !view.dur ? 1 : Math.max(0, Math.min(1, (now - this.from) / 1000 / view.dur)); }
    setState(s: FState) { if (this.s && s.runs > this.runs) this.from = performance.now(); this.runs = s.runs; this.s = s; const now = performance.now(); this.draw(s, this.k(now), now); this.moving = true; this.refreshSelection(); this.wake(); }
    protected animate(now: number) { if (!this.s) return false; const k = this.k(now), on = k < 1 || (!!view.live && !this.reducedMotion); if (on || this.moving) { this.draw(this.s, k, now); this.moving = on; } return on; }
  } as unknown as SceneCtor<FState>;
}
export { contactShadow };
