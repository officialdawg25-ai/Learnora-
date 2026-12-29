// Fails when the built app grows past its download budget (gzip sizes).
// Rural learners pay for every kilobyte; see docs/dvie/05 §4 and 07 §5.
// Run after `npm run build`:  node scripts/check-bundle-budget.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const BUDGET = {
  entry: 125 * KB,      // index-*.js: downloaded by every visitor (114.9 kB on 20 Dec 2026)
  visual: 30 * KB,      // visual-*.js: one lazily loaded widget or simulation
  lazy: 60 * KB,        // any other route chunk
  exceptions: {
    LiveClassroom: 180 * KB, // LiveKit SDK, loaded only when joining a live class
    LabScene: 145 * KB,      // three.js renderer for ChemLab, loaded only on entering the 3D lab (132.2 kB on 21 Dec 2026)
    three3d: 140 * KB,       // three.js itself, shared by the ChemLab and PhysicsLab rooms; loaded only on entering a 3D lab (125.5 kB on 26 Dec 2026; 134 kB on 27 Dec 2026 with the stage's extruded, lathe, tube and clear-coat geometry and materials)
  },
};

const dir = join(process.cwd(), 'dist', 'assets');
let files;
try {
  files = readdirSync(dir).filter(f => f.endsWith('.js'));
} catch {
  console.error('dist/assets not found. Run `npm run build` first.');
  process.exit(2);
}

const failures = [];
for (const file of files) {
  const gz = gzipSync(readFileSync(join(dir, file)), { level: 9 }).length;
  const name = file.replace(/-[\w-]{8}\.js$/, '');
  const limit = name === 'index' ? BUDGET.entry
    : name.startsWith('visual-') ? BUDGET.visual
    : BUDGET.exceptions[name] ?? BUDGET.lazy;
  const line = `${file.padEnd(48)} ${(gz / KB).toFixed(1).padStart(7)} kB gzip  (limit ${(limit / KB).toFixed(0)} kB)`;
  if (gz > limit) failures.push(line);
  else if (name === 'index' || gz > limit * 0.8) console.log(`ok   ${line}`);
}
if (failures.length) {
  console.error('Bundle budget exceeded:');
  for (const f of failures) console.error(`FAIL ${f}`);
  process.exit(1);
}
console.log(`Bundle budget: ${files.length} JS chunks within limits.`);
