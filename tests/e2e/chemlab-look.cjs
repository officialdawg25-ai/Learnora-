// The ChemLab picture effects, in the real app: on the High profile the bench reflection, ambient occlusion
// and graded picture are drawn; motion blur exists only while the view turns and is zero when it is still
// (a scale is never read blurred) and with reduced motion; steam appears only once the engine says the
// water boils; Automatic leaves the effects out on a computer that draws in software (as CI does).
const { chromium } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++; };
const UID = '11111111-1111-4111-8111-111111111111';
const session = { access_token: 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user: { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' } };
const calls = { start: 0, submit: [] };

async function lab(b, { quality, reduced = false }) {
  const p = await b.newPage({ viewport: { width: 760, height: 560 }, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && /WebGL|shader|THREE/i.test(m.text())) errors.push(m.text().slice(0, 300)); }); p.on('dialog', (d) => d.accept());
  if (quality) await p.addInitScript((q) => localStorage.setItem('learnora-lab-quality', q), quality);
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
  await p.goto(BASE, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  const menu = p.getByRole('button', { name: 'Open menu' }); if (await menu.isVisible().catch(() => false)) { await menu.click(); await p.waitForTimeout(400); }
  await p.getByRole('button', { name: 'ChemLab', exact: true }).first().click(); await p.waitForTimeout(800);
  await p.getByRole('button', { name: /Heating curve of water/ }).first().click(); await p.waitForTimeout(400);
  await p.getByRole('button', { name: 'Enter the laboratory' }).click();
  await p.waitForFunction(() => document.querySelector('.cl-viewport canvas')?.labProbe, null, { timeout: 60000 });
  const panel = p.locator('.cl-panel');
  const goTo = async (re) => { const sel = panel.locator('select').first(); const v = await sel.locator('option').filter({ hasText: re }).first().getAttribute('value'); await sel.selectOption(v); await p.waitForTimeout(150); };
  const act = async (re) => { await panel.locator('.cl-actions button').filter({ hasText: re }).first().click(); await p.waitForTimeout(150); };
  const amount = async (v) => { const d = p.locator('.cl-dialog'); await d.locator('input[type=number]').fill(String(v)); await d.getByRole('button', { name: 'Do it' }).click(); await p.waitForTimeout(150); };
  const putBack = async () => { await panel.locator('select').nth(1).selectOption('storage'); await p.waitForTimeout(150); };

  const look = () => p.evaluate(() => document.querySelector('.cl-viewport canvas').labProbe.look());
  /** Turns the view with the keyboard for a moment and returns the strongest blur seen. */
  const turn = () => p.evaluate(async () => {
    const probe = document.querySelector('.cl-viewport canvas').labProbe; let max = 0;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'q' }));
    for (let i = 0; i < 12; i++) { await new Promise((r) => requestAnimationFrame(r)); max = Math.max(max, probe.look().blur); }
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'q' })); return max;
  });
  /** Blur in frames drawn after the view has come to rest. */
  const rest = () => p.waitForFunction(() => document.querySelector('.cl-viewport canvas').labProbe.look().blur === 0, null, { timeout: 15000 }).then(() => true, () => false);
  return { p, errors, goTo, act, amount, putBack, look, turn, rest };
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const high = async () => {
    const t = await lab(b, { quality: 'high' }); let l = await t.look();
    expect('High: bench reflection, ambient occlusion and graded picture are on', l.mirror && l.ao && l.post);
    expect('High: motion blur while the view turns', (await t.turn()) > 0);
    expect('High: no blur once the view is still', await t.rest());
    expect('High: no picture errors', t.errors.length === 0); if (t.errors.length) console.log(t.errors.join('\n')); await t.p.close();
  };
  const reduced = async () => {
    const t = await lab(b, { quality: 'high', reduced: true });
    expect('Reduced motion: no motion blur even while turning', (await t.turn()) === 0);
    expect('Reduced motion: no picture errors', t.errors.length === 0); await t.p.close();
  };
  const auto = async () => {
    const t = await lab(b, {}); let l = await t.look();
    expect('Automatic on a software renderer: effects left out', !l.post && !l.mirror);
    await t.goTo(/goggles/i); await t.act(/Put on/);
    await t.goTo(/Beaker, 250/); await t.act(/Pick up/); await t.goTo(/Hotplate/); await t.act(/beaker|Stand|on the hotplate/i);
    await t.goTo(/ice/i); await t.act(/Pick up/); await t.goTo(/Beaker, 250/); await t.act(/Scoop crushed ice/); await t.amount(50); await t.putBack();
    await t.goTo(/Hotplate/); await t.act(/hotplate dial/); await t.amount(6);
    await t.act(/^\d*\s*Wait 30 s$/);
    expect('No steam while the ice melts', (await t.look()).steam === 0);
    let waits = 1; while (waits < 30 && (await t.look()).steam === 0) { await t.act(/^\d*\s*Wait 30 s$/); waits++; }
    expect(`Steam appears once the water boils (after ${waits * 30} s)`, (await t.look()).steam === 1);
    const says = await t.p.locator('.cl-lab').innerText(); await t.goTo(/Beaker, 250/);
    expect('and the lab describes the beaker as boiling', /boiling/i.test(says + (await t.p.locator('.cl-lab').innerText())));
    await t.goTo(/Hotplate/); await t.act(/hotplate dial/); await t.amount(0);
    expect('Steam stops when the heat is turned off', (await t.look()).steam === 0);
    expect('Automatic: no picture errors', t.errors.length === 0); if (t.errors.length) console.log(t.errors.join('\n')); await t.p.close();
  };
  await Promise.all([auto(), high().then(reduced)]);
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
  console.log('all ChemLab picture e2e checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
