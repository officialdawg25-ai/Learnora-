import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateSpec } from '../../src/visual/spec.ts';

const good = () => ({
  spec_version: '2',
  template_key: 'math.quadratic_transformer',
  template_version: '0.1.0',
  competency_id: null,
  mode: 'interactive',
  params: { a: 2, p: -1, q: -8 },
  language: 'en',
  provenance: 'interactive_simulation',
});

test('a valid spec passes', () => {
  const r = validateSpec(good());
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(validateSpec({ ...good(), competency_id: '0b6f6a0e-4a8c-4c47-9a3c-6f0e2a9b1c11', checks: ['chk.quad.tp'] }).ok);
});

function errorsOf(spec: unknown): string[] {
  const r = validateSpec(spec);
  return r.ok ? [] : r.errors;
}

test('unknown templates, fields and parameters are rejected', () => {
  assert.ok(errorsOf({ ...good(), template_key: 'sim.anything' }).some(e => e.includes('template_key')));
  assert.ok(errorsOf({ ...good(), template_key: 'toString' }).some(e => e.includes('template_key')));
  assert.ok(errorsOf({ ...good(), html: '<script>' }).some(e => e.includes('Unknown field')));
  assert.ok(errorsOf({ ...good(), params: { a: 2, p: -1, q: -8, code: 1 } }).some(e => e.includes('Unknown parameter')));
});

test('official provenance can never be claimed', () => {
  assert.ok(errorsOf({ ...good(), provenance: 'official_source' }).some(e => e.includes('provenance')));
});

test('parameters are range-, step- and meaning-checked', () => {
  assert.ok(errorsOf({ ...good(), params: { a: 9, p: 0, q: 0 } }).some(e => e.includes('between')));
  assert.ok(errorsOf({ ...good(), params: { a: 1.25, p: 0, q: 0 } }).some(e => e.includes('multiple')));
  assert.ok(errorsOf({ ...good(), params: { a: 0, p: 0, q: 0 } }).some(e => e.includes('a cannot be 0')));
  assert.ok(errorsOf({ ...good(), params: { a: '2', p: 0, q: 0 } }).some(e => e.includes('must be a number')));
  const balance = { ...good(), template_key: 'math.equation_balance', params: { a: 2, b: 3, c: 2, d: 11 } };
  assert.ok(errorsOf(balance).some(e => e.includes('a and c must differ')));
  assert.ok(validateSpec({ ...balance, params: { a: 2, b: 3, c: 0, d: 11 } }).ok);
});

test('version, mode, language, size and shape are enforced', () => {
  assert.ok(errorsOf({ ...good(), template_version: '9.9.9' }).length);
  assert.ok(errorsOf({ ...good(), mode: 'audio' }).length);
  assert.ok(errorsOf({ ...good(), language: 'English' }).length);
  assert.ok(errorsOf({ ...good(), competency_id: 'abc' }).length);
  assert.ok(errorsOf({ ...good(), checks: ['x'.repeat(5000)] }).some(e => e.includes('bytes')));
  assert.ok(errorsOf([]).length && errorsOf(null).length);
});
