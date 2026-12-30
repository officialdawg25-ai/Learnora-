// Rotate-to-inspect (Phase 2): one item of apparatus on its own, lit like a studio, which the learner
// turns with a drag, the arrow keys or on-screen buttons. It is a view only: it never sends an engine
// action, and it uses the same model as the bench (models.ts), so what is inspected is what is used.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildModel } from './models';
import type { StockLabel } from './stock';
import { renderSettings } from '../../science/quality';

export class InspectViewer {
  private renderer: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera: THREE.PerspectiveCamera;
  private pivot = new THREE.Group(); private yaw = 0.5; private pitch = 0.2; private zoom = 1; private radius = 0.2;
  /** Called whenever the view changes (drag, keys or buttons), so the description can follow it. */
  onChange?: () => void;
  private drag: { x: number; y: number } | null = null; private frame = 0; private ro: ResizeObserver;
  constructor(private host: HTMLElement, equipment: string, label?: StockLabel) {
    const q = renderSettings();
    this.renderer = new THREE.WebGLRenderer({ antialias: q.antialias, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dprCap));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    host.appendChild(this.renderer.domElement);
    this.scene.background = new THREE.Color(0xe9ecef);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; pmrem.dispose(); this.scene.environmentIntensity = 0.7;
    const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(1, 2, 1.5); this.scene.add(key, new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.6));
    const model = buildModel(equipment, label).group;
    const box = new THREE.Box3().setFromObject(model); const centre = box.getCenter(new THREE.Vector3());
    model.position.sub(centre); this.pivot.add(model); this.scene.add(this.pivot);
    this.radius = Math.max(0.03, box.getSize(new THREE.Vector3()).length() / 2);
    this.camera = new THREE.PerspectiveCamera(35, 1, this.radius / 50, this.radius * 50);
    const el = this.renderer.domElement; el.style.touchAction = 'none';
    el.addEventListener('pointerdown', this.down); el.addEventListener('pointermove', this.move); el.addEventListener('pointerup', this.up); el.addEventListener('pointercancel', this.up);
    el.addEventListener('wheel', this.wheel, { passive: false });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
  }
  private down = (e: PointerEvent) => { this.drag = { x: e.clientX, y: e.clientY }; (e.target as Element).setPointerCapture?.(e.pointerId); };
  private move = (e: PointerEvent) => { if (!this.drag) return; this.turn((e.clientX - this.drag.x) * 0.01, (e.clientY - this.drag.y) * 0.01); this.drag = { x: e.clientX, y: e.clientY }; };
  private up = () => { this.drag = null; };
  private wheel = (e: WheelEvent) => { e.preventDefault(); this.zoomBy(e.deltaY > 0 ? 1.1 : 1 / 1.1); };
  /** Turn the item: dx about the vertical axis, dy tilts it towards or away from you (radians). */
  turn(dx: number, dy: number) { this.yaw += dx; this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + dy)); this.request(); }
  zoomBy(f: number) { this.zoom = Math.max(0.45, Math.min(2.2, this.zoom * f)); this.request(); }
  reset() { this.yaw = 0.5; this.pitch = 0.2; this.zoom = 1; this.request(); }
  /** Current view, for tests and the screen-reader description. */
  view() { return { yawDeg: Math.round((((this.yaw * 180) / Math.PI) % 360 + 360) % 360), pitchDeg: Math.round((this.pitch * 180) / Math.PI), zoom: Number(this.zoom.toFixed(2)) }; }
  private resize() { const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight); this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%'; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.request(); }
  private request() { this.onChange?.(); if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.render(); }); }
  private render() {
    this.pivot.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    const d = (this.radius / Math.tan((this.camera.fov * Math.PI) / 360)) * 1.15 * this.zoom;
    this.camera.position.set(0, 0, d); this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }
  dispose() {
    cancelAnimationFrame(this.frame); this.ro.disconnect();
    this.scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []; for (const x of mats) { for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose(); x.dispose(); } });
    this.scene.environment?.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
