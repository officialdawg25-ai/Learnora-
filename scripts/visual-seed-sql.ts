// Prints the SQL that registers every catalogue widget as a draft. Run:
//   node scripts/visual-seed-sql.ts > supabase/migrations/<version>_visual_catalogue.sql (then edit the header)
// tests/unit/registry.test.ts checks the committed migration against the code.
import { createHash } from 'node:crypto';
import { CATALOGUE, paramSchema } from '../src/visual/catalogue.ts';

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const arr = (xs: readonly string[]) => `array[${xs.map(q).join(', ')}]::text[]`;
const rows = CATALOGUE.map(m => {
  const sha = createHash('sha256').update(JSON.stringify(paramSchema(m))).digest('hex');
  return `  (${q(m.key)}, ${q(m.version)}, ${q(m.kind)}, array['visual','interactive'], ${q(m.kind === 'simulation' ? 'interactive_simulation' : 'programmatic_diagram')}, array[${Object.keys(m.params).map(q).join(', ')}],\n   ${q(sha)},\n   ${arr(m.assumptions)}, 6, 0, ${q(m.subject)}, ${m.grades[0]}, ${m.grades[1]}, ${q(m.title)})`;
});
console.log(`insert into public.visual_templates(template_key, semver, kind, teaching_modes, provenance_class, param_keys, param_schema_sha256, assumptions, bundle_kb, min_device_tier, subject, grade_min, grade_max, title)
values
${rows.join(',\n')}
on conflict (template_key, semver) do nothing;`);
