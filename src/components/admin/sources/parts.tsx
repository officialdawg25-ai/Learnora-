import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { call, tone, type Row, type RpcError } from './api'

export type Ctx = { onNotice: (m: string) => void; manage: boolean; verify: boolean; open: (document: string, version?: string) => void; refresh: () => void }
export function useRpc<T = any>(name: string, args: Row = {}) {
  const key = name + JSON.stringify(args), [data, setData] = useState<T | null>(null), [error, setError] = useState<RpcError | null>(null), [loading, setLoading] = useState(true), turn = useRef(0)
  const load = useCallback(async () => {
    const n = ++turn.current; setLoading(true)
    try { const d = await call<T>(name, args); if (n === turn.current) { setData(d); setError(null) } }
    catch (e) { if (n === turn.current) setError(e as RpcError) }
    finally { if (n === turn.current) setLoading(false) }
  }, [key])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); return () => { turn.current++ } }, [load])
  return { data, error, loading, load }
}
export const Tag = ({ value, text }: { value: string; text: string }) => <span className={'sic-tag ' + tone(value)}>{text}</span>
export function Load({ of, children }: { of: { data: unknown; error: RpcError | null; loading: boolean; load: () => void }; children: ReactNode }) {
  if (of.error) return <div className="sic-note bad" role="alert"><p>{of.error.code === '42501' ? 'Your account does not have permission to see this.' : 'This could not load: ' + of.error.message}</p>{of.error.code !== '42501' && <button className="text-button" onClick={of.load}>Try again</button>}</div>
  if (of.data == null) return <p className="form-hint" role="status">Loading…</p>
  return <>{children}</>
}
export function Pager({ total, at, per, go }: { total: number; at: number; per: number; go: (n: number) => void }) {
  if (total <= per) return null
  return <nav className="sic-pager" aria-label="Pages"><button className="button button-outline small" disabled={at === 0} onClick={() => go(Math.max(0, at - per))}>Previous</button><span>{at + 1} to {Math.min(total, at + per)} of {total}</span><button className="button button-outline small" disabled={at + per >= total} onClick={() => go(at + per)}>Next</button></nav>
}
/** Runs one action at a time and reports what the database answered. */
export function useAct(onNotice: (m: string) => void) {
  const [busy, setBusy] = useState(false)
  return { busy, act: async (f: () => Promise<string | void>) => { setBusy(true); try { const m = await f(); if (m) onNotice(m) } catch (e) { onNotice((e as Error).message) } finally { setBusy(false) } } }
}
