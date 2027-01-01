// Mocked check of role-specific onboarding for learners, parents, educators and institutions.
// Each journey must ask its own questions, save the answers to the account (PUT /auth/v1/user)
// and finish on that account's real next screen. All Supabase traffic is intercepted.
const { chromium, devices } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) failed++ };
const UID = '11111111-1111-4111-8111-111111111111';
const token = 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y';

const cases = [
  { intent: 'learner', roles: [{ role: 'learner', status: 'active' }], first: /Where are you in your studies/, picks: [['FET Phase'], ['Physical Sciences'], ['Try science experiments']], final: /Step into ChemLab/, cta: 'Open ChemLab', path: /chemlab/ },
  { intent: 'parent', roles: [{ role: 'parent_guardian', status: 'active' }], first: /Who are you supporting/, picks: [['One child'], ['Seeing learning progress'], ['Yes, they have an account']], final: /Connect to your child/, cta: 'Go to Children', path: /children/, consent: /stays in control/ },
  { intent: 'educator', roles: [{ role: 'educator', status: 'pending' }], first: /Which phases do you teach/, picks: [['Senior Phase', 'FET Phase'], ['Mathematics'], ['At a school']], final: /Complete your verification/, cta: 'Complete my application', path: /educator-application|application/ },
  { intent: 'institution', roles: [{ role: 'institution', status: 'pending' }], first: /What kind of organisation/, picks: [['Independent school'], ['100 to 500'], []], final: /Submit your institution application/, cta: 'Continue application', path: /role-pending|application|pending/ },
];

(async () => {
  const b = await chromium.launch();
  const firsts = [];
  for (const c of cases) {
    const user = { id: UID, email: c.intent + '@test.invalid', user_metadata: { display_name: 'Thandi Test', signup_intent: c.intent }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' };
    const session = { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user };
    const ctx = await b.newContext({ ...devices['Pixel 7'] }); const p = await ctx.newPage(); const errors = []; let saved = null;
    p.on('pageerror', e => errors.push(e.message));
    await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1') }, [session, 'sb-' + REF + '-auth-token']);
    await p.route('**/*.supabase.co/**', async route => {
      const u = new URL(route.request().url()); const m = route.request().method();
      const j = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
      if (u.pathname.includes('/auth/v1/user') && m === 'PUT') { saved = JSON.parse(route.request().postData() || '{}'); user.user_metadata = { ...user.user_metadata, ...saved.data }; return j(user); }
      if (u.pathname.includes('/auth/v1/user')) return j(user);
      if (u.pathname.endsWith('/user_roles')) return j(c.roles);
      if (u.pathname.endsWith('/rpc/request_learnora_role')) return j([]);
      return j([]);
    });
    await p.goto(BASE);
    const dlg = p.locator('.onboarding');
    await dlg.waitFor({ timeout: 10000 }).catch(() => {});
    expect(`${c.intent}: onboarding appears after first sign-in`, await dlg.isVisible().catch(() => false));
    expect(`${c.intent}: welcome uses the person's name`, /Welcome, Thandi/.test(await dlg.innerText().catch(() => '')));
    await p.getByRole('button', { name: 'Get started' }).click();
    const q1 = await p.locator('#onboarding-title').innerText();
    firsts.push(q1);
    expect(`${c.intent}: first question is specific to the account type`, c.first.test(q1));
    for (const pick of c.picks) {
      for (const label of pick) await p.locator('.onboarding-options button', { hasText: label }).first().click();
      await p.locator('.onboarding-actions .button-dark').click();
    }
    const text = await dlg.innerText();
    expect(`${c.intent}: summary names the right next step`, c.final.test(text));
    if (c.consent) expect(`${c.intent}: consent is explained`, c.consent.test(text));
    await p.getByRole('button', { name: c.cta }).click();
    await dlg.waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
    expect(`${c.intent}: onboarding closes`, !(await dlg.count()));
    expect(`${c.intent}: answers saved to the account`, saved?.data?.onboarding?.journey === c.intent && !!saved?.data?.onboarding?.completed_at && saved.data.onboarding.version === 1);
    await p.waitForTimeout(600);
    expect(`${c.intent}: lands on its next screen (${p.url()})`, c.path.test(p.url()));
    await p.reload(); await p.waitForTimeout(2500);
    expect(`${c.intent}: not shown again after completion`, !(await p.locator('.onboarding').count()));
    expect(`${c.intent}: no page errors`, errors.length === 0);
    if (errors.length) console.log(errors);
    await ctx.close();
  }
  expect('every account type gets different questions', new Set(firsts).size === cases.length);

  // Skip is respected and saved.
  const user = { id: UID, email: 's@test.invalid', user_metadata: { display_name: 'Skip Test', signup_intent: 'learner' }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' };
  const session = { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user };
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); let saved = null;
  await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1') }, [session, 'sb-' + REF + '-auth-token']);
  await p.route('**/*.supabase.co/**', async route => {
    const u = new URL(route.request().url()); const m = route.request().method();
    const j = (body, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.pathname.includes('/auth/v1/user') && m === 'PUT') { saved = JSON.parse(route.request().postData() || '{}'); return j(user); }
    if (u.pathname.includes('/auth/v1/user')) return j(user);
    if (u.pathname.endsWith('/user_roles')) return j([{ role: 'learner', status: 'active' }]);
    return j([]);
  });
  await p.goto(BASE); await p.locator('.onboarding').waitFor({ timeout: 10000 }).catch(() => {});
  await p.getByRole('button', { name: 'Skip for now' }).click();
  await p.locator('.onboarding').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  // The window can close a moment before the save request leaves, so wait for the request itself.
  for (let i = 0; i < 50 && !saved; i++) await p.waitForTimeout(100);
  expect('skip closes onboarding and records it', !(await p.locator('.onboarding').count()) && !!saved?.data?.onboarding?.skipped_at);
  await ctx.close();
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
