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
