// Drag and drop in the ChemLab 3D view, with a real mouse (desktop) and real touch events (phone).
// Item positions come from a read-only probe; on desktop the hover label confirms the lab sees the
// same item under the pointer. Checks: dragging the 250 mL beaker onto the hotplate stands it there through the
// engine; dragging the thermometer onto the beaker fits it; a drop on empty floor changes nothing;
// and every resulting action is in the attempt's action log (so it is replayable and verifiable).
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };

async function run(b, phone) {
  const tag = phone ? 'phone' : 'desktop';
  const ctx = await b.newContext(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  // E2E_CPU_SLOWDOWN=4 emulates a slow machine (as on CI runners), which changes how many frames a camera turn takes.
  if (process.env.E2E_CPU_SLOWDOWN) { const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.E2E_CPU_SLOWDOWN) }); }
  await p.addInitScript(([s]) => { localStorage.setItem('sb-e2etest-auth-token', JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session]);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    if (path.endsWith('/functions/v1/chemlab-attempt')) return j({ attempt_id: '33333333-3333-4333-8333-333333333333', seed: 1 });
    return j(route.request().headers()['accept']?.includes('vnd.pgrst.object') ? null : []);
  });
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: /Heating curve of water/ }).first().click(); await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForSelector('.cl-lab'); await p.waitForTimeout(3000);
  const canvas = p.locator('.cl-viewport canvas');
  if (!(await canvas.count())) { expect(`${tag}: 3D view available for dragging`, false); await ctx.close(); return; }
  const box = await canvas.boundingBox();
  const panel = p.locator('.cl-panel');
  const goTo = async (re) => { const sel = panel.locator('select').first(); await sel.selectOption(await sel.locator('option').filter({ hasText: re }).first().getAttribute('value')); await p.waitForTimeout(900); };
  const aim = async () => (await p.locator('.cl-aim b').textContent().catch(() => '')) || '';

  // Where an item is on screen (read-only probe on the canvas); the press, drag and release that
  // follow are real mouse or touch input, and the label check confirms the lab sees the same item.
  async function find(id, re) {
    await p.waitForFunction(() => document.querySelector('.cl-viewport canvas')?.labProbe?.settled(), null, { timeout: 20000, polling: 100 }).catch(() => {});
    const pt = await canvas.evaluate((el, id) => el.labProbe?.screenPoint(id) ?? null, id);
    if (!pt) return null;
    const at = { x: box.x + pt.x, y: box.y + pt.y };
    if (pt.x < 4 || pt.y < 4 || pt.x > box.width - 4 || pt.y > box.height - 4) { console.log('  ' + id + ' is off screen at ' + JSON.stringify(pt)); return null; }
    if (!phone) { await p.mouse.move(at.x, at.y); await p.waitForTimeout(1200); if (!re.test(await aim())) { console.error('  label at ' + id + ': ' + (await aim())); return null; } }
    return at;
  }
  // Touch drag through the Chrome DevTools protocol (real touchstart/move/end on the canvas).
  const cdp = phone ? await ctx.newCDPSession(p) : null;
  async function drag(from, to) {
    if (!phone) { await p.mouse.move(from.x, from.y); await p.mouse.down(); for (let k = 1; k <= 12; k++) { await p.mouse.move(from.x + (to.x - from.x) * k / 12, from.y + (to.y - from.y) * k / 12); await p.waitForTimeout(30); } await p.mouse.up(); }
    else {
      const pt = (x, y) => [{ x, y, id: 7 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(from.x, from.y) });
      for (let k = 1; k <= 12; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(from.x + (to.x - from.x) * k / 12, from.y + (to.y - from.y) * k / 12) }); await p.waitForTimeout(30); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await p.waitForTimeout(600);
  }
  const location = (id) => p.evaluate(async (id) => new Promise((res) => {
    const r = indexedDB.open('learnora-chemlab'); r.onsuccess = () => { const g = r.result.transaction('attempts').objectStore('attempts').getAll(); g.onsuccess = () => { const a = g.result.find((x) => x.experimentId === 'CL-04'); res(a ? (id === '*' ? a.actions : a.actions.filter((x) => JSON.stringify(x).includes(id))) : []); }; };
  }), id);

  // The beaker and thermometer start in the cupboard: set them on the bench next to the hotplate first.
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(200); };
  const putAt = async (slot) => { await panel.locator('select').nth(1).selectOption(slot); await p.waitForTimeout(300); };
  await goTo(/Beaker, 250/); await act(/Pick up/); await putAt('B5');
  // Beaker onto hotplate. Look at the hotplate so both are in view.
  await goTo(/Hotplate/);
  const hot = await find('hotplate-1', /^Hotplate/);
  const beaker = await find('beaker-3', /^Beaker, 250/);
  expect(`${tag}: hotplate and beaker on screen`, !!hot && !!beaker);
  if (hot && beaker) {
    await drag(beaker, hot);
    const log = await location('*'); const last2 = JSON.stringify(log.slice(-2));
    expect(`${tag}: drag beaker → hotplate recorded as take + attach`, last2 === JSON.stringify([{ type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' }]));
    if (last2 !== JSON.stringify([{ type: 'take', instance: 'beaker-3' }, { type: 'attach', target: 'hotplate-1' }])) console.log('  log: ' + JSON.stringify(log));
    expect(`${tag}: hands are empty again after placing`, /Hands empty/.test(await p.innerText('.cl-lab')));
  }
  // A drop onto empty space does nothing. The thermometer goes where the beaker was, beside the hotplate.
  await goTo(/Thermometer/); await act(/Pick up/); await putAt('B5');
  { const log = await location('*'); const tail = JSON.stringify(log.slice(-2)); const want = JSON.stringify([{ type: 'take', instance: 'thermo-1' }, { type: 'put', slot: 'B5' }]);
    expect(`${tag}: "Go to item" choice is not replaced by the resting mouse (thermometer picked up and put down)`, tail === want); if (tail !== want) console.log('  log: ' + JSON.stringify(log)); }
  await goTo(/Hotplate/);
  const thermo = await find('thermo-1', /^Thermometer/);
  if (thermo) {
    const before = (await location('*')).length;
    await drag(thermo, { x: box.x + box.width * 0.5, y: box.y + 8 });
    expect(`${tag}: drop on nothing leaves the log unchanged`, (await location('*')).length === before);
    // Thermometer into the beaker (now on the hotplate).
    await goTo(/Hotplate/);
    const bk = await find('beaker-3', /^Beaker, 250/);
    const th = await find('thermo-1', /^Thermometer/);
    if (bk && th) { await drag(th, bk); const log = await location('*'); expect(`${tag}: drag thermometer → beaker fits it`, JSON.stringify(log.slice(-2)) === JSON.stringify([{ type: 'take', instance: 'thermo-1' }, { type: 'attach', target: 'beaker-3' }])); }
    else expect(`${tag}: found the thermometer and beaker by pointing`, false);
  } else expect(`${tag}: found the thermometer by pointing`, false);
  expect(`${tag}: no page errors`, errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await run(b, false); await run(b, true);
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all drag-and-drop e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
