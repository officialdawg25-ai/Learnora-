// The real reading and antivirus programs. Skipped, and said so, where they are not installed.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { antivirus, ocr, readTsv } from '../runner/tools.ts'
import { extract } from '../engine/extract.ts'
import { makePdf } from './support/files.ts'

const has = (c: string, a: string) => spawnSync(c, [a]).error === undefined
test('only words are read from the word table', () => { const r = readTsv('h\n5\t1\t1\t1\t1\t1\t0\t0\t0\t0\t90\tHello\n5\t1\t1\t1\t1\t2\t0\t0\t0\t0\t70\tthere\n4\t1\t1\t1\t2\t0\t0\t0\t0\t0\t-1\t\n5\t1\t1\t1\t2\t1\t0\t0\t0\t0\t30\tblur', 4); assert.deepEqual(r, { page: 4, text: 'Hello there\nblur', confidence: 0.633, low_lines: 1 }) })
test('a scanned page is read, with its page number', { skip: !has('tesseract', '--version') || !has('pdftoppm', '-v') ? 'Tesseract or Poppler is not installed' : false }, async () => {
  const d = mkdtempSync(join(tmpdir(), 'leie-t-')); writeFileSync(join(d, 'a.pdf'), makePdf([[{ t: 'GRADE 12 MATHEMATICS TEST FIXTURE', size: 18 }, { t: 'Learners must be able to sketch the graph of a function.', size: 14 }]])); execFileSync('pdftoppm', ['-r', '200', '-gray', '-jpeg', join(d, 'a.pdf'), join(d, 'p')])
  const jpg = readFileSync(join(d, 'p-1.jpg')), scan = makePdf([['First page has words, enough of them to count as text.'], []], { jpegs: [undefined as never, { data: jpg, w: 1653, h: 2339 }] }), x = await extract(scan, 'pdf'); assert.deepEqual(x.needs_ocr, [2])
  const [r] = await ocr('eng')(scan, [2]); assert.equal(r.page, 2); assert.match(r.text, /sketch the graph of a function/); assert.ok(r.confidence > 0.8, String(r.confidence))
})
test('the antivirus recognises the standard harmless test file', { skip: !has('clamscan', '--version') ? 'ClamAV is not installed' : false }, async () => {
  const eicar = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
  // A signature file holding only this one entry, so the test does not depend on a download.
  const db = join(mkdtempSync(join(tmpdir(), 'leie-v-')), 't.hdb'); writeFileSync(db, `${createHash('md5').update(eicar).digest('hex')}:${eicar.length}:Eicar-Test\n`); process.env.LEIE_CLAMAV_DATABASE = db;
  const r = await antivirus(new TextEncoder().encode(eicar)); assert.equal(r.clean, false); assert.match(r.signature!, /eicar/i); assert.equal((await antivirus(new TextEncoder().encode('hello'))).clean, true)
})
