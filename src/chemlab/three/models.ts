// Procedural, low-poly laboratory equipment. Dimensions are in metres and are
// close to real school glassware, so liquid levels drawn from the engine's
// volumes look right. These meshes only display state; they compute no science.

import * as THREE from 'three';

// Borosilicate glass: physically based, reflects the room's environment map, alpha-blended rather than
// using a transmission pass (a second render of the scene, too costly for entry-level phones).
export const GLASS = new THREE.MeshPhysicalMaterial({ color: 0xeaf3f7, transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.47, specularIntensity: 1, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
/** The thicker, more visible rolled rim of a beaker or flask. */
const RIM = new THREE.MeshPhysicalMaterial({ color: 0xf2f8fb, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false });

const METAL = new THREE.MeshStandardMaterial({ color: 0xa9afb6, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.2 });
const DARK = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6 });
const WHITE = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.4 });
const PLASTIC = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 });

/** A vessel's inner profile: radius (m) at height y (m) above its base. Used for glass and liquid. */
export type Profile = [number, number][]; // [radius, y] from bottom to top

export interface ModelInfo {
  group: THREE.Group;
  /** Inner profile, if the item holds liquid. */
  profile?: Profile;
  /** Height of the opening above the base (for funnels resting on top). */
  topY: number;
  /** For drawing a fixed fill level (stock bottles) instead of the true volume. */
  fixedFill?: number;
  /** Displays to update with live text. */
  display?: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture };
  /** Moves an analogue indicator (thermometer thread, plunger, heater glow) to a value from the engine. */
  gauge?: (value: number) => void;
  /** Stretches a two-ended item (salt bridge) to a span in metres. */
  span?: (metres: number) => void;
  /** Liquid drawn opaque (porcelain basin) rather than through glass. */
  opaque?: boolean;
}

function lathe(profile: Profile, mat: THREE.Material, segments = 28): THREE.Mesh {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y));
  return new THREE.Mesh(new THREE.LatheGeometry(pts, segments), mat);
}

/** Volume (mL) of a profile filled to height h. 1 mL = 1e-6 m³. */
export function profileVolumeMl(profile: Profile, h: number): number {
  let v = 0;
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
    if (y1 <= y0) continue;
    const top = Math.min(h, y1); if (top <= y0) break;
    const r1c = r0 + (r1 - r0) * ((top - y0) / (y1 - y0));
    v += (Math.PI * (top - y0) / 3) * (r0 * r0 + r0 * r1c + r1c * r1c);
  }
  return v * 1e6;
}

/** Liquid height for a volume, by bisection on the profile. */
export function heightForVolume(profile: Profile, ml: number): number {
  const maxH = profile[profile.length - 1][1];
  if (ml <= 0) return 0;
  let lo = 0, hi = maxH;
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (profileVolumeMl(profile, mid) < ml) lo = mid; else hi = mid; }
  return Math.min(hi, maxH);
}

/** The liquid body for a fill height, as a closed lathe (bottom disc + walls + flat surface). */
export function liquidGeometry(profile: Profile, h: number): THREE.BufferGeometry | null {
  if (h <= 0.0005) return null;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0001, profile[0][1] + 0.0005)];
  for (let i = 0; i < profile.length; i++) {
    const [r, y] = profile[i];
    if (y >= h) {
      const [r0, y0] = profile[i - 1] ?? [r, 0];
      const rr = r0 + (r - r0) * ((h - y0) / Math.max(y - y0, 1e-6));
      pts.push(new THREE.Vector2(rr * 0.97, h)); break;
    }
    pts.push(new THREE.Vector2(r * 0.97, Math.max(y, 0.0005)));
    if (i === profile.length - 1) pts.push(new THREE.Vector2(r * 0.97, h));
  }
  pts.push(new THREE.Vector2(0.0001, h));
  return new THREE.LatheGeometry(pts, 24);
}

