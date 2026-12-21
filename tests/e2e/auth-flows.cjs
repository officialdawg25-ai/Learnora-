// Mocked check of the sign-in dialog: a wrong password must show a visible error and give the
// button back, a retry must sign in, "Forgot your password?" must ask Supabase for a reset email,
// and a recovery link must let the person choose a new password. All Supabase traffic is
// intercepted. Build with VITE_SUPABASE_URL=https://e2etest.supabase.co, serve dist on :4173.
const { chromium, devices } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++ };
const UID = '11111111-1111-4111-8111-111111111111';
const token = 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y';
const user = { id: UID, email: 'learner@test.invalid', user_metadata: { display_name: 'Test Learner', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' };
const session = { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user };

async function page(b, handler) {
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const p = await ctx.newPage(); const errors = []; const calls = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.addInitScript(() => sessionStorage.setItem('learnora-intro-seen', '1'));
  await p.route('**/*.supabase.co/**', async route => {
    const u = new URL(route.request().url()); const m = route.request().method();
    calls.push({ m, path: u.pathname, q: u.search, body: route.request().postData() });
    const j = (b, s = 200) => (route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) }), true);
    const r = await handler(u, m, j, route);
    if (r !== undefined) return;
    if (u.pathname.includes('/auth/v1/user')) return j(user);
    if (u.pathname.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    return j([]);
  });
  return { p, ctx, errors, calls };
}
async function openSignIn(p) {
  await p.goto(BASE); await p.waitForTimeout(1200);
  if (!(await p.locator('.public-signin').isVisible())) await p.locator('.public-menu-toggle').click();
  await p.locator('.public-signin').click();
  await p.locator('.auth-modal').waitFor();
}

(async () => {
  const b = await chromium.launch();
  // 1. Wrong password, then retry with the right one.
  let attempts = 0;
  const a = await page(b, async (u, m, j) => {
    if (u.pathname.includes('/auth/v1/token')) { attempts++; return attempts === 1 ? j({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400) : j(session); }
  });
  await openSignIn(a.p);
  await a.p.getByLabel('Email address or learner username').fill('learner@test.invalid');
  await a.p.getByLabel('Password', { exact: true }).fill('wrong-password');
  const submit = a.p.locator('.auth-modal form button.full');
  await submit.click();
  const alert = a.p.locator('.auth-modal [role="alert"]');
  await alert.waitFor({ timeout: 5000 }).catch(() => {});
  expect('wrong password shows a visible error in the dialog', /don’t match an account/.test(await alert.innerText().catch(() => '')));
  expect('the sign-in button is usable again after the error', !(await submit.isDisabled()) && /Sign in/.test(await submit.innerText()));
  await a.p.getByLabel('Password', { exact: true }).fill('right-password');
  await submit.click();
  await a.p.locator('.auth-modal').waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
  expect('retry with the right password signs in and closes the dialog', !(await a.p.locator('.auth-modal').count()));
  expect('exactly two token requests (no duplicate submissions)', a.calls.filter(c => c.path.includes('/auth/v1/token')).length === 2);
  const stored = await a.p.evaluate(() => Object.keys(localStorage).some(k => /^sb-.*-auth-token$/.test(k)));
  expect('the session is persisted on the device', stored);
  expect('no page errors (sign-in)', a.errors.length === 0);
  await a.ctx.close();

  // 2. Forgot password sends a reset request with a public redirect.
  const r = await page(b, async (u, m, j) => { if (u.pathname.endsWith('/auth/v1/recover')) return j({}); });
  await openSignIn(r.p);
  await r.p.getByRole('button', { name: /Forgot your password/ }).click();
  await r.p.getByLabel(/Email address/).fill('learner@test.invalid');
  await r.p.locator('.auth-modal form button.full').click();
  await r.p.locator('.auth-modal [role="status"]').waitFor({ timeout: 5000 }).catch(() => {});
  const rec = r.calls.find(c => c.path.endsWith('/auth/v1/recover'));
  expect('reset sends a recovery request to Supabase', !!rec && /learner@test.invalid/.test(rec.body || ''));
  expect('reset tells the person to check their email', /email/i.test(await r.p.locator('.auth-modal [role="status"]').innerText().catch(() => '')));
  expect('reset link returns to the site, not localhost', !!rec && /redirect_to=http/.test(rec.q) && !/redirect_to=https%3A%2F%2Flocalhost%2F$/.test(rec.q));
  expect('no page errors (reset)', r.errors.length === 0);
  await r.ctx.close();

  // 3. Opening a recovery link lets the person choose a new password.
  const u3 = await page(b, async (u, m, j) => { if (u.pathname.includes('/auth/v1/user') && m === 'PUT') return j(user); });
  await u3.p.goto(BASE + '#access_token=' + token + '&refresh_token=r&expires_in=3600&expires_at=4102444800&token_type=bearer&type=recovery');
  const h = u3.p.locator('.auth-modal');
  await h.waitFor({ timeout: 8000 }).catch(() => {});
  expect('recovery link opens the new-password dialog', /new password/i.test(await h.innerText().catch(() => '')));
  await u3.p.getByLabel('New password', { exact: true }).fill('a-new-long-password');
  await u3.p.locator('.auth-modal form button.full').click();
  await u3.p.waitForTimeout(1500);
  const put = u3.calls.find(c => c.m === 'PUT' && c.path.includes('/auth/v1/user'));
  expect('new password is saved with updateUser', !!put && /a-new-long-password/.test(put.body || ''));
  expect('dialog closes after the password is changed', !(await u3.p.locator('.auth-modal').count()));
  expect('no page errors (recovery)', u3.errors.length === 0);
  await u3.ctx.close();
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
