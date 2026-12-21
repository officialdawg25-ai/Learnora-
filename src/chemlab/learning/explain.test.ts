// The AI explanation's fact sheet must carry only engine output and the
// learner's own numbers, stay within the request limit, and reveal model
// values only after submission.
import { describe, expect, it } from 'vitest';
import { PACK } from '../content/pack.ts';
import { createLab, stepLab } from '../engine/lab.ts';
import type { LabAction, LabState } from '../engine/types.ts';
import { FACT_SHEET_LIMIT, QUESTION_LIMIT, explainMessage, factSheet } from './explain.ts';
import { checkCalculations } from './guide.ts';

function run(s: LabState, actions: LabAction[]) { for (const a of actions) s = stepLab(PACK, s, a).state; return s; }

describe('ChemLab explanation fact sheet', () => {
  const s = run(createLab(PACK, 'CL-06', 4), [{ type: 'wear', ppe: 'goggles' }, { type: 'take', instance: 'tube-1' }, { type: 'put', slot: 'B1' },
    { type: 'take', instance: 'bottle-ag' }, { type: 'pour', to: 'tube-1', volumeMl: 2 }, { type: 'put', slot: 'B2' },
    { type: 'take', instance: 'bottle-nacl' }, { type: 'pour', to: 'tube-1', volumeMl: 2 }, { type: 'put', slot: 'B2' },
    { type: 'record', key: 'mass-before', value: 210.5 }]);
  const checks = checkCalculations('CL-06', s, {});

  it('includes the experiment, its modelled reactions, the engine observations and recorded values', () => {
    const sheet = factSheet(s, checks, false);
    expect(sheet).toContain('Precipitation reactions');
    expect(sheet).toContain('AgNO3 + NaCl → AgCl + NaNO3');
    expect(sheet).toMatch(/Observations reported by the engine/);
    expect(sheet).toMatch(/white/);
    expect(sheet).toContain('Total mass before mixing: 210.5 g');
    expect(sheet.length).toBeLessThanOrEqual(FACT_SHEET_LIMIT);
  });
  it('hides model values until the report is submitted', () => {
    expect(factSheet(s, checks, false)).not.toMatch(/Model values for this attempt/);
  });
  it('carries no personal identifiers', () => {
    const sheet = factSheet(s, checks, true);
    expect(sheet).not.toMatch(/@|learner_id|user_id|email/i);
  });
  it('caps the question so the message stays under the server limit of 6000 characters', () => {
    const msg = explainMessage('x'.repeat(FACT_SHEET_LIMIT), 'q'.repeat(5000));
    expect(msg.length).toBeLessThan(6000);
    expect(msg).toContain('q'.repeat(QUESTION_LIMIT));
  });
});
