// PL-03 Ohm's law: the experiment definition and its analysis. Every graph point and calculated value
// comes from the learner's own notebook records; calculated columns are labelled as calculated.

import { latestOf } from '../engine/common';
import { NOMINAL_R, OHM_ENGINE_VERSION, OHM_ROWS, RATING_W, SUPPLY_MAX_V, createOhmLab, stepOhm, type OAction, type OState, type Placement } from '../engine/ohm';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import { didAction, type LAct, type LinearExperiment } from './experiment';

export interface OhmRow { row: number; V: number | null; mA: number | null; I: number | null; R: number | null; corrected: boolean }

export function ohmRows(s: OState): OhmRow[] {
  const rec = latestOf(s);
  return Array.from({ length: OHM_ROWS }, (_, i) => {
    const V = rec.get(`V-${i + 1}`), I = rec.get(`I-${i + 1}`);
    const A = I ? I.value / 1000 : null;
    return { row: i + 1, V: V?.value ?? null, mA: I?.value ?? null, I: A, R: V && A ? V.value / A : null, corrected: !!(V?.corrected || I?.corrected) };
  });
}
const points = (s: OState) => ohmRows(s).filter((q) => q.V !== null && q.I !== null);
export function rFromData(s: OState): number | null { return fitThroughOrigin(points(s).map((q) => ({ x: q.I!, y: q.V! }))); }

function check(s: OState, v: number | null): PCheck {
  const R = rFromData(s);
  if (R === null) return { field: 'R', expected: null, learner: v, ok: null, working: 'Record at least two voltage and current pairs first.' };
  return { field: 'R', expected: R, learner: v, ok: v === null ? null : Math.abs(v - R) / R <= 0.01,
    working: `From your ${points(s).length} pairs, the best-fit gradient of V against I through the origin is R = ${R.toFixed(1)} Ω (I converted from mA to A). The resistor is marked ${NOMINAL_R} Ω ±5 %.` };
}

