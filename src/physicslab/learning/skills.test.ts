import { describe, expect, it } from 'vitest';
import { skillsFrom, STATUS_TEXT } from './skills';
import type { PRubric } from './analysis';

const r = (id: string, marks: number, awarded: number): PRubric => ({ id, description: `Criterion ${id}`, marks, awarded, evidence: '' });

describe('Practical skills summary', () => {
  it('shows nothing as checked before any report', () => {
    const s = skillsFrom([]); expect(s.reports).toBe(0); expect(s.areas.every((a) => a.status === 'none' && a.checked === 0)).toBe(true);
  });
  it('groups rubric checks by area across experiments and suggests what to practise next', () => {
    const s = skillsFrom([
      { experimentId: 'PL-02', title: 'Hooke', rubric: [r('range', 2, 2), r('zero', 1, 1), r('rest', 1, 0), r('elastic', 1, 1), r('k', 2, 2)], hintsUsed: 2 },
      { experimentId: 'PL-03', title: 'Ohm', rubric: [r('range', 2, 1), r('wiring', 1, 1), r('rating', 1, 0), r('R', 2, 2)], hintsUsed: 1 },
    ]);
    const by = Object.fromEntries(s.areas.map((a) => [a.area, a]));
    expect(by.measurement).toMatchObject({ met: 1, checked: 2, status: 'partly' });
    expect(by.measurement.next).toEqual([{ experiment: 'Hooke', criterion: 'Criterion rest' }]);
    expect(by.procedure).toMatchObject({ met: 2, checked: 3, status: 'partly' }); // range (partly met) counts as not yet in full
    expect(by.care).toMatchObject({ met: 1, checked: 2, status: 'partly' });
    expect(by.analysis).toMatchObject({ met: 2, checked: 2, status: 'shown' });
    expect(s.hintsUsed).toBe(3); expect(s.reports).toBe(2);
  });
  it('ignores criteria it does not map and never uses negative labels', () => {
    const s = skillsFrom([{ experimentId: 'PL-04', title: 'Lens', rubric: [r('unknown', 1, 0), r('sharp', 1, 0)], hintsUsed: 0 }]);
    expect(s.areas.find((a) => a.area === 'measurement')!.status).toBe('practise');
    expect(s.areas.reduce((n, a) => n + a.checked, 0)).toBe(1);
    for (const t of Object.values(STATUS_TEXT)) expect(t).not.toMatch(/poor|weak|fail|bad|low/i);
  });
});

describe('ChemLab criteria', () => {
  it('counts automatically checked criteria and ignores those marked by an educator', () => {
    const r = skillsFrom([{ experimentId: 'CL-04', title: 'Heating curve of water', hintsUsed: 0, rubric: [
      { id: 'R1', description: 'Set up safely', marks: 3, awarded: 3 }, { id: 'R2', description: 'Regular readings', marks: 3, awarded: 1 },
      { id: 'R3', description: 'Plateaus', marks: 4, awarded: 4 }, { id: 'R5', description: 'Explanation', marks: 4, awarded: null }] }]);
    const by = Object.fromEntries(r.areas.map((a) => [a.area, a]));
    expect(by.care.status).toBe('shown'); expect(by.measurement.status).toBe('practise'); expect(by.analysis.met).toBe(1);
    expect(r.areas.reduce((n, a) => n + a.checked, 0)).toBe(3);
  });
});