function label(text: string, w = 0.07, h = 0.045, bg = '#fbfaf5', fg = '#1d2430', sub?: string): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * (h / w));
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.font = 'bold 30px system-ui, sans-serif'; g.textAlign = 'center';
  const words = text.split(' '); const lines: string[] = []; let line = '';
  for (const w2 of words) { const t = line ? line + ' ' + w2 : w2; if (g.measureText(t).width > c.width - 20) { lines.push(line); line = w2; } else line = t; }
  if (line) lines.push(line);
  lines.slice(0, 3).forEach((l, i) => g.fillText(l, c.width / 2, 40 + i * 34));
  if (sub) { g.font = '22px system-ui, sans-serif'; g.fillStyle = '#b3261e'; g.fillText(sub, c.width / 2, c.height - 16); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
}

function displayPanel(w: number, h: number): { mesh: THREE.Mesh; canvas: HTMLCanvasElement; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = Math.round(256 * (h / w));
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture }));
  return { mesh, canvas, texture };
}

export function drawDisplay(d: { canvas: HTMLCanvasElement; texture: THREE.CanvasTexture }, text: string) {
  const g = d.canvas.getContext('2d')!;
  g.fillStyle = '#16251d'; g.fillRect(0, 0, d.canvas.width, d.canvas.height);
  g.fillStyle = '#9dfcb8'; g.font = `bold ${Math.round(d.canvas.height * 0.55)}px ui-monospace, monospace`; g.textAlign = 'right'; g.textBaseline = 'middle';
  g.fillText(text, d.canvas.width - 14, d.canvas.height / 2);
  d.texture.needsUpdate = true;
}

function graduationTexture(): THREE.CanvasTexture {
  // Burette scale: 0 at the top to 50 at the bottom, major marks every 1 mL, numbers every 5 mL.
  const c = document.createElement('canvas'); c.width = 64; c.height = 2048;
  const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(20,30,40,0.95)'; g.fillStyle = 'rgba(20,30,40,0.95)'; g.font = 'bold 22px system-ui';
  for (let ml = 0; ml <= 50; ml += 0.5) {
    const y = 20 + (ml / 50) * (c.height - 40);
    const major = ml % 1 === 0; const five = ml % 5 === 0;
    g.lineWidth = five ? 3 : 1.5; g.beginPath(); g.moveTo(0, y); g.lineTo(five ? 34 : major ? 22 : 12, y); g.stroke();
    if (five) g.fillText(String(ml), 36, y + 8);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

let gradTex: THREE.CanvasTexture | null = null;

/**
 * White printed volume marks on a beaker or measuring cylinder, drawn on a strip facing the viewer.
 * Each mark sits at the height that holds that volume in the vessel's own profile, so the print agrees
 * with the liquid the engine's volume draws. Marks are approximate, as on real beakers.
 */
function graduations(profile: Profile, maxMl: number, stepMl: number, labelEveryMl: number, radius: number): THREE.Mesh {
  const top = profile[profile.length - 1][1];
  const c = document.createElement('canvas'); c.width = 128; c.height = 512;
  const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffffff'; g.font = 'bold 30px Arial, Helvetica, sans-serif'; g.textBaseline = 'middle';
  for (let ml = stepMl; ml <= maxMl + 1e-9; ml += stepMl) {
    const y = c.height * (1 - heightForVolume(profile, ml) / top);
    const major = Math.abs(ml % labelEveryMl) < 1e-9;
    g.fillRect(6, y - 2, major ? 44 : 26, major ? 4 : 3);
    if (major) g.fillText(String(ml), 56, y + 1);
  }
  g.font = 'bold 22px Arial, Helvetica, sans-serif'; g.fillText('mL', 56, c.height - 22);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const arc = 0.95;
  const geo = new THREE.CylinderGeometry(radius, radius, top, 16, 1, true, -arc / 2, arc);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.FrontSide }));
  m.position.y = top / 2; m.renderOrder = 3; return m;
}

function rim(radius: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.0016, 6, 32), RIM); m.rotation.x = Math.PI / 2; m.position.y = y; return m;
}

/** A soft round shadow that grounds an item on the bench (cheaper than real shadow maps). */
let shadowTex: THREE.CanvasTexture | null = null;
export function contactShadow(w: number, d: number): THREE.Mesh {
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32); grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.25)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64); shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.8 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.0015; m.renderOrder = 1; m.userData.shadow = true; return m;
}

export const BURETTE = { tipToZero: 0.66, tipToFifty: 0.13, length: 0.74 }; // metres from the tip

