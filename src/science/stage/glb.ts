// A small reader for the stage's own GLB models: static meshes only (no animation, skins, cameras or
// textures), meshopt-compressed and quantised by scripts/stage/build-assets.sh. It replaces three.js's
// full GLTFLoader, which would add about 24 kB (gzip) to every 3D lab download for features these
// models never use. Materials come back as named placeholders; the caller swaps in library materials.

import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

interface Gltf {
  scene?: number; scenes: { nodes: number[] }[];
  nodes: { name?: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; matrix?: number[] }[];
  meshes: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number }[] }[];
  materials?: { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[]; metallicFactor?: number; roughnessFactor?: number } }[];
  accessors: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews: { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: { EXT_meshopt_compression?: { buffer: number; byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string } } }[];
  extensionsRequired?: string[];
}
const COMP: Record<number, { T: { new (b: ArrayBuffer, o: number, n: number): ArrayLike<number> }; size: number }> = {
  5120: { T: Int8Array, size: 1 }, 5121: { T: Uint8Array, size: 1 }, 5122: { T: Int16Array, size: 2 }, 5123: { T: Uint16Array, size: 2 }, 5125: { T: Uint32Array, size: 4 }, 5126: { T: Float32Array, size: 4 },
};
const ITEMS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const SUPPORTED = new Set(['EXT_meshopt_compression', 'KHR_mesh_quantization']);

export async function loadGlb(url: string): Promise<THREE.Group> {
  const res = await fetch(url); if (!res.ok) throw new Error(`model ${res.status}`);
  const buf = await res.arrayBuffer(); const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB file');
  let off = 12, json: Gltf | null = null, bin: ArrayBuffer | null = null;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
    else if (type === 0x004e4942) bin = buf.slice(off + 8, off + 8 + len);
    off += 8 + len;
  }
  if (!json || !bin) throw new Error('GLB without JSON or BIN chunk');
  for (const e of json.extensionsRequired ?? []) if (!SUPPORTED.has(e)) throw new Error(`unsupported extension ${e}`);
  await MeshoptDecoder.ready;

  // Decode every buffer view once (meshopt views are decompressed into fresh buffers).
  const views = json.bufferViews.map((v) => {
    const m = v.extensions?.EXT_meshopt_compression;
    if (!m) return { data: bin!, offset: v.byteOffset ?? 0, stride: v.byteStride };
    const out = new Uint8Array(m.count * m.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, m.count, m.byteStride, new Uint8Array(bin!, m.byteOffset ?? 0, m.byteLength), m.mode, m.filter ?? 'NONE');
    return { data: out.buffer, offset: 0, stride: v.byteStride ?? m.byteStride };
  });
  const attr = (i: number) => {
    const a = json!.accessors[i]; const c = COMP[a.componentType]; const n = ITEMS[a.type];
    const v = views[a.bufferView ?? 0]; const start = v.offset + (a.byteOffset ?? 0); const stride = v.stride ?? n * c.size;
    if (stride === n * c.size) return new THREE.BufferAttribute(new c.T(v.data, start, a.count * n) as unknown as THREE.TypedArray, n, !!a.normalized);
    const ib = new THREE.InterleavedBuffer(new c.T(v.data, v.offset, (a.count * stride) / c.size) as unknown as THREE.TypedArray, stride / c.size);
    return new THREE.InterleavedBufferAttribute(ib, n, (a.byteOffset ?? 0) / c.size, !!a.normalized);
  };
  const mats = (json.materials ?? []).map((m) => {
    const p = m.pbrMetallicRoughness ?? {}; const c = p.baseColorFactor ?? [1, 1, 1, 1];
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(c[0], c[1], c[2], THREE.LinearSRGBColorSpace), metalness: p.metallicFactor ?? 1, roughness: p.roughnessFactor ?? 1 });
    mat.name = m.name ?? ''; return mat;
  });
  const meshes = json.meshes.map((m) => {
    const g = new THREE.Group(); g.name = m.name ?? '';
    for (const p of m.primitives) {
      if ((p.mode ?? 4) !== 4) continue; // triangles only
      const geo = new THREE.BufferGeometry();
      const names: Record<string, string> = { POSITION: 'position', NORMAL: 'normal', TEXCOORD_0: 'uv' };
      for (const [k, i] of Object.entries(p.attributes)) if (names[k]) geo.setAttribute(names[k], attr(i));
      if (p.indices !== undefined) geo.setIndex(attr(p.indices) as THREE.BufferAttribute);
      geo.computeBoundingSphere();
      g.add(new THREE.Mesh(geo, p.material !== undefined ? mats[p.material] : new THREE.MeshStandardMaterial()));
    }
    return g;
  });
  const build = (i: number): THREE.Object3D => {
    const n = json!.nodes[i]; const o = n.mesh !== undefined ? meshes[n.mesh].clone() : new THREE.Object3D(); o.name = n.name ?? '';
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
    if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale);
    for (const c of n.children ?? []) o.add(build(c));
    return o;
  };
  const root = new THREE.Group(); for (const i of json.scenes[json.scene ?? 0].nodes) root.add(build(i));
  return root;
}
