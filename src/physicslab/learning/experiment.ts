// The shape of a PhysicsLab experiment that is analysed with a straight-line graph (PL-02 onwards). The generic laboratory and report screens are driven entirely by this definition:
// the engine, the actions offered, the notebook columns, the graph, the check and the rubric.

import type { ComponentType } from 'react';
import type { GraphSpec } from '../../chemlab/learning/graphs';
import type { Fault, Lead, Part, Socket } from '../engine/circuit';
import type { FreeBody, Motion } from '../engine/motion';
import type { FMeas, FVar } from '../engine/fair';
import type { LBase, LEvent, LMeasurement } from '../engine/common';
import type { PCheck, PRubric } from './analysis';

export interface LAct<A> { id: string; label: string; amount?: { label: string; unit: string; min: number; max: number; step: number; initial: number }; build: (v: number) => A; primary?: boolean }
export interface LStep<S> { id: string; title: string; hints: [string, string, string, string]; done: (s: S) => boolean }
export interface LColumn { key: string; head: string; unit: string; fieldLabel: (row: number) => string }
export interface LCalc<S> { head: string; value: (s: S, row: number) => string }
export interface PhysicsSceneLike<S> { setState(s: S): void; dispose(): void; /** Shows the run at time t (the motion viewer's clock). */ follow?(m: Motion | null, t: number): void }
export type SceneCtor<S> = new (host: HTMLElement, onContextLost: () => void) => PhysicsSceneLike<S>;
export interface QuickRecord { label: string; summary: string; records: { key: string; value: number }[] }

/** A practical the learner wires: what has sockets, and the circuit as it stands. Leads go in and out with the shared WireAction. */
export interface LWiring<S> {
  items: { id: string; name: string; sockets: { id: Socket; label: string }[] }[];
  leads(s: S): Lead[];
  /** The bench as parts, with the switch closed: what the diagram draws. */ parts(s: S): Part[];
  faults(s: S): Fault[];
  /** One correct set of leads, for the tutor's "show me where". */ target?(s: S): [Socket, Socket][] | null;
  /** Whether leads may be moved now. */ off(s: S): boolean;
  /** Whether current is flowing. */ live(s: S): boolean;
}
/** A prediction the learner can write before a run; it is shown beside what happened, and never marked wrong. */
export interface LPredict<S, A> { lead: string; fields: { key: string; label: string; unit: string }[]; /** The one waiting for a run. */ current(s: S): Record<string, number> | null; build(v: Record<string, number>): A }
/** The five environments of Science & Discovery. */
export type Environment = 'mechanics' | 'electricity' | 'waves' | 'chemistry' | 'applied';
/** What a practical is, scientifically: stated for every experiment, shown before it starts and in its report. */
export interface SciDef { principle: string; equations: string[]; start: string; independent: string; dependent: string; controlled: string[]; valid: string; expected: string; tolerance: string; errors: string[]; assumptions: string[] }
/** The same moment on three levels: what is seen, what the particles do, and how it is written. */
export interface LevelsView { see: string; particles: { name: string; colour: string; r: number; n: number; charge?: string }[]; speed: number; space: 'gas' | 'liquid' | 'solid'; note: string; symbols: string[] }
/** What an experiment's own panel is given: the state, a way to act, and whether hints must stay hidden. */
export interface PanelProps<S = any, A = any> { state: S; act: (a: A) => void; challenge: boolean; exp?: AnyLinearExperiment } // eslint-disable-line @typescript-eslint/no-explicit-any
export interface LinearExperiment<S extends LBase<A>, A> {
  id: `${'PL' | 'CH' | 'EN' | 'JR'}-${string}`; tag: string; env?: Environment; /** Who it is written for: 'Grades 4–6', 'Grades 7–9', 'Grades 10–12', 'After school'. */ level?: string; sci?: SciDef; title: string; aim: string;
  objectives: string[]; background: string[]; safety: string[]; curriculumNote: string;
  engineVersion: string;
  create(seed: number): S;
  /** Actions a new attempt begins with, before the learner does anything (older saved attempts do not have them). */
  opening?: A[];
  wiring?: LWiring<S>;
  /** What the last run looks like at every moment, for the motion viewer. */
  motion?(s: S): Motion | null;
  /** The forces on each body now. */
  bodies?(s: S): FreeBody[];
  predict?: LPredict<S, A>;
  /** A panel only this experiment has (a breadboard, an oscilloscope screen), loaded when it opens. */
  panel?(): Promise<{ default: ComponentType<PanelProps<S, A>> }>;
  levels?(s: S): LevelsView;
  fair?: { vars: FVar[]; meas: FMeas[]; run: string };
  /** Turns a touch on the 3D bench (`tap:<what>`) into an action, or null when it only prepares one. */
  tap?(what: string): A | null;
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
