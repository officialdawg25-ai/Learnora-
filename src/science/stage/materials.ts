// The Science Labs material library: one physically based definition per real material, shared by every
// object that is made of it. Values follow measured ranges (dielectrics F0 ≈ 0.04, metals metalness 1
// with their own base colour) and are kept restrained: no exaggerated gloss or reflections.

import * as THREE from 'three';
import type { StageProfile } from '../quality';
import { bake, brushed, ceramic, cork, fabric, floorTile, oak, paintedWall, plywood, powderCoat, tread, type PbrMaps } from './textures';

export type MatName =
  | 'oak' | 'oakEdge' | 'plywood' | 'floor' | 'wall' | 'wallDado' | 'ceiling' | 'skirting'
  | 'aluminium' | 'stainless' | 'chrome' | 'brass' | 'steelDark'
  | 'frameCharcoal' | 'cabinet' | 'cabinetDoor' | 'handle'
  | 'glass' | 'glassTint' | 'carPaint' | 'carGlass' | 'rubber' | 'tyre'
  | 'plasticDark' | 'plasticBlue' | 'plasticGrey' | 'plasticWhite' | 'lampHead' | 'lampTail' | 'ledOff' | 'ledOn'
  | 'ceramic' | 'cork' | 'paper' | 'fabric' | 'string' | 'foam' | 'lcdGlass';

export class MaterialLibrary {
  private made = new Map<MatName, THREE.Material>();
  private extra: THREE.Material[] = [];
  constructor(private p: StageProfile) {}

  private maps(name: string, gen: Parameters<typeof bake>[2], repeat: [number, number], strength = 2, size = this.p.texture): PbrMaps {
    const m = bake(name, size, gen, { repeat, strength, aniso: this.p.anisotropy });
    // Each material gets its own texture objects (repeat differs), sharing the canvas images.
    const c = (t: THREE.Texture) => { const x = t.clone(); x.repeat.set(...repeat); x.needsUpdate = true; return x; };
    return { map: c(m.map), normalMap: c(m.normalMap), roughnessMap: c(m.roughnessMap) };
  }
  private std(o: THREE.MeshStandardMaterialParameters) { return new THREE.MeshStandardMaterial(o); }

