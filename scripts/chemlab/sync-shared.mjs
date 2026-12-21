// Copies the ChemLab engine, content pack and assessment logic into the Edge
// Functions' shared folder, so the server replays attempts with exactly the
// same code the learner's device ran. `--check` fails if the copies differ.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILES = ['engine/core.ts', 'engine/acidbase.ts', 'engine/stoichiometry.ts', 'engine/types.ts', 'engine/physics.ts', 'engine/lab.ts', 'content/catalogue.ts', 'content/pack.ts', 'learning/guide.ts'];
const check = process.argv.includes('--check');
let bad = 0;
for (const f of FILES) {
  const src = readFileSync(join(root, 'src/chemlab', f), 'utf8');
  const dest = join(root, 'supabase/functions/_shared/chemlab', f);
  if (check) {
    if (!existsSync(dest) || readFileSync(dest, 'utf8') !== src) { console.error(`out of date: ${dest}`); bad++; }
  } else { mkdirSync(dirname(dest), { recursive: true }); writeFileSync(dest, src); }
}
if (check && bad) { console.error('Run: node scripts/chemlab/sync-shared.mjs'); process.exit(1); }
console.log(check ? 'ChemLab shared engine copies are identical.' : `Copied ${FILES.length} files.`);
