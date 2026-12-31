// PL-01, the simple pendulum, as a practical for the shared laboratory and report screens. The engine, the analysis
// and the marking are unchanged (engine/pendulum.ts, learning/analysis.ts), so attempts saved earlier replay the same.
import { ANGLE_RANGE, LENGTH_RANGE, MAX_PAIRS, PL_ENGINE_VERSION, createPendulumLab, currentAmplitude, stepPendulum, type PAction, type PMeasurement, type PState } from '../engine/pendulum';
import type { LMeasurement } from '../engine/common';
import { PL01, PL01_STEPS, checkG, pairs, pendulumGraph, pendulumRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';

const say = (m: PMeasurement) => m.instrument === 'metre-rule' ? `The metre rule reads ${m.displayedValue.toFixed(3)} m from the pivot to the top of the bob.` : m.instrument === 'calipers' ? `The calipers read ${m.displayedValue.toFixed(1)} mm across the bob.` : m.instrument === 'protractor' ? `The string is at about ${m.displayedValue}° from the vertical.` : `The stopwatch shows ${m.displayedValue.toFixed(2)} s for ${m.oscillations} oscillations.`;
export const PENDULUM: LinearExperiment<PState, PAction> = {
  id: 'PL-01', tag: 'Mechanics', title: PL01.title, aim: PL01.aim, objectives: [...PL01.objectives], background: [...PL01.background], safety: [...PL01.safety], curriculumNote: PL01.curriculum.note,
  engineVersion: PL_ENGINE_VERSION, create: createPendulumLab, step: stepPendulum,
  actions(s) {
    if (s.swinging) return [
      { id: 'time10', label: 'Time 10 oscillations', build: () => ({ type: 'time', oscillations: 10 }), primary: true },
      { id: 'timeN', label: 'Time a different number of oscillations', amount: { label: 'Oscillations to count', unit: '', min: 1, max: 50, step: 1, initial: 20 }, build: (v) => ({ type: 'time', oscillations: v }) },
      { id: 'stop', label: 'Stop the pendulum', build: () => ({ type: 'stop' }) }];
    const out: LAct<PAction>[] = [
      { id: 'calipers', label: 'Measure the bob with the calipers', build: () => ({ type: 'measure-diameter' }) },
      { id: 'length', label: 'Set the string length', amount: { label: 'String length, pivot to top of bob', unit: 'm', min: LENGTH_RANGE.min, max: LENGTH_RANGE.max, step: 0.01, initial: 1.0 }, build: (v) => ({ type: 'set-length', lengthM: v }) },
      { id: 'rule', label: 'Measure the string with the metre rule', build: () => ({ type: 'measure-length' }) },
      { id: 'pull', label: 'Pull the bob aside', amount: { label: 'Angle from the vertical', unit: '°', min: ANGLE_RANGE.min, max: ANGLE_RANGE.max, step: 1, initial: 8 }, build: (v) => ({ type: 'pull', angleDeg: v }) }];
    if (s.angleDeg > 0) out.push({ id: 'release', label: 'Release the bob', build: () => ({ type: 'release' }), primary: true });
    return out;
  },
  status: (s) => ({ name: 'Pendulum', text: s.swinging ? ` · swinging, about ${currentAmplitude(s).toFixed(0)}° now` : s.angleDeg > 0 ? ' · held aside, ready to release' : ' · hanging still' }),
  describe: (m) => say(m as unknown as PMeasurement),
  quick(s, readings) {
    const t = readings.find((m) => m.instrument === 'stopwatch') as (LMeasurement & { oscillations?: number }) | undefined; if (!t || t.oscillations !== 10) return null;
    const ps = pairs(s), at = ps.find((p) => p.L !== null && p.t === null) ?? ps.find((p) => p.t === null); return at ? { label: `Record as time ${at.pair}`, summary: `Reading: ${t.displayedValue.toFixed(2)} s`, records: [{ key: `t-${at.pair}`, value: t.displayedValue }] } : null;
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: MAX_PAIRS, columns: [{ key: 'L', head: 'L (m)', unit: 'm', fieldLabel: (r) => `Length ${r}` }, { key: 't', head: 't₁₀ (s)', unit: 's', fieldLabel: (r) => `Time for 10 oscillations ${r}` }],
  calcs: [{ head: 'T (s)', value: (s, r) => pairs(s)[r - 1].T?.toFixed(3) ?? '–' }, { head: 'T² (s²)', value: (s, r) => pairs(s)[r - 1].T2?.toFixed(3) ?? '–' }],
  notebookNote: 'L is measured to the centre of the bob: add its radius to the string length. The time is for 10 oscillations. Raw readings are permanent: record a correction if you made a mistake.',
  checkHint: 'Check the gradient of T² against L, then g = 4π² ÷ gradient.',
  graph: pendulumGraph, result: { label: 'g from your graph', unit: 'm/s²' }, check: checkG, rubric: pendulumRubric, steps: PL01_STEPS,
  loadScene: () => import('../three/PendulumScene').then((m) => m.PendulumScene),
};
