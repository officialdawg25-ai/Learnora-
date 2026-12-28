// ChemLab rotate-to-inspect (Phase 2), through the real UI with mocked Supabase, at desktop or phone size
// (E2E_PHONE=1). Inspects a thermometer, a stock bottle and a beaker: the 3D model renders and turns
// (the picture changes), keyboard and buttons work, the facts come from the equipment pack, and
// inspecting sends no engine action (the saved attempt is unchanged).
// Build with VITE_SUPABASE_URL=https://e2etest.supabase.co, serve dist on :4173. E2E_SHOTS=dir saves screenshots.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
const SHOTS = process.env.E2E_SHOTS || '';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
const AXE = require.resolve('axe-core/axe.min.js');
const calls = { start: 0, submit: [] };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const phone = process.env.E2E_PHONE === '1';
  const p = await b.newPage(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true } : { viewport: { width: 1280, height: 900 } });
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(([s]) => { localStorage.setItem('sb-e2etest-auth-token', JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session]);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    if (path.endsWith('/functions/v1/chemlab-attempt')) {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.action === 'start') { calls.start++; return j({ attempt_id: '33333333-3333-4333-8333-333333333333', seed: body.client_seed }); }
      if (body.action === 'submit') { calls.submit.push(body); return j({ status: 'verified', reason: null }); }
    }
    const one = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return j(one ? null : []);
  });
  const shot = async (name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${phone ? 'phone' : 'desktop'}-${name}.png` }); };
  const axe = async (label) => {
    await p.addScriptTag({ path: AXE });
    const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.flatMap((x) => x.nodes.map((n) => `${x.id}: ${n.target.join(' ')}`)));
    expect(`accessibility (WCAG 2 AA): ${label}`, v.length === 0); if (v.length) console.log('  ' + v.slice(0, 10).join('\n  '));
  };


  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(500); }
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(1000);
  await p.getByRole('button', { name: /Heating curve of water/ }).first().click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForSelector('.cl-lab', { timeout: 20000 }); await p.waitForTimeout(3000);
  const panel = p.locator('.cl-panel');
  const goTo = async (re) => { const sel = panel.locator('select').first(); const v = await sel.locator('option').filter({ hasText: re }).first().getAttribute('value'); await sel.selectOption(v); await p.waitForTimeout(250); };
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(150); };
  const saved = () => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('learnora-chemlab', 1); r.onsuccess = () => { const t = r.result.transaction('attempts', 'readonly').objectStore('attempts').getAll(); t.onsuccess = () => { res(t.result.map((a) => a.actions.length)); r.result.close(); }; }; r.onerror = () => res([]); }));
  await goTo(/goggles/i); await act(/Put on/); await p.waitForTimeout(400);
  const before = JSON.stringify(await saved());
  expect('one real action is saved before inspecting', before === '[1]');
  const view = p.locator('.cl-inspect-view');
  const picture = async () => (await view.screenshot()).toString('base64');
  for (const [re, fact] of [[/Thermometer/, /Reads temperature to/], [/Beaker, 250/, /Holds up to about \d+ mL \(to the brim\)/], [/Distilled water|ice/i, /Contains/]]) {
    await goTo(re);
    const btn = panel.getByRole('button', { name: /^Inspect .*turn it to look closely/ });
    await btn.click(); await p.waitForSelector('.cl-inspect'); await p.waitForTimeout(1500);
    const title = await p.locator('#cl-inspect-title').innerText();
    expect(`${title}: the item's 3D model is drawn`, (await view.locator('canvas').count()) === 1);
    const facts = await p.locator('.cl-inspect-facts').innerText();
    expect(`${title}: facts come from the equipment pack (${facts.split('\n')[1] ?? facts.split('\n')[0]})`, fact.test(facts));
    const a = await picture(); const s0 = await p.locator('.cl-inspect [aria-live]').innerText();
    for (let k = 0; k < 3; k++) await p.keyboard.press('ArrowRight');
    await p.waitForTimeout(300); const s1 = await p.locator('.cl-inspect [aria-live]').innerText(); const b2 = await picture();
    const yaw = (s) => Number(s.match(/Turned (\d+)°/)?.[1]);
    expect(`${title}: arrow keys turn it 45° and the picture changes (${yaw(s0)}° → ${yaw(s1)}°)`, (yaw(s1) - yaw(s0) + 360) % 360 === 45 && a !== b2);
    await p.getByRole('button', { name: 'Tilt down' }).click(); await p.getByRole('button', { name: 'Closer' }).click(); await p.waitForTimeout(300);
    expect(`${title}: buttons tilt and zoom it`, /tilted 26°/.test(await p.locator('.cl-inspect [aria-live]').innerText()) && /zoom 0\.83×/.test(await p.locator('.cl-inspect [aria-live]').innerText()));
    // Drag to turn.
    const box = await view.boundingBox(); await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await p.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(200);
    expect(`${title}: dragging turns it`, yaw(await p.locator('.cl-inspect [aria-live]').innerText()) !== yaw(s1));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/${phone ? 'phone' : 'desktop'}-inspect-${title.replace(/\W+/g, '-').toLowerCase()}.png` });
    await axe(`inspect dialog: ${title}`);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    expect(`${title}: Escape closes it`, (await p.locator('.cl-inspect').count()) === 0);
  }
  expect('inspecting sent no engine action (saved attempt unchanged)', JSON.stringify(await saved()) === before);
  expect('no page errors', errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all ChemLab inspect e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
