import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSteps } from '../../src/lib/mathsSteps.ts';

test('correct solving steps all follow', () => {
  const r = checkSteps(['2x + 3 = 11', '2x = 8', 'x = 4'], '4');
  assert.deepEqual(r.steps.map((s) => s.status), ['start', 'follows', 'follows']);
  assert.equal(r.firstWrong, null);
  assert.equal(r.finalMatchesTarget, true);
});

test('finds the first wrong step, not later consequences', () => {
  const r = checkSteps(['2x + 3 = 11', '2x = 14', 'x = 7'], 'x = 4');
  assert.equal(r.firstWrong, 2);
  assert.equal(r.steps[2].status, 'follows'); // x = 7 follows from 2x = 14
  assert.equal(r.finalMatchesTarget, false);
});

test('expression simplification with a sign slip', () => {
  const r = checkSteps(['3(x - 2) - (x + 1)', '3x - 6 - x - 1', '2x - 5'], '2x - 7');
  assert.equal(r.firstWrong, 3);
  assert.equal(r.finalMatchesTarget, false);
});

test('unreadable lines are not called wrong', () => {
  const r = checkSteps(['x + 1 = 2', 'x = 1 #', '', 'x = 1']);
  assert.equal(r.steps[1].status, 'could_not_check');
  assert.equal(r.steps[2].status, 'empty');
  assert.equal(r.firstWrong, null);
});

test('decimal commas and superscripts are read', () => {
  const r = checkSteps(['x² = 2,25', 'x² - 2,25 = 0']);
  assert.equal(r.steps[1].status, 'follows');
});
