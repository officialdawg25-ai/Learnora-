import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { TEMPLATES } from '../../src/visual/spec.ts';

// The database registry (supabase/migrations/*visual_*.sql) records a hash
// of each template's parameter schema. If the code's parameters change, the
// migration seed must change with it, or reviewers would approve a different widget.
const migrations = readdirSync('supabase/migrations').filter(f => /_visual_[a-z_]+\.sql$/.test(f)).sort();

test('the registry migrations exist', () => {
  assert.ok(migrations.some(f => f.endsWith('_visual_registry.sql')));
  assert.ok(migrations.some(f => f.endsWith('_visual_catalogue.sql')));
});

test('seeded parameter hashes and keys match src/visual/spec.ts', () => {
  const sql = migrations.map(f => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
  for (const [key, t] of Object.entries(TEMPLATES)) {
    const sha = createHash('sha256').update(JSON.stringify(t.params)).digest('hex');
    const row = new RegExp(`\\('${key.replace('.', '\\.')}', '${t.version.replace(/\./g, '\\.')}'[\\s\\S]*?array\\[([^\\]]*)\\],\\s*'([0-9a-f]{64})'`).exec(sql);
    assert.ok(row, `${key} ${t.version} is seeded`);
    assert.equal(row[2], sha, `${key} hash`);
    assert.deepEqual(row[1].split(',').map(s => s.trim().replace(/'/g, '')), Object.keys(t.params), `${key} keys`);
  }
});
