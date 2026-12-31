// The motion practicals PL-12 to PL-17 through the real screens, on a desktop and a phone: launch, watch the
// run in the motion viewer (pause, step, slow motion, arrows), predict, record, write up. The test works out
// each answer from the numbers on the screen, not from the app's own calculation.
const { chromium } = require('playwright');
const { open, enter, report, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const only = process.env.E2E_ONLY, neg = (t) => Number(String(t).replace('−', '-'));
const nums = (t) => (t.match(/[−-]?\d+(\.\d+)?/g) || []).map(neg);
const slope = (p) => p.reduce((a, q) => a + q[0] * q[1], 0) / p.reduce((a, q) => a + q[0] * q[0], 0);
const line = (p) => { const n = p.length, mx = p.reduce((a, q) => a + q[0], 0) / n, my = p.reduce((a, q) => a + q[1], 0) / n; return p.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / p.reduce((a, q) => a + (q[0] - mx) ** 2, 0); };
const rad = Math.PI / 180;
const set = async (h, re, v) => { await h.act(re); await h.amount(v); };
const predict = async (h, a, b) => { const f = h.panel.locator('.mv-predict'), i = f.locator('input'); await i.nth(0).fill(String(a)); if (b !== undefined) await i.nth(1).fill(String(b)); await f.getByRole('button', { name: 'Save my prediction' }).click(); };
const LABS = {
  'PL-12': { card: /Projectile motion/, label: /g from your graph/, go: async (h) => { const pts = []; const run = async (deg) => { await set(h, /Set the launch angle/, deg); await h.act(/Launch the ball/); const [v, th, , R] = nums(await h.quick()); pts.push([v * v * Math.sin(2 * th * rad), R]); }; for (const d of [30, 45, 60]) await run(d); await set(h, /Set the launch speed/, 4); for (const d of [30, 45, 60]) await run(d); await h.act(/Load the table-tennis ball/); await h.act(/Launch the ball/); return (1 / slope(pts)).toFixed(3); } },
  'PL-13': { card: /Vertical projectile motion/, label: /g from your graph/, go: async (h) => { const pts = []; for (const k of [1, 2, 4, 5, 6]) { await set(h, /Set the launch speed/, k); await h.act(/Launch the ball/); const [v, , H] = nums(await h.quick()); pts.push([v * v, H]); } return (1 / (2 * slope(pts))).toFixed(3); } },
  'PL-14': { card: /Newton’s first law/, label: /Gradient for full air/, go: async (h) => { const pts = [], push = async (k, keep) => { await set(h, /Push the glider/, k); const n = nums(await h.quick()); if (keep) pts.push([n[2], n[4]]); }; await set(h, /Push the glider/, 3); for (const [a, k] of [[2, 5], [3, 4], [3, 5]]) { await set(h, /Set the blower/, a); await push(k); } await set(h, /Set the blower/, 5); for (const k of [1, 2, 3, 4, 5]) await push(k, true); return slope(pts).toFixed(4); } },
  'PL-15': { card: /Newton’s third law/, label: /Gradient of your graph/, go: async (h) => { const pts = [], go = async (k) => { await set(h, /and let go/, k); pts.push(nums(await h.quick())); }; await go(1); await go(5); await h.act(/Change to the elastic band/); await go(3); for (let i = 0; i < 3; i++) await h.act(/Put a 250 g block on trolley B/); await go(2); await go(4); return slope(pts).toFixed(4); } },
  'PL-16': { card: /Collisions: elastic/, label: /Gradient of p after/, go: async (h) => { const pts = [], go = async (k) => { await set(h, /Launch glider A/, k); const [mA, mB, uA, uB, vA, vB] = nums(await h.quick()); pts.push([mA * uA + mB * uB, mA * vA + mB * vB]); }; const w = async () => { await h.act(/Weigh glider A/); await h.act(/Weigh glider B/); }; await w(); await predict(h, 0, 0.36); await go(3); await predict(h, 0, '0,6'); await go(5); await h.act(/Fit Velcro pads/); await go(4); await set(h, /Choose how glider B moves/, -3); await go(5); await h.act(/Fit spring bumpers/); await h.act(/Add a 50 g mass to glider A/); await w(); await go(5); return slope(pts).toFixed(4); } },
  'PL-17': { card: /The Doppler effect/, label: /Speed of sound from your graph/, go: async (h) => { const pts = [], go = async (still) => { await h.act(/Start the pass/); const n = nums(await h.quick()); if (still) pts.push([n[0], 800 / n[1]], [n[2], 800 / n[3]]); }; for (const v of [20, 30, 45, 70]) { await set(h, /Set the siren’s speed/, v); await go(true); } await set(h, /Set the listener moving/, 10); await go(false); return (-1 / line(pts)).toFixed(1); } },
};
async function viewer(h, tag) {
  const mv = h.panel.locator('.mv'), t = async () => Number((await mv.locator('.mv-bar output').innerText()).replace(' s', '')), facts = () => mv.locator('.mv-facts').innerText();
  await mv.waitFor(); const end = mv.locator('.mv-row').first().locator('button'); const stops = await mv.locator('.mv-row').first().locator(':scope > button').allInnerTexts();
  expect(`${tag}: the viewer offers its moments (${stops.join(', ')})`, stops.length >= 2);
  await end.nth(0).click(); const a = await facts(); await end.nth(stops.length - 1).click(); const T = await t(); const b = await facts(); expect(`${tag}: stepping to the end changes the picture and its numbers`, T > 0.05 && a !== b);
  await mv.getByRole('button', { name: '¼×' }).click(); await mv.getByRole('button', { name: 'Play the run' }).click(); await h.p.waitForTimeout(350); if (await mv.getByRole('button', { name: 'Pause' }).count()) await mv.getByRole('button', { name: 'Pause' }).click(); await mv.getByRole('button', { name: 'Play the run' }).waitFor(); let p = await t(); for (let k = 0; k < 20; k++) { await h.p.waitForTimeout(150); const n = await t(); if (n === p) break; p = n; } await h.p.waitForTimeout(300); const q = await t(); expect(`${tag}: playing moves on and pausing holds it (${p} of ${T} s)`, p > 0 && q === p);
  const arrows = mv.getByRole('group', { name: 'Arrows shown' }).locator('button'); await end.nth(Math.min(1, stops.length - 1)).click(); const n = await mv.locator('.mv-pic g line').count(); if (await arrows.count()) { for (let i = 0; i < await arrows.count(); i++) await arrows.nth(i).click(); expect(`${tag}: arrows can be hidden and shown`, (await mv.locator('.mv-pic g line').count()) === 0); for (let i = 0; i < await arrows.count(); i++) await arrows.nth(i).click(); expect(`${tag}: ${n} arrows drawn again`, (await mv.locator('.mv-pic g line').count()) === n); }
  return mv;
}
async function lab(b, id, phone) {
  const L = LABS[id], tag = `${phone ? 'phone' : 'desktop'} ${id}`, h = await open(b, phone); await enter(h, L.card);
  expect(`${tag}: 3D bench rendered or honest fallback`, (await h.p.locator('.cl-viewport canvas').count()) > 0 || (await h.p.locator('.cl-fallback').count()) > 0);
  const v = await L.go(h), mv = await viewer(h, tag); console.log(`  answer from the screen: ${v}`);
  if (id === 'PL-13') { await mv.getByRole('button', { name: 'Top', exact: true }).click(); const f = await mv.innerText(); expect(`${tag}: at the top v is 0 and a is still −9.81 m/s²`, /Velocity\s*0\.00 m\/s/.test(f) && /Acceleration\s*−9\.8\d m\/s²/.test(f) && /still 9\.8 m\/s² downwards/.test(f)); }
  if (id === 'PL-12') { await mv.getByRole('button', { name: 'Top', exact: true }).click(); expect(`${tag}: at the top v_y is 0`, /v_?\s*y\s*−?0\.00 m\/s/.test(await mv.innerText())); }
  if (id === 'PL-14' || id === 'PL-15') expect(`${tag}: free-body diagram names every force`, (await h.panel.locator('.mv-fbd li').count()) >= (id === 'PL-15' ? 6 : 2));
  if (id === 'PL-17') { await mv.getByRole('button', { name: 'Turn the sound on' }).click(); await mv.getByRole('button', { name: 'Play the run' }).click(); await h.p.waitForTimeout(400); expect(`${tag}: sound can be turned on, and wavefronts are drawn`, (await mv.getByRole('button', { name: 'Sound on' }).count()) === 1 && (await mv.locator('.mv-ring').count()) > 5); await mv.getByRole('button', { name: 'Sound on' }).click(); }
  if (SHOTS) { await mv.locator('.mv-row button').nth(1).click(); await h.p.waitForTimeout(500); await h.p.locator('.cl-viewport').screenshot({ path: `${SHOTS}/${id}-${phone ? 'phone' : 'desktop'}-bench.png` }); await mv.screenshot({ path: `${SHOTS}/${id}-${phone ? 'phone' : 'desktop'}-viewer.png` }); if (await h.panel.locator('.mv-fbd').count()) await h.panel.locator('.mv-fbd').screenshot({ path: `${SHOTS}/${id}-${phone ? 'phone' : 'desktop'}-forces.png` }); }
  await h.axe('motion viewer', tag); await report(h, tag, L.label, v, `${id}-${phone ? 'phone' : 'desktop'}`);
  expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n')); await h.ctx.close();
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const id of Object.keys(LABS)) { if (only && only !== id) continue; for (const phone of process.env.E2E_PHONE ? [true] : process.env.E2E_DESKTOP ? [false] : [false, true]) await lab(b, id, phone).catch((e) => { console.log(`FAIL ${id} ${phone ? 'phone' : 'desktop'} threw: ${e.message.slice(0, 400)}`); state.failed++; }); }
  await b.close(); process.exit(state.failed ? 1 : 0);
})();
