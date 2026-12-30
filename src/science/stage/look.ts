// Surface realism added to three.js's own physically based materials, in the shader and without any
// image downloads. Each feature stands for something real, and none of them changes what is measured:
//  - grain: procedural noise that varies roughness and tilts the normal slightly, so moulded plastic,
//    cast iron and skin are not mirror-smooth. It fades with distance instead of shimmering.
//  - scatter: light that enters skin, ice, wax or polythene and leaves nearby (subsurface scattering):
//    a softer shadow edge, and a glow where the material is thin and lit from behind.
//  - glass: the edges of real glassware look darker and denser because the eye looks through more glass,
//    and reflections stay visible on a clear wall.
//  - depth: a coloured solution looks stronger where the eye looks through more of it (Beer–Lambert). Seen
//    square on it has exactly the opacity it was given, so the engine's colour is the one shown.

import * as THREE from 'three';

export interface Look {
  /** size: grain size (m). bump: height (m). rough: ± roughness. tone: ± brightness. stretch: per-axis scale. */
  grain?: { size: number; bump: number; rough?: number; tone?: number; stretch?: [number, number, number] };
  scatter?: { colour: number; strength: number; wrap?: number };
  /** edge: opacity at a grazing view. tint: colour the background takes on through the edge. */
  glass?: { edge: number; tint?: number };
  depth?: boolean;
}

const f = (n: number) => { const s = n.toPrecision(6); return /[.e]/.test(s) ? s : s + '.0'; };
const rgb = (hex: number) => { const c = new THREE.Color(hex); return `vec3(${f(c.r)}, ${f(c.g)}, ${f(c.b)})`; };

const NOISE = /* glsl */`
varying vec3 vLook;
float lookHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lookNoise(vec3 x) {
  vec3 i = floor(x), t = fract(x); t = t * t * (3.0 - 2.0 * t);
  return mix(mix(mix(lookHash(i), lookHash(i + vec3(1,0,0)), t.x), mix(lookHash(i + vec3(0,1,0)), lookHash(i + vec3(1,1,0)), t.x), t.y),
             mix(mix(lookHash(i + vec3(0,0,1)), lookHash(i + vec3(1,0,1)), t.x), mix(lookHash(i + vec3(0,1,1)), lookHash(i + vec3(1,1,1)), t.x), t.y), t.z);
}`;

/** Adds the chosen features to a material and returns it. */
export function dress<T extends THREE.MeshStandardMaterial>(m: T, look: Look): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = position;');
    let fs = s.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE);
    if (look.grain) {
      const g = look.grain, st = g.stretch ?? [1, 1, 1];
      fs = fs.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec3 gp = vLook * vec3(${f(st[0] / g.size)}, ${f(st[1] / g.size)}, ${f(st[2] / g.size)});
        float fade = 1.0 - smoothstep(0.3, 1.2, length(fwidth(gp)));
        float n = lookNoise(gp) * 0.65 + lookNoise(gp * 2.3) * 0.35, broad = lookNoise(gp * 0.06);
        float h = n * ${f(g.bump)} * fade;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1);
        normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
        roughnessFactor = clamp(roughnessFactor + ((n - 0.5) * fade + (broad - 0.5) * 0.6) * ${f(2 * (g.rough ?? 0))}, 0.03, 1.0);
        diffuseColor.rgb *= 1.0 + ((n - 0.5) * fade + (broad - 0.5)) * ${f(2 * (g.tone ?? 0))};
      }`);
    }
    if (look.scatter) {
      const c = look.scatter, w = c.wrap ?? 0.45;
      const one = (i: number) => `
        { vec3 L = directionalLights[${i}].direction; float nl = dot(normal, L);
          float bleed = max(0.0, (nl + ${f(w)}) / ${f((1 + w) * (1 + w))}) - max(0.0, nl) * ${f(1 / ((1 + w) * (1 + w)))};
          float through = pow(clamp(dot(vDir, -normalize(L + normal * 0.35)), 0.0, 1.0), 3.0) * (0.35 + 0.65 * thin);
          reflectedLight.directDiffuse += directionalLights[${i}].color * ${rgb(c.colour)} * (bleed * diffuseColor.rgb + through * 0.5) * ${f(c.strength)} * RECIPROCAL_PI; }`;
      fs = fs.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 vDir = normalize(vViewPosition); float thin = pow(1.0 - clamp(dot(normal, vDir), 0.0, 1.0), 2.0);
        #if NUM_DIR_LIGHTS > 0${one(0)}
        #endif
        #if NUM_DIR_LIGHTS > 1${one(1)}
        #endif
      }`);
    }
    if (look.glass || look.depth) {
      const g = look.glass;
      fs = fs.replace('#include <opaque_fragment>', `
      { float ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
        ${look.depth ? 'diffuseColor.a = 1.0 - pow(1.0 - diffuseColor.a, mix(0.55, 1.0, sqrt(ndv)));' : ''}
        ${g ? `float e = pow(1.0 - ndv, 2.2); outgoingLight = mix(outgoingLight, outgoingLight * ${rgb(g.tint ?? 0xffffff)}, e); diffuseColor.a = mix(diffuseColor.a, ${f(g.edge)}, e);` : ''}
        float shine = max(max(totalSpecular.r, totalSpecular.g), totalSpecular.b); diffuseColor.a = clamp(max(diffuseColor.a, shine * 0.55), 0.0, 1.0);
      }
      #include <opaque_fragment>`);
    }
    s.fragmentShader = fs;
  };
  const key = 'look:' + JSON.stringify(look); m.customProgramCacheKey = () => key; m.needsUpdate = true;
  return m;
}

/** Material.clone() drops shader additions; this keeps them (selectable objects need their own copies). */
export function cloneLook<T extends THREE.Material>(m: T): T {
  const c = m.clone() as T; if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
  return c;
}
