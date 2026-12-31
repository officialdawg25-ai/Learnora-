// PL-20 the oscilloscope: experiment definition and analysis.

import { HZ, SCOPE_ENGINE_VERSION, SCOPE_ROWS, TIME_DIV, VOLT_DIV, createScopeLab, stepScope, type SAction, type SState } from '../engine/scope';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, graphOf, hints, point, rec, throughOrigin } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { tableRows } from './table';

const rows = (s: SState) => tableRows(s, SCOPE_ROWS, ['f', 'd', 'b', 'n']);
const pts = (s: SState) => rows(s).filter((r) => r.complete && r.v.f! > 0 && r.v.n! > 0);
const T = (r: { v: Record<string, number | null> }) => (r.v.d! * r.v.b!) / r.v.n! / 1000;
const lineOf = (s: SState) => throughOrigin(pts(s).map((r) => ({ x: 1 / r.v.f!, y: T(r) })));
const cell = (s: SState, i: number, f: (t: number) => string) => { const r = rows(s)[i - 1]; return r.complete && r.v.n ? f(T(r)) : '–'; };
export const SCOPE: LinearExperiment<SState, SAction> = {
  id: 'PL-20', tag: 'Electricity', title: 'The oscilloscope: period, frequency and peak voltage',
  aim: 'Read alternating voltages on an oscilloscope, and test that the period is one divided by the frequency.',
  objectives: ['Set the time base so that a few whole waves fill the screen.', 'Measure the period at five or more frequencies.', 'Measure the height of a wave and work out its peak and rms voltage.', 'Plot the period against 1 ÷ f and find the gradient.'],
  background: [
    'An oscilloscope draws voltage upwards and time across. The time base says how many milliseconds each division across stands for. The vertical scale says how many volts each division up stands for.',
    'Period T is the time for one whole wave. Frequency f = 1 ÷ T, with T in seconds.',
    'Measure across several waves and divide by their number: a small error in reading then matters less.',
    'Peak voltage is half the height from trough to crest. For a sine wave the rms voltage, which gives the same heating as a steady voltage, is V_peak ÷ √2.',
    'Household mains in South Africa is a sine wave of about 230 V rms at 50 Hz. Never connect it to anything in a laboratory: here the generator gives at most 10 V.',
  ],
  safety: ['Use only the signal generator with the oscilloscope, never the mains.', 'Turn the brightness down when you leave the trace standing.'],
  curriculumNote: NOT_MAPPED, engineVersion: SCOPE_ENGINE_VERSION, create: createScopeLab, step: stepScope, panel: () => import('../ui/ScopePanel'),
  actions: (s): LAct<SAction>[] => [
    { id: 'read-time', label: 'Measure across the whole waves', build: () => ({ type: 'read-time' }), primary: true }, { id: 'read-height', label: 'Measure the wave’s height', build: () => ({ type: 'read-height' }) },
    { id: 'frequency', label: 'Set the generator’s frequency', amount: { label: 'Frequency', unit: 'Hz', min: HZ.min, max: HZ.max, step: 10, initial: s.hz }, build: (v) => ({ type: 'frequency', hz: v }) },
    { id: 'peak', label: 'Set the generator’s peak voltage', amount: { label: 'Peak voltage', unit: 'V', min: 0.2, max: 10, step: 0.2, initial: s.peak }, build: (v) => ({ type: 'peak', volts: v }) },
    ...(['time-div', 'volt-div'] as const).flatMap((type) => { const list = type === 'time-div' ? TIME_DIV : VOLT_DIV, i = type === 'time-div' ? s.t : s.v, u = type === 'time-div' ? 'ms' : 'V'; return [...(i > 0 ? [{ id: `${type}-down`, label: `${type === 'time-div' ? 'Time base' : 'Vertical scale'}: down to ${list[i - 1]} ${u} for each division`, build: () => ({ type, i: i - 1 }) as SAction }] : []), ...(i < list.length - 1 ? [{ id: `${type}-up`, label: `${type === 'time-div' ? 'Time base' : 'Vertical scale'}: up to ${list[i + 1]} ${u} for each division`, build: () => ({ type, i: i + 1 }) as SAction }] : [])]; }),
  ],
  status: (s) => ({ name: 'Oscilloscope', text: ` · ${s.shape} wave, ${s.hz} Hz, ${s.peak} V peak · ${TIME_DIV[s.t]} ms and ${VOLT_DIV[s.v]} V for each division` }),
  describe: (m) => (m.quantity === 'height of the wave' ? `The wave is ${m.displayedValue.toFixed(1)} divisions high at ${m.tags?.vDiv} V each: peak ${((m.displayedValue * Number(m.tags?.vDiv)) / 2).toFixed(2)} V.` : `${m.tags?.n} whole wave${m.tags?.n === 1 ? '' : 's'} cover${m.tags?.n === 1 ? 's' : ''} ${m.displayedValue.toFixed(1)} divisions at ${m.tags?.msDiv} ms each.`),
  quick(s, now) { const m = now.find((q) => q.quantity === 'width of whole waves'), row = rows(s).find((r) => Object.values(r.v).every((x) => x === null)); if (!m || !row) return null; const n = Number(m.tags!.n), hz = Number(m.tags!.hz), b = Number(m.tags!.msDiv); return { label: `Record in row ${row.row}`, summary: `${hz} Hz · ${m.displayedValue.toFixed(1)} divisions · ${b} ms each · ${n} wave${n > 1 ? 's' : ''}`, records: [{ key: `f-${row.row}`, value: hz }, { key: `d-${row.row}`, value: m.displayedValue }, { key: `b-${row.row}`, value: b }, { key: `n-${row.row}`, value: n }] }; },
  recordAction: rec, rows: SCOPE_ROWS, columns: [col('f', 'f set', 'Hz', 'Frequency'), col('d', 'Width', 'div', 'Width'), col('b', 'Time base', 'ms/div', 'Time base'), col('n', 'Waves', '', 'Number of waves')],
  calcs: [{ head: 'T (ms)', value: (s, i) => cell(s, i, (t) => (t * 1000).toFixed(3)) }, { head: '1 ÷ T (Hz)', value: (s, i) => cell(s, i, (t) => (1 / t).toFixed(0)) }],
  notebookNote: 'Period T = width × time base ÷ number of waves.',
  graph: (s) => graphOf({ title: 'Period against 1 ÷ frequency', x: ['1 ÷ f', 's'], y: ['T', 's'], series: [{ name: 'Your readings', points: pts(s).map((r) => point(r, 1 / r.v.f!, T(r), 7)) }], note: 'If T = 1 ÷ f, the points lie on a line through the origin with gradient 1.', fit: lineOf(s), fitLabel: (f) => `Best-fit line through the origin: gradient ${f.slope.toFixed(3)}` }),
  result: { label: 'Gradient of your graph', unit: 'no unit' },
  check: (s, v) => checkValue('gradient', v, lineOf(s)?.slope ?? null, 'Record at least two frequencies first.', (k) => `Gradient of T against 1 ÷ f = ${k.toFixed(3)}. The theory gives 1; the generator’s dial is within 1 %.`),
  rubric(s, v): PRubric[] {
    const p = pts(s), f = p.map((r) => r.v.f!), ratio = f.length ? Math.max(...f) / Math.min(...f) : 0, wide = p.filter((r) => r.v.d! >= 5).length, h = s.measurements.some((m) => m.quantity === 'height of the wave' && m.displayedValue >= 3), c = SCOPE.check(s, v);
    return [
      { id: 'range', description: 'At least five frequencies, the highest ten times the lowest or more', marks: 2, awarded: p.length >= 5 && ratio >= 10 ? 2 : p.length >= 3 ? 1 : 0, evidence: `${p.length} rows; highest ÷ lowest = ${ratio.toFixed(1)}.` },
      { id: 'wide', description: 'Each width measured across at least half the screen', marks: 1, awarded: p.length > 0 && wide === p.length ? 1 : 0, evidence: `${wide} of ${p.length} widths are 5 divisions or more.` },
      { id: 'height', description: 'A wave’s height measured with the trace at least 3 divisions high', marks: 1, awarded: h ? 1 : 0, evidence: h ? 'The height was measured on a large trace.' : 'No height measured on a large trace yet.' },
      { id: 'gradient', description: 'Gradient calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working }];
  },
  steps: [
    { id: 'set', title: 'Set the screen to show a few whole waves, and measure across them', hints: hints('How long does one wave of 200 Hz last?', 'T = 1 ÷ f = 5 ms.', 'Choose a time base that spreads one to four waves over the ten divisions.', 'At 200 Hz use 2 ms for each division, then choose "Measure across the whole waves".'), done: (s) => s.measurements.some((m) => m.quantity === 'width of whole waves') },
    { id: 'height', title: 'Measure the wave’s height', hints: hints('What does height on the screen stand for?', 'Each division is a number of volts.', 'Make the trace tall, but keep it on the screen.', 'With 2 V peak use 1 V for each division, then choose "Measure the wave’s height".'), done: (s) => s.measurements.some((m) => m.quantity === 'height of the wave' && m.displayedValue >= 3) },
    { id: 'more', title: 'Record five or more frequencies over a wide range', hints: hints('How wide a range tests the rule well?', 'The highest should be ten times the lowest.', 'Change the time base each time.', 'Try 50, 100, 200, 500 and 1000 Hz with 5, 2, 1, 0.5 and 0.2 ms for each division.'), done: (s) => { const f = pts(s).map((r) => r.v.f!); return f.length >= 5 && Math.max(...f) / Math.min(...f) >= 10; } },
  ],
  loadScene: () => import('../three/BoardScenes').then((m) => m.ScopeScene),
};
