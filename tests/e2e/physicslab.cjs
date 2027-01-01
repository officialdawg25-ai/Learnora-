// PhysicsLab PL-01 (simple pendulum), the whole experiment through the real UI at desktop and phone
// size, with Supabase mocked. Lengths come from the metre rule and times from the stopwatch, as the
// engine produces them; the test computes g from the recorded values itself (least squares through the
// origin) and checks the app agrees, then checks the report, persistence and accessibility.
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
const SHOTS = process.env.E2E_SHOTS || '';
const AXE = require.resolve('axe-core/axe.min.js');
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };

async function run(b, phone) {
  const tag = phone ? 'phone' : 'desktop';
  const ctx = await b.newContext(phone ? { viewport: { width: 393, height: 851 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 900 } });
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
  const axe = async (label) => {
    await p.addScriptTag({ path: AXE });
    const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.flatMap((x) => x.nodes.map((n) => `${x.id}: ${n.target.join(' ')}`)));
    expect(`${tag}: accessibility (WCAG 2 AA): ${label}`, v.length === 0); if (v.length) console.log('  ' + v.slice(0, 8).join('\n  '));
  };
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2000);
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  // Catalogue on the ChemLab home: every experiment of both labs, each with an honest curriculum status.
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(1200);
  const rows = await p.locator('.sci-table tbody tr').allInnerTexts();
  expect(`${tag}: catalogue lists all ChemLab and PhysicsLab experiments, each once (${rows.length})`, rows.filter((r) => /ChemLab/.test(r)).length === 9 && rows.filter((r) => /PhysicsLab/.test(r)).length >= 20 && new Set(rows.map((r) => r.split(' ')[0])).size === rows.length);
  expect(`${tag}: no catalogue row claims a verified CAPS link`, rows.every((r) => /awaiting verification|Not mapped/i.test(r) && !/reviewed by|CAPS verified/i.test(r)));
  await axe('ChemLab home with catalogue');
  if (phone) { await p.getByRole('button', { name: 'Open menu' }).click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: 'PhysicsLab', exact: true }).first().click(); await p.waitForTimeout(1000);
  expect(`${tag}: PhysicsLab home lists the pendulum`, /The simple pendulum: finding g/.test(await p.innerText('main')));
  expect(`${tag}: practice status stated honestly`, /saved on this device only/.test(await p.innerText('main')) && /not yet mapped to a CAPS grade or topic/.test(await p.innerText('main')));
  await p.getByRole('button', { name: /The simple pendulum/ }).click(); await p.waitForTimeout(300);
  expect(`${tag}: entering waits for the safety acknowledgement`, await p.getByRole('button', { name: 'Enter the laboratory' }).isDisabled());
  expect(`${tag}: brief says a simulation is not real-world authorisation`, /does not certify you/.test(await p.innerText('main')));
  await p.getByLabel('I have read the safety points for this experiment.').check();
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForSelector('.pl-lab'); await p.waitForTimeout(2500);
  expect(`${tag}: 3D physics room rendered or honest fallback`, (await p.locator('.cl-viewport canvas').count()) > 0 || (await p.locator('.cl-fallback').count()) > 0);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/pl-${tag}-1-lab.png` });

  const panel = p.locator('.cl-panel');
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(150); };
  const amount = async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(150); };
  const lastToast = async () => (await p.locator('.cl-toast').allInnerTexts()).join(' | ');

  await act(/calipers/);
  expect(`${tag}: calipers read the bob`, /25\.0 mm/.test(await lastToast()));
  const pairs = [];
  const lengths = [1.0, 0.8, 0.6, 0.4, 0.25];
  for (let i = 0; i < lengths.length; i++) {
    await act(/Set the string length/); await amount(lengths[i]);
    await act(/metre rule/);
    const rule = Number((await lastToast()).match(/reads ([\d.]+) m/)[1]);
    await act(/Pull the bob aside/); await amount(6);
    await act(/Release/);
    await act(/^\d*\s*Time 10 oscillations$/);
    const quick = panel.locator('.cl-quick');
    const t = Number((await quick.locator('b').innerText()).replace(/[^\d.]/g, ''));
    await quick.getByRole('button', { name: /Record as/ }).click(); await p.waitForTimeout(150);
    await act(/Stop the pendulum/);
    // Length to the centre of the bob = metre-rule reading + radius (12.5 mm), entered by the learner.
    const L = Number((rule + 0.0125).toFixed(4));
    await panel.getByRole('tab', { name: /Notebook/ }).click(); await p.waitForTimeout(150);
    const input = panel.getByLabel(`Length ${i + 1} (m)`, { exact: true }); await input.fill(String(L)); await input.press('Enter'); await p.waitForTimeout(150);
    await panel.getByRole('tab', { name: /Actions/ }).click();
    pairs.push({ L, t });
  }
  console.log('  pairs:', pairs.map((q) => `${q.L} m → ${q.t} s`).join('; '));
  const ok = pairs.every((q) => Math.abs(q.t / 10 - 2 * Math.PI * Math.sqrt(q.L / 9.81)) < 0.03);
  expect(`${tag}: each timing is close to 2π√(L/g) for its own length (reaction time only)`, ok);
  // Independent least squares through the origin on the recorded values.
  const k = pairs.reduce((a, q) => a + q.L * (q.t / 10) ** 2, 0) / pairs.reduce((a, q) => a + q.L * q.L, 0);
  const gTest = (4 * Math.PI ** 2) / k;
  expect(`${tag}: g from the data is near 9.81 m/s² (${gTest.toFixed(3)})`, Math.abs(gTest - 9.81) / 9.81 < 0.02);

  await panel.getByRole('tab', { name: /Notebook/ }).click(); await p.waitForTimeout(200);
  expect(`${tag}: graph plots the 5 recorded pairs`, (await panel.locator('.cl-graph circle').count()) === 5);
  expect(`${tag}: graph shows a labelled calculated best-fit line`, (await panel.locator('.cl-graph line.fit').count()) === 1 && /calculated from your points/.test(await panel.locator('.cl-graph').innerText()));
  expect(`${tag}: calculated columns labelled`, (await panel.locator('.pl-table th small').allInnerTexts()).filter((x) => x === 'calculated').length === 2);
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/pl-${tag}-2-notebook.png` });
  await axe('lab with notebook');
  await panel.getByRole('tab', { name: /Guide/ }).click(); await p.waitForTimeout(150);
  expect(`${tag}: guide ticks off every step`, (await panel.locator('.cl-steps li.done').count()) === (await panel.locator('.cl-steps li').count()));
  await panel.getByRole('tab', { name: /Actions/ }).click();
  await p.getByRole('button', { name: 'Write up results' }).click(); await p.waitForTimeout(500);
  await p.getByLabel(/g from your graph/).fill(gTest.toFixed(2));
  await p.waitForTimeout(200);
  const rep = await p.innerText('main');
  expect(`${tag}: app agrees with the test's g ("Correct from your data")`, /Correct from your data/.test(rep));
  const marks = [...rep.matchAll(/(\d)\/(\d) /g)].map((m) => [Number(m[1]), Number(m[2])]);
  expect(`${tag}: technique rubric fully met for careful work`, marks.length === 5 && marks.every(([a, b]) => a === b));
  await p.locator('.cl-conclusion').fill('T squared is proportional to L. g from the gradient is close to the local value; reaction time is the main random error.');
  await p.getByRole('button', { name: 'Save report' }).click(); await p.waitForTimeout(600);
  expect(`${tag}: saved, with an honest practice status`, /Saved on this device\. Reports here are practice/.test(await p.innerText('main')));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/pl-${tag}-3-report.png`, fullPage: true });
  await axe('report');
  await p.getByRole('button', { name: 'Back to the practicals' }).click(); await p.waitForTimeout(600);
  expect(`${tag}: home shows the report as written (kept on the device)`, /Report written/.test(await p.innerText('main')));
  expect(`${tag}: no page errors`, errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await ctx.close();
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await run(b, false); await run(b, true);
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all PhysicsLab e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
