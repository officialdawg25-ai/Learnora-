// What only a full machine can do: read pictures of text (Tesseract) and check virus signatures (ClamAV).
// Files are handed to the programs as data, by path, in a private folder that is removed afterwards.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { LeieError, type OcrPage } from '../engine/types.ts'

const run = promisify(execFile), LIMIT = { timeout: 120_000, maxBuffer: 64 * 1024 * 1024 }
async function inFolder<T>(bytes: Uint8Array, work: (dir: string, file: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'leie-')), file = join(dir, 'file.bin')
  try { await writeFile(file, bytes, { mode: 0o600 }); return await work(dir, file) } finally { await rm(dir, { recursive: true, force: true }) }
}
/** Tesseract's word table, back into lines. Confidence is its own estimate, averaged over words. */
export function readTsv(tsv: string, page: number): OcrPage {
  const lines = new Map<string, { words: string[]; conf: number[] }>()
  for (const row of tsv.split('\n').slice(1)) {
    const c = row.split('\t'), word = c.slice(11).join('\t').trim(), conf = Number(c[10])
    if (c[0] !== '5' || !word || conf < 0) continue
    const k = c.slice(2, 5).join('.'), l = lines.get(k) ?? { words: [], conf: [] }
    l.words.push(word); l.conf.push(conf); lines.set(k, l)
  }
  const all = [...lines.values()], conf = all.flatMap(l => l.conf), mean = (x: number[]) => x.length ? x.reduce((a, b) => a + b, 0) / x.length / 100 : 0
  return { page, text: all.map(l => l.words.join(' ')).join('\n'), confidence: Math.round(mean(conf) * 1000) / 1000, low_lines: all.filter(l => mean(l.conf) < 0.6).length }
}
export const ocr = (languages: string) => (pdf: Uint8Array, pages: number[]) => inFolder(pdf, async (dir, file) => {
  const out: OcrPage[] = []
  for (const n of pages.slice(0, 400)) {
    try {
      await run('pdftoppm', ['-r', '300', '-gray', '-f', String(n), '-l', String(n), '-png', file, join(dir, 'p')], LIMIT)
      const img = (await readdir(dir)).find(f => f.startsWith('p-'))
      if (!img) throw new Error('no picture')
      const { stdout } = await run('tesseract', [join(dir, img), '-', '-l', languages, '--psm', '3', 'tsv'], LIMIT)
      out.push(readTsv(stdout, n)); await rm(join(dir, img))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new LeieError('no_ocr', 'The reading software is not installed on this runner.', true)
      console.error(JSON.stringify({ level: 'warning', message: 'A page could not be read', page: n, error: String((e as Error).message).slice(0, 200) }))
      out.push({ page: n, text: '', confidence: 0, low_lines: 0 })
    }
  }
  return out
})
export const antivirus = (bytes: Uint8Array) => inFolder(bytes, async (_dir, file) => {
  const engine = (await run('clamscan', ['--version'], LIMIT).catch(() => { throw new LeieError('no_antivirus', 'The antivirus is not installed on this runner.', true) })).stdout.trim()
  try { await run('clamscan', [...(process.env.LEIE_CLAMAV_DATABASE ? ['-d', process.env.LEIE_CLAMAV_DATABASE] : []), '--no-summary', '--stdout', file], { ...LIMIT, timeout: 300_000 }); return { clean: true, engine } }
  catch (e) {
    const x = e as { code?: number; stdout?: string }
    if (x.code === 1) return { clean: false, engine, signature: x.stdout?.match(/: (.+) FOUND/)?.[1] ?? 'unnamed' }
    throw new LeieError('antivirus_failed', 'The antivirus could not finish.', true)   // never recorded as clean
  }
})
