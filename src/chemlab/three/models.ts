// Procedural, low-poly laboratory equipment. Dimensions are in metres and are
// close to real school glassware, so liquid levels drawn from the engine's
// volumes look right. These meshes only display state; they compute no science.

import * as THREE from 'three';
import { canvasTexture, rbox } from '../../science/stage/geometry';
import { dress, type Look } from '../../science/stage/look';
import { KNOB_SWEEP, knob, knobAngle, multimeter } from '../../science/stage/objects/instruments';
import { lcd, printed, wrapLabel, type Lcd } from '../../science/stage/objects/parts';
import { balance, stopwatch } from '../../science/stage/objects/stands';
import { grains } from './grains';
import type { StockLabel } from './stock';

// Borosilicate glass: physically based, reflects the room's environment map, alpha-blended rather than
// using a transmission pass (a second render of the scene, too costly for entry-level phones).
export const GLASS = new THREE.MeshPhysicalMaterial({ color: 0xeaf3f7, transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.47, specularIntensity: 1, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
/** The same glass for closed, thick-walled solids: only front faces, or each wall would draw four layers. */
const GLASS_SOLID = GLASS.clone(); GLASS_SOLID.side = THREE.FrontSide; GLASS_SOLID.opacity = 0.1; // two faces show, not one
/** Brown glass, for what light decomposes (silver nitrate). */
const AMBER = new THREE.MeshPhysicalMaterial({ color: 0x8a4a16, transparent: true, opacity: 0.5, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.5, depthWrite: false }); dress(AMBER, { glass: { edge: 0.88, tint: 0x6a3a14 } });
// Real glassware is seen mostly by its edges, where the eye looks through more glass.
const EDGE = 0x8ea6ab;
dress(GLASS, { glass: { edge: 0.6, tint: EDGE } }); dress(GLASS_SOLID, { glass: { edge: 0.62, tint: EDGE } });
/** The thicker, more visible rolled rim of a beaker or flask. */
const RIM = new THREE.MeshPhysicalMaterial({ color: 0xf2f8fb, transparent: true, opacity: 0.55, roughness: 0.05, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false });

dress(RIM, { glass: { edge: 0.8, tint: EDGE } });

/** Fine moulding grain of plastic, sand-cast iron, brushed aluminium. */
const MOULDED: Look = { grain: { size: 0.0011, bump: 0.00003, rough: 0.1, tone: 0.012 } };
const CASTING: Look = { grain: { size: 0.0016, bump: 0.00016, rough: 0.14, tone: 0.05 } };
const BRUSHED: Look = { grain: { size: 0.0009, bump: 0.000012, rough: 0.12, tone: 0.03, stretch: [0.03, 1, 1] } };
const METAL = new THREE.MeshStandardMaterial({ color: 0xb7bcc1, roughness: 0.26, metalness: 1, envMapIntensity: 1.1 });
/** Cast-iron retort-stand base: a dark enamelled casting, slightly rough. */
const CAST = new THREE.MeshStandardMaterial({ color: 0x2c3540, roughness: 0.55, metalness: 0.35 }); dress(CAST, CASTING);
/** PTFE stopcock key and the cork pads of clamp jaws. */
const PTFE = dress(new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.35 }), { scatter: { colour: 0xfff4e2, strength: 0.5 } });
const CORK = dress(new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 0.9 }), { grain: { size: 0.0012, bump: 0.0002, rough: 0.05, tone: 0.14 } });
/** Brushed aluminium hotplate top. */
const ALU = dress(new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.38, metalness: 1, envMapIntensity: 0.9 }), BRUSHED);
const DARK = dress(new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6 }), MOULDED);
const WHITE = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.4 });
const PLASTIC = (c: number) => dress(new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }), MOULDED);

/** Ends of the salt bridge as it is stored and carried (m apart). */
export const SPAN = 0.14;
/** How the odd-shaped pieces are carried: turned upright, held at a given height, or in both hands. */
export function heldLike(equipment: string): { turn: THREE.Quaternion; at?: number; two?: boolean } {
  const turn = (x: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, 0, z));
  if (equipment === 'gas-syringe-100') return { turn: turn(0, Math.PI / 2), at: 0.105 }; // round the barrel
  if (equipment === 'burette-clamp') return { turn: turn(-Math.PI / 2, 0), at: 0.052 }; // by its arm
  if (equipment === 'ph-meter') return { turn: turn(0, 0), at: 0.015, two: true }; // by the meter, never by the electrode
  if (equipment === 'voltmeter') return { turn: turn(0, 0), two: true };
  return { turn: turn(0, 0) };
}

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
  display?: Lcd;
  /** Moves an analogue indicator (thermometer thread, plunger, heater glow) to a value from the engine. */
  gauge?: (value: number) => void;
  /** What the learner works by hand: a knob or tap that turns, a plunger that slides, a button. */
  hold?: THREE.Object3D;
  /** The value under a pointer ray, for a part that slides (the Boyle plunger). */
  along?: (ray: THREE.Ray) => number | null;
  /** Sockets for the test leads. */
  sockets?: { red: THREE.Vector3; black: THREE.Vector3 };
  /** Puts the pH electrode into a vessel (offset from the meter), or back on its rest. */
  dip?: (to: THREE.Vector3 | null) => void;
  /** Shown only while the item stands by itself (the rack of a test tube). */
  rest?: THREE.Object3D;
  /** Stretches a two-ended item (salt bridge) to a span in metres. */
  span?: (metres: number) => void;
  /** Liquid drawn opaque (porcelain basin) rather than through glass. */
  opaque?: boolean;
}

/**
 * A glass vessel with real wall thickness, turned from its inner profile (the one the liquid follows):
 * outer wall, a lip over the rim, the inner wall and a thick base. Both faces catch the room's
 * reflections and the lip shows the glass edge, as borosilicate does. The inner profile, and so every
 * liquid level the engine's volume draws, is unchanged.
 */
