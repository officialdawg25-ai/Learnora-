// Learnora answer checker (spike, Stage Two phase 2d).
//
// Decides whether a learner's typed maths answer is equivalent to the answer key.
// Three verdicts only: 'equivalent', 'not_equivalent' and 'undetermined'.
// 'undetermined' means the checker will not guess: the answer goes to a person to mark.
//
// Method:
//   * expressions with no variables are compared exactly with rational arithmetic when
//     possible (so 0.5, 1/2 and 2/4 agree), otherwise numerically with a tight tolerance;
//   * expressions with variables are compared by evaluating both at many seeded sample
//     points. Agreement at every usable point counts as equivalent. Too few usable points
//     (for example, both sides undefined almost everywhere) gives 'undetermined';
//   * equations (a = b) are equivalent when (a - b) of one is a constant non-zero multiple
//     of (a - b) of the other at every sample point.
// Limits, by design: no symbolic simplification and no "simplest form" check. Two expressions
// that differ only at isolated points (such as (x^2-1)/(x-1) and x+1) are reported equivalent.
// The letter e is a variable, not Euler's number. Ambiguous input, such as "1,000" (a thousand, or one with a decimal comma), is 'undetermined'.
// No dependencies, no network, no personal data: input is the answer text and the key only.

export type Verdict = 'equivalent' | 'not_equivalent' | 'undetermined';
export interface CheckResult { verdict: Verdict; reason: string }
export interface CheckOptions { decimalComma?: boolean; samples?: number }

type Node =
  | { k: 'num'; v: number; exact: Rat | null }
  | { k: 'var'; name: string }
  | { k: 'const'; name: 'pi' }
  | { k: 'neg'; a: Node }
  | { k: 'bin'; op: '+' | '-' | '*' | '/' | '^'; a: Node; b: Node }
  | { k: 'fn'; name: string; a: Node };

