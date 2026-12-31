// Turns a short description of a fair test into a full practical: actions, notebook, graph, check, rubric and
// guide. What is scientific about a practical is in its description; nothing here knows any physics.

import { FAIR_ENGINE_VERSION, FAIR_ROWS, createFair, showVar, stepFair, type FAction, type FairCore, type FState, type Vals } from '../engine/fair';
import type { LMeasurement } from '../engine/common';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, graphOf, hints, point, rec, straight, throughOrigin, type Fit } from './build';
import type { Environment, LAct, LStep, LevelsView, LinearExperiment, SciDef, SceneCtor } from './experiment';
import { tableRows } from './table';

export type FairExp = LinearExperiment<FState, FAction>;
export interface FRow { row: number; corrected: boolean; v: Vals }
export interface FairSpec extends FairCore {
  id: string; env: Environment; level: string; tag: string; title: string; aim: string; objectives: string[]; background: string[]; safety: string[]; sci: SciDef;
  measureLabel: string; note: string; describe?(m: LMeasurement): string;
  graph: { title: string; x: [string, string, (r: Vals, h?: Vals) => number]; y: [string, string, (r: Vals) => number]; note: string; /** Draws one series for each setting of this variable. */ split?: string; fit: 'origin' | 'line' | null; fitLabel?: (f: Fit) => string; use?: (r: Vals) => boolean };
  calcs?: { head: string; value: (r: Vals) => string }[];
  result: { label: string; unit: string; hint?: string; need: string; value(f: Fit | null, rows: FRow[]): number | null; working(k: number, f: Fit | null, rows: FRow[]): string };
  /** Readings wanted: how many rows, and how far apart along the changed variable. */ want: { n: number; of: string; span: number; text: string };
  /** What must stay the same for the test to be fair. */ same?: string[];
  more?: { id: string; description: string; marks: number; met(s: FState, rows: FRow[]): boolean; yes: string; no: string }[];
  steps?: { before?: LStep<FState>[]; after?: LStep<FState>[] }; first: [string, string, string, string]; range: [string, string, string, string];
  levels?(s: FState): LevelsView; rowLabel?: (row: number) => string; scene(): Promise<SceneCtor<FState>>;
}
export const fairRows = (e: Pick<FairSpec, 'vars' | 'meas'>, s: FState): FRow[] => { const keys = [...e.vars.filter((q) => q.column).map((q) => q.key), ...e.meas.map((m) => m.key)]; return tableRows(s, FAIR_ROWS, keys).filter((r) => r.complete).map((r) => ({ row: r.row, corrected: r.corrected, v: r.v as Vals })); };
/** The run whose readings a row was copied from, if any. */
export function runOf(e: Pick<FairSpec, 'vars' | 'meas'>, s: FState, r: FRow): LMeasurement | null { const vars = e.vars.filter((q) => q.column); for (const m of s.measurements) if (m.tags?.key === e.meas[0].key && m.displayedValue === r.v[e.meas[0].key] && vars.every((q) => m.tags?.[q.key] === r.v[q.key]) && e.meas.every((x) => s.measurements.some((n) => n.tags?.run === m.tags?.run && n.tags?.key === x.key && n.displayedValue === r.v[x.key]))) return m; return null; }

