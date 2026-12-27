// PL-08 energy conversion on a ramp: experiment definition and analysis (least-squares line with an
// intercept: friction takes a roughly fixed amount of energy per kilogram from every run).

import { CARD_M, ENERGY_ENGINE_VERSION, ENERGY_ROWS, G, createEnergyLab, stepEnergy, type EAction, type EState } from '../engine/energy';
import { fitLine, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { firstEmptyRow, fmt, matchesReading, tableRows, within1 } from './table';

export function energyRows(s: EState) {
  return tableRows(s, ENERGY_ROWS, ['h', 't']).map((r) => {
    const v = r.v.t ? CARD_M / (r.v.t / 1000) : null;
    return { ...r, v: r.v, speed: v, ke: v !== null ? 0.5 * v * v : null, pe: r.v.h !== null ? G * (r.v.h / 100) : null };
  });
}
const points = (s: EState) => energyRows(s).filter((r) => r.complete);
export function lineFromData(s: EState) { return fitLine(points(s).map((r) => ({ x: r.pe!, y: r.ke! }))); }

function check(s: EState, value: number | null): PCheck {
  const f = lineFromData(s);
  if (f === null) return { field: 'η', expected: null, learner: value, ok: null, working: 'Record at least two heights and gate times first.' };
  return { field: 'η', expected: f.slope, learner: value, ok: within1(value, f.slope), working: `From your ${points(s).length} runs, the best-fit line of ½v² against gh has gradient ${f.slope.toFixed(3)} and intercept ${f.intercept.toFixed(3)} J/kg. The gradient is the fraction of each extra joule of potential energy that becomes kinetic energy; the negative intercept is energy taken by friction on every run.` };
}

function rubric(s: EState, value: number | null): PRubric[] {
  const pts = points(s); const hs = pts.map((r) => r.v.h!); const span = hs.length ? Math.max(...hs) - Math.min(...hs) : 0;
  const vertical = pts.filter((r) => matchesReading(s, 'height', r.v.h, (m) => m.tags?.vertical === true));
  const rest = pts.filter((r) => matchesReading(s, 'gate time', r.v.t, (m) => m.tags?.fromRest === true));
  const c = check(s, value);
  return [
    { id: 'range', description: 'At least five heights, spanning at least 15 cm', marks: 2, awarded: pts.length >= 5 && span >= 15 ? 2 : pts.length >= 3 ? 1 : 0, evidence: `${pts.length} runs, h spanning ${span.toFixed(1)} cm.` },
    { id: 'vertical', description: 'Heights measured vertically, not along the ramp', marks: 1, awarded: pts.length > 0 && vertical.length === pts.length ? 1 : 0, evidence: `${vertical.length} of ${pts.length} recorded heights match vertical measurements.` },
    { id: 'rest', description: 'Trolley released from rest every time', marks: 1, awarded: pts.length > 0 && rest.length === pts.length ? 1 : 0, evidence: `${rest.length} of ${pts.length} recorded gate times match releases from rest.` },
    { id: 'eta', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const ENERGY: LinearExperiment<EState, EAction> = {
  id: 'PL-08', tag: 'Mechanics', title: 'Energy: potential to kinetic on a ramp',
  aim: 'Release a trolley from rest at different heights on a ramp, measure its speed at the bottom with a light gate, and find how much of the gravitational potential energy becomes kinetic energy.',
  objectives: ['Prop the ramp on blocks and measure the vertical height of the release line above the gate.', 'Release the trolley from rest and read the gate time.', 'Repeat for at least five heights spanning at least 15 cm.', 'Plot ½v² against gh (energy per kilogram) and interpret the gradient and intercept.'],
  background: [
    'Gravitational potential energy Ep = mgh; kinetic energy Ek = ½mv². Dividing by m gives energy per kilogram: gh and ½v².',
    'If no energy were lost, ½v² = gh: a line through the origin with gradient 1.',
    'Friction takes some energy on every run and the spinning wheels store a little, so the gradient is a little under 1 and the line cuts the axis below zero.',
    'The speed at the gate is the card length (5.0 cm) divided by the gate time. This is work done by friction: W = F·d.',
  ],
  safety: ['Catch the trolley at the bottom of the ramp.', 'Stack the blocks squarely so the ramp cannot slip.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: ENERGY_ENGINE_VERSION, create: createEnergyLab, step: stepEnergy,
  actions(s) {
    const out: LAct<EAction>[] = [{ id: 'prop', label: 'Prop the ramp on blocks', amount: { label: 'Number of 5 cm blocks', unit: '', min: 1, max: 8, step: 1, initial: Math.max(1, s.blocks) }, build: (v) => ({ type: 'prop', blocks: v }), primary: s.blocks === 0 }];
    if (s.blocks > 0) out.unshift({ id: 'release', label: 'Release the trolley from rest and read the timer', build: () => ({ type: 'release', push: false }), primary: true });
    if (s.blocks > 0) out.push({ id: 'vertical', label: 'Measure the height vertically with the metre rule', build: () => ({ type: 'measure-height', how: 'vertical' }) },
      { id: 'along', label: 'Measure along the ramp with the metre rule', build: () => ({ type: 'measure-height', how: 'along' }) },
      { id: 'push', label: 'Push the trolley off and read the timer', build: () => ({ type: 'release', push: true }) });
    return out;
  },
  status: (s) => ({ name: 'Ramp', text: s.blocks ? ` · on ${s.blocks} block${s.blocks > 1 ? 's' : ''}` : ' · flat' }),
  describe: (m) => (m.quantity === 'height' ? `The metre rule reads ${m.displayedValue.toFixed(1)} cm${m.tags?.vertical ? '' : ' along the ramp'}.` : `The timer shows ${m.displayedValue.toFixed(1)} ms.`),
  quick(s, readings) {
    const t = readings.find((m) => m.quantity === 'gate time'); if (!t) return null;
    const h = s.measurements.filter((m) => m.quantity === 'height' && m.tags?.blocks === s.blocks).slice(-1)[0]; if (!h) return null;
    const row = firstEmptyRow(energyRows(s)); if (!row) return null;
    return { label: `Record ${h.displayedValue.toFixed(1)} cm and ${t.displayedValue.toFixed(1)} ms in row ${row.row}`, summary: `h ${h.displayedValue.toFixed(1)} cm · t ${t.displayedValue.toFixed(1)} ms`, records: [{ key: `h-${row.row}`, value: h.displayedValue }, { key: `t-${row.row}`, value: t.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: ENERGY_ROWS,
  columns: [{ key: 'h', head: 'h (cm)', unit: 'cm', fieldLabel: (i) => `Height ${i}` }, { key: 't', head: 'gate time (ms)', unit: 'ms', fieldLabel: (i) => `Gate time ${i}` }],
  calcs: [{ head: 'v (m/s)', value: (s, i) => fmt(energyRows(s)[i - 1].speed, 3) }, { head: 'gh (J/kg)', value: (s, i) => fmt(energyRows(s)[i - 1].pe, 3) }, { head: '½v² (J/kg)', value: (s, i) => fmt(energyRows(s)[i - 1].ke, 3) }],
  notebookNote: 'Record the vertical height of the release line above the gate and the gate time. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: Number(r.pe!.toFixed(4)), y: Number(r.ke!.toFixed(4)), key: `row-${r.row}`, corrected: r.corrected }));
    const f = fitLine(pts);
    return { title: '½v² against gh', x: { label: 'gh', unit: 'J/kg' }, y: { label: '½v²', unit: 'J/kg' }, series: [{ name: 'Your runs', points: pts }], scatter: true, note: 'Each point is one of your runs, calculated from your recorded height and time.',
      ...(f && pts.length >= 2 ? { fit: { ...f, label: `Best-fit line, calculated from your points (gradient ${f.slope.toFixed(3)}, intercept ${f.intercept.toFixed(3)} J/kg)` } } : {}) };
  },
  result: { label: 'Gradient of ½v² against gh', unit: 'no unit' }, check, rubric,
  checkHint: 'Use the gradient of your best-fit line (it need not pass through the origin).',
  steps: [
    { id: 'prop', title: 'Prop the ramp and measure the height', hints: ['How high is the release line?', 'Measure from the line straight down to the level of the gate.', 'Hold the rule vertically, not along the ramp.', 'Prop the ramp, then “Measure the height vertically…”.'], done: (s) => s.measurements.some((m) => m.quantity === 'height' && m.tags?.vertical === true) },
    { id: 'first', title: 'Release from rest and record the gate time', hints: ['Do not push.', 'Let go at the line.', 'The timer reads the card passing the gate.', 'Choose “Release the trolley from rest…”, then record.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat for at least five heights across at least 15 cm', hints: ['Change the number of blocks.', 'Measure the height again each time.', 'Go from 1 block to at least 4.', 'Prop, measure vertically, release, record. Repeat.'], done: (s) => { const h = points(s).map((r) => r.v.h!); return h.length >= 5 && Math.max(...h) - Math.min(...h) >= 15; } },
  ],
  loadScene: () => import('../three/MechanicsScenes').then((m) => m.EnergyScene),
};
