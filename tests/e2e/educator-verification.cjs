// Educator verification screen and portal tabs, with mocked Supabase traffic.
// Checks: pinned header with portal tabs, side-by-side layout on desktop, a checklist that
// changes with the category (SACE-registered vs private tutor), inline validation and button
// feedback, evidence submission tagged with its checklist item, and adding a portal.
const { chromium, devices } = require('playwright');
const REF = process.env.E2E_SUPABASE_REF || 'e2etest';
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) failed++ };
const UID = '11111111-1111-4111-8111-111111111111';
const token = 'x.' + Buffer.from(JSON.stringify({ sub: UID, exp: 4102444800, role: 'authenticated' })).toString('base64url') + '.y';
const user = { id: UID, email: 'teacher@test.invalid', user_metadata: { display_name: 'Test Teacher', signup_intent: 'educator', onboarding: { version: 1, completed_at: '2026-01-01T00:00:00Z' } }, app_metadata: {}, aud: 'authenticated', created_at: '2026-01-01T00:00:00Z' };
const session = { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'r', user };

async function setup(b, opts) {
  const st = { roles: [{ role: 'learner', status: 'active' }, { role: 'educator', status: 'pending' }], profile: null, subs: [], uploads: 0, rpc: [] };
  const c = await b.newContext(opts); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(([s, k]) => { localStorage.setItem(k, JSON.stringify(s)); sessionStorage.setItem('learnora-intro-seen', '1') }, [session, 'sb-' + REF + '-auth-token']);
  await p.route('**/*.supabase.co/**', async route => {
    const u = new URL(route.request().url()); const m = route.request().method(); const body = route.request().postData();
    const j = (x, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(x) });
    if (u.pathname.includes('/auth/v1/user')) return j(user);
    if (u.pathname.endsWith('/user_roles')) return j(st.roles);
    if (u.pathname.endsWith('/rpc/request_learnora_role')) { const r = JSON.parse(body).p_role; st.rpc.push(r); st.roles.push({ role: r, status: ['learner', 'parent_guardian'].includes(r) ? 'active' : 'pending' }); return j([]); }
    if (u.pathname.endsWith('/educator_profiles')) {
      if (m === 'GET') return j(st.profile ? [st.profile] : []);
      st.profile = { ...(st.profile ?? { verification_status: 'unverified' }), ...JSON.parse(body) }; return route.fulfill({ status: 201, body: '' });
    }
    if (u.pathname.endsWith('/educator_verification_submissions')) {
      if (m === 'GET') return j(st.subs);
      const row = JSON.parse(body); st.subs.unshift({ id: 's' + st.subs.length, submitted_at: new Date().toISOString(), reviewer_notes: null, verification_method: null, verification_source: null, verification_reference: null, review_due_at: null, ...row }); return route.fulfill({ status: 201, body: '' });
    }
    if (u.pathname.includes('/storage/v1/object/learnora-verification/')) { st.uploads++; return j({ Key: 'k' }); }
    return j([]);
  });
  await p.goto(BASE); await p.locator('.portal-tabs').waitFor({ timeout: 10000 });
  return { c, p, errs, st };
}
const shot = async (p, n) => { if (process.env.E2E_SHOTS) await p.screenshot({ path: `${process.env.E2E_SHOTS}/${n}.png` }) };
const pdf = { name: 'evidence.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };

(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['desktop', { viewport: { width: 1366, height: 850 } }], ['phone', devices['Pixel 7']]]) {
    const { c, p, errs, st } = await setup(b, opts);
    await p.locator('.portal-tab', { hasText: 'Educator' }).waitFor({ timeout: 8000 }).catch(() => {}); const tabs = await p.locator('.portal-tab:not(.portal-add)').allInnerTexts();
    expect(`${name}: portal tabs show Learner and Educator (in review)`, tabs.some(t => /Learner/.test(t)) && tabs.some(t => /Educator\s*In review/.test(t)));
    await p.locator('.portal-tab', { hasText: 'Educator' }).click();
    await p.locator('.eva').waitFor();
    expect(`${name}: Educator tab is marked current`, (await p.locator('.portal-tab.is-active').innerText()).includes('Educator'));
    if (name === 'desktop') {
      const rail = await p.locator('.eva-rail').boundingBox(), main = await p.locator('.eva-main').boundingBox();
      expect('desktop: progress rail sits beside the form', rail && main && rail.x + rail.width <= main.x && Math.abs(rail.y - main.y) < 120);
    }
    // Dynamic checklist.
    await p.getByRole('radio', { name: /SACE-registered educator/ }).click();
    const sacePlan = await p.locator('.eva-plan-preview').innerText();
    await p.getByRole('radio', { name: /Private tutor/ }).click();
    const tutorPlan = await p.locator('.eva-plan-preview').innerText();
    await shot(p, `eva-${name}-profile`);
    expect(`${name}: SACE-registered checklist asks for SACE registration`, /SACE registration certificate/.test(sacePlan) && !/Tutoring reference/.test(sacePlan));
    expect(`${name}: private tutor checklist asks for identity, a qualification and a reference`, /Proof of identity/.test(tutorPlan) && /Qualification in the subject/.test(tutorPlan) && /Tutoring reference/.test(tutorPlan) && /Police clearance certificate \(optional\)/.test(tutorPlan));
    // Validation and save feedback.
    await p.getByRole('button', { name: 'Save and continue' }).click();
    expect(`${name}: missing name shows an inline error`, /Add the name/.test(await p.locator('.eva-msg.is-error').innerText().catch(() => '')));
    await p.getByLabel('Display name').fill('Banks Test');
    await p.getByLabel('Subjects', { exact: true }).fill('geo'); await p.locator('.eva-suggest button', { hasText: 'Geography' }).first().click();
    await p.getByLabel('Phases or grades', { exact: true }).fill('Grade 11'); await p.getByLabel('Phases or grades', { exact: true }).press('Enter');
    expect(`${name}: tags are added from suggestions and typing`, (await p.locator('.eva-tag').allInnerTexts()).join('|').includes('Geography') && (await p.locator('.eva-tag').allInnerTexts()).join('|').includes('Grade 11'));
    await p.getByRole('button', { name: 'Save and continue' }).click();
    await p.locator('.eva-primary.is-saved').waitFor({ timeout: 5000 }).catch(() => {});
    expect(`${name}: save button confirms "Saved"`, /Saved/.test(await p.locator('.eva-actions .eva-primary').innerText()));
    expect(`${name}: profile stored with category and arrays`, st.profile?.professional_category === 'private_tutor' && st.profile.subjects.includes('Geography') && st.profile.teaching_levels.includes('Grade 11'));
    // Header stays pinned while scrolling.
    await p.evaluate(() => scrollTo(0, 600)); await p.waitForTimeout(150);
    expect(`${name}: header and portal tabs stay pinned`, Math.abs((await p.locator('.app-top').boundingBox()).y) < 2);
    await p.getByRole('button', { name: /Go to checklist/ }).click();
    const items = await p.locator('.eva-item h3').allInnerTexts();
    expect(`${name}: checklist has the 4 private tutor items`, items.length === 4 && items[0] === 'Proof of identity');
    // Identity evidence: reference is required.
    const idItem = p.locator('.eva-item').first();
    await idItem.getByRole('button', { name: 'Add evidence' }).click();
    expect(`${name}: Send is disabled until a file is attached`, await idItem.getByRole('button', { name: 'Send for review' }).isDisabled());
    await idItem.locator('input[type=file]').setInputFiles(pdf);
    await p.waitForTimeout(400); await shot(p, `eva-${name}-evidence`);
    expect(`${name}: chosen file is shown`, /evidence\.pdf/.test(await idItem.locator('.eva-drop').innerText()));
    await idItem.getByRole('button', { name: 'Send for review' }).click();
    expect(`${name}: missing ID digits shows an inline error`, /last 4 digits/i.test(await idItem.locator('.eva-msg.is-error').innerText().catch(() => '')));
    await idItem.getByLabel(/Last 4 digits/).fill('4082');
    await idItem.getByRole('button', { name: 'Send for review' }).click();
    await p.locator('.eva-item').first().locator('.eva-chip.is-pending').waitFor({ timeout: 5000 }).catch(() => {});
    expect(`${name}: identity item moves to In review`, /In review/.test(await p.locator('.eva-item').first().innerText()));
    expect(`${name}: submission is tagged with its checklist item`, st.uploads === 1 && st.subs[0].notes.startsWith('requirement:identity ') && st.subs[0].credential_type === 'identity_evidence' && st.subs[0].status === 'pending');
    expect(`${name}: progress shows 1 of 3 required`, /1 of 3 required/.test(await p.locator('.eva-meter').innerText()));
    // Wrong file type is refused before upload.
    await p.locator('.eva-item').nth(1).getByRole('button', { name: 'Add evidence' }).click();
    await p.locator('.eva-item').nth(1).locator('input[type=file]').setInputFiles({ name: 'x.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') });
    expect(`${name}: unsupported file type is refused`, /PDF, JPEG or PNG/.test(await p.locator('.eva-item').nth(1).locator('.eva-msg').innerText().catch(() => '')) && st.uploads === 1);
    // Review tab.
    await p.locator('.eva-steps button', { hasText: 'Review' }).click();
    expect(`${name}: review lists the sent item`, /Proof of identity/.test(await p.locator('.eva-timeline').innerText()));
    // Add a portal.
    await p.evaluate(() => scrollTo(0, 0));
    await p.getByRole('button', { name: /Add portal/ }).click();
    const options = await p.locator('.portal-menu [role=menuitem]').allInnerTexts();
    expect(`${name}: Add portal offers only portals this account lacks`, options.some(o => /Parent/.test(o)) && options.some(o => /Institution/.test(o)) && !options.some(o => /^Learner/.test(o)) && !options.some(o => /^Educator/.test(o)));
    await p.locator('.portal-menu [role=menuitem]', { hasText: 'Parent' }).click();
    await p.locator('.portal-tab.is-active', { hasText: 'Parent' }).waitFor({ timeout: 5000 }).catch(() => {});
    expect(`${name}: new Parent portal opens as the current tab`, st.rpc[0] === 'parent_guardian' && /Parent/.test(await p.locator('.portal-tab.is-active').innerText().catch(() => '')));
    expect(`${name}: no horizontal overflow`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    expect(`${name}: no page errors`, errs.length === 0); if (errs.length) console.log(errs);
    await p.screenshot({ path: `/tmp/claude-0/s/800118816496/scratchpad/eva-${name}-end.png` }).catch(() => {});
    await c.close();
  }
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
