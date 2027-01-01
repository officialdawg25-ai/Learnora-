// One job at a time. Every step saves before the next begins, so a stopped job carries on from its
// last saved step, and doing a step twice gives the same result.
import { classify } from './classify.ts'
import { change, requirements, topics, type Base } from './curriculum.ts'
import { discover } from './discover.ts'
import { extract } from './extract.ts'
import { Fetcher } from './http.ts'
import { detectType, scan } from './inspect.ts'
import { buildPassages, quality } from './passages.ts'
import { LeieError, sha256, type Extracted, type Job, type OcrPage, type Ports, type VersionRow } from './types.ts'

const MIME: Record<string, string> = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', html: 'text/html', text: 'text/plain' }
const json = (o: unknown) => new TextEncoder().encode(JSON.stringify(o)), unjson = <T>(b: Uint8Array | null): T | null => b ? JSON.parse(new TextDecoder().decode(b)) as T : null
const ids = (j: Job) => ({ p_job: j.id, p_token: j.token })

/** The words on the first two pages, headings and cover included. */
const openingText = (x: Extracted) => x.pages.filter(g => (g.number ?? 1) <= 2).flatMap(g => g.lines.map(l => l.text)).slice(0, 120).join('\n')
const PART = 500
async function discoverJob(p: Ports, j: Job) {
  const d = await discover(p, j.connector, await p.rpc('leie_known_pages', ids(j)))
  const saved = { new: 0, missing: 0, seen: 0 }
  for (let i = 0, last = false; !last; i += PART) {
    last = i + PART >= d.documents.length
    const r = await p.rpc<typeof saved>('leie_save_discovery', { ...ids(j), p_pages: last ? d.pages : [], p_documents: d.documents.slice(i, i + PART), p_complete: d.complete, p_last: last })
    saved.new += r.new; saved.missing += r.missing; saved.seen += r.seen
  }
  return { ...saved, pages: d.pages.length, problems: d.problems.slice(0, 20) }
}
async function retrieveJob(p: Ports, j: Job) {
  const doc = j.document!, began = Date.now(), web = new Fetcher(p, j.connector)
  // A first retrieval is never conditional: we have nothing to compare with.
  const first = j.version?.sha256 == null && j.version !== null
  const got = await web.get(doc.url, first ? {} : { etag: doc.etag, lastModified: doc.last_modified })
  const etag = got.headers.get('etag'), last = got.headers.get('last-modified')
  if (got.notModified) return p.rpc('leie_save_download', { ...ids(j), p_file: { not_modified: true, etag, last_modified: last } })
  const declared = got.headers.get('content-type') ?? '', type = detectType(got.bytes, declared, got.url)
  if (!got.bytes.length) throw new LeieError('empty_file', 'The source sent an empty file.', true)
  if (!type) throw new LeieError('unsupported_type', 'This is not a kind of file Learnora reads.')
  // A web page where a document should be is an error page or a moved link, not the document.
  if (type === 'html' && /\.(pdf|docx?|xlsx?|csv)(\?|$)/i.test(doc.url)) throw new LeieError('not_a_document', 'The source sent a web page instead of the document.')
  const hash = await sha256(got.bytes), key = `originals/${j.source.code}/${hash}.${type}`
  await p.files.putOnce(key, got.bytes, MIME[type])
  const name = got.headers.get('content-disposition')?.match(/filename\*?=(?:UTF-8'')?"?([^";]+)/i)?.[1] ?? new URL(got.url).pathname.split('/').pop() ?? ''
  let filename = name; try { filename = decodeURIComponent(name) } catch { /* keep as sent */ }
  return p.rpc('leie_save_download', { ...ids(j), p_file: { sha256: hash, byte_size: got.bytes.length, declared_type: declared, detected_type: type, original_key: key, filename: filename.replace(/[\\/\u0000-\u001f]/g, '_').slice(0, 300), final_url: got.url, etag, last_modified: last, duration_ms: Date.now() - began } })
}
async function original(p: Ports, v: VersionRow) {
  const b = v.original_key ? await p.files.get(v.original_key) : null
  if (!b) throw new LeieError('file_missing', 'The stored original could not be read.', true)
  if (await sha256(b) !== v.sha256) throw new LeieError('file_altered', 'The stored file does not match its recorded fingerprint. It was not used.')
  return b
}
/** Runs the next step for a document and says whether there is more to do. */
export async function processStep(p: Ports, j: Job): Promise<{ done: boolean; stats?: Record<string, unknown> }> {
  const v = await p.rpc<VersionRow>('leie_version', ids(j)), doc = j.document!, began = Date.now()
  if (v.state === 'quarantined') {
    const s = scan(await original(p, v), v.detected_type!)
    return { done: await p.rpc('leie_save_scan', { ...ids(j), p_scan: s }) === 'rejected' }
  }
  if (v.state === 'scanned') {
    const x = await extract(await original(p, v), v.detected_type!)
    const okey = (v.page_summary as { ocr_key?: string } | null)?.ocr_key
    if (x.needs_ocr.length) {
      const read = okey ? unjson<OcrPage[]>(await p.files.get(okey)) : null
      if (!read) { await p.rpc('leie_request_ocr', { ...ids(j), p_pages: x.needs_ocr }); return { done: true, stats: { waiting_for_ocr: x.needs_ocr.length } } }
      for (const o of read) {
        const page = x.pages.find(q => q.number === o.page)
        if (page) Object.assign(page, { method: 'ocr', confidence: o.confidence, lines: o.text.split('\n').filter(t => t.trim()).map(t => ({ text: t.replace(/\s+/g, ' ').trim(), size: 11, bold: false })) })
      }
    }
    const guess = classify({ title: doc.title, context: doc.link_context, url: doc.url, filename: v.original_filename, meta_title: x.title, opening: openingText(x) }, buildPassages(x).passages, j.source.code)
    const built = buildPassages(x, guess.document_type), q = quality(x, guess.subject ?? ''), text = built.passages.filter(b => b.kind !== 'figure').map(b => b.content).join('\n')
    if (!text.trim()) throw new LeieError('no_text', 'No text could be read from this document.')
    const key = `extracted/${v.sha256}/${j.id}-${j.attempt}.json`
    await p.files.putOnce(key, json(x), 'application/json')
    const ocr = x.pages.filter(g => g.method === 'ocr').length
    await p.rpc('leie_save_extraction', { ...ids(j), p_x: { extracted_key: key, method: ocr ? ocr === x.pages.length ? 'ocr' : 'mixed' : v.detected_type === 'pdf' ? 'text_layer' : 'markup', page_count: x.pages[0]?.number === null ? null : x.pages.length, text_chars: text.length, text_sha256: await sha256(text.toLowerCase().replace(/\s+/g, ' ')),
      quality: q.score, flags: q.flags, pages: x.pages.map(g => ({ page: g.number, chars: g.lines.reduce((n, l) => n + l.text.length, 0), pictures: g.images, method: g.method, confidence: g.confidence ?? null })), passages: built.passages, duration_ms: Date.now() - began } })
    return { done: false }
  }
  const x = unjson<Extracted>(v.extracted_key ? await p.files.get(v.extracted_key) : null)
  if (!x) throw new LeieError('file_missing', 'The extracted text could not be read.', true)
  if (v.state === 'extracted') {
    const c = classify({ title: doc.title, context: doc.link_context, url: doc.url, filename: v.original_filename, meta_title: x.title, opening: openingText(x) }, buildPassages(x).passages, j.source.code)
    await p.rpc('leie_save_classification', { ...ids(j), p_c: c })
    return { done: false }
  }
  if (v.state === 'classified') {
    const type = v.document_type ?? 'other', built = buildPassages(x, type), t = topics(built, type), r = requirements(built.passages, type), base = await p.rpc<Base | null>('leie_comparison_base', ids(j))
    await p.rpc('leie_save_mapping', { ...ids(j), p_m: { topics: t, requirements: r, confidence: t.length ? Math.round(t.reduce((n, a) => n + a.confidence, 0) / t.length * 1000) / 1000 : null, change: base ? change(base, built.passages, r, v.academic_year) : null } })
    return { done: true, stats: { topics: t.length, requirements: r.length } }
  }
  return { done: true }
}
async function ocrJob(p: Ports, j: Job) {
  if (!p.ocr) throw new LeieError('no_ocr', 'This worker cannot read scanned pages.', true)
  const v = await p.rpc<VersionRow>('leie_version', ids(j)), bytes = await original(p, v), pages = (await p.rpc<{ pages: number[] }>('leie_job_stats', ids(j))).pages ?? []
  const read = await p.ocr(bytes, pages)
  if (!read.some(r => r.text.trim())) throw new LeieError('ocr_failed', 'The scanned pages could not be read.', j.attempt < 2)
  const key = `ocr/${v.sha256}/${j.id}-${j.attempt}.json`
  await p.files.putOnce(key, json(read), 'application/json')
  const stats = { pages: read.length, mean_confidence: Math.round(read.reduce((n, r) => n + r.confidence, 0) / read.length * 1000) / 1000, hard_lines: read.reduce((n, r) => n + r.low_lines, 0) }
  await p.rpc('leie_save_ocr', { ...ids(j), p_key: key, p_stats: stats })
  return stats
}
async function antivirusJob(p: Ports, j: Job) {
  if (!p.antivirus) throw new LeieError('no_antivirus', 'This worker has no antivirus.', true)
  const v = await p.rpc<VersionRow>('leie_version', ids(j)), result = await p.antivirus(await original(p, v))
  return { result: await p.rpc('leie_save_antivirus', { ...ids(j), p_result: result }) }
}
async function embedJob(p: Ports, j: Job) {
  if (!p.embed) throw new LeieError('no_ai', 'The AI service is not connected.', true)
  let n = 0
  for (let i = 0; i < 400; i++) {
    const batch = await p.rpc<{ id: string; text: string }[]>('leie_chunks_to_embed', { ...ids(j), p_limit: 50 })
    if (!batch.length) break
    let out: number[][]
    try { out = await p.embed.run(batch.map(b => b.text.slice(0, 6000))) } catch { throw new LeieError('ai_unavailable', 'The AI service did not answer. Word search still works for this document.', true) }
    if (out.length !== batch.length || out.some(e => e.length !== 1024 || e.some(x => !Number.isFinite(x)))) throw new LeieError('ai_bad_answer', 'The AI service returned something unusable. Word search still works for this document.', true)
    await p.rpc('leie_save_embeddings', { ...ids(j), p_model: p.embed.model, p_items: batch.map((b, k) => ({ id: b.id, embedding: JSON.stringify(out[k]) })) })
    n += batch.length
  }
  return { passages: n }
}

