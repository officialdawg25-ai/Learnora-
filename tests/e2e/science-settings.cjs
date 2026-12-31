// Science Labs settings and access: the display-quality choice (shared by ChemLab and PhysicsLab),
// the Simplified laboratory (no 3D, same experiment), keyboard shortcuts, the safety acknowledgement
// and the real-world notice. Desktop, Supabase mocked.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
const AXE = require.resolve('axe-core/axe.min.js');
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(([s]) => { localStorage.setItem('sb-e2etest-auth-token', JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session]);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    return j(route.request().headers()['accept']?.includes('vnd.pgrst.object') ? null : []);
  });
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  await p.getByRole('button', { name: 'PhysicsLab', exact: true }).first().click(); await p.waitForTimeout(800);
  const sel = p.getByLabel('3D display on this device');
  expect('quality picker defaults to Automatic with a suggested profile', /^Automatic: High/.test(await sel.locator('option:checked').innerText()));
  await p.addScriptTag({ path: AXE });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.length);
  expect('PhysicsLab home with picker passes WCAG 2 AA', v === 0);
  await sel.selectOption('simple');
  expect('choice is stored on the device', (await p.evaluate(() => localStorage.getItem('learnora-lab-quality'))) === 'simple');

  // Simplified laboratory, driven by the keyboard only.
  await p.getByRole('button', { name: /Ohm’s law/ }).click(); await p.waitForTimeout(300);
  const enter = p.getByRole('button', { name: 'Enter the laboratory' });
  expect('entering waits for the safety acknowledgement', await enter.isDisabled());
  await p.getByLabel('I have read the safety points for this experiment.').check();
  expect('acknowledging enables entry', await enter.isEnabled());
  await enter.click(); await p.waitForSelector('.pl-lab'); await p.waitForTimeout(1500);
  expect('Simplified mode: no 3D canvas is created', (await p.locator('.cl-viewport canvas').count()) === 0);
  expect('Simplified mode says so, and that everything still works', /Simplified laboratory/.test(await p.locator('.cl-viewport').innerText()));
  const aim = () => p.locator('.cl-aim').innerText();
  await p.locator('body').click({ position: { x: 600, y: 300 } });
  await p.keyboard.press('2'); await p.waitForTimeout(150); // Switch on
  expect('key 2 runs the second action (switch on)', /switched on/.test(await aim()));
  await p.keyboard.press('3'); await p.waitForTimeout(150); if (/switched on/.test(await aim())) { await p.keyboard.press('2'); await p.waitForTimeout(150); }
  expect('a number key switches off again', /switched off/.test(await aim()));
  // A whole circuit without the 3D view or a pointer: each socket is a button, reached and pressed by key.
  const press = async (k) => { await p.locator(`[data-socket="${k}"]`).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(60); };
  for (const [a, c] of [['supply.+', 'switch.a'], ['switch.b', 'ammeter.+'], ['ammeter.-', 'R.a'], ['R.b', 'supply.-'], ['voltmeter.+', 'R.a'], ['voltmeter.-', 'R.b']]) { await press(a); await press(c); }
  expect('the circuit is wired by keyboard alone', /ammeter in series, voltmeter in parallel/.test(await aim()));
  expect('and its diagram says so', /switch, then ammeter, then \(resistor in parallel with voltmeter\)/.test(await p.locator('.ck-diagram').getAttribute('aria-label')));
  await p.keyboard.press('n'); await p.waitForTimeout(150);
  expect('N opens the Notebook', (await p.getByRole('tab', { name: /Notebook/ }).getAttribute('aria-selected')) === 'true');
  await p.keyboard.press('g'); await p.waitForTimeout(150);
  expect('G opens the Guide', (await p.getByRole('tab', { name: /Guide/ }).getAttribute('aria-selected')) === 'true');
  await p.keyboard.press('g'); await p.waitForTimeout(150);
  expect('G again returns to Actions', (await p.getByRole('tab', { name: /Actions/ }).getAttribute('aria-selected')) === 'true');
  await p.getByRole('button', { name: 'Exit' }).click(); await p.waitForTimeout(500);

  // The same choice applies to ChemLab.
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(800);
  expect('ChemLab home shows the same stored choice', (await p.getByLabel('3D display on this device').inputValue()) === 'simple');
  await p.locator('.cl-card').first().click(); await p.waitForTimeout(300);
  expect('ChemLab brief says a simulation is not real-world authorisation', /does not certify you/.test(await p.innerText('main')));
  await p.getByRole('button', { name: /Enter the laboratory|Start a new attempt/ }).first().click(); await p.waitForTimeout(1500);
  expect('ChemLab Simplified mode: no 3D canvas', (await p.locator('.cl-viewport canvas').count()) === 0 && /Simplified laboratory/.test(await p.locator('.cl-viewport').innerText()));
  expect('ChemLab still offers its actions', (await p.locator('.cl-actions button').count()) > 0);
  await p.getByRole('button', { name: 'Exit' }).click(); await p.waitForTimeout(500);
  await p.getByLabel('3D display on this device').selectOption('auto');
  expect('Automatic clears the stored choice', (await p.evaluate(() => localStorage.getItem('learnora-lab-quality'))) === null);
  expect('no page errors', errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all Science Labs settings checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