export function buildModel(equipment: string, stockLabel?: { name: string; hazard?: string; solid?: boolean }): ModelInfo {
  const g = new THREE.Group();
  const add = (m: THREE.Object3D, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  switch (equipment) {
    case 'retort-stand': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.17), DARK), 0, 0.01, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.78, 10), METAL), 0, 0.4, -0.06);
      return { group: g, topY: 0.8 };
    }
    case 'burette-clamp': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), METAL), 0, 0, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 8), METAL), 0, 0, 0.05).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.02), PLASTIC(0xc23b22)), s * 0.012, 0, 0.1);
      return { group: g, topY: 0.03 };
    }
    case 'burette-50': {
      // Origin at the tip. Inner radius gives 50 mL over the graduated length.
      const r = 0.0055;
      const profile: Profile = [[0.0008, 0], [0.0012, 0.04], [0.002, 0.07], [r, 0.09], [r, BURETTE.length]];
      add(lathe([[0.0014, 0], [0.0018, 0.04], [0.003, 0.07], [r + 0.0012, 0.09], [r + 0.0012, BURETTE.length]], GLASS, 16));
      add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.008, 0.008), PLASTIC(0x2a6fd6)), 0.012, 0.055, 0); // tap
      gradTex ??= graduationTexture();
      const scale = new THREE.Mesh(new THREE.PlaneGeometry(0.012, BURETTE.tipToZero - BURETTE.tipToFifty + 0.02), new THREE.MeshBasicMaterial({ map: gradTex, transparent: true, depthWrite: false }));
      add(scale, 0, (BURETTE.tipToZero + BURETTE.tipToFifty) / 2, r + 0.0014);
      return { group: g, profile, topY: BURETTE.length };
    }
    case 'pipette-25': {
      const profile: Profile = [[0.0008, 0], [0.002, 0.1], [0.012, 0.13], [0.012, 0.19], [0.002, 0.22], [0.002, 0.42]];
      add(lathe(profile.map(([rr, y]) => [rr + 0.001, y] as [number, number]), GLASS, 14));
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0032, 0.0005, 4, 16), DARK), 0, 0.34, 0).rotation.x = Math.PI / 2; // mark
      add(new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), PLASTIC(0xd03a2f)), 0, 0.45, 0); // filler
      return { group: g, profile, topY: 0.47 };
    }
    case 'conical-flask-250': {
      const profile: Profile = [[0.043, 0.002], [0.043, 0.012], [0.018, 0.115], [0.016, 0.125], [0.016, 0.15]];
      add(lathe(profile.map(([rr, y]) => [rr + 0.0015, y] as [number, number]), GLASS, 36));
      g.add(rim(0.0175, 0.15));
      return { group: g, profile, topY: 0.15 };
    }
    case 'beaker-100': case 'beaker-250': {
      const big = equipment === 'beaker-250';
      const r = big ? 0.034 : 0.025, h = big ? 0.098 : 0.072;
      const profile: Profile = [[r, 0.002], [r, h]];
      add(lathe([[r + 0.0015, 0], [r + 0.0015, h]], GLASS, 36));
      add(new THREE.Mesh(new THREE.CircleGeometry(r + 0.0015, 36), GLASS), 0, 0.001, 0).rotation.x = -Math.PI / 2;
      g.add(rim(r + 0.0015, h));
      const spout = add(new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0015, 6, 12, Math.PI), RIM), -(r + 0.003), h + 0.0005, 0); spout.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      g.add(graduations(profile, big ? 250 : 100, big ? 25 : 10, big ? 50 : 20, r + 0.0018));
      return { group: g, profile, topY: h };
    }
    case 'volumetric-flask-250': {
      const profile: Profile = [[0.012, 0.002], [0.036, 0.012], [0.042, 0.04], [0.036, 0.07], [0.012, 0.085], [0.0072, 0.095], [0.0072, 0.215]];
      add(lathe(profile.map(([rr, y]) => [rr + 0.0015, y] as [number, number]), GLASS));
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0088, 0.0006, 4, 24), DARK), 0, 0.165, 0).rotation.x = Math.PI / 2; // calibration mark
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.016, 12), PLASTIC(0x2f8f5b)), 0, 0.224, 0); // stopper
      return { group: g, profile, topY: 0.215 };
    }
    case 'measuring-cylinder-50': {
      const profile: Profile = [[0.0115, 0.012], [0.0115, 0.185]];
      add(lathe([[0.013, 0.012], [0.013, 0.185]], GLASS));
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 6), new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.5 })), 0, 0.006, 0);
      g.add(rim(0.013, 0.185));
      g.add(graduations(profile, 50, 5, 10, 0.0133));
      return { group: g, profile, topY: 0.185 };
    }
    case 'funnel': {
      add(lathe([[0.002, -0.05], [0.003, 0], [0.034, 0.045], [0.035, 0.05]], GLASS, 20));
      return { group: g, topY: 0.05 };
    }
    case 'weighing-boat': {
      const profile: Profile = [[0.022, 0.001], [0.03, 0.012]];
      add(lathe([[0.022, 0], [0.03, 0.012]], new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, side: THREE.DoubleSide }), 4)).rotation.y = Math.PI / 4;
      return { group: g, profile, topY: 0.012 };
    }
    case 'balance': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.26), PLASTIC(0xe6e8eb)), 0, 0.04, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.006, 28), METAL), 0, 0.085, -0.02);
      const d = displayPanel(0.09, 0.03); d.mesh.rotation.x = -0.5; add(d.mesh, 0, 0.065, 0.125);
      drawDisplay(d, '0.00 g');
      return { group: g, topY: 0.088, display: d };
    }
    case 'ph-meter': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.12), PLASTIC(0x3a4b5c)), 0, 0.015, 0);
      const d = displayPanel(0.06, 0.025); d.mesh.rotation.x = -Math.PI / 2; add(d.mesh, 0, 0.031, -0.02);
      drawDisplay(d, '---');
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 10), GLASS), 0.05, 0.08, 0.04);
      return { group: g, topY: 0.03, display: d };
    }
    case 'white-tile': { add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.008, 0.15), WHITE), 0, 0.004, 0); return { group: g, topY: 0.008 }; }
    case 'goggles': {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.006, 6, 20, Math.PI), PLASTIC(0x222222)); add(strap, 0, 0.03, 0);
      for (const s of [-1, 1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.5 })), s * 0.032, 0.03, 0.02).rotation.x = Math.PI / 2;
      return { group: g, topY: 0.05 };
    }
    case 'gloves': { add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.09), PLASTIC(0x4a7bd8)), 0, 0.015, 0); return { group: g, topY: 0.03 }; }
    case 'lab-coat': { add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.6, 0.08), WHITE), 0, 0.3, 0); return { group: g, topY: 0.6 }; }
    case 'stock-bottle': {
      const solid = !!stockLabel?.solid;
      const profile: Profile = solid ? [[0.035, 0.004], [0.035, 0.1]] : [[0.048, 0.004], [0.048, 0.13], [0.018, 0.165], [0.016, 0.19]];
      const mat = solid ? new THREE.MeshStandardMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.4, depthWrite: false }) : new THREE.MeshStandardMaterial({ color: 0x8a5a2b, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide });
      add(lathe(profile.map(([rr, y]) => [rr + 0.002, y] as [number, number]), mat));
      add(new THREE.Mesh(new THREE.CylinderGeometry(solid ? 0.037 : 0.019, solid ? 0.037 : 0.019, 0.02, 16), PLASTIC(0x1f1f1f)), 0, solid ? 0.11 : 0.2, 0);
      if (stockLabel) add(label(stockLabel.name, solid ? 0.06 : 0.08, solid ? 0.05 : 0.06, '#fbfaf5', '#1d2430', stockLabel.hazard), 0, solid ? 0.05 : 0.07, (solid ? 0.035 : 0.048) + 0.004);
      return { group: g, profile, topY: solid ? 0.12 : 0.21, fixedFill: solid ? 0.6 : 0.7 };
    }
    case 'wash-bottle': {
      const profile: Profile = [[0.035, 0.003], [0.035, 0.12], [0.012, 0.14]];
      add(lathe(profile.map(([rr, y]) => [rr + 0.0015, y] as [number, number]), new THREE.MeshStandardMaterial({ color: 0xf2f6fa, transparent: true, opacity: 0.55, depthWrite: false })));
      const nozzle = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.003, 0.07, 8), PLASTIC(0xffffff)), 0.015, 0.16, 0); nozzle.rotation.z = -0.9;
      add(label('Distilled water', 0.06, 0.03), 0, 0.06, 0.038);
      return { group: g, profile, topY: 0.14, fixedFill: 0.6 };
    }
    case 'dropper-bottle': {
      const profile: Profile = [[0.016, 0.003], [0.016, 0.055]];
      add(lathe([[0.018, 0], [0.018, 0.058]], new THREE.MeshStandardMaterial({ color: 0x6b3a1e, transparent: true, opacity: 0.6, depthWrite: false })));
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.03, 10), PLASTIC(0x111111)), 0, 0.073, 0);
      if (stockLabel) add(label(stockLabel.name.replace(/ indicator/i, ''), 0.035, 0.025), 0, 0.03, 0.019);
      return { group: g, profile, topY: 0.09, fixedFill: 0.7 };
    }
    case 'hotplate': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.22), PLASTIC(0xe9e9e4)), 0, 0.035, 0);
      const plateMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.4, emissive: 0xff3300, emissiveIntensity: 0 });
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 32), plateMat), 0, 0.075, -0.01);
      const dial = add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 16), PLASTIC(0x222222)), 0.06, 0.035, 0.112); dial.rotation.x = Math.PI / 2;
      const d = displayPanel(0.06, 0.02); add(d.mesh, -0.04, 0.035, 0.111); drawDisplay(d, 'HEAT 0');
      return { group: g, topY: 0.08, display: d, gauge: (v) => { plateMat.emissiveIntensity = v * 0.08; dial.rotation.y = v * 0.7; } };
    }
    case 'thermometer': {
      // Origin at the bulb. Scale −10 to 110 °C over 0.24 m.
      // A white enamel backing strip carries the printed scale, so the red thread is readable at arm's length.
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0042, 0.3, 12), GLASS), 0, 0.15, 0);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.0052, 12, 10), PLASTIC(0xc0392b)), 0, 0.004, 0);
      const sc = document.createElement('canvas'); sc.width = 64; sc.height = 1024; const sg = sc.getContext('2d')!;
      sg.fillStyle = '#fbfbf7'; sg.fillRect(0, 0, 64, 1024); sg.fillStyle = '#1d2430'; sg.font = 'bold 22px Arial, Helvetica, sans-serif'; sg.textBaseline = 'middle';
      const yOf = (t: number) => 1024 * (1 - (0.03 + ((t + 10) / 120) * 0.24 - 0.006 - 0.02) / 0.26);
      for (let t = -10; t <= 110; t += 2) { const y = yOf(t); const ten = t % 10 === 0; sg.fillRect(0, y - (ten ? 2 : 1), ten ? 26 : 14, ten ? 4 : 2); if (ten && t % 20 === 0) sg.fillText(String(t), 28, y); }
      const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
      add(new THREE.Mesh(new THREE.PlaneGeometry(0.0068, 0.26), new THREE.MeshBasicMaterial({ map: st })), 0, 0.15, -0.0012);
      const thread = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 1, 6), PLASTIC(0xc0392b)), 0, 0.03, 0.0006);
      const set = (t: number) => { const h = Math.max(0.002, 0.03 + ((Math.max(-10, Math.min(110, t)) + 10) / 120) * 0.24 - 0.006); thread.scale.y = h; thread.position.y = 0.006 + h / 2; };
      set(22);
      return { group: g, topY: 0.3, gauge: set };
    }
    case 'stopwatch': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.08), PLASTIC(0x1f3b5c)), 0, 0.009, 0);
      const d = displayPanel(0.045, 0.02); d.mesh.rotation.x = -Math.PI / 2; add(d.mesh, 0, 0.0185, -0.008); drawDisplay(d, '0:00');
      return { group: g, topY: 0.02, display: d };
    }
    case 'test-tube': {
      const profile: Profile = [[0.003, 0.002], [0.0075, 0.008], [0.0075, 0.15]];
      add(lathe(profile.map(([rr, y]) => [rr + 0.001, y] as [number, number]), GLASS, 14));
      return { group: g, profile, topY: 0.15 };
    }
    case 'evaporating-basin': {
      const profile: Profile = [[0.02, 0.004], [0.045, 0.025], [0.055, 0.04]];
      const porcelain = new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.35, side: THREE.DoubleSide });
      add(lathe([[0.022, 0], [0.047, 0.023], [0.058, 0.04]], porcelain, 28));
      return { group: g, profile, topY: 0.04, opaque: true };
    }
    case 'filter-funnel': {
      add(lathe([[0.003, -0.07], [0.004, 0], [0.048, 0.06], [0.05, 0.065]], GLASS, 20));
      add(lathe([[0.003, 0.002], [0.044, 0.058]], new THREE.MeshStandardMaterial({ color: 0xfafafa, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }), 6));
      const profile: Profile = [[0.003, 0.003], [0.043, 0.057]];
      return { group: g, profile, topY: 0.065 };
    }
    case 'gas-syringe-100': {
      // Horizontal barrel; origin under the nozzle end. 100 mL over 0.16 m.
      const barrel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.2, 18, 1, true), GLASS), 0.1, 0, 0); barrel.rotation.z = Math.PI / 2;
      const plunger = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.012, 18), PLASTIC(0x333333)), 0.02, 0, 0); plunger.rotation.z = Math.PI / 2;
      const rod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.18, 8), GLASS), 0.11, 0, 0); rod.rotation.z = Math.PI / 2;
      const tube = add(new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 0.14, 6), PLASTIC(0xd8d2c0)), -0.03, -0.06, 0); tube.rotation.z = 0.6;
      add(label('0 — 100 mL', 0.06, 0.016), 0.1, 0.02, 0.017);
      return { group: g, topY: 0.02, gauge: (ml) => { const x = 0.02 + (Math.max(0, Math.min(100, ml)) / 100) * 0.16; plunger.position.x = x; rod.position.x = x + 0.09; } };
    }
    case 'boyle-apparatus': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.12), DARK), 0, 0.01, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.5, 8), METAL), -0.06, 0.26, -0.03);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 18, 1, true), GLASS), 0, 0.16, 0);
      const air = add(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1, 18), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.25, depthWrite: false })), 0, 0.06, 0);
      const plunger = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.012, 18), PLASTIC(0x333333)), 0, 0.2, 0);
      const rod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 8), METAL), 0, 0.28, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 6), PLASTIC(0xd8d2c0)), 0, 0.03, 0);
      const gaugeBody = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 28), METAL), 0.0, 0.42, 0.0); gaugeBody.rotation.x = Math.PI / 2;
      const d = displayPanel(0.07, 0.025); add(d.mesh, 0, 0.42, 0.011); drawDisplay(d, '--- kPa');
      add(label('20 — 60 mL', 0.05, 0.016), 0.03, 0.16, 0.017);
      const set = (ml: number) => { const top = 0.05 + (Math.max(20, Math.min(60, ml)) / 60) * 0.2; plunger.position.y = top; rod.position.y = top + 0.085; air.scale.y = top - 0.05; air.position.y = 0.05 + (top - 0.05) / 2; };
      set(60);
      return { group: g, topY: 0.47, display: d, gauge: set };
    }
    case 'voltmeter': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.14), PLASTIC(0xf2c230)), 0, 0.0175, 0);
      const d = displayPanel(0.07, 0.03); d.mesh.rotation.x = -Math.PI / 2; add(d.mesh, 0, 0.0355, -0.02); drawDisplay(d, '0.00 V');
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.01, 10), PLASTIC(0xc0392b)), 0.02, 0.04, 0.045);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.01, 10), PLASTIC(0x111111)), -0.02, 0.04, 0.045);
      return { group: g, topY: 0.04, display: d };
    }
    case 'zinc-electrode': case 'copper-electrode': {
      const metal = new THREE.MeshStandardMaterial({ color: equipment === 'zinc-electrode' ? 0xa7adb3 : 0xb8733d, metalness: 0.85, roughness: 0.35 });
      add(new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.12, 0.002), metal), 0, 0.06, 0);
      return { group: g, topY: 0.12 };
    }
    case 'salt-bridge': {
      const mat = new THREE.MeshStandardMaterial({ color: 0xeef6fa, transparent: true, opacity: 0.6, roughness: 0.2 });
      const legA = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 8), mat), -0.07, 0.05, 0);
      const legB = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 8), mat), 0.07, 0.05, 0);
      const bar = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 8), mat), 0, 0.1, 0); bar.rotation.z = Math.PI / 2; bar.scale.y = 0.14;
      const span = (d: number) => { legA.position.x = -d / 2; legB.position.x = d / 2; bar.scale.y = d; };
      return { group: g, topY: 0.1, span };
    }
    default: {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06), PLASTIC(0x999999)), 0, 0.03, 0);
      return { group: g, topY: 0.06 };
    }
  }
}

