// Challenge attempts (Phase 8): the same experiment and engine, without the Guide, hints or the one-tap
// record. A challenge is met only when the learner's result is correct from their own data and every
// technique check in the rubric is fully met. Nothing here changes how a practice attempt is marked.

import { replayWith, type AnyLinearExperiment } from './experiment';
import type { PAttempt } from './store';

export const challengeSlot = (id: string) => `challenge:${id}`;

export interface ChallengeOutcome { met: boolean; resultOk: boolean | null; missing: string[] }

export function challengeOutcome(exp: AnyLinearExperiment, a: PAttempt<unknown>): ChallengeOutcome {
  const state = replayWith(exp, a.seed, a.actions);
  const check = exp.check(state, a.g);
  const missing = exp.rubric(state, a.g).filter((r) => r.awarded < r.marks).map((r) => r.description);
  return { met: check.ok === true && missing.length === 0, resultOk: check.ok, missing };
}

export const CHALLENGE_RULES = [
  'No Guide and no hints.',
  'No one-tap record: type each reading into the notebook yourself.',
  'Met only if your result is correct from your own data and every technique check is fully met.',
] as const;

export const ASSESS_RULES = [
  'No Guide, no hints and no tutor.',
  'You type each reading into the notebook yourself.',
  'You see your marks after you hand in. You can hand in once.',
  'Your values are your own: they are not the same as your neighbour’s.',
] as const;
