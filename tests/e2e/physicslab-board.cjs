// PL-18 to PL-20 through the real screens, desktop and phone: parts placed by tapping holes on the picture, on
// the 3D board and by name; meters set by their selectors; a fault repaired; the oscilloscope read.
const { chromium } = require('playwright');
const { open, enter, report, expect, state, SHOTS } = require('./lib/physicslab-ui.cjs');
const only = process.env.E2E_ONLY, nums = (t) => (t.match(/-?\d+(\.\d+)?/g) || []).map(Number);
const RAIL = { 'T+': 0.7, 'T-': 1.7, 'B+': 14.7, 'B-': 15.7 };
const at = (h) => { const c = /^c(\d+)([a-j])$/.exec(h); if (!c) return [Number(h.slice(2)), RAIL[h.slice(0, 2)]]; const r = 'abcdefghij'.indexOf(c[2]); return [Number(c[1]), r < 5 ? 3.2 + r : 9.2 + r - 5]; };
const set = async (h, re, v) => { await h.act(re); await h.amount(v); };
async function place(h, part, a, b) {
  const B = h.panel.locator('.bb'), svg = B.locator('.bb-board'); await B.locator('.bb-kit button', { hasText: part }).click();
  for (const q of [a, b]) { await svg.scrollIntoViewIfNeeded(); const r = await svg.boundingBox(), [x, y] = at(q); await svg.click({ position: { x: (x / 15) * r.width, y: (y / 16.4) * r.height } }); }
  if (part === 'Wire') await B.locator('.bb-kit button', { hasText: part }).click();
}
const mode = (h, k, name) => h.panel.getByRole('radiogroup', { name: `Meter ${k} selector` }).getByRole('radio', { name, exact: true }).click();
const clear = (h) => h.panel.getByRole('button', { name: 'Clear the board' }).click();
const shot = async (h, name) => { if (!SHOTS) return; await h.p.waitForTimeout(900); await h.p.locator('.cl-viewport').screenshot({ path: `${SHOTS}/${name}-bench.png` }); await h.panel.screenshot({ path: `${SHOTS}/${name}-panel.png` }); };
const LABS = {
  'PL-18': { card: /Breadboard circuits/, label: /Lamp’s resistance/, go: async (h, tag, name) => {
    await place(h, 'Meter 1', 'c2a', 'c2e'); await mode(h, 1, 'Continuity'); expect(`${tag}: one column is one strip`, /BEEP/.test(await h.panel.locator('.bb-meter output').first().innerText())); await h.act(/Read the meters/); await clear(h);
    await place(h, 'R1', 'c2a', 'c6a'); await place(h, 'Meter 1', 'c2b', 'c6b'); await mode(h, 1, 'Resistance'); await h.act(/Read the meters/); const R1 = nums(await h.panel.locator('.bb-meter output').first().innerText())[0]; expect(`${tag}: R1 reads ${R1} Ω on its own`, R1 > 94 && R1 < 106); await clear(h);
    await place(h, 'Battery', 'T+1', 'T-1'); await place(h, 'Wire', 'T+2', 'c2a'); await place(h, 'Switch', 'c2b', 'c4b'); await place(h, 'Rheostat', 'c4a', 'c7a'); await place(h, 'Lamp', 'c7b', 'c10b'); await place(h, 'Meter 2', 'c10a', 'T-10'); await mode(h, 2, 'Current, up to 200 mA'); await place(h, 'Meter 1', 'c7d', 'c10d'); await mode(h, 1, 'Voltage'); await h.act(/Close the switch/);
    expect(`${tag}: the diagram is the circuit on the board`, /switch, then rheostat, then \(lamp in parallel with M1\), then M2/.test(await h.panel.locator('.ck-diagram').getAttribute('aria-label')));
    await h.panel.getByRole('button', { name: /^Electrons/ }).click(); await h.p.waitForTimeout(200); expect(`${tag}: electrons are drawn while current flows`, (await h.panel.locator('.bb-e').count()) > 5); await h.panel.getByRole('button', { name: 'Metal strips' }).click(); expect(`${tag}: strips are drawn`, (await h.panel.locator('.bb-strip').count()) === 32);
    const pts = []; for (const n of [1, 2, 3, 4]) { await set(h, /Change the number of cells/, n); for (const o of [100, 0]) { await set(h, /Slide the rheostat/, o); await h.act(/Read the meters/); pts.push(nums(await h.quick())); } }
    await shot(h, name); await h.axe('breadboard', tag); const [v, i] = pts.reduce((a, q) => (q[0] > a[0] ? q : a));
    await h.act(/Give me a faulty circuit/); await shot(h, `${name}-fault`); for (const p of ['Jumper wire 1', 'Jumper wire 2', 'Switch', 'Resistor R1', 'Lamp']) { const b = h.panel.locator('.bb-find').getByRole('button', { name: p }); if (await b.count()) await b.click(); } expect(`${tag}: naming the broken part mends the circuit`, (await h.panel.locator('.bb-find').count()) === 0);
    return (v / i) * 1000; } },
  'PL-19': { card: /internal resistance of a battery/, label: /Internal resistance r/, go: async (h, tag, name) => {
    // One part is placed with the form, one by tapping the 3D board.
    const L = h.panel.locator('.bb-list'); await L.locator('summary').click(); await L.locator('form button').click(); expect(`${tag}: a part placed by name`, (await h.panel.locator('[data-piece=battery]').count()) === 1);
    await h.panel.locator('.bb-kit button', { hasText: 'Switch' }).click(); const pt = async (q) => h.p.evaluate((k) => document.querySelector('.cl-viewport').stage?.holePoint?.(k) ?? null, q); let hand3d = false;
    if (await pt('c2b')) { for (const q of ['c2b', 'c4b']) { await h.p.locator('.cl-viewport').scrollIntoViewIfNeeded(); const r = await pt(q); await h.p.mouse.click(r.x, r.y); await h.p.waitForTimeout(250); } hand3d = (await h.panel.locator('[data-piece=switch]').count()) === 1; expect(`${tag}: the switch placed by tapping two holes of the 3D board`, hand3d); }
    if (!hand3d) { await h.panel.locator('.bb-kit button', { hasText: 'Switch' }).click(); await place(h, 'Switch', 'c2b', 'c4b'); }
    await place(h, 'Wire', 'T+2', 'c2a'); await place(h, 'Rheostat', 'c4a', 'c7a'); await place(h, 'Meter 2', 'c7b', 'T-7'); await mode(h, 2, 'Current, up to 200 mA'); await place(h, 'Meter 1', 'T+14', 'T-14'); await mode(h, 1, 'Voltage'); await h.act(/Close the switch/);
    const pts = []; for (const o of [100, 80, 65, 50, 40, 30]) { await set(h, /Slide the rheostat/, o); await h.act(/Read the meters/); const [V, I] = nums(await h.quick()); pts.push([I / 1000, V]); } await shot(h, name); await h.act(/Open the switch/);
    const n = pts.length, mx = pts.reduce((a, q) => a + q[0], 0) / n, my = pts.reduce((a, q) => a + q[1], 0) / n; return -pts.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / pts.reduce((a, q) => a + (q[0] - mx) ** 2, 0); } },
  'PL-20': { card: /The oscilloscope/, label: /Gradient of your graph/, go: async (h, tag, name) => {
    await h.act(/Measure the wave’s height/); const pts = [], want = [[50, 10], [100, 5], [200, 2], [500, 1], [1000, 0.5]];
    for (const [hz, ms] of want) { await set(h, /generator’s frequency/, hz); for (let i = 0; i < 9; i++) { const now = nums(await h.panel.locator('.sc-screen + p').innerText())[0]; if (now === ms) break; await h.act(now > ms ? /Time base: down/ : /Time base: up/); } await h.act(/Measure across/); const [f, d, b, k] = nums(await h.quick()); pts.push([1 / f, (d * b) / k / 1000]); }
    await shot(h, name); await h.axe('oscilloscope', tag); return pts.reduce((a, q) => a + q[0] * q[1], 0) / pts.reduce((a, q) => a + q[0] ** 2, 0); } },
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (const id of Object.keys(LABS)) { if (only && only !== id) continue; for (const phone of process.env.E2E_PHONE ? [true] : process.env.E2E_DESKTOP ? [false] : [false, true]) { const tag = `${phone ? 'phone' : 'desktop'} ${id}`, name = `${id}-${phone ? 'phone' : 'desktop'}`;
    try { const h = await open(b, phone); await enter(h, LABS[id].card); await h.p.locator('.cl-viewport canvas').waitFor({ timeout: 60000 }).catch(() => undefined); const v = await LABS[id].go(h, tag, name); console.log(`  answer from the screen: ${v}`); await report(h, tag, LABS[id].label, v.toFixed(4), name); expect(`${tag}: no page errors`, h.errors.length === 0); if (h.errors.length) console.log(h.errors.join('\n')); await h.ctx.close(); }
    catch (e) { console.log(`FAIL ${tag}: ${e.message}`); state.failed = true; } } }
  await b.close(); process.exit(state.failed ? 1 : 0);
})();
