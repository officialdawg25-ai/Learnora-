// PL-11 resistors in series and in parallel: experiment definition and analysis. Each notebook row is
// one network; the formula predictions use the learner's own measurements of each resistor alone.

import { MARKED, NETWORKS, NETWORKS_ENGINE_VERSION, NETWORK_ROWS, RATING_W, SUPPLY_MAX_V, createNetworksLab, currentRow, networkName, stepNetworks, type NWAction, type NWState } from '../engine/networks';
import { fitThroughOrigin, type PCheck, type PRubric } from './analysis';
import type { LAct, LinearExperiment } from './experiment';
import { fmt, matchesReading, tableRows, within1 } from './table';

export function networkRows(s: NWState) {
  const rows = tableRows(s, NETWORK_ROWS, ['V', 'I']).map((r) => ({ ...r, R: r.complete && r.v.I! > 0 ? r.v.V! / (r.v.I! / 1000) : null }));
  const single = [rows[0].R, rows[1].R, rows[2].R];
  return rows.map((r, i) => {
    const n = NETWORKS[i]; let predicted: number | null = null;
    if (n.set.length > 1 && n.set.every((k) => single[k] !== null)) predicted = n.mode === 'series' ? n.set.reduce((a, k) => a + single[k]!, 0) : 1 / n.set.reduce((a, k) => a + 1 / single[k]!, 0);
    return { ...r, predicted };
  });
}
const points = (s: NWState) => networkRows(s).filter((r) => r.R !== null && r.predicted !== null);
export function ratioFromData(s: NWState): number | null { return fitThroughOrigin(points(s).map((r) => ({ x: r.predicted!, y: r.R! }))); }

function check(s: NWState, v: number | null): PCheck {
  const k = ratioFromData(s);
  if (k === null) return { field: 'ratio', expected: null, learner: v, ok: null, working: 'Measure all three resistors alone, then at least two networks, first.' };
  return { field: 'ratio', expected: k, learner: v, ok: within1(v, k), working: `From your ${points(s).length} networks, the best-fit gradient of measured resistance against the resistance predicted from your single-resistor measurements is ${k.toFixed(3)}. The formulas hold if it is 1 within your uncertainty.` };
}

