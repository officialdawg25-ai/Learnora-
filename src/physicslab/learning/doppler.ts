// PL-17 the Doppler effect: experiment definition and analysis.

import { num, type Motion } from '../engine/motion';
import { DOPPLER_ENGINE_VERSION, DOPPLER_ROWS, F_MAX, F_MIN, HALF_ROAD_M, VL_MAX, VS_MAX, createDopplerLab, hearing, passTime, places, soundSpeed, stepDoppler, type DAction, type DState } from '../engine/doppler';
import type { PRubric } from './analysis';
import { NOT_MAPPED, checkValue, col, facts, graphOf, hints, point, rec, straight, trace } from './build';
import type { LAct, LinearExperiment } from './experiment';
import { fmt, matchesReading, tableRows } from './table';

export const dopplerRows = (s: DState) => tableRows(s, DOPPLER_ROWS, ['s', 'l', 'f', 'h']).map((r) => ({ ...r, y: r.v.f !== null && r.v.h ? r.v.f / r.v.h : null }));
const pts = (s: DState) => dopplerRows(s).filter((r) => r.complete), still = (s: DState) => pts(s).filter((r) => r.v.l === 0), walk = (s: DState) => pts(s).filter((r) => r.v.l !== 0);
const fit = (s: DState) => straight(still(s).map((r) => ({ x: r.v.s!, y: r.y! })));
export const speedFromShift = (s: DState) => { const f = fit(s); return f && f.slope < 0 ? -1 / f.slope : null; };
const check = (s: DState, v: number | null) => checkValue('v', v, speedFromShift(s), 'Record at least one pass with the listener standing still first.', (k) => `From your ${still(s).length} readings with the listener still, the gradient of f_s ÷ f_L against v_s is ${(-1 / k).toFixed(6)} s/m, so the speed of sound is −1 ÷ gradient = ${k.toFixed(0)} m/s.`);
function rubric(s: DState, v: number | null): PRubric[] {
  const p = pts(s), st = still(s), x = st.map((r) => r.v.s!), span = x.length ? Math.max(...x) - Math.min(...x) : 0, c = check(s, v);
  const ok = p.filter((r) => ['frequency heard approaching', 'frequency heard receding'].some((q) => matchesReading(s, q, r.v.h, (m) => m.tags?.fs === r.v.f && m.tags?.vs === r.v.s && m.tags?.vL === r.v.l)));
  return [
    { id: 'range', description: 'At least six readings with the listener still, from −30 m/s or less to 30 m/s or more', marks: 2, awarded: st.length >= 6 && Math.min(...x) <= -30 && Math.max(...x) >= 30 ? 2 : st.length >= 3 ? 1 : 0, evidence: `${st.length} readings spanning ${span} m/s.` },
    { id: 'listener', description: 'At least one pass with the listener moving', marks: 1, awarded: walk(s).length ? 1 : 0, evidence: `${walk(s).length} readings with the listener moving.` },
    { id: 'matched', description: 'Frequencies recorded as the analyser showed them, with the right signs for speed', marks: 1, awarded: p.length > 0 && ok.length === p.length ? 1 : 0, evidence: `${ok.length} of ${p.length} rows match analyser readings.` },
    { id: 'v', description: 'Speed of sound calculated correctly from your own graph (within 1 %)', marks: 2, awarded: c.ok ? 2 : 0, evidence: c.working },
  ];
}
/** Wavefronts drawn: one every 0.08 s, far fewer than really leave the siren. */
const EVERY = 0.08;
function motion(s: DState): Motion | null {
  const r = s.run; if (!r) return null; const T = passTime(r), y1 = 105;
  return { id: r.id, duration: T, trail: [], world: { x0: -HALF_ROAD_M, x1: HALF_ROAD_M, y0: -70, y1 },
    at(t) { const p = places(r, t), h = hearing(r, t), rings: { x: number; y: number; r: number }[] = [];
      for (let k = Math.floor(t / EVERY), n = 0; n < 14; k--, n++) { const te = k * EVERY, S = places(r, te); rings.push({ x: S.xs, y: 0, r: r.v * (t - te) }); }
      const up = h.hz - r.fs;
      return { rings, sound: { hz: h.hz, gain: Math.min(1, 14 / h.d) }, bodies: [{ id: 'source', label: 'Siren', x: p.xs, y: 0, shape: 'source', arrows: [{ kind: 'v', label: 'v_s', x: r.vs, y: 0, unit: 'm/s' }] }, { id: 'listener', label: 'Listener', x: p.xl, y: -p.y, shape: 'person', arrows: r.vL ? [{ kind: 'v', label: 'v_L', x: -r.vL, y: 0, unit: 'm/s' }] : [] }],
        facts: facts(['Siren gives out', r.fs, 'Hz', 0], ['Listener hears', h.hz, 'Hz', 0], ['Change', up, 'Hz', 0], ['Wavelength ahead', (r.v - r.vs) / r.fs, 'm', 3], ['Wavelength behind', (r.v + r.vs) / r.fs, 'm', 3], ['Speed of sound', r.v, 'm/s', 1]),
        note: Math.abs(up) < 0.6 ? (r.vs || r.vL ? 'The sound heard now left the siren when they were neither closing nor parting, so the listener hears its own frequency.' : 'Nothing moves, so the listener hears the siren’s own frequency.') : up > 0 ? 'The sound heard now left the siren while they were getting closer. The waves arrive more often than they were sent, so the pitch is higher than the siren’s own.' : 'The sound heard now left the siren while they were moving apart. The waves arrive less often than they were sent, so the pitch is lower than the siren’s own.' }; },
    traces: [trace('f heard', 'Hz', (t) => hearing(r, t).hz)], stops: [{ t: 0, label: 'Approaching' }, { t: T / 2, label: 'Passing' }, { t: T, label: 'Receding' }] };
}
export const DOPPLER: LinearExperiment<DState, DAction> = {
  id: 'PL-17', tag: 'Waves and sound', title: 'The Doppler effect: a passing siren',
  aim: 'Drive a siren past a listener at different speeds, measure the pitch heard as it approaches and as it moves away, and find the speed of sound.',
  objectives: ['Listen to a pass and watch the wavefronts.', 'Record the frequency heard approaching and receding for four or more speeds.', 'Repeat once with the listener moving.', 'Plot f_s ÷ f_L against v_s and find the speed of sound.'],
  background: [
    'The siren always gives out the same frequency f_s. The listener hears f_L, which depends on how both move.',
    'f_L = f_s × (v ± v_L) ÷ (v ± v_s), where v is the speed of sound. Choose the signs so that approaching gives a higher frequency.',
    'A moving siren changes the wavelength: waves bunch up ahead of it and spread out behind. A moving listener meets the same waves more or less often.',
    'For a still listener f_s ÷ f_L = 1 − v_s ÷ v, with v_s positive when approaching: a straight line with gradient −1 ÷ v.',
    'Further: light also shows a Doppler effect, but needs no medium. Only the relative speed counts, and time runs differently for source and observer (special relativity): f_L = f_s × √[(c + u) ÷ (c − u)] when they approach at speed u. The formula for sound must not be used for light at high speed.',
  ],
  safety: ['Keep the volume low, above all with earphones.', 'Never stand near a road or railway line to try this.'],
  curriculumNote: NOT_MAPPED, engineVersion: DOPPLER_ENGINE_VERSION, create: createDopplerLab, step: stepDoppler,
  actions: (s): LAct<DAction>[] => [
    { id: 'pass', label: 'Start the pass', build: () => ({ type: 'pass' }), primary: true },
    { id: 'source-speed', label: 'Set the siren’s speed', amount: { label: 'Speed (30 m/s is 108 km/h; 90 m/s is a very fast train)', unit: 'm/s', min: 0, max: VS_MAX, step: 1, initial: s.vs }, build: (v) => ({ type: 'source-speed', ms: v }) },
    { id: 'frequency', label: 'Set the siren’s frequency', amount: { label: 'Frequency', unit: 'Hz', min: F_MIN, max: F_MAX, step: 10, initial: s.fs }, build: (v) => ({ type: 'frequency', hz: v }) },
    { id: 'listener-speed', label: 'Set the listener moving', amount: { label: 'Speed (+ to meet the siren, − away from it)', unit: 'm/s', min: -VL_MAX, max: VL_MAX, step: 1, initial: s.vL }, build: (v) => ({ type: 'listener-speed', ms: v }) },
    { id: 'distance', label: 'Move the listener nearer or further', amount: { label: 'Distance from the road', unit: 'm', min: 2, max: 50, step: 1, initial: s.off }, build: (v) => ({ type: 'distance', m: v }) },
    { id: 'thermometer', label: 'Read the air temperature', build: () => ({ type: 'thermometer' }) },
  ],
  status: (s) => ({ name: 'Siren', text: ` · ${s.fs} Hz · ${s.vs} m/s · listener ${s.vL ? `${Math.abs(s.vL)} m/s ${s.vL > 0 ? 'towards it' : 'away from it'}` : 'still'}, ${s.off} m from the road` }),
  describe: (m) => (m.instrument === 'thermometer' ? `The thermometer reads ${m.displayedValue.toFixed(1)} °C: sound travels at about ${soundSpeed(m.displayedValue).toFixed(0)} m/s.` : `${m.quantity === 'frequency heard approaching' ? 'Approaching' : 'Moving away'}: the analyser reads ${m.displayedValue} Hz.`),
  quick(s, r) {
    const got = r.filter((m) => m.instrument === 'sound analyser'), rows = dopplerRows(s).filter((x) => Object.values(x.v).every((k) => k === null)); if (!got.length || rows.length < got.length) return null;
    return { label: got.length > 1 ? `Record in rows ${rows[0].row} and ${rows[1].row}` : `Record in row ${rows[0].row}`, summary: got.map((m) => `v_s ${num(Number(m.tags!.vs), 0)} m/s: ${m.displayedValue} Hz`).join(' · '), records: got.flatMap((m, i) => [{ key: `s-${rows[i].row}`, value: Number(m.tags!.vs) || 0 }, { key: `l-${rows[i].row}`, value: Number(m.tags!.vL) || 0 }, { key: `f-${rows[i].row}`, value: Number(m.tags!.fs) }, { key: `h-${rows[i].row}`, value: m.displayedValue }]) };
  },
  recordAction: rec, rows: DOPPLER_ROWS, columns: [col('s', 'v_s', 'm/s', 'Siren speed'), col('l', 'v_L', 'm/s', 'Listener speed'), col('f', 'f_s', 'Hz', 'Siren frequency'), col('h', 'f_L', 'Hz', 'Frequency heard')], calcs: [{ head: 'f_s ÷ f_L', value: (s, i) => fmt(dopplerRows(s)[i - 1].y, 4) }],
  notebookNote: 'Write speeds as positive when they are getting closer and negative when they are moving apart. The line uses only readings with the listener still.',
  graph: (s) => graphOf({ title: 'f_s ÷ f_L against the siren’s speed', x: ['Siren speed v_s (+ approaching)', 'm/s'], y: ['f_s ÷ f_L', 'ratio'], series: [{ name: 'Listener still', points: still(s).map((r) => point(r, r.v.s!, r.y!)) }, { name: 'Listener moving', points: walk(s).map((r) => point(r, r.v.s!, r.y!)) }], fit: fit(s), fitLabel: (f) => `Best-fit straight line for a still listener, calculated from your points (gradient ${f.slope.toFixed(5)} s/m)`, note: 'Each pass gives two points: approaching and receding.' }),
  result: { label: 'Speed of sound from your graph (−1 ÷ gradient)', unit: 'm/s' }, checkHint: 'Use the readings with the listener still. The speed of sound is −1 ÷ gradient.', check, rubric, motion,
  steps: [
    { id: 'hear', title: 'Watch and listen to one pass, then record both frequencies', hints: hints('When is the pitch highest?', 'Turn the sound on under the picture and start the pass.', 'The pitch drops as the siren goes by, not when it is nearest.', 'Choose “Start the pass”, then record both readings.'), done: (s) => pts(s).length >= 2 },
    { id: 'speeds', title: 'Repeat for four speeds, with one of 30 m/s or more', hints: hints('What does speed do?', 'Change only the siren’s speed.', 'A faster siren gives a bigger change.', 'Set 20, 30, 40 and 60 m/s; start the pass and record each time.'), done: (s) => new Set(still(s).map((r) => Math.abs(r.v.s!))).size >= 4 },
    { id: 'listener', title: 'Set the listener moving and record a pass', hints: hints('What if you ride towards it?', 'Give the listener a speed.', 'The wavelength does not change now, but you meet the waves more often.', 'Set the listener to 10 m/s, start the pass and record.'), done: (s) => walk(s).length >= 1 },
  ],
  loadScene: () => import('../three/MotionScenes').then((m) => m.DopplerScene),
};
