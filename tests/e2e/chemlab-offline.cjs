// Offline check for ChemLab practice attempts (acceptance test AT-8, web).
// Online: open ChemLab, start Boyle's law, take and record a reading. Then the
// browser goes offline and every Supabase request fails. After a reload the
// app shell, ChemLab and the 3D lab must still load from the service worker
// cache, and the attempt must resume from this device with its reading.
const { chromium } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
let offline = false;

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript(([s, k]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1'); }, [session, 'sb-' + REF + '-auth-token']);
  await ctx.route('**/*.supabase.co/**', async (route) => {
    if (offline) return route.abort('internetdisconnected');
    const path = new URL(route.request().url()).pathname;
    const j = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j({ plans: ['learner_free'], features: {} });
    const one = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return j(one ? null : []);
  });
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(2000); // now controlled by the service worker
  expect('service worker controls the page', await p.evaluate(() => !!navigator.serviceWorker.controller));
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(1200);
  await p.getByRole('button', { name: /Boyle's law/ }).first().click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForSelector('.cl-lab', { timeout: 20000 }); await p.waitForTimeout(2500);
  const panel = p.locator('.cl-panel');
  const sel = panel.locator('select').first();
  await sel.selectOption(await sel.locator('option').filter({ hasText: /Boyle/ }).first().getAttribute('value'));
  await panel.locator('.cl-actions button').filter({ hasText: /Read the volume scale/ }).first().click(); await p.waitForTimeout(300);
  await panel.getByRole('tab', { name: /Notebook/ }).click();
  const input = panel.getByLabel('Reading 1: volume', { exact: true }); await input.fill('60'); await input.press('Enter');
  // Wait until the reading is committed to IndexedDB on this device before cutting the network,
  // instead of a fixed pause that a busy CI runner can outlast.
  const stored = await p.waitForFunction(() => new Promise((res) => {
    const r = indexedDB.open('learnora-chemlab'); r.onerror = () => res(false);
    r.onsuccess = () => { try { const g = r.result.transaction('attempts').objectStore('attempts').getAll(); g.onsuccess = () => { r.result.close(); res(g.result.some((a) => a.experimentId === 'CL-07' && a.actions.some((x) => x.type === 'record' && x.value === 60))); }; g.onerror = () => res(false); } catch { res(false); } };
  }), null, { timeout: 15000, polling: 250 }).then(() => true).catch(() => false);
  expect('reading saved on this device', stored);

  offline = true; await ctx.setOffline(true);
  await p.reload({ waitUntil: 'domcontentloaded' }).catch(() => {}); await p.waitForTimeout(3500);
  const shell = await p.waitForSelector('.app-shell', { timeout: 20000 }).then(() => true).catch(() => false);
  expect('app shell loads offline', shell);
  const chem = p.getByRole('button', { name: 'ChemLab', exact: true }).first();
  const navOk = await chem.waitFor({ state: 'visible', timeout: 20000 }).then(() => true).catch(() => false);
  expect('ChemLab reachable offline', navOk);
  if (navOk) {
    await chem.click(); await p.waitForTimeout(1500);
    expect('attempt kept on this device', /In progress · \d+ steps/.test(await p.innerText('main')));
    await p.getByRole('button', { name: /Boyle's law/ }).first().click(); await p.waitForTimeout(400);
    await p.getByRole('button', { name: 'Resume attempt' }).click();
    await p.waitForSelector('.cl-lab', { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(2500);
    expect('3D lab loads offline', (await p.locator('.cl-viewport canvas').count()) > 0 && (await p.locator('.cl-fallback').count()) === 0);
    await p.locator('.cl-panel').getByRole('tab', { name: /Notebook/ }).click();
    const first = await p.locator('.cl-record').first().innerText().catch(() => '');
    expect('recorded reading restored', /60/.test(first)); if (!/60/.test(first)) console.log('  first record shown: ' + JSON.stringify(first));
  }
  expect('no page errors', errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all ChemLab offline checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