function glassVessel(inner: Profile, wall = 0.0014, mat: THREE.Material = GLASS_SOLID, segments = 48): THREE.Mesh {
  const base = inner[0][1];
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0004, 0)];
  pts.push(new THREE.Vector2(inner[0][0] + wall * 0.6, 0));
  for (const [r, y] of inner) pts.push(new THREE.Vector2(r + wall, Math.max(y, base * 0.5)));
  const [rt, yt] = inner[inner.length - 1];
  pts.push(new THREE.Vector2(rt + wall * 0.5, yt + wall * 0.4), new THREE.Vector2(rt, yt));
  for (let i = inner.length - 2; i >= 0; i--) pts.push(new THREE.Vector2(inner[i][0], inner[i][1]));
  pts.push(new THREE.Vector2(0.0004, base));
  return new THREE.Mesh(new THREE.LatheGeometry(pts, segments), mat);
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

/** How far water climbs the glass at the wall, for a liquid surface of radius r (m) filled to height h: about
 *  2 mm in wide vessels, less in narrow tubes, falling off over the capillary length of water (2.7 mm). */
export function meniscusRise(r: number, h: number, at: number): number {
  const edge = Math.min(0.0022, r * 0.45, h * 0.5), flat = Math.exp(-r / 0.0027);
  return edge * (Math.exp(-(r - at) / 0.0027) - flat) / (1 - flat);
}

/** The liquid body for a fill height, as a closed lathe: bottom disc, walls and a surface that curves up at
 *  the glass. The bottom of the meniscus is exactly at h, the level the engine's volume gives, because
 *  that is the point a learner is taught to read. */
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
    if (i === 0 && h > y + 0.002) pts.push(new THREE.Vector2(r * 0.97, Math.max(y, 0.0005) + 0.0005)); // keeps the bottom corner crisp, so the wall is lit as a wall
    if (i === profile.length - 1) pts.push(new THREE.Vector2(r * 0.97, h));
  }
  const R = pts[pts.length - 1].x; pts.pop();
  pts.push(new THREE.Vector2(R, h + meniscusRise(R, h, R) * 0.8));
  for (const k of [1, 0.985, 0.96, 0.92, 0.86, 0.76, 0.6, 0.35]) pts.push(new THREE.Vector2(R * k, h + meniscusRise(R, h, R * k)));
  pts.push(new THREE.Vector2(0.0001, h));
  return new THREE.LatheGeometry(pts, 40);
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

/** A curved patch that follows a vessel's own wall, just outside the glass, facing the reader: for printing on it. */
function onGlass(profile: Profile, y0: number, y1: number, arc: number, out: number, map: THREE.Texture): THREE.Mesh {
  const at = (y: number) => { for (let i = 1; i < profile.length; i++) if (y <= profile[i][1]) { const [r0, a] = profile[i - 1], [r1, b] = profile[i]; return r0 + (r1 - r0) * Math.max(0, (y - a) / Math.max(b - a, 1e-6)); } return profile[profile.length - 1][0]; };
  const pts = Array.from({ length: 25 }, (_, i) => { const y = y0 + ((y1 - y0) * i) / 24; return new THREE.Vector2(at(y) + out, y); });
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 20, -arc / 2, arc), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.FrontSide })); m.renderOrder = 3; return m;
}
/**
 * White printed volume marks on a beaker, flask or measuring cylinder, on the side facing the reader. Each
 * mark sits at the height that holds that volume in the vessel's own profile, so the print agrees with the
 * liquid the engine's volume draws. Marks are approximate, as on real beakers.
 */
function graduations(profile: Profile, maxMl: number, stepMl: number, labelEveryMl: number): THREE.Mesh {
  const top = Math.min(profile[profile.length - 1][1], heightForVolume(profile, maxMl) + 0.012), W = 256, H = 1024;
  const c = canvasTexture(W, H, (g) => {
    g.fillStyle = '#ffffff'; g.font = 'bold 54px Arial'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(30,45,55,0.75)'; g.shadowBlur = 5;
    for (let ml = stepMl; ml <= maxMl + 1e-9; ml += stepMl) {
      const y = H * (1 - heightForVolume(profile, ml) / top), major = Math.abs(ml % labelEveryMl) < 1e-9;
      g.fillRect(10, y - 4, major ? 88 : 52, major ? 8 : 6); if (major) g.fillText(ml === maxMl ? `${ml} mL` : String(ml), 108, y + 2, 144);
    }
  });
  return onGlass(profile, profile[0][1], top, 1.15, 0.0019, c.tex);
}

/** A printed scale on a flat strip: a tick at each position along it (fraction 0..1), longer and numbered where asked. */
function scaleStrip(length: number, depth: number, marks: { at: number; label?: string }[], vertical: boolean): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = vertical ? 128 : 1024; c.height = vertical ? 1024 : 128;
  const g = c.getContext('2d')!; g.fillStyle = '#1d2430'; g.font = 'bold 34px Arial, Helvetica, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
  for (const m of marks) {
    const long = m.label ? 52 : 28;
    if (vertical) { const y = c.height * (1 - m.at); g.fillRect(0, y - 2, long, 4); if (m.label) g.fillText(m.label, 92, y); }
    else { const x = c.width * m.at; g.fillRect(x - 2, 0, 4, long); if (m.label) g.fillText(m.label, x, 92); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(vertical ? depth : length, vertical ? length : depth), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
}

/** A ribbed screw cap, centred on its own middle. */
function ribbed(r: number, h: number, mat: THREE.Material): THREE.Mesh {
  const n = 40, g = new THREE.LatheGeometry([[r, -h / 2], [r, h * 0.36], [r * 0.95, h * 0.47], [r * 0.88, h / 2], [0.0002, h / 2]].map(([a, b]) => new THREE.Vector2(a, b)), n * 4), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) < h * 0.4) { const k = 1 - 0.03 * (0.5 + 0.5 * Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * n)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals(); return new THREE.Mesh(g, mat);
}
function rim(radius: number, y: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.0016, 10, 48), RIM); m.rotation.x = Math.PI / 2; m.position.y = y; return m;
}