const MAX_LEN = 200;
const MAX_DEPTH = 60;
const FUNCS = new Set(['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'abs']);

class ParseError extends Error {}

// ---------- rationals (BigInt) ----------
type Rat = { n: bigint; d: bigint };
const gcd = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const rat = (n: bigint, d: bigint = 1n): Rat | null => {
  if (d === 0n) return null;
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
};
const ratFromDecimal = (s: string): Rat | null => {
  const [i, f = ''] = s.split('.');
  return rat(BigInt(i + f), 10n ** BigInt(f.length));
};
const BIG = 10n ** 60n;
const tooBig = (r: Rat | null) => r !== null && (r.n > BIG || r.n < -BIG || r.d > BIG);

function exactEval(t: Node): Rat | null {
  let r: Rat | null = null;
  switch (t.k) {
    case 'num': return t.exact;
    case 'neg': { const a = exactEval(t.a); return a && { n: -a.n, d: a.d }; }
    case 'bin': {
      const a = exactEval(t.a), b = exactEval(t.b);
      if (!a || !b) return null;
      if (t.op === '+') r = rat(a.n * b.d + b.n * a.d, a.d * b.d);
      else if (t.op === '-') r = rat(a.n * b.d - b.n * a.d, a.d * b.d);
      else if (t.op === '*') r = rat(a.n * b.n, a.d * b.d);
      else if (t.op === '/') r = rat(a.n * b.d, a.d * b.n);
      else {
        if (b.d !== 1n || b.n > 64n || b.n < -64n) return null;
        const e = b.n < 0n ? -b.n : b.n;
        const p = rat(a.n ** e, a.d ** e);
        r = p && (b.n < 0n ? rat(p.d, p.n) : p);
      }
      return tooBig(r) ? null : r;
    }
    default: return null;
  }
}

// ---------- tokenizer ----------
type Tok = { t: 'num'; v: string } | { t: 'id'; v: string } | { t: 'op'; v: string };

function normalise(raw: string, decimalComma: boolean): string {
  // superscripts first: NFKC would turn x² into x2
  let s = raw.replace(/²/g, '^2').replace(/³/g, '^3').normalize('NFKC').trim()
    .replace(/[−–—]/g, '-').replace(/[×·∙]/g, '*').replace(/÷/g, '/')
    .replace(/π/g, 'pi').replace(/√/g, 'sqrt')
    .replace(/\*\*/g, '^').replace(/\s+/g, ' ');
  if (s.includes(',')) {
    if (!decimalComma) throw new ParseError('commas are not accepted');
    // "1,000" could be a thousand or 1.000: refuse to guess.
    if (/\d,\d{3}(?!\d)/.test(s)) throw new ParseError('ambiguous comma');
    s = s.replace(/(\d),(\d)/g, '$1.$2');
    if (s.includes(',')) throw new ParseError('unexpected comma');
  }
  return s;
}

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    const num = /^(\d+(\.\d+)?|\.\d+)/.exec(s.slice(i));
    if (num) { out.push({ t: 'num', v: num[0] }); i += num[0].length; continue; }
    const word = /^[A-Za-z]+/.exec(s.slice(i));
    if (word) {
      let w = word[0];
      i += w.length;
      // split a run of letters into known names and single-letter variables: "2xy" = 2*x*y, "sinx" = sin x
      while (w.length) {
        const name = ['sqrt', 'sin', 'cos', 'tan', 'abs', 'log', 'ln', 'pi'].find((f) => w.toLowerCase().startsWith(f));
        if (name) { out.push({ t: 'id', v: name }); w = w.slice(name.length); }
        else { out.push({ t: 'id', v: w[0] }); w = w.slice(1); }
      }
      continue;
    }
    if ('+-*/^()=|'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new ParseError(`unexpected character "${c}"`);
  }
  return out;
}

// ---------- parser ----------
function parse(tokens: Tok[]): Node {
  let p = 0, depth = 0;
  const peek = () => tokens[p];
  const isOp = (v: string) => peek()?.t === 'op' && peek()!.v === v;
  const enter = () => { if (++depth > MAX_DEPTH) throw new ParseError('expression too deeply nested'); };

  const startsPrimary = () => { const k = peek(); return !!k && (k.t === 'num' || k.t === 'id' || (k.t === 'op' && k.v === '(')); }; // not '|': it may close an absolute value

  function expr(): Node {
    enter();
    let a = term();
    while (isOp('+') || isOp('-')) { const op = tokens[p++].v as '+' | '-'; a = { k: 'bin', op, a, b: term() }; }
    depth--; return a;
  }
  function term(): Node {
    let a = unary();
    for (;;) {
      if (isOp('*') || isOp('/')) { const op = tokens[p++].v as '*' | '/'; a = { k: 'bin', op, a, b: unary() }; }
      else if (startsPrimary()) a = { k: 'bin', op: '*', a, b: power() }; // implicit multiplication
      else return a;
    }
  }
  function unary(): Node {
    if (isOp('-')) { p++; enter(); const a = unary(); depth--; return { k: 'neg', a }; }
    if (isOp('+')) { p++; return unary(); }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (isOp('^')) { p++; enter(); const e = unary(); depth--; return { k: 'bin', op: '^', a: base, b: e }; }
    return base;
  }
  function primary(): Node {
    const k = tokens[p++];
    if (!k) throw new ParseError('incomplete expression');
    if (k.t === 'num') return { k: 'num', v: Number(k.v), exact: ratFromDecimal(k.v.startsWith('.') ? '0' + k.v : k.v) };
    if (k.t === 'id') {
      if (k.v === 'pi') return { k: 'const', name: 'pi' };
      if (FUNCS.has(k.v)) { enter(); const a = isOp('(') ? primary() : power(); depth--; return { k: 'fn', name: k.v, a }; }
      return { k: 'var', name: k.v };
    }
    if (k.v === '(') { const a = expr(); if (!isOp(')')) throw new ParseError('missing )'); p++; return a; }
    if (k.v === '|') { const a = expr(); if (!isOp('|')) throw new ParseError('missing |'); p++; return { k: 'fn', name: 'abs', a }; }
    throw new ParseError(`unexpected "${k.v}"`);
  }

  const tree = expr();
  if (p !== tokens.length) throw new ParseError(`unexpected "${tokens[p].v}"`);
  return tree;
}

type Parsed = { kind: 'expr'; e: Node } | { kind: 'eq'; l: Node; r: Node };

function parseAnswer(raw: string, decimalComma: boolean): Parsed {
  if (raw.length > MAX_LEN) throw new ParseError('answer too long');
  const toks = tokenize(normalise(raw, decimalComma));
  if (!toks.length) throw new ParseError('empty answer');
  const eqs = toks.reduce((n, t, i) => (t.t === 'op' && t.v === '=' ? [...n, i] : n), [] as number[]);
  if (eqs.length > 1) throw new ParseError('more than one "="');
  if (eqs.length === 1) {
    const i = eqs[0];
    if (i === 0 || i === toks.length - 1) throw new ParseError('incomplete equation');
    return { kind: 'eq', l: parse(toks.slice(0, i)), r: parse(toks.slice(i + 1)) };
  }
  return { kind: 'expr', e: parse(toks) };
}

// ---------- evaluation ----------
function evaluate(t: Node, env: Record<string, number>): number {
  switch (t.k) {
    case 'num': return t.v;
    case 'var': return env[t.name];
    case 'const': return Math.PI;
    case 'neg': return -evaluate(t.a, env);
    case 'fn': {
      const a = evaluate(t.a, env);
      switch (t.name) {
        case 'sqrt': return a < 0 ? NaN : Math.sqrt(a);
        case 'sin': return Math.sin(a);
        case 'cos': return Math.cos(a);
        case 'tan': return Math.tan(a);
        case 'ln': return a <= 0 ? NaN : Math.log(a);
        case 'log': return a <= 0 ? NaN : Math.log10(a);
        case 'abs': return Math.abs(a);
      }
      return NaN;
    }
    case 'bin': {
      const a = evaluate(t.a, env), b = evaluate(t.b, env);
      switch (t.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? NaN : a / b;
        case '^': return a < 0 && !Number.isInteger(b) ? NaN : Math.pow(a, b);
      }
    }
  }
  return NaN;
}

function variables(t: Node, out = new Set<string>()): Set<string> {
  if (t.k === 'var') out.add(t.name);
  else if (t.k === 'neg' || t.k === 'fn') variables(t.a, out);
  else if (t.k === 'bin') { variables(t.a, out); variables(t.b, out); }
  return out;
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

// Deterministic sample points: the same answer always gets the same verdict.
function* samplePoints(vars: string[], n: number) {
  let seed = 0x2f6b1d3;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  for (let i = 0; i < n; i++) {
    const env: Record<string, number> = {};
    // mix small values, values in (0, 1) and larger magnitudes; avoid exact integers
    const scale = [1, 3, 10][i % 3];
    for (const v of vars) env[v] = (rnd() * 2 - 1) * scale + 0.0137 * (i + 1);
    yield env;
  }
}

function compareFunctions(f: (env: Record<string, number>) => number, g: (env: Record<string, number>) => number,
  vars: string[], samples: number, ratio: boolean): CheckResult {
  let usable = 0, k: number | null = null;
  for (const env of samplePoints(vars, samples)) {
    const a = f(env), b = g(env);
    const fa = Number.isFinite(a), fb = Number.isFinite(b);
    if (!fa && !fb) continue;
    if (fa !== fb) return { verdict: 'not_equivalent', reason: 'defined in different places' };
    if (Math.abs(a) > 1e12 || Math.abs(b) > 1e12) continue; // too large to compare reliably
    if (ratio) {
      if (close(a, 0) && close(b, 0)) continue;
      if (close(a, 0) !== close(b, 0)) return { verdict: 'not_equivalent', reason: 'equations differ' };
      const q = a / b;
      if (k === null) k = q; else if (!close(q, k)) return { verdict: 'not_equivalent', reason: 'equations differ' };
    } else if (!close(a, b)) return { verdict: 'not_equivalent', reason: 'values differ' };
    usable++;
  }
  if (usable < Math.min(8, samples)) return { verdict: 'undetermined', reason: 'too few points to compare' };
  return { verdict: 'equivalent', reason: ratio ? 'equivalent equations' : 'same value at every sample point' };
}

export function checkAnswer(answer: string, key: string, opts: CheckOptions = {}): CheckResult {
  const decimalComma = opts.decimalComma ?? true;
  const samples = Math.max(8, Math.min(opts.samples ?? 40, 200));
  let a: Parsed, k: Parsed;
  try { k = parseAnswer(key, decimalComma); } catch (e) { return { verdict: 'undetermined', reason: `answer key not understood: ${(e as Error).message}` }; }
  try { a = parseAnswer(answer, decimalComma); } catch (e) { return { verdict: 'undetermined', reason: `answer not understood: ${(e as Error).message}` }; }

  // "x = 3" against a key of "3": compare the right-hand side
  if (a.kind === 'eq' && k.kind === 'expr' && a.l.k === 'var') a = { kind: 'expr', e: a.r };
  if (a.kind !== k.kind) return { verdict: 'not_equivalent', reason: k.kind === 'eq' ? 'an equation was expected' : 'an expression was expected' };

  if (a.kind === 'eq' && k.kind === 'eq') {
    const da: Node = { k: 'bin', op: '-', a: a.l, b: a.r };
    const dk: Node = { k: 'bin', op: '-', a: k.l, b: k.r };
    const vars = [...new Set([...variables(da), ...variables(dk)])].sort();
    if (!vars.length) return { verdict: 'undetermined', reason: 'equation has no unknown' };
    return compareFunctions((e) => evaluate(da, e), (e) => evaluate(dk, e), vars, samples, true);
  }

  const ea = (a as { e: Node }).e, ek = (k as { e: Node }).e;
  const vars = [...new Set([...variables(ea), ...variables(ek)])].sort();
  if (!vars.length) {
    const ra = exactEval(ea), rk = exactEval(ek);
    if (ra && rk) return ra.n === rk.n && ra.d === rk.d
      ? { verdict: 'equivalent', reason: 'same exact value' }
      : { verdict: 'not_equivalent', reason: 'different value' };
    const x = evaluate(ea, {}), y = evaluate(ek, {});
    if (!Number.isFinite(x) || !Number.isFinite(y)) return { verdict: 'undetermined', reason: 'value is undefined' };
    return close(x, y) ? { verdict: 'equivalent', reason: 'same value' } : { verdict: 'not_equivalent', reason: 'different value' };
  }
  return compareFunctions((e) => evaluate(ea, e), (e) => evaluate(ek, e), vars, samples, false);
}
