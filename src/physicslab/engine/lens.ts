// PhysicsLab engine: focal length of a converging lens (PL-04). Model id: thin-lens.v1
//
// An optical bench with a metre rule (0–100 cm). An illuminated cross-wire object sits at the 0 cm
// mark; the learner places an unmarked converging lens and a white screen, moves the screen until the
// image of the cross-wire looks sharp, reads the object distance u and image distance v on the rule,
// and finds f from a graph of uv against (u + v).
//
// Optics:
//  - Thin lens, real-is-positive: 1/f = 1/u + 1/v, so uv = f·(u + v): a line through the origin with
//    gradient f. Each lens has its own f, drawn once per attempt between 9.5 and 15.5 cm.
//  - A real image forms only when u > f. Magnification m = v/u (the image is inverted).
//  - Focus judgement: with the screen a distance s from the lens, a point of the object makes a blur
//    patch of diameter b = A·|s − v|/v on the screen (A = 4.0 cm lens aperture). The image looks sharp
//    while b < 0.5 mm. This depth of focus is the main uncertainty in v, as on a real bench. The
//    learner sees whether a small move made the image sharper or more blurred.
//  - Aberrations and the lens's thickness are not modelled (thin-lens approximation).
// Measurement: distances read on the bench rule, 1 mm resolution, σ = 0.5 mm at each end.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const LENS_ENGINE_VERSION = 'physicslab-lens/0.1.0';
export const F_RANGE_CM = { min: 9.5, max: 15.5 } as const;
export const APERTURE_CM = 4.0;
export const SHARP_MM = 0.5;
export const BENCH_CM = 100;
export const LENS_ROWS = 8;

export type LAction =
  | { type: 'place-lens'; cm: number }
  | { type: 'place-screen'; cm: number }
  | { type: 'nudge-screen'; deltaCm: number }
  | { type: 'read' }
  | RecordAction;

export interface LensState extends LBase<LAction> {
  experimentId: 'PL-04';
  /** True focal length (cm). */ f: number;
  /** True positions on the bench (cm); null until placed. */ lensCm: number | null; screenCm: number | null;
  /** Blur patch at the last look (mm), for "sharper / more blurred" comparisons. */ lastBlurMm: number | null;
}

export function createLensLab(seed: number): LensState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-04', engineVersion: LENS_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [],
    f: uniform(rng, F_RANGE_CM.min, F_RANGE_CM.max), lensCm: null, screenCm: null, lastBlurMm: null };
}

/** Image distance from the lens (cm) for the present lens position, or null when no real image forms. */
export function imageDistance(s: LensState): number | null {
  if (s.lensCm === null) return null; const u = s.lensCm;
  return u > s.f ? (u * s.f) / (u - s.f) : null;
}
/** Diameter of the blur patch on the screen (mm); Infinity when no real image can form on it. */
export function blurMm(s: LensState): number {
  const v = imageDistance(s); if (v === null || s.screenCm === null || s.lensCm === null) return Infinity;
  const d = s.screenCm - s.lensCm; if (d <= 0) return Infinity;
  return (APERTURE_CM * 10 * Math.abs(d - v)) / v;
}
export const isSharp = (s: LensState) => blurMm(s) < SHARP_MM;

function look(s: LensState, events: LEvent[], compare: boolean) {
  const b = blurMm(s); const v = imageDistance(s);
  let text: string;
  if (s.lensCm === null || s.screenCm === null) return;
  if (v === null) text = 'No image forms on the screen wherever you put it: the lens is within one focal length of the object. Move the lens further away.';
  else if (b < SHARP_MM) { const m = v / s.lensCm; text = `The image of the cross-wire is sharp and inverted, ${m > 1.05 ? `magnified (about ×${m.toFixed(1)})` : m < 0.95 ? `diminished (about ×${m.toFixed(2)})` : 'about the same size'}.`; }
  else if (b < 2) text = 'The image is slightly blurred.';
  else if (b < 8) text = 'The image is blurred.';
  else text = 'There is only a patch of light on the screen.';
  if (compare && s.lastBlurMm !== null && Number.isFinite(b) && Number.isFinite(s.lastBlurMm) && b >= SHARP_MM) text += b < s.lastBlurMm ? ' It is sharper than before.' : b > s.lastBlurMm ? ' It is more blurred than before.' : '';
  events.push({ kind: 'observation', text }); s.lastBlurMm = b;
}

const KEYS = new Set(Array.from({ length: LENS_ROWS }, (_, i) => [`u-${i + 1}`, `v-${i + 1}`]).flat());

export function stepLens(prev: LensState, action: LAction): { state: LensState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'place-lens': {
        if (!(action.cm >= 5 && action.cm <= 90)) { refuse('Place the lens between 5 cm and 90 cm on the bench.'); break; }
        if (s.screenCm !== null && action.cm >= s.screenCm - 1) { refuse('The lens must be at least 1 cm in front of the screen. Move the screen further along first.'); break; }
        s.lensCm = action.cm + uniform(s.rng, -0.1, 0.1); s.lastBlurMm = null;
        events.push({ kind: 'observation', text: `You slide the lens holder to about ${action.cm} cm.` });
        look(s, events, false); break;
      }
      case 'place-screen': case 'nudge-screen': {
        if (s.lensCm === null) { refuse('Place the lens on the bench first.'); break; }
        const to = action.type === 'place-screen' ? action.cm : (s.screenCm ?? s.lensCm) + action.deltaCm;
        if (!(to > s.lensCm + 1 && to <= BENCH_CM)) { refuse(`The screen must stay between the lens and the end of the bench (${BENCH_CM} cm).`); break; }
        s.screenCm = action.type === 'place-screen' ? to + uniform(s.rng, -0.1, 0.1) : to;
        look(s, events, action.type === 'nudge-screen'); break;
      }
      case 'read': {
        if (s.lensCm === null || s.screenCm === null) { refuse('Place the lens and the screen first.'); break; }
        const end = () => 0.05 * normal(s.rng);
        const u = s.lensCm, v = s.screenCm - s.lensCm; const tags = { sharp: isSharp(s), blurMm: Number.isFinite(blurMm(s)) ? blurMm(s) : -1 };
        measure({ instrument: 'bench-rule', quantity: 'object distance u', unit: 'cm', trueValue: u, displayedValue: fix(roundStep(u + end() - end(), 0.1), 1), effects: ['Resolution 1 mm', 'Read at the object and at the lens'], tags });
        measure({ instrument: 'bench-rule', quantity: 'image distance v', unit: 'cm', trueValue: v, displayedValue: fix(roundStep(v + end() - end(), 0.1), 1), effects: ['Resolution 1 mm', 'Read at the lens and at the screen'], tags });
        if (!tags.sharp) events.push({ kind: 'notice', text: 'The image is not sharp, so this screen position is not the image distance. Move the screen until the image is sharp.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
