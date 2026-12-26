// Heating curve of water (CL-04), complete vertical slice, through the real UI with mocked Supabase:
// goggles → beaker on the hotplate → ice → thermometer → stopwatch and heat → readings every 30 s
// (Wait 30 s, stir, read, one-tap record) → the graph from recorded data → a submitted, verified report.
// Every temperature comes from the engine's thermal model; the test checks the physics shows through.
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
  expect('3D view rendered or an honest fallback shown', (await p.locator('.cl-viewport canvas').count()) > 0 || (await p.locator('.cl-fallback').count()) > 0);

  const panel = p.locator('.cl-panel');
  const goTo = async (re) => { const sel = panel.locator('select').first(); const v = await sel.locator('option').filter({ hasText: re }).first().getAttribute('value'); await sel.selectOption(v); await p.waitForTimeout(150); };
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(150); };
  const amount = async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(150); };
  const putBack = async () => { await panel.locator('select').nth(1).selectOption('storage'); await p.waitForTimeout(150); };

  await goTo(/goggles/i); await act(/Put on/);
  await goTo(/Beaker, 250/); await act(/Pick up/); await goTo(/Hotplate/); await act(/beaker|Stand|on the hotplate/i);
  await goTo(/ice/i); await act(/Pick up/); await goTo(/Beaker, 250/); await act(/Scoop crushed ice/); await amount(100); await putBack();
  await goTo(/Thermometer/); await act(/Pick up/); await goTo(/Beaker, 250/); await act(/thermometer|Fit/i);
  await goTo(/Thermometer/); await shot('1-assembled');
  await act(/Check my apparatus/);
  expect('apparatus check runs on the assembled set-up', (await panel.locator('.cl-findings').count()) === 1);

  // Starting reading, then stopwatch and heat.
  await goTo(/Thermometer/); await act(/Read the thermometer/);
  const quick = panel.locator('.cl-quick');
  expect('quick record offers the reading just taken', await quick.count() === 1 && /°C/.test(await quick.innerText()));
  expect('quick record proposes the 0 s slot', /Temperature at 0 s/.test(await quick.locator('select').evaluate((s) => s.options[s.selectedIndex].text)));
  await quick.getByRole('button', { name: /Record as/ }).click(); await p.waitForTimeout(200);
  await goTo(/Stopwatch/); await act(/Start/);
  await goTo(/Hotplate/); await act(/hotplate dial/); await amount(6);

  const temps = []; let maxToasts = 0;
  for (let k = 1; k <= 16; k++) {
    await act(/^\d*\s*Wait 30 s$/);
    await goTo(/Beaker, 250/); await act(/Stir/);
    await goTo(/Thermometer/); await act(/Read the thermometer/);
    const v = Number((await quick.locator('b').innerText()).replace(/[^\d.-]/g, ''));
    const slot = await quick.locator('select').evaluate((s) => s.options[s.selectedIndex].text);
    expect(`reading ${k} proposed for ${k * 30} s`, slot === `Temperature at ${k * 30} s`);
    temps.push(v); maxToasts = Math.max(maxToasts, await p.locator('.cl-toast').count());
    await quick.getByRole('button', { name: /Record as/ }).click(); await p.waitForTimeout(150);
    if (k === 6) await shot('2-heating');
  }
  console.log('  temperatures (°C):', temps.join(', '));
  expect(`at most ${phone ? 2 : 4} notices over the 3D view at once`, maxToasts <= (phone ? 2 : 4));
  expect('melting plateau at 0 °C at the start', temps[0] === 0 && temps[1] === 0);
  expect('temperature never falls while heating', temps.every((t, i) => i === 0 || t >= temps[i - 1] - 0.5));
  expect('the water reaches and holds the boiling point', temps.filter((t) => t >= 99.5).length >= 2);
  expect('readings are to 0.5 °C', temps.every((t) => Math.abs(t * 2 - Math.round(t * 2)) < 1e-9));

  await goTo(/Hotplate/); await act(/hotplate dial/); await amount(0);
  await panel.getByRole('tab', { name: /Notebook/ }).click(); await p.waitForTimeout(300);
  const pts = await panel.locator('.cl-graph circle').count();
  expect('graph plots exactly the 17 recorded readings', pts === 17);
  expect('graph axes are labelled with units', /Time \(s\)/.test(await panel.locator('.cl-graph svg').textContent()) && /Temperature \(°C\)/.test(await panel.locator('.cl-graph svg').textContent()));
  expect('long time series is collapsed to recorded slots plus the next ones', (await panel.locator('.cl-record').count()) < 25 && (await panel.getByRole('button', { name: /Show all time slots/ }).count()) === 1);
  await panel.locator('.cl-graph').scrollIntoViewIfNeeded(); await shot('3-notebook-graph');
  await axe('laboratory with notebook graph');

  await panel.getByRole('tab', { name: /Guide/ }).click(); await p.waitForTimeout(200);
  const stepState = await panel.locator('.cl-steps li').evaluateAll((ls) => ls.map((l) => (l.className || 'open') + ': ' + l.querySelector('strong')?.textContent));
  expect('guide ticks off every step', stepState.every((x) => x.startsWith('done')));
  if (!stepState.every((x) => x.startsWith('done'))) console.log('  ' + stepState.join('\n  '));
  await panel.getByRole('tab', { name: /Actions/ }).click();
  await p.getByRole('button', { name: 'Write up results' }).click(); await p.waitForTimeout(600);
  expect('report shows the heating curve', (await p.locator('.cl-report .cl-graph circle').count()) === 17);
  const bp = Math.max(...temps);
  await p.getByLabel(/Melting point from your data/).fill('0');
  await p.getByLabel(/Boiling point from your data/).fill(String(bp));
  await p.locator('.cl-conclusion').fill('The temperature stayed at 0 °C while the ice melted and at about 100 °C while the water boiled: the energy supplied changed the state instead of raising the temperature.');
  await p.getByRole('button', { name: 'Submit report' }).click();
  await p.waitForSelector('.cl-sync.verified', { timeout: 15000 }).catch(() => {});
  const report = await p.innerText('main');
  expect('server replay requested with the action log', calls.submit.length === 1 && calls.submit[0].actions.length > 60);
  expect('melting and boiling points checked against the learner data', (report.match(/Correct from your data/g) || []).length === 2);
  await shot('4-report');
  await axe('report with graph');
  expect('no page errors', errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all heating-curve e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
