// The printed marks on volumetric glassware hold their nominal volume in the drawn glass, and the burette's
// 0 and 50 mL marks are 50 mL apart: what the learner sees at a mark agrees with the engine's volume.
import { describe, expect, it } from 'vitest';
import { BURETTE, PIPETTE_MARK, PIPETTE_PROFILE, VOLUMETRIC_MARK, VOLUMETRIC_PROFILE, boyleFaceY, heightForVolume, profileVolumeMl, syringeFaceX } from './models';

describe('glassware marks agree with volumes', () => {
  it('250 mL volumetric flask holds 250 mL to its mark, and the mark is on the neck', () => {
    expect(profileVolumeMl(VOLUMETRIC_PROFILE, VOLUMETRIC_MARK)).toBeCloseTo(250, 1);
    expect(heightForVolume(VOLUMETRIC_PROFILE, 250)).toBeGreaterThan(0.095); // above the bulb
  });
  it('25 mL pipette holds 25 mL to its mark, and the mark is on the upper stem', () => {
    expect(profileVolumeMl(PIPETTE_PROFILE, PIPETTE_MARK)).toBeCloseTo(25, 1);
    expect(heightForVolume(PIPETTE_PROFILE, 25)).toBeGreaterThan(0.22);
  });
  it('profiles rise monotonically (a lathe needs y increasing)', () => {
    for (const p of [VOLUMETRIC_PROFILE, PIPETTE_PROFILE]) for (let i = 1; i < p.length; i++) expect(p[i][1]).toBeGreaterThan(p[i - 1][1]);
  });
  it('burette: 50 mL between the 0 and 50 marks (within 1%)', () => {
    const r = 0.0055; const p: [number, number][] = [[0.0008, 0], [0.0012, 0.04], [0.002, 0.07], [r, 0.09], [r, BURETTE.length]];
    expect(Math.abs(profileVolumeMl(p, BURETTE.tipToZero) - profileVolumeMl(p, BURETTE.tipToFifty) - 50)).toBeLessThan(0.5);
  });
});

describe('gas syringe and Boyle tube scales', () => {
  it('the plunger face moves in proportion to the volume, so printed marks line up with the engine reading', () => {
    expect(syringeFaceX(50) - syringeFaceX(0)).toBeCloseTo(0.08, 9);
    expect(syringeFaceX(100) - syringeFaceX(50)).toBeCloseTo(0.08, 9);
    // the air column is measured from 0.05 m: its height is proportional to volume
    expect((boyleFaceY(60) - 0.05) / (boyleFaceY(20) - 0.05)).toBeCloseTo(3, 9);
  });
});
