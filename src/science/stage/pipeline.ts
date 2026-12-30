// The Science Labs picture pipeline (ChemLab and PhysicsLab): what happens between "draw the scene" and "show it".
//  1. BenchMirror: the apparatus reflected, blurred, in the bench's satin lacquer (planar reflection).
//  2. Pipeline: the scene drawn in high range, ambient occlusion where surfaces meet, a short motion blur
//     while the view turns, then one colour grade.
// It only changes the picture. Learners judge indicator colours by eye, so the grade works on brightness
// alone and keeps hue; the blur is zero whenever the view is still, so a scale is never read blurred.

import * as THREE from 'three';
import type { LabEffects } from '../quality';

/** The layer the mirror draws: apparatus on the bench, and the lights. */
export const MIRROR_LAYER = 1;

// ---------------------------------------------------------------- planar reflection
export class BenchMirror {
  readonly target: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  readonly uniforms = { tMirror: { value: null as THREE.Texture | null }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 1 } };
  constructor(private y: number, private size: number) {
    this.target = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.uniforms.tMirror.value = this.target.texture; this.cam.layers.set(MIRROR_LAYER);
  }
  /** Makes a bench-top material show the reflection, stronger at a glancing view as real lacquer does. */
  apply(m: THREE.MeshStandardMaterial) {
    const u = this.uniforms, y = this.y;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mirrorMatrix; varying vec4 vMir; varying float vTop;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvec4 mw = modelMatrix * vec4(position, 1.0); vMir = mirrorMatrix * mw; vTop = step(${(y - 0.004).toFixed(4)}, mw.y);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMirror; uniform float mirrorOn; varying vec4 vMir; varying float vTop;')
        .replace('#include <opaque_fragment>', `
        if (mirrorOn > 0.5 && vTop > 0.99) {
          vec2 uv = vMir.xy / vMir.w + (normal.xy - nonPerturbedNormal.xy) * 0.03; vec4 r = vec4(0.0); vec2 px = vec2(${(2.5 / this.size).toFixed(6)});
          r += textureLod(tMirror, uv, 1.6) * 0.36;
          r += (textureLod(tMirror, uv + px * vec2(1, 1), 2.2) + textureLod(tMirror, uv + px * vec2(-1, 1), 2.2) + textureLod(tMirror, uv + px * vec2(1, -1), 2.2) + textureLod(tMirror, uv - px, 2.2)) * 0.16;
          float ndv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
          float k = min(0.5, (0.04 + 0.96 * pow(1.0 - ndv, 5.0)) * 2.4);
          outgoingLight = outgoingLight * (1.0 - r.a * k) + r.rgb * k;
        }
        #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `bench-mirror:${this.size}`; m.needsUpdate = true;
  }
  /** Draws the apparatus as seen from below the bench top (the mirrored eye), clipped at the surface. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const c = this.cam, y = this.y;
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    this.uniforms.mirrorOn.value = eye.y > y + 0.01 ? 1 : 0; if (eye.y <= y + 0.01) return;
    const rot = new THREE.Matrix4().extractRotation(camera.matrixWorld);
    const look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot), up = new THREE.Vector3(0, 1, 0).applyMatrix4(rot);
    c.position.set(eye.x, 2 * y - eye.y, eye.z); look.y *= -1; up.x *= -1; up.z *= -1;
    c.up.copy(up); c.lookAt(c.position.clone().add(look));
    c.near = camera.near; c.far = 6; c.fov = camera.fov; c.aspect = camera.aspect; c.updateProjectionMatrix(); c.updateMatrixWorld();
    this.uniforms.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Oblique near plane at the bench top, so nothing below it (cupboard shelves) is reflected.
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - 0.0005).applyMatrix4(c.matrixWorldInverse);
    const v = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(v.x) + e[8]) / e[0], (Math.sign(v.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    v.multiplyScalar(2 / v.dot(q)); e[2] = v.x; e[6] = v.y; e[10] = v.z + 1; e[14] = v.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const bg = scene.background, auto = renderer.shadowMap.autoUpdate, col = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha();
    scene.background = null; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0, 0);
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
    scene.background = bg; renderer.shadowMap.autoUpdate = auto; renderer.setClearColor(col, a);
  }
  dispose() { this.target.dispose(); }
}

// ---------------------------------------------------------------- picture passes
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const VIEWPOS = /* glsl */`
uniform sampler2D tDepth; uniform mat4 projInv;
vec3 viewPos(vec2 uv) { vec4 p = projInv * vec4(vec3(uv, texture2D(tDepth, uv).x) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

const AO = (taps: number) => /* glsl */`
varying vec2 vUv; uniform vec2 px; uniform float projScale; ${VIEWPOS}
void main() {
  vec3 p = viewPos(vUv); if (p.z < -7.0) { gl_FragColor = vec4(1.0); return; }
  vec3 l = viewPos(vUv - vec2(px.x, 0.0)), r = viewPos(vUv + vec2(px.x, 0.0)), d = viewPos(vUv - vec2(0.0, px.y)), t = viewPos(vUv + vec2(0.0, px.y));
  vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(d.z - p.z) < abs(t.z - p.z) ? p - d : t - p;
  vec3 n = normalize(cross(dx, dy));
  float bias = (0.0025 * p.z * p.z + 0.0025) / max(0.12, dot(n, normalize(-p))); // depth is coarse at a glancing view
  const float R = 0.10; float rad = min(0.16, R * projScale / -p.z), a0 = ign(gl_FragCoord.xy) * 6.2832, sum = 0.0;
  for (int i = 0; i < ${taps}; i++) {
    float k = (float(i) + 0.5) / ${taps}.0, a = a0 + float(i) * 2.39996;
    vec3 v = viewPos(vUv + vec2(cos(a) * px.x / px.y, sin(a)) * rad * k) - p; float vv = dot(v, v);
    sum += max(0.0, dot(v, n) - bias) / (vv + 0.0004) * pow(max(0.0, 1.0 - vv / (R * R)), 2.0);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - sum * 0.034 * ${(10 / taps).toFixed(3)}, 0.45, 1.0)), 1.0);
}`;

const FINAL = /* glsl */`
varying vec2 vUv; uniform sampler2D tColor, tAO; uniform vec2 aoPx; uniform float aoOn, blur, grade; uniform mat4 toPrev; ${VIEWPOS}
void main() {
  vec3 c = texture2D(tColor, vUv).rgb;
  if (blur > 0.001) {
    // Camera motion only, from where this point was on the last frame. Hands and a held item (nearer than arm's length) stay sharp.
    vec3 p = viewPos(vUv); vec4 q = toPrev * vec4(p, 1.0); vec2 vel = (vUv - (q.xy / q.w * 0.5 + 0.5)) * blur * smoothstep(0.55, 0.75, -p.z);
    float len = length(vel); if (len > 0.02) vel *= 0.02 / len;
    if (len > 0.0008) { float j = ign(gl_FragCoord.xy) - 0.5; vec3 s = c; for (int i = 1; i < 7; i++) s += texture2D(tColor, vUv + vel * ((float(i) + j) / 7.0 - 0.5)).rgb; c = s / 7.0; }
  }
  if (aoOn > 0.5) {
    float z = viewPos(vUv).z, s = 0.0, w = 0.0;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 o = vUv + (vec2(float(x), float(y)) - 0.5) * aoPx; float k = 1.0 / (0.01 + abs(viewPos(o).z - z)); s += texture2D(tAO, o).r * k; w += k; }
    c *= s / w;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Grade: a gentle contrast curve on brightness only (all three channels scaled together, so hue and
  // the balance of an indicator colour are kept), and a slight fall-off towards the corners.
  float y = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722)), y2 = mix(y, y * y * (3.0 - 2.0 * y), 0.1 * grade);
  vec2 e = vUv - 0.5; gl_FragColor.rgb *= y2 / max(y, 1e-4) * (1.0 - dot(e, e) * 0.1 * grade);
  gl_FragColor.rgb += (ign(gl_FragCoord.xy) - 0.5) / 255.0;
}`;

export class Pipeline {
  private main: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget | null = null;
  private quad: THREE.Mesh; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private aoMat: THREE.ShaderMaterial | null = null; private finalMat: THREE.ShaderMaterial;
  private prev = new THREE.Matrix4(); private hasPrev = false;
  /** Last blur strength used (0 when the view is still); read by tests. */
  blur = 0;
  static supported(r: THREE.WebGLRenderer) { return r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'); }
  constructor(private renderer: THREE.WebGLRenderer, private fx: LabEffects) {
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: fx.samples, depthTexture: new THREE.DepthTexture(4, 4) });
    if (fx.aoTaps) {
      this.ao = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
      this.aoMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: AO(fx.aoTaps), uniforms: { tDepth: { value: this.main.depthTexture }, projInv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, projScale: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false });
    }
    this.finalMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FINAL, depthTest: false, depthWrite: false, uniforms: {
      tColor: { value: this.main.texture }, tDepth: { value: this.main.depthTexture }, tAO: { value: this.ao?.texture ?? null }, aoPx: { value: new THREE.Vector2() },
      aoOn: { value: fx.aoTaps ? 1 : 0 }, blur: { value: 0 }, grade: { value: 1 }, projInv: { value: new THREE.Matrix4() }, toPrev: { value: new THREE.Matrix4() } } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.finalMat); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  setSize(w: number, h: number) {
    this.main.setSize(w, h);
    if (this.ao && this.aoMat) { const aw = Math.max(1, w >> 1), ah = Math.max(1, h >> 1); this.ao.setSize(aw, ah); this.aoMat.uniforms.px.value.set(1 / aw, 1 / ah); this.finalMat.uniforms.aoPx.value.set(1 / aw, 1 / ah); }
    this.hasPrev = false;
  }
  /** Draws a frame. `dt` sets the blur to a 1/100 s shutter whatever the frame rate; `still` turns it off. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, still: boolean) {
    const r = this.renderer, u = this.finalMat.uniforms;
    r.setRenderTarget(this.main); r.render(scene, camera);
    if (this.ao && this.aoMat) {
      this.aoMat.uniforms.projInv.value.copy(camera.projectionMatrixInverse); this.aoMat.uniforms.projScale.value = camera.projectionMatrix.elements[5] * 0.5;
      this.quad.material = this.aoMat; r.setRenderTarget(this.ao); r.render(this.scene, this.cam);
    }
    const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.blur = this.fx.motionBlur && this.hasPrev && !still && dt > 0 && !vp.equals(this.prev) ? Math.min(1, 0.01 / dt) : 0;
    u.blur.value = this.blur; u.projInv.value.copy(camera.projectionMatrixInverse); u.toPrev.value.copy(this.prev).multiply(camera.matrixWorld);
    this.prev.copy(vp); this.hasPrev = true;
    this.quad.material = this.finalMat; r.setRenderTarget(null); r.render(this.scene, this.cam);
  }
  dispose() { this.main.depthTexture?.dispose(); this.main.dispose(); this.ao?.dispose(); this.aoMat?.dispose(); this.finalMat.dispose(); this.quad.geometry.dispose(); }
}
