import test from 'node:test'
import assert from 'node:assert/strict'
import { zipSync, strToU8 } from 'fflate'
import { classify, readSubject } from '../engine/classify.ts'
import { change, diffStatements, requirements, sentences, topics } from '../engine/curriculum.ts'
import { canonical, feedLinks, htmlLinks, jsonLinks, sitemapLinks } from '../engine/discover.ts'
import { extract, extractDocx, symbolText } from '../engine/extract.ts'
import { Fetcher } from '../engine/http.ts'
import { detectType, scan } from '../engine/inspect.ts'
import { buildPassages, headingLevel, quality } from '../engine/passages.ts'
import { parseRobots } from '../engine/robots.ts'
import { LeieError, sha256, type Ports } from '../engine/types.ts'
import { makeDocx, makePdf } from './support/files.ts'

const name = (title: string, context = '', text = '', url = 'https://x.test/a.pdf') => classify({ title, context, url }, text ? [{ kind: 'text', page_from: 1, page_to: 1, section: null, locator: null, content: text, flags: [] }] : [], 'nsc')

test('a fingerprint is the standard SHA-256', async () => assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'))

test('robots: the longest rule wins, the named group beats the general one', () => {
  const r = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: EducationSourceMonitor\nDisallow: /a\nAllow: /a/b\nDisallow: /*.zip$\nCrawl-delay: 7\nSitemap: https://x.test/s.xml', 'EducationSourceMonitor/1.0')
  assert.equal(r.allows('https://x.test/'), true); assert.equal(r.allows('https://x.test/a/c'), false); assert.equal(r.allows('https://x.test/a/b/c'), true); assert.equal(r.allows('https://x.test/q.zip'), false); assert.equal(r.allows('https://x.test/q.zip?x'), true)
  assert.equal(r.delayMs, 7000); assert.deepEqual(r.sitemaps, ['https://x.test/s.xml'])
  assert.equal(parseRobots('User-agent: *\nDisallow: /', 'Other/1').allows('https://x.test/z'), false); assert.equal(parseRobots('', 'Other/1').allows('https://x.test/z'), true)
  assert.equal(parseRobots('User-agent: bot\nUser-agent: *\nDisallow: /p', 'Other/1').allows('https://x.test/p'), false)
})

test('links come with their row and heading, one spelling each', () => {
  const l = htmlLinks('<h2>Grade 12</h2><table><tr><td>Mathematics P1</td><td><a href="/f.pdf#page=2">Download</a></td></tr></table><script><a href="/no.pdf">x</a></script><a href="javascript:alert(1)">bad</a>', 'https://x.test/p/')
  assert.deepEqual(l, [{ url: 'https://x.test/f.pdf', text: '', context: 'Grade 12 | Mathematics P1 Download', label: 'Mathematics P1' }])
  assert.equal(canonical('/A b.pdf?utm_source=q&t=1#z', 'https://X.test'), 'https://x.test/A%20b.pdf?t=1')
  assert.equal(feedLinks('<rss><item><title><![CDATA[New &amp; old]]></title><link>https://x.test/n.pdf</link></item></rss>', 'https://x.test')[0].text, 'New & old')
  assert.equal(feedLinks('<feed><entry><title>T</title><link href="/e.pdf"/></entry></feed>', 'https://x.test')[0].url, 'https://x.test/e.pdf')
  assert.equal(sitemapLinks('<urlset><url><loc>https://x.test/s.pdf</loc></url></urlset>', 'https://x.test').length, 1)
  assert.equal(jsonLinks('{"d":{"r":[{"u":"/j.pdf","n":"J"}]}}', 'https://x.test', { items: 'd.r', url: 'u', title: 'n' })[0].text, 'J')
  assert.throws(() => jsonLinks('{"d":1}', 'https://x.test', { items: 'd.r', url: 'u', title: 'n' }), (e: LeieError) => e.kind === 'format_changed')
})

test('a file is what its signature says, not what it is called', () => {
  assert.equal(detectType(makePdf([['x']])), 'pdf'); assert.equal(detectType(makeDocx('')), 'docx'); assert.equal(detectType(strToU8('MZ\u0090'), 'application/pdf', 'a.pdf'), null)
  assert.equal(detectType(zipSync({ 'a.exe': strToU8('MZ') }), 'application/pdf'), null); assert.equal(detectType(strToU8('<!DOCTYPE html><html>'), 'application/pdf', 'a.pdf'), 'html'); assert.equal(detectType(strToU8('a,b\n1,2'), 'text/csv'), 'csv')
})

test('files that could act are refused', () => {
  const bad = (x: string) => scan(makePdf([['x']], { extra: x }), 'pdf')
  assert.equal(scan(makePdf([['x']]), 'pdf').safe, true)
  for (const x of ['/OpenAction << /S /JavaScript /JS (app.alert(1)) >>', '/OpenAction << /S /J#61vaScript /J#53 (x) >>', '/OpenAction << /S /Launch /F (cmd.exe) >>', '/Names << /EmbeddedFiles << >> >>']) assert.equal(bad(x).safe, false, x)
  assert.equal(scan(makeDocx('', { 'word/vbaProject.bin': 'x' }), 'docx').safe, false)
  assert.equal(scan(makeDocx('', { 'word/_rels/settings.xml.rels': '<Relationship Type="x/attachedTemplate" Target="http://evil" TargetMode="External"/>' }), 'docx').safe, false)
  const bomb = zipSync({ 'word/document.xml': new Uint8Array(60_000_000) }, { level: 9 }); assert.equal(scan(bomb, 'docx').safe, false)
})

test('PDF text keeps pages, raised and lowered characters, tables and a note of pictures', async () => {
  const x = await extract(makePdf([
    [{ t: 'Equations', size: 18, bold: true }, [{ t: 'x' }, { t: '2', dy: 5, size: 7 }, { t: ' + 2x = 10' }, { t: '-3', dy: 5, size: 7 }], [{ t: 'H' }, { t: '2', dy: -3, size: 7 }, { t: 'O boils' }]],
    [[{ t: 'Topic' }, { t: 'Marks', x: 300 }], [{ t: 'Functions' }, { t: '35', x: 300 }]]]), 'pdf')
  assert.equal(x.pages.length, 2); const a = x.pages[0].lines.map(l => l.text), b = x.pages[1].lines
  assert.deepEqual(a, ['Equations', 'x^{2} + 2x = 10^{-3}', 'H_{2}O boils']); assert.equal(x.pages[0].lines[0].bold, true)
  assert.equal(b[1].text, 'Functions | 35'); assert.equal(b[1].table, true); assert.deepEqual(x.needs_ocr, [])
  const p = buildPassages(x).passages; assert.equal(p.find(q => q.content.includes('H_{2}O'))!.page_from, 1); assert.equal(p.find(q => q.kind === 'table')!.page_from, 2)
})
test('a damaged PDF is reported, not guessed at', async () => { await assert.rejects(extract(strToU8('%PDF-1.7\nbroken'), 'pdf'), (e: LeieError) => e.kind === 'damaged_file' && !e.retry) })

test('Word keeps headings, equations and tables, and claims no page numbers', () => {
  const x = extractDocx(makeDocx('<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Energy</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">E = mc</w:t></w:r><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:t>2</w:t></w:r><w:r><w:t> and </w:t></w:r><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr></w:tbl>'))
  assert.deepEqual(x.pages[0].lines.map(l => l.text), ['Energy', 'E = mc^{2} and (a)/(b)', 'A | B']); assert.equal(x.pages[0].number, null)
  const p = buildPassages(x).passages; assert.equal(p[0].section, 'Energy'); assert.equal(p[0].page_from, null)
})
test('spreadsheets and CSV become rows', async () => {
  const xlsx = zipSync({ 'xl/workbook.xml': strToU8('<sheets><sheet name="Data" r:id="r1"/></sheets>'), 'xl/_rels/workbook.xml.rels': strToU8('<Relationship Id="r1" Target="worksheets/sheet1.xml"/>'), 'xl/sharedStrings.xml': strToU8('<sst><si><t>Province</t></si></sst>'), 'xl/worksheets/sheet1.xml': strToU8('<row r="1"><c t="s"><v>0</v></c><c><v>12</v></c></row>') })
  assert.equal((await extract(xlsx, 'xlsx')).pages[0].lines[1].text, 'Province | 12')
  assert.equal((await extract(strToU8('a,"b, c"\n1,2'), 'csv')).pages[0].lines[0].text, 'a | b, c')
})

test('Mathematical Literacy is never filed as Mathematics, nor the technical subjects', () => {
  const s = (t: string) => readSubject(t.toLowerCase())
  assert.equal(s('Mathematics P1'), 'mathematics'); assert.equal(s('Mathematical Literacy P1'), 'mathematical_literacy'); assert.equal(s('Technical Mathematics P2'), 'technical_mathematics'); assert.equal(s('Maths Lit Paper 2'), 'mathematical_literacy')
  assert.equal(s('Physical Sciences P2 (Chemistry)'), 'physical_sciences'); assert.equal(s('Technical Sciences'), 'technical_sciences'); assert.equal(s('Natural Sciences and Technology'), 'natural_sciences_technology'); assert.equal(s('Wiskundige Geletterdheid V1'), 'mathematical_literacy')
  assert.equal(s('Mathematics and Accounting'), null, 'two subjects are not one')
})
test('papers, memoranda and guidelines are told apart, with the details found', () => {
  const p = name('Mathematics P1 (English)', 'November 2023 NSC Examination Papers | Mathematics', 'NATIONAL SENIOR CERTIFICATE\nGRADE 12\nMATHEMATICS P1\nNOVEMBER 2023\nMARKS: 150')
  assert.deepEqual([p.document_type, p.subject, p.grade_min, p.grade_max, p.year, p.session, p.paper, p.language], ['question_paper', 'mathematics', 12, 12, 2023, 'november', 1, 'en']); assert.ok(p.confidence > 0.75, String(p.confidence))
  const m = name('Mathematics P1', 'November 2023', 'NATIONAL SENIOR CERTIFICATE GRADE 12 MATHEMATICS P1 NOVEMBER 2023 MARKING GUIDELINES'); assert.equal(m.document_type, 'memorandum', 'the cover says what the link does not')
  assert.equal(name('Physical Sciences GR 12 Exam Guidelines 2021 Eng').document_type, 'exam_guideline'); assert.equal(name('Curriculum and Assessment Policy Statement Grades 10-12 Mathematics').grade_min, 10)
  assert.equal(name('CAPS for Foundation Phase: Mathematics Grade R-3').grade_min, 0); assert.equal(name('Amendments to CAPS Section 4 Life Sciences Grades 10 - 12 2021').document_type, 'curriculum_amendment')
})
test('doubt is shown: clashes, gaps and impossible grades lower the confidence', () => {
  const clash = name('Mathematics P1', 'November 2023', 'GRADE 12 MATHEMATICAL LITERACY P1 NOVEMBER 2023 QUESTION PAPER'); assert.ok(clash.confidence < 0.75, String(clash.confidence))
  assert.ok(name('Download').confidence < 0.3); assert.ok(name('Physical Sciences Grade 4 question paper P1 November 2020').confidence <= 0.4)
  assert.equal(classify({ title: 'CAPS review Mathematics', url: 'https://u.test/a.pdf' }, [], 'umalusi').document_type, 'report', 'only the DBE speaks for the curriculum')
})

test('question numbers and page numbers stay with each question', async () => {
  const x = await extract(makePdf([['GRADE 12 MATHEMATICS P1', 'QUESTION 1', '1.1 Solve for x:', '1.1.1 x(x + 2) = 0', '1.2 Show that the roots are real.'], ['QUESTION 2', '2.1 Given the sequence 2; 5; 8']]), 'pdf'), p = buildPassages(x, 'question_paper').passages
  const q = (l: string) => p.find(a => a.locator === l)!; assert.equal(q('Question 1.1').page_from, 1); assert.match(q('Question 1.1').content, /1\.1\.1/); assert.equal(q('Question 2.1').page_from, 2); assert.equal(q('Question 2.1').kind, 'question')
})
test('a low-quality read is scored low and flagged', () => {
  const page = (text: string, more = {}) => ({ pages: [{ number: 1, lines: [{ text, size: 11, bold: false }], images: 0, method: 'text_layer' as const, ...more }], flags: [], needs_ocr: [] })
  assert.ok(quality(page('The learner must be able to solve equations and explain each step clearly.')).score > 0.95)
  const bad = quality(page('\ue001\ue002 the \ufffd\ufffd value \ue003')); assert.ok(bad.score < 0.7); assert.ok(bad.flags.includes('some_symbols_unreadable'))
  const ocr = quality(page('x = 2', { method: 'ocr', confidence: 0.6 }), 'mathematics'); assert.ok(ocr.score < 0.7); assert.ok(ocr.flags.includes('check_equations_against_the_scan')); assert.equal(quality(page('')).score, 0)
})

test('headings become topic proposals and requirements are word for word', async () => {
  const x = await extract(makePdf([[{ t: 'FOREWORD', size: 16, bold: true }, 'Words from the office.', { t: '1. Functions', size: 16, bold: true }, 'Learners must be able to sketch the graph of a', 'quadratic function.', 'The examination will consist of two papers.']]), 'pdf'), b = buildPassages(x, 'curriculum_statement')
  assert.deepEqual(topics(b, 'curriculum_statement').map(t => t.label), ['Functions']); const r = requirements(b.passages, 'curriculum_statement')
  assert.deepEqual(r.map(q => [q.kind, q.statement]), [['learning_outcome', 'Learners must be able to sketch the graph of a quadratic function.'], ['examination', 'The examination will consist of two papers.']]); assert.deepEqual(requirements(b.passages, 'question_paper'), [])
})
test('changes are found sentence by sentence', () => {
  const d = diffStatements(['Paper 1 counts 150 marks in total.', 'Learners must prove the sine rule.', 'Keep this.'], ['Paper 1 counts 140 marks in total.', 'Keep this.', 'Learners should use a spreadsheet for finance.'])
  assert.deepEqual(d.modified, [{ before: 'Paper 1 counts 150 marks in total.', after: 'Paper 1 counts 140 marks in total.' }]); assert.deepEqual(d.removed, ['Learners must prove the sine rule.']); assert.deepEqual(d.added, ['Learners should use a spreadsheet for finance.'])
  assert.deepEqual(sentences('Line one goes\non here. Next one.\n• A point'), ['Line one goes on here.', 'Next one.', 'A point'])
  const same = change({ version_id: 'v', relation: 'revised', academic_year: 2023, passages: [{ section: 'A', content: 'Keep this.', kind: 'text' }], requirements: [] }, [{ kind: 'text', page_from: 1, page_to: 1, section: 'A', locator: null, content: 'Keep this.', flags: [] }], [], 2023)
  assert.equal(same.text_changed, false); assert.match(same.summary, /words did not/)
})

// ---- fetching: refusals are respected, trouble is named
const web = (answer: (url: string, init?: RequestInit) => Response | Promise<Response>, hosts = ['x.test']) => new Fetcher({ fetch: (async (u: string, i: RequestInit) => String(u).endsWith('/robots.txt') ? new Response('User-agent: *\nDisallow: /no', { headers: { 'content-type': 'text/plain' } }) : answer(String(u), i)) as never, userAgent: 'EducationSourceMonitor/1.0', sleep: async () => {} } as unknown as Ports, { allowed_hosts: hosts, min_delay_ms: 1000, max_bytes: 1000 })
const kind = (k: string, retry: boolean) => (e: LeieError) => { assert.equal(e.kind, k); assert.equal(e.retry, retry); return true }
test('each refusal and failure has its own name and retry rule', async () => {
  const go = (s: number, h: Record<string, string> = {}, b: string | null = null) => web(() => new Response(b, { status: s, headers: h })).get('https://x.test/a')
  await assert.rejects(go(403), kind('blocked', false)); await assert.rejects(go(401), kind('sign_in_required', false)); await assert.rejects(go(404), kind('not_found', false)); await assert.rejects(go(500), kind('server_error', true))
  await assert.rejects(go(429, { 'retry-after': '120' }), (e: LeieError) => kind('rate_limited', true)(e) && e.waitSeconds === 120)
  await assert.rejects(go(302, { location: 'https://x.test/Login?r=1' }), kind('sign_in_required', false)); await assert.rejects(go(302, { location: 'https://evil.test/a' }), kind('outside_source', false)); await assert.rejects(go(302, { location: 'http://169.254.169.254/' }), kind('outside_source', false))
  await assert.rejects(go(200, { 'content-type': 'text/html' }, '<title>Just a moment...</title>'), kind('captcha', false)); await assert.rejects(go(200, {}, 'x'.repeat(1001)), kind('too_large', false)); await assert.rejects(go(200, { 'content-length': '50' }, 'short'), kind('interrupted_download', true))
  await assert.rejects(web(() => { throw new TypeError('no route') }).get('https://x.test/a'), kind('unreachable', true)); await assert.rejects(web(() => { const e = new Error('t'); e.name = 'TimeoutError'; throw e }).get('https://x.test/a'), kind('timeout', true))
  await assert.rejects(web(() => new Response('x')).get('https://x.test/no/a'), kind('robots_refused', false)); await assert.rejects(web(() => new Response('x')).get('https://user:pw@x.test/a'), kind('outside_source', false))
})
test('if robots.txt cannot be read, nothing is fetched', async () => {
  let fetched = 0
  const f = (s: number) => new Fetcher({ fetch: (async (u: string) => { if (String(u).endsWith('robots.txt')) return new Response('', { status: s }); fetched++; return new Response('x') }) as never, userAgent: 'E/1', sleep: async () => {} } as unknown as Ports, { allowed_hosts: ['x.test'], min_delay_ms: 1000, max_bytes: 1000 })
  await assert.rejects(f(503).get('https://x.test/a'), kind('server_error', true)); await assert.rejects(f(403).get('https://x.test/a'), kind('blocked', false)); assert.equal(fetched, 0); await f(404).get('https://x.test/a'); assert.equal(fetched, 1)
})
test('requests are spaced out', async () => {
  const waits: number[] = [], f = new Fetcher({ fetch: (async (u: string) => new Response(String(u).endsWith('robots.txt') ? 'User-agent: *\nCrawl-delay: 5' : 'x', { headers: { 'content-type': 'text/plain' } })) as never, userAgent: 'E/1', sleep: async (ms: number) => { waits.push(ms) } } as unknown as Ports, { allowed_hosts: ['x.test'], min_delay_ms: 3000, max_bytes: 1000 })
  await f.get('https://x.test/a'); await f.get('https://x.test/b'); assert.ok(waits.length === 2 && waits.every(w => w > 4900), String(waits))
})

test('a certificate that cannot be verified is refused and named', async () => {
  const bad = { fetch: async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' } }) }, userAgent: 'x', sleep: async () => {} } as never
  await assert.rejects(new Fetcher(bad, { allowed_hosts: ['www.source.test'], min_delay_ms: 0, max_bytes: 1000 }).get('https://www.source.test/'), /certificate could not be verified/)
})

test('an exam page gives one address per file, with the year from the page title', () => {
  const html = `<title>\n 2025 November Exam Papers\n</title><h2>Mathematics</h2><table><tr><td><a href="/LinkClick.aspx?fileticket=a%3d&amp;tabid=1">English</a></td><td><a href="/LinkClick.aspx?fileticket=a%3d&amp;tabid=1&amp;forcedownload=true">Download</a></td></tr></table>`
  const links = htmlLinks(html, 'https://www.source.test/x.aspx')
  assert.equal(links.length, 1); assert.equal(links[0].text, 'English'); assert.equal(links[0].label, 'Mathematics: English (2025 November Exam Papers)'); assert.match(links[0].context!, /^2025 November Exam Papers \| Mathematics \| English/)
})

test('click-counter links go straight to the page they name', () => {
  assert.equal(canonical('/LinkClick.aspx?link=https%3a%2f%2fwww.source.test%2fa(b).aspx&tabid=5', 'https://www.source.test/'), 'https://www.source.test/a(b).aspx')
  assert.equal(canonical('/LinkClick.aspx?fileticket=a%3d&tabid=1&forcedownload=true', 'https://www.source.test/'), canonical('/LinkClick.aspx?fileticket=a%3d&tabid=1', 'https://www.source.test/'))
})

test('the Symbol font is read as the signs it prints', () => {
  assert.equal(symbolText('x \uf0b9 2 \uf05c x \uf0a3 \uf070, k \uf0ce \uf0e6\uf0f6, \uf0b1\uf0a5 \uf0b4 \uf0d6 \uf0de \uf0ba \uf0c6 \uf0f2 \uf0e5 \uf0fe \uf071 \uf061 \uf07e'), 'x ≠ 2 ∴ x ≤ π, k ∈ ⎛⎞, ±∞ × √ ⇒ ≡ ∅ ∫ ∑ ⎭ θ α ∼')
})
test('chance letters inside a picture are not a script, and a real script still is', () => {
  const pdf = (s: string) => new TextEncoder().encode('%PDF-1.7\n1 0 obj <<>> stream\n' + s + '\nendstream endobj')
  assert.equal(scan(pdf('\u0007/JS%qK\\x'), 'pdf').safe, true)
  for (const s of ['/S /JavaScript', '/JS (app.alert(1))', '/JS(x)', '/JS 12 0 R', '/JS<6170>', '/J#53 (x)', '/JS % note\n (x)']) assert.equal(scan(pdf(s), 'pdf').safe, false, s)
})
test('a memorandum is recognised from its printed cover even when the link only says Memo 1', () => {
  const c = classify({ title: 'Memo 1 (Afrikaans and English)', context: '2025 November Exam Papers | Mathematics | Memo 1', url: 'https://www.source.test/LinkClick.aspx?fileticket=a', opening: 'NATIONAL\nSENIOR CERTIFICATE/\nNASIONALE SENIOR\nSERTIFIKAAT\nGRADE 12/GRAAD 12\nMATHEMATICS P1/WISKUNDE V1\nNOVEMBER 2025\nMARKING GUIDELINES/NASIENRIGLYNE' }, [], 'nsc')
  assert.deepEqual([c.document_type, c.subject, c.grade_min, c.grade_max, c.year, c.session, c.paper, c.language], ['memorandum', 'mathematics', 12, 12, 2025, 'november', 1, 'en-af'])
})

test('a question heading lost in a scan never leads to a wrong citation', () => {
  const pages = (...t: string[][]) => ({ pages: t.map((lines, i) => ({ number: i + 1, images: 0, method: 'ocr' as const, confidence: 0.9, lines: lines.map(text => ({ text, size: 11, bold: false })) })), flags: [], needs_ocr: [] })
  const b = buildPassages(pages(['QUESTION 2', '2.1 Show that it converges.'], ['7.1 A holiday costs R40 000.', 'More about it.'], ['A page with no number.'], ['9.8 metres is the height.', 'Words after a decimal.']), 'question_paper').passages
  const at = (t: string) => b.find(p => p.content.includes(t))!
  assert.equal(at('converges').locator, 'Question 2.1'); assert.equal(at('holiday').locator, 'Question 7.1'); assert.equal(at('holiday').section, 'Question 7')
  assert.equal(at('no number').locator, null); assert.equal(at('no number').section, null); assert.equal(at('after a decimal').locator, null)
})

test('formula fragments and questions are not section headings', () => {
  const h = (text: string) => headingLevel({ text, size: 16, bold: true }, 11)
  for (const t of ['sin (', 'K . What do you notice?', 'cos', '2cos α −1', 'term is 14']) assert.equal(h(t), 0, t)
  for (const t of ['1. INTRODUCTION', '3.1 Specification of Content to show Progression', 'Grade 11', 'Finance, growth and decay', 'EUCLIDEAN GEOMETRY (AFRIKAANS)']) assert.ok(h(t) > 0, t)
})
