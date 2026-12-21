// Small CSV reader and writer for roster import and export (N-02).
// Reads RFC 4180 style CSV: commas, quoted fields, doubled quotes, CRLF or LF.

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const s = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += c
    } else if (c === '"' && field === '') quoted = true
    else if (c === ',' || c === ';') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(x => x.trim() !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(x => x.trim() !== '')) rows.push(row)
  return rows
}

// A cell that starts with = + - @ (or a tab or carriage return) can run as a
// formula in a spreadsheet, so it is prefixed with an apostrophe.
function cell(v: unknown): string {
  let t = v == null ? '' : String(v)
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t
  return /[",;\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

export type RosterRow = { email: string; role: string }
export type RosterParse = { rows: RosterRow[]; skipped: number }

// Accepts a file with a header row (any column order, needs "email"; "role" is
// optional) or plain lines of "email" or "email,role".
export function rosterRowsFromCsv(text: string): RosterParse {
  const table = parseCsv(text)
  if (!table.length) return { rows: [], skipped: 0 }
  const head = table[0].map(h => h.trim().toLowerCase())
  const hasHeader = head.some(h => h === 'email' || h === 'e-mail' || h === 'email address')
  const ei = hasHeader ? head.findIndex(h => h === 'email' || h === 'e-mail' || h === 'email address') : 0
  const ri = hasHeader ? head.indexOf('role') : 1
  const rows: RosterRow[] = []
  let skipped = 0
  const seen = new Set<string>()
  for (const r of hasHeader ? table.slice(1) : table) {
    const email = (r[ei] ?? '').trim().toLowerCase()
    const role = ((ri >= 0 ? r[ri] : '') ?? '').trim().toLowerCase() || 'learner'
    if (!email) { skipped++; continue }
    const key = email + '|' + role
    if (seen.has(key)) { skipped++; continue }
    seen.add(key)
    rows.push({ email, role })
  }
  return { rows, skipped }
}