/**
 * First-person hands: a sculpted palm, three-segment fingers with knuckles, a two-segment thumb, a wrist and
 * a sleeve cuff, relaxed and slightly curled as if ready to grasp. Gloves and coat sleeves change the look.
 */
export function buildHand(side: 1 | -1): { group: THREE.Group; skin: THREE.MeshStandardMaterial; sleeve: THREE.MeshStandardMaterial; grip: THREE.Object3D } {
  const skin = new THREE.MeshStandardMaterial({ color: 0xa8775a, roughness: 0.62, metalness: 0, envMapIntensity: 0.35 });
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x3c4a5d, roughness: 0.9 });
  const group = new THREE.Group();
  // Palm: a flattened rounded block, narrower at the wrist.
  const palmGeo = new THREE.SphereGeometry(1, 20, 14); palmGeo.scale(0.041, 0.016, 0.05);
  const pos = palmGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); const taper = 1 - Math.max(0, z / 0.05) * 0.22; pos.setX(i, pos.getX(i) * taper); }
  palmGeo.computeVertexNormals();
  const palm = new THREE.Mesh(palmGeo, skin); group.add(palm);
  // Fingers: index to little, each three segments that curl progressively.
  const lengths = [[0.024, 0.016, 0.013], [0.027, 0.018, 0.014], [0.025, 0.017, 0.013], [0.019, 0.013, 0.011]];
  const radii = [0.0082, 0.0084, 0.008, 0.007];
  for (let f = 0; f < 4; f++) {
    const x = -side * (0.025 - f * 0.0168);
    let joint: THREE.Object3D = new THREE.Object3D(); joint.position.set(x, 0.002, -0.045 + Math.abs(f - 1.3) * 0.003); joint.rotation.x = -0.12 - f * 0.04; group.add(joint);
    for (let k = 0; k < 3; k++) {
      const len = lengths[f][k]; const r = radii[f] * (1 - k * 0.1);
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), skin); seg.rotation.x = Math.PI / 2; seg.position.z = -len / 2; joint.add(seg);
      const next = new THREE.Object3D(); next.position.z = -len; next.rotation.x = -0.16 - k * 0.08; joint.add(next); joint = next;
    }
  }
  // Thumb: from the side of the palm, angled in.
  let tj: THREE.Object3D = new THREE.Object3D(); tj.position.set(-side * 0.038, -0.004, -0.008); tj.rotation.set(-0.2, -side * 0.75, -side * 0.5); group.add(tj);
  for (const [len, r] of [[0.024, 0.0105], [0.02, 0.0092]] as [number, number][]) {
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), skin); seg.rotation.x = Math.PI / 2; seg.position.z = -len / 2; tj.add(seg);
    const next = new THREE.Object3D(); next.position.z = -len; next.rotation.x = -0.3; next.rotation.y = -side * 0.2; tj.add(next); tj = next;
  }
  // Wrist and forearm with a cuff.
  const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.05, 16), skin); wrist.rotation.x = Math.PI / 2; wrist.position.set(0, -0.002, 0.065); wrist.scale.set(1, 1, 0.72); group.add(wrist);
  const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.3, 18), sleeve); forearm.rotation.x = Math.PI / 2; forearm.position.set(0, -0.004, 0.235); group.add(forearm);
  const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.005, 6, 20), sleeve); cuff.position.set(0, -0.004, 0.088); group.add(cuff);
  const grip = new THREE.Object3D(); grip.position.set(0, 0.02, -0.07); group.add(grip);
  return { group, skin, sleeve, grip };
}
