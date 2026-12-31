// Analyses pilot test marks. node scripts/pilot/analyse.mjs marks.csv [--group taught] [--compare comparison]
// The file has a heading row: code,school,group,pre,post,later,max  (code = a learner's code, never a name; an empty
// cell or the word absent means that the learner was not there). Nothing leaves the computer this runs on.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parse(text) {
  const [head, ...lines] = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/), keys = head.split(',').map((k) => k.trim().toLowerCase());
  for (const k of ['code', 'school', 'group', 'pre', 'post', 'max']) if (!keys.includes(k)) throw new Error(`The column "${k}" is missing.`);
  const seen = new Set();
  return lines.filter((l) => l.trim()).map((l, i) => {
    const c = l.split(',').map((v) => v.trim()), r = Object.fromEntries(keys.map((k, j) => [k, c[j] ?? ''])), line = i + 2; if (c.length > keys.length) throw new Error(`Line ${line} has too many cells.`);
    if (!r.code || seen.has(r.code)) throw new Error(`Line ${line}: the code "${r.code}" is empty or used twice.`); seen.add(r.code);
    const max = Number(r.max); if (!(max > 0)) throw new Error(`Line ${line}: max must be above 0.`);
    const mark = (k) => { const v = r[k]; if (v === undefined || v === '' || /^absent$/i.test(v)) return null; const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > max) throw new Error(`Line ${line}: ${k} must be between 0 and ${max}.`); return (100 * n) / max; };
    return { code: r.code, school: r.school, group: r.group, pre: mark('pre'), post: mark('post'), later: mark('later') };
  });
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const rng = (h) => () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** 95% range by resampling. Whole schools are resampled when there are 6 or more, because learners in one school are alike. */
function range(rows, stat, next, times = 4000) {
  const schools = [...new Set(rows.map((r) => r.school))], by = schools.length >= 6, out = [];
  for (let i = 0; i < times; i++) { const pick = by ? schools.flatMap(() => { const s = schools[Math.floor(next() * schools.length)]; return rows.filter((r) => r.school === s); }) : rows.map(() => rows[Math.floor(next() * rows.length)]); const v = stat(pick); if (Number.isFinite(v)) out.push(v); }
  out.sort((a, b) => a - b); return [out[Math.floor(out.length * 0.025)], out[Math.floor(out.length * 0.975)]];
}
const gain = (rows) => mean(rows.map((r) => r.post - r.pre));
export function analyse(rows, taught = 'taught', compare = 'comparison') {
  const next = rng(20270101), unknown = [...new Set(rows.map((r) => r.group))].filter((g) => g !== taught && g !== compare), warnings = [], groups = {};
  if (unknown.length) warnings.push(`Left out: rows in the groups ${unknown.join(', ')}.`);
  for (const g of [taught, compare]) {
    const all = rows.filter((r) => r.group === g), both = all.filter((r) => r.pre !== null && r.post !== null); if (!all.length) continue;
    if (both.length < 2) { groups[g] = { learners: all.length, both: both.length }; warnings.push(`${g}: too few learners wrote both tests.`); continue; }
    const pre = both.map((r) => r.pre), post = both.map((r) => r.post), later = both.filter((r) => r.later !== null), low = both.filter((r) => r.pre < 100);
    groups[g] = { learners: all.length, schools: new Set(all.map((r) => r.school)).size, both: both.length, missing: all.length - both.length, pre: mean(pre), preSd: sd(pre), post: mean(post), postSd: sd(post), gain: gain(both), gain95: range(both, gain, next),
      normalised: low.length ? mean(low.map((r) => (r.post - r.pre) / (100 - r.pre))) : null, later: later.length > 1 ? { n: later.length, kept: mean(later.map((r) => r.later - r.post)) } : null };
    if ((all.length - both.length) / all.length > 0.2) warnings.push(`${g}: more than a fifth of the learners missed a test, so the result may not describe the whole group.`);
    if (both.length < 30) warnings.push(`${g}: under 30 learners wrote both tests. Treat this as a trial of the method, not as evidence.`);
  }
  const a = rows.filter((r) => r.group === taught && r.pre !== null && r.post !== null), b = rows.filter((r) => r.group === compare && r.pre !== null && r.post !== null); let effect = null;
  if (a.length > 1 && b.length > 1) { const diff = (x) => gain(x.filter((r) => r.group === taught)) - gain(x.filter((r) => r.group === compare)), pre = [...a, ...b], s = Math.sqrt(((a.length - 1) * sd(a.map((r) => r.pre)) ** 2 + (b.length - 1) * sd(b.map((r) => r.pre)) ** 2) / (a.length + b.length - 2)), gap = mean(a.map((r) => r.pre)) - mean(b.map((r) => r.pre));
    effect = { extraGain: gain(a) - gain(b), extra95: range(pre, diff, next), size: s > 0 ? (gain(a) - gain(b)) / s : null, startGap: gap }; if (s > 0 && Math.abs(gap) > 0.25 * s) warnings.push('The two groups did not start level, so part of the difference may come from who was in them.');
    if (new Set(pre.map((r) => r.school)).size < 6) warnings.push('Fewer than 6 schools: the range treats learners as independent, which makes it look narrower than it is.'); }
  else warnings.push('No comparison group: a gain here cannot be put down to Learnora. Learners also improve through ordinary teaching and by writing a test twice.');
  return { groups, effect, warnings };
}
const f = (x) => (x === null || x === undefined ? 'not known' : x.toFixed(1)), pair = (r) => `${f(r[0])} to ${f(r[1])}`;
export function report(r) {
  const L = []; for (const [g, v] of Object.entries(r.groups)) { L.push(`${g}: ${v.learners} learners, ${v.both} wrote both tests`); if (v.gain === undefined) continue; L.push(`  before ${f(v.pre)}% (SD ${f(v.preSd)}), after ${f(v.post)}% (SD ${f(v.postSd)})`, `  gain ${f(v.gain)} points, 95% range ${pair(v.gain95)}; normalised gain ${v.normalised === null ? 'not known' : v.normalised.toFixed(2)}`); if (v.later) L.push(`  weeks later: ${f(v.later.kept)} points from the second test (${v.later.n} learners)`); }
  if (r.effect) L.push(`Extra gain of the taught group: ${f(r.effect.extraGain)} points, 95% range ${pair(r.effect.extra95)}; effect size ${r.effect.size === null ? 'not known' : r.effect.size.toFixed(2)}; start gap ${f(r.effect.startGap)} points`);
  if (r.warnings.length) L.push('Read with care:', ...r.warnings.map((w) => `- ${w}`)); return L.join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2], opt = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; }; if (!file) { console.error('Use: node scripts/pilot/analyse.mjs marks.csv'); process.exit(1); }
  try { console.log(report(analyse(parse(readFileSync(file, 'utf8')), opt('--group', 'taught'), opt('--compare', 'comparison')))); } catch (e) { console.error(e.message); process.exit(1); }
}