/** A soft round shadow that grounds an item on the bench (cheaper than real shadow maps). */
let shadowTex: THREE.CanvasTexture | null = null;
export function contactShadow(w: number, d: number, opacity = 0.8): THREE.Mesh {
  if (!shadowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32); grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.25)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64); shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.0015; m.renderOrder = 1; m.userData.shadow = true; return m;
}

/** Light that has passed through a liquid and landed beside the vessel: tinted by the solution's own colour,
 *  as on a real bench (bright and colourless for water). */
let poolTex: THREE.CanvasTexture | null = null;
export function lightPool(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  if (!poolTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 1, 32, 32, 32); grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64); poolTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false }));
  m.rotation.set(-Math.PI / 2, 0, 0); m.position.y = 0.0019; m.renderOrder = 1; m.userData.shadow = true; return m;
}

/**
 * Volumetric glassware whose printed mark must hold its nominal volume. The bulb's shape is fixed and its
 * radius solved (by bisection) so the drawn glass holds exactly that volume up to the mark: a correct fill
 * then reaches the mark on screen, as the engine says it does.
 */
function calibrated(shape: (k: number) => Profile, mark: number, nominalMl: number): Profile {
  let lo = 0.3, hi = 2;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (profileVolumeMl(shape(mid), mark) < nominalMl) lo = mid; else hi = mid; }
  return shape((lo + hi) / 2);
}
/** A smooth bulb sampled from a few control points (Catmull-Rom through them), radii scaled by k. */
function smoothBulb(controls: [number, number][], k: number, samples = 18): Profile {
  const curve = new THREE.SplineCurve(controls.map(([r, y]) => new THREE.Vector2(r * k, y)));
  return curve.getPoints(samples).map((v) => [v.x, v.y] as [number, number]);
}
export const VOLUMETRIC_MARK = 0.165, PIPETTE_MARK = 0.34;
/** 250 mL volumetric flask: flat-based pear bulb, a 14.4 mm neck, the mark 70 mm up the neck. */
export const VOLUMETRIC_PROFILE: Profile = calibrated((k) => [
  ...smoothBulb([[0.03, 0.002], [0.04, 0.016], [0.041, 0.038], [0.034, 0.064], [0.018, 0.084]], k),
  [0.0072, 0.095], [0.0072, 0.215],
], VOLUMETRIC_MARK, 250);
/** 25 mL bulb pipette: tapered tip, cylindrical bulb with rounded shoulders, the mark on the upper stem. */
export const PIPETTE_PROFILE: Profile = calibrated((k) => [
  [0.0008, 0], [0.002, 0.1], ...smoothBulb([[0.004, 0.112], [0.012, 0.13], [0.012, 0.19], [0.004, 0.208]], k, 12).slice(0), [0.002, 0.22], [0.002, 0.42],
], PIPETTE_MARK, 25);

/** The plunger face in the gas syringe and the Boyle tube, for a volume. The printed marks use the same numbers. */
export const syringeFaceX = (ml: number) => 0.02 + (Math.max(0, Math.min(100, ml)) / 100) * 0.16;
export const boyleFaceY = (ml: number) => 0.05 + (Math.max(20, Math.min(60, ml)) / 60) * 0.2;
const PLUNGER_HALF = 0.006;

export const BURETTE = { tipToZero: 0.66, tipToFifty: 0.13, length: 0.74 }; // metres from the tip

/** Top of the retort stand's base (m). The tile and flask under a burette stand on it; drawn lower, the base
 *  would hide the shallow liquid whose colour shows the end point. */
export const STAND_BASE = 0.02;

