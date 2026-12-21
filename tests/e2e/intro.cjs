// The book intro must finish on its own within 4 s, never replay in the same session, use the
// short version for returning visitors and a still version with reduced motion, and skip on tap.
const { chromium, devices } = require('playwright');
const BASE = process.env.E2E_BASE_URL || 'http://localhost:4173/';
let failed = 0; const expect = (n, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + n); if (!ok) failed++ };
const mock = p => p.route('**/*.supabase.co/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
(async () => {
  const b = await chromium.launch();
  let ctx = await b.newContext({ ...devices['Pixel 7'] }); let p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); await mock(p);
  let t = Date.now(); await p.goto(BASE);
  expect('first visit plays the full book', /book-full/.test(await p.locator('.book-intro').getAttribute('class')));
  expect('three page lines are present', (await p.locator('.book-intro .page-line').count()) === 3);
  await p.locator('.book-intro').waitFor({ state: 'detached', timeout: 6000 });
  expect('full intro ends within 4.5 s of navigation', Date.now() - t < 4500);
  expect('landing is shown after the intro', await p.locator('.public-signin, .public-menu-toggle').first().isVisible());
  await p.reload(); await p.waitForTimeout(200);
  expect('not replayed on reload in the same session', (await p.locator('.book-intro').count()) === 0);
  expect('no page errors', errs.length === 0);
  await ctx.close();
  ctx = await b.newContext({ ...devices['Pixel 7'] }); p = await ctx.newPage(); await mock(p);
  await p.addInitScript(() => localStorage.setItem('learnora-intro-returning', '1'));
  t = Date.now(); await p.goto(BASE);
  expect('returning visitor gets the short version', /book-short/.test(await p.locator('.book-intro').getAttribute('class')));
  await p.locator('.book-intro').waitFor({ state: 'detached', timeout: 4000 });
  expect('short intro ends within 2.5 s', Date.now() - t < 2500);
  await ctx.close();
  ctx = await b.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }); p = await ctx.newPage(); await mock(p);
  await p.goto(BASE);
  expect('reduced motion gets the still version', /book-still/.test(await p.locator('.book-intro').getAttribute('class')));
  await ctx.close();
  ctx = await b.newContext({ viewport: { width: 1280, height: 800 } }); p = await ctx.newPage(); await mock(p);
  await p.goto(BASE); await p.waitForTimeout(300); t = Date.now();
  await p.getByRole('button', { name: 'Skip' }).click();
  await p.locator('.book-intro').waitFor({ state: 'detached', timeout: 2000 });
  expect('Skip closes the intro immediately', Date.now() - t < 1000);
  await ctx.close(); await b.close();
  if (failed) { console.log(failed + ' failed'); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
