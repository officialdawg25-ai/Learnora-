// Applies the migrations in this repository that the live database does not have yet.
//
//   node scripts/db/release.mjs check   reads only: compares the live structure with a fresh replay of the repository
//   node scripts/db/release.mjs apply   repeats the check, then applies each file on its own, all or nothing, and checks again
//
// It needs a throwaway PostgreSQL (PGHOST, PGUSER, PGPASSWORD) for the replay, and SUPABASE_ACCESS_TOKEN.
// The repository is public, so nothing but structure names, versions and yes-or-no answers is printed.
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const REF = 'gkloowmlfxfrwcxggnzl', mode = process.argv[2], root = join(dirname(fileURLToPath(import.meta.url)), '../..'), dir = join(root, 'supabase/migrations')
if (!['check', 'apply'].includes(mode)) { console.error('Say "check" or "apply".'); process.exit(2) }
const stop = m => { console.error('STOPPED: ' + m); process.exit(1) }
const fromApi = process.env.DB_RELEASE_URL ?? `https://api.supabase.com/v1/projects/${REF}/database/query`   // tests point this at a local stand-in
async function live(query, readOnly = true) {
  const r = await fetch(fromApi, { method: 'POST', headers: { Authorization: `Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, read_only: readOnly }), signal: AbortSignal.timeout(120_000) })
  const t = await r.text()
  if (!r.ok) { let m = t; try { m = JSON.parse(t).message } catch { /* keep */ } const e = new Error(String(m).split('\n')[0].replace(/\(.*?\)=\(.*?\)/g, '(hidden)').slice(0, 300)); e.status = r.status; throw e }
  return JSON.parse(t)
}
/** Columns, functions, policies and triggers as name -> fingerprint. Function text is compared without white space and without lines that are only a comment. */
const SHAPE = `select kind, name, print from (
  select 'column' kind, c.table_schema||'.'||c.table_name||'.'||c.column_name name, c.udt_name||' '||c.is_nullable print from information_schema.columns c where c.table_schema in ('public','private')
  union all select 'function', n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')', md5(regexp_replace(regexp_replace(p.prosrc, '^[ \\t]*--[^\\n]*$', '', 'gn'), '\\s', '', 'g'))||' '||p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  union all select 'policy', schemaname||'.'||tablename||'.'||policyname, cmd from pg_policies where schemaname in ('public','private')
) s order by 1, 2`
function replay(name, files) {
  const env = { PGOPTIONS: '--client-min-messages=warning', ...process.env, PGDATABASE: name }, psql = (args, db = name) => execFileSync('psql', ['-v', 'ON_ERROR_STOP=1', '-q', '-At', ...args], { env: { ...env, PGDATABASE: db }, encoding: 'utf8', maxBuffer: 1 << 28 })
  psql(['-c', `drop database if exists ${name}`, '-c', `create database ${name}`], 'postgres')
  psql(['-c', `alter database ${name} set search_path = public, extensions`]); psql(['-f', join(root, 'supabase/tests/ci/supabase_platform_stubs.sql')])
  for (const f of files) psql(['-1', '-f', join(process.env.DB_RELEASE_MIGRATIONS ?? dir, f)])
  return JSON.parse(psql(['-c', `select coalesce(json_agg(x), '[]') from (${SHAPE}) x`]))
}
const index = rows => new Map(rows.map(r => [`${r.kind} ${r.name}`, r.print]))
function compare(wanted, got) {
  const w = index(wanted), g = index(got)
  return { missing: [...w.keys()].filter(k => !g.has(k)), different: [...w.keys()].filter(k => g.has(k) && g.get(k) !== w.get(k)), extra: [...g.keys()].filter(k => !w.has(k)) }
}
/** Says where a function differs. It prints the repository's lines, which are public, and only counts the live ones. */
async function explain(key) {
  const name = key.match(/\.(\w+)\(/)[1], ask = `select coalesce(json_agg(p.prosrc), '[]') src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.proname = '${name}'`
  const lines = t => t.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const ours = JSON.parse(execFileSync('psql', ['-q', '-At', '-d', 'release_before', '-c', ask], { encoding: 'utf8' })), theirs = (await live(ask))[0].src
  if (ours.length !== 1 || theirs.length !== 1) return console.log(`   ${name}: ${ours.length} here, ${theirs.length} live`)
  const a = lines(ours[0]), b = lines(theirs[0]), sa = new Set(a), sb = new Set(b)
  const gone = a.filter(l => !sb.has(l)), extra = b.filter(l => !sa.has(l))
  console.log(`   ${name}: ${a.length} lines here, ${b.length} live. Not live: ${gone.length}. Only live: ${extra.length}, of which comments: ${extra.filter(l => l.startsWith('--')).length}`)
  for (const l of gone) { const near = extra.find(x => x.replace(/[^a-z0-9]/gi, '') === l.replace(/[^a-z0-9]/gi, '')); console.log(`      ${near ? '[live has the same words, other punctuation] ' : ''}${l}`) }
}
const show = (title, list) => { console.log(`${title}: ${list.length}`); for (const x of list.slice(0, 40)) console.log('   ' + x) }

const files = readdirSync(dir).filter(f => f.endsWith('.sql')).sort(), version = f => f.split('_')[0]
const applied = new Set((await live('select version from supabase_migrations.schema_migrations')).map(r => r.version))
const pending = files.filter(f => !applied.has(version(f))), known = new Set(files.map(version)), strange = [...applied].filter(v => !known.has(v))
console.log(`Live ledger: ${applied.size} migrations. Repository: ${files.length}.`)
show('Waiting', pending); show('In the live ledger but not in the repository', strange)
// On 29 December 2026 two sessions applied the same three files at nearly the same time (docs/engineering/04-operations.md),
// so the ledger lists each twice. A second entry is accepted only if its recorded text is the same as the first.
const TWICE = { 20261229042709: '20261229042628', 20261229042809: '20261229042718', 20261229042822: '20261229042728' }
const text = new Map(strange.length ? (await live(`select version, md5(regexp_replace(array_to_string(statements, ''), '[\\s;]', '', 'g')) print, coalesce(length(array_to_string(statements, '')), 0) size from supabase_migrations.schema_migrations`)).map(r => [r.version, r]) : [])
const twin = v => { const a = text.get(v), b = text.get(TWICE[v]); return Boolean(a && b && a.size > 0 && a.print === b.print) }
show('Second entries with the same text as the first', strange.filter(twin))
if (!strange.every(twin)) { show('Not explained', strange.filter(v => !twin(v))); stop('The live database has migrations this repository does not know.') }
if (!pending.length) { console.log('Nothing is waiting.'); process.exit(0) }
const before = files.filter(f => !pending.includes(f))
if (before.length && version(before.at(-1)) > version(pending[0])) stop('A waiting migration is older than one that is already live. A person must look at the order.')

const sql = new Map(pending.map(f => [f, readFileSync(join(dir, f), 'utf8')])), code = [...sql.values()].join('\n').replace(/--.*$/gm, '')
for (const [what, re] of [['drops a table or column', /\bdrop\s+(table|column|schema)\b/i], ['empties a table', /\btruncate\b/i], ['controls its own transaction', /^\s*(begin|commit|rollback)\s*;/im]]) if (re.test(code)) stop(`A waiting migration ${what}.`)

const drift = compare(replay('release_before', before), await live(SHAPE))
const used = new Set([...code.matchAll(/\b(?:public|private)\.(\w+)/g)].map(m => m[1])), matters = k => used.has(k.match(/\.(\w+)/)?.[1])
show('Missing live, and used by a waiting migration', drift.missing.filter(matters)); show('Different live, and used by a waiting migration', drift.different.filter(matters)); show('Only live, and used by a waiting migration', drift.extra.filter(matters))
for (const k of drift.different.filter(k => matters(k) && k.startsWith('function '))) await explain(k)
show('Other differences, not used here', [...drift.missing.map(k => 'missing live: ' + k), ...drift.different.map(k => 'different: ' + k), ...drift.extra.map(k => 'only live: ' + k)].filter(x => !matters(x.slice(x.indexOf(': ') + 2))))
if ([drift.missing, drift.different, drift.extra].some(l => l.some(matters))) stop('The live database is not what these migrations expect. Nothing was changed.')
console.log('CHECK PASSED. Nothing has been changed.')
if (mode === 'check') process.exit(0)

const KEEP = ['profiles', 'courses', 'knowledge_sources', 'knowledge_chunks', 'exam_papers', 'user_notifications', 'organisations']
const counts = async () => (await live(KEEP.map(t => `select '${t}' t, case when to_regclass('public.${t}') is null then -1 else (xpath('/row/n/text()', query_to_xml('select count(*) n from public.${t}', false, true, '')))[1]::text::int end n`).join(' union all '), false))
const was = new Map((await counts()).map(r => [r.t, r.n]))
for (const [f, body] of sql) {
  const tag = '$release_' + version(f) + '$'
  if (body.includes(tag)) stop('Unexpected text in ' + f)
  const text = `begin;\nset local lock_timeout = '5s';\nset local search_path = public, extensions;\n${body}\n;insert into supabase_migrations.schema_migrations(version, name, statements) values ('${version(f)}', '${f.replace(/^\d+_|\.sql$/g, '')}', array[${tag}${body}${tag}]);\ncommit;`
  try { await live(text, false) } catch (e) {
    const there = (await live(`select 1 from supabase_migrations.schema_migrations where version = '${version(f)}'`)).length
    if (!there) stop(`${f} was not applied and left no trace: ${e.message}`)
    console.log(`The answer for ${f} was lost, but the ledger shows it is in.`)
  }
  if (!(await live(`select 1 from supabase_migrations.schema_migrations where version = '${version(f)}'`)).length) stop(`${f} did not reach the ledger.`)
  console.log('APPLIED ' + f)
}
const after = compare(replay('release_after', files), await live(SHAPE))
show('Missing after the release', after.missing.filter(matters)); show('Different after the release', after.different.filter(matters))
const fewer = (await counts()).filter(r => r.n < was.get(r.t)).map(r => r.t); show('Existing tables that now hold fewer rows', fewer)
if (after.missing.some(matters) || after.different.some(matters) || fewer.length) stop('The migrations are in, but the result needs a person to look at it.')
await live("notify pgrst, 'reload schema'", false)
console.log('RELEASE VERIFIED.')