export async function runStep(p: Ports, j: Job): Promise<{ done: boolean; stats?: Record<string, unknown> }> {
  if (j.kind === 'process') return processStep(p, j)
  const stats = await (j.kind === 'discover' ? discoverJob : j.kind === 'retrieve' ? retrieveJob : j.kind === 'ocr' ? ocrJob : j.kind === 'antivirus' ? antivirusJob : embedJob)(p, j)
  return { done: true, stats: stats as Record<string, unknown> }
}
export async function finish(p: Ports, j: Job, stats: Record<string, unknown> | undefined) { await p.rpc('leie_finish_job', { ...ids(j), p_stats: stats ?? {} }) }
export async function fail(p: Ports, j: Job, e: unknown) {
  const known = e instanceof LeieError ? e : null
  p.log({ level: 'error', trace: j.trace_id, job: j.id, kind: j.kind, class: known?.kind ?? 'internal', message: known?.message ?? (e as Error)?.message })
  try { return await p.rpc<string>('leie_fail_job', { ...ids(j), p_class: known?.kind ?? 'internal', p_reason: known?.message ?? 'Something went wrong inside Learnora while handling this.', p_retry: known ? known.retry : true, p_wait_seconds: known?.waitSeconds ?? null }) }
  catch (x) { p.log({ level: 'error', trace: j.trace_id, job: j.id, message: 'Could not record the failure: ' + (x as Error).message }); return 'unrecorded' } // the lease runs out and the job is given back
}
/** Runs a whole job: used by the runner and the tests. The Workflow runs the same steps one by one. */
export async function runJob(p: Ports, j: Job): Promise<string> {
  const began = Date.now()
  try {
    let r
    for (let i = 0; i < 8; i++) { r = await runStep(p, j); if (r.done) break }
    await finish(p, j, r?.stats)
    p.log({ level: 'info', trace: j.trace_id, job: j.id, kind: j.kind, ms: Date.now() - began, ...r?.stats })
    return 'succeeded'
  } catch (e) { return fail(p, j, e) }
}
