// Public landing: all nine sections render, every call to action works (opens sign-up for the
// right account type, sign-in, or scrolls to an existing section), and the mobile menu works.
const { chromium, devices } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) failed++ };
(async () => {
  const b = await chromium.launch();
  for (const [name, opts] of [['desktop', { viewport: { width: 1366, height: 850 } }], ['phone', devices['Pixel 7']]]) {
    const c = await b.newContext(opts); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => sessionStorage.setItem('learnora-intro-seen', '1'));
    await p.route('**/*.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
    await p.route('**/images.unsplash.com/**', r => r.abort());
    await p.goto(BASE); await p.locator('.lx').waitFor();
    const heads = await p.locator('.lx h1, .lx h2').allInnerTexts();
    for (const h of ['The Future of Learning.', 'Learning should be experienced, not simply memorised.', 'Discover what you’re capable of.', 'Be part of their progress.', 'Empower the people who shape tomorrow.', 'Your location should never define your potential.', 'Experience the difference.', 'One ecosystem. Different journeys. One shared future.', 'Your next chapter starts here.'])
      expect(`${name}: section "${h}"`, heads.some(x => x.replace(/\s+/g, ' ').trim() === h));
    const hrefs = await p.locator('.lx a[href^="#"]').evaluateAll(as => as.map(a => a.getAttribute('href')));
    const missing = [];
    for (const h of new Set(hrefs)) if (!(await p.locator(h).count())) missing.push(h);
    expect(`${name}: every in-page link has a target (${[...new Set(hrefs)].join(' ')})`, missing.length === 0);
    expect(`${name}: no horizontal overflow`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    expect(`${name}: failed photos leave no empty frame`, (await p.locator('.lx figure:not([hidden])').count()) === 0);
    for (const [label, account] of [['Start as a learner', 'learner'], ['Join as a parent or guardian', 'parent'], ['Apply as an educator', 'educator'], ['I represent an institution', 'institution']]) {
      await p.getByRole('button', { name: new RegExp(label) }).first().click();
      const modal = p.locator('.auth-modal'); await modal.waitFor({ timeout: 3000 }).catch(() => {});
      const pressed = await modal.locator('[aria-pressed="true"]').innerText().catch(() => '');
      expect(`${name}: "${label}" opens sign-up as ${account} (${pressed.trim()})`, await modal.isVisible() && pressed.toLowerCase().includes(account === 'parent' ? 'parent' : account));
      await p.keyboard.press('Escape'); if (await modal.count()) await p.locator('.auth-modal .modal-close').click();
    }
    await p.locator('.lx-signin-line button').click();
    expect(`${name}: final "Sign in" opens sign-in`, /sign in/i.test(await p.locator('.auth-modal').innerText().catch(() => '')));
    await p.locator('.auth-modal .modal-close').click();
    await p.evaluate(() => scrollTo(0, 0));
    if (name === 'phone') { await p.locator('.public-menu-toggle').click(); expect('phone: menu opens', await p.locator('.lx-links.is-open').isVisible()); }
    await p.locator('.public-signin').click();
    expect(`${name}: header Sign in opens the dialog`, await p.locator('.auth-modal').isVisible());
    expect(`${name}: no page errors`, errs.length === 0);
    await c.close();
  }
  await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
