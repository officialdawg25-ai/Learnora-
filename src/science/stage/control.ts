// Controls the learner works by hand on any device: turn a knob, slide a holder, press a button. Dragging
// right or up raises a turned control, left or down lowers it, with a mouse, a finger or a pen alike.
// While it moves, the control turns under the hand and a bubble shows the setting; letting go asks the lab
// for that setting through the same action as the buttons, so the engine still decides what happens.

import * as THREE from 'three';

export interface Control {
  id: string;
  /** What is held; its position is where the hand goes. */
  at: () => THREE.Vector3;
  kind: 'turn' | 'slide' | 'press';
  /** Said beside the value, e.g. "Heat". */
  label: string;
  min: number; max: number; step: number;
  /** The setting now (from the engine). */
  value: () => number;
  /** Shows a setting on the model while it is being moved; nothing has been set yet. */
  show?: (v: number) => void;
  format?: (v: number) => string;
  /** Slide: the setting at a point under the pointer. */
  along?: (ray: THREE.Ray) => number | null;
  /** The learner let go (or pressed): ask for this setting. */
  commit: (v: number) => void;
  /** False while it cannot be used. */
  ready?: () => boolean;
  /** Rough size of the part held, in metres. */
  size?: number;
}
export const snap = (c: Pick<Control, 'min' | 'max' | 'step'>, v: number) => { const s = Math.round((Math.max(c.min, Math.min(c.max, v)) - c.min) / c.step) * c.step + c.min; return Math.max(c.min, Math.min(c.max, Number(s.toFixed(4)))); };
/** Pixels of travel for the whole range of a turned control: short enough for a phone, long enough to be exact. */
export const travel = (c: Pick<Control, 'min' | 'max' | 'step'>) => Math.max(150, Math.min(320, ((c.max - c.min) / c.step) * 26));

export class Controls {
  private list: Control[] = []; private bubble: HTMLDivElement;
  held: Control | null = null; private x0 = 0; private y0 = 0; private v0 = 0; private v = 0; private moved = false;
  constructor(private host: HTMLElement, private canvas: HTMLElement, private camera: THREE.Camera) {
    this.bubble = document.createElement('div'); this.bubble.className = 'stage-turn'; this.bubble.hidden = true; host.appendChild(this.bubble);
  }
  add(...c: Control[]) { this.list.push(...c); }
  set(c: Control[]) { this.list = c; }
  get(id: string) { return this.list.find((c) => c.id === id); }
  /** Where a control is on the page, or null when it is behind the view. */
  screen(c: Control) { const p = c.at().project(this.camera); if (p.z > 1) return null; const r = this.canvas.getBoundingClientRect(); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, w: r.height }; }
  /** The control under a page point: nearest within its own size on screen, or a finger's width. */
  under(x: number, y: number, touch: boolean): Control | null {
    let best: Control | null = null, bd = Infinity;
    for (const c of this.list) {
      if (c.ready && !c.ready()) continue; const s = this.screen(c); if (!s) continue;
      const cam = this.camera as THREE.PerspectiveCamera, dist = c.at().distanceTo(cam.getWorldPosition(new THREE.Vector3())), px = (((c.size ?? 0.018) / dist) * s.w) / (2 * Math.tan((cam.fov * Math.PI) / 360));
      const d = Math.hypot(x - s.x, y - s.y), reach = Math.max(px * 1.25, !touch ? 12 : c.kind === 'press' ? 15 : 24); // a press acts at once, so it needs the closer aim
      if (d <= reach && d < bd) { best = c; bd = d; }
    }
    return best;
  }
  grab(c: Control, x: number, y: number) { this.held = c; this.x0 = x; this.y0 = y; this.v0 = this.v = c.value(); this.moved = false; }
  get turning() { return this.held !== null && this.moved; }
  /** How far the held control has been turned from where it was picked up (radians, for the hand). */
  get twist() { const c = this.held; return c && c.kind === 'turn' ? -((this.v - this.v0) / (c.max - c.min)) * 1.5 : 0; }
  drag(x: number, y: number, ray: () => THREE.Ray) {
    const c = this.held; if (!c || c.kind === 'press') return; const dx = x - this.x0, dy = this.y0 - y;
    if (!this.moved && Math.hypot(dx, dy) < 5) return; this.moved = true;
    const raw = c.kind === 'slide' ? c.along?.(ray()) ?? this.v : this.v0 + ((dx + dy) / travel(c)) * (c.max - c.min), v = snap(c, raw);
    this.v = v; c.show?.(v); this.say(c, v, x, y);
  }
  private say(c: Control, v: number, x: number, y: number) { const r = this.host.getBoundingClientRect(), b = this.bubble; b.hidden = false; b.textContent = `${c.label}: ${c.format ? c.format(v) : v}`; b.style.left = `${Math.max(8, Math.min(r.width - 150, x - r.left + 18))}px`; b.style.top = `${Math.max(8, y - r.top - 54)}px`; }
  /** Ends the gesture. Returns true if it was used (a plain tap on a knob is not, so it can select the item). */
  drop(): boolean {
    const c = this.held; this.held = null; this.bubble.hidden = true; if (!c) return false;
    if (c.kind === 'press') { c.commit(c.value()); return true; }
    if (!this.moved) return false; this.moved = false;
    if (Math.abs(this.v - c.value()) > c.step * 0.01) c.commit(this.v); else c.show?.(c.value());
    return true;
  }
  /** Gesture taken away (another finger, a lost pointer): nothing is set. */
  cancel() { const c = this.held; this.held = null; this.bubble.hidden = true; if (c && this.moved) c.show?.(c.value()); this.moved = false; }
  dispose() { this.bubble.remove(); }
}
