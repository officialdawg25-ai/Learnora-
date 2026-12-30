// One picture for every Science Labs room (ChemLab, the PhysicsLab benches and the Newton stage), so the
// labs look alike: neutral tone mapping, light and reflections taken from the room itself, soft shadows,
// the bench reflection, ambient occlusion, a short camera motion blur and one colour grade.
// It decides nothing about the science and never blurs a still view.

import * as THREE from 'three';
import { labEffects, qualityChoice, type LabEffects, type StageProfile } from '../quality';
import { BenchMirror, MIRROR_LAYER, Pipeline } from './pipeline';

export interface PictureOptions { benchY: number; /** Where the room is captured from, for reflections. */ from: THREE.Vector3 }

export class LabPicture {
  private fx: LabEffects | null = null; private pipeline: Pipeline | null = null; private mirror: BenchMirror | null = null;
  private readonly auto = qualityChoice() === 'auto'; private frames = 0; private slow = 0;

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private profile: StageProfile, private o: PictureOptions) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Khronos neutral tone mapping keeps the hue of what is drawn; a filmic curve shifts and greys colours,
    // which matters when an indicator colour, a wire colour or a resistor band is the observation.
    renderer.toneMapping = THREE.NeutralToneMapping;
    if (profile.shadowMap) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; } // PCF honours the light's shadow radius (three's "PCFSoft" ignores it)
  }

  /** Call once the room exists. `effects` waits until the apparatus is built. */
  capture() {
    // Image-based lighting taken from this room: its windows and light panels, at daylight brightness, are
    // what glass, metal and liquids reflect. Rendered once on the device; nothing is downloaded.
    const outs = new Set<THREE.MeshBasicMaterial>(); let led: THREE.MeshStandardMaterial | null = null;
    this.scene.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.name === 'led-panel') led = m; if (m?.name === 'outside-view') outs.add(m as unknown as THREE.MeshBasicMaterial); });
    const panel = led as THREE.MeshStandardMaterial | null, was = panel?.emissiveIntensity ?? 0;
    for (const m of outs) m.color.setScalar(4); if (panel) panel.emissiveIntensity = 9;
    const pmrem = new THREE.PMREMGenerator(this.renderer), at = { position: this.o.from };
    // Twice: the second capture is lit by the first, so light bounced off walls and ceiling is included.
    const first = pmrem.fromScene(this.scene, 0.04, 0.05, 20, { ...at, size: 64 }); this.scene.environment = first.texture;
    this.scene.environment = pmrem.fromScene(this.scene, 0.015, 0.05, 20, { ...at, size: this.profile.quality === 'high' ? 256 : 128 }).texture; first.dispose(); pmrem.dispose();
    for (const m of outs) m.color.setScalar(1.12); if (panel) panel.emissiveIntensity = was;
    this.scene.environmentIntensity = 0.8; this.renderer.toneMappingExposure = 1.12;
  }

  /** Turns the profile's effects on, except on Automatic where there is no graphics processor to draw them. */
  effects() {
    const gl = this.renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const software = /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
    if (Pipeline.supported(this.renderer) && !(this.auto && software)) this.set(labEffects(this.profile.quality));
  }
  /** Marks an object to appear in the bench reflection. */
  reflect(o: THREE.Object3D) { o.traverse((x) => { if (!x.userData.shadow && x.name !== 'contact-shadow') x.layers.enable(MIRROR_LAYER); }); }

  private set(fx: LabEffects | null) {
    this.pipeline?.dispose(); this.pipeline = null; this.fx = fx;
    const top = this.scene.getObjectByName('bench-top') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined;
    if (fx?.mirror && !this.mirror && top) {
      this.mirror = new BenchMirror(this.o.benchY, fx.mirror); top.material = top.material.clone(); this.mirror.apply(top.material);
      this.scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(MIRROR_LAYER); });
    } else if (!fx?.mirror && this.mirror) { this.mirror.uniforms.mirrorOn.value = 0; this.mirror.uniforms.tMirror.value = null; this.mirror.dispose(); this.mirror = null; }
    if (fx) this.pipeline = new Pipeline(this.renderer, fx);
    this.resize();
  }
  /** Call after every renderer.setSize or pixel-ratio change. */
  resize() { const px = this.renderer.getDrawingBufferSize(new THREE.Vector2()); this.pipeline?.setSize(px.x, px.y); }

  /** Draws a frame. `dt` is the real time since the last one; `still` keeps the picture free of blur. */
  render(camera: THREE.PerspectiveCamera, dt: number, still: boolean) {
    camera.updateMatrixWorld();
    this.mirror?.render(this.renderer, this.scene, camera);
    if (this.pipeline) this.pipeline.render(this.scene, camera, dt, still); else this.renderer.render(this.scene, camera);
  }

  /** Phone care. Counts slow frames (under about 40 a second); when they persist, Automatic drops the costliest
   *  effects first, then the resolution is lowered. Returns true when the canvas size must be set again. */
  pace(dt: number): boolean {
    if (!(dt > 0 && dt < 0.5)) return false;
    this.frames++; if (dt > 0.025) this.slow++;
    if (this.frames < 90) return false;
    const bad = this.slow > 45; this.frames = this.slow = 0; if (!bad) return false;
    if (this.auto && this.fx) { this.set(this.fx.aoTaps ? { ...this.fx, aoTaps: 0, motionBlur: false, samples: 0 } : null); return false; }
    const r = this.renderer.getPixelRatio(); if (r <= 1) return false;
    this.renderer.setPixelRatio(Math.max(1, r - 0.25)); return true;
  }
  look() { return { ao: !!this.fx?.aoTaps, mirror: !!this.mirror, post: !!this.pipeline, blur: this.pipeline?.blur ?? 0 }; }
  dispose() { this.pipeline?.dispose(); this.mirror?.dispose(); this.scene.environment?.dispose(); }
}
