// PhysicsLab PL-05 to PL-11 run through the real UI with Supabase mocked: Newton's second law, friction,
// momentum, energy, power, refraction and resistor networks. Each run takes the readings a careful
// learner would, records them with the quick record, computes the result itself from the recorded
// values and checks that the app agrees, that the rubric is fully met and that the report is saved.
// Set E2E_ONLY=PL-05,PL-10 to run some of them; E2E_PHONE=1 runs at phone size.
const { chromium } = require('playwright');
const { open, enter, report, fit, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const nums = (s) => [...s.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
const lineFit = (pts) => { const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n; const k = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / pts.reduce((a, p) => a + (p.x - mx) ** 2, 0); return { slope: k, intercept: my - k * mx }; };
const lastToast = async (h) => (await h.p.locator('.cl-toast').allInnerTexts()).slice(-1)[0] ?? '';
const rad = (d) => (d * Math.PI) / 180;

const FLOWS = {
  'PL-05': { card: /Newton’s second law/, label: /M from your graph/, async run(h) {
    await h.act(/Unhook the string/);
    let lo = 0, hi = 40, a = 1;
    for (let k = 0; k < 8 && Math.abs(a) >= 0.008; k++) { const mid = Math.round((lo + hi) / 2); await h.act(/Raise the end of the runway/); await h.amount(mid); await h.act(/Give the trolley a push/);
      const t = (await h.p.locator('.cl-toast').allInnerTexts()).filter((x) => /data logger shows/.test(x)).slice(-1)[0]; a = nums(t)[0]; if (a < 0) lo = mid; else hi = mid; }
    expect('PL-05: friction compensated by the learner’s own adjustment (|a| < 0.008 m/s²)', Math.abs(a) < 0.008);
    await h.act(/Hook the string/);
    const pts = [];
    for (let k = 0; k <= 6; k++) { await h.act(/Release the trolley/); const [m, acc] = nums(await h.quick()); pts.push({ x: (m / 1000) * 9.81, y: acc }); if (k < 6) await h.act(/Move a 20 g mass from the trolley to the hanger/); }
    return (1 / fit(pts)).toFixed(3);
  } },
  'PL-06': { card: /Friction: the coefficient/, label: /μk from your graph/, async run(h) {
    await h.act(/Weigh the block/); const pts = [];
    for (let k = 0; k <= 5; k++) { await h.act(/Pull the block at a steady speed/); const n = nums(await h.quick()); pts.push({ x: (n[0] / 1000) * 9.81, y: n[n.length - 1] }); if (k < 5) await h.act(/Put a 100 g mass on the block/); }
    return fit(pts).toFixed(3);
  } },
  'PL-07': { card: /Conservation of momentum/, label: /Gradient of p after/, async run(h) {
    await h.act(/Switch the air supply on/); const pts = []; const addons = { A: 0, B: 0 };
    for (const [a, b, st] of [[0, 0, 3], [2, 0, 4], [0, 2, 2], [3, 1, 5], [1, 3, 3]]) {
      for (const [g, want] of [['A', a], ['B', b]]) { while (addons[g] < want) { await h.act(new RegExp(`Add a 50 g mass to glider ${g}`)); addons[g]++; } while (addons[g] > want) { await h.act(new RegExp(`Remove a 50 g mass from glider ${g}`)); addons[g]--; } }
      await h.act(/Weigh glider A/); await h.act(/Weigh glider B/); await h.act(/Launch glider A/); await h.amount(st);
      const [mA, mB, t1, t2] = nums((await h.quick()).replace(/gate [12]/g, '')); pts.push({ x: (mA / 1000) * (0.1 / (t1 / 1000)), y: ((mA + mB) / 1000) * (0.1 / (t2 / 1000)) });
    }
    const k = fit(pts); expect(`PL-07: momentum conserved within 2 % from the recorded values (gradient ${k.toFixed(3)})`, k > 0.98 && k < 1.005); return k.toFixed(3);
  } },
  'PL-08': { card: /Energy: potential to kinetic/, label: /Gradient of ½v²/, async run(h) {
    const pts = [];
    for (let b = 1; b <= 5; b++) { await h.act(/Prop the ramp on blocks/); await h.amount(b); await h.act(/Measure the height vertically/); await h.act(/Release the trolley from rest/); const [hc, t] = nums(await h.quick()); const v = 0.05 / (t / 1000); pts.push({ x: 9.81 * (hc / 100), y: 0.5 * v * v }); }
    const f = lineFit(pts); expect(`PL-08: most of the potential energy becomes kinetic (gradient ${f.slope.toFixed(3)}, intercept ${f.intercept.toFixed(3)} J/kg)`, f.slope > 0.93 && f.slope < 1.0 && f.intercept < 0); return f.slope.toFixed(3);
  } },
  'PL-09': { card: /Work and power/, label: /P from your graph/, async run(h) {
    const pts = [];
    for (let k = 0; k < 5; k++) { await h.act(/time the load between the marks/); const [m, t] = nums(await h.quick()); pts.push({ x: t, y: (m / 1000) * 9.81 * 0.8 }); if (k < 4) await h.act(/Add a 100 g mass to the load/); }
    const P = fit(pts); expect(`PL-09: motor power within the stated 0.9–1.5 W, allowing timing error (${P.toFixed(3)} W)`, P > 0.85 && P < 1.6); return P.toFixed(3);
  } },
  'PL-10': { card: /Refraction: Snell’s law/, label: /n from your graph/, async run(h) {
    const pts = [];
    for (const i of [10, 20, 30, 40, 50, 60]) { await h.act(/Set the angle of incidence/); await h.amount(i); await h.act(/Read the angle of refraction/); const [ii, r] = nums(await h.quick()); pts.push({ x: Math.sin(rad(r)), y: Math.sin(rad(ii)) }); }
    const n = fit(pts); expect(`PL-10: n within the block range 1.48–1.54, allowing reading error (${n.toFixed(3)})`, n > 1.44 && n < 1.58); return n.toFixed(3); // reading scatter: sd 0.010 (see refraction.scatter.test.ts), so 1.46–1.56 failed about 1 run in 280
  } },
  'PL-11': { card: /Resistors in series and in parallel/, label: /Gradient of measured/, async run(h) {
    await h.act(/Set the supply voltage/); await h.amount(3); // 3 V: one digit on the voltmeter matters less, and 47 Ω stays within 0.25 W
    let on = false; const R = {};
    const build = async (set, m) => {
      if (on) { await h.act(/^\d?Switch off$/); on = false; }
      const clear = h.panel.getByRole('button', { name: 'Take all the leads off' }); if (await clear.count()) await clear.click();
      const a = (i) => `R${i + 1}.a`, z = (i) => `R${i + 1}.b`, first = set[0], last = m === 'series' ? set[set.length - 1] : first;
      const inner = set.slice(1).flatMap((r, i) => (m === 'series' ? [`${z(set[i])}>${a(r)}`] : [`${a(set[i])}>${a(r)}`, `${z(set[i])}>${z(r)}`]));
      await h.wire(['supply.+>ammeter.+', `ammeter.->${a(first)}`, ...inner, `${z(last)}>supply.-`, `voltmeter.+>${a(first)}`, `voltmeter.->${z(last)}`].join(','));
      await h.act(/^\d?Switch on$/); on = true; await h.act(/Read both meters/);
      const sum = await h.quick(); const [V, I] = nums(sum.split('·').slice(1).join(' ')); R[`${set.join('')}${set.length > 1 ? m[0] : ''}`] = V / (I / 1000);
    };
    for (const [set, m] of [[[0], 's'], [[1], 's'], [[2], 's'], [[0, 1], 'series'], [[1, 2], 'series'], [[0, 1], 'parallel'], [[0, 1, 2], 'parallel']]) await build(set, m === 's' ? 'series' : m);
    const r = [R['0'], R['1'], R['2']]; const pts = [[[0, 1], 's'], [[1, 2], 's'], [[0, 1], 'p'], [[0, 1, 2], 'p']].map(([set, m]) => ({ x: m === 's' ? set.reduce((a, i) => a + r[i], 0) : 1 / set.reduce((a, i) => a + 1 / r[i], 0), y: R[`${set.join('')}${m}`] }));
    // Last-digit flicker scatters honest attempts: mean 1.000, sd 0.0035 over 1500 simulated at 3 V. The limit is 5 sd.
    const k = fit(pts); expect(`PL-11: series and parallel formulas hold within the meters' scatter, 1.8 % (gradient ${k.toFixed(3)})`, Math.abs(k - 1) < 0.018); return k.toFixed(3);
  } },
};

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  for (const phone of process.env.E2E_PHONE === '1' ? [true] : process.env.E2E_PHONE === 'both' ? [false, true] : [false]) {
    for (const [id, flow] of Object.entries(FLOWS)) {
      if (only.length && !only.includes(id)) continue;
      const tag = `${phone ? 'phone' : 'desktop'} ${id}`;
      // PL-05 runs on the 3D stage, which shows a reading only when its animated run reaches the second
      // gate. With reduced motion it shows each reading at once, so these data-flow checks need not wait
      // for runs (physicslab-stage.cjs covers the animated runs). The other practicals run as before.
      const h = await open(b, phone, 'PhysicsLab', id === 'PL-05' ? { reducedMotion: 'reduce' } : {});
      await enter(h, flow.card);
      expect(`${tag}: 3D apparatus rendered or honest fallback`, (await h.p.locator('.cl-viewport canvas').count()) > 0 || (await h.p.locator('.cl-fallback').count()) > 0);
      let value;
      try { value = await flow.run(h); } catch (e) { expect(`${tag}: flow ran (${e.message}; last notice: ${await lastToast(h)})`, false); await h.ctx.close(); continue; }
      if (SHOTS) await h.p.screenshot({ path: `${SHOTS}/${id}-${phone ? 'phone' : 'desktop'}-lab.png` });
      await h.tab(/Notebook/);
      expect(`${tag}: graph plots the recorded points with a calculated best-fit line`, (await h.panel.locator('.cl-graph circle').count()) >= 4 && (await h.panel.locator('.cl-graph line.fit').count()) === 1);
      await h.axe('lab with notebook', tag);
      await report(h, tag, flow.label, value, `${id}-${phone ? 'phone' : 'desktop'}`);
      expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n'));
      await h.ctx.close();
    }
  }
  await b.close();
  if (state.failed) { console.log(state.failed + ' failed'); process.exit(1); }
  console.log('all PhysicsLab PL-05 to PL-11 e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
