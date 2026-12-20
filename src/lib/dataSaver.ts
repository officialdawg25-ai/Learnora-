// Data saver and data meter.
//
// Data saver is on when the learner turns it on, or by default when the
// browser reports Save-Data. It switches live classes to audio-only, skips
// the animated splash and turns off decorative motion.
//
// The meter adds up the bytes this app downloads, as the browser reports
// them (PerformanceResourceTiming.transferSize). It is an estimate: the
// browser reports 0 for files served from its cache and for some
// cross-origin files, and it cannot see other apps on the device.

const KEY = 'learnora.dataSaver'
const METER_KEY = 'learnora.dataMeter'

type Conn = { saveData?: boolean }
const nav = () => (typeof navigator !== 'undefined' ? navigator as Navigator & { connection?: Conn } : undefined)

export function isDataSaverOn(): boolean {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'on') return true
    if (v === 'off') return false
  } catch { /* storage unavailable */ }
  return Boolean(nav()?.connection?.saveData)
}

export function setDataSaver(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off') } catch { /* ignore */ }
  applyDataSaver()
  window.dispatchEvent(new CustomEvent('learnora:data-saver', { detail: on }))
}

export function applyDataSaver() {
  if (typeof document !== 'undefined') document.documentElement.dataset.dataSaver = isDataSaverOn() ? 'on' : 'off'
}

type Day = { date: string; bytes: number }
const today = () => new Date().toISOString().slice(0, 10)

function readMeter(): Day[] {
  try { const v = JSON.parse(localStorage.getItem(METER_KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
function addBytes(n: number) {
  if (!n || n < 0) return
  const days = readMeter(), d = today()
  const row = days.find(x => x.date === d)
  if (row) row.bytes += n; else days.push({ date: d, bytes: n })
  try { localStorage.setItem(METER_KEY, JSON.stringify(days.slice(-30))) } catch { /* ignore */ }
}

let started = false
export function startDataMeter() {
  if (started || typeof PerformanceObserver === 'undefined') return
  started = true
  try {
    const obs = new PerformanceObserver(list => {
      let sum = 0
      for (const e of list.getEntries()) sum += (e as PerformanceResourceTiming).transferSize || 0
      addBytes(sum)
    })
    obs.observe({ type: 'resource', buffered: true })
    obs.observe({ type: 'navigation', buffered: true })
  } catch { /* unsupported */ }
}

export function dataUsage() {
  const days = readMeter(), d = today()
  const weekAgo = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10)
  return {
    today: days.find(x => x.date === d)?.bytes ?? 0,
    last7: days.filter(x => x.date >= weekAgo).reduce((s, x) => s + x.bytes, 0),
  }
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
