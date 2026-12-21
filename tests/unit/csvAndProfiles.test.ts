import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, toCsv, rosterRowsFromCsv } from '../../src/lib/csv.ts'
import { rememberProfile, listProfiles, forgetProfile, maskLogin, MAX_PROFILES } from '../../src/lib/deviceProfiles.ts'
import { buildSheet } from '../../src/lib/revisionSheet.ts'

test('parseCsv reads quotes, doubled quotes, CRLF and blank lines', () => {
  assert.deepEqual(parseCsv('a,b\r\n"x, y","say ""hi"""\n\n"multi\nline",z'), [['a', 'b'], ['x, y', 'say "hi"'], ['multi\nline', 'z']])
  assert.deepEqual(parseCsv('\uFEFFemail;role\nA@b.co;learner'), [['email', 'role'], ['A@b.co', 'learner']])
})

test('toCsv quotes special characters and blocks spreadsheet formulas', () => {
  assert.equal(toCsv(['name'], [['=HYPERLINK("x")'], ['a,b'], ['-1'], ['plain']]), 'name\r\n"\'=HYPERLINK(""x"")"\r\n"a,b"\r\n\'-1\r\nplain\r\n')
})

test('rosterRowsFromCsv handles headers in any order, plain lines, defaults and duplicates', () => {
  assert.deepEqual(rosterRowsFromCsv('Name,Role,Email\nT,Educator, T@School.org \nU,,u@x.co\nV,learner,'),
    { rows: [{ email: 't@school.org', role: 'educator' }, { email: 'u@x.co', role: 'learner' }], skipped: 1 })
  assert.deepEqual(rosterRowsFromCsv('a@x.co\na@x.co\nb@x.co,assistant'),
    { rows: [{ email: 'a@x.co', role: 'learner' }, { email: 'b@x.co', role: 'assistant' }], skipped: 1 })
  assert.deepEqual(rosterRowsFromCsv(''), { rows: [], skipped: 0 })
})

function mem() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m } }

test('device profiles keep names only, newest first, capped and forgettable', () => {
  const s = mem()
  rememberProfile('thandi@example.org', undefined, s, new Date('2026-12-01'))
  rememberProfile('sipho_g7', 'Sipho', s, new Date('2026-12-02'))
  rememberProfile('THANDI@example.org', undefined, s, new Date('2026-12-03'))
  const l = listProfiles(s)
  assert.deepEqual(l.map(p => p.label), ['THANDI', 'Sipho'])
  assert.ok(![...s.m.values()].join('').match(/token|password/i))
  for (let i = 0; i < 12; i++) rememberProfile('u' + i, undefined, s, new Date(Date.UTC(2026, 11, 4, i)))
  assert.equal(listProfiles(s).length, MAX_PROFILES)
  assert.equal(listProfiles(s)[0].login, 'u11')
  for (const p of listProfiles(s)) forgetProfile(p.login, s)
  assert.equal(s.m.size, 0)
  s.setItem('learnora.device-profiles.v1', '{bad json')
  assert.deepEqual(listProfiles(s), [])
})

test('maskLogin hides most of an email address', () => {
  assert.equal(maskLogin('thandi@example.org'), 'th•••@example.org')
  assert.equal(maskLogin('a@x.co'), 'a•••@x.co')
  assert.equal(maskLogin('sipho_g7'), 'sipho_g7')
})

test('buildSheet lists topics still being built and letters the choices, without answers', () => {
  const s = buildSheet(
    [{ title: 'Fractions', state: 'developing' }, { title: 'Ratio', state: 'mastered' }, { title: 'Fractions', state: 'introduced' }, { title: 'Decimals', state: 'not_started' }],
    [{ topic: 'Fractions', question: { id: 'q1', type: 'multiple_choice', prompt: '1/2 + 1/4?', options: ['3/4', { id: 'b', text: '2/6' }] } },
     { topic: 'Ratio', question: null },
     { topic: 'Ratio', question: { id: 'q2', type: 'numeric', prompt: '12 ÷ 4', options: null } }])
  assert.deepEqual(s.topics, ['Fractions'])
  assert.deepEqual(s.questions.map(q => [q.n, q.kind, q.options.map(o => o.letter + o.text).join('|')]), [[1, 'choice', 'A3/4|B2/6'], [2, 'number', '']])
  assert.ok(!JSON.stringify(s).includes('answer'))
  assert.equal(buildSheet([], []).empty, true)
})
