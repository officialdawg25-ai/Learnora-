// Deterministic utilities for the ChemLab engine.
// The engine must give byte-identical results in every JavaScript runtime
// (browser, Android WebView, Node for tests, Deno for server replay), so it
// never uses Math.random, Date or locale formatting.

/** sfc32: small, fast, well-tested 32-bit PRNG. State is four uint32s. */
export interface RngState { a: number; b: number; c: number; d: number }

export function seedRng(seed: number): RngState {
  const s: RngState = { a: 0x9e3779b9, b: 0x243f6a88, c: 0xb7e15162, d: seed >>> 0 };
  for (let i = 0; i < 15; i++) nextUint32(s); // warm up
  return s;
}

export function nextUint32(s: RngState): number {
  const t = (((s.a + s.b) >>> 0) + s.d) >>> 0;
  s.d = (s.d + 1) >>> 0;
  s.a = s.b ^ (s.b >>> 9);
  s.b = (s.c + (s.c << 3)) >>> 0;
  s.c = ((s.c << 21) | (s.c >>> 11)) >>> 0;
  s.c = (s.c + t) >>> 0;
  return t >>> 0;
}

/** Uniform in [0, 1). */
export function nextFloat(s: RngState): number { return nextUint32(s) / 4294967296; }

/** Uniform in [min, max). */
export function uniform(s: RngState, min: number, max: number): number { return min + (max - min) * nextFloat(s); }

/** Approximately normal (Irwin–Hall, 12 uniforms), mean 0, sd 1. Deterministic and bounded (|z| ≤ 6). */
export function normal(s: RngState): number {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += nextFloat(s);
  return sum - 6;
}

/** Canonical JSON: object keys sorted, numbers in shortest round-trip form. */
export function canonical(value: unknown, sigDigits?: number): string {
  if (typeof value === 'number' && sigDigits && Number.isFinite(value) && value !== 0) return JSON.stringify(Number(value.toPrecision(sigDigits)));
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return '[' + value.map((v) => canonical(v, sigDigits)).join(',') + ']';
  const keys = Object.keys(value as Record<string, unknown>).filter((k) => (value as Record<string, unknown>)[k] !== undefined).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical((value as Record<string, unknown>)[k], sigDigits)).join(',') + '}';
}

/** 64-bit FNV-1a over UTF-16 code units, as 16 hex chars. Integrity chain, not a security primitive: the server replays to verify. */
export function hash64(text: string): string {
  let h1 = 0x84222325 >>> 0, h2 = 0xcbf29ce4 >>> 0; // FNV offset basis (low, high)
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    // multiply (h2:h1) by FNV prime 0x100000001b3 = 2^40 + 0x1b3
    const lo = h1 * 0x1b3;
    const hi = h2 * 0x1b3 + h1 * 0x100 + Math.floor(lo / 4294967296);
    h1 = lo >>> 0;
    h2 = hi >>> 0;
  }
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

/** Round to a resolution step (e.g. 0.05), avoiding binary artefacts like 18.350000000000001. */
export function roundTo(value: number, step: number): number {
  const decimals = Math.max(0, Math.ceil(-Math.log10(step) + 1e-9));
  return Number((Math.round(value / step) * step).toFixed(decimals));
}

/** Bisection with a fixed iteration count: identical results on every engine. f must change sign over [lo, hi]. */
export function bisect(f: (x: number) => number, lo: number, hi: number, iterations = 200): number {
  let flo = f(lo);
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const fm = f(mid);
    if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else { hi = mid; }
  }
  return (lo + hi) / 2;
}
