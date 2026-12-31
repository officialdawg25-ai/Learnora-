// The shape of a PhysicsLab experiment that is analysed with a straight-line graph (PL-02 onwards). The generic laboratory and report screens are driven entirely by this definition:
// the engine, the actions offered, the notebook columns, the graph, the check and the rubric.

import type { GraphSpec } from '../../chemlab/learning/graphs';
import type { Fault, Lead, Part, Socket } from '../engine/circuit';
import type { LBase, LEvent, LMeasurement } from '../engine/common';
import type { PCheck, PRubric } from './analysis';

export interface LAct<A> { id: string; label: string; amount?: { label: string; unit: string; min: number; max: number; step: number; initial: number }; build: (v: number) => A; primary?: boolean }
export interface LStep<S> { id: string; title: string; hints: [string, string, string, string]; done: (s: S) => boolean }
export interface LColumn { key: string; head: string; unit: string; fieldLabel: (row: number) => string }
export interface LCalc<S> { head: string; value: (s: S, row: number) => string }
export interface PhysicsSceneLike<S> { setState(s: S): void; dispose(): void }
export type SceneCtor<S> = new (host: HTMLElement, onContextLost: () => void) => PhysicsSceneLike<S>;
export interface QuickRecord { label: string; summary: string; records: { key: string; value: number }[] }

/** A practical the learner wires: what has sockets, and the circuit as it stands. Leads go in and out with the shared WireAction. */
export interface LWiring<S> {
  items: { id: string; name: string; sockets: { id: Socket; label: string }[] }[];
  leads(s: S): Lead[];
  /** The bench as parts, with the switch closed: what the diagram draws. */ parts(s: S): Part[];
  faults(s: S): Fault[];
  /** Whether leads may be moved now. */ off(s: S): boolean;
  /** Whether current is flowing. */ live(s: S): boolean;
}
export interface LinearExperiment<S extends LBase<A>, A> {
  id: `PL-${string}`; tag: string; title: string; aim: string;
  objectives: string[]; background: string[]; safety: string[]; curriculumNote: string;
  engineVersion: string;
  create(seed: number): S;
  /** Actions a new attempt begins with, before the learner does anything (older saved attempts do not have them). */
  opening?: A[];
  wiring?: LWiring<S>;
  step(s: S, a: A): { state: S; events: LEvent[] };
  actions(s: S): LAct<A>[];
  status(s: S): { name: string; text: string };
  describe(m: LMeasurement): string;
  quick(s: S, readings: LMeasurement[]): QuickRecord | null;
  recordAction(key: string, value: number, corrects?: number): A;
  rows: number; columns: [LColumn, LColumn, ...LColumn[]]; calcs: LCalc<S>[]; notebookNote: string;
  /** A name for each row (shown instead of its number), when rows stand for different set-ups. */
  rowLabel?: (row: number) => string;
  /** Shown when the learner's value is not what their own data gives. */
  checkHint?: string;
  graph(s: S): GraphSpec;
  result: { label: string; unit: string };
  check(s: S, value: number | null): PCheck;
  rubric(s: S, value: number | null): PRubric[];
  steps: LStep<S>[];
  loadScene(): Promise<SceneCtor<S>>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyLinearExperiment = LinearExperiment<any, any>;

export function replayWith<S extends LBase<A>, A>(exp: LinearExperiment<S, A>, seed: number, actions: A[]): S {
  let s = exp.create(seed); for (const a of actions) s = exp.step(s, a).state; return s;
}

/** Whether the log holds a successful action of this type (optionally matching a predicate). */
export const didAction = <A extends { type: string }>(s: { log: { action: A; ok: boolean }[] }, type: string, pred: (a: A) => boolean = () => true) =>
  s.log.some((e) => e.ok && e.action.type === type && pred(e.action));