function rubric(s: OState, v: number | null): PRubric[] {
  const pts = points(s); const Vs = pts.map((q) => q.V!);
  const good = s.measurements.filter((m) => m.tags?.wiringOk === true && m.tags?.on === true);
  const matched = pts.filter((q) => good.some((m) => m.instrument === 'voltmeter' && m.displayedValue === q.V) && good.some((m) => m.instrument === 'ammeter' && m.displayedValue === q.mA));
  const span = Vs.length ? Math.max(...Vs) - Math.min(...Vs) : 0;
  const c = check(s, v);
  return [
    { id: 'range', description: 'At least six pairs spanning at least 3 V', marks: 2, awarded: pts.length >= 6 && span >= 3 ? 2 : pts.length >= 4 ? 1 : 0, evidence: `${pts.length} pairs spanning ${span.toFixed(2)} V.` },
    { id: 'wiring', description: 'Readings taken with the ammeter in series and the voltmeter in parallel', marks: 1, awarded: pts.length > 0 && matched.length === pts.length ? 1 : 0, evidence: `${matched.length} of ${pts.length} recorded pairs match readings taken with the correct circuit.` },
    { id: 'rating', description: `The resistor was kept within its ${RATING_W} W power rating`, marks: 1, awarded: s.overRated ? 0 : 1, evidence: s.overRated ? 'The resistor was run above its power rating.' : 'The resistor stayed within its rating.' },
    { id: 'R', description: 'R calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

const where = (p: Placement) => (p === 'series' ? 'in series' : p === 'parallel' ? 'in parallel' : 'not connected');
const fmt = (v: number | null, dp: number) => (v === null ? '–' : v.toFixed(dp));

export const OHM: LinearExperiment<OState, OAction> = {
  id: 'PL-03', tag: 'Electricity', title: 'Ohm’s law: the resistance of a resistor',
  aim: 'Measure the current through a resistor at several potential differences, and find its resistance from a graph of V against I.',
  objectives: ['Connect the ammeter in series and the voltmeter in parallel with the resistor.', 'Set the supply, switch on and read both meters.', 'Record at least six pairs across at least 3 V.', 'Plot V against I and find R from the gradient.', 'Keep the resistor within its power rating.'],
  background: [
    'Ohm’s law: for a resistor at constant temperature, the current through it is proportional to the potential difference across it, V = I·R.',
    'An ammeter has almost no resistance and goes in series, so the same current passes through it and the resistor.',
    'A voltmeter has a very high resistance and goes in parallel, across the resistor.',
    'The ammeter reads in milliamperes: divide by 1000 to get amperes before you find R.',
    `This resistor is marked ${NOMINAL_R} Ω ±5 % and rated ${RATING_W} W: power P = V²/R, so keep it below about ${Math.sqrt(RATING_W * NOMINAL_R).toFixed(1)} V.`,
  ],
  safety: ['Switch off before you change any connection.', 'Never connect an ammeter across a component or the supply.', 'Do not touch a resistor that has been run above its rating: it can be hot enough to burn.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: OHM_ENGINE_VERSION,
  create: createOhmLab, step: stepOhm,
  actions(s) {
    const out: LAct<OAction>[] = [];
    if (s.on) out.push({ id: 'read', label: 'Read both meters', build: () => ({ type: 'read' }), primary: true });
    out.push({ id: 'volts', label: 'Set the supply voltage', amount: { label: 'Supply dial', unit: 'V', min: 0, max: SUPPLY_MAX_V, step: 0.5, initial: s.dialV || 1 }, build: (v) => ({ type: 'set-voltage', volts: v }) });
    if (s.on) { out.push({ id: 'off', label: 'Switch off', build: () => ({ type: 'switch', on: false }) }); return out; }
    for (const [m, label] of [['ammeter', 'ammeter'], ['voltmeter', 'voltmeter']] as const) {
      const type = m === 'ammeter' ? 'wire-ammeter' : 'wire-voltmeter';
      for (const p of ['series', 'parallel'] as const) if (s[m] !== p) out.push({ id: `${m}-${p}`, label: `Connect the ${label} ${p === 'series' ? 'in series with' : 'in parallel across'} the resistor`, build: () => ({ type, placement: p }) as OAction });
    }
    if (!s.fuseOk) out.push({ id: 'fuse', label: 'Replace the ammeter fuse', build: () => ({ type: 'replace-fuse' }) });
    out.push({ id: 'on', label: 'Switch on', build: () => ({ type: 'switch', on: true }), primary: s.ammeter !== 'none' && s.voltmeter !== 'none' });
    return out;
  },
  status: (s) => ({ name: 'Circuit', text: ` · ammeter ${where(s.ammeter)}, voltmeter ${where(s.voltmeter)} · supply dial ${s.dialV} V · ${s.on ? 'switched on' : 'switched off'}${s.fuseOk ? '' : ' · ammeter fuse blown'}` }),
  describe: (m) => (m.instrument === 'ammeter' ? `The ammeter reads ${m.displayedValue.toFixed(1)} mA.` : `The voltmeter reads ${m.displayedValue.toFixed(2)} V.`),
  quick(s, readings) {
    const a = readings.find((x) => x.instrument === 'ammeter'), v = readings.find((x) => x.instrument === 'voltmeter');
    if (!a || !v) return null;
    const row = ohmRows(s).find((q) => q.V === null && q.mA === null); if (!row) return null;
    return { label: `Record ${v.displayedValue.toFixed(2)} V and ${a.displayedValue.toFixed(1)} mA in row ${row.row}`, summary: `Voltmeter ${v.displayedValue.toFixed(2)} V · ammeter ${a.displayedValue.toFixed(1)} mA`,
      records: [{ key: `V-${row.row}`, value: v.displayedValue }, { key: `I-${row.row}`, value: a.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: OHM_ROWS,
  columns: [{ key: 'V', head: 'V (V)', unit: 'V', fieldLabel: (i) => `Voltage ${i}` }, { key: 'I', head: 'I (mA)', unit: 'mA', fieldLabel: (i) => `Current ${i}` }],
  calcs: [{ head: 'I (A)', value: (s, i) => fmt(ohmRows(s)[i - 1].I, 4) }, { head: 'V ÷ I (Ω)', value: (s, i) => fmt(ohmRows(s)[i - 1].R, 1) }],
  notebookNote: 'Record the voltmeter reading in volts and the ammeter reading in milliamperes, as the meters show them. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((q) => ({ x: Number(q.I!.toFixed(6)), y: q.V!, key: `row-${q.row}`, corrected: q.corrected }));
    const R = fitThroughOrigin(pts);
    return { title: 'V against I', x: { label: 'Current I', unit: 'A' }, y: { label: 'Potential difference V', unit: 'V' }, series: [{ name: 'Your measurements', points: pts }], scatter: true,
      note: 'Each point is one of your pairs; I in amperes is calculated from your milliampere reading.',
      ...(R && pts.length >= 2 ? { fit: { slope: R, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${R.toFixed(1)} Ω)` } } : {}) };
  },
  result: { label: 'R from your graph', unit: 'Ω' },
  check, rubric,
  steps: [
    { id: 'ammeter', title: 'Connect the ammeter in series with the resistor', hints: ['How does an ammeter measure the current through something?', 'The current must pass through the ammeter.', 'Series: the ammeter sits in the loop, one after the other with the resistor.', 'Choose "Connect the ammeter in series with the resistor".'], done: (s) => didAction(s, 'wire-ammeter', (a) => a.type === 'wire-ammeter' && a.placement === 'series') },
    { id: 'voltmeter', title: 'Connect the voltmeter in parallel across the resistor', hints: ['A voltmeter compares two points.', 'Connect its leads to the two ends of the resistor.', 'Parallel: side by side with the resistor, not in the loop.', 'Choose "Connect the voltmeter in parallel across the resistor".'], done: (s) => didAction(s, 'wire-voltmeter', (a) => a.type === 'wire-voltmeter' && a.placement === 'parallel') },
    { id: 'on', title: 'Set a low voltage, switch on and read both meters', hints: ['Start low.', 'Set the supply to about 1 V.', 'Check the wiring before you switch on.', 'Choose "Set the supply voltage…", then "Switch on", then "Read both meters".'], done: (s) => s.measurements.some((m) => m.tags?.wiringOk === true && m.tags?.on === true) },
    { id: 'record', title: 'Record the voltage and the current', hints: ['Write down what the meters show.', 'Volts from the voltmeter, milliamperes from the ammeter.', 'The notebook converts mA to A for you.', 'Use the quick record button, or fill in the next row of the Notebook.'], done: (s) => points(s).length >= 1 },
    { id: 'repeat', title: 'Repeat for at least six voltages across at least 3 V', hints: ['More points make a better line.', 'Raise the supply in steps, for example 1, 2, 3, 4, 5 and 6 V.', `Stay below about ${Math.sqrt(RATING_W * NOMINAL_R).toFixed(1)} V to protect the resistor.`, 'Set a new voltage, read both meters, record. Repeat.'], done: (s) => { const p = points(s); return p.length >= 6 && Math.max(...p.map((q) => q.V!)) - Math.min(...p.map((q) => q.V!)) >= 3; } },
    { id: 'off', title: 'Switch off and write up your results', hints: ['Leave the circuit safe.', 'A resistor left on keeps warming.', 'Switch off before you leave the bench.', 'Choose "Switch off", then "Write up results".'], done: (s) => !s.on && points(s).length >= 6 },
  ],
  loadScene: () => import('../three/OhmScene').then((m) => m.OhmScene),
};