  get(name: MatName): THREE.Material {
    const hit = this.made.get(name); if (hit) return hit;
    const s = this.p.texture; let m: THREE.Material;
    switch (name) {
      case 'oak': { const t = this.maps('oak', oak, [1, 1], 1.2); m = this.std({ ...t, roughness: 1, normalScale: new THREE.Vector2(0.35, 0.35) }); break; }
      case 'oakEdge': { const t = this.maps('oak', oak, [4, 1], 1.2); m = this.std({ ...t, roughness: 1, color: 0xe7dccd, normalScale: new THREE.Vector2(0.3, 0.3) }); break; }
      case 'plywood': { const t = this.maps('plywood', plywood, [1, 1], 1.5, Math.min(s, 512)); m = this.std({ ...t, roughness: 1 }); break; }
      case 'floor': { const t = this.maps('floor', floorTile, [4, 4], 1.5); m = this.std({ ...t, roughness: 1, normalScale: new THREE.Vector2(0.6, 0.6) }); break; }
      case 'wall': { const t = this.maps('wall', paintedWall, [3, 2], 0.6, Math.min(s, 512)); m = this.std({ ...t, color: 0xdfe3dc, roughness: 1, normalScale: new THREE.Vector2(0.25, 0.25) }); break; }
      case 'wallDado': { const t = this.maps('wall', paintedWall, [3, 1], 0.6, Math.min(s, 512)); m = this.std({ ...t, color: 0x5d7468, roughness: 0.9, normalScale: new THREE.Vector2(0.25, 0.25) }); break; }
      case 'ceiling': m = this.std({ color: 0xf1f1ec, roughness: 0.95 }); break;
      case 'skirting': m = this.std({ color: 0x3b4741, roughness: 0.6 }); break;
      case 'aluminium': { const t = this.maps('brushed', brushed, [3, 1], 0.8, Math.min(s, 512)); m = this.std({ ...t, color: 0xd6d9dd, metalness: 1, roughness: 1, normalScale: new THREE.Vector2(0.2, 0.2) }); break; }
      case 'stainless': { const t = this.maps('brushed', brushed, [1, 1], 0.8, Math.min(s, 512)); m = this.std({ map: t.map, roughnessMap: t.roughnessMap, color: 0xc6c9cc, metalness: 1, roughness: 0.9 }); break; }
      case 'chrome': m = this.std({ color: 0xe8eaec, metalness: 1, roughness: 0.12 }); break;
      case 'brass': m = this.std({ color: 0xb08332, metalness: 1, roughness: 0.38 }); break;
      case 'steelDark': m = this.std({ color: 0x55595e, metalness: 0.9, roughness: 0.4 }); break;
      case 'frameCharcoal': { const t = this.maps('powder', powderCoat, [2, 2], 0.5, Math.min(s, 256)); m = this.std({ normalMap: t.normalMap, roughnessMap: t.roughnessMap, color: 0x2f3437, metalness: 0.35, roughness: 1, normalScale: new THREE.Vector2(0.3, 0.3) }); break; }
      case 'cabinet': m = this.std({ color: 0xe9e6df, roughness: 0.55 }); break;
      case 'cabinetDoor': m = this.std({ color: 0x6f8b7c, roughness: 0.5 }); break;
      case 'handle': m = this.std({ color: 0xbfc3c6, metalness: 1, roughness: 0.25 }); break;
      case 'glass': m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false }); break;
      case 'glassTint': m = new THREE.MeshStandardMaterial({ color: 0xbfd4d0, roughness: 0.05, transparent: true, opacity: 0.35, depthWrite: false }); break;
      case 'lcdGlass': m = new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.08, transparent: true, opacity: 0.18, depthWrite: false }); break;
      case 'carPaint': m = new THREE.MeshPhysicalMaterial({ color: 0x9c1209, roughness: 0.45, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.15, envMapIntensity: 0.55 }); break;
      case 'carGlass': m = new THREE.MeshPhysicalMaterial({ color: 0x0d1418, roughness: 0.05, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, side: THREE.DoubleSide }); break;
      case 'rubber': m = this.std({ color: 0x1d1e20, roughness: 0.88 }); break;
      case 'tyre': { const t = this.maps('tread', tread, [1, 1], 2.5, Math.min(s, 256)); m = this.std({ ...t, color: 0x8a8a8a, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8) }); break; }
      case 'plasticDark': m = this.std({ color: 0x1f2326, roughness: 0.55 }); break;
      case 'plasticBlue': m = this.std({ color: 0x1f4f8c, roughness: 0.42 }); break;
      case 'plasticGrey': m = this.std({ color: 0x8e959b, roughness: 0.5 }); break;
      case 'plasticWhite': m = this.std({ color: 0xe8e8e4, roughness: 0.4 }); break;
      case 'lampHead': m = this.std({ color: 0xfff8e6, emissive: 0xfff1cf, emissiveIntensity: 0.25, roughness: 0.1 }); break;
      case 'lampTail': m = this.std({ color: 0x9b1410, emissive: 0x5a0805, emissiveIntensity: 0.4, roughness: 0.2 }); break;
      case 'ledOff': m = this.std({ color: 0x3b0d0b, roughness: 0.3 }); break;
      case 'ledOn': m = this.std({ color: 0xff3b2b, emissive: 0xff2b1b, emissiveIntensity: 2.2, roughness: 0.3 }); break;
      case 'ceramic': { const t = this.maps('ceramic', ceramic, [2, 1], 1.5, Math.min(s, 512)); m = this.std({ ...t, roughness: 1 }); break; }
      case 'cork': { const t = this.maps('cork', cork, [2, 1], 1.2, Math.min(s, 512)); m = this.std({ ...t, roughness: 1 }); break; }
      case 'paper': m = this.std({ color: 0xf6f4ee, roughness: 0.9 }); break;
      case 'fabric': { const t = this.maps('fabric', fabric, [4, 4], 1, Math.min(s, 256)); m = this.std({ normalMap: t.normalMap, color: 0x34495e, roughness: 0.95, normalScale: new THREE.Vector2(0.5, 0.5) }); break; }
      case 'string': m = this.std({ color: 0xeae3d0, roughness: 0.9 }); break;
      case 'foam': m = this.std({ color: 0x2b6f9e, roughness: 0.95 }); break;
    }
    m.name = name; this.made.set(name, m); return m;
  }
  /** A one-off material that the library still disposes. */
  own<T extends THREE.Material>(m: T): T { this.extra.push(m); return m; }
  dispose() {
    const done = new Set<THREE.Texture>();
    for (const m of [...this.made.values(), ...this.extra]) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture && !done.has(v)) { v.dispose(); done.add(v); }
      m.dispose();
    }
    this.made.clear(); this.extra = [];
  }
}
