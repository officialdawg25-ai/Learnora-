// The stage camera: an orbit around a focus point with critically damped motion, limits that keep
// the bench in view (never under the floor, never through a wall), and focus transitions when the
// learner inspects an object. With reduced motion every change is an immediate cut.

import * as THREE from 'three';

export interface View { target: THREE.Vector3; dist: number; az: number; el: number }
export interface RigLimits { minDist: number; maxDist: number; minEl: number; maxEl: number; minAz: number; maxAz: number }

export class CameraRig {
  readonly goal: View; private now: View;
  /** Set to go straight to the next goal (the view was elsewhere, and changes over by itself). */
  jump = false;
  private homeView: View;
  /** True while the camera looks at the whole bench, not closely at one thing. */
  get home() { return this.goal.target.distanceTo(this.homeView.target) < 0.02; }
  constructor(readonly camera: THREE.PerspectiveCamera, start: View, public limits: RigLimits, private reduced: boolean) {
    this.homeView = clone(start); this.goal = clone(start); this.now = clone(start); this.apply();
  }
  setHome(v: View, jump = false) { this.homeView = clone(v); if (jump) { Object.assign(this.goal, clone(v)); Object.assign(this.now, clone(v)); this.apply(); } }
  orbit(dAz: number, dEl: number) { this.goal.az = clampN(this.goal.az + dAz, this.limits.minAz, this.limits.maxAz); this.goal.el = clampN(this.goal.el + dEl, this.limits.minEl, this.limits.maxEl); if (this.reduced) this.snap(); }
  zoom(factor: number) { this.goal.dist = clampN(this.goal.dist * factor, this.limits.minDist, this.limits.maxDist); if (this.reduced) this.snap(); }
  /** Moves the focus to a point, standing `dist` back (keeps the current direction unless given). */
  focus(target: THREE.Vector3, dist: number, dir?: { az?: number; el?: number }) {
    this.goal.target.copy(target); this.goal.dist = clampN(dist, this.limits.minDist, this.limits.maxDist);
    if (dir?.az !== undefined) this.goal.az = clampN(dir.az, this.limits.minAz, this.limits.maxAz);
    if (dir?.el !== undefined) this.goal.el = clampN(dir.el, this.limits.minEl, this.limits.maxEl);
    if (this.reduced) this.snap();
  }
  reset() { Object.assign(this.goal, clone(this.homeView)); if (this.reduced) this.snap(); }
  /** Advances the damped motion; returns true while the camera is still moving. */
  /** True once the camera has reached where it was asked to go. */
  atRest() { const n = this.now, g = this.goal; return n.target.distanceTo(g.target) <= 1e-4 && Math.abs(g.dist - n.dist) <= 1e-4 && Math.abs(g.az - n.az) <= 1e-4 && Math.abs(g.el - n.el) <= 1e-4; }
  update(dt: number): boolean {
    const k = this.jump ? 1 : 1 - Math.exp(-dt * 7.5); this.jump = false;
    const n = this.now, g = this.goal;
    n.target.lerp(g.target, k); n.dist += (g.dist - n.dist) * k; n.az += (g.az - n.az) * k; n.el += (g.el - n.el) * k;
    this.apply();
    const moving = n.target.distanceTo(g.target) > 1e-4 || Math.abs(g.dist - n.dist) > 1e-4 || Math.abs(g.az - n.az) > 1e-4 || Math.abs(g.el - n.el) > 1e-4;
    if (!moving) { n.target.copy(g.target); n.dist = g.dist; n.az = g.az; n.el = g.el; }
    return moving;
  }
  private snap() { Object.assign(this.now, clone(this.goal)); this.apply(); }
  private apply() {
    const { target, dist, az, el } = this.now;
    this.camera.position.set(target.x + Math.sin(az) * Math.cos(el) * dist, target.y + Math.sin(el) * dist, target.z + Math.cos(az) * Math.cos(el) * dist);
    this.camera.lookAt(target);
  }
  get view(): View { return clone(this.now); }
}

const clone = (v: View): View => ({ target: v.target.clone(), dist: v.dist, az: v.az, el: v.el });
const clampN = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
