// Procedural PBR textures for the Science Labs stage, drawn once per session on a canvas.
//
// Each generator writes a height field and colour together, then derives a tangent-space normal map
// from the height (central differences) and a roughness map. No image files are downloaded: a phone
// on a slow connection gets the same materials as a desktop, only at a smaller size (see profile.ts).
// Every texture is cached by name and size, and the scene that asked for it disposes it.

import * as THREE from 'three';

export interface PbrMaps { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

// Seeded value noise: deterministic, so a material looks the same on every visit.
function hash(x: number, y: number, s: number) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
const smooth = (t: number) => t * t * (3 - 2 * t);
/** Tileable value noise on a period of `p` cells. */
function vnoise(x: number, y: number, p: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = smooth(x - xi), yf = smooth(y - yi);
  const w = (a: number) => ((a % p) + p) % p;
  const a = hash(w(xi), w(yi), s), b = hash(w(xi + 1), w(yi), s), c = hash(w(xi), w(yi + 1), s), d = hash(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
/** Tileable fractal noise in 0..1 at texture coordinates u, v in 0..1. */
export function fbm(u: number, v: number, base: number, oct: number, s: number) {
  let sum = 0, amp = 0.5, f = base, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(u * f, v * f, f, s + o * 17); norm += amp; amp *= 0.5; f *= 2; }
  return sum / norm;
}

type Gen = (u: number, v: number) => { r: number; g: number; b: number; h: number; rough: number };

const cache = new Map<string, PbrMaps>();
function tex(c: HTMLCanvasElement, srgb: boolean, repeat: [number, number], aniso: number) {
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** Runs a generator over a size × size grid and returns colour, normal and roughness textures. */
export function bake(name: string, size: number, gen: Gen, opts: { strength?: number; repeat?: [number, number]; aniso?: number } = {}): PbrMaps {
  const key = `${name}@${size}`; const hit = cache.get(key); if (hit) return hit;
  const n = size * size; const H = new Float32Array(n);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const cc = mk(), nc = mk(), rc = mk();
  const ci = cc.getContext('2d')!.createImageData(size, size), ni = nc.getContext('2d')!.createImageData(size, size), ri = rc.getContext('2d')!.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x; const p = gen(x / size, y / size); H[i] = p.h;
    ci.data[i * 4] = p.r; ci.data[i * 4 + 1] = p.g; ci.data[i * 4 + 2] = p.b; ci.data[i * 4 + 3] = 255;
    const rv = Math.max(0, Math.min(255, p.rough * 255)); ri.data[i * 4] = ri.data[i * 4 + 1] = ri.data[i * 4 + 2] = rv; ri.data[i * 4 + 3] = 255;
  }
  const k = (opts.strength ?? 2) * (size / 256);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const at = (xx: number, yy: number) => H[((yy + size) % size) * size + ((xx + size) % size)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k;
    const l = Math.hypot(dx, dy, 1); const i = (y * size + x) * 4;
    ni.data[i] = (-dx / l * 0.5 + 0.5) * 255; ni.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; ni.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; ni.data[i + 3] = 255;
  }
  cc.getContext('2d')!.putImageData(ci, 0, 0); nc.getContext('2d')!.putImageData(ni, 0, 0); rc.getContext('2d')!.putImageData(ri, 0, 0);
  const rep = opts.repeat ?? [1, 1], an = opts.aniso ?? 4;
  const maps = { map: tex(cc, true, rep, an), normalMap: tex(nc, false, rep, an), roughnessMap: tex(rc, false, rep, an) };
  cache.set(key, maps); return maps;
}
/** Forget cached textures (the scene that used them disposes them). */
export function clearTextureCache() { cache.clear(); }

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

// --- Generators --------------------------------------------------------------------------------

/** Oak worktop: long grain along u, growth rings, pores, a satin lacquer. */
export const oak: Gen = (u, v) => {
  // Quarter-sawn oak strips: long straight grain along u, broad growth bands, and sparse pores drawn
  // out along the grain (oak's open pores), under a satin lacquer.
  const strip = Math.floor(v * 6); const sv = (v * 6) % 1;
  const warp = fbm(u * 0.5, v * 0.5, 2, 2, 11 + strip) * 0.35;
  const bands = (Math.sin((sv * 7 + warp * 4 + fbm(u * 0.2, sv, 2, 2, 5 + strip) * 3) * Math.PI * 2) + 1) / 2;
  const fine = fbm(u * 0.08, v * 6, 4, 4, 3 + strip);
  const pore = hash(Math.floor(u * 140), Math.floor(v * 520), 7 + strip) > 0.982 ? 1 : 0;
  const tone = 0.08 * ((strip * 37) % 5) / 4;
  const joint = sv < 0.004 || sv > 0.996 ? 1 : 0;
  const t = clamp01(0.32 * bands + 0.58 * fine + tone);
  const dark = pore * 0.16 + joint * 0.2;
  return { r: mix(206, 160, t) * (1 - dark), g: mix(163, 116, t) * (1 - dark), b: mix(112, 74, t) * (1 - dark), h: t * 0.3 - pore * 0.35 - joint * 0.5, rough: 0.46 + t * 0.1 + pore * 0.12 };
};

/** Large-format terrazzo-style vinyl floor tiles: 2 × 2 tiles per texture, fine chips, grout. */
export const floorTile: Gen = (u, v) => {
  const tu = (u * 2) % 1, tv = (v * 2) % 1; const tile = Math.floor(u * 2) + Math.floor(v * 2) * 2;
  const edge = Math.min(tu, 1 - tu, tv, 1 - tv); const grout = edge < 0.006 ? 1 : 0; const bevel = clamp01(edge / 0.02);
  const cloud = fbm(u, v, 6, 4, 21 + tile); const chip = hash(Math.floor(u * 420), Math.floor(v * 420), 4);
  const tone = 0.03 * (tile % 3);
  let r = 205 - cloud * 22 - tone * 255, g = 202 - cloud * 20 - tone * 255, b = 192 - cloud * 18 - tone * 255;
  if (chip > 0.985) { r -= 70; g -= 72; b -= 70; } else if (chip > 0.97) { r += 22; g += 20; b += 16; }
  if (grout) { r = 150; g = 148; b = 140; }
  return { r, g, b, h: grout ? -1 : bevel * 0.4 + cloud * 0.05, rough: grout ? 0.95 : 0.52 + cloud * 0.2 };
};

/** Painted plaster wall: an eggshell finish with a fine orange-peel texture. */
export const paintedWall: Gen = (u, v) => {
  const n = fbm(u, v, 32, 3, 31); const m = fbm(u, v, 3, 3, 33);
  const c = 1 - m * 0.05;
  return { r: 255 * c, g: 255 * c, b: 255 * c, h: n * 0.5, rough: 0.82 + n * 0.1 };
};

/** Brushed aluminium: fine streaks along u. Colour is near white; the material tints it. */
export const brushed: Gen = (u, v) => {
  const s = fbm(u * 0.02, v * 1, 1, 1, 1) * 0.3 + fbm(u, v * 160, 2, 3, 41) * 0.7;
  return { r: 230 - s * 30, g: 232 - s * 30, b: 236 - s * 30, h: s * 0.35, rough: 0.28 + s * 0.18 };
};

/** Painted steel (powder coat): a faint orange peel and a satin sheen. */
export const powderCoat: Gen = (u, v) => { const n = fbm(u, v, 40, 3, 51); return { r: 255, g: 255, b: 255, h: n * 0.6, rough: 0.5 + n * 0.12 }; };

/** Rubber tyre tread (u runs round the tyre on the torus UVs): blocks and a central groove. */
export const tread: Gen = (u, v) => {
  const blocks = (Math.floor(u * 40) % 2 === 0 ? 1 : 0) * (Math.abs(v - 0.5) > 0.32 ? 1 : 0);
  const groove = Math.abs(((v * 4) % 1) - 0.5) < 0.06 ? 1 : 0; const grit = hash(Math.floor(u * 300), Math.floor(v * 300), 61);
  return { r: 34 + grit * 8, g: 34 + grit * 8, b: 36 + grit * 8, h: blocks * 0.8 - groove * 0.6 + grit * 0.05, rough: 0.82 + grit * 0.1 };
};

/** Glazed ceramic wall tiles (splashback): 4 × 4 tiles with grout. */
export const ceramic: Gen = (u, v) => {
  const tu = (u * 4) % 1, tv = (v * 4) % 1; const e = Math.min(tu, 1 - tu, tv, 1 - tv); const grout = e < 0.025;
  const n = fbm(u, v, 8, 2, 71);
  return grout ? { r: 190, g: 192, b: 188, h: -1, rough: 0.9 } : { r: 236 - n * 8, g: 240 - n * 8, b: 238 - n * 8, h: clamp01(e / 0.05) * 0.5, rough: 0.12 + n * 0.08 };
};

/** Cork notice board. */
export const cork: Gen = (u, v) => { const n = fbm(u, v, 48, 3, 81); const g = hash(Math.floor(u * 512), Math.floor(v * 512), 82); return { r: 170 - n * 40 - g * 30, g: 126 - n * 30 - g * 24, b: 82 - n * 20 - g * 14, h: n + g * 0.4, rough: 0.92 }; };

/** Woven fabric (stool cushions, cable sleeves): a fine basket weave. */
export const fabric: Gen = (u, v) => {
  const a = Math.sin(u * Math.PI * 160) * Math.sin(v * Math.PI * 160); const n = fbm(u, v, 16, 2, 91);
  return { r: 255 - n * 20, g: 255 - n * 20, b: 255 - n * 20, h: a * 0.5 + 0.5, rough: 0.95 };
};

/** Fine-grained plywood / MDF edge for the packing blocks. */
export const plywood: Gen = (u, v) => {
  const ply = Math.floor(v * 9) % 2; const g = fbm(u * 0.4, v * 6, 6, 3, 101);
  return { r: mix(214, 176, g) - ply * 18, g: mix(176, 136, g) - ply * 16, b: mix(120, 88, g) - ply * 10, h: g * 0.4 - (((v * 9) % 1) < 0.06 ? 0.4 : 0), rough: 0.7 };
};
