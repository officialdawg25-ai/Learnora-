// Runs the browser suites against the preview server, one after another.
// `node tests/e2e/run.mjs` runs all of them. `--shard 2/5` runs every fifth one starting at the second, so CI can
// share the list between machines. The list is the only place where a suite is registered.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const SUITES = [
  ['logo-pieces', {}],
  ['mocked-flows', {}],
  ['assessment-durability', {}],
  ['auth-flows', {}],
  ['onboarding', {}],
  ['intro', {}],
  ['landing', {}],
  ['educator-verification', {}],
  ['chemlab', {}],
  ['chemlab-drag', {}],
  ['chemlab-look', {}],
  ['chemlab-walk', {}],
  ['chemlab-walk', {'E2E_PHONE': '1'}],
  ['physicslab-walk', {}],
  ['physicslab-walk', {'E2E_PHONE': '1'}],
  ['physicslab-wiring', {}],
  ['physicslab-wiring', {'E2E_PHONE': '1'}],
  ['physicslab-motion', {}],
  ['physicslab-board', {}],
  ['lab-controls', {}],
  ['lab-controls', {'E2E_PHONE': '1'}],
  ['chemlab-heating', {}],
  ['chemlab-heating', {'E2E_PHONE': '1'}],
  ['chemlab-offline', {}],
  ['chemlab-inspect', {}],
  ['chemlab-inspect', {'E2E_PHONE': '1'}],
  ['physicslab', {}],
  ['physicslab-linear', {}],
  ['physicslab-more', {}],
  ['physicslab-more', {'E2E_PHONE': '1'}],
  ['physicslab-stage', {}],
  ['physicslab-interaction', {'E2E_ONLY': 'PL-01,PL-02,PL-03,PL-04,PL-06,PL-07,PL-12'}],
  ['physicslab-interaction', {'E2E_ONLY': 'PL-13,PL-14,PL-15,PL-16,PL-17,PL-18,PL-19'}],
  ['physicslab-interaction', {'E2E_ONLY': 'PL-20,PL-08,PL-09,PL-10,PL-11'}],
  ['practicals', {'E2E_ONLY': 'CH-0'}],
  ['practicals', {'E2E_ONLY': 'CH-1,EN'}],
  ['practicals', {'E2E_ONLY': 'JR'}],
  ['practicals', {'E2E_ONLY': 'CH-0', 'E2E_PHONE': '1'}],
  ['practicals', {'E2E_ONLY': 'CH-1,EN', 'E2E_PHONE': '1'}],
  ['practicals', {'E2E_ONLY': 'JR', 'E2E_PHONE': '1'}],
  ['chemlab-tutor', {}],
  ['classroom', {}],
  ['classroom', {'E2E_PHONE': '1'}],
  ['source-centre', {}],
  ['source-centre', {'E2E_PHONE': '1'}],
  ['science-home', {}],
  ['science-school', {'E2E_PART': 'teach', 'E2E_DESKTOP': '1'}],
  ['science-school', {'E2E_PART': 'teach', 'E2E_PHONE': '1'}],
  ['science-school', {'E2E_PART': 'school'}],
  ['science-learning', {}],
  ['science-settings', {}],
  ['visual-widgets', {}],
  ['visual-catalogue', {}],
];
const missing = readdirSync(new URL('.', import.meta.url)).filter((f) => f.endsWith('.cjs') && !SUITES.some(([n]) => `${n}.cjs` === f));
if (missing.length) { console.error(`Not in the suite list: ${missing.join(', ')}`); process.exit(1); }
const at = process.argv.indexOf('--shard'), [k, n] = at > 0 ? process.argv[at + 1].split('/').map(Number) : [1, 1];
if (!(k >= 1 && k <= n)) { console.error('Use --shard k/n'); process.exit(1); }
const mine = SUITES.filter((_, i) => i % n === k - 1), failed = [];
for (const [name, env] of mine) {
  const label = [name, ...Object.entries(env).map(([a, b]) => `${a}=${b}`)].join(' '), t = Date.now(); console.log(`\n=== ${label}`);
  const r = spawnSync(process.execPath, [`tests/e2e/${name}.cjs`], { stdio: 'inherit', env: { ...process.env, ...env } });
  console.log(`=== ${label}: ${r.status === 0 ? 'passed' : 'FAILED'} in ${Math.round((Date.now() - t) / 1000)} s`); if (r.status !== 0) failed.push(label);
}
if (failed.length) { console.error(`\nFailed: ${failed.join('; ')}`); process.exit(1); }
console.log(`\nAll ${mine.length} suites passed.`);
