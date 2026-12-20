// ChemLab engine contracts. The presentation layer (3D lab) renders
// LabState and dispatches LabAction; it never computes a scientific outcome.

import type { IndicatorId } from './acidbase.ts';
import type { RngState } from './core.ts';

export type Id = string;
export type ModelLevel = 1 | 2 | 3;

// ---------- content ----------
export interface SoluteDef {
  id: Id; name: string; formula: string;
  /** Acid–base behaviour per mole of solute. */
  acidBase: { strongAcidEq?: number; strongBaseEq?: number; weakAcidPKa?: number[]; weakBasePKaH?: number };
}

export type Hazard = 'corrosive' | 'harmful' | 'irritant' | 'oxidiser' | 'flammable' | 'toxic-environment' | 'none';

export interface SubstanceDef {
  id: Id; name: string; formula: string;
  form: 'solid' | 'solution' | 'water' | 'indicator';
  /** Solid: which solute it dissolves to and its molar mass. */
  solid?: { soluteId: Id; molarMass: number; molesSolutePerMole: number };
  /** Solution: solute and concentration. `hidden` = drawn per attempt from the range. */
  solution?: { soluteId: Id; conc: number } | { soluteId: Id; hiddenRange: [number, number] };
  indicator?: IndicatorId;
  hazards: Hazard[];
  ghs: string[];
  safetyNote: string;
  storage: 'general' | 'acid' | 'base' | 'toxic' | 'oxidiser' | 'flammable';
  appearance: string;
}

export type EquipmentCategory = 'glassware' | 'support' | 'measuring' | 'instrument' | 'safety' | 'tool';

export interface EquipmentDef {
  id: Id; name: string; category: EquipmentCategory;
  capacityMl?: number;
  /** Volumetric instruments: nominal volume and tolerance (± mL). */
  volumetric?: { nominalMl: number; toleranceMl: number; residualFilmMl: number };
  /** Reading instruments: resolution and calibration tolerance. */
  reading?: { quantity: 'volume' | 'mass' | 'pH' | 'temperature'; resolution: number; tolerance: number; unit: string };
  /** Whether it can stand on the bench on its own. */
  freeStanding: boolean;
  isVessel: boolean;
  description: string;
  why: string;
}

// ---------- state ----------
export interface VesselState {
  volumeMl: number;
  solutes: Record<Id, number>;      // mol
  solidsG: Record<Id, number>;      // undissolved solid by substance id (g)
  indicators: IndicatorId[];
  /** What the vessel was last rinsed with (affects residual film). 'none' = dry and clean. */
  film: { with: Id | 'water' | 'none'; volumeMl: number; solutes: Record<Id, number>; indicators: IndicatorId[] };
  /** A strong base or acid was just added and not yet swirled in (local colour flash). */
  unmixedAddition?: boolean;
  mixed: boolean;
  /** Volumetric flask: filled to the calibration mark? */
  toMark?: boolean;
}

export type Location =
  | { kind: 'storage' }
  | { kind: 'hand' }
  | { kind: 'bench'; slot: Id }
  | { kind: 'on-stand'; stand: Id }            // clamp on a retort stand
  | { kind: 'in-clamp'; clamp: Id }            // burette held by a clamp
  | { kind: 'under'; burette: Id }             // flask below a burette tip
  | { kind: 'in-top'; vessel: Id }             // funnel resting in a burette / flask
  | { kind: 'on-balance'; balance: Id }
  | { kind: 'worn' }
  | { kind: 'broken' };

export interface Instance {
  id: Id; equipment: Id; location: Location;
  vessel?: VesselState;
  /** Seeded calibration offset, inside the item's tolerance class. */
  calibration: number;
  /** Stock bottles hold a substance with unlimited supply. */
  stock?: Id;
  /** Pipette: currently holds a filled aliquot. */
  pipetteLoaded?: boolean;
  /** Balance tare (g). */
  tareG?: number;
}

export interface Measurement {
  id: Id; seq: number; instrument: Id; quantity: string; unit: string;
  trueValue: number; displayedValue: number;
  effects: { source: 'resolution' | 'calibration' | 'parallax' | 'technique'; delta: number; note: string }[];
}

export interface RecordedValue { key: Id; value: number; seq: number; corrects?: number }

export interface HazardEvent {
  kind: 'hazard'; scenario: Id; severity: 'notice' | 'warning' | 'stop';
  what: string; principle: string; why: string; shouldHave: string; recognise: string;
}

export type EngineEvent =
  | HazardEvent
  | { kind: 'refused'; reason: string }
  | { kind: 'measurement'; measurement: Measurement }
  | { kind: 'observation'; text: string }
  | { kind: 'reaction'; reaction: Id; vessel: Id; equation: string }
  | { kind: 'not-modelled'; vessel: Id; message: string }
  | { kind: 'apparatus'; findings: ApparatusFinding[] };

export interface ApparatusFinding { code: Id; severity: 'info' | 'error' | 'unsafe'; message: string; hint: string; reveal: string }

export interface LabState {
  experimentId: Id; packHash: string; engineVersion: string; seed: number; seq: number;
  rng: RngState;
  instances: Record<Id, Instance>;
  held: Id | null;
  ppe: ('goggles' | 'gloves' | 'coat')[];
  spills: number;
  hidden: Record<Id, number>;          // per-attempt hidden values, e.g. unknown concentration
  measurements: Measurement[];
  records: RecordedValue[];
  observations: { seq: number; author: 'engine' | 'learner'; text: string }[];
  hazardsSeen: Id[];
  log: { seq: number; action: LabAction; events: EngineEvent[] }[];
}

// ---------- actions ----------
export type LabAction =
  | { type: 'take'; instance: Id }
  | { type: 'put'; slot: Id }
  | { type: 'return' }
  | { type: 'attach'; target: Id }
  | { type: 'detach'; instance: Id }
  | { type: 'pour'; to: Id; volumeMl: number }
  | { type: 'rinse'; vessel: Id; with: Id }
  | { type: 'pipette-fill'; from: Id }
  | { type: 'pipette-deliver'; to: Id }
  | { type: 'add-indicator'; indicator: Id; to: Id; drops: number }
  | { type: 'burette-run'; burette: Id; volumeMl: number }
  | { type: 'burette-drop'; burette: Id }
  | { type: 'swirl'; vessel: Id }
  | { type: 'tare'; balance: Id }
  | { type: 'add-solid'; substance: Id; to: Id; grams: number }
  | { type: 'transfer-solid'; from: Id; to: Id; rinseIn: boolean }
  | { type: 'make-up'; flask: Id }
  | { type: 'invert'; flask: Id }
  | { type: 'read'; instrument: Id; eyeOffset: number }
  | { type: 'record'; key: Id; value: number; corrects?: number }
  | { type: 'wear'; ppe: 'goggles' | 'gloves' | 'coat' }
  | { type: 'dispose'; vessel: Id; route: 'sink-with-water' | 'labelled-waste' }
  | { type: 'clean-spill' }
  | { type: 'observe'; text: string }
  | { type: 'check-apparatus' };
