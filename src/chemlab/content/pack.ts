// Assembles the content pack consumed by the engine.
import type { Pack } from '../engine/lab.ts';
import { EQUIPMENT, EXPERIMENTS, HAZARDS, PACK_VERSION, SOLUTES, SUBSTANCES } from './catalogue.ts';

export const PACK: Pack = { version: PACK_VERSION, solutes: SOLUTES, substances: SUBSTANCES, equipment: EQUIPMENT, hazards: HAZARDS, experiments: EXPERIMENTS };
