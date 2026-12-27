// PhysicsLab engine: refraction and Snell's law (PL-10). Model id: semicircular-block.v1
//
// A semicircular glass block (radius 5.0 cm) sits on polar graph paper with the centre of its flat face
// at the centre of the protractor. A ray box sends a narrow ray at the flat face. Aimed at the centre,
// the ray refracts at the flat face and leaves through the curved face along a radius, undeviated, so
// the angle of refraction r can be read where it leaves. The learner sets the angle of incidence i and
// reads r on the paper. sin i = n·sin r, so sin i against sin r is a line through the origin, gradient n.
//
// Physics:
//  - n drawn once per block (1.48–1.54). The ray's true direction is within ±0.3° of the set angle.
//  - The ray is about 1 mm wide; r is read to the nearest 0.5° (σ 0.4°).
//  - Aimed off centre (3 mm along the face), the ray meets the curved face off its normal and bends
//    again as it leaves: the exit point, which the learner reads, is then not at angle r. This is
//    computed from the geometry, not added as an error.
//  - A faint reflected ray is also visible at the flat face, at the angle of incidence.

import { normal, seedRng, uniform } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const REFRACTION_ENGINE_VERSION = 'physicslab-refraction/0.1.0';
export const BLOCK_R_MM = 50;
export const OFFSET_MM = 3;
export const REFRACTION_ROWS = 10;
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;

export type RAction = { type: 'set-angle'; deg: number } | { type: 'aim'; centred: boolean } | { type: 'read' } | RecordAction;

export interface RState extends LBase<RAction> { experimentId: 'PL-10'; n: number; setDeg: number | null; trueDeg: number | null; centred: boolean }

export function createRefractionLab(seed: number): RState {
  const rng = seedRng(seed);
  return { experimentId: 'PL-10', engineVersion: REFRACTION_ENGINE_VERSION, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], n: uniform(rng, 1.48, 1.54), setDeg: null, trueDeg: null, centred: true };
}

/** True angle of refraction inside the glass (degrees). */
export const refractedDeg = (s: RState) => (s.trueDeg === null ? null : deg(Math.asin(Math.sin(rad(s.trueDeg)) / s.n)));
/** Angle (from the normal, at the protractor centre) of the point where the ray leaves the curved face. */
export function exitDeg(s: RState): number | null {
  const r = refractedDeg(s); if (r === null) return null;
  const x0 = s.centred ? 0 : OFFSET_MM; const d = { x: Math.sin(rad(r)), y: -Math.cos(rad(r)) };
  // Solve |(x0,0) + t·d| = R for t > 0.
  const b = 2 * x0 * d.x, c = x0 * x0 - BLOCK_R_MM * BLOCK_R_MM; const t = (-b + Math.sqrt(b * b - 4 * c)) / 2;
  const q = { x: x0 + t * d.x, y: t * d.y };
  return deg(Math.atan2(q.x, -q.y));
}
const KEYS = new Set(Array.from({ length: REFRACTION_ROWS }, (_, i) => [`i-${i + 1}`, `r-${i + 1}`]).flat());

export function stepRefraction(prev: RState, action: RAction): { state: RState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => events.push({ kind: 'refused', reason });
    switch (action.type) {
      case 'set-angle': {
        if (!(action.deg >= 0 && action.deg <= 80)) { refuse('Set the angle of incidence between 0° and 80°.'); break; }
        s.setDeg = action.deg; s.trueDeg = Math.max(0, action.deg + uniform(s.rng, -0.3, 0.3));
        events.push({ kind: 'observation', text: `You turn the ray box so the ray meets the flat face at ${action.deg}° to the normal. A faint reflected ray leaves at the same angle on the other side.` }); break;
      }
      case 'aim': s.centred = action.centred; events.push({ kind: 'observation', text: action.centred ? 'You line the ray up exactly on the centre of the flat face.' : 'The ray now meets the flat face about 3 mm to one side of the centre.' }); break;
      case 'read': {
        const e = exitDeg(s); if (e === null || s.setDeg === null) { refuse('Set an angle of incidence first.'); break; }
        measure({ instrument: 'protractor', quantity: 'angle of refraction', unit: '°', trueValue: refractedDeg(s)!, displayedValue: fix(roundStep(Math.max(0, e + 0.4 * normal(s.rng)), 0.5), 1), effects: ['Read where the ray leaves the curved face', 'Ray about 1 mm wide: read to 0.5°'], tags: { centred: s.centred, i: s.setDeg } });
        if (!s.centred) events.push({ kind: 'notice', text: 'The ray bends again where it leaves the curved face: it is not aimed at the centre of the flat face.' });
        break;
      }
      case 'record': applyRecord(s, action, (k) => KEYS.has(k), events); break;
    }
  });
}
