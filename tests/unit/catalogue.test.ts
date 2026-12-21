import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOGUE } from '../../src/visual/catalogue.ts';
import { validateSpec } from '../../src/visual/spec.ts';

// Generic rules every catalogue widget must meet.
test('catalogue keys are unique and well formed', () => {
  const keys = CATALOGUE.map(m => m.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const m of CATALOGUE) {
    assert.match(m.key, /^[a-z0-9]+(\.[a-z0-9_]+)+$/, m.key);
    assert.ok(m.grades[0] >= 1 && m.grades[1] <= 12 && m.grades[0] <= m.grades[1], m.key);
    assert.ok(m.assumptions.length > 0, `${m.key} states its assumptions`);
    if (m.time) assert.ok(m.time in m.params, `${m.key} time param exists`);
  }
});

const valuesOf = (min: number, max: number, step: number) => {
  const out: number[] = [];
  for (let i = 0; min + i * step <= max + 1e-9; i++) out.push(Math.round((min + i * step) * 1e6) / 1e6);
  return out;
};

test('defaults are valid specs, and every state renders text with no NaN or undefined', () => {
  for (const m of CATALOGUE) {
    const spec = { spec_version: '2', template_key: m.key, template_version: m.version, competency_id: null, mode: 'interactive', params: m.defaults, language: 'en', provenance: m.kind === 'simulation' ? 'interactive_simulation' : 'programmatic_diagram' };
    const r = validateSpec(spec); assert.ok(r.ok, `${m.key}: ${JSON.stringify(r)}`);
    for (const [k, p] of Object.entries(m.params)) {
      const vals = valuesOf(p.min, p.max, p.step);
      for (const v of vals.length > 60 ? [vals[0], vals[1], vals[Math.floor(vals.length / 2)], vals[vals.length - 2], vals[vals.length - 1]] : vals) {
        const params = { ...m.defaults, [k]: v };
        if (m.validate?.(params).length) continue;
        const c = m.compute(params);
        const text = m.describe(params, c) + ' ' + m.facts(params, c).flat().join(' ');
        assert.doesNotMatch(text, /NaN|undefined(?! *$)|Infinity|\[object/, `${m.key} ${k}=${v}: ${text}`);
      }
    }
  }
});

test('no decorative controls: every parameter changes what the learner reads', () => {
  for (const m of CATALOGUE) {
    for (const [k, p] of Object.entries(m.params)) {
      const texts = new Set<string>();
      for (const v of [p.min, p.max, Math.round(((p.min + p.max) / 2) / p.step) * p.step]) {
        const params = { ...m.defaults, [k]: v };
        if (m.validate?.(params).length) continue;
        const c = m.compute(params);
        texts.add(m.describe(params, c) + JSON.stringify(m.facts(params, c)));
      }
      assert.ok(texts.size > 1, `${m.key}: parameter "${k}" never changes the text`);
    }
  }
});
