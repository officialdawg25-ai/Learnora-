// Graphs and quick recording for the notebook. Everything here reads the learner's own notebook records
// (and, for quick recording, the instrument reading the engine just produced). Nothing is invented:
// a graph has a point only where the learner recorded a value.

import { EXPERIMENTS } from '../content/catalogue';
import type { LabState, Measurement } from '../engine/types';

export interface GraphPoint { x: number; y: number; key: string; corrected: boolean }
export interface GraphSeries { name: string; points: GraphPoint[] }
export interface GraphSpec {
  title: string; x: { label: string; unit: string }; y: { label: string; unit: string }; series: GraphSeries[]; note: string;
  /** Points are independent measurements (not a time series): draw them without joining lines. */
  scatter?: boolean;
  /** A straight line calculated from the plotted points (y = slope·x + intercept), labelled as calculated. */
  fit?: { slope: number; intercept: number; label: string };
}

/** The latest value of each key, and whether that value replaced an earlier one. */
function latest(state: LabState): Map<string, { value: number; corrected: boolean }> {
  const m = new Map<string, { value: number; corrected: boolean }>();
  for (const r of state.records) m.set(r.key, { value: r.value, corrected: m.has(r.key) || r.corrects !== undefined });
  return m;
}

/** Time-series keys look like `<prefix>-<seconds>` (e.g. temp-30, chips-60). */
export function timeOf(key: string): number | null {
  const m = /-(\d+)$/.exec(key); return m ? Number(m[1]) : null;
}

/** The graph for an experiment, built from recorded values only. Null for experiments without one. */
export function graphFor(experimentId: string, state: LabState): GraphSpec | null {
  const exp = EXPERIMENTS[experimentId]; if (!exp) return null;
  const rec = latest(state);
  const timeSeries = (prefix: string, name: string): GraphSeries => ({
    name,
    points: exp.dataKeys.filter((d) => d.key.startsWith(prefix + '-') && rec.has(d.key))
      .map((d) => ({ x: timeOf(d.key)!, y: rec.get(d.key)!.value, key: d.key, corrected: rec.get(d.key)!.corrected }))
      .sort((a, b) => a.x - b.x),
  });
  if (experimentId === 'CL-04') return { title: 'Heating curve of water', x: { label: 'Time', unit: 's' }, y: { label: 'Temperature', unit: '°C' }, series: [timeSeries('temp', 'Temperature')], note: 'Plotted from the temperatures you recorded.' };
  if (experimentId === 'CL-03') return { title: 'Volume of gas against time', x: { label: 'Time', unit: 's' }, y: { label: 'Volume of CO₂', unit: 'mL' }, series: [timeSeries('chips', 'Marble chips'), timeSeries('powder', 'Powder')], note: 'Plotted from the gas volumes you recorded.' };
  if (experimentId === 'CL-07') {
    const points: GraphPoint[] = [];
    for (let n = 1; n <= 6; n++) { const v = rec.get(`v-${n}`), p = rec.get(`p-${n}`); if (v && p) points.push({ x: v.value, y: p.value, key: `p-${n}`, corrected: v.corrected || p.corrected }); }
    points.sort((a, b) => a.x - b.x);
    return { title: 'Pressure against volume', x: { label: 'Volume', unit: 'mL' }, y: { label: 'Pressure', unit: 'kPa' }, series: [{ name: 'Pressure', points }], note: 'Plotted from each volume and pressure pair you recorded.' };
  }
  return null;
}

/** Seconds on the stopwatch that is running, if any. */
export function stopwatchSeconds(state: LabState): number | null {
  const w = Object.values(state.instances).find((i) => i.equipment === 'stopwatch' && i.timerStartS !== undefined);
  return w ? state.clockS - (w.timerStartS as number) : null;
}

export interface RecordSuggestion { value: number; unit: string; key: string; label: string; options: { key: string; label: string }[] }

/**
 * After an instrument reading in a timed experiment, propose the notebook slot it most likely belongs to:
 * the time slot nearest the running stopwatch, or the first empty slot. The learner confirms or picks
 * another slot; recording stays the learner's own action and goes through the engine's `record`.
 */
export function suggestRecord(experimentId: string, state: LabState, m: Measurement): RecordSuggestion | null {
  const exp = EXPERIMENTS[experimentId]; if (!exp) return null;
  if (m.instrument.startsWith('stopwatch') || m.instrument.startsWith('burette')) return null;
  const slots = exp.dataKeys.filter((d) => d.unit === m.unit && timeOf(d.key) !== null);
  if (!slots.length) return null;
  const rec = latest(state);
  const empty = slots.filter((d) => !rec.has(d.key));
  if (!empty.length) return null;
  // Several runs (e.g. chips, powder): continue the run that has started but is not finished.
  const prefixes = [...new Set(slots.map((d) => d.key.replace(/-\d+$/, '')))];
  const run = prefixes.find((p) => slots.some((d) => d.key.startsWith(p + '-') && rec.has(d.key)) && empty.some((d) => d.key.startsWith(p + '-'))) ?? empty[0].key.replace(/-\d+$/, '');
  const inRun = empty.filter((d) => d.key.startsWith(run + '-'));
  const t = stopwatchSeconds(state);
  let pick = inRun[0];
  if (t !== null) pick = inRun.reduce((best, d) => (Math.abs(timeOf(d.key)! - t) < Math.abs(timeOf(best.key)! - t) ? d : best), inRun[0]);
  return { value: m.displayedValue, unit: m.unit, key: pick.key, label: pick.label, options: empty.map((d) => ({ key: d.key, label: d.label })) };
}
