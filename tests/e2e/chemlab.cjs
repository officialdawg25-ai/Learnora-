// Mocked end-to-end check of a ChemLab practical, from the experiment chooser
// to a submitted, server-verified report. All Supabase traffic is intercepted.
// Build with VITE_SUPABASE_URL=https://e2etest.supabase.co, serve dist on
// :4173, then run `node tests/e2e/chemlab.cjs`. Exits non-zero on failure.
const { chromium } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
const ents = { plans: ['learner_free'], features: {} };
const AXE = require.resolve('axe-core/axe.min.js');
// WCAG 2 A/AA scan of the current screen; any violation fails the run.
const axe = async (p, label) => {
  await p.addScriptTag({ path: AXE });
  const v = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.flatMap((x) => x.nodes.map((n) => `${x.id}: ${n.target.join(' ')}`)));
  expect(`accessibility (WCAG 2 AA): ${label}`, v.length === 0); if (v.length) console.log('  ' + v.slice(0, 15).join('\n  '));
};
const calls = { start: [], submit: [], ai: [] };

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.addInitScript(([s, k]) => {
    localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1');
    // Count WebGL draw calls so the test can check that an idle lab stops drawing (battery).
    window.__draws = 0;
    for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (C) for (const f of ['drawElements', 'drawArrays']) { const o = C.prototype[f]; C.prototype[f] = function (...a) { window.__draws++; return o.apply(this, a); }; }
  }, [session, 'sb-' + REF + '-auth-token']);
  await p.route('**/*.supabase.co/**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    const j = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path.includes('/auth/v1/user')) return j(session.user);
    if (path.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    if (path.endsWith('/rpc/my_entitlements')) return j(ents);
    if (path.endsWith('/rpc/chemlab_my_assignments')) return j([]);
    if (path.endsWith('/functions/v1/chemlab-attempt')) {
      const body = JSON.parse(route.request().postData() || '{}');
      if (body.action === 'start') { calls.start.push(body); return j({ attempt_id: '33333333-3333-4333-8333-333333333333', seed: body.client_seed }); }
      if (body.action === 'submit') { calls.submit.push(body); return j({ status: 'verified', reason: null }); }
      return j({ error: 'unknown action' }, 400);
    }
    if (path.endsWith('/functions/v1/learnora-ai')) { calls.ai.push(JSON.parse(route.request().postData() || '{}')); return j({ conversation_id: 'c1', answer: 'Your p × V values stayed nearly constant, which is what Boyle\'s law predicts.', sources: [], mode: 'chemlab', disclaimer: 'AI-generated educational assistance may contain errors.' }); }
    const one = route.request().headers()['accept']?.includes('vnd.pgrst.object');
    return j(one ? null : []);
  });

  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(3000);
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(1500);
  const chooser = await p.innerText('main');
  expect('chooser lists guided practicals', /Heating curve of water/.test(chooser) && /Boyle's law/.test(chooser) && /Galvanic cell/.test(chooser) && /Standardising a sodium hydroxide/.test(chooser));
  expect('chooser states pilot review status', /awaiting review/i.test(chooser));

  await axe(p, 'experiment chooser');
  await p.getByRole('button', { name: /Boyle's law/ }).first().click(); await p.waitForTimeout(600);
  expect('brief shows safety', /Move the plunger slowly/.test(await p.innerText('main')));
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForSelector('.cl-lab', { timeout: 20000 }); await p.waitForTimeout(3000);
  const has3d = await p.locator('.cl-viewport canvas').count() > 0;
  const fallback = await p.locator('.cl-fallback').count() > 0;
  expect('3D view rendered or an honest fallback shown', has3d || fallback);
  if (has3d) {
    const d0 = await p.evaluate(() => window.__draws); await p.waitForTimeout(2500); const d1 = await p.evaluate(() => window.__draws);
    expect('idle lab stops drawing (no continuous GPU work)', d1 === d0);
  }

  const panel = p.locator('.cl-panel');
  const goTo = async (re) => { const sel = panel.locator('select').first(); const v = await sel.locator('option').filter({ hasText: re }).first().getAttribute('value'); await sel.selectOption(v); await p.waitForTimeout(300); };
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(400); };
  const amount = async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(400); };
  const lastReading = async () => { await panel.getByRole('tab', { name: /Notebook/ }).click(); const items = await panel.locator('.cl-obs').last().locator('li').allInnerTexts(); await panel.getByRole('tab', { name: /Actions/ }).click(); return items; };

  await axe(p, 'laboratory');
  await goTo(/goggles/i); await act(/Put on/);
  expect('goggles worn', /goggles/.test(await p.locator('.cl-topbar').innerText()));

  const readings = [];
  for (const v of [60, 40, 30]) {
    await goTo(/Boyle/);
    if (v !== 60) { await act(/Move the plunger/); await amount(v); await act(/Wait/); await amount(60); await goTo(/Boyle/); }
    await act(/Read the volume scale/);
    const log = await lastReading();
    const vol = log.filter((l) => /volume/i.test(l)).pop(); const pr = log.filter((l) => /pressure/i.test(l)).pop();
    readings.push({ v: Number(vol?.match(/([\d.]+) mL/)?.[1]), p: Number(pr?.match(/([\d.]+) kPa/)?.[1]) });
  }
  expect('three readings taken from the instrument', readings.every((r) => Number.isFinite(r.v) && Number.isFinite(r.p) && r.p > 0));
  expect('pressure rises as volume falls', readings[0].p < readings[1].p && readings[1].p < readings[2].p);
  const pv = readings.map((r) => r.p * r.v);
  // Dead volume in the tubing means p × scale-volume drifts slightly; it should still be close to constant.
  expect('p × V roughly constant (within 6%)', Math.max(...pv) / Math.min(...pv) < 1.06);

  await panel.getByRole('tab', { name: /Notebook/ }).click();
  for (let i = 0; i < readings.length; i++) {
    for (const [k, val] of [[`Reading ${i + 1}: volume`, readings[i].v], [`Reading ${i + 1}: pressure`, readings[i].p]]) {
      const input = panel.getByLabel(k, { exact: true }); await input.fill(String(val)); await input.press('Enter'); await p.waitForTimeout(150);
    }
  }
  expect('readings recorded in the notebook', (await panel.locator('.cl-record .value').count()) === 6);
  await panel.getByRole('tab', { name: /Actions/ }).click();
  await p.getByRole('button', { name: 'Write up results' }).click(); await p.waitForTimeout(800);
  const mean = pv.reduce((a, c) => a + c, 0) / pv.length;
  await p.getByLabel(/Mean of p × V/).fill(mean.toFixed(0));
  await p.locator('.cl-conclusion').fill('Pressure is inversely proportional to volume at constant temperature; p × V stayed nearly constant. The tubing holds air not on the scale.');
  await p.getByRole('button', { name: 'Submit report' }).click();
  await p.waitForSelector('.cl-sync.verified', { timeout: 15000 }).catch(() => {});
  const report = await p.innerText('main');
  expect('server verification requested', calls.start.length === 1 && calls.submit.length === 1);
  expect('submission carries replayable actions and a state hash', calls.submit[0] && Array.isArray(calls.submit[0].actions) && calls.submit[0].actions.length > 10 && /^[0-9a-f]{16,}$/.test(String(calls.submit[0].state_hash)));
  expect('report shows verified', /Verified: the server replayed your experiment/.test(report));
  expect('calculation auto-checked', /Correct from your data|Not consistent with your data/.test(report));
  expect('ideal comparison shown', /How close were you\?/.test(report));
  await axe(p, 'report');
  await p.getByLabel('Your question').fill('Why did p × V not stay exactly constant?');
  await p.getByRole('button', { name: 'Explain' }).click(); await p.waitForTimeout(1200);
  const ai = calls.ai[0];
  expect('explanation requested in ChemLab mode', ai && ai.mode === 'chemlab' && /CHEMLAB FACT SHEET/.test(ai.message) && /Boyle/.test(ai.message));
  expect('explanation request carries no personal identifiers', ai && !/learner@test\.invalid|Test Learner/.test(ai.message));
  expect('explanation shown with disclaimer', /Boyle's law predicts/.test(await p.innerText('main')) && /may contain errors/.test(await p.innerText('main')));
  expect('no page errors', errors.length === 0); if (errors.length) console.log(errors.join('\n'));
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all ChemLab e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
