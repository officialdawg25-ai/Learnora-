import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error a plain script without types
import { analyse, parse, report } from '../../scripts/pilot/analyse.mjs';

const head = 'code,school,group,pre,post,later,max\n';
test('gains, normalised gain and the extra gain come out as worked by hand', () => {
  const r = analyse(parse(`${head}a,S1,taught,4,8,7,10\nb,S1,taught,6,8,8,10\nc,S2,comparison,4,5,,10\nd,S2,comparison,6,7,,10\n`));
  assert.equal(r.groups.taught.gain, 30); assert.ok(Math.abs(r.groups.taught.normalised - (40 / 60 + 20 / 40) / 2) < 1e-12); assert.equal(r.groups.comparison.gain, 10); assert.equal(r.effect.extraGain, 20); assert.equal(r.groups.taught.later.kept, -5);
  assert.ok(Math.abs(r.effect.size - 20 / Math.sqrt(200)) < 1e-12); assert.match(report(r), /under 30 learners/);
});
test('absent is not zero, and is counted', () => { const r = analyse(parse(`${head}a,S,taught,4,absent,,10\nb,S,taught,5,6,,10\nc,S,taught,5,7,,10\n`)); assert.equal(r.groups.taught.missing, 1); assert.equal(r.groups.taught.gain, 15); assert.ok(r.warnings.some((w: string) => /No comparison group/.test(w)) && r.warnings.some((w: string) => /a fifth/.test(w))); });
test('bad files are refused with the line', () => { assert.throws(() => parse('code,pre\n'), /school/); assert.throws(() => parse(`${head}a,S,taught,11,5,,10\n`), /Line 2: pre/); assert.throws(() => parse(`${head}a,S,taught,1,5,,10\na,S,taught,1,5,,10\n`), /used twice/); });
test('with no real difference the 95% range holds zero', () => { let s = head; for (let i = 0; i < 80; i++) s += `x${i},S${i % 8},${i % 2 ? 'taught' : 'comparison'},${3 + (i * 7) % 5},${4 + (i * 7) % 5 + ((i >> 1) % 2)},,10\n`; const r = analyse(parse(s)); assert.ok(r.effect.extra95[0] <= 0 && r.effect.extra95[1] >= 0); });
