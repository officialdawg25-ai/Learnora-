// The shared engine of the "fair test" practicals: some things the learner can change, some things they can
// measure, and hidden true values drawn once per attempt. Each practical supplies only its physics or
// chemistry (`value`), its ranges and its instruments. Model id: fair-test.v1
//
// A reading is the true value plus normal scatter of a stated size, rounded to the instrument's smallest step.
// Every reading carries all the settings it was taken with, so a report can tell a fair test from an unfair one.

import { normal, seedRng } from '../../chemlab/engine/core.ts';
import { applyRecord, fix, roundStep, runStep, type LBase, type LEvent, type RecordAction } from './common';

export const FAIR_ENGINE_VERSION = 'fair-test/0.1.0'; export const FAIR_ROWS = 12;
export type Vals = Record<string, number>;
export interface FVar { key: string; name: string; head: string; unit: string; min: number; max: number; step: number; initial: number; choices?: { v: number; label: string }[]; /** Written in the notebook beside each reading. */ column?: boolean }
export interface FMeas { key: string; name: string; head: string; unit: string; dp: number; step: number; sd: number | ((v: Vals, h: Vals) => number); instrument: string; value(v: Vals, h: Vals): number; min?: number }
export interface FairCore { id: string; vars: FVar[]; meas: FMeas[]; hidden?(rng: ReturnType<typeof seedRng>): Vals; /** Why no reading can be taken now. */ stop?(v: Vals, h: Vals): string | null; /** What is seen when a reading is taken. */ seen?(v: Vals, h: Vals): string | null; /** Version of this practical's own model, added to the engine's. */ model: string }
export type FAction = { type: 'set'; key: string; value: number } | { type: 'measure' } | RecordAction;
export interface FState extends LBase<FAction> { experimentId: string; v: Vals; h: Vals; runs: number; last: Vals | null }

export function createFair(core: FairCore, seed: number): FState {
  const rng = seedRng(seed), h = core.hidden?.(rng) ?? {};
  return { experimentId: core.id, engineVersion: `${FAIR_ENGINE_VERSION}+${core.model}`, seed: seed >>> 0, rng, seq: 0, measurements: [], records: [], log: [], v: Object.fromEntries(core.vars.map((q) => [q.key, q.initial])), h, runs: 0, last: null };
}
export const showVar = (q: FVar, v: number) => q.choices?.find((c) => c.v === v)?.label ?? `${v}${q.unit ? ` ${q.unit}` : ''}`;
export function stepFair(core: FairCore, prev: FState, action: FAction): { state: FState; events: LEvent[] } {
  return runStep(prev, action, (s, events, measure) => {
    const refuse = (reason: string) => { events.push({ kind: 'refused', reason }); };
    if (action.type === 'set') {
      const q = core.vars.find((x) => x.key === action.key); if (!q) { refuse('There is nothing of that name to set.'); return; }
      if (q.choices ? !q.choices.some((c) => c.v === action.value) : !(action.value >= q.min && action.value <= q.max)) { refuse(`${q.name}: choose from ${q.min} to ${q.max}${q.unit ? ` ${q.unit}` : ''}.`); return; }
      s.v[q.key] = q.choices ? action.value : fix(roundStep(action.value, q.step), 4); s.last = null; events.push({ kind: 'observation', text: `${q.name}: ${showVar(q, s.v[q.key])}.` });
    } else if (action.type === 'measure') {
      const no = core.stop?.(s.v, s.h); if (no) { refuse(no); return; } s.runs++; s.last = {}; const seen = core.seen?.(s.v, s.h); if (seen) events.push({ kind: 'observation', text: seen });
      for (const m of core.meas) { const t = m.value(s.v, s.h), sd = typeof m.sd === 'function' ? m.sd(s.v, s.h) : m.sd, shown = fix(Math.max(m.min ?? -Infinity, roundStep(t + sd * Math.max(-2.5, Math.min(2.5, normal(s.rng))), m.step)), m.dp) + 0; s.last[m.key] = shown;
        measure({ instrument: m.instrument, quantity: m.name, unit: m.unit, trueValue: t, displayedValue: shown, effects: [`Smallest step ${m.step} ${m.unit}`.trim(), sd ? 'Small scatter from one reading to the next' : 'No scatter'], tags: { key: m.key, run: s.runs, ...s.v } }); }
    } else applyRecord(s, action, (k) => { const m = /^([A-Za-z0-9]+)-(\d+)$/.exec(k); return !!m && Number(m[2]) >= 1 && Number(m[2]) <= FAIR_ROWS && (core.meas.some((x) => x.key === m[1]) || core.vars.some((x) => x.column && x.key === m[1])); }, events);
  });
}