function rubric(s: NWState, v: number | null): PRubric[] {
  const rows = networkRows(s);
  const singles = rows.slice(0, 3).filter((r) => r.R !== null).length;
  const series = points(s).filter((r) => NETWORKS[r.row - 1].mode === 'series').length, parallel = points(s).filter((r) => NETWORKS[r.row - 1].mode === 'parallel').length;
  const recorded = rows.filter((r) => r.complete);
  const rightRow = recorded.filter((r) => matchesReading(s, 'voltage', r.v.V, (m) => m.tags?.row === r.row) && matchesReading(s, 'current', r.v.I, (m) => m.tags?.row === r.row));
  const c = check(s, v);
  return [
    { id: 'singles', description: 'Each resistor measured on its own', marks: 1, awarded: singles === 3 ? 1 : 0, evidence: `${singles} of 3 resistors measured alone.` },
    { id: 'range', description: 'At least two series and two parallel networks', marks: 2, awarded: series >= 2 && parallel >= 2 ? 2 : series + parallel >= 2 ? 1 : 0, evidence: `${series} series and ${parallel} parallel networks with predictions.` },
    { id: 'rows', description: 'Each reading recorded in the row of the network it was taken on', marks: 1, awarded: recorded.length > 0 && rightRow.length === recorded.length ? 1 : 0, evidence: `${rightRow.length} of ${recorded.length} recorded rows match readings taken on that network.` },
    { id: 'rating', description: `Every resistor kept within its ${RATING_W} W rating`, marks: 1, awarded: s.overRated ? 0 : 1, evidence: s.overRated ? 'A resistor was run above its power rating.' : 'All resistors stayed within their rating.' },
    { id: 'ratio', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}

export const NETWORKS_EXP: LinearExperiment<NWState, NWAction> = {
  id: 'PL-11', tag: 'Electricity', title: 'Resistors in series and in parallel',
  aim: 'Measure the resistance of three resistors on their own and in series and parallel networks you choose, and test the series and parallel formulas against your own measurements.',
  objectives: ['Measure each resistor on its own (R = V/I).', 'Build at least two series and two parallel networks and measure each one.', 'Keep every resistor within its 0.25 W rating.', 'Compare each measured resistance with the formula prediction from your single measurements.'],
  background: [
    'In series the same current passes through each resistor: R = R1 + R2 + …',
    'In parallel each resistor has the same voltage across it: 1/R = 1/R1 + 1/R2 + …',
    'A parallel network always has less resistance than its smallest resistor.',
    'Power in a resistor is P = V²/R. A small resistor on its own heats up quickly: keep the supply low.',
  ],
  safety: ['Switch off before changing the network.', 'Resistors above their power rating get hot enough to burn: keep the supply at 3 V or less with small resistors.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: NETWORKS_ENGINE_VERSION, create: createNetworksLab, step: stepNetworks,
  actions(s) {
    const out: LAct<NWAction>[] = [];
    if (s.on) out.push({ id: 'read', label: 'Read both meters', build: () => ({ type: 'read' }), primary: true });
    out.push({ id: 'volts', label: 'Set the supply voltage', amount: { label: 'Supply dial', unit: 'V', min: 0, max: SUPPLY_MAX_V, step: 0.1, initial: s.dialV || 2 }, build: (v) => ({ type: 'set-voltage', volts: v }) });
    if (s.on) { out.push({ id: 'off', label: 'Switch off', build: () => ({ type: 'switch', on: false }) }); return out; }
    out.push({ id: 'on', label: 'Switch on', build: () => ({ type: 'switch', on: true }), primary: currentRow(s) !== null });
    for (let i = 0; i < 3; i++) out.push({ id: `t${i}`, label: `${s.chosen[i] ? 'Take out' : 'Include'} R${i + 1} (${MARKED[i]} Ω)`, build: () => ({ type: 'toggle', r: i }) });
    if (s.chosen.filter(Boolean).length > 1) out.push(s.mode === 'series' ? { id: 'par', label: 'Connect the chosen resistors in parallel', build: () => ({ type: 'connect', mode: 'parallel' }) } : { id: 'ser', label: 'Connect the chosen resistors in series', build: () => ({ type: 'connect', mode: 'series' }) });
    return out;
  },
  status: (s) => { const row = currentRow(s); return { name: 'Resistor board', text: ` · ${row ? networkName(row) : 'no resistor chosen'} · ${s.dialV.toFixed(1)} V · ${s.on ? 'on' : 'off'}` }; },
  describe: (m) => (m.instrument === 'voltmeter' ? `The voltmeter reads ${m.displayedValue.toFixed(2)} V.` : `The ammeter reads ${m.displayedValue < 20 ? m.displayedValue.toFixed(2) : m.displayedValue.toFixed(1)} mA.`),
  quick(s, readings) {
    const V = readings.find((m) => m.instrument === 'voltmeter'), I = readings.find((m) => m.instrument === 'ammeter'); const row = currentRow(s); if (!V || !I || !row) return null;
    return { label: `Record ${V.displayedValue.toFixed(2)} V and ${I.displayedValue} mA for ${networkName(row)}`, summary: `${networkName(row)} · V ${V.displayedValue.toFixed(2)} V · I ${I.displayedValue} mA`, records: [{ key: `V-${row}`, value: V.displayedValue }, { key: `I-${row}`, value: I.displayedValue }] };
  },
  recordAction: (key, value, corrects) => ({ type: 'record', key, value, ...(corrects !== undefined ? { corrects } : {}) }),
  rows: NETWORK_ROWS, rowLabel: networkName,
  columns: [{ key: 'V', head: 'V (V)', unit: 'V', fieldLabel: (i) => `Voltage for ${networkName(i)}` }, { key: 'I', head: 'I (mA)', unit: 'mA', fieldLabel: (i) => `Current for ${networkName(i)}` }],
  calcs: [{ head: 'R = V ÷ I (Ω)', value: (s, i) => fmt(networkRows(s)[i - 1].R, 1) }, { head: 'R from formula (Ω)', value: (s, i) => fmt(networkRows(s)[i - 1].predicted, 1) }],
  notebookNote: 'Each row is one network. Record the voltage across it and the current through it. Formula predictions use your own single-resistor rows. Raw readings are permanent; a correction keeps both values.',
  graph(s) {
    const pts = points(s).map((r) => ({ x: Number(r.predicted!.toFixed(2)), y: Number(r.R!.toFixed(2)), key: `row-${r.row}`, corrected: r.corrected }));
    const k = fitThroughOrigin(pts);
    return { title: 'Measured against predicted resistance', x: { label: 'R from formula', unit: 'Ω' }, y: { label: 'R measured', unit: 'Ω' }, series: [{ name: 'Your networks', points: pts }], scatter: true, note: 'Each point is one of your networks; both values are calculated from your recorded readings.',
      ...(k && pts.length >= 2 ? { fit: { slope: k, intercept: 0, label: `Best-fit line through the origin, calculated from your points (gradient ${k.toFixed(3)})` } } : {}) };
  },
  result: { label: 'Gradient of measured against predicted R', unit: 'no unit' }, check, rubric,
  steps: [
    { id: 'singles', title: 'Measure each resistor on its own', hints: ['Start with one resistor at a time.', 'Keep the supply at about 2 V.', 'Include only R1, switch on, read, record; then R2, then R3.', 'Use the Include / Take out actions so only one resistor is chosen, then switch on and read.'], done: (s) => networkRows(s).slice(0, 3).every((r) => r.R !== null) },
    { id: 'series', title: 'Measure at least two series networks', hints: ['Join resistors end to end.', 'Include two resistors and connect them in series.', 'Switch off before changing the network.', 'Include R1 and R2, connect in series, switch on, read, record.'], done: (s) => points(s).filter((r) => NETWORKS[r.row - 1].mode === 'series').length >= 2 },
    { id: 'parallel', title: 'Measure at least two parallel networks', hints: ['Join resistors side by side.', 'Connect the chosen resistors in parallel.', 'A parallel network takes more current: watch the power rating.', 'Choose two resistors, connect in parallel, switch on, read, record.'], done: (s) => points(s).filter((r) => NETWORKS[r.row - 1].mode === 'parallel').length >= 2 },
  ],
  loadScene: () => import('../three/BenchScenes').then((m) => m.NetworksScene),
};