export function fairTest(e: FairSpec): FairExp {
  const rows = (s: FState) => fairRows(e, s), used = (s: FState) => rows(s).filter((r) => !e.graph.use || e.graph.use(r.v)), columns = [...e.vars.filter((q) => q.column).map((q) => col(q.key, q.head, q.unit, q.name)), ...e.meas.map((m) => col(m.key, m.head, m.unit, m.name))];
  const fitOf = (s: FState): Fit | null => { const p = used(s).map((r) => ({ x: e.graph.x[2](r.v), y: e.graph.y[2](r.v) })).filter((q) => Number.isFinite(q.x) && Number.isFinite(q.y)); return !e.graph.fit || new Set(p.map((q) => q.x)).size < 2 ? null : e.graph.fit === 'origin' ? throughOrigin(p) : straight(p); };
  const span = (s: FState) => { const x = used(s).map((r) => r.v[e.want.of]); return x.length ? Math.max(...x) - Math.min(...x) : 0; }, wide = (s: FState) => new Set(used(s).map((r) => r.v[e.want.of])).size >= e.want.n && span(s) >= e.want.span - 1e-9;
  const check = (s: FState, v: number | null) => checkValue(e.result.label, v, e.result.value(fitOf(s), rows(s)), e.result.need, (k) => e.result.working(k, fitOf(s), rows(s)));
  const groups = (s: FState): [string, FRow[]][] => { const k = e.graph.split, q = e.vars.find((x) => x.key === k); if (!k || !q?.choices) return [['Your readings', used(s)]]; const g = q.choices.map((c): [string, FRow[]] => [c.label, used(s).filter((r) => r.v[k] === c.v)]).filter(([, r]) => r.length); return g.length ? g : [['Your readings', []]]; };
  const same = e.same ?? [], fair = (s: FState) => { const runs = used(s).map((r) => runOf(e, s, r)).filter((m): m is LMeasurement => !!m); return same.filter((k) => new Set(runs.map((m) => m.tags?.[k])).size > 1); };
  return {
    id: e.id as FairExp['id'], env: e.env, level: e.level, tag: e.tag, title: e.title, aim: e.aim, objectives: e.objectives, background: e.background, safety: e.safety, sci: e.sci, curriculumNote: NOT_MAPPED,
    engineVersion: `${FAIR_ENGINE_VERSION}+${e.model}`, create: (seed) => createFair(e, seed), step: (s, a) => stepFair(e, s, a),
    actions: (): LAct<FAction>[] => [{ id: 'measure', label: e.measureLabel, build: () => ({ type: 'measure' }), primary: true }],
    fair: { vars: e.vars, meas: e.meas, run: e.measureLabel }, panel: () => import('../ui/FairPanel'), levels: e.levels,
    tap: (what) => { if (what === 'measure') return { type: 'measure' }; const [, key, v] = /^set:([A-Za-z0-9]+)=(-?[\d.]+)$/.exec(what) ?? []; return key ? { type: 'set', key, value: Number(v) } : null; },
    status: (s) => ({ name: e.tag, text: ` · ${e.vars.map((q) => showVar(q, s.v[q.key])).join(' · ')}` }),
    describe: e.describe ?? ((m) => `${m.instrument}: ${m.displayedValue.toFixed(e.meas.find((x) => x.key === m.tags?.key)?.dp ?? 2)}${m.unit ? ` ${m.unit}` : ''} (${m.quantity}).`),
    quick: (s, now) => { if (now.length < e.meas.length) return null; const free = Array.from({ length: FAIR_ROWS }, (_, i) => i + 1).find((r) => !s.records.some((q) => q.key.endsWith(`-${r}`))); if (!free) return null; const t = now[0].tags!, vs = e.vars.filter((q) => q.column); return { label: `Record in row ${free}`, summary: [...vs.map((q) => showVar(q, Number(t[q.key]))), ...e.meas.map((m) => `${now.find((n) => n.tags?.key === m.key)!.displayedValue.toFixed(m.dp)}${m.unit ? ` ${m.unit}` : ''}`)].join(' · '), records: [...vs.map((q) => ({ key: `${q.key}-${free}`, value: Number(t[q.key]) })), ...e.meas.map((m) => ({ key: `${m.key}-${free}`, value: now.find((n) => n.tags?.key === m.key)!.displayedValue }))] }; },
    recordAction: rec, rows: FAIR_ROWS, columns: columns as FairExp['columns'], calcs: (e.calcs ?? []).map((c) => ({ head: c.head, value: (s, i) => { const r = rows(s).find((q) => q.row === i); return r ? c.value(r.v) : '–'; } })), notebookNote: e.note,
    graph: (s) => graphOf({ title: e.graph.title, x: [e.graph.x[0], e.graph.x[1]], y: [e.graph.y[0], e.graph.y[1]], series: groups(s).map(([name, rs]) => ({ name, points: rs.map((r) => point(r, e.graph.x[2](r.v), e.graph.y[2](r.v), 6)).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) })), note: e.graph.note, fit: fitOf(s), fitLabel: e.graph.fitLabel ?? (() => 'Best-fit line') }),
    result: { label: e.result.label, unit: e.result.unit }, checkHint: e.result.hint, check,
    rubric: (s, v): PRubric[] => { const all = used(s), ok = all.filter((r) => runOf(e, s, r)).length, changed = fair(s), c = check(s, v); return [
      { id: 'range', description: e.want.text, marks: 2, awarded: wide(s) ? 2 : all.length >= Math.ceil(e.want.n / 2) ? 1 : 0, evidence: `${all.length} rows; ${e.vars.find((q) => q.key === e.want.of)?.name.toLowerCase() ?? 'range'} spans ${Number(span(s).toFixed(4))}.` },
      { id: 'matched', description: 'Every row copied correctly from the instruments', marks: 1, awarded: all.length > 0 && ok === all.length ? 1 : 0, evidence: `${ok} of ${all.length} rows match readings you took.` },
      ...(same.length ? [{ id: 'fair', description: 'A fair test: only one thing changed', marks: 1, awarded: ok > 1 && !changed.length ? 1 : 0, evidence: changed.length ? `Also changed: ${changed.map((k) => e.vars.find((q) => q.key === k)!.name.toLowerCase()).join(', ')}.` : ok > 1 ? 'Everything else stayed the same.' : 'Not enough readings yet.' }] : []),
      ...(e.more ?? []).map((m) => { const y = m.met(s, rows(s)); return { id: m.id, description: m.description, marks: m.marks, awarded: y ? m.marks : 0, evidence: y ? m.yes : m.no }; }),
      { id: 'result', description: `${e.result.label} worked out correctly from your own readings (within 1 %)`, marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working }]; },
    steps: [...(e.steps?.before ?? []), { id: 'first', title: 'Take a first reading and record it', hints: hints(...e.first), done: (s) => rows(s).length > 0 }, { id: 'range', title: e.want.text, hints: hints(...e.range), done: (s) => wide(s) && !fair(s).length }, ...(e.steps?.after ?? [])],
    loadScene: e.scene,
  };
}
