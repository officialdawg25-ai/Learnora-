// Display quality for the Science Labs 3D rooms (ChemLab and PhysicsLab), chosen on this device.
//  - Automatic picks a profile from what the browser reports (memory, processor cores, touch input);
//    it gives the settings ChemLab used before this choice existed.
//  - Low: 1× resolution, no antialiasing (entry-level phones). Balanced: up to 1.5×, no antialiasing.
//    High: up to 2× with antialiasing (tablets and desktops). Each lab still lowers resolution on its
//    own if frames stay slow.
//  - Simplified: no 3D view at all. Every action, reading, record and report works exactly the same
//    through the action panel; only the picture is left out.

export type LabQuality = 'low' | 'balanced' | 'high' | 'simple';
export type QualityChoice = LabQuality | 'auto';
const KEY = 'learnora-lab-quality';

export function suggestedQuality(): Exclude<LabQuality, 'simple'> {
  if (typeof window === 'undefined') return 'high';
  const nav = navigator as Navigator & { deviceMemory?: number };
  if ((nav.deviceMemory ?? 8) <= 3) return 'low';
  if (window.matchMedia?.('(pointer: coarse)').matches) return 'balanced';
  return 'high';
}

export function qualityChoice(): QualityChoice {
  try { const v = localStorage.getItem(KEY); if (v === 'low' || v === 'balanced' || v === 'high' || v === 'simple') return v; } catch { /* storage unavailable */ }
  return 'auto';
}
export function effectiveQuality(): LabQuality { const c = qualityChoice(); return c === 'auto' ? suggestedQuality() : c; }
export function setQualityChoice(c: QualityChoice) { try { if (c === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* storage unavailable */ } }

/** Renderer settings for a 3D profile. */
export function renderSettings(q: LabQuality = effectiveQuality()): { dprCap: number; antialias: boolean } {
  return q === 'low' ? { dprCap: 1, antialias: false } : q === 'balanced' ? { dprCap: 1.5, antialias: false } : { dprCap: 2, antialias: true };
}

export const QUALITY_LABELS: Record<LabQuality, string> = {
  low: 'Low (entry-level phones)', balanced: 'Balanced (most phones)', high: 'High (tablets and computers)', simple: 'Simplified: no 3D view',
};

/** What the detailed Science Labs stage (src/science/stage) draws on each 3D profile. Lower profiles cut
 *  rendering cost (resolution, shadow maps, texture size, background props), not the apparatus: the same
 *  recognisable models and materials appear on every profile. */
export interface StageProfile {
  quality: Exclude<LabQuality, 'simple'>;
  dprCap: number; antialias: boolean;
  /** Real-time shadow map size, or 0 for none (soft contact shadows are always drawn). */
  shadowMap: number; softShadows: boolean;
  /** Edge length of the generated material textures. */
  texture: number; anisotropy: number;
  /** Draw the background room props (back bench, cupboards, notice board, stools). */
  props: boolean;
  /** Curve smoothness multiplier for lathe and tube geometry. */
  detail: number;
}
export function stageProfile(q: LabQuality = effectiveQuality()): StageProfile {
  const p = q === 'simple' ? 'low' : q;
  return p === 'low' ? { quality: 'low', dprCap: 1, antialias: false, shadowMap: 0, softShadows: false, texture: 256, anisotropy: 1, props: true, detail: 0.6 }
    : p === 'balanced' ? { quality: 'balanced', dprCap: 1.5, antialias: false, shadowMap: 1024, softShadows: false, texture: 512, anisotropy: 4, props: true, detail: 0.8 }
      : { quality: 'high', dprCap: 2, antialias: true, shadowMap: 2048, softShadows: true, texture: 1024, anisotropy: 8, props: true, detail: 1 };
}

/** Picture effects in ChemLab for each profile. Low draws the plain scene (same models, colours, liquids and
 *  tone mapping). On Automatic the lab also switches effects off, one group at a time, if frames stay slow,
 *  before it lowers the resolution; a profile the learner picked themselves keeps its effects. */
export interface LabEffects {
  /** Multisampling of the high-range picture (antialiasing). */ samples: number;
  /** Ambient occlusion samples per pixel at half resolution; 0 = off. */ aoTaps: number;
  motionBlur: boolean;
  /** Edge length of the bench reflection; 0 = off. */ mirror: number;
}
export function labEffects(q: LabQuality = effectiveQuality()): LabEffects | null {
  return q === 'high' ? { samples: 4, aoTaps: 10, motionBlur: true, mirror: 1024 } : q === 'balanced' ? { samples: 0, aoTaps: 6, motionBlur: true, mirror: 512 } : null;
}
