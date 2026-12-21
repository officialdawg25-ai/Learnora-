import { describe, expect, it } from 'vitest';
import { JOURNEYS, canContinue, destinationFor, journeyFor, needsOnboarding, toggleAnswer } from './onboarding';

describe('journeyFor picks the onboarding that matches the account', () => {
  it('follows the account type chosen at sign-up', () => {
    expect(journeyFor({ signupIntent: 'learner', activeRoles: ['learner'], pendingRoles: [] })).toBe('learner');
    expect(journeyFor({ signupIntent: 'parent', activeRoles: ['parent_guardian'], pendingRoles: [] })).toBe('parent');
    expect(journeyFor({ signupIntent: 'educator', activeRoles: [], pendingRoles: ['educator'] })).toBe('educator');
    expect(journeyFor({ signupIntent: 'institution', activeRoles: [], pendingRoles: ['institution'] })).toBe('institution');
  });
  it('falls back to recorded roles and skips administrators', () => {
    expect(journeyFor({ signupIntent: null, activeRoles: ['learner', 'educator'], pendingRoles: [] })).toBe('educator');
    expect(journeyFor({ signupIntent: null, activeRoles: ['platform_admin'], pendingRoles: [] })).toBeNull();
    expect(journeyFor({ signupIntent: null, activeRoles: [], pendingRoles: [] })).toBeNull();
  });
  it('does not show the educator journey before the server has recorded the request', () => {
    expect(journeyFor({ signupIntent: 'educator', activeRoles: ['learner'], pendingRoles: [] })).toBe('learner');
  });
});

describe('needsOnboarding', () => {
  it('is shown until completed or skipped', () => {
    expect(needsOnboarding({})).toBe(true);
    expect(needsOnboarding({ onboarding: { version: 1, completed_at: 'x' } })).toBe(false);
    expect(needsOnboarding({ onboarding: { version: 1, skipped_at: 'x' } })).toBe(false);
    expect(needsOnboarding({}, '1')).toBe(false);
  });
});

describe('each journey is different and ends on a real screen', () => {
  const roles = { activeRoles: [] as string[], pendingRoles: [] as string[] };
  it('has distinct questions per account type', () => {
    const titles = Object.values(JOURNEYS).map(j => j.steps.map(s => s.title).join('|'));
    expect(new Set(titles).size).toBe(4);
  });
  it('routes learners by their goal', () => {
    expect(destinationFor('learner', { goal: ['find_gaps'] }, roles).view).toBe('starting-point');
    expect(destinationFor('learner', { goal: ['exams'] }, roles).view).toBe('exam-practice');
    expect(destinationFor('learner', { goal: ['experiments'] }, roles).view).toBe('chemlab');
    expect(destinationFor('learner', { goal: ['courses'] }, roles).view).toBe('discover');
  });
  it('sends parents to Children with consent explained', () => {
    const d = destinationFor('parent', { child_account: ['yes'] }, roles);
    expect(d.view).toBe('family'); expect(d.tab).toBe('children');
    expect(d.notes.join(' ')).toMatch(/stays in control/);
    expect(destinationFor('parent', { child_account: ['no'] }, roles).title).toMatch(/Create/);
  });
  it('sends pending educators and institutions to their application, approved ones to their workspace', () => {
    expect(destinationFor('educator', {}, { activeRoles: [], pendingRoles: ['educator'] }).view).toBe('educator-application');
    expect(destinationFor('educator', {}, { activeRoles: ['educator'], pendingRoles: [] }).view).toBe('teach');
    expect(destinationFor('institution', {}, { activeRoles: [], pendingRoles: ['institution'] }).view).toBe('role-pending');
    expect(destinationFor('institution', {}, { activeRoles: ['institution'], pendingRoles: [] }).view).toBe('institution');
  });
  it('requires an answer on required steps and toggles correctly', () => {
    const goal = JOURNEYS.learner.steps[2], subjects = JOURNEYS.learner.steps[1];
    expect(canContinue(goal, {})).toBe(false);
    expect(canContinue(subjects, {})).toBe(true);
    let a = toggleAnswer(goal, {}, 'exams'); a = toggleAnswer(goal, a, 'courses');
    expect(a.goal).toEqual(['courses']);
    let m = toggleAnswer(subjects, {}, 'mathematics'); m = toggleAnswer(subjects, m, 'english'); m = toggleAnswer(subjects, m, 'mathematics');
    expect(m.subjects).toEqual(['english']);
  });
});