export function buildModel(equipment: string, stock?: StockLabel): ModelInfo {
  const g = new THREE.Group();
  const add = (m: THREE.Object3D, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  switch (equipment) {
    case 'retort-stand': {
      // Enamelled cast-iron base with a raised boss the rod screws into; stainless rod with a rounded top.
      add(new THREE.Mesh(rbox(0.26, STAND_BASE, 0.17, 0.006, 3), CAST), 0, STAND_BASE / 2, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.016, 20), CAST), 0, 0.028, -0.06);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.78, 16), METAL), 0, 0.4, -0.06);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), METAL), 0, 0.79, -0.06);
      for (const x of [-0.115, 0.115]) for (const z of [-0.07, 0.07]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.003, 12), DARK), x, 0.0015, z);
      return { group: g, topY: 0.8 };
    }
    case 'burette-clamp': {
      // Boss head (cast, with two thumb screws), a stainless arm and a two-prong jaw with cork pads.
      add(new THREE.Mesh(rbox(0.03, 0.03, 0.03, 0.004, 2), CAST), 0, 0, 0);
      for (const [x, z, ry] of [[-0.022, 0, Math.PI / 2], [0, -0.022, 0]] as const) {
        const screw = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.014, 8), METAL), x, 0, z); screw.rotation.set(Math.PI / 2, 0, ry);
        const head = add(new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.006, 12), DARK), x * 1.45, 0, z * 1.45); head.rotation.set(Math.PI / 2, 0, ry);
      }
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.09, 12), METAL), 0, 0, 0.06).rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        add(new THREE.Mesh(rbox(0.004, 0.022, 0.03, 0.0015, 1), METAL), s * 0.011, 0, 0.1);
        add(new THREE.Mesh(rbox(0.003, 0.02, 0.024, 0.001, 1), CORK), s * 0.0075, 0, 0.1);
      }
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0018, 0.0018, 0.03, 8), METAL), 0, 0, 0.1).rotation.z = Math.PI / 2;
      return { group: g, topY: 0.03 };
    }
    case 'burette-50': {
      // Origin at the tip. Inner radius gives 50 mL over the graduated length.
      const r = 0.0055;
      const profile: Profile = [[0.0008, 0], [0.0012, 0.04], [0.002, 0.07], [r, 0.09], [r, BURETTE.length]];
      add(glassVessel(profile, 0.0012, GLASS_SOLID, 24));
      // PTFE stopcock: a glass barrel across the stem, a white key through it and a blue lever handle.
      const barrel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 16), GLASS), 0, 0.055, 0); barrel.rotation.z = Math.PI / 2;
      const key = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0028, 0.03, 16), PTFE), 0.002, 0.055, 0); key.rotation.z = Math.PI / 2;
      const tap = add(new THREE.Mesh(rbox(0.005, 0.026, 0.008, 0.002, 2), PLASTIC(0x2a6fd6)), 0.018, 0.055, 0); // tap lever: across the stem when closed
      tap.rotation.x = Math.PI / 2;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 12), PLASTIC(0x2a6fd6)), -0.0125, 0.055, 0).rotation.z = Math.PI / 2; // retaining nut
      gradTex ??= graduationTexture();
      const scale = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.0014, r + 0.0014, BURETTE.tipToZero - BURETTE.tipToFifty + 0.02, 16, 1, true, -0.9, 1.8), new THREE.MeshBasicMaterial({ map: gradTex, transparent: true, depthWrite: false })); scale.renderOrder = 3;
      add(scale, 0, (BURETTE.tipToZero + BURETTE.tipToFifty) / 2, 0);
      return { group: g, profile, topY: BURETTE.length, hold: tap };
    }
    case 'pipette-25': {
      const profile = PIPETTE_PROFILE;
      add(glassVessel(profile, 0.001, GLASS_SOLID, 24));
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0032, 0.0005, 4, 16), DARK), 0, PIPETTE_MARK, 0).rotation.x = Math.PI / 2; // 25 mL mark
      add(new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 10), PLASTIC(0xd03a2f)), 0, 0.45, 0); // filler
      return { group: g, profile, topY: 0.47 };
    }
    case 'conical-flask-250': {
      const profile: Profile = [[0.043, 0.002], [0.043, 0.012], [0.018, 0.115], [0.016, 0.125], [0.016, 0.15]];
      add(glassVessel(profile, 0.0015));
      g.add(rim(0.0175, 0.15)); g.add(graduations(profile, 250, 25, 50));
      return { group: g, profile, topY: 0.15 };
    }
    case 'beaker-100': case 'beaker-250': {
      const big = equipment === 'beaker-250';
      const r = big ? 0.034 : 0.025, h = big ? 0.098 : 0.072;
      const profile: Profile = [[r, 0.002], [r, h]];
      add(glassVessel(profile, 0.0015));
      g.add(rim(r + 0.0015, h));
      const spout = add(new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0015, 6, 12, Math.PI), RIM), -(r + 0.003), h + 0.0005, 0); spout.rotation.set(Math.PI / 2, 0, Math.PI / 2);
      g.add(graduations(profile, big ? 250 : 100, big ? 25 : 10, big ? 50 : 20));
      return { group: g, profile, topY: h };
    }
    case 'volumetric-flask-250': {
      const profile = VOLUMETRIC_PROFILE;
      add(glassVessel(profile, 0.0015));
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0088, 0.0006, 4, 24), DARK), 0, VOLUMETRIC_MARK, 0).rotation.x = Math.PI / 2; // 250 mL calibration mark
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.008, 0.016, 24), PLASTIC(0x2f8f5b)), 0, 0.224, 0); // stopper
      const print = canvasTexture(256, 160, (c) => { c.fillStyle = '#fff'; c.shadowColor = 'rgba(30,45,55,0.75)'; c.shadowBlur = 5; c.textAlign = 'center'; c.font = 'bold 74px Arial'; c.fillText('250 mL', 128, 78); c.font = 'bold 38px Arial'; c.fillText('In 20 °C', 128, 132); });
      g.add(onGlass(profile, 0.028, 0.05, 0.8, 0.0019, print.tex));
      return { group: g, profile, topY: 0.215 };
    }
    case 'measuring-cylinder-50': {
      const profile: Profile = [[0.0115, 0.012], [0.0115, 0.185]];
      const cyl = add(glassVessel([[0.0115, 0.003], [0.0115, 0.173]], 0.0015), 0, 0.012, 0); cyl.renderOrder = 0;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.012, 6), new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.5 })), 0, 0.006, 0);
      g.add(rim(0.013, 0.185));
      g.add(graduations(profile, 50, 5, 10));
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
      const b = balance(); b.lcd.show('0.00 g');
      return { group: b.group, topY: 0.088, display: b.lcd, hold: b.tare };
    }
    case 'ph-meter': {
      // Bench pH meter: a display, a printed name, keys, and a glass electrode on a lead that goes into the vessel.
      add(new THREE.Mesh(rbox(0.088, 0.03, 0.14, 0.01, 4), PLASTIC(0x2f5d73)), 0, 0.015, 0);
      add(new THREE.Mesh(rbox(0.076, 0.004, 0.126, 0.002, 2), PLASTIC(0x22282d)), 0, 0.0295, 0);
      const d = lcd(0.066, 0.04); d.mesh.rotation.x = -Math.PI / 2; add(d.mesh, 0, 0.0317, -0.034);
      const name = printed(0.066, 0.014, 256, (c, W, H) => { c.fillStyle = '#22282d'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('pH METER', W / 2, H * 0.54); }); name.rotation.x = -Math.PI / 2; add(name, 0, 0.0317, 0.002);
      for (let k = 0; k < 3; k++) add(new THREE.Mesh(rbox(0.017, 0.004, 0.013, 0.002, 2), PLASTIC(k ? 0xd9dde2 : 0xc62a20)), -0.022 + k * 0.022, 0.032, 0.036);
      const probe = new THREE.Group(); g.add(probe); const part = (m: THREE.Mesh, y: number) => { m.position.y = y; probe.add(m); };
      part(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.13, 20), GLASS), 0.072); part(new THREE.Mesh(new THREE.SphereGeometry(0.0066, 18, 12), GLASS), 0.007); part(new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.12, 8), METAL), 0.072); part(new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0075, 0.034, 20), DARK), 0.154);
      const wire = add(new THREE.Mesh(new THREE.BufferGeometry(), DARK)) as THREE.Mesh;
      const dip = (to: THREE.Vector3 | null) => {
        const p = to ?? new THREE.Vector3(0.062, 0.001, 0.03); probe.position.copy(p); const top = p.clone().add(new THREE.Vector3(0, 0.17, 0));
        wire.geometry.dispose(); wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, top.clone().add(new THREE.Vector3(0, 0.024, -0.008)), new THREE.Vector3((top.x - 0.0) * 0.5, top.y * 0.8, -0.075), new THREE.Vector3(0.0, 0.025, -0.1), new THREE.Vector3(0, 0.016, -0.068)]), 48, 0.0018, 8);
      }; dip(null); d.show('---');
      return { group: g, topY: 0.03, display: d, dip };
    }
    case 'white-tile': { add(new THREE.Mesh(rbox(0.15, 0.008, 0.15, 0.002, 2), WHITE), 0, 0.004, 0); return { group: g, topY: 0.008 }; }
    case 'goggles': {
      // Splash goggles: a clear wrap-round lens in a soft frame with vents, on an elastic strap.
      const R = 0.085, W2 = 0.92, H2 = 0.034, onR = (a: number, y: number, r = R) => new THREE.Vector3(Math.sin(a) * r, 0.04 + y, Math.cos(a) * r - 0.045);
      const ring = Array.from({ length: 48 }, (_, i) => { const t = (i / 48) * Math.PI * 2, q = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p, nose = Math.max(0, -Math.sin(t)) ** 6 * 0.018; return onR(q(Math.cos(t), 0.55) * W2, q(Math.sin(t), 0.6) * H2 + nose); });
      const frame = new THREE.CatmullRomCurve3(ring, true); add(new THREE.Mesh(new THREE.TubeGeometry(frame, 120, 0.0052, 10, true), PLASTIC(0x2f6fb0)));
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H2 * 1.86, 32, 1, true, -W2 * 0.96, W2 * 1.92), GLASS); add(lens, 0, 0.04, -0.045);
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const v = add(new THREE.Mesh(rbox(0.012, 0.004, 0.007, 0.0015, 1), DARK)); v.position.copy(onR(s * (0.28 + k * 0.17), H2 + 0.004)); v.rotation.y = s * (0.28 + k * 0.17); }
      const strap = Array.from({ length: 24 }, (_, i) => { const a = W2 + (i / 23) * (Math.PI * 2 - 2 * W2); return onR(a, 0, 0.083); }), band = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strap), 60, 0.0035, 8), PLASTIC(0x202428)); band.scale.y = 2.4; add(band, 0, -0.056, 0);
      return { group: g, topY: 0.08 };
    }
    case 'gloves': {
      // Dispenser box of disposable gloves, the next one showing at the opening.
      add(new THREE.Mesh(rbox(0.13, 0.07, 0.11, 0.002, 1), PLASTIC(0xf1f4f6)), 0, 0.035, 0);
      add(printed(0.128, 0.068, 512, (c, W, H) => { c.fillStyle = '#1f5fa8'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 74px Arial'; c.fillText('NITRILE', W / 2, H * 0.44); c.fillText('GLOVES', W / 2, H * 0.74); }), 0, 0.035, 0.0556);
      const slot = add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.0008, 32), DARK), 0, 0.0703, 0); slot.scale.z = 0.5; const latex = dress(new THREE.MeshStandardMaterial({ color: 0x3f74cf, roughness: 0.6, side: THREE.DoubleSide }), { scatter: { colour: 0x8fb4ff, strength: 0.4 } });
      for (let k = 0; k < 4; k++) { const f = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.0062, 0.022, 4, 10), latex), -0.015 + k * 0.0095, 0.078 - Math.abs(k - 1.3) * 0.003, 0.003 * (k % 2)); f.rotation.set(0.5 - k * 0.2, 0, (k - 1.5) * 0.35); f.scale.z = 0.5; }
      return { group: g, topY: 0.09 };
    }
    case 'lab-coat': {
      // Cotton coat on a hanger: sleeves, open collar, buttons and pockets. Origin at the hem.
      const cloth = dress(new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.92, side: THREE.DoubleSide }), { grain: { size: 0.0012, bump: 0.00018, rough: 0.03, tone: 0.03 } }), seam = PLASTIC(0xc9ccca);
      const half: [number, number][] = [[0.05, 0.6], [0.16, 0.57], [0.2, 0.5], [0.235, 0.2], [0.185, 0.19], [0.158, 0.4], [0.15, 0.3], [0.17, 0]], s2 = new THREE.Shape(); s2.moveTo(half[0][0], half[0][1]); for (const [x, y] of half.slice(1)) s2.lineTo(x, y); for (const [x, y] of [...half].reverse()) s2.lineTo(-x, y); s2.lineTo(0, 0.5); s2.closePath();
      const e = new THREE.ExtrudeGeometry(s2, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 5 }); e.translate(0, 0, -0.015); const pos = e.attributes.position; for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i); pos.setZ(i, pos.getZ(i) + Math.sin(x * 52 + y * 3) * 0.006 * (1 - y / 0.75)); } e.computeVertexNormals(); add(new THREE.Mesh(e, cloth));
      add(new THREE.Mesh(rbox(0.0015, 0.49, 0.002, 0.0005, 1), seam), 0.012, 0.25, 0.0305); for (let k = 0; k < 5; k++) { const b = add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.002, 18), seam), -0.004, 0.44 - k * 0.085, 0.032); b.rotation.x = Math.PI / 2; }
      for (const s of [-1, 1]) { const l = add(new THREE.Mesh(rbox(0.03, 0.13, 0.004, 0.0015, 1), cloth), s * 0.032, 0.52, 0.031); l.rotation.z = s * -0.38; add(new THREE.Mesh(rbox(0.075, 0.085, 0.004, 0.002, 1), cloth), s * 0.082, 0.16, 0.031); } add(new THREE.Mesh(rbox(0.06, 0.065, 0.004, 0.002, 1), cloth), 0.075, 0.39, 0.031);
      const hook = add(new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0022, 8, 24, Math.PI * 1.4), METAL), 0, 0.648, 0); hook.rotation.z = -0.9; add(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.07, 8), METAL), 0, 0.6, 0);
      return { group: g, topY: 0.66 };
    }
    case 'stock-bottle': {
      const solid = stock?.form === 'solid' || stock?.form === 'ice';
      const glass = stock?.amber ? AMBER : GLASS_SOLID, cap = PLASTIC(solid ? 0xf0f0ec : 0x1f63b5);
      if (solid) {
        // Wide-mouthed clear jar with a ribbed screw lid; what is in it shows above the label.
        const profile: Profile = [[0.034, 0.004], [0.036, 0.009], [0.036, 0.088], [0.033, 0.096], [0.033, 0.104]];
        add(glassVessel(profile, 0.0018, glass)); add(ribbed(0.0385, 0.02, cap), 0, 0.111, 0);
        add(grains(stock!.id, 0.0352, 0.072), 0, 0.0045, 0); add(wrapLabel(stock!, 0.0381, 0.048, 2.9), 0, 0.04, 0);
        return { group: g, profile, topY: 0.121, fixedFill: 0.7 };
      }
      // Laboratory reagent bottle: round shoulder, pouring ring and a ribbed screw cap. Clear glass, so the
      // colour of the solution shows; brown only for what light would decompose.
      const profile: Profile = [[0.044, 0.004], [0.047, 0.009], [0.047, 0.118], [0.0455, 0.13], [0.04, 0.143], [0.03, 0.154], [0.0205, 0.162], [0.0165, 0.17], [0.0165, 0.19]];
      add(glassVessel(profile, 0.0018, glass)); add(new THREE.Mesh(new THREE.TorusGeometry(0.0195, 0.0024, 12, 40), cap), 0, 0.177, 0).rotation.x = Math.PI / 2;
      add(ribbed(0.0212, 0.026, cap), 0, 0.196, 0);
      if (stock) add(wrapLabel(stock, 0.0491, 0.078, 2.9), 0, 0.06, 0);
      return { group: g, profile, topY: 0.21, fixedFill: 0.72 };
    }
    case 'wash-bottle': {
      // Squeeze bottle: translucent polyethylene, a screw cap and a bent jet.
      const profile: Profile = [[0.033, 0.003], [0.035, 0.008], [0.035, 0.112], [0.031, 0.126], [0.016, 0.138], [0.014, 0.148]];
      add(glassVessel(profile, 0.0012, dress(new THREE.MeshStandardMaterial({ color: 0xf2f6fa, roughness: 0.38, transparent: true, opacity: 0.42, depthWrite: false }), { glass: { edge: 0.85 }, scatter: { colour: 0xf4f8ff, strength: 0.6 } })));
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0175, 0.02, 40), PLASTIC(0x1f63b5)), 0, 0.155, 0);
      const jet = [[0, 0.05, 0], [0, 0.16, 0], [0, 0.186, 0], [0.012, 0.203, 0], [0.034, 0.2, 0], [0.066, 0.176, 0]].map(([a, b, c]) => new THREE.Vector3(a, b, c));
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jet), 50, 0.0026, 10), PLASTIC(0xf4f6f8)));
      add(wrapLabel(stock ?? { name: 'Distilled water', detail: 'H₂O' }, 0.0365, 0.06, 2.9), 0, 0.058, 0);
      return { group: g, profile, topY: 0.165, fixedFill: 0.62 };
    }
    case 'dropper-bottle': {
      // Clear dropping bottle with a rubber teat, so the indicator's own colour is seen.
      const profile: Profile = [[0.0155, 0.003], [0.0165, 0.006], [0.0165, 0.044], [0.0145, 0.051], [0.0085, 0.056], [0.008, 0.062]];
      add(glassVessel(profile, 0.0014, GLASS_SOLID, 32)); add(new THREE.Mesh(new THREE.CylinderGeometry(0.0108, 0.0112, 0.013, 32), DARK), 0, 0.0665, 0);
      add(new THREE.Mesh(new THREE.LatheGeometry([[0.0002, 0.03], [0.004, 0.029], [0.0062, 0.025], [0.0064, 0.012], [0.0052, 0.004], [0.0072, 0]].map(([a, b]) => new THREE.Vector2(a, b)).reverse(), 28), PLASTIC(0xb8433a)), 0, 0.0725, 0); add(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0012, 0.052, 12), GLASS), 0, 0.035, 0);
      if (stock) add(wrapLabel(stock, 0.0182, 0.03, 3.1), 0, 0.0245, 0);
      return { group: g, profile, topY: 0.1, fixedFill: 0.72 };
    }
    case 'hotplate': {
      // Electric hotplate: a steel-bodied stove with one solid plate. The knob turns against a printed scale of 0
      // to 6, and a lamp shows when it is on. The plate does not glow: at these settings a real one does not.
      const side = new THREE.Shape(); side.moveTo(-0.115, 0); side.lineTo(0.142, 0); side.lineTo(0.142, 0.012); side.lineTo(0.1, 0.055); side.lineTo(0.092, 0.058); side.lineTo(-0.115, 0.058); side.closePath();
      const e = new THREE.ExtrudeGeometry(side, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.004, bevelSegments: 4 }); e.translate(0, 0, -0.1); e.rotateY(-Math.PI / 2); add(new THREE.Mesh(e, dress(new THREE.MeshStandardMaterial({ color: 0xe6e7e4, roughness: 0.34 }), MOULDED)), 0, 0.01, 0);
      for (const x of [-0.08, 0.08]) for (const z of [-0.095, 0.105]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.008, 18), DARK), x, 0.004, z);
      const iron = dress(new THREE.MeshStandardMaterial({ color: 0x33363a, roughness: 0.62, metalness: 0.55 }), CASTING), rings: THREE.Vector2[] = [new THREE.Vector2(0.0002, 0.0055), new THREE.Vector2(0.014, 0.0055), new THREE.Vector2(0.0155, 0.007)];
      for (let r = 0.022; r < 0.076; r += 0.0085) rings.push(new THREE.Vector2(r, 0.007), new THREE.Vector2(r + 0.0009, 0.0058), new THREE.Vector2(r + 0.0018, 0.007)); rings.push(new THREE.Vector2(0.0795, 0.007), new THREE.Vector2(0.081, 0.0055), new THREE.Vector2(0.081, -0.004));
      add(new THREE.Mesh(new THREE.LatheGeometry(rings.reverse(), 64), iron), 0, 0.0725, -0.01);
      add(new THREE.Mesh(new THREE.LatheGeometry([[0.08, 0], [0.092, 0], [0.0905, 0.0045], [0.085, 0.006], [0.0815, 0.0035]].map(([a, b]) => new THREE.Vector2(a, b)), 64), METAL), 0, 0.0718, -0.01);
      const face = new THREE.Group(); face.position.set(0, 0.01 + 0.0335, 0.121); face.rotation.x = -(Math.PI / 2 - Math.atan2(0.043, 0.042)); face.translateZ(0.0044); g.add(face);
      face.add(printed(0.19, 0.056, 1024, (c, W, H) => {
        const u = W / 0.19, cx = W / 2 + 0.052 * u, cy = H / 2; c.fillStyle = '#23272b'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let v = 0; v <= 6; v++) { const a = Math.PI / 2 + knobAngle(v, 6), R = 0.0238 * u; c.fillStyle = v ? '#ffffff' : '#8fd0ff'; c.font = `bold ${v ? 46 : 38}px Arial`; c.fillText(v ? String(v) : '0', cx + Math.cos(a) * R, cy - Math.sin(a) * R + 2); }
        c.lineWidth = 5; for (let k = 0; k < 40; k++) { const a0 = Math.PI / 2 + KNOB_SWEEP / 2 - ((k + 0.5) / 40) * KNOB_SWEEP; c.strokeStyle = `hsl(${46 - k * 1.1},95%,${60 - k * 0.2}%)`; c.beginPath(); c.arc(cx, cy, 0.0186 * u, -a0 - KNOB_SWEEP / 80, -a0 + KNOB_SWEEP / 80 + 0.01); c.stroke(); }
        c.fillStyle = '#fff'; c.font = 'bold 38px Arial'; c.fillText('HEAT', W / 2 - 0.055 * u, H * 0.17); c.font = 'bold 30px Arial'; c.fillText('ON', W / 2 + 0.006 * u, H * 0.74);
      }, 0.5));
      const dial = knob(0.0142, 0.009); dial.position.set(0.052, 0, 0.0008); face.add(dial);
      const d = lcd(0.064, 0.028); d.mesh.position.set(-0.055, -0.005, 0.0008); face.add(d.mesh); d.show('HEAT 0');
      const lamp = new THREE.MeshStandardMaterial({ color: 0x5a1410, roughness: 0.25, emissive: 0xff2a14, emissiveIntensity: 0 }), led = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), lamp); led.rotation.x = Math.PI / 2; led.position.set(0.006, 0.004, 0.0005); face.add(led);
      const set = (v: number) => { dial.rotation.z = knobAngle(v, 6); lamp.emissiveIntensity = v > 0 ? 2.2 : 0; d.show(`HEAT ${v}`); }; set(0);
      return { group: g, topY: 0.08, display: d, gauge: set, hold: dial };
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
      // Leaning back on a small rest so its display is read from above.
      const w = stopwatch(); w.group.rotation.x = -0.85; g.add(w.group); g.updateMatrixWorld(true); w.group.position.y = 0.001 - new THREE.Box3().setFromObject(w.group).min.y; w.lcd.show('0:00');
      const rest = add(new THREE.Mesh(rbox(0.04, 0.034, 0.014, 0.003, 2), DARK), 0, 0.017, -0.026); rest.rotation.x = -0.5;
      const button = new THREE.Object3D(); button.position.copy(w.button); w.group.add(button);
      return { group: g, topY: 0.06, display: w.lcd, hold: button };
    }
    case 'test-tube': {
      const profile: Profile = [[0.003, 0.002], [0.0075, 0.008], [0.0075, 0.15]];
      add(glassVessel(profile, 0.001, GLASS_SOLID, 24));
      g.add(rim(0.0083, 0.15));
      const rack = new THREE.Group(), wood = dress(new THREE.MeshStandardMaterial({ color: 0xc89a5f, roughness: 0.6 }), { grain: { size: 0.0016, bump: 0.0001, rough: 0.05, tone: 0.1, stretch: [0.08, 1, 1] } });
      const plate = (y: number) => { const s = new THREE.Shape(); s.moveTo(-0.026, -0.022); s.lineTo(0.026, -0.022); s.lineTo(0.026, 0.022); s.lineTo(-0.026, 0.022); s.closePath(); s.holes.push(new THREE.Path().absarc(0, 0, 0.0097, 0, Math.PI * 2, true)); const p = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 24 }), wood); p.rotation.x = -Math.PI / 2; p.position.y = y; rack.add(p); };
      plate(0); plate(0.075); for (const x of [-1, 1]) { const u = new THREE.Mesh(rbox(0.006, 0.081, 0.044, 0.0015, 1), wood); u.position.set(x * 0.0285, 0.0405, 0); rack.add(u); } g.add(rack);
      return { group: g, profile, topY: 0.15, rest: rack };
    }
    case 'evaporating-basin': {
      const profile: Profile = [[0.02, 0.004], [0.045, 0.025], [0.055, 0.04]];
      const porcelain = dress(new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.22, side: THREE.DoubleSide }), { scatter: { colour: 0xffe9cf, strength: 0.35 } });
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
      // Horizontal ground-glass barrel; origin under the nozzle end. 100 mL over 0.16 m, marks read at the plunger face.
      const barrel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0165, 0.0165, 0.2, 24, 1, true), GLASS), 0.1, 0, 0); barrel.rotation.z = Math.PI / 2;
      add(new THREE.Mesh(new THREE.TorusGeometry(0.0165, 0.002, 8, 28), RIM), 0.2, 0, 0).rotation.y = Math.PI / 2;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.0165, 0.014, 24), GLASS), -0.007, 0, 0).rotation.z = Math.PI / 2;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.02, 12), GLASS), -0.023, 0, 0).rotation.z = Math.PI / 2;
      const marks = Array.from({ length: 21 }, (_, i) => { const ml = i * 5; return { at: syringeFaceX(ml) / 0.2, label: ml === 100 ? '100 mL' : ml % 20 === 0 ? String(ml) : undefined }; });
      add(scaleStrip(0.2, 0.014, marks, false), 0.1, 0.004, 0.017);
      const plunger = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0148, 0.0148, PLUNGER_HALF * 2, 24), DARK), 0.02, 0, 0); plunger.rotation.z = Math.PI / 2;
      const rod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.18, 16), GLASS), 0.11, 0, 0); rod.rotation.z = Math.PI / 2;
      const knob = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.006, 28), RIM), 0.2, 0, 0); knob.rotation.z = Math.PI / 2;
      for (const x of [0.04, 0.17]) add(new THREE.Mesh(rbox(0.012, 0.014, 0.03, 0.003, 1), CORK), x, -0.02, 0);
      const tube = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 0.14, 8), PLASTIC(0xd8d2c0)), -0.074, -0.04, 0); tube.rotation.z = -0.95;
      return { group: g, topY: 0.02, gauge: (ml) => { const x = syringeFaceX(ml) + PLUNGER_HALF; plunger.position.x = x; rod.position.x = x + 0.09; knob.position.x = x + 0.18; } };
    }
    case 'boyle-apparatus': {
      // Sealed air column in a thick tube, a piston with rod, printed 20–60 mL marks and a dial gauge above.
      add(new THREE.Mesh(rbox(0.16, 0.02, 0.12, 0.006, 3), CAST), 0, 0.01, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.5, 14), METAL), -0.06, 0.26, -0.03);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.012, 24), CAST), 0, 0.028, 0);
      add(glassVessel([[0.016, 0.003], [0.016, 0.25]], 0.0018), 0, 0.045, 0);
      add(new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0024, 8, 28), METAL), 0, 0.295, 0).rotation.x = Math.PI / 2;
      const marks = Array.from({ length: 9 }, (_, i) => { const ml = 20 + i * 5; return { at: (boyleFaceY(ml) - 0.05) / 0.2, label: ml % 10 === 0 ? String(ml) : undefined }; });
      add(scaleStrip(0.2, 0.016, marks, true), 0.008, 0.15, 0.0185);
      const air = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 1, 18), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0.25, depthWrite: false })), 0, 0.06, 0);
      const plunger = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, PLUNGER_HALF * 2, 24), DARK), 0, 0.2, 0);
      const rod = add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 12), METAL), 0, 0.28, 0);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 8), PLASTIC(0xd8d2c0)), 0, 0.03, 0);
      const gaugeBody = add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.02, 32), METAL), 0.0, 0.42, 0.0); gaugeBody.rotation.x = Math.PI / 2;
      add(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.003, 8, 40), ALU), 0, 0.42, 0.01);
      const d = lcd(0.068, 0.034, 'PRESSURE'); add(d.mesh, 0, 0.42, 0.0135); add(new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.002, 40), DARK), 0, 0.42, 0.0115).rotation.x = Math.PI / 2; d.show('--- kPa');
      const grip = add(new THREE.Mesh(rbox(0.055, 0.012, 0.016, 0.005, 3), PLASTIC(0x1f63b5)), 0, 0.36, 0.014);
      const set = (ml: number) => { const face = boyleFaceY(ml); plunger.position.y = face + PLUNGER_HALF; rod.position.y = face + PLUNGER_HALF + 0.085; grip.position.y = face + 0.1; air.scale.y = face - 0.05; air.position.y = 0.05 + (face - 0.05) / 2; };
      set(60);
      // The hand moves the plunger up and down: the mark level with the pointer, on a plane through the tube facing the reader.
      const along = (ray: THREE.Ray) => { const o = g.getWorldPosition(new THREE.Vector3()), n = ray.direction.clone().setY(0).normalize(), hit = ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, o), new THREE.Vector3()); return hit ? ((hit.y - o.y - 0.1 - 0.05) / 0.2) * 60 : null; };
      return { group: g, topY: 0.47, display: d, gauge: set, hold: grip, along };
    }
    case 'voltmeter': {
      const m = multimeter('V'); m.group.position.z = 0.07; g.add(m.group); m.lcd.show('0.00 V'); const up = (v: THREE.Vector3) => v.clone().setZ(v.z + 0.07);
      return { group: g, topY: 0.1, display: m.lcd, sockets: { red: up(m.sockets.red), black: up(m.sockets.black) } };
    }
    case 'zinc-electrode': case 'copper-electrode': {
      const metal = new THREE.MeshStandardMaterial({ color: equipment === 'zinc-electrode' ? 0xa7adb3 : 0xb8733d, metalness: 0.85, roughness: 0.35 });
      add(new THREE.Mesh(rbox(0.022, 0.12, 0.002, 0.0008, 1), metal), 0, 0.06, 0); add(printed(0.013, 0.013, 128, (c, W, H) => { c.fillStyle = equipment === 'zinc-electrode' ? '#dfe5ea' : '#f0c9a4'; c.fillRect(0, 0, W, H); c.fillStyle = '#1d2430'; c.font = 'bold 84px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(equipment === 'zinc-electrode' ? 'Zn' : 'Cu', W / 2, H * 0.55); }), 0, 0.094, 0.0012);
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.007, 12), DARK), 0, 0.112, 0).rotation.x = Math.PI / 2; // lead terminal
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
