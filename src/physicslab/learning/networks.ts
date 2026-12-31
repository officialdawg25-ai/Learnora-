// PL-11 resistors in series and in parallel: experiment definition and analysis. Each notebook row is
// one network; the formula predictions use the learner's own measurements of each resistor alone.

import { NETWORKS, NETWORKS_ENGINE_VERSION, NETWORK_ROWS, RATING_W, SUPPLY_MAX_V, builtNetwork, createNetworksLab, currentRow, networkName, nwFaults, nwParts, presetLeads, solveNet, stepNetworks, type NWAction, type NWState } from '../engine/networks';
import { latestOf } from '../engine/common';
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
  objectives: ['Measure each resistor on its own (R = V/I).', 'Wire at least two series and two parallel networks and measure each one.', 'Keep every resistor within its 0.25 W rating.', 'Compare each measured resistance with the formula prediction from your single measurements.'],
  background: [
    'In series the same current passes through each resistor: R = R1 + R2 + …',
    'In parallel each resistor has the same voltage across it: 1/R = 1/R1 + 1/R2 + …',
    'A parallel network always has less resistance than its smallest resistor.',
    'The ammeter goes in series with the whole network; the voltmeter goes across the whole network, and not across the ammeter.',
    'Power in a resistor is P = V²/R. A small resistor on its own heats up quickly: keep the supply low.',
  ],
  safety: ['Switch off before changing the network.', 'Never join the supply’s + straight to its −, or put the ammeter across anything: both are short circuits.', 'Resistors above their power rating get hot enough to burn: keep the supply at 3 V or less with small resistors.'],
  curriculumNote: 'Not yet mapped to a CAPS grade or topic: awaiting review by a physical sciences educator.',
  engineVersion: NETWORKS_ENGINE_VERSION, create: createNetworksLab, step: stepNetworks, opening: [{ type: 'clear-leads' }],
  wiring: {
    items: [{ id: 'supply', name: 'Power supply', sockets: [{ id: 'supply.+', label: '+' }, { id: 'supply.-', label: '−' }] }, { id: 'ammeter', name: 'Ammeter', sockets: [{ id: 'ammeter.+', label: '+' }, { id: 'ammeter.-', label: '−' }] },
      ...[1, 2, 3].map((i) => ({ id: `R${i}`, name: `Resistor R${i}`, sockets: [{ id: `R${i}.a`, label: 'Left' }, { id: `R${i}.b`, label: 'Right' }] })), { id: 'voltmeter', name: 'Voltmeter', sockets: [{ id: 'voltmeter.+', label: '+' }, { id: 'voltmeter.-', label: '−' }] }],
    target: (s) => { const have = latestOf(s), next = NETWORKS.findIndex((_, i) => !have.has(`V-${i + 1}`) || !have.has(`I-${i + 1}`)); return next < 0 ? null : presetLeads(NETWORKS[next].set, NETWORKS[next].mode).map((l) => [l.a, l.b]); },
    leads: (s) => s.leads, parts: (s) => nwParts(s, true), faults: nwFaults, off: (s) => !s.on, live: (s) => s.on && !s.tripped && Math.abs(solveNet(s).I) > 1e-5,
  },
  actions(s) {
    const out: LAct<NWAction>[] = [];
    if (s.on) out.push({ id: 'read', label: 'Read both meters', build: () => ({ type: 'read' }), primary: true });
    out.push({ id: 'volts', label: 'Set the supply voltage', amount: { label: 'Supply dial', unit: 'V', min: 0, max: SUPPLY_MAX_V, step: 0.1, initial: s.dialV || 2 }, build: (v) => ({ type: 'set-voltage', volts: v }) });
    if (s.on) { out.push({ id: 'off', label: 'Switch off', build: () => ({ type: 'switch', on: false }) }); return out; }
    out.push({ id: 'on', label: 'Switch on', build: () => ({ type: 'switch', on: true }), primary: currentRow(s) !== null });
    if (!s.fuseOk) out.push({ id: 'fuse', label: 'Replace the ammeter fuse', build: () => ({ type: 'replace-fuse' }) });
    if (s.tripped) out.push({ id: 'reset', label: 'Reset the supply’s cut-out', build: () => ({ type: 'reset-supply' }) });
    return out;
  },
  status: (s) => { const b = builtNetwork(s); return { name: 'Circuit', text: ` · ${b ? `network ${networkName(b.row)}${b.meters ? '' : ', meters not in place'}` : s.leads.length ? 'no notebook network yet' : 'no leads yet'} · ${s.dialV.toFixed(1)} V · ${s.on ? 'on' : 'off'}${s.fuseOk ? '' : ' · ammeter fuse blown'}${s.tripped ? ' · supply cut-out open' : ''}` }; },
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
    { id: 'singles', title: 'Measure each resistor on its own', hints: ['Start with one resistor at a time.', 'Keep the supply at about 2 V.', 'A loop: supply, ammeter, R1 and back. The voltmeter goes across R1. Then the same with R2, and with R3.', 'Leads: supply + to ammeter +; ammeter − to R1 left; R1 right to supply −; voltmeter + to R1 left; voltmeter − to R1 right. Switch on, read, record.'], done: (s) => networkRows(s).slice(0, 3).every((r) => r.R !== null) },
    { id: 'series', title: 'Measure at least two series networks', hints: ['Join resistors end to end.', 'Current passes through one resistor, then the next.', 'Switch off, then join the right end of R1 to the left end of R2. The voltmeter spans both.', 'Leads: ammeter − to R1 left; R1 right to R2 left; R2 right to supply −; voltmeter + to R1 left; voltmeter − to R2 right. Switch on, read, record.'], done: (s) => points(s).filter((r) => NETWORKS[r.row - 1].mode === 'series').length >= 2 },
    { id: 'parallel', title: 'Measure at least two parallel networks', hints: ['Join resistors side by side.', 'Each resistor joins the same two points: left end to left end, right end to right end.', 'A parallel network takes more current: watch the power rating.', 'Wire R1 on its own, then add two leads: R1 left to R2 left, and R1 right to R2 right. Switch on, read, record.'], done: (s) => points(s).filter((r) => NETWORKS[r.row - 1].mode === 'parallel').length >= 2 },
  ],
  loadScene: () => import('../three/BenchScenes').then((m) => m.NetworksScene),
};
