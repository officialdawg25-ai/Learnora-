// Shared shapes for the Education Intelligence Engine. The same engine runs in the Cloudflare
// Workflow, in the OCR runner and in the tests; only the ports below differ.

export type DetectedType = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'html' | 'text'
export interface Link { url: string; text: string; context?: string; label?: string }
export interface Connector {
  id: string; code: string; name: string; kind: 'html_index' | 'feed' | 'sitemap' | 'json_api' | 'manual'
  entry_urls: string[]; allowed_hosts: string[]; min_delay_ms: number; max_bytes: number
  config: ConnectorConfig
}
/** All patterns are regular expressions, matched without regard to case. */
export interface ConnectorConfig {
  follow?: string          // index pages to open as well (matched on "address text")
  include?: string         // document links to keep (matched on "address text context")
  exclude?: string
  documents?: string       // addresses that are files; default: common document endings
  max_pages?: number
  max_depth?: number
  json?: { items: string; url: string; title: string }   // dotted paths, for an official API
}
export interface VersionRow {
  id: string; state: string; sha256: string | null; original_key: string | null; detected_type: DetectedType | null; original_filename: string | null
  extracted_key: string | null; page_summary: unknown; document_type: string | null; subject_code: string | null; grade_min: number | null; grade_max: number | null
  academic_year: number | null; language_code: string | null; classified_by: string | null
}
export interface Job {
  id: string; token: string; kind: 'discover' | 'retrieve' | 'process' | 'ocr' | 'antivirus' | 'embed'; attempt: number; max_attempts: number; trace_id: string
  connector: Connector
  source: { id: string; code: string; name: string; authority: string; download: string }
  document: { id: string; url: string; title: string; link_context: string | null; etag: string | null; last_modified: string | null; found_on_url: string | null } | null
  version: VersionRow | null
  stats?: { pages?: number[] }
}
export interface Files {
  get(key: string): Promise<Uint8Array | null>
  /** Never replaces a stored file: originals are kept for good. */
  putOnce(key: string, bytes: Uint8Array, type: string): Promise<void>
}
export interface Ports {
  rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T>
  files: Files
  fetch: typeof fetch
  userAgent: string
  sleep(ms: number): Promise<void>
  log(entry: Record<string, unknown>): void
  embed?: { model: string; run(texts: string[]): Promise<number[][]> }
  /** Only the runner has these: reading pictures of text, and virus signatures. */
  ocr?: (pdf: Uint8Array, pages: number[]) => Promise<OcrPage[]>
  antivirus?: (bytes: Uint8Array) => Promise<{ clean: boolean; engine: string; signature?: string }>
}
export interface OcrPage { page: number; text: string; confidence: number; low_lines: number }

export interface Line { text: string; size: number; bold: boolean; table?: boolean; top?: number }
export interface Page { number: number | null; lines: Line[]; images: number; method: 'text_layer' | 'ocr' | 'markup'; confidence?: number; sheet?: string }
export interface Extracted { pages: Page[]; flags: string[]; title?: string; needs_ocr: number[] }
export interface Passage { kind: 'text' | 'table' | 'question' | 'answer' | 'figure'; page_from: number | null; page_to: number | null; section: string | null; locator: string | null; content: string; flags: string[] }

/** A failure with a known cause. `retry` says whether waiting could help. */
export class LeieError extends Error {
  kind: string; retry: boolean; waitSeconds?: number
  constructor(kind: string, message: string, retry = false, waitSeconds?: number) { super(message); this.kind = kind; this.retry = retry; this.waitSeconds = waitSeconds }
}
export async function sha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
  const d = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}
export const squash = (s: string) => s.replace(/[\s\u00a0]+/g, ' ').trim()
